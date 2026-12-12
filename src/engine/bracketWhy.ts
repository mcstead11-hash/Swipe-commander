import { tuning } from '../config/tuning';
import type { Deck } from '../data/types';
import type { Combo } from '../sources/spellbook';
import { relevantCombos } from './combos';
import type { DeckStats } from './stats';

/* Why a deck sits at its bracket: which cards push it up, what the cards alone say
 * vs the bracket the user picked, and what would move it a step up or down.
 * Uses the same rules as the bracket guard (tuning.brackets). */

export type FactorKey = 'gameChangers' | 'twoCardCombos' | 'massLandDenial' | 'extraTurns' | 'tutors';

export interface BracketFactor {
  key: FactorKey;
  label: string;
  /** Card names, or "A + B" for combos. */
  cards: string[];
  /** Lowest bracket these cards fit in. */
  needs: number;
  /** True when this is what sets the cards' bracket. */
  deciding: boolean;
}

export interface BracketWhy {
  picked: number;
  /** The lowest bracket the cards fit in (2-4: bracket 1 and 5 are about intent, not cards). */
  cards: number;
  factors: BracketFactor[];
  /** What pushes the cards up a bracket. */
  up?: string;
  /** What to cut to drop a bracket. */
  down?: string;
}

const LABELS: Record<FactorKey, string> = {
  gameChangers: 'Game Changers', twoCardCombos: 'Two-card combos', massLandDenial: 'Mass land denial',
  extraTurns: 'Extra turns', tutors: 'Tutors',
};

const rule = (b: number) => tuning.brackets[b];
const ord = (n: number) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** Lowest bracket (1-4) whose rule allows `ok`. */
function lowest(ok: (b: number) => boolean): number {
  for (let b = 1; b <= 4; b++) if (ok(b)) return b;
  return 4;
}

type Stats = Pick<DeckStats, 'gameChangers' | 'massLandDenial' | 'extraTurns' | 'tutors'>;

export function bracketWhy(deck: Pick<Deck, 'bracket'>, stats: Stats, combos: Combo[]): BracketWhy {
  const picked = Math.min(5, Math.max(1, Math.round(deck.bracket || 3)));
  const two = relevantCombos(combos).filter((c) => c.cards.length === 2).map((c) => c.cards.join(' + '));
  const lists: Record<FactorKey, string[]> = {
    gameChangers: stats.gameChangers, twoCardCombos: [...new Set(two)], massLandDenial: stats.massLandDenial,
    extraTurns: stats.extraTurns, tutors: stats.tutors,
  };
  const needsOf: Record<FactorKey, (n: number) => number> = {
    gameChangers: (n) => lowest((b) => n <= rule(b).gameChangers),
    twoCardCombos: (n) => (n ? lowest((b) => rule(b).twoCardCombos) : 1),
    massLandDenial: (n) => (n ? lowest((b) => rule(b).massLandDenial) : 1),
    extraTurns: (n) => lowest((b) => n <= rule(b).extraTurns),
    tutors: (n) => lowest((b) => n <= rule(b).tutors),
  };
  const all = (Object.keys(lists) as FactorKey[]).map((key) => ({ key, label: LABELS[key], cards: lists[key], needs: needsOf[key](lists[key].length), deciding: false }));
  const raw = Math.max(1, ...all.map((f) => f.needs));
  // Bracket 1 is a deck built around an idea; the cards alone can only say "2 or lower".
  const cards = picked === 1 && raw <= 1 ? 1 : Math.max(2, raw);
  for (const f of all) f.deciding = f.needs === cards && f.cards.length > 0 && cards > 2;
  // Show what's in the deck, plus Game Changers (the factor people ask about) even at zero.
  const factors = all.filter((f) => f.cards.length || f.key === 'gameChangers');

  return { picked, cards, factors, up: upLine(cards), down: downLine(cards, all) };
}

/**
 * The bracket a deck is tagged with (Home, resume card, Deck header). Matt 2026-12-12: tag what the
 * cards actually fit, not the bracket picked at setup. Finished decks (100 cards) show what the cards
 * say. While building, early lists read low, so the tag shows the target unless the cards are already
 * above it. Brackets 1 and 5 are about intent, so a picked 1 or 5 stays as is. The feed still steers by the pick.
 */
export function taggedBracket(picked: number, cardsSay: number, size: number): number {
  const p = Math.min(5, Math.max(1, Math.round(picked || 3)));
  if (p === 1 || p === 5) return p;
  return size >= 100 ? cardsSay : Math.max(p, cardsSay);
}

/** What would push the cards up, grouped by the bracket each thing lands them in. */
function upLine(cards: number): string | undefined {
  if (cards >= 4) return 'Cards can\'t tell 4 from 5: 5 is cEDH, built to win fast.';
  const r = rule(cards);
  const to = new Map<number, string[]>();
  const add = (what: string, ok: (b: number) => boolean) => {
    const b = lowest(ok);
    if (b > cards) to.set(b, [...(to.get(b) || []), what]);
  };
  if (Number.isFinite(r.gameChangers)) add(r.gameChangers === 0 ? 'any Game Changer' : `a ${ord(r.gameChangers + 1)} Game Changer`, (b) => rule(b).gameChangers > r.gameChangers);
  if (Number.isFinite(r.tutors)) add(`a ${ord(r.tutors + 1)} tutor`, (b) => rule(b).tutors > r.tutors);
  if (Number.isFinite(r.extraTurns)) add(r.extraTurns === 0 ? 'an extra-turn card' : `a ${ord(r.extraTurns + 1)} extra-turn card`, (b) => rule(b).extraTurns > r.extraTurns);
  if (!r.twoCardCombos) add('a two-card combo', (b) => rule(b).twoCardCombos);
  if (!r.massLandDenial) add('mass land denial', (b) => rule(b).massLandDenial);
  if (!to.size) return undefined;
  return [...to.entries()].sort((x, y) => x[0] - y[0]).map(([b, out]) => {
    const list = out.length === 1 ? out[0] : out.slice(0, -1).join(', ') + ' or ' + out[out.length - 1];
    return `${list[0].toUpperCase()}${list.slice(1)} makes it ${b}.`;
  }).join(' ');
}

/** What to cut to drop the cards a bracket. */
function downLine(cards: number, all: BracketFactor[]): string | undefined {
  if (cards <= 2) return undefined;
  const lower = rule(cards - 1);
  const cuts: string[] = [];
  for (const f of all) {
    if (!f.deciding) continue;
    const n = f.cards.length;
    if (f.key === 'gameChangers') cuts.push(n - lower.gameChangers === n ? 'every Game Changer' : plural(n - lower.gameChangers, 'Game Changer'));
    else if (f.key === 'twoCardCombos') cuts.push(n === 1 ? 'a piece of the combo' : 'a piece of each combo');
    else if (f.key === 'massLandDenial') cuts.push(n === 1 ? f.cards[0] : 'the land denial');
    else if (f.key === 'extraTurns') cuts.push(plural(n - lower.extraTurns, 'extra-turn card'));
    else if (f.key === 'tutors') cuts.push(plural(n - lower.tutors, 'tutor'));
  }
  if (!cuts.length) return undefined;
  const list = cuts.length === 1 ? cuts[0] : cuts.slice(0, -1).join(', ') + ' and ' + cuts[cuts.length - 1];
  return `Cut ${list} to drop to ${cards - 1}.`;
}
