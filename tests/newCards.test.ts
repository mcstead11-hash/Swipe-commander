import { describe, it, expect, beforeEach } from 'vitest';
import { seedCards } from '../src/data/cards';
import { cutOrder, cutsFor } from '../src/engine/cut';
import { deckStats } from '../src/engine/stats';
import { useStore } from '../src/state/store';
import { baseline, card, deck, settings } from './fixtures';
import type { DeckCard } from '../src/data/types';

/** New cards on Home (ui/Returns.tsx NewCardsSheet): deciding on a card for a deck that isn't open. */
const entry = (name: string, qty = 1): DeckCard => ({ name, qty, board: 'main', addedBy: 'swipe' });
const kill = { typeLine: 'Instant', oracle: 'Destroy target creature.', identity: ['G'] as never };
const cmdr = card('Cmdr', { typeLine: 'Legendary Creature — Elf', identity: ['G'] });
const forest = card('Forest', { typeLine: 'Basic Land — Forest', isLand: true });
const zap = card('Old Zap', { ...kill, edhrecRank: 9000 });
const star = card('Star Zap', { ...kill, edhrecRank: 19000 });
const bear = card('Bear', { typeLine: 'Creature — Bear', oracle: 'Vigilance', identity: ['G'], edhrecRank: 20000 });
const newZap = card('New Zap', kill);
const newLand = card('New Land', { typeLine: 'Land', oracle: '{T}: Add {G}.', isLand: true });
seedCards([cmdr, forest, zap, star, bear, newZap, newLand]);
const full = () => deck({ id: 'full', commanders: ['Cmdr'], cards: [entry('Old Zap'), entry('Star Zap'), entry('Bear'), entry('Forest', 96)], vision: { picks: [], features: [], perfect: ['Star Zap'] } });
const cuts = (c: typeof newZap) => cutsFor(c, full(), cutOrder(full(), deckStats(full()), baseline, new Map()), { stats: deckStats(full()), baseline }).map((x) => x.card.name);
const get = () => useStore.getState().decks.find((d) => d.id === 'full')!;
const size = () => get().commanders.length + get().cards.reduce((n, c) => n + (c.board === 'main' ? c.qty : 0), 0);

describe('New cards for a deck that is not open', () => {
  beforeEach(() => useStore.setState({ decks: [full(), deck({ id: 'open' })], currentDeckId: 'open', settings }));

  it('short on removal: the weakest card goes, and never a star pick, and a land for a land', () => {
    expect(cuts(newZap)).toEqual(['Bear', 'Old Zap']);
    expect(cuts(newLand)).toEqual(['Forest']);
  });

  it('a yes at 100 only adds: nothing leaves the deck, not even a basic for a land, and undo puts it back', () => {
    const before = get();
    const undo = useStore.getState().decideNew('full', 'New Zap', 'right');
    const undo2 = useStore.getState().decideNew('full', 'New Land', 'right');
    expect(size()).toBe(102);
    for (const c of before.cards) expect(get().cards).toContainEqual(c);
    undo2(); undo();
    expect(get().cards).toEqual(before.cards);
    expect(get().history).toEqual(before.history);
    expect(get().cutKept).toEqual(before.cutKept);
    expect(useStore.getState().settings.pickCounts).toEqual(settings.pickCounts);
  });

  it('the cut flow after it does not ask about the card you just added', () => {
    useStore.getState().decideNew('full', 'New Zap', 'right');
    const names = cutOrder(get(), deckStats(get()), baseline, new Map()).map((c) => c.card.name);
    expect(names).not.toContain('New Zap');
    expect(names).toContain('Old Zap');
  });

  it('skip and Maybe change that deck only', () => {
    useStore.getState().decideNew('full', 'New Zap', 'left');
    useStore.getState().decideNew('full', 'New Land', 'up');
    expect(get().skipped).toContain('New Zap');
    expect(get().cards.find((c) => c.name === 'New Land')?.board).toBe('maybe');
    expect(size()).toBe(100);
    expect(useStore.getState().decks.find((d) => d.id === 'open')!.skipped).toEqual([]);
  });
});
