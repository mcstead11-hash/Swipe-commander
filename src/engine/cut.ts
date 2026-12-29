import { tuning } from '../config/tuning';
import type { Baseline, Card, Deck, DeckCard } from '../data/types';
import type { Candidate } from '../sources/types';
import { cached, isBasic } from '../data/cards';
import { gradeCard, gradeWords, blameFor, type Grades, type PeerIndex } from './quality';
import { strengthWords } from './strength';
import { rolesOf } from './roles';
import { targets, landTarget, fmt, type DeckStats } from './stats';
import { popularityOf } from './staples';
import { isStarPick, unstarVision } from './swipe';
import { canHaveMany } from './copies';
import { deadCount, goodCount, inGames } from './games';

/**
 * Cut mode: once a deck is over 100, the Swipe tab shows the deck's own cards, the ones most worth
 * cutting first, until it's back to 100. Cuts go to the Maybe Deck (one copy of a basic is simply removed).
 *
 * Order (lowest keep score first):
 * - spells: worth(), Quality and Fit together with the weaker one counting extra, so a card has to be both good
 *   and on theme to stay late in the stack (ramp, removal and the like needn't be on theme);
 *   a spell whose text the rules can't read counts as at least a typical card of this deck, never as a weak one;
 *   a card filling a role the deck is at or under its target on is pushed back (cutting it opens a gap);
 * - lands: when the deck has more lands than it needs, basics first, then the least played nonbasics;
 *   otherwise every land comes after the spells;
 * - star picks (★) last. Cards you already kept this round are left out.
 */

export interface CutPick {
  card: Card;
  qty: number;
  keep: number;
  worth: number; // keep before the role and star bonuses, 0-1 (lands: same as keep)
  short: string[]; // roles the deck is at or under target on that this card fills
  grades?: Grades;
  why: string; // one plain line: why it's up for a cut
}

export const overBy = (stats: Pick<DeckStats, 'size' | 'noMaxSize'>) => (stats.noMaxSize ? 0 : Math.max(0, stats.size - 100));

/** Cut mode is on for a build-mode deck over 100. */
export const cutMode = (deck: Deck, stats: Pick<DeckStats, 'size' | 'noMaxSize'>) => tuning.cut.on && deck.mode !== 'upgrade' && overBy(stats) > 0;

/** How good a spell is in this deck, 0-1: Quality and Fit, the weaker one counting extra. */
export function worth(card: Card, g: Grades): number {
  if (g.fit === undefined) return g.quality / 10;
  const fit = rolesOf(card).some((r) => tuning.phasing.stapleRoles.includes(r)) ? Math.max(g.fit, tuning.cut.roleFit) : g.fit;
  return (0.25 * (g.quality + fit) + 0.5 * Math.min(g.quality, fit)) / 10;
}

/** Too little of its text was understood to call it weak. A card short on what it needs ("Needs Elves") was understood enough. */
const unread = (g: Grades) => !!g.strength && !g.strength.missing && g.strength.sure < tuning.cut.unreadBelow;

/** Middle Quality of the deck's spells the rules can read (of all of them when there are none). */
function typicalQuality(all: Grades[]): number {
  const readable = all.filter((g) => !unread(g));
  const q = (readable.length ? readable : all).map((g) => g.quality).sort((a, b) => a - b);
  return q.length ? q[q.length >> 1] : 0;
}
/** Grades for cutting: the part of the text nobody could read counts as typical for this deck, not as bad. */
function fairGrades(g: Grades, typical: number): Grades {
  if (!g.strength || g.strength.missing || g.quality >= typical) return g;
  return { ...g, quality: g.quality + (1 - g.strength.sure) * (typical - g.quality) };
}

const GENERIC = 'Good, but the weakest of the lot';
/** The short reason a spell is up for a cut: what it's missing, that it's off theme, or that it does little for its mana. Undefined when it's just the weakest of good cards. */
function weakness(card: Card, g: Grades): string | undefined {
  if (g.strength?.missing) return strengthWords(card, g.strength);
  const blame = g.fit === undefined ? 'quality' : blameFor(g);
  if (blame === 'soft') return undefined;
  if (blame === 'fit') return gradeWords(card, g).fit;
  const rare = !!card.edhrecRank && card.edhrecRank > tuning.quality.rankMid;
  if (unread(g)) return rare ? 'Rarely played in Commander' : 'No clear reason to cut this one';
  if (g.strength && g.strength.v < 0.62) return strengthWords(card, g.strength);
  return rare ? 'Rarely played, and weaker than your other cards' : undefined;
}

