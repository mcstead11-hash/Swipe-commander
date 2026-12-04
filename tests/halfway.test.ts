import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { halfwayDue, halfwayThemes, spellProgress, thinThemes } from '../src/engine/halfway';
import { deckStats } from '../src/engine/stats';
import { setThemeOn } from '../src/engine/direction';
import type { Card, DeckCard } from '../src/data/types';
import { card, deck } from './fixtures';

// Halfway check-in: once per deck, when about half the spell slots are filled, show what the deck is about.
const LF = (i: number) => card('Landfall ' + i, { typeLine: 'Creature — Beast', oracle: 'Landfall — Whenever a land you control enters, put a +1/+1 counter on target creature.', keywords: ['Landfall'] });
const filler = (i: number) => card('Filler ' + i, { typeLine: 'Artifact', oracle: '{T}: Add {C}.', producedMana: ['C'] });
const tok = card('Token Maker', { typeLine: 'Enchantment', oracle: 'At the beginning of your upkeep, create a 1/1 white Soldier creature token.' });
const cmdr = card('Cmdr', { typeLine: 'Legendary Creature — Elf', oracle: 'Vigilance' });
const all: Card[] = [cmdr, tok, ...Array.from({ length: 12 }, (_, i) => LF(i)), ...Array.from({ length: 60 }, (_, i) => filler(i))];
seedCards(all);
const main = (names: string[]): DeckCard[] => names.map((name) => ({ name, qty: 1, board: 'main' }));
const build = (n: number) => main([...Array.from({ length: 12 }, (_, i) => 'Landfall ' + i), ...Array.from({ length: n - 12 }, (_, i) => 'Filler ' + i)]);

describe('halfway check-in', () => {
  it('spell slots are 100 minus commander minus the land target', () => {
    const d = deck({ cards: build(20) });
    const { spells, slots } = spellProgress(d, deckStats(d));
    expect(spells).toBe(20);
    expect(slots).toBe(100 - 1 - 38);
  });
  it('shows at half the spells, once, and not for imports already well past it', () => {
    const before = deck({ cards: build(29) });
    expect(halfwayDue(before, deckStats(before))).toBe(false);
    const at = deck({ cards: build(33) });
    expect(halfwayDue(at, deckStats(at))).toBe(true);
    expect(halfwayDue({ ...at, halfwayCheck: true }, deckStats(at))).toBe(false);
    expect(halfwayDue({ ...at, mode: 'upgrade' }, deckStats(at))).toBe(false);
    const imported = deck({ cards: build(55) });
    expect(halfwayDue(imported, deckStats(imported))).toBe(false);
  });
  it("lists the deck's real themes with counts and calls out a chosen theme that's still light", () => {
    const d = deck({ cards: build(33), vision: { picks: [], features: ['theme:tokens'] } });
    const ts = halfwayThemes(d);
    const lf = ts.find((t) => t.label === 'Landfall')!;
    expect(lf).toBeTruthy();
    expect(lf.count).toBe(12);
    expect(lf.inDeck).toBe(true);
    expect(lf.on).toBe(false); // not in the vision yet: shown greyed, a tap turns it on
    const tokens = ts.find((t) => t.key === 'tokens')!;
    expect(tokens.on).toBe(true);
    expect(tokens.count).toBe(0);
    expect(thinThemes(ts).map((t) => t.key)).toEqual(['tokens']);
  });
  it('turning a deck theme on puts it in the vision so it steers', () => {
    const d = deck({ cards: build(33), vision: { picks: [], features: [] } });
    const lf = halfwayThemes(d).find((t) => t.label === 'Landfall')!;
    expect(lf.features.length).toBeGreaterThan(0);
    const v = setThemeOn(d.vision!, lf.features, true);
    expect(halfwayThemes({ ...d, vision: v }).find((t) => t.label === 'Landfall')!.on).toBe(true);
  });
});
