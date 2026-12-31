import { afterEach, describe, expect, it, vi } from 'vitest';
import { partsOf, tokensFor } from '../src/data/tokens';
import { cached } from '../src/data/cards';

const token = (id: string, oracle: string, name: string) => ({ id, oracle_id: oracle, name, type_line: `Token Creature — ${name}`, layout: 'token', power: '1', toughness: '1', image_uris: { normal: `${id}.jpg` } });
const TOKENS = [token('gob-a', 'gob', 'Goblin'), token('gob-b', 'gob', 'Goblin'), token('sap', 'sap', 'Saproling')];
const part = (id: string) => ({ id, component: 'token', name: id, type_line: 'Token Creature' });
const CARDS = [
  { id: '1', name: 'Goblin Maker', type_line: 'Creature', all_parts: [{ id: '1', component: 'combo_piece', type_line: 'Creature' }, part('gob-a')] },
  { id: '2', name: 'Other Maker', type_line: 'Sorcery', all_parts: [part('gob-b'), part('sap')] },
  { id: '3', name: 'Front Walker // Back', type_line: 'Planeswalker', card_faces: [{ loyalty: '4' }, {}] },
];
const answer = (_url: string, init: RequestInit) => {
  const ids = JSON.parse(String(init.body)).identifiers as { id?: string; name?: string }[];
  const data = ids.map((x) => (x.id ? TOKENS.find((t) => t.id === x.id) : CARDS.find((c) => c.name.split(' // ')[0].toLowerCase() === x.name))).filter(Boolean);
  return Promise.resolve(new Response(JSON.stringify({ data }), { status: 200 }));
};
afterEach(() => vi.unstubAllGlobals());

describe('tokens a deck makes', () => {
  it('reads tokens and emblems, never the card itself or its combo pieces', () => {
    const p = partsOf({ id: 'x', loyalty: '5', all_parts: [
      { id: 'x', component: 'combo_piece', type_line: 'Legendary Planeswalker' }, { id: 'friend', component: 'combo_piece', type_line: 'Creature' },
      { id: 'tok', component: 'token', type_line: 'Token Creature' }, { id: 'emb', component: 'combo_piece', type_line: 'Emblem — X' }] });
    expect(p.ids).toEqual(['tok', 'emb']);
    expect(p.start).toBe(5);
  });
  it('counts the same token from two sets once, lists its makers, and keeps tokens out of the card pool', async () => {
    const f = vi.fn(answer);
    vi.stubGlobal('fetch', f);
    const names = CARDS.map((c) => c.name);
    const r = await tokensFor(names);
    expect(r.ok).toBe(true);
    expect(r.tokens.map((t) => [t.card.name, t.makers])).toEqual([['Goblin', ['Goblin Maker', 'Other Maker']], ['Saproling', ['Other Maker']]]);
    expect(r.start).toEqual({ 'Front Walker // Back': 4 });
    expect(cached('Goblin')).toBeUndefined();
    const calls = f.mock.calls.length;
    await tokensFor(names);
    expect(f.mock.calls.length).toBe(calls); // remembered
  });
  it('says so when Scryfall refuses, and asks again next time', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('{}', { status: 400 })));
    expect((await tokensFor(['Goblin Maker', 'Unseen Card'])).ok).toBe(false);
    const f = vi.fn(answer);
    vi.stubGlobal('fetch', f);
    expect((await tokensFor(['Unseen Card'])).ok).toBe(true);
    expect(f).toHaveBeenCalled();
  });
});
