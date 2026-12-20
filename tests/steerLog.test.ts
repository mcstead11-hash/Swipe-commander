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
    addEntry({ deck: 'd', kind: 'undo', title: 'Undo: X', lines: [] });
    expect(logEntries()).toEqual([]);
    setAdmin(true);
    addEntry({ deck: 'd', kind: 'undo', title: 'Undo: X', lines: [] });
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
    const e = describeShown(ranked[1], d, ranked, ['Feed: main']);
    expect(e.title).toBe(`Shown: ${ranked[1].card.name}`);
    expect(e.lines[0]).toMatch(/^#2 of 2 · score/);
    expect(e.lines).toContain('Feed: main');
    expect(e.lines.some((l) => l.startsWith('Top now: '))).toBe(true);
  });

  it('says what a swipe taught the feed', () => {
    seedCards([elf, lord]);
    const d = deck({ id: 'x', commanders: [] });
    const r = swipeDeck(d, settings, 'Elvish Archdruid', 'right');
    const e = describeSwipe(lord, 'Elvish Archdruid', 'right', false, d, r.deck, settings, r.settings, momentum(r.deck, [elf, lord]));
    expect(e.title).toBe('Add: Elvish Archdruid');
    expect(e.lines.some((l) => l.startsWith('Deck taste: '))).toBe(true);
    const s = swipeDeck(d, settings, 'Llanowar Elves', 'left', true);
    const no = describeSwipe(elf, 'Llanowar Elves', 'left', true, d, s.deck, settings, s.settings);
    expect(no.title).toBe('Not For This Deck: Llanowar Elves');
    expect(no.lines).toContain('Blacklisted for this deck');
    expect(logText([{ ...no, at: 0 }])).toContain('Blacklisted for this deck');
  });
});
