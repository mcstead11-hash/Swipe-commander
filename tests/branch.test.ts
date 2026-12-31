import { describe, expect, it } from 'vitest';
import { seedCards } from '../src/data/cards';
import { tuning } from '../src/config/tuning';
import { askLabel, askQuery, branchChips, branchGuesses, toggled, emptyAsk, leanAfter, rankBranch, withTyped, type BranchContext } from '../src/engine/branch';
import { hasTraits } from '../src/engine/branchTraits';
import { leanOn } from '../src/engine/lean';
import { deckStats } from '../src/engine/stats';
import { momentum } from '../src/engine/steer';
import { swipeDeck } from '../src/engine/swipe';
import { baseline, card, deck, settings } from './fixtures';

// Branch Off: any card's exact traits, and only cards that have all the ones you picked.
const eq = (name: string, oracle: string) => card(name, { typeLine: 'Artifact — Equipment', oracle });
const body = (name: string, oracle: string) => card(name, { typeLine: 'Artifact Creature — Construct', oracle });
const servo = card('Servo Schematic', { mv: 2, oracle: 'When Servo Schematic enters or is put into a graveyard from the battlefield, create a 1/1 colorless Servo artifact creature token.' });
const smith = card('Blinking Smith', { mv: 4, typeLine: 'Legendary Creature — Human Warrior', oracle: 'Whenever Blinking Smith attacks, exile up to one target Equipment you control, then return it to the battlefield under its owner\'s control attached to Blinking Smith.' });

describe('the chips', () => {
  it('offers what the card does itself', () => {
    const { own } = branchChips(servo);
    expect(own).toEqual(expect.arrayContaining(['when:enters', 'when:dies', 'do:many', 'do:artifacts', 'do:creatures']));
  });
  it('offers what a card that cares about something goes with', () => {
    const { own, partners } = branchChips(smith);
    expect(partners).toEqual(expect.arrayContaining(['is:equipment', 'when:enters']));
    expect(partners.some((k) => own.includes(k))).toBe(false);
  });
});

describe('the best guess', () => {
  const guess = (oracle: string, p: object = {}) => branchGuesses(card('X', { oracle, ...p }))[0];
  it('what it does, when it does it', () => {
    expect(branchGuesses(servo)[0]).toEqual(['when:enters', 'do:many']);
    expect(guess('When this artifact enters, draw a card.')).toEqual(['when:enters', 'do:draw']);
    expect(guess('Whenever another creature you control dies, each opponent loses 1 life.')).toEqual(['when:others-die', 'do:drain']);
    expect(guess('Counter target spell.', { typeLine: 'Instant' })).toEqual(['do:counterspell']);
    expect(guess('Equipped creature has haste.\nEquip {1}', { typeLine: 'Artifact — Equipment' })).toEqual(['is:equipment', 'do:evasion']);
  });
  it('the cards it rewards come first', () => {
    expect(branchGuesses(smith)[0]).toEqual(['is:equipment', 'when:enters']);
  });
  it('every card gets one, a blank one too', () => {
    expect(guess('', { typeLine: 'Creature — Bear' })).toEqual(['is:creature']);
    expect(guess('', { typeLine: 'Land', isLand: true, mv: 0 }).length).toBe(1);
  });
  it('a chip narrows, and lets go again', () => {
    const a = { from: 'X', keys: ['when:enters'], rest: '' };
    expect(toggled(a, 'is:equipment').keys).toEqual(['when:enters', 'is:equipment']);
    expect(toggled(toggled(a, 'is:equipment'), 'is:equipment').keys).toEqual(['when:enters']);
  });
});

describe('reading a card', () => {
  it('needs every trait picked', () => {
    const maul = eq('Maul of the Skyclaves', 'When this Equipment enters, attach it to target creature you control.\nEquipped creature gets +2/+2.\nEquip {4}');
    expect(hasTraits(maul, ['is:equipment', 'when:enters'])).toBe(true);
    expect(hasTraits(eq('Shortsword', 'Equipped creature gets +1/+1.\nEquip {1}'), ['is:equipment', 'when:enters'])).toBe(false);
    expect(hasTraits(body('Golem', 'When this creature enters, draw a card.'), ['is:equipment', 'when:enters'])).toBe(false);
  });
  it('the entering has to be what makes the things', () => {
    expect(hasTraits(body('Battlesphere', 'When this creature enters, create four 1/1 colorless Myr artifact creature tokens.'), ['when:enters', 'do:many'])).toBe(true);
    expect(hasTraits(body('Split', 'When this creature enters, scry 2.\n{5}, {T}: Create two 1/1 colorless Servo artifact creature tokens.'), ['when:enters', 'do:many'])).toBe(false);
    expect(hasTraits(body('One', 'When this creature enters, create a 1/1 colorless Servo artifact creature token.'), ['when:enters', 'do:many'])).toBe(false);
  });
  it('a card that only makes itself cheaper does not make spells cheaper', () => {
    expect(hasTraits(body('Frogmite', 'This spell costs {1} less to cast for each artifact you control.'), ['do:cheaper'])).toBe(false);
    expect(hasTraits(body('Inspector', 'Artifact spells you cast cost {1} less to cast.'), ['do:cheaper'])).toBe(true);
  });
});

