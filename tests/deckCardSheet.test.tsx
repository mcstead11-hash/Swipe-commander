import { beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { DeckCardSheet } from '../src/ui/DeckCardSheet';
import type { Card, Deck } from '../src/data/types';
import { card } from './fixtures';

const boss = card('Boss', { typeLine: 'Legendary Creature — Bird' });
const bolt = card('Lightning Bolt');
const maybe = card('Shock');
const island = card('Island', { typeLine: 'Basic Land — Island', isLand: true });
const deck = {
  id: 'd', name: 'D', commanders: ['Boss'], mode: 'build', bracket: 3, theme: '', skipped: [], history: [], affinity: {}, createdAt: 0, updatedAt: 0,
  cards: [{ name: 'Boss', qty: 1, board: 'main' }, { name: 'Lightning Bolt', qty: 1, board: 'main' }, { name: 'Shock', qty: 1, board: 'maybe' }, { name: 'Island', qty: 9, board: 'main' }],
} as unknown as Deck;

const html = (c: Card) => renderToStaticMarkup(<DeckCardSheet card={c} onClose={() => {}} />);

describe('cutting from a card opened on Stats', () => {
  beforeEach(() => {
    seedCards([boss, bolt, maybe, island]);
    // Static rendering reads the store's first state, so change that one.
    Object.assign(useStore.getInitialState(), { decks: [deck], currentDeckId: 'd' });
    useStore.setState({ decks: [deck], currentDeckId: 'd' });
  });

  it('offers Cut for the deck\'s own cards, one copy at a time for basics', () => {
    expect(html(bolt)).toContain('>Cut<');
    expect(html(island)).toContain('>Cut One<');
  });

  it('never offers it for a commander or a Maybe', () => {
    expect(html(boss)).not.toContain('>Cut');
    expect(html(maybe)).not.toContain('>Cut');
  });

  it('is the sheet every list of deck cards opens', () => {
    for (const f of ['StatsView', 'OverviewView', 'LandsView']) expect(readFileSync(new URL(`../src/ui/${f}.tsx`, import.meta.url), 'utf8'), f).toContain('<DeckCardSheet');
  });
});
