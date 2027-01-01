import { tuning } from '../config/tuning';
import type { Card, Deck, DeadWhy, PlayedGame } from '../data/types';
import { cached } from '../data/cards';
import { definingThemes, themeLabel, themesOf } from './themes';
import { hasBalance, sidesOf } from './themeBalance';
import { noteReads } from './gameNote';
import { playedAt } from './gameLog';

/**
 * "How did it play?" (Matt 2026-12-25): after a game you mark the cards that felt dead or carried. The marks live on
 * the deck (deck.games) and everything here is worked out from them, so removing a game takes its effect away too.
 * One game only nudges suggestions; the same thing game after game counts for more (tuning.games).
 */

/** Something the marks say about what this deck wants more (up) or less of. */
export interface Lean { key: string; up: boolean; label: string; from: string }

/** You marked cards in this game. Only these steer anything; a win or a loss never does. */
export const hasMarks = (g: PlayedGame) => g.dead.length > 0 || g.good.length > 0;

type Lookup = (n: string) => Card | undefined;

/** What one game's marks say, before the ✕'s. */
export function gameLeans(g: PlayedGame, lookup: Lookup = cached): Lean[] {
  const out = new Map<string, Lean>();
  const add = (l: Lean) => { if (!out.has(l.key)) out.set(l.key, l); };
  for (const n of g.good) {
    const c = lookup(n);
    const [t] = c && !c.isLand ? definingThemes(c, 1) : [];
    if (t) add({ key: 'theme:' + t, up: true, label: themeLabel(t), from: n });
  }
  for (const d of g.dead) {
    const c = lookup(d.name);
    // The card it felt dead for lacks what feeds it: more of that, rather than less of the theme.
    const t = d.why === 'help' && c ? definingThemes(c, 3).find((k) => hasBalance(k) && sidesOf(c, k).includes('payoff') && !sidesOf(c, k).includes('enabler')) : undefined;
    if (t) add({ key: 'side:' + t, up: true, label: `${themeLabel(t)} enablers`, from: d.name });
  }
  const slow = g.dead.map((d) => (d.why === 'slow' ? lookup(d.name) : undefined)).filter((c): c is Card => !!c && !c.isLand && c.mv >= tuning.games.slowFrom);
  if (slow.length) {
    const low = slow.reduce((a, b) => (b.mv < a.mv ? b : a));
    add({ key: 'slow:' + low.mv, up: false, label: `Cards at ${low.mv}+ mana`, from: low.name });
  }
  return [...out.values()];
}

/** What a game's note asks for. A note is only a note (Matt 2026-12-27): it steers nothing, and this is read only for Find Cards. */
export const wantsOf = (g: PlayedGame | undefined): string[] => noteReads(g?.note).filter((r) => r.up).map((r) => r.f);
/** Games with a note, newest first. */
export const deckNotes = (deck: Pick<Deck, 'games'>): PlayedGame[] => (deck.games || []).filter((g) => g.note).reverse().sort((a, b) => playedAt(b) - playedAt(a));

const leansCache = new WeakMap<PlayedGame[], Lean[]>();
/** Every lean from the latest games, once per game it came up in, without the ones you turned off. */
export function deckLeans(deck: Pick<Deck, 'games'>, lookup: Lookup = cached): Lean[] {
  const games = deck.games;
  if (!games?.length) return [];
  const hit = leansCache.get(games);
  if (hit) return hit;
  const recent = games.filter(hasMarks).slice(-tuning.games.leanGames); // a game logged for its result alone changes nothing here
  const leans = recent.flatMap((g) => gameLeans(g, lookup).filter((l) => !g.off?.includes(l.key)));
  // Only remembered once every marked card's data is here.
  if (lookup === cached && recent.every((g) => [...g.good, ...g.dead.map((d) => d.name)].every((n) => lookup(n)))) leansCache.set(games, leans);
  return leans;
}

function fits(card: Card, key: string): boolean {
  const [kind, v] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  if (kind === 'theme') return themesOf(card).includes(v);
  if (kind === 'side') return sidesOf(card, v).includes('enabler');
  return card.mv >= +v;
}

/** How your games lean on this card, -1 to 1, with the card behind the strongest push up. */
export function gameLean(card: Card, deck: Deck, lookup: Lookup = cached): { value: number; from?: string } {
  if (card.isLand) return { value: 0 };
  const G = tuning.games;
  const counts = new Map<string, { n: number; l: Lean }>();
  for (const l of deckLeans(deck, lookup)) {
    if (!fits(card, l.key)) continue;
    const c = counts.get(l.key);
    if (c) c.n++; else counts.set(l.key, { n: 1, l });
  }
  let up = 0, down = 0, from: string | undefined;
  for (const { n, l } of counts.values()) {
    if (l.up) { if (n * G.step > up) { up = n * G.step; from = l.from; } }
    else down += n * G.step;
  }
  const value = Math.min(1, up) - Math.min(1, down);
  return { value, from: value > 0 ? from : undefined };
}

export const deadCount = (deck: Pick<Deck, 'games'>, name: string) => (deck.games || []).reduce((n, g) => n + (g.dead.some((d) => d.name === name) ? 1 : 0), 0);
export const goodCount = (deck: Pick<Deck, 'games'>, name: string) => (deck.games || []).reduce((n, g) => n + (g.good.includes(name) ? 1 : 0), 0);
export const inGames = (n: number) => `${n} game${n === 1 ? '' : 's'}`;

/** Cards you can mark: spells and nonbasic lands with one copy, so a swap is always one for one. */
export function markable(deck: Deck, lookup: Lookup = cached): Card[] {
  return deck.cards.filter((c) => c.board === 'main' && c.qty === 1 && !deck.commanders.includes(c.name))
    .map((c) => lookup(c.name)).filter((c): c is Card => !!c && !/^Basic/.test(c.typeLine));
}

/** Can this deck log a game: finished, or it already has some. */
export const canLogGames = (deck: Deck, size: number) => size >= 100 || !!deck.games?.length;

export function addGame(games: PlayedGame[] | undefined, g: PlayedGame): PlayedGame[] {
  return [...(games || []), g].slice(-tuning.games.keep);
}
export const editGame = (games: PlayedGame[] | undefined, id: number, fn: (g: PlayedGame) => PlayedGame): PlayedGame[] => (games || []).map((g) => (g.at === id ? fn(g) : g));

export const setWhy = (g: PlayedGame, name: string, why?: DeadWhy): PlayedGame => ({ ...g, dead: g.dead.map((d) => (d.name === name ? (why ? { name, why } : { name }) : d)) });

export interface GameRow { name: string; n: number; hits: boolean[] }
/** Cards still in the deck that you marked, most often first; `hits` = which of the latest games, oldest first. */
export function gameRows(deck: Deck, what: 'dead' | 'good', max = tuning.games.statRows): GameRow[] {
  const recent = (deck.games || []).filter(hasMarks).slice(-tuning.games.pips);
  const marked = (g: PlayedGame, n: string) => (what === 'dead' ? g.dead.some((d) => d.name === n) : g.good.includes(n));
  const count = what === 'dead' ? deadCount : goodCount;
  return deck.cards.filter((c) => c.board === 'main')
    .map((c) => ({ name: c.name, n: count(deck, c.name), hits: recent.map((g) => marked(g, c.name)) }))
    .filter((r) => r.n > 0).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, max);
}
