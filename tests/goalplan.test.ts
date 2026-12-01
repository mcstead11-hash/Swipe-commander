import { mechanicQuery } from '../src/sources/spice';
import { describe, it, expect } from 'vitest';
import { goalFeatures, goalPlan } from '../src/engine/goal';

/** Abstract win plans: each step lists mechanics that would count as "understood" (any one is enough). */
const PLANS: [string, string[][]][] = [
  ['i want to make a bunch of artifact tokens to use for value before animate them to swing out on my opponents',
    [['theme:artifact-tokens', 'otag:synergy-artifact'], ['otag:sacrifice-outlet'], ['theme:animate'], ['theme:attack', 'otag:anthem', 'otag:extra-combat']]],
  ['ramp into huge creatures and stomp everyone', [['otag:land-ramp', 'otag:mana-rock'], ['theme:big']]],
  ['sacrifice my creatures to drain everyone out', [['otag:sacrifice-outlet', 'otag:death-trigger'], ['otag:life-drain']]],
  ['fill my graveyard then bring it all back at once', [['otag:self-mill'], ['otag:reanimate']]],
  ["steal my opponents' best creatures and beat them with their own stuff", [['otag:theft', 'otag:threaten'], ['theme:attack']]],
  ['make tons of tokens then pump them all and attack', [['otag:synergy-token', 'theme:tokens'], ['otag:anthem', 'theme:attack']]],
  ['lock the table with taxes and win slowly with drain', [['otag:tax', 'theme:stax'], ['otag:life-drain']]],
  ['give my opponents bad permanents and punish them', [['otag:donate'], ['otag:punisher']]],
  ['copy my spells for a huge storm turn', [['otag:copy-spell', 'otag:copy'], ['theme:spells', 'otag:cast-trigger']]],
  ['blink my creatures for value and grind them out', [['otag:blink', 'otag:flicker-creature']]],
  ['mill all my opponents out', [['otag:mill']]],
  ['put +1/+1 counters everywhere and then swing with huge creatures', [['otag:counters-matter'], ['theme:attack', 'theme:big']]],
  ['gain lots of life and turn it into damage', [['otag:synergy-lifegain', 'otag:lifegain-matters'], ['otag:life-drain', 'theme:burn']]],
  ['play extra lands every turn and make elementals that swing', [['otag:extra-land', 'otag:lands-matter'], ['theme:attack']]],
  ['suit up my commander with equipment and kill in one hit', [['otag:synergy-equipment'], ['theme:voltron']]],
  ['make treasure then cash it in for a giant x spell', [['theme:artifact-tokens'], ['otag:sacrifice-outlet', 'theme:big']]],
  ['discard my hand then reanimate the fatties', [['otag:discard', 'otag:discard-matters'], ['otag:reanimate']]],
  ['flip coins and cause chaos until someone dies', [['otag:coin-flip']]],
];

describe('abstract win plans', () => {
  it('finds a mechanic for every step of most plans', () => {
    let steps = 0, hit = 0, full = 0;
    const misses: string[] = [];
    for (const [text, want] of PLANS) {
      const got = goalFeatures(text);
      const ok = want.map((alts) => alts.some((a) => got.includes(a)));
      steps += want.length; hit += ok.filter(Boolean).length;
      if (ok.every(Boolean)) full++; else misses.push(`${text} -> ${got.join(' ')}`);
    }
    console.log(`steps understood ${hit}/${steps}, plans fully understood ${full}/${PLANS.length}\n` + misses.join('\n'));
    expect(full / PLANS.length).toBeGreaterThanOrEqual(0.8);
  });
  it('splits the artifact plan into engine and finisher', () => {
    const plan = goalPlan('i want to make a bunch of artifact tokens to use for value before animate them to swing out on my opponents');
    expect(plan.length).toBeGreaterThanOrEqual(3);
    expect(plan[plan.length - 1].role).toBe('finisher');
    expect(plan[0].role).toBe('engine');
    // every step has a mechanic in the first few goal features (those get searched and shown first)
    const gf = goalFeatures('i want to make a bunch of artifact tokens to use for value before animate them to swing out on my opponents').slice(0, 6);
    expect(gf).toEqual(expect.arrayContaining(['theme:artifact-tokens', 'otag:sacrifice-outlet', 'theme:animate']));
  });
});

