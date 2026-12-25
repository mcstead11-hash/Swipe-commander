import { describe, it, expect, beforeEach } from 'vitest';
import { useStore } from '../src/state/store';
import { mergeSnapshot } from '../src/state/sync';
import { changedDeckRows } from '../src/engine/cloudSync';

const s = () => useStore.getState();
const make = (name: string) => s().createDeck({ name, commanders: [name] });

describe('undo a deleted deck', () => {
  beforeEach(() => useStore.setState({ decks: [], deletedNow: [], settings: { ...s().settings, deletedDecks: {} } }));

  it('comes back whole, in its old place', () => {
    make('A'); const b = make('B'); make('C');
    s().updateDeck({ cards: [{ name: 'Sol Ring', qty: 1, board: 'main', addedBy: 'swipe' } as never] }, b.id);
    s().deleteDeck(b.id);
    expect(s().decks.map((d) => d.name)).toEqual(['C', 'A']);
    s().undeleteDeck(b.id);
    expect(s().decks.map((d) => d.name)).toEqual(['C', 'B', 'A']);
    expect(s().decks[1].cards.map((c) => c.name)).toEqual(['Sol Ring']);
    expect(s().deletedNow).toEqual([]);
  });

  it('beats a delete that already reached the account', () => {
    const d = make('A');
    s().deleteDeck(d.id);
    const at = s().settings.deletedDecks![d.id];
    s().undeleteDeck(d.id);
    mergeSnapshot({ version: 1, savedAt: at + 5, decks: [], favorites: [], packages: [], settings: { deletedDecks: { [d.id]: at } } } as never, { settingsNewer: true, stamp: false });
    expect(s().decks.map((x) => x.id)).toEqual([d.id]);
    expect(changedDeckRows(s().decks, s().settings.deletedDecks, at)).toMatchObject([{ id: d.id, deleted_at: null }]);
  });

  it('several deletes undo one at a time, and hiding stops offering', () => {
    const a = make('A'), b = make('B');
    s().deleteDeck(a.id); s().deleteDeck(b.id);
    s().undeleteDeck(b.id);
    expect(s().deletedNow.map((x) => x.deck.name)).toEqual(['A']);
    s().forgetDeleted();
    s().undeleteDeck(a.id);
    expect(s().decks.map((d) => d.name)).toEqual(['B']);
  });
});
