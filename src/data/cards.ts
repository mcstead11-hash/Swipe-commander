import type { Card, Color, Currency, Printing } from './types';
import { tuning } from '../config/tuning';
import { scryfallFetch, type FetchOpts } from './http';
import { kvGetMany, kvSetMany, kvGet, kvSet } from './cache';
import { fromServerCache } from './serverCache';
import { noteLowPrice } from '../engine/budget';
import { gameChangerFlag } from '../engine/gameChangers';
import { shownPick } from './printings';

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

/** Cached before prices were dated, older than tuning.budget.priceMaxAgeDays, or not known to be a paper printing: fetch again when online. */
export const isStale = (c: Card, now = Date.now()) =>
  !c.rarity || c.digital !== false || !c.fetchedAt || now - c.fetchedAt > tuning.budget.priceMaxAgeDays * 86400e3;

/**
 * While a Pauper Commander deck is open: cards cached before PDH legality was stored are fetched
 * again, and cards show their PDH printing (shown()): commons for the 99, uncommons for commanders.
 */
let pauperLegality = false;
let pauperCommanders = new Set<string>();
export const needPauperLegality = (on: boolean, commanders: string[] = []) => {
  pauperLegality = on;
  pauperCommanders = new Set(commanders.map(norm));
};
/** Is the open deck a Pauper Commander deck (cards show their PDH printing)? */
export const pauperView = () => pauperLegality;

/** The printing a Pauper Commander player would own: a common one in the 99, an uncommon one for a commander. */
export function pdhPrintOf(c: Card, asCommander = pauperCommanders.has(norm(c.name))): Printing | null | undefined {
  return asCommander ? c.pdhCmdrPrint : c.pdhPrint;
}
export function withPrint(c: Card, p: Printing | null | undefined): Card {
  if (!p) return c;
  return { ...c, id: p.id, images: p.images.length ? p.images : c.images, set: p.set, setName: p.setName, rarity: p.rarity,
    artist: p.artist ?? c.artist, flavorText: p.flavorText ?? c.flavorText, scryfallUri: p.scryfallUri || c.scryfallUri,
    priceUsd: p.priceUsd, priceEur: p.priceEur ?? null };
}
/**
 * "No such printing" answers saved before 2026-12-12 can be wrong (a lookup raced a cache refresh and
 * dropped matches, e.g. Boros Signet), so they're asked again; newer ones are kept a day.
 */
const PDH_NONE_TRUSTED_FROM = Date.UTC(2026, 11, 12, 16);
function pdhPrintFresh(c: Card, asCmdr: boolean, now = Date.now()): boolean {
  const at = asCmdr ? c.pdhCmdrPrintAt : c.pdhPrintAt;
  const p = asCmdr ? c.pdhCmdrPrint : c.pdhPrint;
  if (!at) return false;
  if (!p) return at >= PDH_NONE_TRUSTED_FROM && now - at < 86400e3;
  return now - at < tuning.budget.priceMaxAgeDays * 86400e3;
}

/** Has this card's PDH printing been looked up (or does it not need one)? */
export function pdhPrintKnown(c: Card): boolean {
  if (isBasic(c.name)) return true;
  const latest = mem.get(norm(c.name)) || c;
  return pdhPrintFresh(latest, pauperCommanders.has(norm(c.name)));
}

/**
 * Scryfall's default printing of a few cards in a hundred exists only on Arena or Magic Online, which
 * redraw the card (Matt 2027-01-01: Pyrogoyf). Every search asks for paper printings, and among those the
 * plain one rather than an extended-art or foil-only version. A query's own game: or prefer: wins.
 */
export function paperQuery(q: string): string {
  const add = [!/\bgame:/i.test(q) && 'game:paper', !/\bprefer:/i.test(q) && 'prefer:default'].filter(Boolean).join(' ');
  if (!add) return q;
  return `${/\bor\b/i.test(q) ? `(${q})` : q} ${add}`; // "a or b game:paper" would only ask it of b
}

/** The card as it should look right now: the printing you chose in the deck on screen, its PDH printing while a Pauper Commander deck is open, else as is. */
export function shown(c: Card): Card {
  const pick = shownPick(c.name);
  if (pick) return withPrint(c, pick);
  if (c.digital !== false) { // a feed card picked up before its paper printing was found
    const newest = mem.get(norm(c.name));
    if (newest?.digital === false) c = newest;
  }
  if (!pauperLegality) return c;
  const latest = mem.get(norm(c.name)) || c; // feed cards may be older copies, from before the printing was found
  return withPrint(c, pdhPrintOf(latest));
}

