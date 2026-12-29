import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import type { Card, Deck, DeckCard } from '../src/data/types';
import { anyBasics, basicColors, colorQuery, deckFits, extraColor, manaColors, overSize, picksColor, ruleBreakQuery, sizeLabel } from '../src/engine/rulebreaker';
import { offColor } from '../src/engine/commander';
import { excluded } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { addRow } from '../src/engine/quickAdd';
import { landColors, splitBasics } from '../src/engine/finish';
import { cutMode } from '../src/engine/cut';
import { card, deck } from './fixtures';

type Id = Card['identity'];
const id = (s: string) => [...s] as Id;
const any = (what: string) => `Rulebreaker — A deck with this commander can have ${what} of any color identity and any basic land cards.`;
const lead = (name: string, identity: string, oracle: string) => card(name, { typeLine: 'Legendary Creature — Test', identity: id(identity), oracle, manaCost: identity ? `{3}{${identity[0]}}` : '{6}' });
const c = (name: string, identity: string, typeLine: string, more: Partial<Card> = {}) => card(name, { identity: id(identity), typeLine, ...more });

const all: Record<string, Card> = {};
for (const x of [
  lead('Valko Indorian', 'B', any('Phyrexian cards') + '\nPhyrexian creatures you control have menace and lifelink.'),
  lead('Seluma, Light of Aysen', 'W', 'Flying\n' + any('Angel cards')),
  lead('The Everforger', '', any('artifact creature and Equipment cards')),
  lead('Maular, the Next Evolution', 'G', any('creature cards with mana value 7 or greater')),
  lead('The Unluckiest Planeswalker', 'R', any('Aura cards')),
  lead('Tolabow, Loch Rascal', 'U', "Rulebreaker — If this card is your commander, the color identity of instant and sorcery cards in your deck can include one color of your choice that isn't in your commander's color identity, and your deck can have any basic land cards."),
  lead('Grizzlegom, Hurloon Hero', 'RW', 'Rulebreaker — A deck with this commander can have any land cards.'),
  lead('Whtz, the Bibliophile', 'WU', 'Rulebreaker — A deck with this commander has no maximum deck size.'),
  lead('Plain Black', 'B', 'Menace'),
  c('Red Phyrexian', 'R', 'Creature — Phyrexian Goblin', { manaCost: '{2}{R}{R}' }),
  c('Red Goblin', 'R', 'Creature — Goblin'),
  c('Turns Phyrexian', 'W', 'Creature — Human // Creature — Phyrexian'),
  c('Green Changeling', 'G', 'Creature — Shapeshifter', { keywords: ['Changeling'] }),
  c('Black Angel', 'B', 'Creature — Angel'),
  c('Red Robot', 'R', 'Artifact Creature — Construct'),
  c('Green Sword', 'G', 'Artifact — Equipment'),
  c('Red Rock', 'R', 'Artifact'),
  c('Blue Seven', 'U', 'Creature — Leviathan', { mv: 7 }),
  c('Blue Six', 'U', 'Creature — Leviathan', { mv: 6 }),
  c('Blue Eight Sorcery', 'U', 'Sorcery', { mv: 8 }),
  c('White Aura', 'W', 'Enchantment — Aura'),
  c('White Enchantment', 'W', 'Enchantment'),
  c('Bolt', 'R', 'Instant', { manaCost: '{R}' }),
  c('Izzet Flashback', 'UR', 'Sorcery', { manaCost: '{1}{U}' }),
  c('Green Growth', 'G', 'Instant'),
  c('Ancient Grudge', 'RG', 'Instant'),
  c('Mountain', 'R', 'Basic Land — Mountain', { isLand: true, producedMana: ['R'] }),
  c('Swamp', 'B', 'Basic Land — Swamp', { isLand: true, producedMana: ['B'] }),
  c('Dimir Land', 'UB', 'Land — Island Swamp', { isLand: true, producedMana: ['U', 'B'] }),
  c('Command Tower', '', 'Land', { isLand: true, producedMana: ['W', 'U', 'B', 'R', 'G'], oracle: "{T}: Add one mana of any color in your commander's color identity." }),
]) all[x.name] = x;
seedCards(Object.values(all));

const dc = (name: string, qty = 1, board: DeckCard['board'] = 'main'): DeckCard => ({ name, qty, board, addedBy: 'search' });
const led = (by: string, cards: DeckCard[] = [], more: Partial<Deck> = {}) => deck({ commanders: [by], cards, ...more });
const allowed = (by: string, more: Partial<Deck> = {}, cards: DeckCard[] = []) =>
  Object.values(all).filter((x) => x.oracle.indexOf('Rulebreaker') < 0 && x.name !== 'Plain Black' && deckFits(x, led(by, cards, more), all[by].identity)).map((x) => x.name);

