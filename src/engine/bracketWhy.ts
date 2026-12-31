import { tuning } from '../config/tuning';
import type { Deck } from '../data/types';
import type { Combo } from '../sources/spellbook';
import { relevantCombos } from './combos';
import type { DeckStats } from './stats';

/* Why a deck sits at its bracket: which cards push it up, what the cards alone say
 * vs the bracket the user picked, and what would move it a step up or down.
 * Uses the same rules as the bracket guard (tuning.brackets). */

export type FactorKey = 'gameChangers' | 'fastManaGameChangers' | 'twoCardCombos' | 'massLandDenial' | 'extraTurns';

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
  /** The lowest bracket the cards fit in (2-5: bracket 1 is about the idea, not cards). */
  cards: number;
  factors: BracketFactor[];
  /** What pushes the cards up a bracket. */
  up?: string;
  /** What to cut to drop a bracket. */
  down?: string;
}

const LABELS: Record<FactorKey, string> = {
  gameChangers: 'Game Changers', fastManaGameChangers: 'Fast-mana Game Changers', twoCardCombos: 'Two-card combos',
  massLandDenial: 'Mass land denial', extraTurns: 'Extra turns',
};

const rule = (b: number) => tuning.brackets[b];
const ord = (n: number) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** Lowest bracket (1-5) whose rule allows `ok`. */
function lowest(ok: (b: number) => boolean): number {
  for (let b = 1; b <= 5; b++) if (ok(b)) return b;
  return 5;
}

type Stats = Pick<DeckStats, 'gameChangers' | 'massLandDenial' | 'extraTurns'> & Partial<Pick<DeckStats, 'fastManaGameChangers'>>;

export function bracketWhy(deck: Pick<Deck, 'bracket'>, stats: Stats, combos: Combo[]): BracketWhy {
  const picked = Math.min(5, Math.max(1, Math.round(deck.bracket || 3)));
  const two = relevantCombos(combos).filter((c) => c.cards.length === 2).map((c) => c.cards.join(' + '));
  const lists: Record<FactorKey, string[]> = {
    gameChangers: stats.gameChangers, fastManaGameChangers: stats.fastManaGameChangers ?? [], twoCardCombos: [...new Set(two)],
    massLandDenial: stats.massLandDenial, extraTurns: stats.extraTurns,
  };
  const needsOf: Record<FactorKey, (n: number) => number> = {
    gameChangers: (n) => lowest((b) => n <= rule(b).gameChangers),
    fastManaGameChangers: (n) => lowest((b) => n <= rule(b).fastManaGameChangers),
    twoCardCombos: (n) => (n ? lowest((b) => rule(b).twoCardCombos) : 1),
    massLandDenial: (n) => (n ? lowest((b) => rule(b).massLandDenial) : 1),
    extraTurns: (n) => lowest((b) => n <= rule(b).extraTurns),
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
 * above it. Bracket 1 is about the deck's idea, so a picked 1 stays as is. Since the 2026-12-14 update
 * the cards can tell 4 (High-Power) from 5 (Unlimited), so a picked 5 follows the cards like 2-4.
 * The feed still steers by the pick.
 */
export function taggedBracket(picked: number, cardsSay: number, size: number): number {
  const p = Math.min(5, Math.max(1, Math.round(picked || 3)));
  if (p === 1) return p;
  return size >= 100 ? cardsSay : Math.max(p, cardsSay);
}

/**
 * The one bracket to show for a deck when the full card check isn't at hand (finished-deck screen, share link and image):
 * the same tag as the Deck tab, from the check saved on the deck while it was open.
 */
export function deckTag(deck: Pick<Deck, 'bracket' | 'cardBracket' | 'cards' | 'commanders'>): number {
  const size = deck.commanders.length + deck.cards.reduce((n, c) => n + (c.board === 'main' ? c.qty : 0), 0);
  return taggedBracket(deck.bracket, deck.cardBracket ?? deck.bracket, size);
}

/** One line for the finished-deck screen when its bracket isn't the one picked, so 3 turning into 2 doesn't read as a miss. */
export function bracketAim(deck: Parameters<typeof deckTag>[0] & Pick<Deck, 'format'>): string {
  const tag = deckTag(deck);
  return deck.format === 'pauper' || !deck.bracket || tag === deck.bracket ? '' : `You aimed for ${deck.bracket}. Your cards play at ${tag}.`;
}

/** What would push the cards up, grouped by the bracket each thing lands them in. */
function upLine(cards: number): string | undefined {
  if (cards >= 5) return undefined;
  const r = rule(cards);
  const to = new Map<number, string[]>();
  const add = (what: string, ok: (b: number) => boolean) => {
    const b = lowest(ok);
    if (b > cards) to.set(b, [...(to.get(b) || []), what]);
  };
  if (Number.isFinite(r.gameChangers)) add(r.gameChangers === 0 ? 'any Game Changer' : `a ${ord(r.gameChangers + 1)} Game Changer`, (b) => rule(b).gameChangers > r.gameChangers);
  if (Number.isFinite(r.fastManaGameChangers) && r.gameChangers > 0) add(r.fastManaGameChangers === 0 ? 'a fast-mana Game Changer' : `a ${ord(r.fastManaGameChangers + 1)} fast-mana Game Changer`, (b) => rule(b).fastManaGameChangers > r.fastManaGameChangers);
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
    else if (f.key === 'fastManaGameChangers') cuts.push(n - lower.fastManaGameChangers === n ? (n === 1 ? f.cards[0] : 'every fast-mana Game Changer') : plural(n - lower.fastManaGameChangers, 'fast-mana Game Changer'));
  }
  if (!cuts.length) return undefined;
  const list = cuts.length === 1 ? cuts[0] : cuts.slice(0, -1).join(', ') + ' and ' + cuts[cuts.length - 1];
  return `Cut ${list} to drop to ${cards - 1}.`;
}

/** The bracket rules a deck was last checked against (Wizards' update of 2026-12-14). */
export const BRACKET_RULES = '2026-12';

/**
 * A deck's picked bracket under the 2026-12-14 rules. Old 1-3 keep their numbers (only names changed)
 * and old 5 (cEDH) is part of 5 Unlimited. Old 4 (Optimized) was split: decks whose cards fit the new
 * 4 High-Power stay 4, ones the cards put at 5 (mass land denial, 7+ Game Changers, 4+ fast-mana ones) move to 5.
 */
export function migrateBracket(picked: number, cardsSay: number): number {
  return picked === 4 && cardsSay >= 5 ? 5 : picked;
}
