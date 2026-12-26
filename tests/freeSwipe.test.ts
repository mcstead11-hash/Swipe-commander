import { describe, expect, test } from 'vitest';
import { plainToScryfall, colorScope, placeCards, advancedQuery, advancedSearch, emptyAdvanced, boxAndForm } from '../src/engine/freeSwipe';
import { sentNote } from '../src/ui/SendToDeck';
import { HELP } from '../src/content/help';
import { CHANGES } from '../src/content/changes';
import { card, deck } from './fixtures';

describe('Free Swipe plain words', () => {
  test('blue mana artifacts become mana rocks in blue', () => {
    expect(plainToScryfall('blue mana artifacts')).toBe('otag:mana-rock id<=u');
    expect(plainToScryfall('mana rocks that fit a blue color identity')).toBe('otag:mana-rock id<=u');
  });
  test('roles, types, colors, prices and mana values', () => {
    expect(plainToScryfall('Cheap green removal')).toBe('otag:removal mv<=2 id<=g');
    expect(plainToScryfall('Instant card draw')).toBe('otag:draw t:instant');
    expect(plainToScryfall('red token makers under $2')).toBe('usd<2 o:create o:token id<=r');
    expect(plainToScryfall('3 mana board wipes')).toBe('mv=3 otag:board-wipe');
    expect(plainToScryfall('spot removal')).toBe('otag:spot-removal');
    expect(plainToScryfall('Dimir counterspells')).toBe('otag:counterspell id<=ub');
  });
  test('other words look in types and rules text', () => {
    expect(plainToScryfall('Elves')).toBe('(t:elf or o:elf)');
    expect(plainToScryfall('golgari zombies')).toBe('id<=bg (t:zombie or o:zombie)');
  });
  test('deck theme names use the theme search (Scryfall has no card text called lifegain)', () => {
    const lifegain = '(otag:lifegain-matters or o:"whenever you gain life")';
    expect(plainToScryfall('Orzhov lifegain')).toBe(`${lifegain} id<=wb`);
    expect(plainToScryfall('life gain creatures')).toBe(`${lifegain} t:creature`);
    expect(plainToScryfall('izzet spellslinger 2 mana')).toContain('otag:synergy-spellslinger');
    expect(plainToScryfall('goad')).toBe('(keyword:goad or o:goad or o:"attacks each combat if able")');
    expect(plainToScryfall('aristocrats')).toContain('otag:death-trigger');
    // card types and the words "lands" / "spells" stay what they were
    expect(plainToScryfall('green lands')).toBe('t:land id<=g');
    expect(plainToScryfall('blue spells')).toBe('id<=u');
  });
  test('Scryfall syntax is used as typed', () => {
    expect(plainToScryfall('t:artifact otag:ramp id<=u')).toBe('t:artifact otag:ramp id<=u');
  });
  test('only filler words: no search', () => {
    expect(plainToScryfall('some good cards')).toBe('');
  });
  test('color row', () => {
    expect(colorScope([])).toBe('');
    expect(colorScope(['U', 'B'])).toBe('id<=ub');
  });
});

describe('Free Swipe saved list and Send to Deck', () => {
  test('cards go in, off-color and repeats stay out, deck takes them off Maybe', () => {
    const d = deck({ commanders: ['Cmdr'], cards: [{ name: 'Had', qty: 1, board: 'main', addedBy: 'swipe' }, { name: 'Maybe', qty: 1, board: 'maybe', addedBy: 'swipe' }] });
    const cards = [card('Rock'), card('Red', { identity: ['R'] }), card('Had'), card('Maybe', { identity: ['U'] })];
    const r = placeCards(d, cards, ['U'], 'main');
    expect(r.added).toEqual(['Rock', 'Maybe']);
    expect(r.offColor).toEqual(['Red']);
    expect(r.had).toEqual(['Had']);
    expect(r.cards.filter((c) => c.board === 'maybe')).toEqual([]);
    expect(r.cards.find((c) => c.name === 'Rock')).toMatchObject({ board: 'main', addedBy: 'search', qty: 1 });
  });
  test('Maybe pile skips cards already in the deck', () => {
    const d = deck({ cards: [{ name: 'Had', qty: 1, board: 'main', addedBy: 'swipe' }] });
    const r = placeCards(d, [card('Had'), card('New')], [], 'maybe');
    expect(r.added).toEqual(['New']);
    expect(r.had).toEqual(['Had']);
  });
  test('one plain line after sending', () => {
    expect(sentNote('Urza', 'main', 3, 1, 0)).toBe("Added 3 to Urza. 1 isn't in its colors.");
    expect(sentNote('Urza', 'maybe', 0, 0, 2)).toBe("Nothing new for Urza's Maybe pile. 2 were already there.");
  });
});

describe('Free Swipe is explained', () => {
  test('Help and What\'s New mention it', () => {
    expect(JSON.stringify(HELP)).toMatch(/Free Swipe/);
    expect(CHANGES.flatMap((r) => r.items).join(' ')).toMatch(/Free Swipe/);
  });
});