describe('Rulebreaker commanders', () => {
  const basics = ['Mountain', 'Swamp', 'Command Tower'];
  it.each([
    ['Valko Indorian', ['Red Phyrexian', 'Green Changeling', 'Black Angel', ...basics]],
    ['Seluma, Light of Aysen', ['Turns Phyrexian', 'Green Changeling', 'Black Angel', 'White Aura', 'White Enchantment', ...basics]],
    ['The Everforger', ['Red Robot', 'Green Sword', ...basics]],
    ['Maular, the Next Evolution', ['Green Changeling', 'Green Sword', 'Blue Seven', 'Green Growth', ...basics]],
    ['The Unluckiest Planeswalker', ['Red Phyrexian', 'Red Goblin', 'Red Robot', 'Red Rock', 'White Aura', 'Bolt', ...basics]],
    ['Tolabow, Loch Rascal', ['Blue Seven', 'Blue Six', 'Blue Eight Sorcery', 'Bolt', 'Izzet Flashback', 'Green Growth', ...basics]],
    ['Grizzlegom, Hurloon Hero', ['Red Phyrexian', 'Red Goblin', 'Turns Phyrexian', 'Red Robot', 'Red Rock', 'White Aura', 'White Enchantment', 'Bolt', ...basics, 'Dimir Land']],
    ['Plain Black', ['Black Angel', 'Swamp', 'Command Tower']],
  ])('%s allows what its text says and nothing more', (by, want) => {
    expect(allowed(by).sort()).toEqual([...want].sort());
  });

  it('searches Scryfall for them too, and leaves every other deck alone', () => {
    const q = (by: string, more = {}) => colorQuery(all[by].identity, led(by, [], more));
    expect(q('Plain Black')).toBe('id<=b');
    expect(colorQuery(id('B'))).toBe('id<=b');
    expect(q('Valko Indorian')).toBe('(id<=b or (t:phyrexian or keyword:changeling) or t:basic)');
    expect(q('The Everforger')).toBe('(id<=c or ((t:artifact t:creature) or t:equipment) or t:basic)');
    expect(q('Maular, the Next Evolution')).toBe('(id<=g or (t:creature mv>=7) or t:basic)');
    expect(q('The Unluckiest Planeswalker')).toBe('(id<=r or t:aura or t:basic)');
    expect(q('Tolabow, Loch Rascal', { ruleColor: 'R' })).toBe('(id<=u or ((t:instant or t:sorcery) id<=ur) or t:basic)');
    expect(q('Tolabow, Loch Rascal')).toContain('(id<=uw or id<=ub or id<=ur or id<=ug)');
    expect(q('Grizzlegom, Hurloon Hero')).toBe('(id<=wr or t:land)');
    expect(q('Whtz, the Bibliophile')).toBe('id<=wu');
    expect(ruleBreakQuery(led('Whtz, the Bibliophile'))).toBe('');
  });

  it('feeds, flags and Add a Card agree', () => {
    const d = led('Valko Indorian', [dc('Red Phyrexian'), dc('Red Goblin'), dc('Mountain', 5)]);
    expect(offColor(d).map((x) => x.name)).toEqual(['Red Goblin']);
    const empty = led('Valko Indorian');
    expect(excluded(all['Red Phyrexian'], empty, deckStats(empty), ['B'])).toBeNull();
    expect(excluded(all['Red Goblin'], empty, deckStats(empty), ['B', 'R'])).toBe('colors'); // wider mana colors never let other cards in
    expect(addRow('Red Phyrexian', all['Red Phyrexian'], empty, ['B']).note).toBeUndefined();
    expect(addRow('Red Goblin', all['Red Goblin'], empty, ['B']).note).toBe('Outside your colors');
  });

  it('Tolabow: one extra color, picked or settled by the first off-color spell', () => {
    const by = 'Tolabow, Loch Rascal';
    expect(picksColor(led(by))).toBe(true);
    expect(picksColor(led('Valko Indorian'))).toBe(false);
    expect(allowed(by, { ruleColor: 'R' })).not.toContain('Green Growth');
    expect(allowed(by, { ruleColor: 'R' })).toContain('Bolt');
    const d = led(by, [dc('Bolt')]);
    expect(extraColor(d)).toBe('R');
    expect(allowed(by, {}, d.cards)).not.toContain('Green Growth');
    expect(offColor(led(by, [dc('Bolt'), dc('Izzet Flashback'), dc('Green Growth')])).map((x) => x.name)).toEqual(['Green Growth']);
  });

  it('lands follow the off-color cards; Command Tower still makes only the commander\'s colors', () => {
    const d = led('Valko Indorian', [dc('Red Phyrexian'), dc('Command Tower')]);
    expect(manaColors(led('Valko Indorian'), id('B'))).toEqual(['B']);
    expect(manaColors(d, id('B'))).toEqual(['B', 'R']);
    expect(anyBasics(d)).toBe(true);
    const stats = deckStats(d);
    expect([stats.sources.B, stats.sources.R]).toEqual([1, 0]);
    expect(landColors(all['Command Tower'], id('BR'), d)).toEqual(['B']);
    expect(splitBasics(20, basicColors(d, id('B')), stats, d.commanders).map((b) => b.name).sort()).toEqual(['Mountain', 'Swamp']);
    expect(basicColors(led('Grizzlegom, Hurloon Hero'), id('RW'))).toHaveLength(5);
    const plain = led('Plain Black', [dc('Red Phyrexian'), dc('Command Tower')]);
    expect(manaColors(plain, id('B'))).toEqual(['B']);
    expect(deckStats(plain).sources.R).toBe(1);
  });

  it('Whtz has no maximum deck size', () => {
    const big = [dc('Swamp', 129)];
    const whtz = led('Whtz, the Bibliophile', big), plain = led('Plain Black', big);
    expect(cutMode(whtz, deckStats(whtz))).toBe(false);
    expect(cutMode(plain, deckStats(plain))).toBe(true);
    expect([overSize(whtz, 130), overSize(plain, 130)]).toEqual([0, 30]);
    expect([sizeLabel(whtz, 130), sizeLabel(whtz, 60), sizeLabel(plain, 130)]).toEqual(['130 cards', '60/100', '130/100']);
  });
});
