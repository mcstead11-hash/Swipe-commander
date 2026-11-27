import { withProxy } from '../data/http';
import { tuning } from '../config/tuning';
import { parseText } from './importExport';

/**
 * Collection import: Moxfield and Archidekt collection links, CSV exports, and plain lists.
 *
 * Neither site documents a collection API. These are the JSON endpoints their own collection
 * pages read (as used by other open-source tools), so they can change without notice; every
 * failure ends in a plain message pointing at the CSV export, which always works.
 */

export interface CollectionCard { name: string; qty: number }
export type CollectionResult =
  | { site: 'moxfield' | 'archidekt'; cards: CollectionCard[]; truncated?: boolean }
  | { error: string };

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface FetchResult { status: number; json: any | null }
export interface CollectionDeps {
  /** One GET. status 0 = the request never got an answer (offline, blocked by CORS). */
  fetchJson?: (url: string) => Promise<FetchResult>;
  /** Card names for Scryfall ids, for entries that only carry an id. */
  namesForIds?: (ids: string[]) => Promise<Map<string, string>>;
  onProgress?: (msg: string) => void;
  sleep?: (ms: number) => Promise<void>;
}

export const MOXFIELD_COLLECTION_HELP =
  'You can also export it: on your Moxfield collection page tap Export, choose CSV, then upload the file or paste its contents here.';
export const ARCHIDEKT_COLLECTION_HELP =
  'You can also export it: on your Archidekt collection page tap Export, download the CSV, then upload the file or paste its contents here.';

type Link = { site: 'moxfield'; kind: 'collection' | 'binder'; id: string } | { site: 'archidekt'; id: string };

export function parseCollectionLink(s: string): Link | null {
  const t = s.trim();
  const mox = t.match(/moxfield\.com\/(collection|binders)\/([\w-]+)/i);
  if (mox) return { site: 'moxfield', kind: mox[1].toLowerCase() === 'binders' ? 'binder' : 'collection', id: mox[2] };
  const arch = t.match(/archidekt\.com\/(?:api\/)?collection\/(?:v2\/)?(?:[^?#]*?\/)?(\d+)/i);
  if (arch) return { site: 'archidekt', id: arch[1] };
  return null;
}

export const isCollectionLink = (s: string) => /^\s*(https?:\/\/)?(www\.)?[\w.]*(moxfield|archidekt)\.com\//i.test(s) && !!parseCollectionLink(s);

async function defaultFetch(url: string): Promise<FetchResult> {
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    let json: any = null;
    try { json = await res.json(); } catch { /* not JSON */ }
    return { status: res.status, json };
  } catch {
    return { status: 0, json: null };
  }
}

async function scryfallNames(ids: string[]): Promise<Map<string, string>> {
  const { scryfallFetch } = await import('../data/http');
  const out = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 75) {
    try {
      const res = await scryfallFetch('https://api.scryfall.com/cards/collection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifiers: ids.slice(i, i + 75).map((id) => ({ id })) }),
      });
      if (!res.ok) continue;
      for (const c of (await res.json()).data || []) if (c?.id && c?.name) out.set(c.id, c.name);
    } catch { /* offline: those cards are skipped */ }
  }
  return out;
}

const C = () => tuning.collectionImport;

/** Adds up quantities by card name; entries with only a Scryfall id are resolved at the end. */
class Tally {
  byName = new Map<string, CollectionCard>();
  pendingIds: { id: string; qty: number }[] = [];
  add(name: string | undefined, qty: unknown, id?: string) {
    const q = Math.max(1, Math.floor(Number(qty)) || 1);
    const n = name?.trim();
    if (n) {
      const key = n.toLowerCase();
      const prev = this.byName.get(key);
      if (prev) prev.qty += q; else this.byName.set(key, { name: n, qty: q });
    } else if (id) this.pendingIds.push({ id, qty: q });
  }
  async finish(namesForIds: (ids: string[]) => Promise<Map<string, string>>): Promise<CollectionCard[]> {
    if (this.pendingIds.length) {
      const names = await namesForIds([...new Set(this.pendingIds.map((p) => p.id))]);
      for (const p of this.pendingIds) this.add(names.get(p.id), p.qty);
    }
    return [...this.byName.values()];
  }
}

