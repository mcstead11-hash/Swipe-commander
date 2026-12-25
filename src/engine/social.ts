/**
 * Comments on published decks, following and blocking builders (Matt 2026-12-24).
 * Server side: supabase/migrations/20261224_comments_follows.sql. Like engine/publicDecks.ts, everything here
 * was written by other people, so it is checked field by field; comments are only ever shown as plain text.
 */
import { avatarOk, num, readTiles, str, username, SHARE_ID, type DeckTile } from './publicDecks';

export const COMMENT_MAX = 500;
/** What the server hands out per page of comments. */
export const COMMENT_PAGE = 30;

export interface DeckComment {
  id: number;
  body: string;
  at: number;
  by: string;
  avatar?: string;
  mine: boolean;
  /** Written by the deck's builder. */
  owner: boolean;
}
export interface CommentPage { off: boolean; total: number; comments: DeckComment[] }
/** A comment in Browse > Comments or the report queue, with the deck it's on. */
export interface CommentOnDeck extends DeckComment { deck: string; deckName: string; myDeck: boolean; reports: number; hidden: boolean }
export interface BuilderState { followers: number; following: boolean; blocked: boolean }
export interface SocialNews { comments: number; decks: number; reports: number; mod: boolean }
export interface ModQueue { reports: CommentOnDeck[]; muted: string[] }

type Row = Record<string, unknown>;
const obj = (x: unknown): Row | undefined => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Row) : undefined);
const list = <T>(x: unknown, read: (r: unknown) => T | undefined): T[] => (Array.isArray(x) ? x.map(read).filter((t): t is T => t !== undefined) : []);

export function readComment(raw: unknown): DeckComment | undefined {
  const r = obj(raw);
  const by = username(r?.by), id = num(r?.id), body = str(r?.body, COMMENT_MAX)?.replace(/\n{3,}/g, '\n\n');
  if (!r || !by || !id || !body) return undefined;
  return { id, body, by, at: num(r.at), avatar: avatarOk(r.avatar), mine: r.mine === true, owner: r.owner === true };
}

/** undefined = the deck isn't published (or is gone). */
export function readComments(raw: unknown): CommentPage | undefined {
  const r = obj(raw);
  return r && { off: r.off === true, total: num(r.total), comments: list(r.comments, readComment) };
}

function readOnDeck(raw: unknown): CommentOnDeck | undefined {
  const c = readComment(raw), r = obj(raw);
  if (!c || !r || typeof r.deck !== 'string' || !SHARE_ID.test(r.deck)) return undefined;
  return { ...c, deck: r.deck, deckName: str(r.deckName, 80) ?? 'a deck', myDeck: r.myDeck === true, reports: num(r.reports), hidden: r.hidden === true };
}
export const readMyComments = (raw: unknown): CommentOnDeck[] => list(raw, readOnDeck);

/** undefined = not a moderator. */
export function readModQueue(raw: unknown): ModQueue | undefined {
  const r = obj(raw);
  return r && { reports: list(r.reports, readOnDeck), muted: list(r.muted, username) };
}

export function readBuilder(raw: unknown): BuilderState | undefined {
  const r = obj(raw);
  return r && { followers: num(r.followers), following: r.following === true, blocked: r.blocked === true };
}

export function readFollowing(raw: unknown): { following: number; decks: DeckTile[] } {
  const r = obj(raw);
  return { following: num(r?.following), decks: readTiles(r?.decks) };
}

export function readNews(raw: unknown): SocialNews {
  const r = obj(raw);
  return { comments: num(r?.comments), decks: num(r?.decks), reports: num(r?.reports), mod: r?.mod === true };
}

export const readNames = (raw: unknown): string[] => list(raw, username);

export type BrowseTab = 'top' | 'new' | 'following' | 'liked' | 'comments' | 'reports';

/** The one thing worth saying on Home's Browse row, and the tab it opens. Reports first: someone may be hurting. */
export function newsPill(n: SocialNews | undefined): { text: string; tab: BrowseTab } | undefined {
  if (!n) return undefined;
  const say = (k: number, one: string) => `${k > 99 ? '99+' : k} ${one}${k === 1 ? '' : 's'}`;
  if (n.reports) return { text: say(n.reports, 'report'), tab: 'reports' };
  if (n.comments) return { text: say(n.comments, 'new comment'), tab: 'comments' };
  if (n.decks) return { text: say(n.decks, 'new deck'), tab: 'following' };
  return undefined;
}

/** Why a comment, follow or report didn't go through, in plain words (the server's messages, see the migration). */
export function socialError(e: unknown): string {
  const m = String(e);
  return /no links/.test(m) ? 'Links aren’t allowed in comments.'
    : /too many comments/.test(m) ? 'That’s a lot of comments. Try again in a few minutes.'
    : /too many/.test(m) ? 'You’ve hit the limit for now.'
    : /cannot comment/.test(m) ? 'You can’t comment on this deck.'
    : /cannot follow/.test(m) ? 'You can’t follow this builder.'
    : 'Couldn’t reach the server. Try again.';
}

/** "just now", "5m", "3h", "2d", then a date. */
export function ago(at: number, now = Date.now()): string {
  const m = Math.floor((now - at) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m`;
  if (m < 24 * 60) return `${Math.floor(m / 60)}h`;
  if (m < 7 * 24 * 60) return `${Math.floor(m / 1440)}d`;
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(at).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric' });
}
