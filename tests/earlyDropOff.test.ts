import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { challengeSkipsGoal, isFirstDeck } from '../src/engine/direction';
import { clearEvents, isTestBrowser, logStep, pendingEvents, SETUP_STEPS } from '../src/engine/events';
import { finishOfferDue, offered } from '../src/engine/finishOffer';
import { showsFinishPill } from '../src/ui/FinishButton';
import type { DeckAction } from '../src/data/types';
import { deck } from './fixtures';

// Fixes for decks given up on early (Matt 2026-12-25).
describe('setup', () => {
  const wheel = (goal: string) => deck({ cards: [], challenge: { cheated: false }, vision: { picks: [], features: [], goal } });
  it('a Challenge skips the goal question, except Tribal (which type?), bracket 1 and a deck already going', () => {
    expect(challengeSkipsGoal(wheel('Build around Tokens'))).toBe(true);
    expect(challengeSkipsGoal(wheel('Build around Tribal'))).toBe(false);
    expect(challengeSkipsGoal({ ...wheel('Build around Tokens'), bracket: 1 })).toBe(false);
    expect(challengeSkipsGoal({ ...wheel('Build around Tokens'), swipeCount: 4 })).toBe(false);
    expect(challengeSkipsGoal({ ...wheel('Build around Tokens'), challenge: undefined })).toBe(false);
  });
  it('only the one deck someone has, before any cards, is a first deck', () => {
    const d = deck({ id: 'a', cards: [] });
    expect(isFirstDeck(d, [d])).toBe(true);
    expect(isFirstDeck(d, [d, deck({ id: 'b' })])).toBe(false);
    expect(isFirstDeck({ ...d, swipeCount: 1 }, [d])).toBe(false);
  });
});

describe('Finish My Deck offer', () => {
  const run = (adds: number, skips: number): DeckAction[] => [
    ...Array.from({ length: adds }, (_, i) => ({ kind: 'swipe' as const, name: 'y' + i, dir: 'right' as const, features: [] })),
    ...Array.from({ length: skips }, (_, i) => ({ kind: 'swipe' as const, name: 'n' + i, dir: 'left' as const, features: [] })),
  ];
  const at = (size: number) => ({ size, nonland: [], avgMv: 3, pickedLands: 0 }) as unknown as Parameters<typeof finishOfferDue>[1];
  it('comes from 25 cards, after a long run of skips', () => {
    const d = deck({ history: run(2, 23), halfwayCheck: true });
    expect(finishOfferDue(d, at(60))).toBe(true);
    expect(finishOfferDue(d, at(24))).toBe(false);
    expect(finishOfferDue(d, at(34))).toBe(true);
    expect(finishOfferDue(d, at(100))).toBe(false);
    expect(finishOfferDue({ ...d, finishOffer: true }, at(60))).toBe(false);
    expect(finishOfferDue({ ...d, mode: 'upgrade' }, at(60))).toBe(false);
    expect(finishOfferDue({ ...d, history: run(3, 22) }, at(60))).toBe(false);
    expect(finishOfferDue({ ...d, history: run(0, 24) }, at(60))).toBe(false);
  });
  it('can come back later, 60 swipes on, three times at most', () => {
    let d = deck({ history: run(2, 23), halfwayCheck: true, swipeCount: 100 });
    d = { ...d, ...offered(d) };
    expect(finishOfferDue({ ...d, swipeCount: 159 }, at(60))).toBe(false);
    expect(finishOfferDue({ ...d, swipeCount: 160 }, at(60))).toBe(true);
    d = { ...d, swipeCount: 160 }; d = { ...d, ...offered(d) };
    d = { ...d, swipeCount: 220 }; d = { ...d, ...offered(d) };
    expect(finishOfferDue({ ...d, swipeCount: 900 }, at(60))).toBe(false);
  });
});

describe('Finish on the swipe screen', () => {
  it('shows from 25 cards until the deck is full, only on decks being built', () => {
    expect(showsFinishPill({ mode: 'build' }, 24)).toBe(false);
    expect(showsFinishPill({ mode: 'build' }, 25)).toBe(true);
    expect(showsFinishPill({ mode: 'build' }, 99)).toBe(true);
    expect(showsFinishPill({ mode: 'build' }, 100)).toBe(false);
    expect(showsFinishPill({ mode: 'upgrade' }, 60)).toBe(false);
  });
});

describe('counting', () => {
  beforeEach(() => clearEvents());
  afterEach(() => { vi.unstubAllGlobals(); clearEvents(); });
  it('logs each setup step once per deck', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone) Version/26.0 Safari/604.1' });
    logStep('new'); logStep('new'); logStep('goal', deck({ id: 'a' })); logStep('goal', deck({ id: 'b' }));
    expect(pendingEvents().map((e) => [e.kind, e.data?.step, e.deck_id])).toEqual([['step', 'new', undefined], ['step', 'goal', 'a'], ['step', 'goal', 'b']]);
  });
  it('leaves out our own test browsers', () => {
    expect(isTestBrowser({ userAgent: 'Mozilla/5.0 (Windows NT 10.0) Claude/19.28495.1 Chrome/156.0 Safari/537.36' })).toBe(true);
    expect(isTestBrowser({ userAgent: 'Chrome/159.0', webdriver: true })).toBe(true);
    expect(isTestBrowser({ userAgent: 'Mozilla/5.0 (iPhone) CriOS/159.0' })).toBe(false);
    vi.stubGlobal('navigator', { userAgent: 'x Claude/19.2 y' });
    logStep('new');
    expect(pendingEvents()).toEqual([]);
  });
  it('the database knows every step, and the privacy page says so', () => {
    const sql = readFileSync('supabase/migrations/20261225_visits.sql', 'utf8');
    expect(sql).toContain("'visit','step'");
    for (const s of SETUP_STEPS) expect(sql).toContain(`'${s}'`);
    expect(readFileSync('public/privacy.html', 'utf8')).toContain('How far you get when setting up a deck');
  });
});