/**
 * Picks the route once (direct, else through the link proxy) from the first page, then
 * reuses it. Returns the first page's answer.
 */
function router(fetchJson: (u: string) => Promise<FetchResult>, proxy: string) {
  let useProxy: boolean | null = null;
  return async (url: string): Promise<FetchResult> => {
    if (useProxy === true) return fetchJson(withProxy(url, proxy));
    if (useProxy === false) return fetchJson(url);
    const direct = await fetchJson(url);
    // status 0 is a CORS block or network failure; Moxfield also answers browsers with 403 bot pages.
    if (direct.status === 200 && direct.json) { useProxy = false; return direct; }
    if (!proxy.trim()) return direct;
    const via = await fetchJson(withProxy(url, proxy));
    if (via.status !== 0) useProxy = true;
    return via.status === 0 ? direct : via;
  };
}

function failure(site: 'moxfield' | 'archidekt', what: string, status: number, proxy: string): { error: string } {
  const label = site === 'moxfield' ? 'Moxfield' : 'Archidekt';
  const help = site === 'moxfield' ? MOXFIELD_COLLECTION_HELP : ARCHIDEKT_COLLECTION_HELP;
  if (status === 401 || status === 403 || status === 404) {
    return { error: `${label} wouldn't share that ${what}. It may be private, or the link may be off. Set it to public on ${label} and try again. ${help}` };
  }
  if (status === 429) return { error: `${label} is asking us to slow down. Give it a minute and try again. ${help}` };
  if (status === 0) {
    return { error: proxy.trim()
      ? `Couldn't reach ${label}, even through your link proxy. Check your connection and try again. ${help}`
      : `${label} links need the link proxy (Profile > Advanced). ${help}` };
  }
  return { error: `${label} sent something we couldn't read${status === 200 ? '' : ` (error ${status})`}. ${help}` };
}

async function moxfield(link: Extract<Link, { site: 'moxfield' }>, get: (u: string) => Promise<FetchResult>, deps: Required<CollectionDeps>, proxy: string): Promise<CollectionResult> {
  const size = C().moxfieldPageSize;
  const base = link.kind === 'binder'
    ? `https://api2.moxfield.com/v1/trade-binders/${link.id}/search`
    : `https://api2.moxfield.com/v1/collections/search/${link.id}`;
  const what = link.kind === 'binder' ? 'binder' : 'collection';
  const tally = new Tally();
  let totalPages = 1;
  let truncated = false;
  for (let page = 1; page <= totalPages; page++) {
    if (page > C().maxPages) { truncated = true; break; }
    if (page > 1) {
      deps.onProgress(`Reading your Moxfield ${what}, page ${page} of ${totalPages}…`);
      await deps.sleep(C().pageDelayMs);
    }
    const res = await get(`${base}?pageNumber=${page}&pageSize=${size}&sortType=cardName&sortDirection=ascending`);
    if (res.status !== 200 || !res.json || !Array.isArray(res.json.data)) {
      if (page === 1) return failure('moxfield', what, res.status, proxy);
      truncated = true; // keep what we have
      break;
    }
    const rows: any[] = res.json.data;
    totalPages = Number(res.json.totalPages) || Math.ceil((Number(res.json.totalResults) || 0) / size) || 1;
    for (const e of rows) {
      if (e?.game && e.game !== 'paper') continue; // MTGO/Arena copies
      tally.add(e?.card?.name, e?.quantity, e?.card?.scryfall_id ?? e?.card?.scryfallId);
    }
    if (!rows.length) break;
  }
  return { site: 'moxfield', cards: await tally.finish(deps.namesForIds), ...(truncated ? { truncated } : {}) };
}