describe('Free Swipe advanced search', () => {
  test('empty form: no search', () => {
    expect(advancedQuery(emptyAdvanced())).toBe('');
  });
  test('each field becomes Scryfall syntax', () => {
    const f = {
      ...emptyAdvanced(),
      name: 'fire', text: 'draw a card', types: [{ value: 'Creature' }, { value: 'Goblin', not: true }],
      colors: ['r', 'u'], colorMatch: '<=' as const, mana: '{R} {R}',
      stats: [{ key: 'mv' as const, cmp: '<=' as const, value: '3' }, { key: 'pow' as const, cmp: '>' as const, value: '' }],
      sets: 'mh3, CMM', block: '', rarity: ['r' as const, 'm' as const], criteria: [{ value: 'is:mdfc' }, { value: 'is:funny', not: true }],
      prices: [{ key: 'usd' as const, cmp: '<' as const, value: '5' }], artist: 'Rebecca Guay', flavor: '', lore: 'Jhoira',
    };
    expect(advancedQuery(f)).toBe('name:fire o:"draw a card" t:creature -t:goblin c<=ur m:{R}{R} mv<=3 (s:mh3 or s:cmm) (r:r or r:m) is:mdfc -is:funny usd<5 a:"Rebecca Guay" lore:Jhoira');
  });
  test('two prices make a range, and a price counts however it is typed', () => {
    const prices = (...vs: string[]) => advancedQuery({ ...emptyAdvanced(), prices: vs.map((value, i) => ({ key: 'usd' as const, cmp: i ? '>' as const : '<' as const, value })) });
    expect(prices('2', '.25')).toBe('usd<2 usd>0.25');
    expect(prices('$2.', '0,25')).toBe('usd<2 usd>0.25');
    expect(prices('1,000', ' 15.00 ')).toBe('usd<1000 usd>15.00');
    expect(prices('.', 'abc')).toBe('');
    const stat = (value: string) => advancedQuery({ ...emptyAdvanced(), stats: [{ key: 'pow', cmp: '=', value }] });
    expect(['-1', '*', 'x', '3', ''].map(stat)).toEqual(['pow=-1', 'pow=*', 'pow=x', 'pow=3', '']);
  });
  test('cents in the search box', () => {
    expect(plainToScryfall('under $1.50')).toBe('usd<1.50');
    expect(plainToScryfall('elves under $.50.')).toBe('usd<0.50 (t:elf or o:elf)');
  });
  test('commander colors go to the color row; colorless alone stays in the search', () => {
    expect(advancedSearch({ ...emptyAdvanced(), text: 'flying', identity: ['u', 'w'] })).toEqual({ q: 'o:flying', colors: ['W', 'U'] });
    expect(advancedSearch({ ...emptyAdvanced(), types: [{ value: 'Artifact' }], identity: ['c'] })).toEqual({ q: 't:artifact id=c', colors: [] });
  });
  test('sort only when picked', () => {
    expect(advancedSearch({ ...emptyAdvanced(), name: 'bolt', order: 'usd', dir: 'desc' })).toEqual({ q: 'name:bolt', colors: [], order: 'usd', dir: 'desc' });
  });
  test('built search counts as Scryfall syntax, so it runs as typed', () => {
    const q = advancedQuery({ ...emptyAdvanced(), name: 'elf', types: [{ value: 'Creature' }] });
    expect(plainToScryfall(q)).toBe(q);
  });
});

describe('Free Swipe search box and form together', () => {
  const elf = { ...emptyAdvanced(), types: [{ value: 'Elf' }] };
  test('the box alone is enough, and runs as typed', () => {
    expect(boxAndForm('t:vehicle t:legendary', emptyAdvanced()).q).toBe('t:vehicle t:legendary');
    expect(boxAndForm(' cheap removal ', emptyAdvanced()).q).toBe('cheap removal');
  });
  test('the form alone is enough', () => {
    expect(boxAndForm('', elf).q).toBe('t:elf');
    expect(boxAndForm('', { ...emptyAdvanced(), typing: 'Elf' }).q).toBe('t:elf');
    expect(boxAndForm('', { ...emptyAdvanced(), identity: ['u'] })).toEqual({ q: 'f:commander', colors: ['U'] });
  });
  test('both filled: cards match both', () => {
    expect(boxAndForm('t:legendary', elf).q).toBe('t:legendary t:elf');
    expect(boxAndForm('cheap removal', elf).q).toBe('otag:removal mv<=2 t:elf');
  });
  test('an "or" in the box stays in the box', () => {
    expect(boxAndForm('t:vehicle or t:saga', elf).q).toBe('(t:vehicle or t:saga) t:elf');
    expect(boxAndForm('goblins', elf).q).toBe('(t:goblin or o:goblin) t:elf');
    expect(boxAndForm('o:"one or more"', elf).q).toBe('o:"one or more" t:elf');
  });
  test('every joined search runs as Scryfall syntax', () => {
    for (const f of [{ artist: 'Magali' }, { lore: 'Jhoira' }, { flavor: 'Kjeldor' }, { block: 'isd' }, { mana: '{W}' }, { sets: 'mh3' }]) {
      const { q } = boxAndForm('goblins', { ...emptyAdvanced(), ...f });
      expect(plainToScryfall(q)).toBe(q);
    }
  });
  test('nothing filled in: no search', () => {
    expect(boxAndForm('  ', emptyAdvanced()).q).toBe('');
  });
});