export const printOf = (t: Card, number?: string): Printing => ({
  id: t.id, images: t.images, set: t.set || '', setName: t.setName, number, rarity: t.rarity || '', artist: t.artist,
  flavorText: t.flavorText, scryfallUri: t.scryfallUri, priceUsd: t.priceUsd, priceEur: t.priceEur ?? null,
});

/**
 * Finds each card's PDH printing: the cheapest paper printing at common (or at uncommon for
 * commanders), with batched exact-name searches like refreshLowPrices. Kept for
 * tuning.budget.priceMaxAgeDays. Cards with no such paper printing (an MTGO-only common) keep their
 * default printing. Returns how many cards changed.
 */
export async function refreshPdhPrints(names: string[], commanders: string[] = [], cur: Currency = 'usd', now = Date.now(), onBatch?: () => void, fetchOpts: FetchOpts = { background: true }): Promise<number> {
  const cmdrs = new Set(commanders.map(norm));
  let changed = 0;
  for (const asCmdr of [true, false]) {
    const seen = new Set<string>();
    const todo: Card[] = [];
    for (const n of asCmdr ? commanders : names) {
      const c = mem.get(norm(n));
      if (!c || seen.has(c.name) || isBasic(c.name) || (!asCmdr && cmdrs.has(norm(c.name)))) continue;
      seen.add(c.name);
      if (pdhPrintFresh(c, asCmdr, now)) continue;
      todo.push(c);
    }
    const N = tuning.budget.lowPriceBatch;
    for (let i = 0; i < todo.length; i += N) {
      const batch = todo.slice(i, i + N);
      const q = `(${batch.map((c) => `!"${frontFace(c.name).replace(/"/g, '')}"`).join(' or ')}) r:${asCmdr ? 'uncommon' : 'common'} game:paper prefer:${cur}-low`;
      let url: string | null = `${API}/cards/search?unique=cards&q=${encodeURIComponent(q)}`;
      const found = new Map<string, Printing>();
      const byName = new Map(batch.flatMap((c) => [[norm(c.name), c], [norm(frontFace(c.name)), c]] as [string, Card][]));
      let answered = true;
      try {
        while (url) {
          const res = await scryfallFetch(url, undefined, fetchOpts);
          if (!res.ok) { answered = res.status === 404; break; }
          const json: any = await res.json();
          for (const raw of json.data || []) {
            // Matched by name: the cached card may have been replaced by a fresher copy while this search ran.
            const c = byName.get(norm(raw.name)) || byName.get(norm(frontFace(raw.name)));
            if (c) found.set(c.name, printOf(trimCard(raw), raw.collector_number));
          }
          url = json.has_more ? json.next_page : null;
        }
      } catch {
        continue; // offline: try again next time
      }
      if (!answered) continue;
      const updated = batch.map((old) => {
        const c = mem.get(norm(old.name)) || old; // write onto the newest copy, not the one the search started with
        const p = found.get(old.name) ?? null;
        const was = asCmdr ? c.pdhCmdrPrint : c.pdhPrint;
        if ((was?.id ?? null) !== (p?.id ?? null)) changed++;
        return asCmdr ? { ...c, pdhCmdrPrint: p, pdhCmdrPrintAt: now } : { ...c, pdhPrint: p, pdhPrintAt: now };
      });
      remember(updated);
      await kvSetMany('cards', updated.flatMap((c) => [[norm(c.name), c], [norm(frontFace(c.name)), c]] as [string, Card][]));
      if (found.size) onBatch?.(); // let the screen switch pictures as they arrive
    }
  }
  return changed;
}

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
    gameChanger: gameChangerFlag(c.name, !!c.game_changer),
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
    digital: c.digital === true || (Array.isArray(c.games) && !c.games.includes('paper')),
    released: c.reprint === false ? c.released_at || undefined : undefined,
  };
}


/* ---------- playable cards ---------- */

/**
 * Scryfall objects that aren't cards you can put in a deck: sticker sheets, Attractions, tokens,
 * emblems, art series, oversized and Un (acorn) printings, planes, schemes, dungeons, and the combined
 * back of a meld pair (Mishra, Lost to Phyrexia), which Scryfall lists as a legal card of its own.
 * They never enter the app's card pool (getCards, search, randomCard, autocomplete drop them).
 */
