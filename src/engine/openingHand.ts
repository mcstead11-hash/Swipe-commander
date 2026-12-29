import { basicColors } from './rulebreaker';
import { tuning } from '../config/tuning';
import type { Card, Color, Deck } from '../data/types';
import { cached } from '../data/cards';
import { landColors } from './finish';
import { mainCards } from './stats';
import { landEntry } from './tapped';

/**
 * Opening hand odds (Stats > Opening Hand). Lands in the first seven are exact; playing on curve is dealt out
 * a few thousand times, from a fixed seed so the same deck always shows the same numbers.
 *
 * On curve on turn N = a land drop on each of the first N turns, at least one land that can come in untapped that
 * turn, and a spell or commander costing exactly N whose colors those lands can pay. Everyone draws on turn 1
 * (multiplayer). Ramp and mulligans are left out, and a spell // land card counts as a land, as in the land count.
 */
export interface HandOdds {
  avgLands: number;
  /** Chance of a hand with a comfortable number of lands (tuning.openingHand.goodLands). */
  goodLands: number;
  curve: { turn: number; chance: number }[];
  /** Each commander, cast on the turn that matches its cost. */
  commanders: { name: string; turn: number; chance: number }[];
}

const HAND = 7;

/** Chance of exactly k lands in the opening seven. */
export function landsInHand(k: number, lands: number, size: number): number {
  let p = 1;
  // Multiply out C(7,k) * (lands falling k) * (others falling 7-k) / (size falling 7).
  for (let i = 0; i < HAND; i++) p *= (i < k ? lands - i : size - lands - (i - k)) / (size - i);
  for (let i = 0; i < k; i++) p *= (HAND - i) / (i + 1);
  return Math.max(0, p);
}

/** What a spell costs to cast from its front face: total mana, and for each colored (or {C}) symbol, what can pay it. */
export function costOf(card: Card): { total: number; pips: string[] } | null {
  const symbols = card.manaCost.split(' // ')[0].match(/\{[^}]+\}/g);
  if (!symbols) return null;
  let total = 0;
  const pips: string[] = [];
  for (const sym of symbols) {
    const s = sym.slice(1, -1);
    if (/^\d+$/.test(s)) { total += Number(s); continue; }
    if (/^[XYZ]$/.test(s)) continue; // X can be 0
    total += /^\d/.test(s) ? parseInt(s, 10) : 1; // {2/W} costs up to two of anything
    if (!/\d|P/.test(s)) pips.push(s.replace(/[^WUBRGC]/g, '')); // {W/P} can be paid with life
  }
  return { total, pips: pips.filter(Boolean).sort((a, b) => a.length - b.length) };
}

interface Land { makes: string; untapped: boolean }

/** Can each symbol be paid by its own land? */
function canPay(pips: string[], lands: Land[], used = 0, i = 0): boolean {
  if (i === pips.length) return true;
  for (let l = 0; l < lands.length; l++) {
    if (used & (1 << l)) continue;
    for (const m of lands[l].makes) if (pips[i].includes(m)) {
      if (canPay(pips, lands, used | (1 << l), i + 1)) return true;
      break;
    }
  }
  return false;
}

/** `at[i]` = the turn land i was drawn by (1 = opening hand or first draw). True when turn `turn`'s land can come in untapped with no drop missed. */
function untappedDrop(lands: Land[], at: number[], turn: number): boolean {
  return lands.some((x, held) => {
    if (!x.untapped) return false;
    // Lands are in draw order: without the held one, the t-th must be here by turn t.
    for (let t = 1; t < turn; t++) {
      const i = t - 1 < held ? t - 1 : t;
      if (i >= at.length || at[i] > t) return false;
    }
    return true;
  });
}

function seededRandom(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Null until the deck is nearly full: odds from half a deck say nothing about the finished one. */
export function handOdds(deck: Deck, identity: Color[]): HandOdds | null {
  const O = tuning.openingHand;
  const colors = basicColors(deck, identity);
  const library: { land?: Land; cost?: ReturnType<typeof costOf> }[] = [];
  for (const { card, qty } of mainCards(deck)) {
    if (deck.commanders.includes(card.name)) continue;
    const land = card.isLand || card.isMdfcLand
      ? { makes: landColors(card, colors, deck).join('') + (card.producedMana.includes('C') ? 'C' : ''), untapped: landEntry(card) !== 'tapped' }
      : undefined;
    const entry = land ? { land } : { cost: costOf(card) };
    for (let i = 0; i < qty; i++) library.push(entry);
  }
  const size = library.length;
  if (size + deck.commanders.length < O.from) return null;
  const lands = library.filter((c) => c.land).length;

  let goodLands = 0;
  for (let k = O.goodLands[0]; k <= O.goodLands[1]; k++) goodLands += landsInHand(k, lands, size);

  const commanders = deck.commanders.flatMap((name) => {
    const card = cached(name);
    const cost = card && costOf(card);
    return cost && cost.total >= 1 && cost.total <= O.maxTurn ? [{ name, cost, hits: 0 }] : [];
  });
  const hits = new Map<number, number>(O.turns.map((t) => [t, 0]));
  const turns = [...new Set([...O.turns, ...commanders.map((c) => c.cost.total)])].sort((a, b) => a - b);
  const last = turns[turns.length - 1];
  const rand = seededRandom(O.seed);

  for (let n = 0; n < O.deals; n++) {
    // Shuffle only as deep as the last turn draws.
    const seen = Math.min(size, HAND + last);
    for (let i = 0; i < seen; i++) {
      const j = i + Math.floor(rand() * (size - i));
      [library[i], library[j]] = [library[j], library[i]];
    }
    const mine: Land[] = [], at: number[] = [];
    let drawn = 0;
    for (let turn = 1; turn <= last; turn++) {
      for (; drawn < Math.min(size, HAND + turn); drawn++) {
        const land = library[drawn].land;
        if (land) { mine.push(land); at.push(turn); }
      }
      if (mine.length < turn) break; // a missed land drop: off curve from here on
      if (!turns.includes(turn) || !untappedDrop(mine, at, turn)) continue;
      let cast = false;
      for (const c of commanders) if (c.cost.total === turn && canPay(c.cost.pips, mine)) { c.hits++; cast = true; }
      if (!hits.has(turn)) continue;
      for (let i = 0; i < drawn && !cast; i++) {
        const cost = library[i].cost;
        cast = !!cost && cost.total === turn && canPay(cost.pips, mine);
      }
      if (cast) hits.set(turn, hits.get(turn)! + 1);
    }
  }
  return {
    avgLands: (HAND * lands) / size,
    goodLands,
    curve: O.turns.map((turn) => ({ turn, chance: hits.get(turn)! / O.deals })),
    commanders: commanders.map((c) => ({ name: c.name, turn: c.cost.total, chance: c.hits / O.deals })),
  };
}
