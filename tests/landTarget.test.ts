import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { deckStats, landTarget, suggestedLands, targets } from '../src/engine/stats';
import { spellProgress } from '../src/engine/halfway';
import { landsNeeded, spellsFull } from '../src/engine/landFeed';
import { spellSlotsLeft } from '../src/engine/maybeFeed';
import { openSpellSlots } from '../src/engine/budget';
import { basicToCut } from '../src/engine/basicCut';
import { autoFillBasics } from '../src/engine/basicFill';
import { planFinish, applyAdds, type FinishInput } from '../src/engine/finish';
import { computeBaseline } from '../src/engine/baseline';
import { tuning } from '../src/config/tuning';
import type { Card, DeckCard } from '../src/data/types';
import { card, deck } from './fixtures';

// A land target you pick for a deck drives everything the suggested 38 does, and can go under 36.
const cmdr = card('Cmdr', { typeLine: 'Legendary Creature — Elf', identity: ['G'], manaCost: '{2}{G}' });
const forest = card('Forest', { typeLine: 'Basic Land — Forest', isLand: true, producedMana: ['G'], identity: ['G'] });
const nonbasic = card('Some Land', { typeLine: 'Land', isLand: true, producedMana: ['G'] });
const spells: Card[] = Array.from({ length: 90 }, (_, i) => card('Spell ' + i, { typeLine: 'Creature — Elf', manaCost: '{2}{G}', mv: 3, identity: ['G'], edhrecRank: 500 + i }));
seedCards([cmdr, forest, nonbasic, ...spells]);
const cards = (n: number, lands: number, extra: DeckCard[] = []): DeckCard[] => [
  ...spells.slice(0, n).map((c) => ({ name: c.name, qty: 1, board: 'main' as const })),
  ...(lands ? [{ name: 'Forest', qty: lands, board: 'main' as const }] : []), ...extra,
];
const make = (n: number, lands: number, target?: number, extra?: DeckCard[]) => deck({ commanders: ['Cmdr'], cards: cards(n, lands, extra), landTarget: target });

describe('picked land target', () => {
  it('wins over the suggestion, at any number, and clearing it goes back', async () => {
    const base = await computeBaseline([]);
    for (const n of [0, 30, 42]) {
      const st = deckStats(make(40, 0, n));
      expect(landTarget(st)).toBe(n);
      expect(targets(base, st).lands).toBe(n);
      expect(suggestedLands(st)).toBe(38);
    }
    expect(landTarget(deckStats(make(40, 0)))).toBe(38);
  });
  it('moves the spell slots: halfway, spells full, maybe pile and budget', () => {
    const d = make(69, 0, 30), st = deckStats(d);
    expect(spellProgress(d, st).slots).toBe(69);
    expect(spellsFull(st)).toBe(true);
    expect(landsNeeded(st)).toBe(30);
    const fewer = deckStats(make(61, 0, 30));
    expect(spellsFull(fewer)).toBe(false); // would be full at 38
    expect(spellSlotsLeft(fewer)).toBe(8);
    expect(openSpellSlots(fewer)).toBe(8);
  });
  it('sets when a basic comes out for a new land, and how many Auto-Fill adds', () => {
    const extra: DeckCard[] = [{ name: 'Some Land', qty: 1, board: 'main' }];
    expect(basicToCut(make(40, 38, 42, extra), nonbasic, ['G'])).toBeUndefined();
    expect(basicToCut(make(40, 38, undefined, extra), nonbasic, ['G'])).toBe('Forest');
    expect(basicToCut(make(40, 32, 32, extra), nonbasic, ['G'])).toBe('Forest');
    const st = deckStats(make(40, 10, 33));
    expect(autoFillBasics(['Forest'], ['G'], st, landTarget(st), { Forest: 10 })).toEqual({ Forest: 33 });
  });
  it('Finish My Deck fills to it', async () => {
    const baseline = await computeBaseline([]);
    for (const n of [32, 41]) {
      const d = make(20, 0, n);
      const input = { deck: d, baseline, settings: { weights: { ...tuning.weights }, globalAffinity: {} }, pool: new Map(), poolCards: spells, landCards: [forest], identity: ['G'], combos: { included: [], almost: [] } } as unknown as FinishInput;
      const st = deckStats({ ...d, cards: applyAdds(d.cards, planFinish(input).adds) });
      expect(st.size).toBe(100);
      expect(st.lands).toBe(n);
    }
  });
});