const JUNK_LAYOUTS = new Set(['token', 'double_faced_token', 'emblem', 'art_series', 'vanguard', 'planar', 'scheme', 'augment', 'host']);
const JUNK_TYPES = /\b(Stickers?|Attraction|Contraption|Token|Emblem|Dungeon|Plane|Phenomenon|Scheme|Vanguard|Conspiracy)\b|^Card\b/;

/**
 * What two meld cards turn into. Scryfall gives it the same layout as its two halves, which are real cards, but it has
 * no mana cost and isn't a land. Cards cached before layouts were stored: only a meld result has a mana value without a cost.
 */
function isMeldResult(c: { layout?: string; typeLine?: string; type_line?: string; manaCost?: string; mana_cost?: string; mv?: number }): boolean {
  if ((c.manaCost ?? c.mana_cost) || /\bLand\b/.test(c.typeLine ?? c.type_line ?? '')) return false;
  return c.layout ? c.layout === 'meld' : c.manaCost === '' && (c.mv ?? 0) > 0;
}

/** Not a real deck card (works on raw Scryfall JSON and on trimmed cards, including old cached ones). */
export function isJunk(c: { layout?: string; typeLine?: string; type_line?: string; set_type?: string; security_stamp?: string; oversized?: boolean; border_color?: string; manaCost?: string; mana_cost?: string; mv?: number }): boolean {
  if (isMeldResult(c)) return true;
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
/** Looked up and found not to be a deck card, for flagging one that's already in a deck. */
export const knownJunk = (name: string) => junkNames.has(norm(name)) && !mem.has(norm(name));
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
    // A fresh fetch keeps the PDH printings already found (they're looked up separately).
    const prev = mem.get(norm(c.name));
    if (prev && c.pdhPrintAt === undefined && prev.pdhPrintAt !== undefined) { c.pdhPrint = prev.pdhPrint; c.pdhPrintAt = prev.pdhPrintAt; }
    if (prev && c.pdhCmdrPrintAt === undefined && prev.pdhCmdrPrintAt !== undefined) { c.pdhCmdrPrint = prev.pdhCmdrPrint; c.pdhCmdrPrintAt = prev.pdhCmdrPrintAt; }
    // Searches and collection lookups return the default printing: keep the cheapest-printing price
    // already found, or every later fetch of the card wipes it from the cache and it's looked up again.
    if (prev?.lowPriceAt && c.lowPriceAt === undefined) {
      const key = prev.lowPriceCur === 'eur' ? 'priceEur' : 'priceUsd';
      const low = prev[key];
      if (low != null && (c[key] == null || low < c[key]!)) c[key] = low;
      c.lowPriceAt = prev.lowPriceAt;
      c.lowPriceCur = prev.lowPriceCur;
    }
    c.gameChanger = gameChangerFlag(c.name, !!c.gameChanger); // saved cards pick up list changes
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

const unpriced = (c: Card) => c.priceUsd == null && c.priceEur == null;

/** Fetch many cards by name. Missing names are simply absent from the result. */
export async function getCards(names: string[], opts: FetchOpts = {}): Promise<Map<string, Card>> {
  const out = new Map<string, Card>();
  const want = [...new Set(names.map(norm))];
  let missing = want.filter((n) => !mem.has(n));
  if (missing.length) {
    const fromDb = (await kvGetMany<Card>('cards', missing)).filter(Boolean) as Card[];
    remember(fromDb);
    // Cards cached before printing details existed (or PDH legality, in a Pauper deck) are fetched again
    // before use. Ones that are only over a week old are used as they are and refreshed in the
    // background, so reopening a deck after a week doesn't wait on re-downloading its whole pool.
    // If a fetch fails (offline) the cached copy is still used.
    // So are ones with no price that may be an Arena or Magic Online printing: budget checks need the real one.
    const incomplete = new Set(fromDb.filter((c) => !c.rarity || (c.digital === undefined && unpriced(c)) || (pauperLegality && c.legalPauper === undefined)).map((c) => norm(c.name)));
    const old = fromDb.filter((c) => !incomplete.has(norm(c.name)) && isStale(c)).map((c) => norm(c.name));
    if (old.length) refreshLater(old);
    missing = missing.filter((n) => (!mem.has(n) && !junkNames.has(n)) || incomplete.has(n)); // known junk isn't fetched again
  }
  await fetchCollection(missing, opts);
  for (const n of want) {
    const c = mem.get(n);
    if (c) out.set(n, c);
  }
  return out;
}

/** Week-old cards waiting for a background refresh, and ones already refreshed (or asked for) this session. */
const refreshQueue = new Set<string>();
const refreshed = new Set<string>();
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
function refreshLater(names: string[]) {
  for (const n of names) if (!refreshed.has(n)) { refreshed.add(n); refreshQueue.add(n); }
  if (!refreshQueue.size || refreshTimer) return;
  // Gather a moment's worth of names so they go out in full batches of 75.
  refreshTimer = setTimeout(() => {
    refreshTimer = undefined;
    const batch = [...refreshQueue];
    refreshQueue.clear();
    fetchCollection(batch, { background: true }).catch(() => undefined);
  }, 50);
}

/** Fetch cards by (normalized) name from Scryfall's collection endpoint, 75 at a time, and remember them. */
async function fetchCollection(missing: string[], opts: FetchOpts) {
  // Two-sided cards are asked for by their front: Scryfall answers "not found" to "Front // Back" here
  // (checked live 2026-12-31), and remember() files the card under both names.
  const names = [...new Set(missing.map(frontFace))];
  // All batches are queued at once: the Scryfall queue paces their starts, and their slow replies overlap.
  const batches: string[][] = [];
  for (let i = 0; i < names.length; i += 75) batches.push(names.slice(i, i + 75));
  const digital: string[] = [];
  await Promise.all(batches.map(async (batch) => {
    try {
      const res = await scryfallFetch(API + '/cards/collection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifiers: batch.map((name) => ({ name })) }),
      }, opts);
      if (!res.ok) return;
      const json = await res.json();
      const cards = trimReal(json.data || []);
      digital.push(...cards.filter((c) => c.digital).map((c) => c.name));
      await keep(cards);
    } catch {
      /* offline: skip */
    }
  }));
  await fetchPaper(digital, opts);
}