export function cutOrder(deck: Deck, stats: DeckStats, baseline: Baseline, pool: Map<string, Candidate>, peers?: PeerIndex, identity?: readonly string[], lookup: (n: string) => Card | undefined = cached): CutPick[] {
  const C = tuning.cut;
  const want = targets(baseline, stats, identity).roles;
  const extraLands = stats.lands - landTarget(stats);
  const kept = new Set(deck.cutKept || []);
  const cmdrs = new Set(deck.commanders);
  const out: CutPick[] = [];
  const graded = new Map<string, Grades>();
  for (const dc of deck.cards) {
    const card = dc.board === 'main' && !cmdrs.has(dc.name) ? lookup(dc.name) : undefined;
    if (card && !card.isLand) graded.set(dc.name, gradeCard(card, pool.get(card.name), deck, undefined, peers));
  }
  const typical = typicalQuality([...graded.values()]);
  for (const dc of deck.cards) {
    if (dc.board !== 'main' || cmdrs.has(dc.name) || kept.has(dc.name)) continue;
    const card = lookup(dc.name);
    if (!card) continue;
    const signals = pool.get(card.name)?.signals || {};
    let keep: number, why: string, grades: Grades | undefined, base: number | undefined, short: string[] = [];
    if (card.isLand) {
      if (extraLands > 0) {
        keep = isBasic(card.name) ? C.basicKeep : C.nonbasicKeep + popularityOf(card, signals);
        why = `${extraLands >= 1 ? fmt(extraLands) : 'A bit'} more ${extraLands > 1 ? 'lands' : 'land'} than this deck needs`;
      } else {
        keep = C.landKeep + (isBasic(card.name) ? C.basicKeep : C.nonbasicKeep + popularityOf(card, signals));
        why = 'Your lands are right on target, so cutting one leaves you short';
      }
    } else {
      grades = fairGrades(graded.get(dc.name)!, typical);
      keep = base = worth(card, grades);
      short = rolesOf(card).filter((r) => want[r] > 0 && (stats.roles[r] ?? 0) <= want[r]);
      keep += short.length * C.roleKeep;
      why = short.length
        ? `${roleLabel(short[0])}: you're at ${fmt(stats.roles[short[0]] ?? 0)} of ${fmt(want[short[0]])}, so cutting it opens a gap`
        : weakness(card, grades) ?? 'Good and on theme. A close call';
      // How it did in the games you logged.
      const G = tuning.games, dead = deadCount(deck, card.name);
      keep += (Math.min(G.maxMarks, goodCount(deck, card.name)) - Math.min(G.maxMarks, dead)) * G.deadKeep;
      if (dead && !short.length) why = `Felt dead in ${inGames(dead)}`;
    }
    if (isStarPick(deck, card.name)) { keep += C.starKeep; why = 'One of your star picks'; }
    out.push({ card, qty: dc.qty, keep, worth: base ?? keep, short, grades, why });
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

export interface Swap extends CutPick {
  gain: number; // how much better the new card is than this one, 0-1 scale
  clear: boolean; // better by enough to call it an upgrade
}

/**
 * Not on screen since Matt 2026-12-24 (new cards are only added; you choose cuts after, in cutOrder's order).
 * What to take out for `card` when the deck is full, the most to gain first. The new card is graded the same way as
 * the deck's own, so a cut is only called an upgrade when it is one. When the deck already has enough of the new card's
 * job, cards doing that job go first (like for like); when it's short, the weakest card goes and the new one fills the gap.
 * A land makes room among the lands, a spell among the spells. Star picks are never offered.
 */
export function cutsFor(card: Card, deck: Deck, order: CutPick[], ctx: { stats: DeckStats; baseline: Baseline; pool?: Map<string, Candidate>; peers?: PeerIndex; identity?: readonly string[] }, max = tuning.upgrade.cutOptions): Swap[] {
  const C = tuning.cut;
  const fits = order.filter((c) => c.card.isLand === card.isLand && c.card.name !== card.name && !isStarPick(deck, c.card.name));
  if (card.isLand) return fits.slice(0, max).map((c) => ({ ...c, gain: 0, clear: true }));
  const roles = rolesOf(card);
  const want = targets(ctx.baseline, ctx.stats, ctx.identity).roles;
  const enough = roles.filter((r) => want[r] > 0 && (ctx.stats.roles[r] ?? 0) >= want[r]);
  const mine = gradeCard(card, ctx.pool?.get(card.name), deck, undefined, ctx.peers);
  const fills = roles.some((r) => want[r] > 0 && (ctx.stats.roles[r] ?? 0) < want[r]) ? C.fillsGap : 0;
  const value = worth(card, mine) + fills;
  return fits.map((c) => {
    const opens = c.short.filter((r) => !roles.includes(r)); // gaps the new card doesn't cover
    const theirs = rolesOf(c.card);
    const at = c.worth + opens.length * C.roleKeep;
    const gain = value - at, clear = gain >= C.clearGain;
    const same = theirs.find((r) => enough.includes(r));
    const job = same && tuning.roles.find((r) => r.key === same)?.label.toLowerCase();
    const why = opens.length ? c.why
      : !clear ? 'A close call. Your deck has nothing clearly weaker'
        : (c.grades && weakness(c.card, c.grades)) || (job ? `You have enough ${job}, and this is weaker` : GENERIC);
    return { ...c, gain, clear, why, sort: at - (same ? C.sameJob : 0) };
  }).sort((a, b) => a.sort - b.sort || a.card.name.localeCompare(b.card.name)).slice(0, max);
}
