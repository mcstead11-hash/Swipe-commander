import { describe, it, expect } from 'vitest';
import { rank } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { seedCards } from '../src/data/cards';
import { addCardOtags } from '../src/engine/roles';
import { swipeDeck } from '../src/engine/swipe';
import { bumpOtagVersion } from '../src/engine/steer';
import { card, deck, settings, baseline } from './fixtures';
import type { Candidate } from '../src/sources/types';

function pool() {
  const cards = [];
  for (let i = 0; i < 40; i++) cards.push(card(`Donate ${i}`, { typeLine: 'Enchantment', oracle: 'Target opponent gains control of target permanent you control.', mv: 2 + (i % 4) }));
  for (let i = 0; i < 40; i++) cards.push(card(`Sac ${i}`, { typeLine: 'Creature — Human', oracle: 'Sacrifice another creature: Scry 1.', mv: 2 + (i % 4) }));
  for (let i = 0; i < 120; i++) cards.push(card(`Generic ${i}`, { typeLine: 'Creature — Beast', oracle: 'Trample.', mv: 2 + (i % 4) }));
  seedCards(cards);
  for (let i = 0; i < 40; i++) { addCardOtags(`Donate ${i}`, ['donate']); addCardOtags(`Sac ${i}`, ['sacrifice-outlet']); }
  bumpOtagVersion();
  const cands = new Map<string, Candidate>(cards.map((c, i) => [c.name, { name: c.name, signals: { 'edhrec.inclusion': c.name.startsWith('Generic') ? 0.6 - i / 1000 : 0.2 }, reasons: [] }]));
  return { cards, cands };
}

describe('steering', () => {
  it('one accept moves same-mechanic cards up right away and explains why', () => {
    const { cards, cands } = pool();
    let d = deck({ spice: 2 });
    const before = rank(cards, cands, { deck: d, stats: deckStats(d), baseline, settings }, []);
    const pos = (r: typeof before, n: string) => r.findIndex((x) => x.card.name === n);
    ({ deck: d } = swipeDeck(d, settings, 'Donate 0', 'right'));
    const after = rank(cards, cands, { deck: d, stats: deckStats(d), baseline, settings }, []);
    expect(pos(after, 'Donate 5')).toBeLessThan(pos(before, 'Donate 5'));
    expect(after.slice(0, 5).every((x) => x.card.name.startsWith('Donate'))).toBe(true);
    expect(after[0].reasons[0]).toBe('Because you added Donate 0 (Donate)');
  });

  it('a skip pushes that mechanic down', () => {
    const { cards, cands } = pool();
    let d = deck({ spice: 2 });
    ({ deck: d } = swipeDeck(d, settings, 'Donate 0', 'right'));
    ({ deck: d } = swipeDeck(d, settings, 'Sac 0', 'left'));
    const r = rank(cards, cands, { deck: d, stats: deckStats(d), baseline, settings }, []);
    const firstSac = r.findIndex((x) => x.card.name.startsWith('Sac'));
    const firstGeneric = r.findIndex((x) => x.card.name.startsWith('Generic'));
    expect(firstSac).toBeGreaterThan(firstGeneric);
  });
});

describe('side themes', () => {
  it('every 4th card comes from an off-goal theme you picked, and skipping goal cards relaxes the goal', async () => {
    const { pickFeed } = await import('../src/engine/score');
    const { momentum, sideTheme } = await import('../src/engine/steer');
    const { cards, cands } = pool();
    let d = deck({ spice: 2, vision: { picks: [], features: [], goal: 'sac', goalFeatures: ['otag:sacrifice-outlet'] } });
    ({ deck: d } = swipeDeck(d, settings, 'Donate 0', 'right'));
    ({ deck: d } = swipeDeck(d, settings, 'Sac 0', 'left'));
    ({ deck: d } = swipeDeck(d, settings, 'Sac 1', 'left'));
    const m = momentum(d, cards) ?? null;
    expect(sideTheme(d, m, 1)?.feature).toMatch(/donate|gifts/);
    const r = rank(cards, cands, { deck: d, stats: deckStats(d), baseline, settings, momentum: m }, []);
    const sac = r.find((x) => x.card.name === 'Sac 5')!;
    expect(sac.signals.goal).toBeLessThan(1);
    expect(pickFeed(r, d, m, () => 0.99)!.card.name.startsWith('Donate')).toBe(true); // swipeCount 3 -> side slot
  });
});

