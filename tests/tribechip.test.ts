import { describe, it, expect } from 'vitest';
import { themeOptions, defaultThemesOn, cardThemes, sharedTribes } from '../src/engine/direction';
import { chipKey } from '../src/engine/score';
import { card } from './fixtures';

const hydra = (name: string, oracle: string, sub = 'Hydra') => card(name, { typeLine: 'Creature — ' + sub, oracle, manaCost: '{X}{G}{G}', mv: 2, identity: ['G'] });
const HYDRAS = [
  hydra('Genesis Hydra', 'When you cast this spell, reveal the top X cards of your library. This creature enters with X +1/+1 counters on it.'),
  hydra('Goldvein Hydra', 'Vigilance, trample, haste. This creature enters with X +1/+1 counters on it.'),
  hydra('Mistcutter Hydra', "This spell can't be countered. Haste, protection from blue. This creature enters with X +1/+1 counters on it."),
  hydra('Rampant Rejuvenator', 'This creature enters with two +1/+1 counters on it. When this creature dies, search your library for up to X basic land cards.', 'Plant Hydra'),
];
const other = card('Cultivate', { typeLine: 'Sorcery', oracle: 'Search your library for up to two basic land cards.' });

describe('tribe chips from shared creature types', () => {
  it('four Hydra picks offer a Hydra chip, and starring them turns it on', () => {
    const perfect = new Set(HYDRAS.map((c) => c.name));
    const opts = themeOptions([], [...HYDRAS, other], [], perfect);
    const h = opts.find((o) => o.key === chipKey('sub:hydra'));
    expect(h?.label).toBe('Hydra');
    expect(defaultThemesOn(opts).has(h!.key)).toBe(true);
  });
  it('an incidental shared type is not a theme', () => {
    const picks = [hydra('A', 'Draw a card.'), other, other, other, other, other, other, other].map((c, i) => ({ ...c, name: c.name + i }));
    picks[1] = hydra('B', 'Draw a card.');
    expect(sharedTribes(picks, []).has('sub:hydra')).toBe(false);
  });
  it('common types like Human need most of your picks', () => {
    const human = (n: string) => card(n, { typeLine: 'Creature — Human Wizard', oracle: 'Draw a card.' });
    const picks = [human('H1'), human('H2'), human('H3'), other, { ...other, name: 'O2' }, { ...other, name: 'O3' }];
    expect(sharedTribes(picks, []).has('sub:human')).toBe(false);
  });
  it('a commander of the type lowers the bar', () => {
    const cmdr = hydra('Hydra Commander', 'Whenever a Hydra you control enters, draw a card.');
    expect(sharedTribes([HYDRAS[0], HYDRAS[1], other], [cmdr]).has('sub:hydra')).toBe(true);
    expect(sharedTribes([HYDRAS[0], HYDRAS[1], other], []).has('sub:hydra')).toBe(false);
  });
});

describe('every signpost card gets a label', () => {
  it('falls back to its tribe in a pool with that tribe', () => {
    const bare = hydra('Bare Hydra', 'Trample.');
    const pool = [...HYDRAS, bare, other];
    const t = cardThemes(bare, pool);
    expect(t.length).toBeGreaterThan(0);
    expect(t).toContain('sub:hydra');
  });
  it('a lone creature type in the pool is not used as a label', () => {
    const odd = card('Odd Ox', { typeLine: 'Creature — Ox', oracle: 'Trample.' });
    expect(cardThemes(odd, [odd, other])).not.toContain('sub:ox');
  });
});

describe('tag gaps found in the Hydra review', () => {
  it('a theme right at the bar still shows (Genesis Hydra: Big X and Counters)', () => {
    const t = cardThemes(HYDRAS[0]);
    expect(t).toEqual(expect.arrayContaining(['theme:big', 'theme:counters']));
  });
  it('counter doublers that say "counters" (Pir) and +1/+1-counter payoffs (Hamza) read as Counters', () => {
    const pir = card('Pir', { typeLine: 'Legendary Creature — Human Rogue', oracle: 'If one or more counters would be put on a permanent your team controls, that many plus one of each of those kinds of counters are put on that permanent instead.' });
    const hamza = card('Hamza', { typeLine: 'Legendary Creature — Elephant Warrior', oracle: 'Creature spells you cast cost {1} less to cast for each creature you control with a +1/+1 counter on it.' });
    expect(cardThemes(pir)).toContain('theme:counters');
    expect(cardThemes(hamza)).toContain('theme:counters');
  });
  it('creature-cast engines get Creature Spells; a noncreature-spell tax does not', () => {
    const whisperer = card('Beast Whisperer', { typeLine: 'Creature — Elf Druid', oracle: 'Whenever you cast a creature spell, draw a card.' });
    const sentinel = card('Esper Sentinel', { typeLine: 'Artifact Creature — Human Soldier', oracle: "Whenever an opponent casts their first noncreature spell each turn, unless that player pays {X}, where X is Esper Sentinel's power, you draw a card." });
    expect(cardThemes(whisperer)).toContain('theme:creature-spells');
    expect(cardThemes(sentinel)).not.toContain('theme:creature-spells');
  });
});

