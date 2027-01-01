import { isBasic } from '../data/cards';
import type { Deck, PlayedGame } from '../data/types';

/**
 * The record of a deck's games (Matt 2027-01-01): how many, when, won or lost, and how it's done since its cards last
 * changed. Only ever shown to you. Wins and losses never steer suggestions: at a table of four a good deck still loses
 * most of the time.
 */

const two = (n: number) => String(n).padStart(2, '0');
/** A moment's date where you are, as YYYY-MM-DD (never UTC: an evening game would land on tomorrow). */
export const localDay = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
/** When it was played: when you logged it, or the end of the day you picked if that was earlier. */
export function playedAt(g: Pick<PlayedGame, 'at' | 'day'>): number {
  if (!g.day || g.day >= localDay(g.at)) return g.at;
  return new Date(g.day + 'T23:59:59').getTime() || g.at;
}
export const dayOfGame = (g: Pick<PlayedGame, 'at' | 'day'>) => g.day || localDay(g.at);
/** "Dec 28", with the year once it's close to a year ago. */
export function dayText(g: Pick<PlayedGame, 'at' | 'day'>, now = Date.now()): string {
  const noon = new Date(dayOfGame(g) + 'T12:00:00');
  return noon.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: now - noon.getTime() < 300 * 86_400_000 ? undefined : 'numeric' });
}

/** When the last game was logged (deck history starts a new version after it). */
export const lastLogged = (games: PlayedGame[] | undefined) => (games || []).reduce((t, g) => Math.max(t, g.at), 0);

/** A note by itself isn't a game. */
export const isGame = (g: PlayedGame) => g.won !== undefined || !!g.day || g.dead.length > 0 || g.good.length > 0;
/** The games, in the order they were played. */
export const gamesPlayed = (deck: Pick<Deck, 'games'>): PlayedGame[] => (deck.games || []).filter(isGame).sort((a, b) => playedAt(a) - playedAt(b));

export interface Tally { games: number; won: number; lost: number }
export const tally = (games: PlayedGame[]): Tally => ({ games: games.length, won: games.filter((g) => g.won === true).length, lost: games.filter((g) => g.won === false).length });
/** "4 won, 8 lost"; empty when no game says. */
export const tallyText = (t: Tally) => (t.won || t.lost ? `${t.won} won, ${t.lost} lost` : '');

export interface CardChange { in: number; out: number }
/** Cards that came and went between two moments. Basics don't count: one Swamp more isn't a new deck. */
function changeBetween(deck: Pick<Deck, 'versions'>, from: number, to: number): CardChange | undefined {
  const net = new Map<string, number>();
  for (const v of deck.versions || []) {
    if (v.end <= from || v.end > to) continue;
    for (const [n, board, q] of v.lines) if (board === 'main' && !isBasic(n)) net.set(n, (net.get(n) || 0) + q);
  }
  const c = { in: 0, out: 0 };
  for (const q of net.values()) if (q > 0) c.in += q; else c.out -= q;
  return c.in || c.out ? c : undefined;
}
export const changeText = (c: CardChange) => [c.in && `${c.in} in`, c.out && `${c.out} out`].filter(Boolean).join(', ');

export interface LogRow { game: PlayedGame; /** What changed in the deck between the game before and this one. */ change?: CardChange }
/** Every game, newest first. */
export function gameLog(deck: Pick<Deck, 'games' | 'versions'>): LogRow[] {
  const games = gamesPlayed(deck);
  return games.map((game, i) => ({ game, change: i ? changeBetween(deck, playedAt(games[i - 1]), playedAt(game)) : undefined })).reverse();
}

/** Results either side of the last change that has games on both sides. Nothing until there's a won or lost on each. */
export function sinceChange(deck: Pick<Deck, 'games' | 'versions'>): { change: CardChange; since: Tally; before: Tally } | undefined {
  const rows = gameLog(deck);
  const i = rows.findIndex((r) => r.change);
  if (i < 0) return undefined;
  const side = (r: LogRow[]) => tally(r.map((x) => x.game));
  const since = side(rows.slice(0, i + 1)), before = side(rows.slice(i + 1));
  return tallyText(since) && tallyText(before) ? { change: rows[i].change!, since, before } : undefined;
}