describe('goal text to otags', () => {
  it('maps free text to Scryfall mechanics', async () => {
    const { goalFeatures } = await import('../src/engine/goal');
    expect(goalFeatures('give my opponents stuff')).toContain('otag:donate');
    expect(goalFeatures('bounce my lands for value')).toEqual(expect.arrayContaining(['otag:bounce', 'otag:lands-matter']));
    expect(goalFeatures('keeping islands')).not.toContain('otag:pinger');
    expect(goalFeatures('keeping islands')).not.toContain('otag:lands-matter');
    expect(goalFeatures('+1/+1 counters everywhere')).toContain('otag:counters-matter');
  });
});

describe('side-theme prompt gating', () => {
  it('first time ok; after a decline needs suggestAgainAfter more cards; a second decline ends it', async () => {
    const { promptAllowed, declinePrompt } = await import('../src/engine/steer');
    const { seedCards } = await import('../src/data/cards');
    const { tuning } = await import('../src/config/tuning');
    const { card, deck } = await import('./fixtures');
    const mk = (n: number) => Array.from({ length: n }, (_, i) => card('Bouncer' + i, { oracle: 'Return target creature to its owner\'s hand. Create a 1/1 token.' }));
    const cards = mk(30); seedCards(cards);
    const f = 'theme:tokens';
    const withN = (n: number, d = deck()) => ({ ...d, cards: cards.slice(0, n).map((c) => ({ name: c.name, qty: 1, board: 'main' as const })) });
    let d = withN(3);
    expect(promptAllowed(d, f)).toBe(true);
    d = { ...d, themePrompts: declinePrompt(d, f) };
    expect(promptAllowed(withN(3 + tuning.steering.suggestAgainAfter - 1, d), f)).toBe(false);
    d = withN(3 + tuning.steering.suggestAgainAfter, d);
    expect(promptAllowed(d, f)).toBe(true);
    d = { ...d, themePrompts: declinePrompt(d, f) };
    expect(promptAllowed(withN(30, d), f)).toBe(false);
  });
});

describe('definitely yes / definitely not', () => {
  it('definitely yes adds the card, stars its mechanics, and steers harder than a plain add', async () => {
    const { skipState } = await import('../src/engine/score');
    const { cards, cands } = pool();
    const plain = swipeDeck(deck({ spice: 2 }), settings, 'Donate 0', 'right').deck;
    const strong = swipeDeck(deck({ spice: 2 }), settings, 'Donate 0', 'right', true).deck;
    expect(strong.cards.some((c) => c.name === 'Donate 0' && c.board === 'main')).toBe(true);
    expect(strong.vision?.perfect).toContain('Donate 0');
    expect(strong.vision?.starred).toContain('otag:donate');
    const last = strong.history[strong.history.length - 1];
    expect(last.kind === 'swipe' && last.strong).toBe(true);
    const score = (d: typeof plain) => rank(cards, cands, { deck: d, stats: deckStats(d), baseline, settings }, []).find((x) => x.card.name === 'Donate 7')!.score;
    expect(score(strong)).toBeGreaterThan(score(plain));
    expect(skipState(strong, 'Donate 0')).toBeNull();
  });

  it('definitely not blacklists at once and pushes its mechanics down harder than a skip', async () => {
    const { skipState } = await import('../src/engine/score');
    const { cards, cands } = pool();
    const plain = swipeDeck(deck({ spice: 2 }), settings, 'Sac 0', 'left').deck;
    const strong = swipeDeck(deck({ spice: 2 }), settings, 'Sac 0', 'left', true).deck;
    expect(skipState(plain, 'Sac 0')).toBe('skipped');
    expect(skipState(strong, 'Sac 0')).toBe('blacklisted');
    const score = (d: typeof plain) => rank(cards, cands, { deck: d, stats: deckStats(d), baseline, settings }, []).find((x) => x.card.name === 'Sac 7')!.score;
    expect(score(strong)).toBeLessThan(score(plain));
    // other cards with the theme still show (pushed down, never hidden)
    expect(rank(cards, cands, { deck: strong, stats: deckStats(strong), baseline, settings }, []).some((x) => x.card.name === 'Sac 7')).toBe(true);
  });

  it('swipe-up maybe is never strong', () => {
    const d = swipeDeck(deck({ spice: 2 }), settings, 'Donate 0', 'up', true).deck;
    const last = d.history[d.history.length - 1];
    expect(last.kind === 'swipe' && last.strong).toBeFalsy();
    expect(d.cards.find((c) => c.name === 'Donate 0')?.board).toBe('maybe');
  });
});

