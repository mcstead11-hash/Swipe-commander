import { describe, it, expect } from 'vitest';
import { seedCards, cached } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { addGame, canLogGames, deadCount, deckLeans, gameLean, gameLeans, gameRows, markable, setWhy } from '../src/engine/games';
import { replaceLine, replacements } from '../src/engine/replace';
import { cutOrder } from '../src/engine/cut';
import { scoreCard } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { tuning } from '../src/config/tuning';
import type { DeckCard, PlayedGame } from '../src/data/types';
import { byType } from '../src/ui/Games';
import { card, deck, baseline, settings } from './fixtures';

const main = (name: string, qty = 1): DeckCard => ({ name, qty, board: 'main', addedBy: 'swipe' });
const game = (at: number, dead: PlayedGame['dead'] = [], good: string[] = [], off?: string[]): PlayedGame => ({ at, dead, good, ...(off ? { off } : {}) });
const kill = (n: string, mv: number, p = {}) => card(n, { typeLine: 'Instant', oracle: 'Destroy target creature.', mv, ...p });
const drain = (n: string, p = {}) => card(n, { typeLine: 'Creature — Vampire', oracle: 'Whenever another creature you control dies, each opponent loses 1 life and you gain 1 life.', ...p });
const outlet = card('Gp Altar', { oracle: 'Sacrifice a creature: Add {C}{C}.' });
seedCards([
  drain('Gp Artist'), drain('Gp Cutthroat'), outlet, card('Gp Vanilla', { typeLine: 'Creature — Bear', mv: 2 }),
  kill('Gp Slow Kill', 8), kill('Gp Seven Kill', 7), kill('Gp Two Kill', 2), kill('Gp Nine Kill', 9), kill('Gp Cheap Dead', 2),
  card('Gp Fatty', { typeLine: 'Creature — Wurm', mv: 9 }), card('Forest', { typeLine: 'Basic Land — Forest', isLand: true, mv: 0 }), card('Cmdr'),
]);
const C = (n: string) => cached(n)!;

