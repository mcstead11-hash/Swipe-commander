import { describe, it, expect } from 'vitest';
import { seedCards, cached } from '../src/data/cards';
import { addCardOtags } from '../src/engine/roles';
import { bumpOtagVersion } from '../src/engine/steer';
import { sidesOf, themeBalance, balanceBoost } from '../src/engine/themeBalance';
import { scoreCard, rank } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { goalFeatures } from '../src/engine/goal';
import type { Card, Deck } from '../src/data/types';
import type { Candidate } from '../src/sources/types';
import { card, deck, settings, baseline } from './fixtures';

// Matt's case: a Rakdos lands deck with lots of landfall payoffs and few ways to put extra lands down.
const BR = { identity: ['B', 'R'] as Card['identity'] };
const LF = (name: string, text: string, rank = 3000, mv = 3) => card(name, { ...BR, typeLine: 'Creature — Horror', oracle: text, keywords: ['Landfall'], edhrecRank: rank, mv });
const cards = [
  card('Rakdos Lands Cmdr', { ...BR, typeLine: 'Legendary Creature — Demon', oracle: 'Landfall — Whenever a land you control enters, each opponent loses 1 life.', keywords: ['Landfall'] }),
  LF('Ob Nixilis, the Fallen', 'Landfall — Whenever a land you control enters, you may have target player lose 3 life. If you do, put three +1/+1 counters on Ob Nixilis, the Fallen.', 4000, 5),
  LF('Valakut Exploration', 'Landfall — Whenever a land you control enters, exile the top card of your library. You may play that card for as long as it remains exiled.', 2200),
  LF('Akoum Hellhound', 'Landfall — Whenever a land you control enters, Akoum Hellhound gets +2/+2 until end of turn.', 15500, 1),
  LF('Bloodghast', 'Bloodghast can\'t block.\nLandfall — Whenever a land you control enters, you may return Bloodghast from your graveyard to the battlefield.', 1200, 2),
  LF('Tunneling Geopede', 'Landfall — Whenever a land you control enters, Tunneling Geopede deals 1 damage to each opponent.', 9000),
  LF('Retreat to Hagra', 'Landfall — Whenever a land you control enters, choose one —\n• Target creature gets +1/+0 and gains deathtouch until end of turn.\n• Each opponent loses 1 life and you gain 1 life.', 6000),
  card('Crucible of Worlds', { typeLine: 'Artifact', oracle: 'You may play lands from your graveyard.', edhrecRank: 1500, mv: 3 }),
  card('Wayfarer\'s Bauble', { typeLine: 'Artifact', oracle: '{2}, {T}, Sacrifice Wayfarer\'s Bauble: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.', edhrecRank: 400, mv: 1 }),
  card('Solemn Simulacrum', { typeLine: 'Artifact Creature — Golem', oracle: 'When Solemn Simulacrum enters, you may search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.\nWhen Solemn Simulacrum dies, you may draw a card.', edhrecRank: 200, mv: 4 }),
  card('Bloodstained Mire', { typeLine: 'Land', isLand: true, mv: 0, manaCost: '', oracle: '{T}, Pay 1 life, Sacrifice Bloodstained Mire: Search your library for a Swamp or Mountain card, put it onto the battlefield, then shuffle.', edhrecRank: 150 }),
  card('Ancient Greenwarden', { identity: ['G'], typeLine: 'Creature — Elemental', oracle: 'Reach\nYou may play lands from your graveyard.\nIf a land entering the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.', edhrecRank: 1600, mv: 7 }),
  card('Lightning Bolt', { ...BR, typeLine: 'Instant', oracle: 'Lightning Bolt deals 3 damage to any target.', edhrecRank: 80, mv: 1 }),
];
seedCards(cards);
addCardOtags('Crucible of Worlds', ['land-recursion']);
bumpOtagVersion();
const payoffNames = ['Ob Nixilis, the Fallen', 'Valakut Exploration', 'Akoum Hellhound', 'Bloodghast', 'Tunneling Geopede', 'Retreat to Hagra'];
const rakdos = (p: Partial<Deck> = {}) => deck({
  commanders: ['Rakdos Lands Cmdr'], vision: { picks: [], features: [], goal: 'Landfall', goalFeatures: goalFeatures('Landfall') },
  cards: payoffNames.map((name) => ({ name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })), ...p,
});
const c = (n: string) => cached(n)!;

