import { describe, it, expect } from 'vitest';
import { addCounters, addTokens, draw, inZone, keep, move, mulligan, newGame, nextTurn, play, playZone, removeTokens, stacks, taxOf, toggleTap } from '../src/engine/playtest';

const pool = Array.from({ length: 99 }, (_, i) => `Card ${i}`);
let seed = 1;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

describe('Playtester', () => {
  it('starts with commanders in the command zone and seven in hand', () => {
    const s = newGame(pool, ['Meren'], rand);
    expect(inZone(s, 'command').map((c) => c.name)).toEqual(['Meren']);
    expect(inZone(s, 'hand')).toHaveLength(7);
    expect(inZone(s, 'library')).toHaveLength(92);
    expect(s.turn).toBe(0);
  });
  it('London mulligan: first one free, then one card to the bottom per mulligan', () => {
    let s = mulligan(newGame(pool, [], rand), rand);
    expect(s.toBottom).toBe(0);
    expect(keep(s).turn).toBe(1);
    s = mulligan(s, rand);
    expect(inZone(s, 'hand')).toHaveLength(7);
    expect(s.toBottom).toBe(1);
    expect(keep(s, []).turn).toBe(0); // must pick the card first
    const pick = inZone(s, 'hand')[0];
    const k = keep(s, [pick.uid]);
    expect(k.turn).toBe(1);
    expect(inZone(k, 'hand')).toHaveLength(7); // kept 6, plus turn 1's draw
    expect(inZone(k, 'library').at(-1)?.uid).toBe(pick.uid);
  });
  it('plays, taps and untaps on the next turn, which also draws', () => {
    let s = keep(newGame(pool, [], rand));
    const c = inZone(s, 'hand')[0];
    s = toggleTap(move(s, c.uid, 'battlefield'), c.uid);
    expect(inZone(s, 'battlefield')[0].tapped).toBe(true);
    const top = inZone(s, 'library')[0];
    s = nextTurn(s);
    expect(s.turn).toBe(2);
    expect(inZone(s, 'battlefield')[0].tapped).toBe(false);
    expect(inZone(s, 'hand').at(-1)?.uid).toBe(top.uid);
  });
  it('sends instants and sorceries to the graveyard, and spell // land cards wherever you play them', () => {
    expect(playZone('Instant')).toBe('graveyard');
    expect(playZone('Creature — Elf // Sorcery')).toBe('battlefield');
    let s = keep(newGame(pool, [], rand));
    const [a, b] = inZone(s, 'hand');
    s = play(play(s, a.uid, 'Sorcery // Land'), b.uid, 'Sorcery // Land', true);
    expect(inZone(s, 'graveyard').map((c) => c.uid)).toEqual([a.uid]);
    expect(inZone(s, 'battlefield')[0]).toMatchObject({ uid: b.uid, back: true });
    expect(inZone(move(s, b.uid, 'hand'), 'hand').at(-1)?.back).toBe(false);
  });
  it('puts cards on top or bottom of the library', () => {
    let s = keep(newGame(pool, [], rand));
    const [a, b] = inZone(s, 'hand');
    s = move(move(s, a.uid, 'library', 'top'), b.uid, 'library', 'bottom');
    expect(inZone(s, 'library')[0].uid).toBe(a.uid);
    expect(inZone(s, 'library').at(-1)?.uid).toBe(b.uid);
    expect(inZone(draw(s), 'hand').at(-1)?.uid).toBe(a.uid);
  });
  it('adds commander tax each time the commander goes home', () => {
    let s = keep(newGame(pool, ['Meren'], rand));
    const m = inZone(s, 'command')[0];
    s = move(s, m.uid, 'battlefield');
    expect(taxOf(s, 'Meren')).toBe(0);
    s = move(s, m.uid, 'command');
    expect(taxOf(s, 'Meren')).toBe(2);
    s = move(move(s, m.uid, 'battlefield'), m.uid, 'command');
    expect(taxOf(s, 'Meren')).toBe(4);
  });
});

describe('Playtest tokens and counters', () => {
  const start = () => keep(newGame(pool, [], rand));
  it('makes tokens with their own ids, and alike ones share a stack', () => {
    let s = addTokens(addTokens(start(), { name: 'Goblin', tokenId: 'g' }, 5), { name: 'Treasure', tokenId: 't' });
    expect(new Set(s.cards.map((c) => c.uid)).size).toBe(s.cards.length);
    expect(stacks(inZone(s, 'battlefield')).map((t) => t.length)).toEqual([5, 1]);
    s = toggleTap(s, inZone(s, 'battlefield')[0].uid);
    expect(stacks(inZone(s, 'battlefield')).map((t) => t.length)).toEqual([1, 4, 1]);
  });
  it('never stacks real cards, even with the same name', () => {
    const card = (uid: number) => ({ uid, name: 'Relentless Rats', zone: 'battlefield' as const });
    expect(stacks([card(1), card(2)])).toHaveLength(2);
  });
  it('drops a token that leaves the battlefield', () => {
    const s = addTokens(start(), { name: 'Goblin', tokenId: 'g' });
    const out = move(s, inZone(s, 'battlefield')[0].uid, 'graveyard');
    expect(inZone(out, 'graveyard')).toHaveLength(0);
    expect(out.cards).toHaveLength(99);
  });
  it('counts +1/+1 into -1/-1, stops other counters at zero, and clears them when a card leaves', () => {
    let s = start();
    const { uid } = inZone(s, 'hand')[0];
    s = play(s, uid, 'Legendary Planeswalker', false, 4);
    expect(inZone(s, 'battlefield')[0].counters).toBe(4);
    s = addCounters(addCounters(s, [uid], 'plus', -1), [uid], 'counters', -9);
    expect(inZone(s, 'battlefield')[0]).toMatchObject({ plus: -1, counters: 0 });
    expect(addCounters(s, [uid], 'counters', -1)).toBe(s);
    expect(inZone(move(s, uid, 'hand'), 'hand').at(-1)?.plus).toBe(0);
  });
  it('removes only tokens', () => {
    const s = addTokens(start(), { name: 'Goblin', tokenId: 'g' }, 3);
    expect(removeTokens(s, s.cards.map((c) => c.uid)).cards).toHaveLength(99);
  });
});
