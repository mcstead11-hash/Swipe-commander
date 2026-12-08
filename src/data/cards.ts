import type { Card, Color, Currency } from './types';
import { tuning } from '../config/tuning';
import { scryfallFetch, type FetchOpts } from './http';
import { kvGetMany, kvSetMany, kvGet, kvSet } from './cache';
import { noteLowPrice } from '../engine/budget';

/** Card database backed by Scryfall with an IndexedDB cache. */

const API = 'https://api.scryfall.com';
const mem = new Map<string, Card>(); // key: normalized name (full and front face)

export const norm = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');
/** For matching names loosely: no accents, punctuation or case ("Lim-Dûl's" -> "lim dul s"). */
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Scryfall name filter that ignores punctuation: "go shintai" -> name:go name:shintai. */
export const nameQuery = (q: string) => fold(q).split(' ').filter(Boolean).map((w) => `name:${w}`).join(' ');

export const frontFace = (name: string) => name.split(' // ')[0];

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Scryfall prices are strings ("0.25") or null. */
const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** Cached before prices were dated, or older than tuning.budget.priceMaxAgeDays: fetch again when online. */
export const isStale = (c: Card, now = Date.now()) =>
  !c.rarity || !c.fetchedAt || now - c.fetchedAt > tuning.budget.priceMaxAgeDays * 86400e3;

/** While a Pauper Commander deck is open, cards cached before PDH legality was stored are fetched again. */
let pauperLegality = false;
export const needPauperLegality = (on: boolean) => { pauperLegality = on; };

export function trimCard(c: any): Card {
  const faces: any[] = c.card_faces || [];
  const front = faces[0] || c;
  const typeLine: string = c.type_line || faces.map((f) => f.type_line).join(' // ');
  const frontType: string = front.type_line || typeLine;
  const backType: string = faces[1]?.type_line || '';
  const images: string[] = c.image_uris
    ? [c.image_uris.normal]
    : faces.map((f) => f.image_uris?.normal).filter(Boolean);
  const oracle = c.oracle_text ?? faces.map((f) => f.oracle_text || '').join('\n//\n');
  const isLand = /\bLand\b/.test(frontType);
  const usd = num(c.prices?.usd) ?? num(c.prices?.usd_foil) ?? num(c.prices?.usd_etched);
  const eur = num(c.prices?.eur) ?? num(c.prices?.eur_foil) ?? num(c.prices?.eur_etched);
  return {
    name: c.name,
    id: c.id,
    oracleId: c.oracle_id || front.oracle_id || c.id,
    manaCost: c.mana_cost ?? front.mana_cost ?? '',
    mv: c.cmc ?? 0,
    typeLine,
    oracle,
    colors: (c.colors || front.colors || []) as Color[],
    identity: (c.color_identity || []) as Color[],
    images,
    priceUsd: usd,
    priceEur: eur,
    fetchedAt: Date.now(),
    edhrecRank: c.edhrec_rank ?? null,
    gameChanger: !!c.game_changer,
    keywords: c.keywords || [],
    isLand,
    isMdfcLand: c.layout === 'modal_dfc' && !isLand && /\bLand\b/.test(backType),
    producedMana: c.produced_mana || [],
    legalCommander: c.legalities?.commander === 'legal',
    legalPauper: c.legalities ? c.legalities.paupercommander === 'legal' : undefined,
    layout: c.layout || undefined,
    scryfallUri: c.scryfall_uri || '',
    rarity: c.rarity || undefined,
    set: c.set || undefined,
    setName: c.set_name || undefined,
    flavorText: c.flavor_text ?? (faces.map((f) => f.flavor_text || '').join(' ').trim() || undefined),
    artist: c.artist ?? front.artist ?? undefined,
    power: c.power ?? front.power ?? undefined,
    toughness: c.toughness ?? front.toughness ?? undefined,
  };
}


/* ---------- playable cards ---------- */

/**
 * Scryfall objects that aren't cards you can put in a deck: sticker sheets, Attractions, tokens,
 * emblems, art series, oversized and Un (acorn) printings, planes, schemes, dungeons...
 * They never enter the app's card pool (getCards, search, randomCard, autocomplete drop them).
 */
