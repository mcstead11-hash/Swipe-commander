import { describe, it, expect } from 'vitest';
import { checksOf, deckChecks, guidedOn, failedChecks } from '../src/engine/checks';
import { seedCards, cached } from '../src/data/cards';
import { deckStats } from '../src/engine/stats';
import { scoreCard, deckFeatureCounts } from '../src/engine/score';
import { card, deck, settings, baseline } from './fixtures';

const c = (name: string, oracle: string, typeLine = 'Sorcery') => card(name, { oracle, typeLine });

describe('Guided mode checks (Matt 2026-11-29)', () => {
  it('reads win conditions, answers and graveyard hate from card text', () => {
    expect(checksOf(c('Craterhoof-ish', 'When this enters, creatures you control get +X/+X and gain trample until end of turn.', 'Creature — Beast'))).toContain('winCon');
    expect(checksOf(c('Exsanguinate', 'Each opponent loses X life. You gain life equal to the life lost this way.'))).toContain('winCon');
    expect(checksOf(c('Swords to Plowshares', 'Exile target creature. Its controller gains life equal to its power.', 'Instant'))).toContain('exileAnswer');
    expect(checksOf(c('Doom Blade', 'Destroy target nonblack creature.', 'Instant'))).not.toContain('exileAnswer');
    expect(checksOf(c('Chaos Warp', "The owner of target permanent shuffles it into their library, then reveals the top card of their library.", 'Instant'))).toContain('exileAnswer');
    expect(checksOf(c('Vindicate', 'Destroy target permanent.'))).toContain('landAnswer');
    expect(checksOf(card('Field of Ruin', { typeLine: 'Land', isLand: true, oracle: "{T}: Add {C}.\n{2}, {T}, Sacrifice Field of Ruin: Destroy target nonbasic land an opponent controls." }))).toContain('landAnswer');
    expect(checksOf(c('Rest in Peace', 'When Rest in Peace enters, exile all cards from all graveyards.', 'Enchantment'))).toContain('gyhate');
  });
  it('is on unless turned off', () => {
    expect(guidedOn({})).toBe(true);
    expect(guidedOn({ guided: false })).toBe(false);
  });
  it('flags what is missing, and nudges fixes only in Guided mode once the deck is along', () => {
    const fillers = Array.from({ length: 30 }, (_, i) => c(`Bear ${i}`, 'Vigilance', 'Creature — Bear'));
    const swords = c('Swords to Plowshares', 'Exile target creature. Its controller gains life equal to its power.', 'Instant');
    seedCards([...fillers, swords]);
    const d = deck({ cards: fillers.map((f) => ({ name: f.name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })) });
    const rows = deckChecks(fillers);
    expect(rows.every((r) => !r.ok)).toBe(true);
    const stats = deckStats(d);
    const ctx = (guided?: boolean) => ({ deck: d, stats, baseline, settings: { ...settings, guided }, deckFeatures: deckFeatureCounts(d, cached) });
    expect(failedChecks(stats, { guided: undefined }, () => fillers).has('exileAnswer')).toBe(true);
    expect(scoreCard(swords, undefined, ctx(undefined)).signals.checkGap).toBe(1);
    expect(scoreCard(swords, undefined, ctx(false)).signals.checkGap).toBeUndefined();
  });
});