describe('payoffs and enablers', () => {
  it('sorts landfall cards into payoffs and enablers', () => {
    expect(sidesOf(c('Ob Nixilis, the Fallen'), 'landfall')).toEqual(['payoff']);
    expect(sidesOf(c('Crucible of Worlds'), 'landfall')).toEqual(['enabler']);
    expect(sidesOf(c('Wayfarer\'s Bauble'), 'landfall')).toEqual(['enabler']);
    expect(sidesOf(c('Solemn Simulacrum'), 'landfall')).toEqual(['enabler']);
    expect(sidesOf(c('Bloodstained Mire'), 'landfall')).toEqual(['enabler']);
    expect(sidesOf(c('Ancient Greenwarden'), 'landfall')).toEqual(['payoff', 'enabler']);
    expect(sidesOf(c('Lightning Bolt'), 'landfall')).toEqual([]);
  });

  it('a deck of landfall payoffs is short on enablers', () => {
    const row = themeBalance(rakdos()).find((r) => r.key === 'landfall')!;
    expect(row.payoffs.length).toBe(6);
    expect(row.enablers.length).toBe(0);
    expect(row.short).toBe('enabler');
    expect(row.need).toBeGreaterThan(0.5);
  });

  it('enablers get a boost and say why; payoffs and other cards don\'t', () => {
    const d = rakdos();
    const ctx = { deck: d, stats: deckStats(d), baseline, settings };
    const b = scoreCard(c('Wayfarer\'s Bauble'), undefined, ctx);
    expect(b.signals.themeBalance).toBeGreaterThan(0.5);
    expect(b.reasons.join(' | ')).toMatch(/Your Landfall deck needs more enablers \(6 payoffs, 0 enablers\)/);
    expect(scoreCard(c('Lightning Bolt'), undefined, ctx).signals.themeBalance).toBeUndefined();
    expect(balanceBoost(c('Bloodstained Mire'), d)).toBeDefined(); // the Lands feed leans on fetches too
  });

  it('enablers climb the feed when they\'re short', () => {
    const pool = new Map<string, Candidate>();
    const feed = cards.filter((x) => !x.isLand && !payoffNames.includes(x.name) && x.name !== 'Rakdos Lands Cmdr');
    const extraPayoffs = ['Lavaclaw Payoff A', 'Lavaclaw Payoff B'].map((n) => LF(n, 'Landfall — Whenever a land you control enters, each opponent loses 2 life.', 2500));
    seedCards(extraPayoffs);
    const all = [...feed, ...extraPayoffs];
    const order = (d: Deck) => rank(all, pool, { deck: d, stats: deckStats(d), baseline, settings }, ['B', 'R']).map((s) => s.card.name);
    const short = order(rakdos());
    expect(short.indexOf('Wayfarer\'s Bauble')).toBeLessThan(short.indexOf('Lavaclaw Payoff A'));
    // Once the deck has its enablers, the same card drops back.
    const even = rakdos({ cards: [...rakdos().cards.slice(0, 3), ...['Crucible of Worlds', 'Solemn Simulacrum'].map((name) => ({ name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const })), { name: 'Bloodstained Mire', qty: 1, board: 'main', addedBy: 'lands' }] });
    const score = (d: Deck) => scoreCard(c('Wayfarer\'s Bauble'), undefined, { deck: d, stats: deckStats(d), baseline, settings }).signals.themeBalance ?? 0;
    expect(score(even)).toBeLessThan(score(rakdos()));
  });

  it('More Payoffs / More Enablers override the automatic balance', () => {
    const asked = themeBalance(rakdos({ themeSteer: { landfall: 'payoff' } })).find((r) => r.key === 'landfall')!;
    expect(asked.short).toBe('payoff');
    expect(asked.asked).toBe('payoff');
    const d = rakdos({ themeSteer: { landfall: 'payoff' } });
    const ctx = { deck: d, stats: deckStats(d), baseline, settings };
    expect(scoreCard(c('Wayfarer\'s Bauble'), undefined, ctx).signals.themeBalance).toBeUndefined();
    const lf = LF('Asked Payoff', 'Landfall — Whenever a land you control enters, each opponent loses 1 life.');
    seedCards([lf]);
    expect(scoreCard(lf, undefined, ctx).reasons.join(' | ')).toMatch(/You asked for more Landfall payoffs/);
  });

  it('a balanced deck gets no nudge', () => {
    const d = rakdos({ cards: [...rakdos().cards.slice(0, 3), ...['Crucible of Worlds', 'Solemn Simulacrum', 'Wayfarer\'s Bauble'].map((name) => ({ name, qty: 1, board: 'main' as const, addedBy: 'swipe' as const }))] });
    expect(themeBalance(d).find((r) => r.key === 'landfall')!.short).toBeUndefined();
  });
});