const JUNK_LAYOUTS = new Set(['token', 'double_faced_token', 'emblem', 'art_series', 'vanguard', 'planar', 'scheme', 'augment', 'host']);
const JUNK_TYPES = /\b(Stickers?|Attraction|Contraption|Token|Emblem|Dungeon|Plane|Phenomenon|Scheme|Vanguard|Conspiracy)\b|^Card\b/;

/** Not a real deck card (works on raw Scryfall JSON and on trimmed cards, including old cached ones). */
export function isJunk(c: { layout?: string; typeLine?: string; type_line?: string; set_type?: string; security_stamp?: string; oversized?: boolean; border_color?: string }): boolean {
  if (c.layout && JUNK_LAYOUTS.has(c.layout)) return true;
  if (JUNK_TYPES.test(c.typeLine ?? c.type_line ?? '')) return true;
  if (c.set_type === 'token' || c.set_type === 'minigame') return true;
  if (c.security_stamp === 'acorn' || c.oversized || c.border_color === 'silver') return true;
  return false;
}

/** The one rule for what may ever be shown or suggested: a real card that's legal in Commander. */
export function isPlayable(c: Card): boolean {
  return !isJunk(c) && c.legalCommander;
}

/** Names seen to be junk, so autocomplete can drop them too. */
const junkNames = new Set<string>();
/** Trim raw Scryfall cards, dropping the ones that aren't real deck cards. */
function trimReal(raw: any[]): Card[] {
  const out: Card[] = [];
  for (const r of raw) {
    if (isJunk(r)) { junkNames.add(norm(r.name || '')); continue; }
    out.push(trimCard(r));
  }
  return out;
}

function remember(cards: Card[]) {
  for (const c of cards) {
    if (isJunk(c)) { junkNames.add(norm(c.name)); continue; } // e.g. cached before this filter existed
    mem.set(norm(c.name), c);
    mem.set(norm(frontFace(c.name)), c);
    if (c.lowPriceAt) noteLowPrice(c);
  }
}

export function cached(name: string): Card | undefined {
  return mem.get(norm(name));
}

/** Seed cards (used by tests and the offline fixtures). */
export function seedCards(cards: Card[]) {
  remember(cards);
}

/** Fetch many cards by name. Missing names are simply absent from the result. */
export async function getCards(names: string[], opts: FetchOpts = {}): Promise<Map<string, Card>> {
  const out = new Map<string, Card>();
  const want = [...new Set(names.map(norm))];
  let missing = want.filter((n) => !mem.has(n));
  if (missing.length) {
    const fromDb = (await kvGetMany<Card>('cards', missing)).filter(Boolean) as Card[];
    remember(fromDb);
    // Cards cached before printing details existed, or whose prices are over a week old, are fetched
    // again; if that fails (offline) the cached copy is still used.
    const stale = new Set(fromDb.filter((c) => isStale(c) || (pauperLegality && c.legalPauper === undefined)).map((c) => norm(c.name)));
    missing = missing.filter((n) => (!mem.has(n) && !junkNames.has(n)) || stale.has(n)); // known junk isn't fetched again
  }
  for (let i = 0; i < missing.length; i += 75) {
    const batch = missing.slice(i, i + 75);
    try {
      const res = await scryfallFetch(API + '/cards/collection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifiers: batch.map((name) => ({ name })) }),
      }, opts);
      if (!res.ok) continue;
      const json = await res.json();
      const cards = trimReal(json.data || []);
      remember(cards);
      await kvSetMany('cards', cards.flatMap((c) => [[norm(c.name), c], [norm(frontFace(c.name)), c]] as [string, Card][]));
    } catch {
      /* offline: skip */
    }
  }
  for (const n of want) {
    const c = mem.get(n);
    if (c) out.set(n, c);
  }
  return out;
}

export async function getCard(name: string): Promise<Card | undefined> {
  return (await getCards([name])).get(norm(name));
}

