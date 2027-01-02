import { deckTag } from './bracketWhy';
import type { Card, Deck } from '../data/types';
import { fmt, type DeckStats } from './stats';
import { topThemes } from './reveal';
import type { ParsedDeck } from './importExport';
import { isPrintId, pickFor } from '../data/printings';

/**
 * Shareable deck links (Matt 2026-12-13). A share is a frozen copy of a deck's list, read by anyone with
 * the link. Short links (?d=<id>) live in Supabase (supabase/migrations/20261213_shared_decks.sql);
 * when the account server can't be reached the whole list rides in the link instead (#deck=<packed>).
 * Only what's on a deck site goes out: name, commanders, list, chosen printings, bracket, top themes. Never who made it,
 * swipes, skips, budget or notes.
 */
export interface SharedDeck {
  v: 1;
  name: string;
  commanders: string[];
  companion?: string;
  bracket: number;
  format?: 'pauper';
  /** Top themes by the deck's own cards, as labels ("Tokens", "Sacrifice"). */
  themes: string[];
  /** Main deck, commanders left out: [name, qty]. */
  cards: [string, number][];
  /** Chosen printings: card name to Scryfall id, for the pictures. */
  prints?: Record<string, string>;
  /** Server time of the last share (ms), filled in by the server. */
  updated?: number;
}

export const SHARE_LIMITS = { name: 80, cards: 250, cardName: 160, themes: 4 };

/** Snapshot of a deck for sharing. */
export function shareSnapshot(deck: Deck, themes: string[]): SharedDeck {
  const cmdrs = new Set(deck.commanders);
  const cards: [string, number][] = deck.cards
    .filter((c) => c.board === 'main' && !cmdrs.has(c.name) && c.name !== deck.companion)
    .map((c) => [c.name, c.qty]);
  const prints: Record<string, string> = {};
  for (const n of [...deck.commanders, ...(deck.companion ? [deck.companion] : []), ...cards.map(([c]) => c)]) {
    const p = pickFor(deck, n);
    if (p) prints[n] = p.id;
  }
  return {
    v: 1, name: deck.name, commanders: deck.commanders.slice(0, 2), companion: deck.companion || undefined, bracket: deckTag(deck),
    format: deck.format === 'pauper' ? 'pauper' : undefined, themes: themes.slice(0, SHARE_LIMITS.themes),
    cards: cards.slice(0, SHARE_LIMITS.cards),
    ...(Object.keys(prints).length ? { prints } : {}),
  };
}

const str = (x: unknown, max: number) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, max) : undefined);

/** Shares come from other people: check every field before using it. Returns undefined for anything malformed. */
export function readShared(raw: unknown): SharedDeck | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const commanders = Array.isArray(r.commanders) ? r.commanders.map((c) => str(c, SHARE_LIMITS.cardName)).filter((c): c is string => !!c).slice(0, 2) : [];
  if (!commanders.length) return undefined;
  const cards: [string, number][] = [];
  if (Array.isArray(r.cards)) for (const c of r.cards.slice(0, SHARE_LIMITS.cards)) {
    if (!Array.isArray(c)) continue;
    const n = str(c[0], SHARE_LIMITS.cardName);
    const q = Math.floor(Number(c[1]));
    if (n && q >= 1 && q <= 99) cards.push([n, q]);
  }
  // Ids only, checked, and only for cards in the list: they become picture addresses.
  const names = new Set([...commanders, str(r.companion, SHARE_LIMITS.cardName), ...cards.map(([n]) => n)]);
  const prints = Object.fromEntries(Object.entries(r.prints && typeof r.prints === 'object' ? r.prints : {})
    .filter((e): e is [string, string] => names.has(e[0]) && isPrintId(e[1])));
  const b = Math.round(Number(r.bracket));
  return {
    v: 1,
    name: str(r.name, SHARE_LIMITS.name) || commanders.join(' + '),
    commanders,
    companion: str(r.companion, SHARE_LIMITS.cardName),
    bracket: b >= 1 && b <= 5 ? b : 3,
    format: r.format === 'pauper' ? 'pauper' : undefined,
    themes: Array.isArray(r.themes) ? r.themes.map((t) => str(t, 40)).filter((t): t is string => !!t).slice(0, SHARE_LIMITS.themes) : [],
    cards,
    ...(Object.keys(prints).length ? { prints } : {}),
    updated: typeof r.updated === 'number' ? r.updated : undefined,
  };
}

