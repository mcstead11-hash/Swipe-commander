import { tuning } from '../config/tuning';
import type { Baseline, Card, Deck, DeckCard } from '../data/types';
import type { Candidate } from '../sources/types';
import { cached, isBasic } from '../data/cards';
import { gradeCard, gradeWords, blameFor, type Grades, type PeerIndex } from './quality';
import { rolesOf } from './roles';
import { targets, landTarget, fmt, type DeckStats } from './stats';
import { popularityOf } from './staples';
import { isStarPick, unstarVision } from './swipe';
import { canHaveMany } from './copies';

/**
 * Cut mode: once a deck is over 100, the Swipe tab shows the deck's own cards, the ones most worth
 * cutting first, until it's back to 100. Cuts go to the Maybe Deck (one copy of a basic is simply removed).
 *
 * Order (lowest keep score first):
 * - spells: Quality gate x Fit gate, so a card has to be both good and on theme to stay late in the stack;
 *   a card filling a role the deck is at or under its target on is pushed back (cutting it opens a gap);
 * - lands: when the deck has more lands than it needs, basics first, then the least played nonbasics;
 *   otherwise every land comes after the spells;
 * - star picks (★) last. Cards you already kept this round are left out.
 */

export interface CutPick {
  card: Card;
  qty: number;
  keep: number;
  grades?: Grades;
  why: string; // one plain line: why it's up for a cut
}

export const overBy = (stats: Pick<DeckStats, 'size'>) => Math.max(0, stats.size - 100);

/** Cut mode is on for a build-mode deck over 100. */
export const cutMode = (deck: Deck, stats: Pick<DeckStats, 'size'>) => tuning.cut.on && deck.mode !== 'upgrade' && overBy(stats) > 0;

export function cutOrder(deck: Deck, stats: DeckStats, baseline: Baseline, pool: Map<string, Candidate>, peers?: PeerIndex, identity?: readonly string[], lookup: (n: string) => Card | undefined = cached): CutPick[] {
  const C = tuning.cut;
  const want = targets(baseline, stats, identity).roles;
  const extraLands = stats.lands - landTarget(stats);
  const kept = new Set(deck.cutKept || []);
  const cmdrs = new Set(deck.commanders);
  const out: CutPick[] = [];
  for (const dc of deck.cards) {
    if (dc.board !== 'main' || cmdrs.has(dc.name) || kept.has(dc.name)) continue;
    const card = lookup(dc.name);
    if (!card) continue;
    const signals = pool.get(card.name)?.signals || {};
    let keep: number, why: string, grades: Grades | undefined;
    if (card.isLand) {
      if (extraLands > 0) {
        keep = isBasic(card.name) ? C.basicKeep : C.nonbasicKeep + popularityOf(card, signals);
        why = `${extraLands >= 1 ? fmt(extraLands) : 'A bit'} more ${extraLands > 1 ? 'lands' : 'land'} than this deck needs`;
      } else {
        keep = C.landKeep + (isBasic(card.name) ? C.basicKeep : C.nonbasicKeep + popularityOf(card, signals));
        why = 'Your lands are right on target, so cutting one leaves you short';
      }
    } else {
      grades = gradeCard(card, pool.get(card.name), deck, signals, peers);
      const fGate = grades.fit === undefined ? C.noFit : grades.fGate;
      keep = grades.qGate * fGate;
      const short = rolesOf(card).filter((r) => want[r] > 0 && (stats.roles[r] ?? 0) <= want[r]);
      keep += short.length * C.roleKeep;
      const words = gradeWords(card, grades);
      const blame = grades.fit === undefined ? 'quality' : blameFor(grades);
      why = short.length
        ? `${roleLabel(short[0])}: you're at ${fmt(stats.roles[short[0]] ?? 0)} of ${fmt(want[short[0]])}, so cutting it opens a gap`
        : blame === 'fit' ? words.fit : blame === 'quality' ? words.quality : 'Good and on theme. A close call';
    }
    if (isStarPick(deck, card.name)) { keep += C.starKeep; why = 'One of your star picks'; }
    out.push({ card, qty: dc.qty, keep, grades, why });
  }
  return out.sort((a, b) => a.keep - b.keep || a.card.name.localeCompare(b.card.name));
}

const roleLabel = (key: string) => tuning.roles.find((r) => r.key === key)?.label || key;

/** Takes one card out of the main deck, to the Maybe Deck (one copy of a basic is simply removed). On the undo list. */
export function cutFrom(d: Deck, name: string): Deck {
  const dc = d.cards.find((c) => c.name === name && c.board === 'main');
  if (!dc) return d;
  const card = cached(name);
  const many = !!card && canHaveMany(card);
  let cards: DeckCard[];
  let toMaybe = false;
  if (many && dc.qty > 1) cards = d.cards.map((c) => (c === dc ? { ...c, qty: c.qty - 1 } : c));
  else if (many || d.cards.some((c) => c.name === name && c.board === 'maybe')) cards = d.cards.filter((c) => c !== dc);
  else { cards = d.cards.map((c) => (c === dc ? { ...c, board: 'maybe' as const } : c)); toMaybe = true; }
  const vision = unstarVision(d.vision, name);
  return { ...d, cards, vision, history: [...d.history, { kind: 'cut', name, before: dc, toMaybe, ...(vision !== d.vision ? { prevVision: d.vision } : {}) }] };
}

/**
 * What to take out for `card` when the deck is full: weakest cards first (cutOrder), ones doing the same job ahead
 * of the rest. A land makes room among the lands, a spell among the spells. Star picks are never offered.
 */
export function cutsFor(card: Card, deck: Deck, order: CutPick[], max = tuning.upgrade.cutOptions): CutPick[] {
  const roles = rolesOf(card);
  const fits = order.filter((c) => c.card.isLand === card.isLand && c.card.name !== card.name && !isStarPick(deck, c.card.name));
  const same = card.isLand ? [] : fits.filter((c) => rolesOf(c.card).some((r) => roles.includes(r)));
  return [...same, ...fits.filter((c) => !same.includes(c))].slice(0, max);
}
