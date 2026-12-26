/**
 * Public decks (Matt 2026-12-13): a shared deck its owner chose to Publish shows in Browse and on their
 * @username profile, with a primer, likes, views and forks. Server side: supabase/migrations/20261213b_public_decks.sql.
 * Everything here comes from other people, so it is checked field by field before use.
 */
import { accounts } from '../config/accounts';

/** A published deck as Browse and profiles list it. */
export interface DeckTile {
  id: string;
  name: string;
  commanders: string[];
  bracket: number;
  format?: 'pauper';
  themes: string[];
  count: number;
  likes: number;
  views: number;
  forks: number;
  primer: boolean;
  updated: number;
  by?: string;
  avatar?: string;
}

/** The public side of one shared deck (deck_page). Unpublished shares only say so. */
export interface DeckMeta {
  listed: boolean;
  mine: boolean;
  primer?: string;
  likes: number;
  views: number;
  forks: number;
  liked: boolean;
  by?: string;
  avatar?: string;
  /** The server takes reports and blocks (engine/safety.ts). */
  safety: boolean;
  blocked: boolean;
  /** You're a moderator, and whether this deck is taken down (only moderators are told). */
  mod: boolean;
  down: boolean;
}

/** My own share of one deck (my_share). */
export interface MyShare { id: string; listed: boolean; primer?: string; likes: number; views: number; forks: number; /** Taken out of Browse by SwipeForge. */ down: boolean }

export interface PublicProfile { username: string; avatar?: string; joined: number; mine: boolean; safety: boolean; blocked: boolean; likes: number; decks: DeckTile[] }

export const PRIMER_MAX = 6000;
export type BrowseTab = 'top' | 'new' | 'following' | 'liked' | 'comments' | 'reports'; // reports: moderators only (ui/Safety.tsx)

export const str = (x: unknown, max: number) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, max) : undefined);
export const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
export const ID = /^[A-Za-z0-9_-]{8}$/;
const USER = /^[a-z0-9_]{3,20}$/;
/** Pictures load only from this project's own avatars bucket. */
const AVATARS = `${accounts.url}/storage/v1/object/public/avatars/`;
export const avatarOk = (x: unknown) => { const s = str(x, 400); return s?.startsWith(AVATARS) && !s.includes('..') ? s : undefined; };
export const username = (x: unknown) => { const s = str(x, 20); return s && USER.test(s) ? s : undefined; };

export function readTile(raw: unknown): DeckTile | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && ID.test(r.id) ? r.id : undefined;
  const commanders = Array.isArray(r.commanders) ? r.commanders.map((c) => str(c, 160)).filter((c): c is string => !!c).slice(0, 2) : [];
  if (!id || !commanders.length) return undefined;
  const b = Math.round(Number(r.bracket));
  return {
    id, commanders,
    name: str(r.name, 80) || commanders.join(' + '),
    bracket: b >= 1 && b <= 5 ? b : 3,
    format: r.format === 'pauper' ? 'pauper' : undefined,
    themes: Array.isArray(r.themes) ? r.themes.map((t) => str(t, 40)).filter((t): t is string => !!t).slice(0, 4) : [],
    count: Math.min(num(r.count), 999), likes: num(r.likes), views: num(r.views), forks: num(r.forks),
    primer: r.primer === true, updated: num(r.updated),
    by: username(r.by), avatar: avatarOk(r.avatar),
  };
}

export const readTiles = (raw: unknown): DeckTile[] => (Array.isArray(raw) ? raw.map(readTile).filter((t): t is DeckTile => !!t) : []);

export function readMeta(raw: unknown): DeckMeta | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  return {
    listed: r.listed === true, mine: r.mine === true,
    primer: str(r.primer, PRIMER_MAX), likes: num(r.likes), views: num(r.views), forks: num(r.forks),
    liked: r.liked === true, by: username(r.by), avatar: avatarOk(r.avatar),
    safety: r.safety === true, blocked: r.blocked === true, mod: r.mod === true, down: r.down === true,
  };
}

export function readMyShare(raw: unknown): MyShare | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !ID.test(r.id)) return undefined;
  return { id: r.id, listed: r.listed === true, primer: str(r.primer, PRIMER_MAX), likes: num(r.likes), views: num(r.views), forks: num(r.forks), down: r.down === true };
}

export function readProfile(raw: unknown): PublicProfile | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const u = username(r.username);
  if (!u) return undefined;
  return { username: u, avatar: avatarOk(r.avatar), joined: num(r.joined), mine: r.mine === true, safety: r.safety === true, blocked: r.blocked === true, likes: num(r.likes), decks: readTiles(r.decks) };
}

/** A primer as paragraphs (blank lines split them); plain text only, never HTML. */
export const primerParagraphs = (text: string) => text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

/** 1234 -> "1.2k". */
export const shortCount = (n: number) => (n < 1000 ? String(n) : n < 10_000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : Math.round(n / 1000) + 'k');

/* ---------- links: ?u=<username> opens a profile, ?browse (optionally =<commander>) opens Browse ---------- */

export type PublicRef = { user: string } | { browse: string };

export function publicRefOf(loc: { search: string }): PublicRef | undefined {
  const q = new URLSearchParams(loc.search);
  const u = q.get('u')?.toLowerCase();
  if (u && USER.test(u)) return { user: u };
  if (q.has('browse')) return { browse: (q.get('browse') || '').slice(0, 160) };
  return undefined;
}

export const profileLink = (root: string, user: string) => `${root}?u=${user}`;

/** The page address without ?u= / ?browse. */
export function withoutPublic(loc: { pathname: string; search: string; hash: string }): string {
  const q = new URLSearchParams(loc.search);
  q.delete('u'); q.delete('browse');
  const s = q.toString();
  return loc.pathname + (s ? `?${s}` : '') + loc.hash;
}