describe('signpost tagging robustness', () => {
  const t = (name: string, typeLine: string, oracle: string) => cardThemes(card(name, { typeLine, oracle }));
  it('names a tribe the text cares about even when the card is not one', () => {
    expect(t("Dragonlord's Servant", 'Creature — Goblin Shaman', 'Dragon spells you cast cost {1} less to cast.')).toContain('sub:dragon');
  });
  it('a "non-Angel" exception is not Angel tribal, and the flicker reads as Blink', () => {
    const r = t('Restoration Angel', 'Creature — Angel', "Flash\nFlying\nWhen Restoration Angel enters, you may exile target non-Angel creature you control, then return that card to the battlefield under your control.");
    expect(r).toContain('theme:blink');
    expect(r).not.toContain('sub:angel');
  });
  it('mass and aura reanimation read as Reanimator', () => {
    expect(t('Living Death', 'Sorcery', 'Each player exiles all creature cards from their graveyard, then sacrifices all creatures they control, then puts all cards they exiled this way onto the battlefield.')).toContain('theme:reanimator');
    expect(t('Animate Dead', 'Enchantment — Aura', 'Enchant creature card in a graveyard\nReturn enchanted creature card to the battlefield under your control and attach Animate Dead to it.')).toContain('theme:reanimator');
  });
  it('token doublers worded as "would be created" read as Tokens', () => {
    expect(t('Chatterfang', 'Legendary Creature — Squirrel Warrior', 'If one or more tokens would be created under your control, those tokens plus that many 1/1 green Squirrel creature tokens are created instead.')).toContain('theme:tokens');
  });
  it('labels lead with the theme the commander pool is built on', () => {
    const goldvein = HYDRAS[1];
    const counters = Array.from({ length: 8 }, (_, i) => card('C' + i, { typeLine: 'Creature — Beast', oracle: 'Whenever another creature you control enters, put a +1/+1 counter on it.' }));
    const r = cardThemes({ ...goldvein, oracle: goldvein.oracle + '\nWhen this creature dies, create a number of tapped Treasure tokens equal to its power.' }, [...counters, ...HYDRAS]);
    expect(r[0] === 'theme:counters' || r[1] === 'theme:counters').toBe(true);
    expect(r.indexOf('theme:counters')).toBeLessThan(r.indexOf('theme:artifact-tokens') === -1 ? 99 : r.indexOf('theme:artifact-tokens'));
  });
});

describe('broad themes are labels, not goals', () => {
  const whisperer = (n: string) => card(n, { typeLine: 'Creature — Elf Druid', oracle: 'Whenever you cast a creature spell, draw a card.' });
  it('Creature Spells never becomes a "You keep picking" theme', async () => {
    const { isSideTheme } = await import('../src/engine/steer');
    expect(isSideTheme('theme:creature-spells')).toBe(false);
    expect(isSideTheme('theme:counters')).toBe(true);
  });
  it('is not a vision chip unless the commander is about it', () => {
    const picks = [whisperer('W1'), whisperer('W2'), whisperer('W3')];
    expect(themeOptions([], picks, []).some((o) => o.key === 'creature-spells')).toBe(false);
    expect(themeOptions([], picks, [whisperer('Cmdr')]).some((o) => o.key === 'creature-spells')).toBe(true);
  });
  it('still labels the card itself', () => {
    expect(cardThemes(whisperer('W'))).toContain('theme:creature-spells');
  });
});

describe('jobs never become theme chips', () => {
  it('starring a mana rock adds no Mana Rock theme', async () => {
    const { starFeatures } = await import('../src/engine/swipe');
    const { addCardOtags } = await import('../src/engine/roles');
    const rock = card('Test Rock', { typeLine: 'Artifact', oracle: '{T}: Add one mana of any color.' });
    addCardOtags('Test Rock', ['mana-rock', 'cast-trigger']);
    expect(starFeatures(rock).some((f) => f.includes('mana-rock') || f.includes('cast-trigger'))).toBe(false);
  });
  it('old visions with raw tags are cleaned, and Add to Goal themes show as chips', async () => {
    const { cleanVision, visionThemeGroups } = await import('../src/engine/direction');
    const v = cleanVision({ picks: [], features: ['sub:hydra', 'otag:mana-rock', 'otag:cast-trigger', 'theme:counters'], starred: ['otag:mana-rock', 'sub:hydra'], goalFeatures: ['theme:sacrifice'] });
    expect(v.features).toEqual(['sub:hydra', 'theme:counters']);
    expect(v.starred).toEqual(['sub:hydra']);
    const labels = visionThemeGroups(v).map((g) => g.label);
    expect(labels).toContain('Sacrifice');
    expect(labels).not.toContain('Mana Rock');
  });
});

describe('theme splits keep old decks whole', () => {
  it('a Sacrifice deck also gets Aristocrats, unless you turned it off', async () => {
    const { cleanVision } = await import('../src/engine/direction');
    expect(cleanVision({ picks: [], features: ['theme:sacrifice'] }).features).toContain('theme:aristocrats');
    expect(cleanVision({ picks: [], features: ['theme:sacrifice'], offThemes: ['theme:aristocrats'] }).features).not.toContain('theme:aristocrats');
    expect(cleanVision({ picks: [], features: [], goalFeatures: ['theme:politics'] }).goalFeatures).toContain('theme:monarch');
  });
});