/**
 * Every card is priced at its cheapest paper printing (what budget lists and players go by), not
 * the default printing Scryfall returns by name, which is often a newer, pricier reprint or a
 * digital-only one with no price (Goblin Chirurgeon's Masters Edition). Batched exact-name
 * searches with game:paper prefer:usd-low (or eur-low) find it; only the price is taken, so art and
 * printing details stay as they were. Looked up again after tuning.budget.priceMaxAgeDays.
 * Returns how many cards got cheaper.
 */
export async function refreshLowPrices(names: string[], cur: Currency = 'usd', now = Date.now()): Promise<number> {
  const maxAge = tuning.budget.priceMaxAgeDays * 86400e3;
  const seen = new Set<string>();
  const todo: Card[] = [];
  for (const n of names) {
    const c = mem.get(norm(n));
    if (!c || seen.has(c.name) || isBasic(c.name)) continue;
    seen.add(c.name);
    if (c.lowPriceAt && c.lowPriceCur === cur && now - c.lowPriceAt < maxAge) continue;
    todo.push(c);
  }
  let cheaper = 0;
  const N = tuning.budget.lowPriceBatch;
  for (let i = 0; i < todo.length; i += N) {
    const batch = todo.slice(i, i + N);
    const q = `(${batch.map((c) => `!"${frontFace(c.name).replace(/"/g, '')}"`).join(' or ')}) game:paper prefer:${cur}-low`;
    let url: string | null = `${API}/cards/search?unique=cards&q=${encodeURIComponent(q)}`;
    const updated: Card[] = [];
    let answered = true;
    try {
      while (url) {
        const res = await scryfallFetch(url, undefined, { background: true }); // prices fill in behind whatever's on screen
        if (!res.ok) { answered = res.status === 404; break; } // 404 = none matched; anything else: try again next time
        const json: any = await res.json();
        for (const raw of json.data || []) {
          const c = mem.get(norm(raw.name)) || mem.get(norm(frontFace(raw.name)));
          if (!c || !batch.includes(c)) continue;
          const t = trimCard(raw);
          const low = cur === 'eur' ? t.priceEur : t.priceUsd;
          const key = cur === 'eur' ? 'priceEur' : 'priceUsd';
          const was = c[key] ?? null;
          const next = low != null && (was == null || low < was) ? low : was;
          if (next !== was) cheaper++;
          updated.push({ ...c, [key]: next, lowPriceAt: now, lowPriceCur: cur });
        }
        url = json.has_more ? json.next_page : null;
      }
    } catch {
      continue; // offline: keep default-printing prices
    }
    // Names Scryfall didn't return still count as looked up, so they aren't asked about on every open.
    if (answered) for (const c of batch) if (!updated.some((u) => u.name === c.name)) updated.push({ ...c, lowPriceAt: now, lowPriceCur: cur });
    remember(updated);
    if (updated.length) await kvSetMany('cards', updated.flatMap((c) => [[norm(c.name), c], [norm(frontFace(c.name)), c]] as [string, Card][]));
  }
  return cheaper;
}

/** Run a Scryfall search; returns up to `pages` pages of trimmed cards. Cached for a day. */
export async function search(query: string, pages = 1, order = 'edhrec', opts: FetchOpts = {}): Promise<Card[]> {
  const key = `search:${order}:${pages}:${query}`;
  const hit = await kvGet<{ at: number; names: string[] }>('meta', key);
  if (hit && Date.now() - hit.at < 86400e3) {
    const m = await getCards(hit.names, opts);
    return hit.names.map((n) => m.get(norm(n))).filter(Boolean) as Card[];
  }
  const out: Card[] = [];
  let url: string | null = `${API}/cards/search?order=${order}&q=${encodeURIComponent(query)}`;
  let complete = true; // false when a page failed: don't cache a partial answer for a day
  for (let p = 0; p < pages && url; p++) {
    try {
      const res = await scryfallFetch(url, undefined, opts);
      if (!res.ok) { if (res.status !== 404) complete = false; break; } // 404 = no matches
      const json: any = await res.json();
      out.push(...trimReal(json.data || []));
      url = json.has_more ? json.next_page : null;
    } catch {
      complete = false;
      break;
    }
  }
  remember(out);
  if (out.length) await kvSetMany('cards', out.map((c) => [norm(c.name), c] as [string, Card]));
  if (complete) {
    await kvSet('meta', key, { at: Date.now(), names: out.map((c) => c.name) });
  }
  return out;
}

