import { withProxy } from '../data/http';
import { tuning } from '../config/tuning';

/**
 * Whole-profile import (Matt 2026-12-12): a Moxfield or Archidekt username (or profile link) lists
 * that person's public Commander decks, to import several at once.
 *
 * Neither site documents these endpoints; they're the JSON their own profile pages read. Checked
 * live 2026-12-12: both answer through the link proxy (neither allows the browser to call them
 * directly). Pages are read one at a time with a short pause so we never hammer either site.
 */

export type ProfileSite = 'moxfield' | 'archidekt';
export interface ProfileRef { site: ProfileSite; user: string }

export interface ProfileDeck {
  /** Stable id for "already imported": `moxfield:<publicId>` / `archidekt:<id>`. */
  key: string;
  site: ProfileSite;
  name: string;
  /** The deck's own link, read with importUrl. */
  url: string;
  /** Art crop of the deck's featured card (usually the commander). */
  art?: string;
  /** Cards the site counts in the deck (shown only; whether it's finished is decided after reading it). */
  size?: number;
  pauper?: boolean;
  /** Bracket the owner set (or the site worked out), if any. */
  bracket?: number;
  updatedAt?: string;
}

export type ProfileResult =
  | { site: ProfileSite; user: string; decks: ProfileDeck[]; ownerId?: number; truncated?: boolean }
  | { error: string };

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface ProfileDeps {
  /** One GET; status 0 = never answered. */
  fetchJson?: (url: string) => Promise<{ status: number; json: any | null }>;
  sleep?: (ms: number) => Promise<void>;
  onProgress?: (msg: string) => void;
}

const P = () => tuning.profileImport;

/**
 * A profile link (moxfield.com/users/NAME, archidekt.com/u/NAME) or a plain username for `site`.
 * Returns null for anything else, including a single deck link.
 */
