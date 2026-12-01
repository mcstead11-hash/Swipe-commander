import { describe, it, expect } from 'vitest';
import { seedCards, cached } from '../src/data/cards';
import { stapleRoles, stapleOptions, planFinish, applyAdds } from '../src/engine/finish';
import { deckStats, deckNotes, needsCleanWipe } from '../src/engine/stats';
import { scoreCard, deckFeatureCounts } from '../src/engine/score';
import type { Card } from '../src/data/types';
import { card, deck, settings, baseline } from './fixtures';

const B = { identity: ['B'] as Card['identity'], manaCost: '{1}{B}' };
const cmdr = card('Wipe Cmdr', { typeLine: 'Legendary Creature — Zombie', ...B, mv: 3 });
const filler = Array.from({ length: 70 }, (_, i) => card('Bear ' + i, { ...B, typeLine: 'Creature — Zombie', oracle: 'Menace', mv: (i % 4) + 1 }));
const flyWipes = Array.from({ length: 6 }, (_, i) => card('Fly Wipe ' + i, { ...B, typeLine: 'Sorcery', oracle: 'Destroy all creatures with flying.', mv: 4, edhrecRank: 50 + i }));
const wrath = card('Clean Wipe', { ...B, typeLine: 'Sorcery', oracle: "Destroy all creatures. They can't be regenerated.", mv: 4, edhrecRank: 900 });
seedCards([cmdr, ...filler, ...flyWipes, wrath]);

const dc = (name: string) => ({ name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const });
const input = (extra: string[] = [], n = 40) => ({
  deck: deck({ commanders: ['Wipe Cmdr'], cards: [...filler.slice(0, n), ...flyWipes.slice(0, 3)].map((c) => dc(c.name)).concat(extra.map(dc)) }),
  baseline, settings, pool: new Map(), poolCards: [...filler.slice(n), ...flyWipes.slice(3), wrath], landCards: [], identity: ['B'] as Card['identity'],
  combos: { included: [], almost: [] },
});

describe('a deck wants one wipe that clears every creature (Matt 2026-12-01)', () => {
  it('conditional wipes count as board wipes but not as the clean one', () => {
    const st = deckStats(input([], 60).deck);
    expect(st.roles.wipe).toBe(3);
    expect(st.cleanWipes).toEqual([]);
    expect(needsCleanWipe(st, 3)).toBe(true);
    expect(deckNotes(st, baseline, ['B'])).toContain('No board wipe that clears every creature yet');
    expect(needsCleanWipe(deckStats(input(['Clean Wipe']).deck), 3)).toBe(false);
  });
  it('the feed nudges unconditional wipes up while there are none', () => {
    const inp = input();
    const ctx = { deck: inp.deck, stats: deckStats(inp.deck), baseline, settings, deckFeatures: deckFeatureCounts(inp.deck, cached), phase: 1 };
    const s = scoreCard(wrath, undefined, ctx);
    expect(s.signals.cleanWipe).toBe(1);
    expect(s.reasons.some((r) => r.startsWith('Wipes every creature'))).toBe(true);
    expect(scoreCard(flyWipes[4], undefined, ctx).signals.cleanWipe).toBeUndefined();
    const done = input(['Clean Wipe']);
    expect(scoreCard(wrath, undefined, { ...ctx, deck: done.deck, stats: deckStats(done.deck) }).signals.cleanWipe).toBeUndefined();
  });
  it('Finish still offers a wipe round with one in it, even when the wipe count is met', () => {
    const inp = input();
    expect(stapleRoles(inp).map((r) => r.role)).toContain('wipe');
    expect(stapleOptions(inp, 'wipe').map((s) => s.card.name)).toContain('Clean Wipe');
    expect(stapleRoles(input(['Clean Wipe'])).map((r) => r.role)).not.toContain('wipe');
  });
  it('Finish adds one when the deck has none', () => {
    const inp = input();
    const plan = planFinish(inp);
    expect(plan.adds.map((a) => a.name)).toContain('Clean Wipe');
    expect(deckStats({ ...inp.deck, cards: applyAdds(inp.deck.cards, plan.adds) }).cleanWipes).toEqual(['Clean Wipe']);
  });
});