/** Card count the way a deck site shows it: commanders and companion-free main deck. */
export const sharedCount = (s: SharedDeck) => s.commanders.length + s.cards.reduce((n, [, q]) => n + q, 0);

/** A share as an import, so "Copy to My Decks" runs through the normal import path. */
export function sharedToParsed(s: SharedDeck): ParsedDeck {
  return { name: s.name, commanders: s.commanders, companion: s.companion, cards: s.cards.map(([name, qty]) => ({ name, qty })), maybe: [] };
}

/* ---------- links ---------- */

export type ShareRef = { id: string } | { packed: string };

const ID = /^[A-Za-z0-9_-]{8}$/;

/** The share a page address points at, if any: ?d=<id> or #deck=<packed>. */
export function shareRefOf(loc: { search: string; hash: string }): ShareRef | undefined {
  const id = new URLSearchParams(loc.search).get('d');
  if (id && ID.test(id)) return { id };
  const m = /(?:^#|&)deck=([A-Za-z0-9_-]+)/.exec(loc.hash);
  return m ? { packed: m[1] } : undefined;
}

/**
 * While a deck is open the address bar is its link, since that's how many people share (Matt 2027-01-02).
 * Not for a Private deck, which only gets a link from Share.
 */
export const addressShare = (d?: Pick<Deck, 'shareId' | 'private'>): string | undefined => (d && !d.private ? d.shareId : undefined);

/** Gets a link just by being open: has cards, isn't Private, and its owner hasn't tapped Stop Sharing. */
export const linksItself = (d: Pick<Deck, 'private' | 'linkOff' | 'cards'>): boolean => !d.private && !d.linkOff && d.cards.some((c) => c.board === 'main');

/** Site root for links: the page's own origin and folder, so it works on any host. */
export const siteRoot = (loc: { origin: string; pathname: string }) => loc.origin + loc.pathname.replace(/[^/]*$/, '');

export const shortLink = (root: string, id: string) => `${root}?d=${id}`;
export const packedLink = (root: string, packed: string) => `${root}#deck=${packed}`;

/** The page address without the share in it (after the viewer closes). */
export function withoutShare(loc: { pathname: string; search: string; hash: string }): string {
  const q = new URLSearchParams(loc.search);
  q.delete('d');
  const s = q.toString();
  const hash = /(?:^#|&)deck=/.test(loc.hash) ? '' : loc.hash;
  return loc.pathname + (s ? `?${s}` : '') + hash;
}

/* ---------- packed links (offline fallback) ---------- */

const b64url = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

/** Whole share squeezed into a link: compact JSON, deflated, base64url. */
export async function packShare(s: SharedDeck): Promise<string> {
  const { updated: _u, ...rest } = s;
  const json = new TextEncoder().encode(JSON.stringify(rest));
  return b64url(await pipe(json, new CompressionStream('deflate-raw')));
}

export async function unpackShare(packed: string): Promise<SharedDeck | undefined> {
  try {
    if (packed.length > 20_000) return undefined;
    const bytes = await pipe(unb64url(packed), new DecompressionStream('deflate-raw'));
    if (bytes.length > 64_000) return undefined;
    return readShared(JSON.parse(new TextDecoder().decode(bytes)));
  } catch { return undefined; }
}

/* ---------- what the share image says ---------- */

/** Top themes by the deck's own cards: the same ones, in the same words, as the finished-deck screen. */
export function shareThemes(deck: Deck): string[] {
  try { return topThemes(deck).map((t) => t.label).slice(0, SHARE_LIMITS.themes); } catch { return []; }
}

/** The small counts on the share image, written the way every screen writes them (fmt), so none of them disagree. */
export function shareCounts(stats: DeckStats): [string, string][] {
  const r = (k: string) => fmt(stats.roles[k] ?? 0);
  const head: [string, string] = stats.size < 100 ? ['Cards', `${stats.size}/100`] : ['Avg MV', stats.avgMv.toFixed(2)];
  return [head, ['Ramp', r('ramp')], ['Card Draw', r('draw')], ['Removal', r('removal')]];
}

/** Color identity of the commanders, WUBRG order (C when colorless). */
export function shareColors(commanders: (Card | undefined)[]): string[] {
  const set = new Set(commanders.flatMap((c) => c?.identity ?? []));
  const out = 'WUBRG'.split('').filter((c) => set.has(c as never));
  return out.length ? out : ['C'];
}
