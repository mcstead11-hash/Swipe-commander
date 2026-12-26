import { describe, it, expect, beforeEach } from 'vitest';
import { seedCards } from '../src/data/cards';
import { scoreCard } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { swipeDeck } from '../src/engine/swipe';
import { momentum } from '../src/engine/steer';
import { adminOn, setAdmin, addEntry, logEntries, clearLog, describeShown, describeSwipe, logText, pickSentence, SIGNAL_WORDS, explainSignal } from '../src/engine/steerLog';
import { gatedPart } from '../src/engine/score';
import type { Grades } from '../src/engine/quality';
import { tuning } from '../src/config/tuning';
import { card, deck, settings, baseline } from './fixtures';

const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage ??= {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
};

const elf = card('Llanowar Elves', { identity: ['G'], typeLine: 'Creature — Elf Druid', oracle: '{T}: Add {G}.' });
const lord = card('Elvish Archdruid', { identity: ['G'], typeLine: 'Creature — Elf Druid', oracle: 'Other Elf creatures you control get +1/+1. {T}: Add {G} for each Elf you control.' });

describe('admin steering log', () => {
  beforeEach(() => { setAdmin(false); });

  it('records nothing unless admin is turned on for this device', () => {
    expect(adminOn()).toBe(false);
    addEntry({ deck: 'd', kind: 'undo', title: 'You undid X', card: 'X', rows: [] });
    expect(logEntries()).toEqual([]);
    setAdmin(true);
    addEntry({ deck: 'd', kind: 'undo', title: 'You undid X', card: 'X', rows: [] });
    expect(logEntries()).toHaveLength(1);
    clearLog('d');
    expect(logEntries()).toEqual([]);
    setAdmin(false);
  });

  it('explains a shown card in plain words, with the numbers only in Copy Log', () => {
    seedCards([elf, lord]);
    const d = deck({ id: 'x', commanders: [] });
    const ctx = { deck: d, stats: deckStats(d), baseline, settings, identity: ['G'] };
    const ranked = [lord, elf].map((c) => scoreCard(c, undefined, ctx)).sort((a, b) => b.score - a.score);
    const e = describeShown(ranked[1], d, ranked, { reason: 'mdfcSlot' }, []);
    expect(e.title).toBe(`Showing ${ranked[1].card.name}`);
    expect(e.rows.find((r) => r.label === 'Why now')?.text).toBe(pickSentence({ reason: 'mdfcSlot' }, 'Medium'));
    expect(e.summary).toMatch(/2nd of 2 cards/);
    // Nothing on screen is a number or a code name
    const screen = [e.summary, ...e.rows.flatMap((r) => [r.text, ...(r.items || []).map((x) => x.name)])].join(' ');
    expect(screen).not.toMatch(/score|gate|[a-z]+\.[a-z]+|[+−]\d/);
    expect(logText([{ ...e, at: 0 }])).toMatch(/Numbers: rank 2\/2 \| score/);
  });

  it('has plain words for every score signal and every pick rule', () => {
    const keys = new Set([...Object.keys(tuning.weights), 'landQuality', 'untapped', 'mdfcLand']);
    for (const k of ['jitter', 'synergyCutoff', 'stapleRoles', 'coreUntil', 'applyInRoleFeeds']) keys.delete(k);
    const missing = [...keys].filter((k) => typeof (tuning.weights as Record<string, unknown>)[k] !== 'object' && !SIGNAL_WORDS[k]
      && !/^(ubiquitous|tutor|rampUp|earlyPenalty|latePenalty)/.test(k));
    expect(missing).toEqual([]);
    for (const r of ['top', 'wildcard', 'roleGap', 'sideTheme', 'offGoal', 'probe', 'maybe', 'list', 'landSlot', 'mdfcSlot', 'fallback'] as const)
      expect(pickSentence({ reason: r, detail: 'removal' }, 'Medium')).not.toBe('');
  });

  it('says what a swipe taught the feed', () => {
    seedCards([elf, lord]);
    const d = deck({ id: 'x', commanders: [] });
    const r = swipeDeck(d, settings, 'Elvish Archdruid', 'right');
    const e = describeSwipe(lord, 'Elvish Archdruid', 'right', false, d, r.deck, settings, r.settings, momentum(r.deck, [elf, lord]));
    expect(e.title).toBe('You added Elvish Archdruid');
    expect(e.rows.find((r) => r.label === 'Noted you like')?.items?.length).toBeGreaterThan(0);
    const s = swipeDeck(d, settings, 'Llanowar Elves', 'left', true);
    const no = describeSwipe(elf, 'Llanowar Elves', 'left', true, d, s.deck, settings, s.settings);
    expect(no.title).toBe('You said never Llanowar Elves');
    expect(no.rows.find((r) => r.label === 'This card')?.text).toMatch(/^Won't show up in this deck again/);
  });

  it('names the picks and shared traits behind "Like your recent picks", not just the label', () => {
    const ramp1 = card('Ramp One', { identity: ['G'], otags: ['mana-dork', 'untapper'], oracle: '{T}: Add {G}. Untap target permanent.' });
    const ramp2 = card('Ramp Two', { identity: ['G'], otags: ['mana-dork', 'untapper'], oracle: '{T}: Add {G}. Untap another target permanent.' });
    const other = card('Other', { identity: ['G'], otags: ['lifegain'], oracle: 'You gain 3 life.' });
    seedCards([ramp1, ramp2, other]);
    const d0 = deck({ id: 'x', commanders: [] });
    const d = swipeDeck(d0, settings, 'Ramp One', 'right').deck;
    const m = momentum(d, [ramp1, ramp2, other]);
    const ctx = { deck: d, stats: deckStats(d), baseline, settings, identity: ['G'], momentum: m };
    const sc = scoreCard(ramp2, undefined, ctx);
    expect(sc.signals.steer).toBeGreaterThan(0);
    expect(explainSignal('steer', 1, sc, d, { momentum: m })).toMatch(/^Like your recent picks: Ramp One \(/);
  });

  it('quality bars are named by their theme, never "Undefined"', () => {
    const d = deck({ id: 'x', commanders: [] });
    const after = { ...d, qualityBars: { vehicles: 0.5, 'otag:mana-rock': 0.5 }, history: [] };
    const e = describeSwipe(undefined, 'X', 'left', false, d, after, settings, settings);
    const t = e.rows.find((r) => r.label === 'Pickier about')!.text!;
    expect(t).not.toMatch(/undefined/i);
    expect(t).toMatch(/Vehicles/);
  });

  it('the spice deep-cut bonus only counts in full for cards that fit the deck', () => {
    const g = (fGate: number) => ({ quality: 6, fit: fGate > 0.5 ? 8 : 1, bar: 3.75, qGate: 1, fGate, pop: 0.2, popWhy: 'none', fitLevel: 'none', themeKeys: [] }) as unknown as Grades;
    expect(gatedPart('spice.deepcut', 1, g(1), 1)).toBe(1);
    expect(gatedPart('spice.deepcut', 1, g(0.2), 1)).toBeCloseTo(0.2);
    expect(gatedPart('steer', 1, g(0.2), 0.2)).toBe(1); // picks-based signals go by Quality only
  });
});