describe('"You keep picking X" prompt (Matt 2026-12-12)', () => {
  it('Maybes never count as picks: three Maybes raise no prompt, three Adds do', async () => {
    const { momentum, sideTheme } = await import('../src/engine/steer');
    const { tuning } = await import('../src/config/tuning');
    const n = tuning.steering.suggestAt;
    const { cards } = pool();
    let maybes = deck({ spice: 2 });
    for (let i = 0; i < n + 2; i++) ({ deck: maybes } = swipeDeck(maybes, settings, `Donate ${i}`, 'up'));
    const mm = momentum(maybes, cards);
    expect(mm?.accepts ?? []).toHaveLength(0);
    expect(sideTheme(maybes, mm, n, true)).toBeUndefined();
    let adds = deck({ spice: 2 });
    for (let i = 0; i < n; i++) ({ deck: adds } = swipeDeck(adds, settings, `Donate ${i}`, 'right'));
    expect(sideTheme(adds, momentum(adds, cards), n, true)?.feature).toMatch(/donate|gifts/);
    // Mixed: Adds short of the bar plus Maybes still isn't "keep picking".
    let mixed = deck({ spice: 2 });
    for (let i = 0; i < n - 1; i++) ({ deck: mixed } = swipeDeck(mixed, settings, `Donate ${i}`, 'right'));
    for (let i = n; i < n + 3; i++) ({ deck: mixed } = swipeDeck(mixed, settings, `Donate ${i}`, 'up'));
    expect(sideTheme(mixed, momentum(mixed, cards), n, true)).toBeUndefined();
  });

  it('a Maybe is never the "Because you added" card', () => {
    const { cards, cands } = pool();
    let d = deck({ spice: 2 });
    ({ deck: d } = swipeDeck(d, settings, 'Donate 0', 'up'));
    const r = rank(cards, cands, { deck: d, stats: deckStats(d), baseline, settings }, []);
    expect(r.flatMap((x) => x.reasons).some((t) => t.includes('Because you added Donate 0'))).toBe(false);
  });

  it('only Add to Goal changes themes; ✕ and timing out leave the vision exactly as it was', async () => {
    const { answerPrompt } = await import('../src/engine/sidePrompt');
    const f = 'theme:reanimator';
    const vision = { picks: ['A'], features: ['theme:tokens'], goalFeatures: ['theme:tokens'], offThemes: [f], starred: [] };
    const d = deck({ vision });
    for (const answer of ['no', 'timeout'] as const) {
      const p = answerPrompt(d, f, answer);
      expect(p.vision).toBeUndefined();
      const after = { ...d, ...p };
      expect(after.vision).toEqual(vision);
      expect(after.themePrompts?.[f]?.n).toBe(1);
      expect(after.dismissedThemes?.includes(f) ?? false).toBe(answer === 'no');
    }
    const yes = { ...d, ...answerPrompt({ ...d, dismissedThemes: [f] }, f, 'yes') };
    expect(yes.vision?.goalFeatures).toEqual(['theme:tokens', f]);
    expect(yes.vision?.offThemes).toEqual([]);
    expect(yes.dismissedThemes).toEqual([]);
    expect(yes.themePrompts).toBeUndefined();
  });
});
