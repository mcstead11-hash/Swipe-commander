import type { Card, Deck } from './types';
import { tuning } from '../config/tuning';
import { frontFace, norm, trimCard } from './cards';
import { kvGetMany, kvSetMany } from './cache';
import { scryfallFetch } from './http';

/**
 * The tokens (and emblems) a deck's cards make, from Scryfall's related-cards list (`all_parts`).
 * Kept apart from data/cards.ts on purpose: tokens never enter the card pool, so they can't be swiped,
 * searched or added to a deck. Only the Deck tab's Tokens strip and Playtest read them.
 */

/** What one card brings: ids of the tokens it makes, and the loyalty or defense it enters with. */
interface CardParts { at: number; ids: string[]; start?: number }
export interface DeckToken { id: string; card: Card; makers: string[] }
export interface DeckTokens {
  tokens: DeckToken[];
  /** Starting loyalty (planeswalkers) or defense (battles), by card name. */
  start: Record<string, number>;
  /** False when Scryfall couldn't be reached for some of it. */
  ok: boolean;
}

const API = 'https://api.scryfall.com';
const partsMem = new Map<string, CardParts>();
const tokenMem = new Map<string, Card>();
const partsKey = (n: string) => 'tokens-of2:' + n; // 2: two-sided cards were saved as making nothing
const tokenKey = (id: string) => 'token:' + id;
const fresh = (p: CardParts | undefined, now: number) => !!p && now - p.at < tuning.tokens.maxAgeDays * 86400e3;

export const tokenCard = (id: string): Card | undefined => tokenMem.get(id);

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Reads one raw Scryfall card. Emblems are listed as "combo_piece", so those go by their type line. */
export function partsOf(raw: any, now = Date.now()): CardParts {
  const ids = ((raw.all_parts || []) as any[])
    .filter((p) => p.id !== raw.id && (p.component === 'token' || /^(Token|Emblem)\b/.test(p.type_line || '')))
    .map((p) => p.id as string);
  const n = Number(raw.loyalty ?? raw.defense ?? raw.card_faces?.[0]?.loyalty ?? raw.card_faces?.[0]?.defense);
  return { at: now, ids: [...new Set(ids)], ...(n > 0 ? { start: n } : {}) };
}

/** Scryfall's collection endpoint, 75 at a time. ok = every batch was answered. */
async function collection(identifiers: Record<string, string>[], background: boolean): Promise<{ data: any[]; ok: boolean }> {
  const batches: Record<string, string>[][] = [];
  for (let i = 0; i < identifiers.length; i += 75) batches.push(identifiers.slice(i, i + 75));
  let ok = true;
  const got = await Promise.all(batches.map(async (b) => {
    try {
      const res = await scryfallFetch(API + '/cards/collection', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifiers: b }),
      }, { background });
      if (res.ok) return ((await res.json()).data || []) as any[];
    } catch { /* offline */ }
    ok = false;
    return [];
  }));
  return { data: got.flat(), ok };
}

/** Tokens made by these cards. The same token from different sets counts once. */
export async function tokensFor(names: string[], { background = false, now = Date.now() } = {}): Promise<DeckTokens> {
  const want = [...new Set(names.map(norm))];
  let ok = true;

  const unread = want.filter((n) => !partsMem.has(n));
  (await kvGetMany<CardParts>('meta', unread.map(partsKey))).forEach((p, i) => { if (p) partsMem.set(unread[i], p); });
  const ask = want.filter((n) => !fresh(partsMem.get(n), now));
  if (ask.length) {
    const res = await collection([...new Set(ask.map(frontFace))].map((name) => ({ name })), background);
    ok = res.ok;
    const byName = new Map<string, any>();
    for (const raw of res.data) { byName.set(norm(raw.name), raw); byName.set(norm(frontFace(raw.name)), raw); }
    const save: [string, unknown][] = [];
    for (const n of ask) {
      const raw = byName.get(n) || byName.get(frontFace(n));
      if (!raw && !res.ok) continue; // not answered: keep the old copy, ask again next time
      const p = raw ? partsOf(raw, now) : { at: now, ids: [] };
      partsMem.set(n, p);
      save.push([partsKey(n), p]);
    }
    if (save.length) await kvSetMany('meta', save);
  }

  const ids = [...new Set(want.flatMap((n) => partsMem.get(n)?.ids ?? []))];
  const unseen = ids.filter((id) => !tokenMem.has(id));
  (await kvGetMany<Card>('meta', unseen.map(tokenKey))).forEach((c, i) => { if (c) tokenMem.set(unseen[i], c); });
  const missing = ids.filter((id) => !tokenMem.has(id));
  if (missing.length) {
    const res = await collection(missing.map((id) => ({ id })), background);
    ok = ok && res.ok;
    const cards = res.data.map(trimCard);
    for (const c of cards) tokenMem.set(c.id, c);
    if (cards.length) await kvSetMany('meta', cards.map((c) => [tokenKey(c.id), c] as [string, Card]));
  }

  const byToken = new Map<string, DeckToken>();
  const start: Record<string, number> = {};
  for (const name of new Set(names)) {
    const p = partsMem.get(norm(name));
    if (p?.start) start[name] = p.start;
    for (const id of p?.ids ?? []) {
      const card = tokenMem.get(id);
      if (!card) continue;
      const had = byToken.get(card.oracleId);
      if (!had) byToken.set(card.oracleId, { id, card, makers: [name] });
      else if (!had.makers.includes(name)) had.makers.push(name);
    }
  }
  const tokens = [...byToken.values()].sort((a, b) => b.makers.length - a.makers.length || a.card.name.localeCompare(b.card.name));
  return { tokens, start, ok };
}

/** The cards whose tokens count: commanders and the main deck. */
export const tokenMakers = (deck: Pick<Deck, 'cards' | 'commanders'>): string[] =>
  [...new Set([...deck.commanders, ...deck.cards.filter((c) => c.board === 'main').map((c) => c.name)])];
