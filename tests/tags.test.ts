import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { groupCards } from '../src/engine/deckPage';
import { boardText, exportText, importedCards, lineTags, parseText } from '../src/engine/importExport';
import { deckTags } from '../src/ui/Tags';
import { card } from './fixtures';
import type { DeckCard } from '../src/data/types';

seedCards([
  card('Sol Ring', { typeLine: 'Artifact', mv: 1 }),
  card('Grizzly Bears', { typeLine: 'Creature — Bear', mv: 2 }),
  card('Forest', { typeLine: 'Basic Land — Forest', mv: 0, isLand: true }),
]);
const dc = (name: string, tags?: string[], board: DeckCard['board'] = 'main'): DeckCard => ({ name, qty: 1, board, addedBy: 'search', ...(tags ? { tags } : {}) });

describe('Your own tags and categories', () => {
  it('groups by first tag, then untagged cards by type after the tags', () => {
    const g = groupCards([dc('Sol Ring', ['Ramp', 'Rock']), dc('Grizzly Bears'), dc('Forest'), dc('Llanowar', ['Ramp'])], 'tag', 'name');
    expect(g.map((x) => x.key)).toEqual(['Ramp', 'Creatures', 'Lands']);
    expect(g[0].count).toBe(2);
  });
  it('reads Archidekt categories and Moxfield #tags from list lines, never board names', () => {
    expect(lineTags('1x Sol Ring (C21) 263 [Ramp,Draw{noDeck}]')).toEqual(['Ramp', 'Draw']);
    expect(lineTags('1 Sol Ring [Commander{top}]')).toEqual([]);
    expect(lineTags('1 Sol Ring #Ramp #!Mana Rock')).toEqual(['Ramp', 'Mana Rock']);
    expect(lineTags('1x Sol Ring [Ramp] ^Have,#37d67a^')).toEqual(['Ramp']);
  });
  it('keeps the sideboard as its own board on import (not the Maybe pile)', () => {
    const p = parseText('Commander\n1 Atraxa\n\nDeck\n1 Sol Ring #Ramp\n60 Forest\n\nSideboard\n1 Grizzly Bears\n1 Duress\n1 Opt\n\nMaybeboard\n1 Shock');
    expect(p.side?.map((c) => c.name)).toEqual(['Grizzly Bears', 'Duress', 'Opt']);
    expect(p.maybe.map((c) => c.name)).toEqual(['Shock']);
    const cards = importedCards(p, (n) => n === 'Atraxa');
    expect(cards.find((c) => c.name === 'Sol Ring')).toMatchObject({ board: 'main', tags: ['Ramp'] });
    expect(cards.filter((c) => c.board === 'side')).toHaveLength(3);
  });
  it('still reads a lone MTGO sideboard card as the commander', () => {
    expect(parseText('1 Sol Ring\n\nSideboard\n1 Atraxa').commanders).toEqual(['Atraxa']);
  });
  it('exports only the deck: no Sideboard or Maybe cards, no headings in plain text', () => {
    const cards = [dc('Sol Ring', ['Ramp']), dc('Grizzly Bears', undefined, 'side'), dc('Forest', undefined, 'maybe')];
    const arch = exportText(['Atraxa'], cards, 'archidekt');
    expect(arch).toContain('1 Sol Ring [Ramp]');
    const mox = exportText(['Atraxa'], cards, 'moxfield');
    expect(mox).not.toContain('#Ramp');
    const plain = exportText(['Atraxa'], cards, 'plain', 'Lurrus');
    expect(plain).toBe('1 Sol Ring\n\n1 Atraxa');
    for (const t of [arch, mox, plain]) expect(t).not.toMatch(/Grizzly|Forest|board/i);
    expect(boardText(cards, 'maybe')).toBe('1 Forest');
    expect(boardText(cards, 'side')).toBe('1 Grizzly Bears');
  });
  it('reads its own plain copy back, partners included, and leaves other lists alone', () => {
    const cards = ['A', 'B', 'C'].map((n) => dc(n));
    const p = parseText(exportText(['Tymna', 'Thrasios'], cards, 'plain'));
    expect(p.commanders).toEqual(['Tymna', 'Thrasios']);
    expect(p.cards.map((c) => c.name)).toEqual(['A', 'B', 'C']);
    expect(parseText('1 A\n1 B\n1 C\n\n1 D\n1 E\n1 F').commanders).toEqual([]);
    expect(parseText('1 A\n1 B\n1 C\n\n1 D\n\n1 E').commanders).toEqual([]);
  });
  it('suggests the deck\'s tags, most used first', () => {
    expect(deckTags({ cards: [dc('A', ['Draw']), dc('B', ['Ramp']), dc('C', ['Ramp'])] })).toEqual(['Ramp', 'Draw']);
  });
});
