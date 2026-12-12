import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { importVision } from '../src/engine/importThemes';
import { visionThemeGroups } from '../src/engine/direction';
import type { Card, DeckCard } from '../src/data/types';
import { card, deck } from './fixtures';

// Matt 2026-12-12: an imported deck to finish gets its theme chips from the cards already in it.
const LF = (i: number) => card('Imp Landfall ' + i, { typeLine: 'Creature — Beast', oracle: 'Landfall — Whenever a land you control enters, put a +1/+1 counter on target creature.', keywords: ['Landfall'] });
const filler = (i: number) => card('Imp Filler ' + i, { typeLine: 'Artifact', oracle: '{T}: Add {C}.', producedMana: ['C'] });
const all: Card[] = [card('Cmdr', { typeLine: 'Legendary Creature — Elf', oracle: 'Vigilance' }), ...Array.from({ length: 8 }, (_, i) => LF(i)), ...Array.from({ length: 10 }, (_, i) => filler(i))];
seedCards(all);
const main = (names: string[]): DeckCard[] => names.map((name) => ({ name, qty: 1, board: 'main' }));

describe('reading an imported deck', () => {
  it("turns the list's strongest theme on as a vision chip", () => {
    const d = deck({ cards: main([...Array.from({ length: 8 }, (_, i) => 'Imp Landfall ' + i), ...Array.from({ length: 10 }, (_, i) => 'Imp Filler ' + i)]) });
    const read = importVision(d)!;
    expect(read.on).toContain('Landfall');
    expect(visionThemeGroups(read.vision).find((g) => g.label === 'Landfall')?.on).toBe(true);
  });
  it('sets nothing when the list shows no theme', () => {
    expect(importVision(deck({ cards: main(['Imp Filler 0', 'Imp Filler 1']) }))).toBeUndefined();
  });
});
