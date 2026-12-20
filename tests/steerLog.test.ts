import { describe, it, expect, beforeEach } from 'vitest';
import { seedCards } from '../src/data/cards';
import { scoreCard } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { swipeDeck } from '../src/engine/swipe';
import { momentum } from '../src/engine/steer';
import { adminOn, setAdmin, addEntry, logEntries, clearLog, describeShown, describeSwipe, logText } from '../src/engine/steerLog';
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
    addEntry({ deck: 'd', kind: 'undo', action: 'Undo', card: 'X', rows: [] });
    expect(logEntries()).toEqual([]);
    setAdmin(true);
    addEntry({ deck: 'd', kind: 'undo', action: 'Undo', card: 'X', rows: [] });
    expect(logEntries()).toHaveLength(1);
    clearLog('d');
    expect(logEntries()).toEqual([]);
    setAdmin(false);
  });

  it('says where a shown card ranks and what drove its score', () => {
    seedCards([elf, lord]);
    const d = deck({ id: 'x', commanders: [] });
    const ctx = { deck: d, stats: deckStats(d), baseline, settings, identity: ['G'] };
    const ranked = [lord, elf].map((c) => scoreCard(c, undefined, ctx)).sort((a, b) => b.score - a.score);
    const e = describeShown(ranked[1], d, ranked, ['Main feed']);
    expect(e.card).toBe(ranked[1].card.name);
    expect(e.summary).toMatch(/^Rank 2 of 2 · score/);
    expect(e.rows.find((r) => r.label === 'Came up')?.text).toContain('Main feed');
    // Signals read as plain names, never raw keys like edhrec.synergy
    for (const x of e.rows.find((r) => r.label === 'Score from')?.items ?? []) expect(x.name).not.toMatch(/^[a-z]+\.[a-z]+$/);
    expect(e.more?.some((r) => r.label === 'Top of the feed now')).toBe(true);
  });

  it('says what a swipe taught the feed', () => {
    seedCards([elf, lord]);
    const d = deck({ id: 'x', commanders: [] });
    const r = swipeDeck(d, settings, 'Elvish Archdruid', 'right');
    const e = describeSwipe(lord, 'Elvish Archdruid', 'right', false, d, r.deck, settings, r.settings, momentum(r.deck, [elf, lord]));
    expect([e.action, e.card]).toEqual(['Add', 'Elvish Archdruid']);
    expect(e.rows.find((r) => r.label === 'Taste')?.items?.every((x) => x.tone === 'up')).toBe(true);
    const s = swipeDeck(d, settings, 'Llanowar Elves', 'left', true);
    const no = describeSwipe(elf, 'Llanowar Elves', 'left', true, d, s.deck, settings, s.settings);
    expect(no.action).toBe('Not For This Deck');
    expect(no.rows.find((r) => r.label === 'This card')?.text).toMatch(/^Won't show again in this deck/);
    expect(logText([{ ...no, at: 0 }])).toContain("This card: Won't show again in this deck");
  });
});
