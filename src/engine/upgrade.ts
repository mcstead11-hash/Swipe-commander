import { overBudget, priceOf, money } from './budget';
import { tuning } from '../config/tuning';
import type { Card } from '../data/types';
import { cached } from '../data/cards';
import type { Candidate } from '../sources/types';
import { scoreCard, excluded, type ScoreContext, type Scored } from './score';
import { rolesOf } from './roles';
import { isPowerCard } from './power';
import { targets, roleFits } from './stats';

/** Upgrade mode: cut/add pairs for a goal (power up/down, budget, theme). */

/** How well a card matches a free-text upgrade goal (via the deck vision). */
const goalFit = (s: Scored) => (s.signals.vision || 0) + (s.signals.visionPerfect || 0) * 1.5 + (s.signals.theme || 0) + (s.signals.lookingFor || 0) + (s.signals.mechanicOverlap || 0) * 0.3;

export interface UpgradePair { cut: Scored; add: Scored; note: string; alts: Scored[] }

/** Deck cards (non-land, non-commander) ordered best-to-cut first for this goal. */
export function rankCuts(goal: string, pool: Map<string, Candidate>, ctx: ScoreContext): { cuts: Scored[]; sctx: ScoreContext } {
  const g = tuning.upgradeGoals[goal] || tuning.upgradeGoals.powerUp;
  const weights = { ...tuning.weights, ...g.weights, roleGap: 0, curveFit: 0, curveOver: 0 };
  const sctx = { ...ctx, weights };
  const deckCards = ctx.deck.cards
    .filter((c) => c.board === 'main')
    .map((c) => cached(c.name))
    .filter((c): c is Card => !!c && !c.isLand && !ctx.deck.commanders.includes(c.name));

  const cutScore = (s: Scored): number => {
    switch (g.cutBias) {
      case 'strongest': return -((s.signals['edhrec.inclusion'] || 0) + (s.signals['scryfall.popularity'] || 0) + (s.card.gameChanger ? 2 : 0) + (isPowerCard(s.card) ? 1 : 0));
      case 'priciest': return -(priceOf(s.card) || 0);
      case 'offTheme': return (s.signals.theme || 0) + (s.signals['edhrec.theme'] || 0) + (s.signals.affinity || 0);
      case 'offGoal': return goalFit(s) * 10 + s.score; // least on-goal first; among those, the weakest card
      default: return s.score;
    }
  };
  // Never offer to cut a card you marked as what you're looking for (🎯).
  const keep = new Set(ctx.deck.vision?.perfect || []);
  const cuts = deckCards.filter((c) => !keep.has(c.name)).map((c) => scoreCard(c, pool.get(c.name), sctx)).sort((a, b) => cutScore(a) - cutScore(b));
  return { cuts, sctx };
}

export function upgradePairs(
  goal: string,
  pool: Map<string, Candidate>,
  candidates: Card[],
  ctx: ScoreContext,
  identity: string[],
  dismissed: Set<string>,
  limit = 30,
): UpgradePair[] {
  const g = tuning.upgradeGoals[goal];
  if (!g) return [];
  const { cuts, sctx } = rankCuts(goal, pool, ctx);
  const adds = candidates
    // The deck cap is checked per pair below, with the cut's price freed up (a deck already at its
    // cap can still swap down). The per-card cap and everything else apply here.
    .filter((c) => !c.isLand && !excluded(c, ctx.deck, ctx.stats, identity, Infinity))
    .map((c) => scoreCard(c, pool.get(c.name), sctx))
    .sort((a, b) => b.score - a.score);

  const used = new Set<string>();
  const pairs: UpgradePair[] = [];
  if (goal === 'best') pairs.push(...gapFixes(cuts, adds, ctx, identity, dismissed, used, limit));
  const fixedCuts = new Set(pairs.map((p) => p.cut.card.name));
  for (const cut of cuts) {
    if (fixedCuts.has(cut.card.name)) continue;
    if (pairs.length >= limit) break;
    const cutRoles = rolesOf(cut.card);
    const add = adds.find((a) => {
      if (used.has(a.card.name) || dismissed.has(cut.card.name + '>' + a.card.name)) return false;
      if (cutRoles.length && !a.roles.some((r) => cutRoles.includes(r))) return false;
      const addPrice = priceOf(a.card), cutPrice = priceOf(cut.card) ?? 0;
      if (goal === 'budget' && (addPrice == null || addPrice >= cutPrice * tuning.upgrade.budgetMaxShare)) return false;
      if (overBudget(a.card, ctx.deck, ctx.stats, cutPrice, true)) return false;
      if ((goal === 'powerUp' || goal === 'best') && a.score < cut.score + tuning.upgrade.minGain) return false; // a clear upgrade, not a sidegrade
      if (goal === 'powerDown' && (a.signals['scryfall.popularity'] || 0) >= (cut.signals['scryfall.popularity'] || 0)) return false;
      if (goal === 'custom' && goalFit(a) <= goalFit(cut)) return false;
      if (goal === 'theme' && (a.signals.theme || 0) + (a.signals['edhrec.theme'] || 0) <= (cut.signals.theme || 0) + (cut.signals['edhrec.theme'] || 0)) return false;
      return true;
    });
    if (!add) continue;
    used.add(add.card.name);
    const role = cutRoles[0] ? tuning.roles.find((r) => r.key === cutRoles[0])?.label.toLowerCase() : '';
    const why: Record<string, string> = {
      strongest: 'One of the strongest cards in the deck', weakest: 'Weakest fit in the deck',
      offTheme: 'Least on-theme card', offGoal: 'Least in line with your goal', priciest: 'One of the priciest cards',
    };
    let note = role ? `Same role: ${role}` : why[g.cutBias] || 'Weakest fit in the deck';
    if (goal === 'custom') note = add.reasons.find((r) => /vision|theme|🎯/.test(r)) || note;
    const cp = priceOf(cut.card), ap = priceOf(add.card);
    if (goal === 'budget' && cp != null && ap != null) note = `Saves ${money(cp - ap)}`;
    // Other cards that could make room for the same add: same role first, then the next-weakest overall.
    const addRoles = add.roles;
    const others = cuts.filter((c) => c !== cut);
    const sameRole = others.filter((c) => addRoles.length && c.roles.some((r) => addRoles.includes(r)));
    const alts = [...sameRole, ...others.filter((c) => !sameRole.includes(c))].slice(0, tuning.upgrade.cutOptions);
    pairs.push({ cut, add, note, alts });
  }
  return pairs;
}

