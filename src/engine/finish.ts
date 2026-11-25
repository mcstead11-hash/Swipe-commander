import { tuning } from '../config/tuning';
import type { Baseline, Card, Color, Deck, DeckCard, Settings } from '../data/types';
import type { Candidate } from '../sources/types';
import type { Combo } from '../sources/spellbook';
import { cached, isBasic } from '../data/cards';
import { deckStats, targets, bracketStatus, bracketFlags } from './stats';
import { rank, deckFeatureCounts, type Scored } from './score';
import { comboPieces, comboMode } from './combos';

/** "Finish my deck": fill open slots to 100 with spells (toward role targets), then lands. */

export interface FinishAdd {
  name: string;
  qty: number;
  group: string; // role label, "Synergy", "Lands" or "Basic lands"
  reason: string;
  kind: 'spell' | 'land' | 'basic';
}

export interface FinishInput {
  deck: Deck;
  baseline: Baseline;
  settings: Settings;
  pool: Map<string, Candidate>;
  poolCards: Card[];
  landCards: Card[];
  identity: Color[];
  combos: { included: Combo[]; almost: Combo[] };
}

export interface FinishPlan {
  adds: FinishAdd[];
  spellsWanted: number;
  landsWanted: number;
  alternates: Scored[]; // ranked leftover spells, for swaps
  landAlternates: Scored[];
}

export const BASICS: Record<string, string> = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };

function groupOf(s: Scored): string {
  const gap = s.reasons.find((r) => r.startsWith('Fills '));
  if (gap) {
    const role = tuning.roles.find((r) => gap.toLowerCase().startsWith('fills ' + r.label.toLowerCase()));
    if (role) return role.label;
  }
  const first = tuning.roles.find((r) => s.roles.includes(r.key));
  return first && !s.signals.vision && !s.signals.mechanicOverlap ? first.label : 'Synergy';
}

/** Cards that would break the bracket (while within it) or, with combos off, complete an infinite. */
function blocker(deck: Deck, input: FinishInput, stats: ReturnType<typeof deckStats>) {
  const status = bracketStatus(deck, stats, input.combos.included);
  const pieces = comboMode(deck) === 'off' ? comboPieces(input.combos.almost, deck) : new Map();
  return (card: Card) => bracketFlags(card, deck, stats, status, input.combos.almost).length > 0 || pieces.has(card.name);
}

const withCards = (deck: Deck, cards: DeckCard[]): Deck => ({ ...deck, cards });

export function planFinish(input: FinishInput): FinishPlan {
  const { baseline, settings, pool, identity } = input;
  let deck = input.deck;
  let stats = deckStats(deck);
  const t = targets(baseline);
  const landsWanted = Math.max(0, Math.ceil(t.lands - stats.lands));
  const open = Math.max(0, 100 - stats.size);
  const spellsWanted = Math.max(0, open - Math.min(open, landsWanted));
  const adds: FinishAdd[] = [];
  const mk = (d: Deck) => ({ deck: d, stats: deckStats(d), baseline, settings, deckFeatures: deckFeatureCounts(d, cached) });

  // Spells: greedy, re-ranking after each pick so role gaps and curve update.
  let shortlist = rank(input.poolCards.filter((c) => !c.isLand), pool, mk(deck), identity).slice(0, tuning.finish.poolDepth).map((s) => s.card);
  let leftovers: Scored[] = [];
  for (let i = 0; i < spellsWanted; i++) {
    const isBlocked = blocker(deck, input, stats);
    const ranked = rank(shortlist, pool, mk(deck), identity).filter((s) => !isBlocked(s.card));
    const best = ranked[0];
    if (!best) break;
    adds.push({ name: best.card.name, qty: 1, group: groupOf(best), reason: best.reasons[0] || '', kind: 'spell' });
    deck = withCards(deck, [...deck.cards, { name: best.card.name, qty: 1, board: 'main', addedBy: 'finish' }]);
    stats = deckStats(deck);
    shortlist = shortlist.filter((c) => c !== best.card);
    leftovers = ranked.slice(1);
  }

  // Lands: up to the land target (never pad with lands when spells ran out),
  // some nonbasics, the rest basics split by pips.
  const landCap = () => Math.min(Math.max(0, 100 - stats.size), Math.max(0, Math.ceil(t.lands - stats.lands)));
  let landSlots = landCap();
  const share = identity.length <= 1 ? tuning.finish.nonbasicShareMono : tuning.finish.nonbasicShareMulti;
  const nonbasicCount = Math.round(landSlots * share);
  const landBlocked = blocker(deck, input, stats);
  const landRank = rank(input.landCards.filter((c) => !isBasic(c.name)), pool, mk(deck), identity).filter((s) => !landBlocked(s.card));
  for (const s of landRank.slice(0, nonbasicCount)) {
    adds.push({ name: s.card.name, qty: 1, group: 'Lands', reason: s.reasons[0] || '', kind: 'land' });
    deck = withCards(deck, [...deck.cards, { name: s.card.name, qty: 1, board: 'main', addedBy: 'finish' }]);
  }
  stats = deckStats(deck);
  landSlots = landCap();
  const basics = identity.length ? identity.map((c) => BASICS[c]) : ['Wastes'];
  const totalPips = identity.reduce((s, c) => s + stats.pips[c], 0);
  let left = landSlots;
  basics.forEach((b, i) => {
    const c = identity[i];
    const share = totalPips ? (stats.pips[c] || 0) / totalPips : 1 / basics.length;
    const n = i === basics.length - 1 ? left : Math.min(left, Math.round(landSlots * share));
    left -= n;
    if (n > 0) adds.push({ name: b, qty: n, group: 'Basic lands', reason: c ? `Split by ${c} pips` : '', kind: 'basic' });
  });

  return { adds, spellsWanted, landsWanted, alternates: leftovers, landAlternates: landRank.slice(nonbasicCount) };
}

/** Merge the accepted adds into the deck's card list (basics stack onto existing copies). */
export function applyAdds(cards: DeckCard[], adds: { name: string; qty: number }[]): DeckCard[] {
  const out = cards.map((c) => ({ ...c }));
  for (const a of adds) {
    const i = out.findIndex((c) => c.name === a.name && c.board === 'main');
    if (i >= 0) out[i].qty += a.qty;
    else {
      const m = out.findIndex((c) => c.name === a.name && c.board === 'maybe');
      if (m >= 0) out.splice(m, 1);
      out.push({ name: a.name, qty: a.qty, board: 'main', addedBy: 'finish' });
    }
  }
  return out;
}
