import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { basicNeed, deckBasicNeeds } from '../src/engine/basicNeeds';
import type { DeckCard } from '../src/data/types';
import { card, deck } from './fixtures';

// Matt 2026-12-23: show how many cards rely on basics, especially ones naming "basic Plains" or a land type.
const need = (name: string, oracle: string) => {
  const n = basicNeed(card(name, { oracle }));
  return `${n.any ? 'any ' : ''}${n.types.join('')}${n.basicOnly.length ? ' only:' + n.basicOnly.join('') : ''}`.trim();
};

describe('which cards rely on basics', () => {
  it.each([
    ['Cultivate', 'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.', 'any'],
    ['Evolving Wilds', '{T}, Sacrifice Evolving Wilds: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.', 'any'],
    ['Prairie Stream', '({T}: Add {W} or {U}.)\nThis land enters tapped unless you control two or more basic lands.', 'any'],
    ['Ash Barrens', '{T}: Add {C}.\nBasic landcycling {1} ({1}, Discard this card: Search your library for a basic land card, reveal it, put it into your hand, then shuffle.)', 'any'],
    ['Field of Ruin', '{2}, {T}, Sacrifice this land: Destroy target nonbasic land an opponent controls. Each player searches their library for a basic land card, puts it onto the battlefield, then shuffles.', 'any'],
    ['Demolition Field', 'Destroy target nonbasic land an opponent controls. That land\'s controller may search their library for a basic land card, put it onto the battlefield, then shuffle. You may search your library for a basic land card, put it onto the battlefield, then shuffle.', 'any'],
    ['Basic Pair', 'Search your library for a basic Forest card and a basic Plains card, reveal those cards, put them into your hand, then shuffle.', 'WG only:WG'],
    ['Panorama', '{1}, {T}, Sacrifice this land: Search your library for a basic Forest, Plains, or Island card, put it onto the battlefield tapped, then shuffle.', 'WUG only:WUG'],
    ['Knight of the White Orchid', 'When this creature enters, if an opponent controls more lands than you, you may search your library for a Plains card, put it onto the battlefield, then shuffle.', 'W'],
    ['Flooded Strand', '{T}, Pay 1 life, Sacrifice Flooded Strand: Search your library for a Plains or Island card, put it onto the battlefield, then shuffle.', 'WU'],
    ['Glacial Fortress', 'This land enters tapped unless you control a Plains or an Island.\n{T}: Add {W} or {U}.', 'WU'],
    ['Port Town', 'As this land enters, you may reveal a Plains or Island card from your hand. If you don\'t, this land enters tapped.', 'WU'],
    ['Emeria, the Sky Ruin', 'At the beginning of your upkeep, if you control seven or more Plains, you may return target creature card from your graveyard to the battlefield.', 'W'],
    ['Gary Swamp Drain', 'Each opponent loses life equal to the number of Swamps you control.', 'B'],
    ['Utopia Sprawl', 'Enchant Forest\nAs this Aura enters, choose a color.', 'G'],
    ['Eternal Dragon', 'Flying\nPlainscycling {2}', 'W'],
    ['Domain Card', 'Domain — This spell costs {1} less to cast for each basic land type among lands you control.', 'WUBRG'],
  ])('%s', (name, oracle, want) => expect(need(name, oracle)).toBe(want));

  it.each([
    ['Path to Exile', 'Exile target creature. Its controller may search their library for a basic land card, put that card onto the battlefield tapped, then shuffle.'],
    ['Wasteland', '{T}, Sacrifice Wasteland: Destroy target nonbasic land.'],
    ['Blood Moon', 'Nonbasic lands are Mountains.'],
    ['Urborg, Tomb of Yawgmoth', 'Each land is a Swamp in addition to its other land types.'],
    ['Dryad of the Ilysian Grove', 'You may play an additional land on each of your turns.\nLands you control are every basic land type in addition to their other types.'],
    ['Islandwalker', 'Islandwalk (This creature can\'t be blocked as long as defending player controls an Island.)'],
    ['Mystic Forest Sage', 'When Mystic Forest Sage enters, return target creature you control to its owner\'s hand.'],
    ['Fabricate', 'Search your library for an artifact card, reveal it, put it into your hand, then shuffle.'],
    ['Not Basic', 'Search your library for a land card that isn\'t a basic land, put it into your hand, then shuffle.'],
  ])('%s doesn\'t count', (name, oracle) => expect(need(name, oracle)).toBe(''));

  it('counts a deck by type, against the lands that work', () => {
    const land = (name: string, typeLine: string) => card(name, { isLand: true, typeLine });
    seedCards([
      card('Cmdr', { oracle: 'When this enters, search your library for a basic Plains card, put it into your hand, then shuffle.' }),
      card('Cultivate', { oracle: 'Search your library for up to two basic land cards, then shuffle.' }),
      card('Strand', { isLand: true, typeLine: 'Land', oracle: 'Search your library for a Plains or Island card, then shuffle.' }),
      card('Mire', { isLand: true, typeLine: 'Land', oracle: 'Search your library for a Swamp or Mountain card, then shuffle.' }),
      card('Maybe Me', { oracle: 'Search your library for a basic land card, then shuffle.' }),
      land('Hallowed Fountain', 'Land — Plains Island'), land('Plains', 'Basic Land — Plains'),
    ]);
    const c = (name: string, qty = 1, board: DeckCard['board'] = 'main'): DeckCard => ({ name, qty, board, addedBy: 'swipe' });
    const d = deck({ cards: [c('Cultivate'), c('Strand'), c('Mire'), c('Maybe Me', 1, 'maybe'), c('Hallowed Fountain'), c('Plains', 3)] });
    const n = deckBasicNeeds(d, ['W', 'U']);
    expect(n.total).toBe(3); // commander, Cultivate, Strand; Mire finds nothing in these colors, maybes don't count
    expect([n.any.cards.map((x) => x.name), n.any.lands, n.any.short]).toEqual([['Cultivate'], 3, false]);
    expect([n.types.W!.cards.map((x) => x.name), n.types.W!.lands, n.types.W!.basicOnly]).toEqual([['Cmdr', 'Strand'], 4, ['Cmdr']]);
    expect([n.types.U!.cards.length, n.types.U!.lands, n.types.U!.short]).toEqual([1, 1, false]);
    expect(n.types.B).toBeUndefined();
    // Two typed duals cover the fetch, but the commander says "basic Plains".
    expect(deckBasicNeeds(deck({ cards: [c('Strand'), c('Hallowed Fountain', 2)] }), ['W', 'U']).types.W!.short).toBe(true);
    expect(deckBasicNeeds(deck({ cards: [c('Cultivate')] }), ['G']).any.short).toBe(true);
  });
});