async function archidekt(id: string, get: (u: string) => Promise<FetchResult>, deps: Required<CollectionDeps>, proxy: string): Promise<CollectionResult> {
  const tally = new Tally();
  // Archidekt has had two collection endpoints; try the current one, then the older one.
  const starts = [
    `https://archidekt.com/api/collection/v2/${id}/?page=1&pageSize=${C().archidektPageSize}`,
    `https://archidekt.com/api/collection/${id}/?page=1`,
  ];
  let first: FetchResult = { status: 0, json: null };
  for (const url of starts) {
    first = await get(url);
    if (first.status === 200 && first.json && Array.isArray(first.json.results ?? first.json.items)) break;
  }
  if (first.status !== 200 || !first.json || !Array.isArray(first.json.results ?? first.json.items)) {
    return failure('archidekt', 'collection', first.status, proxy);
  }
  const total = Number(first.json.count) || 0;
  let res = first;
  let pages = 1;
  let truncated = false;
  for (;;) {
    const rows: any[] = res.json.results ?? res.json.items ?? [];
    for (const e of rows) tally.add(e?.card?.oracleCard?.name ?? e?.card?.name ?? e?.name, e?.quantity, e?.card?.uid);
    const next: string | null = res.json.next || null;
    if (!next || !rows.length) break;
    if (pages >= C().maxPages) { truncated = true; break; }
    pages++;
    const perPage = rows.length;
    deps.onProgress(total && perPage
      ? `Reading your Archidekt collection, page ${pages} of ${Math.ceil(total / perPage)}…`
      : `Reading your Archidekt collection, page ${pages}…`);
    await deps.sleep(C().pageDelayMs);
    res = await get(next.replace(/^http:\/\//, 'https://'));
    if (res.status !== 200 || !res.json) { truncated = true; break; }
  }
  return { site: 'archidekt', cards: await tally.finish(deps.namesForIds), ...(truncated ? { truncated } : {}) };
}

/** Reads a public Moxfield collection/binder or Archidekt collection, every page of it. */
export async function importCollectionUrl(url: string, proxy = '', deps: CollectionDeps = {}): Promise<CollectionResult> {
  const link = parseCollectionLink(url);
  if (!link) return { error: "That link doesn't look like a Moxfield or Archidekt collection. It should look like moxfield.com/collection/… or archidekt.com/collection/…" };
  const full: Required<CollectionDeps> = {
    fetchJson: deps.fetchJson ?? defaultFetch,
    namesForIds: deps.namesForIds ?? scryfallNames,
    onProgress: deps.onProgress ?? (() => undefined),
    sleep: deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
  };
  full.onProgress(`Reading your ${link.site === 'moxfield' ? 'Moxfield' : 'Archidekt'} collection…`);
  const get = router(full.fetchJson, proxy);
  return link.site === 'moxfield' ? moxfield(link, get, full, proxy) : archidekt(link.id, get, full, proxy);
}

/* ---------- Text and CSV ---------- */

/** Splits one CSV line, honouring quotes ("Borrowing 100,000 Arrows" stays one cell). */
export function csvCells(line: string, sep = ','): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

const NAME_COLS = ['name', 'card name', 'card', 'cardname', 'card_name'];
const QTY_COLS = ['count', 'quantity', 'qty', 'amount'];

/**
 * A pasted collection: a CSV export (Moxfield, Archidekt, ManaBox, Deckbox, …) when the first line
 * is a header with a name column, otherwise a plain list ("4 Sol Ring", one card per line).
 */
export function parseCollectionText(text: string): CollectionCard[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const sep = lines[0].includes(',') ? ',' : lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : '';
  const head = sep ? csvCells(lines[0], sep).map((h) => h.toLowerCase().replace(/^"|"$/g, '')) : [];
  const ni = head.findIndex((h) => NAME_COLS.includes(h));
  const tally = new Tally();
  if (sep && ni >= 0) {
    const qi = head.findIndex((h) => QTY_COLS.includes(h));
    const statusI = head.indexOf('status');
    const binderTypeI = head.indexOf('binder type');
    for (const l of lines.slice(1)) {
      const cells = csvCells(l, sep);
      if (statusI >= 0 && /^sold$/i.test(cells[statusI] || '')) continue;
      if (binderTypeI >= 0 && /^(list|wishlist)$/i.test(cells[binderTypeI] || '')) continue; // ManaBox wishlists
      tally.add(cells[ni], qi >= 0 ? cells[qi] : 1);
    }
    return [...tally.byName.values()];
  }
  const p = parseText(text);
  for (const n of p.commanders) tally.add(n, 1);
  for (const c of [...p.cards, ...p.maybe]) tally.add(c.name, c.qty);
  if (p.companion) tally.add(p.companion, 1);
  return [...tally.byName.values()];
}
