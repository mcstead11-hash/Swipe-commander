import { beforeEach, describe, expect, it } from 'vitest';
import { seedCards } from '../src/data/cards';
import { listedCards, listTurn, startedFrom } from '../src/engine/listFeed';
import { deckStats } from '../src/engine/stats';
import { swipeDeck } from '../src/engine/swipe';
import { useStore } from '../src/state/store';
import { tuning } from '../src/config/tuning';
import type { Deck } from '../src/data/types';
import { card, deck, settings } from './fixtures';

const legend = (n: string) => card(n, { typeLine: 'Legendary Creature — Elf', identity: ['G'] });
const cards = [legend('Lead'), legend('Other Lead'), card('Elf Scout', { identity: ['G'] }), card('Elf Song', { identity: ['G'] }),
  card('Red Thing', { identity: ['R'] }), card('Elf Grove', { typeLine: 'Land', isLand: true, identity: ['G'] })];
seedCards(cards);
const list = { id: 'l1', name: 'Commanders to Try', cards: cards.map((c) => c.name), updatedAt: 1, list: true };
const from = (over: Partial<Deck> = {}) => deck({ commanders: ['Lead'], fromList: 'l1', ...over });
const names = (d: Deck, lands = false, packages = [list]) => listedCards(d, packages, deckStats(d), ['G'], lands).map((c) => c.name);

describe('cards from the list a commander came from', () => {
  beforeEach(() => useStore.setState({ packages: [] }));
  it('are its on-color cards, not its other commanders; lands wait for the Lands tab', () => {
    expect(names(from())).toEqual(['Elf Scout', 'Elf Song']);
    expect(names(from(), true)).toEqual(['Elf Grove']);
  });
  it('need a deck started from the list, and the list to still be there', () => {
    expect(names(from({ fromList: undefined }))).toEqual([]);
    expect(names(from(), false, [])).toEqual([]);
    expect(names(from({ mode: 'upgrade' }))).toEqual([]);
  });
  it('get one look each, whichever way you swipe', () => {
    for (const dir of ['left', 'right', 'up'] as const) expect(names(swipeDeck(from(), settings, 'Elf Scout', dir).deck)).toEqual(['Elf Song']);
    expect(names(from({ skipped: ['Elf Scout'] }))).toEqual(['Elf Song']); // skipped long ago, off the history
  });
  it('take about their share of turns, never the first cards, and the same turn every time', () => {
    const turns = ['a', 'b', 'c', 'd', 'e'].map((id) => Array.from({ length: 1000 }, (_, i) => listTurn(from({ id }), i)));
    for (const t of turns) {
      expect(t.slice(0, tuning.listFeed.after)).not.toContain(true);
      expect(Math.abs(t.filter(Boolean).length / 1000 - tuning.listFeed.share)).toBeLessThan(0.05);
    }
    expect(turns[0]).not.toEqual(turns[1]);
    expect(listTurn(from({ id: 'a' }), 7)).toBe(turns[0][7]);
  });
  it('the new deck remembers its list', () => {
    const d = useStore.getState().createDeck({ commanders: ['Lead'], fromList: 'l1' });
    expect(startedFrom(d, [list])?.name).toBe('Commanders to Try');
  });
});