/**
 * remember(), for cards fresh from Scryfall. Their saved copies are read first if they aren't loaded yet:
 * otherwise a search right after the app starts wrote over a card's saved cheapest price with the default
 * printing's, or with none (Parallax Wave, Matt 2027-01-01).
 */
async function adopt(cards: Card[]) {
  const unread = [...new Set(cards.map((c) => norm(c.name)))].filter((n) => !mem.has(n));
  if (unread.length) remember((await kvGetMany<Card>('cards', unread)).filter(Boolean) as Card[]);
  remember(cards);
}

const keep = async (cards: Card[]) => {
  await adopt(cards);
  return kvSetMany('cards', cards.flatMap((c) => [[norm(c.name), c], [norm(frontFace(c.name)), c]] as [string, Card][]));
};

/**
 * The collection endpoint can't be asked for paper, so cards it answered with an Arena or Magic Online
 * printing are searched for again. If that fails they stay as they are, and isStale asks again next visit.
 */
async function fetchPaper(names: string[], opts: FetchOpts) {
  const N = tuning.budget.lowPriceBatch;
  const batches: string[][] = [];
  for (let i = 0; i < names.length; i += N) batches.push(names.slice(i, i + N));
  await Promise.all(batches.map(async (batch) => {
    try {
      const want = new Set(batch);
      const q = paperQuery(batch.map((n) => `!"${frontFace(n).replace(/"/g, '')}"`).join(' or '));
      const res = await scryfallFetch(`${API}/cards/search?unique=cards&q=${encodeURIComponent(q)}`, undefined, opts);
      if (!res.ok) return;
      await keep(trimReal((await res.json()).data || []).filter((c) => want.has(c.name) && !c.digital));
    } catch {
      /* offline: skip */
    }
  }));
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
 * Cards still without any price get the last one this device saved, and are asked about again after a day.
 * Returns how many cards' prices changed.
 */
export async function refreshLowPrices(names: string[], cur: Currency = 'usd', now = Date.now(), fetchOpts: FetchOpts = { background: true }): Promise<number> {
  const maxAge = tuning.budget.priceMaxAgeDays * 86400e3;
  const seen = new Set<string>();
  const todo: Card[] = [];
  for (const n of names) {
    const c = mem.get(norm(n));
    if (!c || seen.has(c.name) || isBasic(c.name)) continue;
    seen.add(c.name);
    if (c.lowPriceAt && c.lowPriceCur === cur && now - c.lowPriceAt < (unpriced(c) ? 86400e3 : maxAge)) continue;
    todo.push(c);
  }
  let cheaper = 0;
  const N = tuning.budget.lowPriceBatch;
  for (let i = 0; i < todo.length; i += N) {
    const batch = todo.slice(i, i + N);
    const q = `(${batch.map((c) => `!"${frontFace(c.name).replace(/"/g, '')}"`).join(' or ')}) game:paper prefer:${cur}-low`;
    let url: string | null = `${API}/cards/search?unique=cards&q=${encodeURIComponent(q)}`;
    const updated: Card[] = [];
    // Matched by name: the cached card may be replaced by a fresher copy (a feed search) while this runs.
    const byName = new Map(batch.flatMap((c) => [[norm(c.name), c], [norm(frontFace(c.name)), c]] as [string, Card][]));
    const newest = (old: Card) => mem.get(norm(old.name)) || old;
    let answered = true;
    try {
      while (url) {
        const res = await scryfallFetch(url, undefined, fetchOpts); // in the background unless asked: prices fill in behind whatever's on screen
        if (!res.ok) { answered = res.status === 404; break; } // 404 = none matched; anything else: try again next time
        const json: any = await res.json();
        for (const raw of json.data || []) {
          const old = byName.get(norm(raw.name)) || byName.get(norm(frontFace(raw.name)));
          if (!old || updated.some((u) => u.name === old.name)) continue;
          const c = newest(old);
          const t = trimCard(raw);
          const low = cur === 'eur' ? t.priceEur : t.priceUsd;
          const key = cur === 'eur' ? 'priceEur' : 'priceUsd';
          const was = c[key] ?? null;
          // Against a default-printing price, only ever lower it. A price from an earlier lookup is
          // replaced outright, so a cheapest printing that has gone up is followed up too.
          const relook = c.lowPriceAt !== undefined && c.lowPriceCur === cur;
          const next = low != null && (relook || was == null || low < was) ? low : was;
          if (next !== was) cheaper++;
          updated.push({ ...c, [key]: next, lowPriceAt: now, lowPriceCur: cur });
        }
        url = json.has_more ? json.next_page : null;
      }
    } catch {
      continue; // offline: keep default-printing prices
    }
    // Names Scryfall didn't return still count as looked up, so they aren't asked about on every open.
    if (answered) for (const c of batch) if (!updated.some((u) => u.name === c.name)) updated.push({ ...newest(c), lowPriceAt: now, lowPriceCur: cur });
    const blank = updated.filter(unpriced);
    if (blank.length) {
      const { priceHistory } = await import('./priceHistory');
      await Promise.all(blank.map(async (c) => {
        const last = (await priceHistory(c.name)).pop();
        if (last) { [, c.priceUsd, c.priceEur] = last; cheaper++; }
      }));
    }
    remember(updated);
    if (updated.length) await kvSetMany('cards', updated.flatMap((c) => [[norm(c.name), c], [norm(frontFace(c.name)), c]] as [string, Card][]));
    if (updated.length) void import('./priceHistory').then((m) => m.recordPrices(updated.filter((c) => c.lowPriceAt === now), now)).catch(() => undefined);
  }
  return cheaper;
}

