import { describe, it, expect } from 'vitest';
import { isTopTheme, pickPartnerFor, rollTheme, spinCommander, topThemeOf } from '../src/engine/challenge';
import { tuning } from '../src/config/tuning';
import { card } from './fixtures';

/** EDHREC's list for a commander, most-built first. */
const ranked = (...labels: string[]) => labels.map((label) => ({ label, slug: label === '+1/+1 Counters' ? 'plus-1-plus-1-counters' : label.toLowerCase().replace(/ /g, '-') }));
const leg = (name: string, type: string, oracle: string, keywords: string[] = []) => card(name, { typeLine: `Legendary Creature — ${type}`, oracle, keywords });
const omnath = leg('Omnath, Locus of Rage', 'Elemental', 'Landfall — Whenever a land you control enters, create a 5/5 red and green Elemental creature token.\nWhenever Omnath or another Elemental you control dies, Omnath deals 3 damage to any target.', ['Landfall']);
const krenko = leg('Krenko, Mob Boss', 'Goblin Warrior', '{T}: Create X 1/1 red Goblin creature tokens, where X is the number of Goblins you control.');
const blocked = (top: string[]) => tuning.challenge.themes.filter((t) => isTopTheme(t, top));
/** Every theme a commander could possibly roll. */
const rollable = (c: ReturnType<typeof card>, top: string[]) => {
  const out = new Set<string>();
  for (let a = 0; a < 1; a += 0.1) for (let b = 0; b < 1; b += 0.005) { let n = 0; out.add(rollTheme(c, () => (n++ === 0 ? a : b), '', top)); }
  return out;
};

describe('Challenge never rolls the #1 theme', () => {
  it('every wheel theme says what it stands for', () => {
    expect(Object.keys(tuning.challenge.themeMeans).sort()).toEqual([...tuning.challenge.themes].sort());
  });
  it('landfall never rolls for a lands commander, by either name (EDHREC order as of 2026-12)', () => {
    const top = topThemeOf(omnath, ranked('Lands Matter', 'Landfall', 'Ramp', 'Tokens', 'Elementals', 'Burn'));
    expect(blocked(top)).toEqual(['Landfall', 'Lands matter']);
    const r = rollable(omnath, top);
    expect(r).not.toContain('Landfall');
    expect(r).not.toContain('Lands matter');
    expect(r).not.toContain('Lands Matter');
    expect(r).toContain('Go-wide tokens'); // only the #1 goes
  });
  it('rules out the card\'s own main themes when EDHREC has nothing', () => {
    expect(blocked(topThemeOf(omnath, []))).toEqual(expect.arrayContaining(['Landfall', 'Lands matter', 'One creature type']));
    const talrand = leg('Talrand', 'Merfolk Wizard', 'Whenever you cast an instant or sorcery spell, create a 2/2 blue Drake creature token with flying.');
    expect(blocked(topThemeOf(talrand, []))).toEqual(expect.arrayContaining(['Spellslinger', 'Go-wide tokens']));
    expect(blocked(topThemeOf(card('Blank'), []))).toEqual([]);
  });
  it('a creature type as the #1 blocks One creature type, and Dragons for dragons', () => {
    expect(blocked(topThemeOf(krenko, ranked('Goblins', 'Tokens')))).toEqual(['One creature type']);
    expect(blocked(topThemeOf(leg('The Ur-Dragon', 'Dragon Avatar', ''), ranked('Dragons', 'Treasure')))).toEqual(['Dragons', 'One creature type']);
    expect(blocked(topThemeOf(leg('Nick', 'Human Hero', ''), ranked('Heroes')))).toEqual(['One creature type']); // a type off its own type line
  });
  it('matches other names for the same theme, and skips labels that are not themes', () => {
    const x = card('X');
    expect(blocked(topThemeOf(x, ranked('Combo', 'Ramp', 'Lurrus Companion', '+1/+1 Counters', 'Mill')))).toEqual(['+1/+1 counters']);
    expect(blocked(topThemeOf(x, ranked('Spell Copy')))).toEqual(['Copy everything']);
    expect(blocked(topThemeOf(x, ranked('Equipment')))).toEqual(['Voltron']);
    expect(blocked(topThemeOf(x, ranked('Reanimator', 'Aristocrats')))).toEqual(['Graveyard value']);
    expect(blocked(topThemeOf(x, ranked('Morph', 'Mill')))).toEqual([]); // the #1 isn't on the wheel
  });
});

describe('rerolling the commander or partner next to a theme that stays', () => {
  const f = { colors: [], exactColors: false };
  const top = async (c: { name: string }) => topThemeOf(card('x'), ranked(c.name.startsWith('Land') ? 'Landfall' : 'Mill'));
  const rolls = (...names: string[]) => { let i = 0; return async () => { const pick = card(names[Math.min(i++, names.length - 1)]); return { pick, rolls: [pick] }; }; };
  it('rolls again until the theme is not the #1', async () => {
    const r = await spinCommander(f, 'Landfall', rolls('Land A', 'Land B', 'Miller'), top);
    expect(r).toMatchObject({ pick: { name: 'Miller' }, clash: false });
  });
  it('says so when nothing fits, so the theme changes instead', async () => {
    expect(await spinCommander(f, 'Landfall', rolls('Land A'), top)).toMatchObject({ pick: { name: 'Land A' }, clash: true });
  });
  it('spinning both takes the first commander', async () => {
    const r = await spinCommander(f, '', rolls('Land A', 'Miller'), top);
    expect(r.pick?.name).toBe('Land A');
    expect(isTopTheme('Landfall', r.tops)).toBe(true);
  });
  it('partners follow the same rule', async () => {
    const pool = [card('Land A'), card('Miller'), card('Land B')];
    for (const x of [0, 0.4, 0.99]) expect((await pickPartnerFor(pool, 'Landfall', '', top, () => x))?.name).toBe('Miller');
    expect(await pickPartnerFor(pool, 'Landfall', 'Miller', top)).toBeUndefined();
  });
});
