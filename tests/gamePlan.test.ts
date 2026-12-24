import { describe, it, expect } from 'vitest';
import { PLAYS } from '../src/config/gamePlan';
import { THEMES } from '../src/config/themes';
import { gamePlan } from '../src/engine/gamePlan';
import { goalPlan, goalVision } from '../src/engine/goal';
import type { Card } from '../src/data/types';
import type { Combo } from '../src/sources/spellbook';
import { card, deck } from './fixtures';

// The finished deck's game plan: what it does, then how it really wins.
const many = (n: number, name: string, p: Partial<Card>) => Array.from({ length: n }, (_, i) => card(`${name} ${i}`, p));
const swords = (n: number) => many(n, 'Sword', { typeLine: 'Artifact — Equipment', oracle: 'Equipped creature gets +2/+2.\nEquip {2}' });
const equipFans = (n: number) => many(n, 'Smith', { typeLine: 'Creature — Human', oracle: 'Whenever an Equipment you control enters, draw a card.', power: '2' });
const blinkers = (n: number) => many(n, 'Blinker', { typeLine: 'Instant', oracle: 'Exile target creature you control, then return it to the battlefield under your control.' });
const tokens = (n: number) => many(n, 'Maker', { typeLine: 'Sorcery', oracle: 'Create three 1/1 white Soldier creature tokens.' });
const cmdr = card('Sun-Spider, Nimble Webber', { typeLine: 'Legendary Creature — Spider Hero', oracle: 'Sun-Spider gets +1/+1 for each Aura and Equipment attached to it.' });
const plan = (goal: string, cards: Card[], combos: Combo[] = [], commanders = [cmdr]) =>
  gamePlan({ deck: deck({ commanders: commanders.map((c) => c.name), vision: { picks: [], features: [], ...goalVision(goal, cards) } }), commanders, cards, combos });
const win = (p: ReturnType<typeof plan>) => p.lines.filter((l) => l.role === 'win').map((l) => l.text);
const engine = (p: ReturnType<typeof plan>) => p.lines.filter((l) => l.role === 'engine').map((l) => l.text);

describe('the finished deck\'s game plan', () => {
  it('has words for every theme', () => {
    for (const t of THEMES) expect(PLAYS[t.key]?.does, t.key).toBeTruthy();
    for (const k of Object.keys(PLAYS)) expect(THEMES.some((t) => t.key === k), k).toBe(true);
  });
  it('Voltron, Blink & ETB: wins by suiting up the commander, never with ETB', () => {
    const p = plan('Build around voltron, Blink & ETB', [...swords(13), ...equipFans(8), ...blinkers(6)]);
    expect(engine(p)).toEqual([PLAYS.equipment.does, PLAYS.blink.does]);
    expect(win(p)).toEqual(['Suit up Sun-Spider and knock players out one by one']);
    expect(p.notes).toEqual([]);
  });
  it('the goal picks the win over a bigger theme', () => {
    const attackers = many(12, 'Raider', { typeLine: 'Creature — Pirate', oracle: 'Whenever you attack, draw a card.', power: '2' });
    expect(win(plan('voltron, blink', [...attackers, ...swords(4), ...blinkers(5)]))[0]).toMatch(/^Suit up Sun-Spider/);
  });
  it('names cards on each line', () => {
    const p = plan('voltron', [...swords(6), ...blinkers(4)]);
    for (const l of p.lines) expect(l.cards.length).toBeGreaterThan(0);
  });
  it('works without a goal', () => {
    const p = plan('', tokens(12));
    expect(engine(p)[0]).toBe(PLAYS.tokens.does);
    expect(win(p)).toEqual([PLAYS.tokens.wins]);
  });
  it('says when the deck is light on something the goal asked for', () => {
    expect(plan('blink, tokens', [...tokens(12), ...blinkers(1)]).notes).toEqual(['Light on Blink from your goal (1 card).']);
    expect(plan('blink, tokens', tokens(12)).notes[0]).toMatch(/^No Blink cards yet/);
  });
  it('a combo is a second way to win', () => {
    const combo = { cards: ['A', 'B'], produces: ['Infinite mana'] } as unknown as Combo;
    expect(win(plan('tokens', tokens(12), [combo]))).toEqual([PLAYS.tokens.wins, 'Or go infinite with A + B']);
    expect(win(plan('blink', blinkers(12), [combo]))).toEqual(['Go infinite with A + B']);
  });
  it('falls back to combat, "you win the game" cards, or says there is no clear win', () => {
    const bears = many(12, 'Bear', { typeLine: 'Creature — Bear', power: '2' });
    expect(win(plan('blink', [...blinkers(5), ...bears]))[0]).toMatch(/^Win through combat/);
    expect(win(plan('blink', [...blinkers(5), card('Coalition Victory', { typeLine: 'Sorcery', oracle: 'You win the game if you control a land of each basic land type.' })]))).toEqual(['Win on the spot']);
    const reminder = card('Pest', { oracle: '(A player with ten or more poison counters loses the game.)' });
    const none = plan('blink', [...blinkers(5), reminder]);
    expect(win(none)).toEqual([]);
    expect(none.notes).toContain('No clear way to win yet.');
  });
  it('counts every card of a creature type the goal names', () => {
    const elves = many(15, 'Elf', { typeLine: 'Creature — Elf Druid', power: '1' });
    const p = plan('Tribal, Elves', elves);
    expect(p.lines[0]).toMatchObject({ role: 'engine', text: 'Build a team of Elves', count: 15 });
    expect(win(p)).toEqual(['Swing with a board full of Elves']);
  });
});

describe('which goal step is the finisher', () => {
  const roles = (g: string) => goalPlan(g).map((s) => `${s.role}:${s.text}`);
  it('is one that can end a game, not just the last one', () => {
    expect(roles('voltron, blink')).toEqual(['finisher:voltron', 'engine:blink']);
    expect(roles('ramp, blink')).toEqual(['engine:ramp', 'engine:blink']);
    expect(roles('blink, artifacts')).toEqual(['engine:blink', 'engine:artifacts']);
    expect(roles('tokens, then swing')).toEqual(['engine:tokens', 'finisher:swing']);
  });
});
