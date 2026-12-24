import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { costOf, handOdds, landsInHand } from '../src/engine/openingHand';
import { card, deck } from './fixtures';
import type { Card } from '../src/data/types';

const land = (name: string, p: Partial<Card> = {}) => card(name, { typeLine: 'Land', isLand: true, manaCost: '', mv: 0, producedMana: ['G'], ...p });
const spell = (name: string, manaCost: string) => card(name, { typeLine: 'Creature', manaCost });
seedCards([
  land('OH Green'), land('OH Blue', { producedMana: ['U'] }), land('OH Tapped', { oracle: 'This land enters tapped.\n{T}: Add {G}.' }),
  spell('OH Cmdr', '{2}{G}{U}'), spell('OH Two', '{1}{G}'), spell('OH Three', '{1}{U}{U}'), spell('OH Big', '{9}{G}{G}{G}'),
  card('OH Mdfc // OH Back', { typeLine: 'Sorcery // Land', manaCost: '{1}{G} // ', isMdfcLand: true, producedMana: ['G'], oracle: 'Draw.\n//\n{T}: Add {G}.' }),
]);
const build = (cards: [string, number][], commanders = ['OH Cmdr']) =>
  deck({ commanders, cards: cards.map(([name, qty]) => ({ name, qty, board: 'main' as const, addedBy: 'swipe' as const })) });
const odds = (cards: [string, number][]) => handOdds(build(cards), ['G', 'U'])!;
const turn = (o: ReturnType<typeof odds>, t: number) => o.curve.find((x) => x.turn === t)!.chance;

/** Exact chance of at least `need` of `have` good cards among `seen` from 99. */
function atLeast(need: number, have: number, seen: number): number {
  const choose = (n: number, k: number) => { let r = 1; for (let i = 0; i < k; i++) r *= (n - i) / (i + 1); return k > n ? 0 : r; };
  let p = 0;
  for (let k = need; k <= Math.min(have, seen); k++) p += (choose(have, k) * choose(99 - have, seen - k)) / choose(99, seen);
  return p;
}

describe('opening hand odds', () => {
  it('gives exact land odds for the first seven', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].reduce((s, k) => s + landsInHand(k, 38, 99), 0)).toBeCloseTo(1, 10);
    expect(landsInHand(3, 38, 99)).toBeCloseTo(atLeast(3, 38, 7) - atLeast(4, 38, 7), 10);
    expect(landsInHand(7, 3, 99)).toBe(0);
    const o = odds([['OH Green', 38], ['OH Big', 61]]);
    expect(o.avgLands).toBeCloseTo((7 * 38) / 99, 10);
  });

  it('counts spell // land cards as lands', () => {
    expect(odds([['OH Green', 30], ['OH Mdfc // OH Back', 8], ['OH Big', 61]]).avgLands).toBeCloseTo((7 * 38) / 99, 10);
  });

  it('waits until the deck is nearly full', () => {
    expect(handOdds(build([['OH Green', 30], ['OH Two', 30]]), ['G'])).toBeNull();
  });

  it('matches the exact odds when only lands can go wrong', () => {
    // Every nonland is a two-drop, so turn 2 comes down to two lands in nine cards and at least one spell.
    const o = odds([['OH Green', 38], ['OH Two', 61]]);
    expect(turn(o, 2)).toBeCloseTo(atLeast(2, 38, 9), 1);
    expect(Math.abs(turn(o, 2) - atLeast(2, 38, 9))).toBeLessThan(0.02);
    expect(turn(o, 3)).toBe(0); // no three-drops
  });

  it('needs the right colors', () => {
    expect(turn(odds([['OH Green', 38], ['OH Three', 61]]), 3)).toBe(0); // {U}{U} off green lands
    const split = turn(odds([['OH Green', 19], ['OH Blue', 19], ['OH Three', 61]]), 3);
    const blue = turn(odds([['OH Blue', 38], ['OH Three', 61]]), 3);
    expect(split).toBeGreaterThan(0.2);
    expect(split).toBeLessThan(blue);
  });

  it('is off curve when every land enters tapped', () => {
    const o = odds([['OH Tapped', 38], ['OH Two', 61]]);
    expect(turn(o, 2)).toBe(0);
  });

  it('counts the commander on its turn, and is steady from one look to the next', () => {
    const list: [string, number][] = [['OH Green', 19], ['OH Blue', 19], ['OH Big', 61]];
    const o = odds(list);
    expect(o.commanders).toEqual([{ name: 'OH Cmdr', turn: 4, chance: turn(o, 4) }]);
    expect(o.commanders[0].chance).toBeGreaterThan(0.4);
    expect(odds(list)).toEqual(o);
  });

  it('reads hybrid, Phyrexian, X and split costs', () => {
    expect(costOf(spell('a', '{X}{2}{W/U}{G/P}'))).toEqual({ total: 4, pips: ['WU'] });
    expect(costOf(spell('b', '{2/W}{C}'))).toEqual({ total: 3, pips: ['C'] });
    expect(costOf(spell('c', '{1}{R} // {3}{U}'))).toEqual({ total: 2, pips: ['R'] });
    expect(costOf(spell('d', ''))).toBeNull();
  });
});