describe('How did it play?', () => {
  it('leans toward what carried and away from slow cards, more with every game', () => {
    const carried = game(1, [], ['Gp Artist']);
    const [l] = gameLeans(carried);
    expect(l).toMatchObject({ up: true, from: 'Gp Artist' });
    const once = deck({ games: [carried] }), twice = deck({ games: [carried, game(2, [], ['Gp Artist'])] });
    expect(gameLean(C('Gp Cutthroat'), once).value).toBeCloseTo(tuning.games.step);
    expect(gameLean(C('Gp Cutthroat'), twice).value).toBeCloseTo(2 * tuning.games.step);
    expect(gameLean(C('Gp Vanilla'), twice).value).toBe(0);
    const slow = deck({ games: [game(1, [{ name: 'Gp Slow Kill', why: 'slow' }])] });
    expect(gameLean(C('Gp Fatty'), slow).value).toBeLessThan(0);
    expect(gameLean(C('Gp Seven Kill'), slow).value).toBe(0);
  });

  it('says nothing about other cards when a cheap card was slow, or no reason was given', () => {
    expect(gameLeans(game(1, [{ name: 'Gp Cheap Dead', why: 'slow' }, { name: 'Gp Slow Kill' }]))).toEqual([]);
  });

  it('a payoff that needed help asks for its enablers', () => {
    const d = deck({ games: [game(1, [{ name: 'Gp Artist', why: 'help' }])] });
    expect(deckLeans(d)[0]).toMatchObject({ up: true, key: expect.stringMatching(/^side:/) });
    expect(gameLean(outlet, d).value).toBeGreaterThan(0);
  });

  it('drops a lean you said no to, and all of it when the game goes', () => {
    const g = game(1, [], ['Gp Artist']);
    const key = gameLeans(g)[0].key;
    expect(deckLeans(deck({ games: [{ ...g, off: [key] }] }))).toEqual([]);
    expect(gameLean(C('Gp Cutthroat'), deck({ games: [] })).value).toBe(0);
  });

  it('only the latest games steer, and old ones drop off', () => {
    const old = Array.from({ length: tuning.games.leanGames }, (_, i) => game(i + 2, [], ["Gp Vanilla"]));
    expect(deckLeans(deck({ games: [game(1, [], ['Gp Artist']), ...old] }))).toEqual([]);
    let games: PlayedGame[] = [];
    for (let i = 0; i < tuning.games.keep + 5; i++) games = addGame(games, game(i));
    expect(games).toHaveLength(tuning.games.keep);
    expect(games[0].at).toBe(5);
  });

  it('a card that felt dead scores lower in that deck, and the score says why', () => {
    const plain = deck(), d = deck({ games: [game(1, [{ name: 'Gp Two Kill' }])] });
    const score = (x: typeof d) => scoreCard(C('Gp Two Kill'), undefined, { deck: x, stats: deckStats(x), baseline, settings });
    expect(score(d).score).toBeLessThan(score(plain).score);
    expect(score(d).reasons).toContain('Felt dead in 1 game');
  });

  it('comes up earlier in Cut mode', () => {
    const cards = [main('Gp Two Kill'), main('Gp Cheap Dead')];
    const order = (games?: PlayedGame[]) => { const d = deck({ cards, games }); return cutOrder(d, deckStats(d), baseline, new Map()); };
    for (const n of ['Gp Two Kill', 'Gp Cheap Dead']) {
      expect(order([game(1, [{ name: n }]), game(2, [{ name: n }])])[0].card.name).toBe(n);
      expect(order([game(1, [], [n])])[1].card.name).toBe(n);
    }
  });

  it('replacements follow what was wrong', () => {
    const d = deck({ cards: [main('Gp Slow Kill')], games: [game(1, [{ name: 'Gp Slow Kill', why: 'slow' }, { name: 'Gp Cheap Dead' }])] });
    const poolCards = ['Gp Slow Kill', 'Gp Seven Kill', 'Gp Two Kill', 'Gp Nine Kill', 'Gp Cheap Dead', 'Gp Vanilla'].map(C);
    const ctx = { deck: d, stats: deckStats(d), baseline, settings, identity: [], pool: new Map(), poolCards, landCards: [] };
    const names = (why?: 'slow' | 'help' | 'weak') => replacements(C('Gp Slow Kill'), ctx, why).map((s) => s.card.name).sort();
    expect(names()).toEqual(['Gp Nine Kill', 'Gp Seven Kill']); // same job, similar cost
    expect(names('slow')).toEqual(['Gp Two Kill']); // clearly cheaper, never one that already felt dead
    const few = { ...ctx, poolCards: ['Gp Slow Kill', 'Gp Two Kill'].map(C) };
    expect(replacements(C('Gp Slow Kill'), few).map((s) => s.card.name)).toEqual(['Gp Two Kill']); // nothing near its cost: cheaper ones count
    expect(names('weak').every((n) => n !== 'Gp Nine Kill')).toBe(true);
    expect(replaceLine(C('Gp Slow Kill'), C('Gp Two Kill'))).toMatch(/· 6 less mana$/);
  });

  it('marks single spells and nonbasic lands, never the commander or basics', () => {
    const d = deck({ cards: [main('Gp Artist'), main('Forest', 30), main('Cmdr'), { ...main('Gp Vanilla'), board: 'maybe' }] });
    expect(markable(d).map((c) => c.name)).toEqual(['Gp Artist']);
    expect(canLogGames(d, 99)).toBe(false);
    expect(canLogGames(d, 100)).toBe(true);
    expect(canLogGames({ ...d, games: [game(1)] }, 99)).toBe(true);
  });

  it('groups the cards to mark by type, A to Z inside each', () => {
    const of = (n: string, typeLine: string, mv = 2) => card(n, { typeLine, mv, isLand: /Land/.test(typeLine) });
    const got = byType([of('Zed', 'Creature — Elf'), of('Bog', 'Land'), of('Blade', 'Artifact — Equipment', 9), of('Aura', 'Enchantment — Aura'), of('Golem', 'Artifact Creature — Golem', 7), of('Axe', 'Artifact — Equipment'), of('Zap', 'Instant'), of('Plan', 'Sorcery')]);
    expect(got.map(([k, cs]) => [k, ...cs.map((c) => c.name)])).toEqual([['Creatures', 'Golem', 'Zed'], ['Instants', 'Zap'], ['Sorceries', 'Plan'], ['Artifacts', 'Axe', 'Blade'], ['Enchantments', 'Aura'], ['Lands', 'Bog']]);
  });

  it('Game Nights lists only cards still in the deck, most often first', () => {
    const games = [game(1, [{ name: 'Gp Artist' }, { name: 'Gp Vanilla' }]), game(2, [{ name: 'Gp Vanilla' }, { name: 'Gone' }])];
    const d = deck({ cards: [main('Gp Artist'), main('Gp Vanilla')], games });
    expect(gameRows(d, 'dead')).toEqual([{ name: 'Gp Vanilla', n: 2, hits: [true, true] }, { name: 'Gp Artist', n: 1, hits: [true, false] }]);
    expect(deadCount(d, 'Gone')).toBe(1);
  });

  it('the reason can be changed and taken off', () => {
    const g = setWhy(game(1, [{ name: 'A' }, { name: 'B' }]), 'A', 'weak');
    expect(g.dead).toEqual([{ name: 'A', why: 'weak' }, { name: 'B' }]);
    expect(setWhy(g, 'A').dead[0]).toEqual({ name: 'A' });
  });

  it('undoes one swap even when another came after it', () => {
    const s = useStore.getState();
    const id = s.createDeck({ commanders: ['Cmdr'] }).id;
    useStore.setState({ currentDeckId: id });
    s.updateDeck({ cards: [{ ...main('Gp Slow Kill'), tags: ['Kill'] }, main('Gp Fatty')] });
    s.swapCard('Gp Slow Kill', 'Gp Two Kill');
    s.swapCard('Gp Fatty', 'Gp Vanilla');
    s.undoSwap('Gp Slow Kill', 'Gp Two Kill');
    const d = useStore.getState().decks.find((x) => x.id === id)!;
    expect(d.cards.map((c) => c.name)).toEqual(['Gp Slow Kill', 'Gp Vanilla']);
    expect(d.cards[0].tags).toEqual(['Kill']);
    expect(d.history.filter((h) => h.kind === 'swap')).toHaveLength(1);
    s.undoSwap('Gp Slow Kill', 'Gp Two Kill'); // already undone: nothing
    expect(useStore.getState().decks.find((x) => x.id === id)!.cards).toHaveLength(2);
  });
});
