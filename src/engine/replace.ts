import { tuning } from '../config/tuning';
import type { Baseline, Card, Color, DeadWhy, Deck, Settings } from '../data/types';
import type { Candidate } from '../sources/types';
import { priceOf } from './budget';
import { deadCount } from './games';
import { goalFeaturesOn } from './goalBodies';
import { gradeCard, type PeerIndex } from './quality';
import { conditionalRoles } from './reliable';
import { rolesOf } from './roles';
import { excluded, scoreCard, type Scored } from './score';
import type { DeckStats } from './stats';

export interface ReplaceContext {
  deck: Deck; stats: DeckStats; baseline: Baseline; settings: Settings; identity: Color[];
  pool: Map<string, Candidate>; poolCards: Card[]; landCards: Card[]; peers?: PeerIndex;
}

/**
 * Find Replacement: cards doing the same job at a similar cost and price, best first. `why` says what was wrong with
 * the old one ("How did it play?"): too slow = only clearly cheaper cards, needed help = cards that work on their own,
 * too weak = only better cards.
 */
export function replacements(original: Card, ctx: ReplaceContext, why?: DeadWhy): Scored[] {
  const S = tuning.swap;
  const roles = rolesOf(original);
  const was = priceOf(original);
  const maxPrice = (priceOf(original, undefined, null) ?? 1) * S.priceFactor + S.priceSlack;
  const grade = (c: Card) => gradeCard(c, ctx.pool.get(c.name), ctx.deck, undefined, ctx.peers);
  const bar = why === 'weak' && !original.isLand ? grade(original).quality : 0;
  const costFits = (c: Card, wide: boolean) => {
    if (original.isLand) return true;
    // A real step cheaper: a 7-drop doesn't fix an 8-drop. A 1-drop has nowhere to go but its own cost.
    if (why === 'slow') return c.mv <= Math.max(1, original.mv - (original.mv >= tuning.games.slowFrom ? 2 : 1));
    return c.mv <= original.mv + S.mvRange && (wide || c.mv >= original.mv - S.mvRange);
  };
  const answers = (c: Card) => {
    if (original.isLand) return true;
    if (why === 'help') return !conditionalRoles(c).length && !grade(c).strength?.missing;
    if (why === 'weak') return grade(c).quality > bar;
    return true;
  };
  const all = (original.isLand ? ctx.landCards : ctx.poolCards)
    .filter((c) => c.name !== original.name && !excluded(c, ctx.deck, ctx.stats, ctx.identity, was ?? 0)) // the swapped-out card's price is freed
    .filter((c) => !deadCount(ctx.deck, c.name)) // it already let you down in this deck
    .filter((c) => (priceOf(c) ?? 0) <= maxPrice)
    .filter((c) => !roles.length || rolesOf(c).some((r) => roles.includes(r)))
    .filter(answers);
  // Few cards do the same job at 8 mana: when none do, cheaper ones count too.
  const near = all.filter((c) => costFits(c, false));
  return (near.length ? near : all.filter((c) => costFits(c, true)))
    .map((c) => scoreCard(c, ctx.pool.get(c.name), ctx))
    .sort((a, b) => b.score - a.score)
    .slice(0, S.size);
}

/** Find Cards for what a game's note asked for: the best fits for each part, taking turns so one doesn't crowd out the rest. */
export function askedCards(wants: string[], ctx: ReplaceContext): Scored[] {
  const open = ctx.poolCards.filter((c) => !c.isLand && !excluded(c, ctx.deck, ctx.stats, ctx.identity) && !deadCount(ctx.deck, c.name));
  const lists = wants.map((f) => open.filter((c) => goalFeaturesOn(c, [f]).includes(f)).map((c) => scoreCard(c, ctx.pool.get(c.name), ctx)).sort((a, b) => b.score - a.score));
  const out = new Map<string, Scored>();
  for (let i = 0; out.size < tuning.games.findCards && lists.some((l) => l[i]); i++) for (const l of lists) if (l[i] && !out.has(l[i].card.name)) out.set(l[i].card.name, l[i]);
  return [...out.values()].slice(0, tuning.games.findCards);
}

/** "Removal · 5 less mana": the job both cards do and how the cost changes. */
export function replaceLine(original: Card, card: Card): string {
  const mine = rolesOf(original);
  const shared = tuning.roles.find((r) => mine.includes(r.key) && rolesOf(card).includes(r.key))?.label;
  const d = original.isLand || card.isLand ? 0 : Math.round(card.mv - original.mv);
  const cost = d ? `${Math.abs(d)} ${d < 0 ? 'less' : 'more'} mana` : original.isLand ? '' : 'Same cost';
  return [shared, cost].filter(Boolean).join(' · ');
}
