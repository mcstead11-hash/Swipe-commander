import type { Card, Color } from './types';
import { scryfallFetch } from './http';
import { kvGetMany, kvSetMany, kvGet, kvSet } from './cache';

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
  const price = c.prices?.usd ?? c.prices?.usd_foil ?? c.prices?.usd_etched;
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
    priceUsd: price != null ? Number(price) : null,
    edhrecRank: c.edhrec_rank ?? null,
    gameChanger: !!c.game_changer,
    keywords: c.keywords || [],
    isLand,
    isMdfcLand: c.layout === 'modal_dfc' && !isLand && /\bLand\b/.test(backType),
    producedMana: c.produced_mana || [],
    legalCommander: c.legalities?.commander === 'legal',
    scryfallUri: c.scryfall_uri || '',
    rarity: c.rarity || undefined,
    set: c.set || undefined,
    setName: c.set_name || undefined,
    flavorText: c.flavor_text ?? (faces.map((f) => f.flavor_text || '').join(' ').trim() || undefined),
    artist: c.artist ?? front.artist ?? undefined,
  };
}

function remember(cards: Card[]) {
  for (const c of cards) {
    mem.set(norm(c.name), c);
    mem.set(norm(frontFace(c.name)), c);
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
export async function getCards(names: string[]): Promise<Map<string, Card>> {
  const out = new Map<string, Card>();
  const want = [...new Set(names.map(norm))];
  let missing = want.filter((n) => !mem.has(n));
  if (missing.length) {
    const fromDb = (await kvGetMany<Card>('cards', missing)).filter(Boolean) as Card[];
    remember(fromDb);
    // Cards cached before printing details (rarity, set, flavor, artist) existed are fetched again once;
    // if that fails (offline) the cached copy is still used.
    const stale = new Set(fromDb.filter((c) => !c.rarity).map((c) => norm(c.name)));
    missing = missing.filter((n) => !mem.has(n) || stale.has(n));
  }
  for (let i = 0; i < missing.length; i += 75) {
    const batch = missing.slice(i, i + 75);
    try {
      const res = await scryfallFetch(API + '/cards/collection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifiers: batch.map((name) => ({ name })) }),
      });
      if (!res.ok) continue;
      const json = await res.json();
      const cards = (json.data || []).map(trimCard) as Card[];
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

/** Run a Scryfall search; returns up to `pages` pages of trimmed cards. Cached for a day. */
export async function search(query: string, pages = 1, order = 'edhrec'): Promise<Card[]> {
  const key = `search:${order}:${pages}:${query}`;
  const hit = await kvGet<{ at: number; names: string[] }>('meta', key);
  if (hit && Date.now() - hit.at < 86400e3) {
    const m = await getCards(hit.names);
    return hit.names.map((n) => m.get(norm(n))).filter(Boolean) as Card[];
  }
  const out: Card[] = [];
  let url: string | null = `${API}/cards/search?order=${order}&q=${encodeURIComponent(query)}`;
  let complete = true; // false when a page failed: don't cache a partial answer for a day
  for (let p = 0; p < pages && url; p++) {
    try {
      const res = await scryfallFetch(url);
      if (!res.ok) { if (res.status !== 404) complete = false; break; } // 404 = no matches
      const json: any = await res.json();
      out.push(...(json.data || []).map(trimCard));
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
    const c = trimCard(await res.json());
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
