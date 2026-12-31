import { describe, it, expect, vi } from 'vitest';

const logged: { kind: string; deck?: string }[] = [];
vi.mock('../src/engine/events', async (orig) => ({
  ...(await orig<typeof import('../src/engine/events')>()),
  logEvent: (kind: string, d?: { id: string }) => { logged.push({ kind, deck: d?.id }); },
}));
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { card } from './fixtures';

const island = card('Island', { typeLine: 'Basic Land — Island', isLand: true, oracle: '({T}: Add {U}.)' });
const bolt = card('Opt', { identity: ['U'], oracle: 'Scry 1. Draw a card.' });
const start = () => {
  seedCards([card('Full Cmdr', { identity: ['U'] }), island, bolt]);
  logged.length = 0;
  const s = useStore.getState();
  const d = s.createDeck({ commanders: ['Full Cmdr'] });
  useStore.setState({ currentDeckId: d.id, identity: ['U'] });
  return { s, full: () => logged.filter((e) => e.kind === 'deck_full' && e.deck === d.id).length };
};

describe('a deck reaching 100 is logged however it gets there', () => {
  it('counts a deck filled up with basics, once', () => {
    const { s, full } = start();
    s.setQty('Island', 98);
    expect(full()).toBe(0);
    s.setQty('Island', 99);
    expect(full()).toBe(1);
    s.setQty('Island', 100);
    expect(full()).toBe(1);
  });

  it('counts an added card once, not twice', async () => {
    const { s, full } = start();
    s.setQty('Island', 98);
    await s.addCard('Opt', 'search');
    expect(full()).toBe(1);
  });
});