export function parseProfileInput(input: string, site: ProfileSite): ProfileRef | null {
  const t = input.trim().replace(/^@/, '');
  if (!t) return null;
  const mox = t.match(/moxfield\.com\/users\/([^/?#\s]+)/i);
  if (mox) return { site: 'moxfield', user: decodeURIComponent(mox[1]) };
  const arch = t.match(/archidekt\.com\/(?:u|user|users)\/([^/?#\s]+)/i);
  if (arch) return { site: 'archidekt', user: decodeURIComponent(arch[1]) };
  if (/[/\s]/.test(t) || /\.(com|net|org)\b/i.test(t)) return null;
  return /^[\w.-]{2,40}$/.test(t) ? { site, user: t } : null;
}

export const isProfileLink = (s: string) => /moxfield\.com\/users\/|archidekt\.com\/(u|user|users)\//i.test(s);

async function defaultFetch(url: string) {
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    let json: any = null;
    try { json = await res.json(); } catch { /* not JSON */ }
    return { status: res.status, json };
  } catch {
    return { status: 0, json: null };
  }
}

const SITE_LABEL: Record<ProfileSite, string> = { moxfield: 'Moxfield', archidekt: 'Archidekt' };

/** Commander-family formats only; everything else on the profile is left out. */
const MOX_FORMATS: Record<string, 'commander' | 'pauper'> = { commander: 'commander', pauperEdh: 'pauper', paupercommander: 'pauper' };
/** Archidekt deckFormat: 3 Commander/EDH, 11 1v1 Commander, 12 Duel Commander, 17 Pauper EDH. */
const ARCH_FORMATS: Record<number, 'commander' | 'pauper'> = { 3: 'commander', 11: 'commander', 12: 'commander', 17: 'pauper' };

export function moxfieldDeck(d: any): ProfileDeck | null {
  const fmt = MOX_FORMATS[d?.format];
  if (!fmt || !d.publicId || d.visibility === 'private') return null;
  return {
    key: `moxfield:${d.publicId}`,
    site: 'moxfield',
    name: String(d.name || 'Moxfield deck'),
    url: `https://moxfield.com/decks/${d.publicId}`,
    art: d.mainCardId ? `https://assets.moxfield.net/cards/card-${d.mainCardId}-art_crop.webp` : undefined,
    size: typeof d.mainboardCount === 'number' ? d.mainboardCount : undefined,
    pauper: fmt === 'pauper' || undefined,
    bracket: d.ignoreBrackets ? undefined : (d.bracket || d.autoBracket || undefined),
    updatedAt: d.lastUpdatedAtUtc,
  };
}

export function archidektDeck(d: any): ProfileDeck | null {
  const fmt = ARCH_FORMATS[d?.deckFormat];
  if (!fmt || !d.id || d.private) return null;
  return {
    key: `archidekt:${d.id}`,
    site: 'archidekt',
    name: String(d.name || 'Archidekt deck'),
    url: `https://archidekt.com/decks/${d.id}`,
    art: d.customFeatured || d.featured || undefined,
    size: typeof d.size === 'number' ? d.size : undefined,
    pauper: fmt === 'pauper' || undefined,
    bracket: d.edhBracket || undefined,
    updatedAt: d.updatedAt,
  };
}

/** Every public Commander deck on a profile, newest first, page by page. */
export async function listProfileDecks(ref: ProfileRef, proxy = '', deps: ProfileDeps = {}): Promise<ProfileResult> {
  const fetchJson = deps.fetchJson ?? defaultFetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const progress = deps.onProgress ?? (() => undefined);
  const label = SITE_LABEL[ref.site];
  // Neither site lets a web page call it directly, so these go straight through the link proxy.
  const get = (u: string) => fetchJson(proxy.trim() ? withProxy(u, proxy) : u);
  const fail = (status: number) => ({ error: status === 0
    ? `Couldn't reach ${label}. Check your connection and try again.`
    : `${label} didn't answer (error ${status}). Try again in a minute.` });
  const user = encodeURIComponent(ref.user);
  const decks: ProfileDeck[] = [];
  const seen = new Set<string>();
  const add = (d: ProfileDeck | null) => { if (d && !seen.has(d.key)) { seen.add(d.key); decks.push(d); } };
  let truncated = false;
  progress(`Looking up ${ref.user} on ${label}…`);

  if (ref.site === 'moxfield') {
    for (let page = 1; ; page++) {
      if (page > 1) await sleep(P().pageDelayMs);
      const res = await get(`https://api2.moxfield.com/v2/decks/search?authorUserNames=${user}&pageNumber=${page}&pageSize=${P().pageSize}&sortType=updated&sortDirection=Descending`);
      if (res.status !== 200 || !res.json || !Array.isArray(res.json.data)) {
        if (page === 1) return fail(res.status);
        truncated = true;
        break;
      }
      for (const d of res.json.data) add(moxfieldDeck(d));
      const pages = Number(res.json.totalPages) || 1;
      if (page === 1 && !res.json.data.length) return { error: `No public decks found for ${ref.user} on Moxfield. Check the spelling (it's the name in their profile link).` };
      if (page >= pages || !res.json.data.length) break;
      if (page >= P().maxPages) { truncated = true; break; }
      progress(`Reading ${ref.user}'s decks, page ${page + 1} of ${Math.min(pages, P().maxPages)}…`);
    }
    return { site: 'moxfield', user: ref.user, decks, ...(truncated ? { truncated } : {}) };
  }

  let url: string | null = `https://archidekt.com/api/decks/v3/?ownerUsername=${user}&pageSize=${P().pageSize}&orderBy=-updatedAt`;
  let ownerId: number | undefined;
  for (let page = 1; url; page++) {
    if (page > 1) await sleep(P().pageDelayMs);
    const res = await get(url);
    if (res.status !== 200 || !res.json || !Array.isArray(res.json.results)) {
      if (page === 1) return fail(res.status);
      truncated = true;
      break;
    }
    if (page === 1 && res.json.count === -1) return { error: `There's no ${ref.user} on Archidekt. Check the spelling (it's the name in their profile link).` };
    for (const d of res.json.results) {
      if (ownerId == null && typeof d?.owner?.id === 'number' && String(d.owner.username).toLowerCase() === ref.user.toLowerCase()) ownerId = d.owner.id;
      add(archidektDeck(d));
    }
    url = res.json.next ? String(res.json.next).replace(/^http:\/\//, 'https://') : null;
    if (url && page >= P().maxPages) { truncated = true; break; }
    if (url) progress(`Reading ${ref.user}'s decks, page ${page + 1}…`);
  }
  if (!decks.length) return { error: `No public Commander decks found for ${ref.user} on Archidekt.` };
  return { site: 'archidekt', user: ref.user, decks, ...(ownerId != null ? { ownerId } : {}), ...(truncated ? { truncated } : {}) };
}

/** The Archidekt collection link for a profile's owner (collections are public by user id). */
export const archidektCollectionUrl = (ownerId: number) => `https://archidekt.com/collection/v2/${ownerId}`;

/**
 * Runs `each` over the picked decks one at a time, pausing between them so the sites aren't
 * hammered. Stops early when `stopped()` turns true; what's done so far stays done.
 */
export async function runSequential<T>(items: T[], each: (item: T, i: number) => Promise<void>, opts: { sleep?: (ms: number) => Promise<void>; stopped?: () => boolean } = {}) {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let i = 0; i < items.length; i++) {
    if (opts.stopped?.()) return i;
    if (i > 0) await sleep(P().deckDelayMs);
    if (opts.stopped?.()) return i;
    await each(items[i], i);
  }
  return items.length;
}