/**
 * Best Swaps, first step: roles the deck is light on (same bar as Stats' "Light on" notes) each get adds
 * for that role, up to the shortfall. The cut comes from a role the deck is heavy on, else a card that
 * does no tracked job, else the weakest card outside the light roles.
 */
function gapFixes(cuts: Scored[], adds: Scored[], ctx: ScoreContext, identity: string[], dismissed: Set<string>, used: Set<string>, limit: number): UpgradePair[] {
  const t = targets(ctx.baseline, ctx.stats, identity);
  const never = tuning.analytics.neverLight as readonly string[];
  const short = tuning.roles
    .filter((r) => roleFits(r.key, identity) && !never.includes(r.key) && t.roles[r.key] >= 1)
    .map((r) => ({ key: r.key, label: r.label.toLowerCase(), want: t.roles[r.key], have: ctx.stats.roles[r.key] || 0 }))
    .filter((r) => r.have / r.want < tuning.notes.lightBelow)
    .sort((a, b) => a.have / a.want - b.have / b.want);
  if (!short.length) return [];
  const lightKeys = new Set(short.map((r) => r.key));
  const heavy = new Set(tuning.roles.filter((r) => t.roles[r.key] > 0 && (ctx.stats.roles[r.key] || 0) > t.roles[r.key]).map((r) => r.key));
  const freeCut = (c: Scored) => !c.roles.some((r) => lightKeys.has(r));
  const cutOrder = [
    ...cuts.filter((c) => freeCut(c) && c.roles.length && c.roles.every((r) => heavy.has(r))),
    ...cuts.filter((c) => freeCut(c) && !c.roles.length),
    ...cuts.filter(freeCut),
  ];
  const cutUsed = new Set<string>();
  // Keeping your card means no to that add for this role, not "same add, different cut".
  const passed = new Set([...dismissed].map((k) => k.slice(k.indexOf('>') + 1)));
  const pairs: UpgradePair[] = [];
  for (const r of short) {
    let need = Math.ceil(r.want - r.have);
    for (const add of adds) {
      if (need <= 0 || pairs.length >= limit) break;
      if (used.has(add.card.name) || passed.has(add.card.name) || !add.roles.includes(r.key)) continue;
      const cut = cutOrder.find((c) => !cutUsed.has(c.card.name)
        && !overBudget(add.card, ctx.deck, ctx.stats, priceOf(c.card) ?? 0, true));
      if (!cut) return pairs;
      used.add(add.card.name);
      cutUsed.add(cut.card.name);
      const alts = cutOrder.filter((c) => c !== cut && !cutUsed.has(c.card.name)).filter((c, i, a) => a.indexOf(c) === i).slice(0, tuning.upgrade.cutOptions);
      pairs.push({ cut, add, alts, note: `Light on ${r.label} (${+r.have.toFixed(1)} of ${r.want})` });
      need--;
    }
  }
  return pairs;
}