/** Run a Scryfall search; returns up to `pages` pages of trimmed cards. Cached for a day. */
export async function search(query: string, pages = 1, order = 'edhrec', opts: FetchOpts = {}): Promise<Card[]> {
  return (await searchChecked(query, pages, order, opts)).cards;
}

/** search(), plus whether Scryfall actually answered (false = offline, busy or refused: "nothing found" can't be trusted).
 *  `dropped`: it found a text pattern too complex and searched without it, so the cards don't answer the query. */
export async function searchChecked(query: string, pages = 1, order = 'edhrec', opts: FetchOpts = {}): Promise<{ cards: Card[]; ok: boolean; dropped?: boolean }> {
  const key = `search:${order}:${pages}:${query}`;
  const hit = await kvGet<{ at: number; names: string[] }>('meta', key);
  const age = hit ? Date.now() - hit.at : Infinity;
  // Fresh for a day. Up to tuning.network.searchStaleDays old, the saved answer is used right away and
  // asked again in the background, so a deck opened the next day doesn't wait on dozens of searches.
  if (hit && age < tuning.network.searchStaleDays * 86400e3) {
    if (age >= 86400e3) revalidate(key, () => fetchSearch(key, query, pages, order, { background: true }));
    const m = await getCards(hit.names, opts);
    return { cards: hit.names.map((n) => m.get(norm(n))).filter(Boolean) as Card[], ok: true };
  }
  return fetchSearch(key, query, pages, order, opts, hit?.names);
}

