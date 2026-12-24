import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { asksHowMany, quickCounts } from '../src/engine/copies';
import { tuning } from '../src/config/tuning';
import { HowManyStrip } from '../src/ui/SwipeView';
import { card } from './fixtures';

const island = card('Island', { typeLine: 'Basic Land — Island', isLand: true, oracle: '({T}: Add {U}.)' });
const rats = card('Relentless Rats', { oracle: 'A deck can have any number of cards named Relentless Rats.' });
const dwarves = card('Seven Dwarves', { oracle: 'A deck can have up to seven cards named Seven Dwarves.' });
const bolt = card('Lightning Bolt', { oracle: 'Lightning Bolt deals 3 damage to any target.' });
const picks = tuning.feed.howMany.picks;

describe('How Many? strip on a many-copies card', () => {
  it('asks only for cards a deck can run many of, never basics', () => {
    expect(asksHowMany(rats)).toBe(true);
    expect(asksHowMany(dwarves)).toBe(true);
    expect(asksHowMany(bolt)).toBe(false);
    expect(asksHowMany(island)).toBe(false);
  });

  it('offers 1, 5, 10, 15, 20, and capped cards stop at their cap', () => {
    expect(quickCounts(Infinity, picks)).toEqual([1, 5, 10, 15, 20]);
    expect(quickCounts(7, picks)).toEqual([1, 5, 7]);
    expect(quickCounts(9, picks)).toEqual([1, 5, 9]);
    expect(quickCounts(10, picks)).toEqual([1, 5, 10]);
  });

  it('renders the picks with the current count marked, and sets the count in one undoable step', async () => {
    seedCards([card('Rat Cmdr', { identity: ['B'] }), rats, dwarves]);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Rat Cmdr'] });
    useStore.setState({ currentDeckId: d.id, identity: ['B'] });
    const qty = () => useStore.getState().decks.find((x) => x.id === d.id)!.cards.find((c) => c.name === 'Relentless Rats')?.qty || 0;
    await s.addCard('Relentless Rats', 'search');
    const strip = (c: typeof rats, n: number) => renderToStaticMarkup(<HowManyStrip card={c} qty={n} onSet={() => undefined} />);
    const html = strip(rats, qty());
    expect(html).toContain('How Many?');
    expect(html).toMatch(/class="how-many-pick on" aria-pressed="true">1</);
    expect(html).toContain('>20</button>');
    // A count between picks sits in order among them, lit; at a cap, + is off.
    expect(strip(rats, 7)).toMatch(/>5<\/button><button class="how-many-pick on" aria-pressed="true">7<\/button><button class="how-many-pick" aria-pressed="false">10</);
    expect(strip(dwarves, 7)).toMatch(/disabled="" aria-label="Add one copy"|aria-label="Add one copy" disabled=""/);
    expect(strip(dwarves, 7)).not.toContain('>10</button>');
    s.changeCount('Relentless Rats', 20 - qty());
    expect(qty()).toBe(20);
    s.undo();
    expect(qty()).toBe(1);
  });

  it('adds the chosen count with the card itself, and one undo takes them all back', () => {
    seedCards([card('Rat Cmdr', { identity: ['B'] }), rats, dwarves]);
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Rat Cmdr'] });
    useStore.setState({ currentDeckId: d.id, identity: ['B'] });
    const qty = (n: string) => useStore.getState().decks.find((x) => x.id === d.id)!.cards.find((c) => c.name === n && c.board === 'main')?.qty || 0;
    s.swipe('Relentless Rats', 'right', false, 15);
    expect(qty('Relentless Rats')).toBe(15);
    s.undo();
    expect(qty('Relentless Rats')).toBe(0);
    s.swipe('Seven Dwarves', 'right', false, 20); // capped at seven
    expect(qty('Seven Dwarves')).toBe(7);
    s.swipe('Relentless Rats', 'right');
    expect(qty('Relentless Rats')).toBe(1);
  });
});
