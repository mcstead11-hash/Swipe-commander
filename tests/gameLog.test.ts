import { describe, expect, it } from 'vitest';
import { dayText, gameLog, gamesPlayed, localDay, playedAt, sinceChange, tally, tallyText } from '../src/engine/gameLog';
import { deckLeans, gameRows } from '../src/engine/games';
import { recordVersion } from '../src/engine/versions';
import { useStore } from '../src/state/store';
import { seedCards } from '../src/data/cards';
import { tuning } from '../src/config/tuning';
import type { DeckCard, DeckVersion, PlayedGame } from '../src/data/types';
import { card, deck } from './fixtures';

const at = (d: string, h = 20) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).getTime(); // local time
const g = (day: string, won?: boolean, p: Partial<PlayedGame> = {}): PlayedGame => ({ at: at(day), day, dead: [], good: [], won, ...p });
const main = (name: string): DeckCard => ({ name, qty: 1, board: 'main', addedBy: 'swipe' });
const swap = (t: number, out: string, into: string): DeckVersion => ({ at: t, end: t, lines: [[out, 'main', -1], [into, 'main', 1]] });
seedCards([card('Log Carry', { typeLine: 'Creature — Vampire', oracle: 'Whenever another creature you control dies, each opponent loses 1 life and you gain 1 life.' })]);

describe('a deck\'s record', () => {
  it('counts games, wins and losses; old games without a result count, a note alone doesn\'t', () => {
    const d = deck({ games: [{ at: 5, dead: [{ name: 'X' }], good: [] }, { at: 6, dead: [], good: [], note: 'needs haste' }, g('2026-12-20', true), g('2026-12-28', false)] });
    expect(tally(gamesPlayed(d))).toEqual({ games: 3, won: 1, lost: 1 });
    expect(tallyText(tally([{ at: 5, dead: [], good: ['X'] }]))).toBe('');
  });

  it('puts a game logged late where it was played', () => {
    const late = { ...g('2026-12-10', true), at: at('2026-12-30') };
    expect(playedAt(late)).toBeLessThan(at('2026-12-11', 0));
    expect(gameLog(deck({ games: [g('2026-12-20', false), late] })).map((r) => r.game.day)).toEqual(['2026-12-20', '2026-12-10']);
    expect(dayText(late, at('2027-01-02'))).not.toContain('2026');
    expect(dayText(late, at('2027-12-02'))).toContain('2026');
    expect(localDay(at('2026-12-10', 23))).toBe('2026-12-10'); // never tomorrow's date for an evening game
  });

  it('compares results either side of the last card change that has games on both sides', () => {
    const games = [g('2026-12-01', false), g('2026-12-08', false), g('2026-12-15', true), g('2026-12-22', true)];
    const versions = [swap(at('2026-12-02'), 'A', 'B'), swap(at('2026-12-10'), 'C', 'D'), swap(at('2026-12-23'), 'E', 'F')];
    const d = deck({ games, versions });
    expect(sinceChange(d)).toEqual({ change: { in: 1, out: 1 }, since: { games: 2, won: 2, lost: 0 }, before: { games: 2, won: 0, lost: 2 } });
    expect(gameLog(d).map((r) => !!r.change)).toEqual([false, true, true, false]);
  });

  it('ignores basics, the Maybe Deck, and changes that were put back', () => {
    const games = [g('2026-12-01', false), g('2026-12-08', true)];
    const t = at('2026-12-02');
    for (const versions of [[swap(t, 'Swamp', 'Forest')], [{ at: t, end: t, lines: [['A', 'maybe', 1]] } as DeckVersion], [swap(t, 'A', 'B'), swap(t + 1, 'B', 'A')]])
      expect(sinceChange(deck({ games, versions }))).toBeUndefined();
  });

  it('keeps swaps made right after a game apart from edits just before it', () => {
    const v = recordVersion(undefined, [], [main('A')], 1000);
    expect(recordVersion(v, [main('A')], [main('B')], 3000)).toHaveLength(1);
    expect(recordVersion(v, [main('A')], [main('B')], 3000, undefined, undefined, 2000)).toHaveLength(2);
    const id = 'log-deck';
    useStore.setState({ decks: [deck({ id, cards: [main('A')], versions: recordVersion(undefined, [], [main('A')]) })], currentDeckId: id });
    const s = useStore.getState();
    s.updateDeck({ games: [{ at: Date.now() + 1, day: localDay(), won: false, dead: [], good: [] }] });
    s.updateDeck({ cards: [main('B')] });
    expect(useStore.getState().decks[0].versions).toHaveLength(2);
  });

  it('never changes suggestions: results alone don\'t steer, or crowd out games with marked cards', () => {
    const marked: PlayedGame = { at: 1, dead: [], good: ['Log Carry'] };
    const results = Array.from({ length: tuning.games.leanGames + 2 }, (_, i) => g('2026-12-20', i % 2 === 0, { at: at('2026-12-20') + i }));
    expect(deckLeans({ games: results })).toEqual([]);
    expect(deckLeans({ games: [marked, ...results] })).toEqual(deckLeans({ games: [marked] }));
    expect(deckLeans({ games: [marked] }).length).toBeGreaterThan(0);
    expect(gameRows(deck({ cards: [main('Log Carry')], games: [marked, ...results] }), 'good')[0].hits).toEqual([true]);
  });
});