/** One random card matching a Scryfall query (not cached, on purpose). */
export async function randomCard(query: string): Promise<Card | undefined> {
  try {
    const res = await scryfallFetch(`${API}/cards/random?q=${encodeURIComponent(query)}`);
    if (!res.ok) return undefined;
    const raw = await res.json();
    if (isJunk(raw)) return undefined;
    const c = trimCard(raw);
    remember([c]);
    return c;
  } catch {
    return undefined;
  }
}

export async function autocomplete(q: string): Promise<string[]> {
  if (q.trim().length < 2) return [];
  let names: string[] = [];
  try {
    const res = await scryfallFetch(`${API}/cards/autocomplete?q=${encodeURIComponent(q)}`);
    if (res.ok) names = ((await res.json()).data || []) as string[];
  } catch { /* fall through */ }
  // "go shintai", "lim dul", "jotun": punctuation and accents trip autocomplete, so also match word by word.
  if ((names.length < 3 && fold(q).includes(' ')) || names.length === 0) {
    const more = (await search(nameQuery(q), 1, 'edhrec')).map((c) => c.name);
    names = [...new Set([...names, ...more])];
  }
  const f = fold(q);
  names = names.filter((n) => !junkNames.has(norm(n)) && !(mem.get(norm(n)) && isJunk(mem.get(norm(n))!)));
  return names.sort((a, b) => Number(!fold(a).startsWith(f)) - Number(!fold(b).startsWith(f))).slice(0, 20);
}

/* ---------- helpers on cards ---------- */

export const identityQuery = (ci: Color[]) => (ci.length ? ci.join('').toLowerCase() : 'c');

export function fitsIdentity(card: Card, ci: Color[]) {
  return card.identity.every((c) => ci.includes(c));
}

export function canBeCommander(c: Card) {
  return (/Legendary/.test(c.typeLine) && /Creature/.test(c.typeLine.split(' // ')[0])) ||
    /can be your commander/i.test(c.oracle) || /Background/.test(c.typeLine);
}

/**
 * What kind of second commander this card allows, if any, and a Scryfall query
 * for its legal matches. Covers Partner, Partner with X, Partner—<group>
 * (Survivors, Character select, …), Friends forever, Choose a Background and
 * Backgrounds themselves, and Doctor's companion and Time Lord Doctors.
 */
export function partnerKind(c: Card): null | { kind: string; query: string; label: string; name?: string } {
  const o = c.oracle;
  const pw = o.match(/Partner with ([^\n(]+)/);
  if (pw) return { kind: 'partnerWith', query: `!"${pw[1].trim()}"`, label: `Partner with ${pw[1].trim()}`, name: pw[1].trim() };
  const group = o.match(/Partner\s*[—-]\s*([^\n(]+)/);
  if (group) { const g = group[1].trim(); return { kind: 'partnerGroup', query: `o:"Partner—${g}"`, label: `Partner—${g}` }; }
  if (/\bPartner\b/.test(o) || c.keywords.includes('Partner')) return { kind: 'partner', query: 'keyword:partner -o:"partner with" -o:"partner—"', label: 'Partner' };
  if (/Friends forever/i.test(o)) return { kind: 'friends', query: 'o:"friends forever"', label: 'Friends forever' };
  if (/Choose a Background/i.test(o)) return { kind: 'background', query: 't:background', label: 'Background' };
  if (/\bBackground\b/.test(c.typeLine)) return { kind: 'chooser', query: 'o:"choose a background"', label: 'Chooses a Background' };
  if (/Doctor's companion/i.test(o)) return { kind: 'doctor', query: 't:"time lord" t:doctor', label: 'Doctor' };
  if (/Time Lord Doctor/.test(c.typeLine)) return { kind: 'companionOfDoctor', query: `o:"doctor's companion"`, label: "Doctor's companion" };
  return null;
}

export function isBasic(name: string) {
  return /^(Snow-Covered )?(Plains|Island|Swamp|Mountain|Forest|Wastes)$/.test(name);
}
