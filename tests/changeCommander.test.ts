import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import { cached, seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { offColor } from '../src/engine/commander';
import { bulkLabel, type BulkAction } from '../src/engine/bulk';
import type { Card, Deck, DeckCard } from '../src/data/types';
import { card } from './fixtures';

const lead = (n: string, identity: string[], over = {}) => card(n, { typeLine: 'Legendary Creature — Elf', identity: identity as Card['identity'], ...over });
seedCards([lead('CC Golgari', ['B', 'G']), lead('CC Mono', ['G']), lead('CC Izzet', ['U', 'R']),
  lead('CC PartU', ['U'], { oracle: 'Partner' }), lead('CC PartG', ['G'], { oracle: 'Partner' }),
  card('CC Green', { identity: ['G'] }), card('CC Black', { identity: ['B'] }), card('CC Rock', { identity: [] }),
  card('CC BComp', { identity: ['B'] }),
  card('Swamp', { typeLine: 'Basic Land — Swamp', isLand: true, identity: ['B'] })]);
const dc = (name: string, board: DeckCard['board'] = 'main', more: Partial<DeckCard> = {}): DeckCard => ({ name, qty: 1, board, addedBy: 'search', ...more });
const c = (n: string) => cached(n)!;

const open = useStore.getState().openDeck;
const reload = vi.fn(async () => undefined);
beforeAll(() => useStore.setState({ openDeck: reload }));
afterAll(() => useStore.setState({ openDeck: open }));

function setup(over: Partial<Deck> = {}, commanders = ['CC Golgari']) {
  const s = useStore.getState();
  const d = s.createDeck({ commanders, name: over.name });
  s.updateDeck({ cards: [dc('CC Green'), dc('CC Black'), dc('CC Rock'), dc('CC Mono'), dc('CC Black', 'maybe'), dc('Swamp', 'main', { qty: 9 })], ...over });
  return { s, get: () => useStore.getState().decks.find((x) => x.id === d.id)! };
}
const at = (d: Deck, board: string) => d.cards.filter((x) => x.board === board).map((x) => x.name).sort();

describe('Changing the commander of a started deck', () => {
  it('keeps the cards, takes the new commander out of the 99, renames the deck and reloads suggestions', () => {
    const { s, get } = setup({ pinned: { main: 'CC Black' } });
    reload.mockClear();
    s.changeCommanders([c('CC Mono')]);
    expect(get().commanders).toEqual(['CC Mono']);
    expect(get().name).toBe('CC Mono');
    expect(at(get(), 'main')).toEqual(['CC Black', 'CC Green', 'CC Rock', 'Swamp']);
    expect(at(get(), 'maybe')).toEqual(['CC Black']); // the black-green commander can't join a mono-green deck
    expect(get().pinned).toBeUndefined();
    expect(useStore.getState().identity).toEqual(['G']);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it('flags deck cards outside the colors, never Maybe cards or colorless ones', () => {
    const { s, get } = setup();
    expect(offColor(get())).toEqual([]);
    s.changeCommanders([c('CC Mono')]);
    expect(offColor(get()).map((x) => x.name)).toEqual(['CC Black', 'Swamp']);
    expect(offColor({ ...get(), commanders: ['Not Loaded Yet'] })).toEqual([]);
  });
  it('keeps a nickname, and puts the old commander in Maybe when it fits', () => {
    const { s, get } = setup({ name: 'Elf Ball' }, ['CC Mono']);
    s.updateDeck({ cards: [dc('CC Green')] });
    s.changeCommanders([c('CC Golgari')]);
    expect(get().name).toBe('Elf Ball');
    expect(at(get(), 'maybe')).toEqual(['CC Mono']);
  });
  it('takes two partners, whose colors add up', () => {
    const { s, get } = setup();
    s.changeCommanders([c('CC PartU'), c('CC PartG')]);
    expect(get().commanders).toEqual(['CC PartU', 'CC PartG']);
    expect(useStore.getState().identity).toEqual(['U', 'G']);
    expect(offColor(get()).map((x) => x.name)).toEqual(['CC Black', 'Swamp']);
  });
  it('takes off a companion that no longer fits, and a Challenge deck is no longer clean', () => {
    const { s, get } = setup({ companion: 'CC BComp', challenge: {} });
    s.changeCommanders([c('CC Mono')]);
    expect(get().companion).toBeUndefined();
    expect(get().challenge).toEqual({ cheated: true });
  });
  it('undoes the change and keeps what you did since', () => {
    const { s, get } = setup({ companion: 'CC BComp' });
    const before = get();
    const undo = s.changeCommanders([c('CC Mono')]);
    s.updateDeck({ cards: [...get().cards, dc('CC Izzet')] });
    undo();
    expect(get().commanders).toEqual(['CC Golgari']);
    expect(get().name).toBe(before.name);
    expect(get().companion).toBe('CC BComp');
    expect(at(get(), 'main')).toEqual([...at(before, 'main'), 'CC Izzet'].sort());
  });
  it('never brings the commander back into the 99 by undoing an older step', () => {
    const { s, get } = setup();
    s.removeCard('CC Mono');
    s.changeCommanders([c('CC Mono')]);
    s.undo();
    expect(at(get(), 'main')).not.toContain('CC Mono');
  });
  it('clears flagged cards in one step: spells to Maybe, basics out, one undo for both', () => {
    const { s, get } = setup();
    s.changeCommanders([c('CC Mono')]);
    const before = get().cards.length;
    s.bulkEdit(offColor(get()), { what: 'move', to: 'maybe', dropBasics: true });
    expect(offColor(get())).toEqual([]);
    expect(at(get(), 'maybe')).toEqual(['CC Black']);
    expect(bulkLabel(get().history.at(-1) as BulkAction)).toBe('Moved 1 card to Maybe, removed 9 basics');
    s.undo();
    expect(get().cards.length).toBe(before);
    expect(offColor(get()).map((x) => x.name).sort()).toEqual(['CC Black', 'Swamp']);
  });
});