describe('saying it', () => {
  it.each([
    ['cards that enter and make multiple things', ['do:many', 'when:enters']],
    ['equipment that have ETB triggers on them', ['is:equipment', 'when:enters']],
    ['creatures that draw cards', ['do:draw', 'is:creature']],
  ])('reads "%s"', (text, keys) => {
    const ask = withTyped([], text);
    expect([...ask.keys].sort()).toEqual([...keys].sort());
    expect(ask.rest).toBe('');
  });
  it('typed words join the picked chips, and nothing at all is an empty ask', () => {
    expect(withTyped(['when:enters'], 'equipment').keys).toEqual(['when:enters', 'is:equipment']);
    expect(emptyAsk(withTyped([], '  '))).toBe(true);
    expect(askLabel({ keys: ['when:enters', 'is:equipment'], rest: '' })).toBe('Enters Trigger + Equipment');
  });
});

describe('finding them', () => {
  const two = body('Makes Two', 'When this creature enters, create two 1/1 colorless Servo artifact creature tokens.');
  const four = body('Makes Four', 'When this creature enters, create four 1/1 colorless Servo artifact creature tokens.');
  const off = card('Makes Two Black', { ...two, name: 'Makes Two Black', identity: ['B'] });
  const other = body('Just Draws', 'When this creature enters, draw a card.');
  const all = [two, four, off, other];
  seedCards(all);
  const at = (d = deck()): BranchContext => ({ deck: d, stats: deckStats(d), baseline, settings, identity: ['W', 'U'], pool: new Map(), poolCards: all });
  const ask = { keys: ['when:enters', 'do:many'] };
  it('keeps only cards that do all of it and fit the deck, more things first', () => {
    expect(rankBranch(all, ask, at()).map((c) => c.name)).toEqual(['Makes Four', 'Makes Two']);
  });
  it('leaves out cards already in the deck, but not a direction card you passed on', () => {
    expect(rankBranch(all, ask, at(deck({ cards: [{ name: four.name, qty: 1, board: 'main' }] }))).map((c) => c.name)).toEqual(['Makes Two']);
    expect(rankBranch(all, ask, at(deck({ vision: { picks: [], features: [], passed: [two.name] } }))).map((c) => c.name)).toContain('Makes Two');
  });
  it('the search is held to the deck\'s colors and format', () => {
    const q = askQuery({ keys: ['is:equipment', 'when:enters'], rest: '' }, deck(), ['W', 'U']);
    expect(q).toContain('t:equipment');
    expect(q).toMatch(/id<=wu/);
    expect(q).toContain('f:commander');
    expect(q).not.toMatch(/\\b|\(\?<|undefined/);
  });

  it('a pair too complex for Scryfall is asked for loosely instead', () => {
    const ask = { keys: ['when:attacks', 'do:evasion', 'is:equipment'], rest: '' };
    const tight = askQuery(ask, deck(), ['W']), loose = askQuery(ask, deck(), ['W'], true);
    const patterns = (q: string) => q.match(/o:\/(?:[^/]|\\\/)+\//g)!;
    expect(Math.max(...patterns(loose).map((x) => x.length))).toBeLessThan(Math.max(...patterns(tight).map((x) => x.length)));
    expect(patterns(loose).length).toBe(2);
    expect(loose).toContain('t:equipment');
  });
  it('a no in a branch teaches the main feed nothing, but still rests the card', () => {
    const d = deck({ swipeCount: 5 });
    const plain = swipeDeck(d, settings, two.name, 'left').deck, branch = swipeDeck(d, settings, two.name, 'left', false, undefined, true);
    expect(plain.affinity).not.toEqual({});
    expect(branch.deck.affinity).toEqual({});
    expect(branch.settings.globalAffinity).toEqual({});
    expect(branch.deck.skipped.length).toBe(1);
    expect(momentum(branch.deck, all)).toEqual(momentum(d, all));
  });
  it('an add in a branch counts like any other', () => {
    expect(swipeDeck(deck(), settings, two.name, 'right', false, undefined, true).deck.affinity).toEqual(swipeDeck(deck(), settings, two.name, 'right').deck.affinity);
  });
});

it('the main feed leans toward what is left of the branch, then lets go', () => {
  const d = deck({ swipeCount: 10 });
  const after = { ...d, ...leanAfter(d, { from: 'Servo Schematic', keys: ['when:enters'], rest: '' }, ['A', 'B']) };
  expect(leanOn(after, 'A')).toBe(1);
  expect(leanOn(after, 'C')).toBe(0);
  expect(leanOn({ ...after, swipeCount: 10 + tuning.branch.leanSwipes / 2 }, 'A')).toBeCloseTo(0.5);
  expect(leanOn({ ...after, swipeCount: 10 + tuning.branch.leanSwipes }, 'A')).toBe(0);
});