/** Background refreshes already asked for this session (each runs once). */
const revalidating = new Set<string>();
function revalidate(key: string, run: () => Promise<unknown>) {
  if (revalidating.has(key)) return;
  revalidating.add(key);
  run().catch(() => undefined).finally(() => { /* stays in the set: once per session is enough */ });
}

async function fetchSearch(key: string, query: string, pages: number, order: string, opts: FetchOpts, stale?: string[]): Promise<{ cards: Card[]; ok: boolean; dropped?: boolean }> {
  const out: Card[] = [];
  let url: string | null = `${API}/cards/search?order=${order}&q=${encodeURIComponent(paperQuery(query))}`;
  let complete = true; // false when a page failed: don't cache a partial answer for a day
  for (let p = 0; p < pages && url; p++) {
    try {
      const res = await scryfallFetch(url, undefined, opts);
      if (!res.ok) { if (res.status !== 404) complete = false; break; } // 404 = no matches
      const json: any = await res.json();
      if ((json.warnings || []).some((w: string) => /too complex/i.test(w))) return { cards: [], ok: true, dropped: true };
      out.push(...trimReal(json.data || []));
      url = json.has_more ? json.next_page : null;
    } catch {
      complete = false;
      break;
    }
  }
  // Scryfall didn't answer at all: an older saved answer beats nothing, then our server's copy (data/serverCache.ts).
  // Background refreshes skip this: they only exist to replace an answer the screen already has.
  if (!complete && !out.length && !opts.background) {
    const fallback = await searchFallback(query, pages, order, stale, opts);
    if (fallback.length) return { cards: fallback, ok: false };
  }
  await adopt(out);
  if (out.length) await kvSetMany('cards', out.map((c) => [norm(c.name), c] as [string, Card]));
  if (complete) {
    await kvSet('meta', key, { at: Date.now(), names: out.map((c) => c.name) });
  }
  return { cards: out, ok: complete };
}

/** A failed search's stand-in: the saved answer however old, else the server copy of each page. */
async function searchFallback(query: string, pages: number, order: string, stale: string[] | undefined, opts: FetchOpts): Promise<Card[]> {
  if (stale?.length) {
    const m = await getCards(stale, opts);
    const cards = stale.map((n) => m.get(norm(n))).filter(Boolean) as Card[];
    if (cards.length) return cards;
  }
  const out: Card[] = [];
  let url: string | null = `${API}/cards/search?order=${order}&q=${encodeURIComponent(paperQuery(query))}`;
  for (let p = 0; p < pages && url; p++) {
    const json: any = await fromServerCache(url);
    if (!json?.data) break;
    out.push(...trimReal(json.data));
    url = json.has_more && typeof json.next_page === 'string' ? json.next_page : null;
  }
  await adopt(out);
  if (out.length) await kvSetMany('cards', out.map((c) => [norm(c.name), c] as [string, Card]));
  return out;
}

/** Search words that mean Scryfall syntax ("t:creature", "mv<=2", "o:\"draw a card\"", "-is:reprint"). */
const SYNTAX = /(^|\s)-?[a-z]+(:|<=|>=|!=|<|>|=)\S|(^|\s)!"|(^|\s)\(|\bor\b/i;
export const isSyntaxQuery = (q: string) => SYNTAX.test(q.trim());

/**
 * Add Card's advanced search: a Scryfall query as typed, plus `scope` (commander legal, the deck's
 * colors). Up to one page (175 cards), most played first. Bad syntax comes back as Scryfall's own words.
 */
