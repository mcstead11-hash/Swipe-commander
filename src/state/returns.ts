import { create } from 'zustand';
import { tuning } from '../config/tuning';
import type { Color, Currency, Deck, Settings } from '../data/types';
import { cached, getCards, norm, refreshLowPrices, searchChecked } from '../data/cards';
import { kvGetMany, kvSet } from '../data/cache';
import { priceHistory } from '../data/priceHistory';
import { priceOf } from '../engine/budget';
import { FIT_VERSION, freshFits, isFresh, newCardsQuery, otagThemes, pending, priceDrop, themeWeights, wantedCards, type PriceDrop, type ReturnsResult } from '../engine/returns';

/**
 * New cards that fit a deck, and cards you want that got cheaper (engine/returns.ts). Each deck's last
 * check is saved on this device ('meta' returns:<id>), so Home can show it right away; Home re-checks
 * the latest decks in the background, and Overview re-checks the open deck.
 */

const KEY = (id: string) => 'returns:' + id;
const DISMISSED = 'returns.dismissed';
const DISMISSED_MAX = 400;

interface ReturnsState {
  byDeck: Record<string, ReturnsResult>;
  dismissed: string[];
  dismiss: (keys: string[]) => void;
}

function readDismissed(): string[] {
  try { const v = JSON.parse(localStorage.getItem(DISMISSED) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}

export const useReturns = create<ReturnsState>((set, get) => ({
  byDeck: {},
  dismissed: readDismissed(),
  dismiss(keys) {
    const dismissed = [...new Set([...get().dismissed, ...keys])].slice(-DISMISSED_MAX);
    set({ dismissed });
    try { localStorage.setItem(DISMISSED, JSON.stringify(dismissed)); } catch { /* private mode */ }
  },
}));

const collectionOf = (s: Settings) => (s.collectionOn && s.collection.length ? s.collection : null);
const curOf = (s: Settings): Currency => (s.currency === 'eur' ? 'eur' : 'usd');

/** What to show for a deck right now (fresh cards not decided on since, drops on cards still wanted, nothing dismissed). */
export function usePending(deck: Deck | undefined, settings: Settings) {
  const r = useReturns((s) => (deck ? s.byDeck[deck.id] : undefined));
  const dismissed = useReturns((s) => s.dismissed);
  if (!deck) return { fresh: [], drops: [] as PriceDrop[] };
  return pending(deck, r, new Set(dismissed), collectionOf(settings), curOf(settings));
}

let loaded = false;
/** Saved results from earlier visits, so Home shows them before any network check. */
export async function loadSaved(decks: Deck[]): Promise<void> {
  if (loaded || !decks.length) return;
  loaded = true;
  try {
    const rows = await kvGetMany<ReturnsResult>('meta', decks.map((d) => KEY(d.id)));
    const byDeck = { ...useReturns.getState().byDeck };
    decks.forEach((d, i) => { const r = rows[i]; if (r && !byDeck[d.id]) byDeck[d.id] = r; });
    useReturns.setState({ byDeck });
  } catch { /* no storage: checks still run */ }
}

const running = new Map<string, Promise<void>>();

/** Checks one deck (unless it was checked within tuning.returns.checkHours). Never throws. */
export function checkDeck(deck: Deck, settings: Settings, force = false): Promise<void> {
  const prior = running.get(deck.id);
  if (prior) return prior;
  const p = run(deck, settings, force).catch(() => undefined).finally(() => running.delete(deck.id));
  running.set(deck.id, p);
  return p;
}

async function run(deck: Deck, settings: Settings, force: boolean): Promise<void> {
  const cur = curOf(settings);
  const old = useReturns.getState().byDeck[deck.id];
  if (!force && isFresh(old, cur)) return;
  const main = deck.cards.filter((c) => c.board === 'main');
  if (main.length < tuning.returns.minCards) return;
  const bg = { background: true };

  // New cards: one search for the deck's colors, one for its otag themes (their otags may not be known here yet).
  const cmdrs = await getCards([...deck.commanders, ...main.map((c) => c.name)], bg);
  const identity = [...new Set(deck.commanders.flatMap((n) => cmdrs.get(norm(n))?.identity || []))] as Color[];
  const weights = themeWeights(deck, cached);
  const q = newCardsQuery(identity, deck);
  const base = await searchChecked(q, tuning.returns.freshPages, 'edhrec', bg);
  const tags = otagThemes(weights);
  const hits = tags.length && base.ok && base.cards.length
    ? await searchChecked(`${q} (${tags.map((t) => `otag:${t}`).join(' or ')})`, 1, 'edhrec', bg)
    : { cards: [], ok: true };
  const freshOk = base.ok && hits.ok;
  const fresh = freshOk
    ? freshFits(deck, [...base.cards, ...hits.cards], weights, new Set(hits.cards.map((c) => norm(c.name))), (c) => priceOf(c, cur))
    : (old?.v ?? 1) >= FIT_VERSION ? old!.fresh : [];

  // Price drops on cards you want: price them (at most weekly) so the history has today's price, then compare.
  const wanted = wantedCards(deck, collectionOf(settings));
  const drops: PriceDrop[] = [];
  if (wanted.length) {
    await getCards(wanted.map((w) => w.name), bg);
    await refreshLowPrices(wanted.map((w) => w.name), cur).catch(() => 0);
    const rows = await Promise.all(wanted.map((w) => priceHistory(w.name)));
    wanted.forEach((w, i) => { const d = priceDrop(rows[i], cur); if (d) drops.push({ name: w.name, board: w.board, ...d }); });
    drops.sort((a, b) => (b.was - b.now) - (a.was - a.now));
  }

  const result: ReturnsResult = { at: freshOk ? Date.now() : old?.at ?? 0, cur, fresh, drops, v: freshOk ? FIT_VERSION : old?.v };
  useReturns.setState({ byDeck: { ...useReturns.getState().byDeck, [deck.id]: result } });
  try { await kvSet('meta', KEY(deck.id), result); } catch { /* storage full: shown this visit only */ }
}

let homeRun: Promise<void> | null = null;
/** Home: the most recently changed decks, one after another, in the background. */
export function checkHome(decks: Deck[], settings: Settings): Promise<void> {
  if (homeRun) return homeRun;
  const recent = [...decks].sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)).slice(0, tuning.returns.homeDecks);
  homeRun = (async () => {
    await loadSaved(decks);
    for (const d of recent) await checkDeck(d, settings);
  })().finally(() => { homeRun = null; });
  return homeRun;
}