describe('signposts seed every step of the plan', async () => {
  const { nextRound, rejectedFeatures } = await import('../src/engine/direction');
  const { seedCards } = await import('../src/data/cards');
  const { addCardOtags } = await import('../src/engine/roles');
  const { card, deck } = await import('./fixtures');
  it('3 rounds show artifact tokens, a sac outlet, an animator and a finisher', () => {
    const mk = (n: string, oracle: string, i: number) => card(n, { identity: ['U'], typeLine: 'Artifact', oracle, mv: 2 + (i % 4) });
    const cards = [
      ...Array.from({ length: 8 }, (_, i) => mk(`Treasure ${i}`, 'When this enters, create a Treasure token.', i)),
      ...Array.from({ length: 8 }, (_, i) => mk(`Outlet ${i}`, 'Sacrifice another artifact: Scry 1.', i)),
      ...Array.from({ length: 8 }, (_, i) => mk(`Animate ${i}`, 'Target noncreature artifact becomes an artifact creature with base power and toughness 4/4.', i)),
      ...Array.from({ length: 8 }, (_, i) => mk(`Hoof ${i}`, 'Creatures you control get +2/+2 and gain trample until end of turn.', i)),
      ...Array.from({ length: 60 }, (_, i) => mk(`Filler ${i}`, i % 2 ? 'Whenever you cast an instant or sorcery spell, scry 1.' : 'Flying. When this enters, draw a card.', i)),
    ];
    seedCards(cards);
    for (let i = 0; i < 8; i++) addCardOtags(`Outlet ${i}`, ['sacrifice-outlet']);
    for (let i = 0; i < 8; i++) addCardOtags(`Hoof ${i}`, ['anthem']); // Scryfall tags team pumps as anthem
    const cands = new Map(cards.map((c) => [c.name, { name: c.name, signals: { 'edhrec.synergy': c.name.startsWith('Filler') ? 0.4 : 0.05 }, reasons: [] }]));
    const seed = goalFeatures('i want to make a bunch of artifact tokens to use for value before animate them to swing out on my opponents');
    const shown = new Set<string>();
    const log: { shown: typeof cards; picks: typeof cards }[] = [];
    for (let r = 0; r < 3; r++) {
      const opts = nextRound(cards, cands, [], shown, deck({ commanders: ['X'] }), new Set(), () => 0.5, seed, rejectedFeatures(log));
      opts.forEach((c) => shown.add(c.name));
      log.push({ shown: opts, picks: [] });
    }
    const names = [...shown];
    for (const p of ['Treasure', 'Outlet', 'Animate', 'Hoof']) expect(names.some((n) => n.startsWith(p))).toBe(true);
  });
});


describe('goal chips', () => {
  it('every chip maps to at least one Scryfall otag or keyword mechanic', async () => {
    const { goalFeatures } = await import('../src/engine/goal');
    const { tuning } = await import('../src/config/tuning');
    for (const c of tuning.goal.chips) {
      const fs = goalFeatures(c);
      const searchable = (f: string) => f.startsWith('otag:') || f.startsWith('kw:') || !!mechanicQuery(f);
      expect(fs.some(searchable), c + ' -> ' + fs.join(' ')).toBe(true);
    }
  });
  it('ranks chips the commander fits first', async () => {
    const { rankChips } = await import('../src/engine/goal');
    const cmd = { name: 'X' } as any, pool = [{ name: 'a' }, { name: 'b' }] as any[];
    const feats = (c: any) => (c.name === 'X' ? ['otag:donate'] : ['otag:synergy-token']);
    const r = rankChips(['Tokens', 'Mill', 'Donate'], [cmd], pool, feats);
    expect(r).toEqual(['Donate', 'Tokens', 'Mill']);
  });
});