export async function syntaxSearch(q: string, scope: string, page = 1, sort: { order?: string; dir?: string } = {}): Promise<{ cards: Card[]; total: number; more?: boolean; error?: string; warning?: string }> {
  const query = `(${q.trim()}) ${scope}`.trim();
  try {
    const res = await scryfallFetch(`${API}/cards/search?order=${sort.order || 'edhrec'}${sort.dir && sort.dir !== 'auto' ? `&dir=${sort.dir}` : ''}&q=${encodeURIComponent(paperQuery(query))}${page > 1 ? `&page=${page}` : ''}`);
    if (res.status === 404) return { cards: [], total: 0 };
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) return { cards: [], total: 0, error: json?.details || 'Scryfall couldn\'t read that search.' };
    const cards = trimReal(json.data || []);
    await adopt(cards);
    return { cards, total: json.total_cards ?? cards.length, more: !!json.has_more, warning: json.warnings?.[0] };
  } catch {
    return { cards: [], total: 0, error: 'Couldn\'t reach Scryfall. Try again in a moment.' };
  }
}

/**
 * Card picker search (commander, partner): cards matching a Scryfall filter whose names match what
 * was typed, word by word ("omnath locus" finds all four Omnath, Locus of ...). Names starting with
 * the typed text come first, then by popularity. If the filtered search comes back empty or fails,
 * falls back to name autocomplete checked on the device (`keep`), so a hiccup in the filtered
 * search never leaves the picker blank. ok = false: Scryfall couldn't be reached at all.
 */
export async function pickerSearch(q: string, filter: string, keep?: (c: Card) => boolean, limit = 6, opts: FetchOpts = {}): Promise<{ cards: Card[]; ok: boolean }> {
  const f = fold(q);
  if (f.length < 2) return { cards: [], ok: true };
  const first = await searchChecked(`${filter} ${nameQuery(q)}`, 1, 'edhrec', opts);
  let cards = first.cards.filter((c) => !isJunk(c));
  let ok = first.ok;
  if (!cards.length && keep) {
    const names = await autocomplete(q);
    const m = names.length ? await getCards(names.slice(0, 20), opts) : new Map<string, Card>();
    cards = names.map((n) => m.get(norm(n))).filter((c): c is Card => !!c && keep(c));
    ok = ok || names.length > 0 || cards.length > 0;
  }
  const starts = (c: Card) => (fold(c.name) === f || fold(frontFace(c.name)) === f ? 0 : fold(c.name).startsWith(f) ? 1 : 2);
  return { cards: cards.sort((a, b) => starts(a) - starts(b)).slice(0, limit), ok };
}

/** One random card matching a Scryfall query (not cached, on purpose). */
export async function randomCard(query: string): Promise<Card | undefined> {
  try {
    const res = await scryfallFetch(`${API}/cards/random?q=${encodeURIComponent(paperQuery(query))}`);
    if (!res.ok) return undefined;
    const raw = await res.json();
    if (isJunk(raw)) return undefined;
    const c = trimCard(raw);
    await adopt([c]);
    return c;
  } catch {
    return undefined;
  }
}

export async function autocomplete(q: string): Promise<string[]> {
  if (q.trim().length < 2) return [];
  let names: string[] = [];
  try {
    const res = await scryfallFetch(`${API}/cards/autocomplete?q=${encodeURIComponent(q)}`, undefined, { urgent: true });
    if (res.ok) names = ((await res.json()).data || []) as string[];
  } catch { /* fall through */ }
  // "go shintai", "lim dul", "jotun": punctuation and accents trip autocomplete, so also match word by word.
  if ((names.length < 3 && fold(q).includes(' ')) || names.length === 0) {
    const more = (await search(nameQuery(q), 1, 'edhrec')).map((c) => c.name);
    names = [...new Set([...names, ...more])];
  }
  // Scryfall suggests every name it knows, so the cards are looked up (most are cached) to tell which are real.
  names = names.slice(0, 20);
  if (names.length) await getCards(names, { urgent: true });
  const f = fold(q);
  names = names.filter((n) => !junkNames.has(norm(n)) && !(mem.get(norm(n)) && isJunk(mem.get(norm(n))!)));
  return names.sort((a, b) => Number(!fold(a).startsWith(f)) - Number(!fold(b).startsWith(f)));
}

/** The one card Scryfall thinks a misspelled name means ("smoldering tithe"), if it's sure. */
export async function guessCard(q: string): Promise<Card | undefined> {
  if (q.trim().length < 4) return undefined;
  try {
    const res = await scryfallFetch(`${API}/cards/named?fuzzy=${encodeURIComponent(q.trim())}`, undefined, { urgent: true });
    if (!res.ok) return undefined;
    const raw = await res.json();
    if (isJunk(raw)) return undefined;
    return (await getCards([raw.name], { urgent: true })).get(norm(raw.name));
  } catch {
    return undefined;
  }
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
