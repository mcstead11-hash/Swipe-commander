import { describe, it, expect } from 'vitest';
import { noteReads } from '../src/engine/gameNote';
import { bodyQuery, goalFeaturesOn } from '../src/engine/goalBodies';
import { gameLean, gameLeans, wantsOf } from '../src/engine/games';
import { card, deck } from './fixtures';

const read = (t: string) => noteReads(t).map((r) => (r.up ? '+' : '-') + r.f).join(' ');

describe('After-game notes', () => {
  it.each([
    ['This deck needs haste enablers', '+body:gives-haste'],
    ['Needs more haste', '+body:gives-haste +kw:haste'],
    ['Haste enablers would help', '+body:gives-haste'],
    ['needs more ramp', '+role:ramp'],
    ['not enough card draw', '+role:draw'],
    ["didn't have enough removal", '+role:removal'],
    ['kept running out of cards', '+role:draw'],
    ['too many board wipes', '-role:wipe'],
    ['more removal, less ramp', '+role:removal -role:ramp'],
    ['too much ramp and card draw', '-role:ramp -role:draw'],
    ['enough ramp but needs card draw', '+role:draw'],
    ["doesn't need more ramp", ''],
    ['more sac outlets', '+otag:sacrifice-outlet'],
    ['needs graveyard hate', '+otag:graveyard-hate'],
    ["couldn't deal with enchantments", '+role:removal'],
    ['no answers to artifacts', '+role:removal'],
    ['It was too slow', '-slow:5'],
    ['needs more lands', ''],
    ['kept getting board wiped', ''],
    ['My friend kept countering my commander', ''],
    ['Great game', ''],
    ['I won', ''],
    ['', ''],
  ])('%s', (t, want) => expect(read(t)).toBe(want));

  it('a keyword enabler hands the keyword out', () => {
    const c = (oracle: string, p = {}) => goalFeaturesOn(card('Gn Thing', { oracle, ...p }), ['body:gives-haste']);
    expect(c('Creatures you control have haste.')).toContain('body:gives-haste');
    expect(c('Equipped creature gets +1/+1 and has haste and shroud.')).toContain('body:gives-haste');
    expect(c('When this creature enters, target creature gains trample and haste until end of turn.')).toContain('body:gives-haste');
    expect(c('Haste', { keywords: ['Haste'] })).not.toContain('body:gives-haste');
    expect(c('Whenever another creature enters, this creature gains haste until end of turn.')).not.toContain('body:gives-haste');
    expect(c('Return target creature card from your graveyard to the battlefield. It gains haste.')).not.toContain('body:gives-haste');
    expect(bodyQuery('body:gives-double-strike')).toContain('o:"double strike"');
  });

  it('steers suggestions in full until turned off, and the note alone steers nothing', () => {
    const g = { at: 1, dead: [], good: [], note: 'needs haste enablers, less ramp' };
    const fervor = card('Gn Fervor', { oracle: 'Creatures you control have haste.' });
    expect(gameLeans(g).map((l) => [l.key, l.label])).toEqual([['want:body:gives-haste', 'Haste Enablers'], ['less:role:ramp', 'Ramp']]);
    expect(gameLean(fervor, deck({ games: [g] }))).toMatchObject({ value: 1, asked: 'Haste Enablers' });
    expect(gameLean(fervor, deck({ games: [{ ...g, off: ['want:body:gives-haste'] }] })).value).toBe(0);
    expect(wantsOf(g)).toEqual(['body:gives-haste']);
    expect(gameLean(fervor, deck({ games: [{ ...g, note: 'fun night' }] })).value).toBe(0);
  });
});
