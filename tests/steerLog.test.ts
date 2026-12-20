import { describe, it, expect, beforeEach } from 'vitest';
import { seedCards } from '../src/data/cards';
import { scoreCard } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { swipeDeck } from '../src/engine/swipe';
import { momentum } from '../src/engine/steer';
import { adminOn, setAdmin, addEntry, logEntries, clearLog, describeShown, describeSwipe, logText, pickSentence, SIGNAL_WORDS } from '../src/engine/steerLog';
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
    for (const r of ['top', 'wildcard', 'roleGap', 'sideTheme', 'offGoal', 'probe', 'maybe', 'landSlot', 'mdfcSlot', 'fallback'] as const)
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
});
