import { colorQuery } from './rulebreaker';
import { tuning } from '../config/tuning';
import type { Board, Card, Color, Currency, Deck } from '../data/types';
import type { PriceRow } from '../data/priceHistory';
import { bracketHides } from './power';
import { ruleHides } from './rules';
import { cached, isBasic, norm } from '../data/cards';
import { formatQuery } from './pauper';
import { companionQuery } from './companion';
import { featuresOf } from './roles';
import { excluded, isMechanic } from './score';
import type { DeckStats } from './stats';
import { isVisionTheme } from './direction';

/**
 * Reasons to come back (Matt 2026-12-14): new cards that fit a deck, and cards you want that got cheaper.
 * Pure parts here; the searches and saved results are in state/returns.ts.
 */

/** why: the deck's themes the card matches, strongest first (feature keys; older saved results have none). */
export interface FreshCard { name: string; setName?: string; points: number; why?: string[] }
export interface PriceDrop { name: string; board: Board; was: number; now: number; day: string }
/** v: how new cards were judged (FIT_VERSION); results from an older rule are checked again and their new cards not shown. */
export interface ReturnsResult { at: number; cur: Currency; fresh: FreshCard[]; drops: PriceDrop[]; v?: number }
/** 2 (2026-12-15): role tags (removal, ramp, cantrips) stopped counting as themes a deck leans on.
 *  3 (2026-12-23): keeps every fit (freshKeep), not just the first 12, so the queue doesn't end early. */
export const FIT_VERSION = 3;

const DAY = 86400e3;
export const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Scryfall search for cards first printed in the last tuning.returns.newDays days, in the deck's colors and format. */
export function newCardsQuery(identity: Color[], deck: Pick<Deck, 'format' | 'companion'> & Partial<Pick<Deck, 'commanders' | 'cards' | 'ruleColor'>>, now = Date.now()): string {
  const since = dayOf(now - tuning.returns.newDays * DAY);
  return `${colorQuery(identity, deck)} ${formatQuery(deck)} game:paper -is:reprint -t:basic date>=${since}${companionQuery(deck.companion)}`;
}

/**
 * What the deck is about, as theme points: chosen vision themes and goal mechanics are 2 (starred 3),
 * a theme its own cards lean on is 1. Off themes count for nothing. A lean only counts when it's a real
 * deck direction (isVisionTheme): every deck has a few removal spells, mana rocks and cantrips, and those
 * tags made any new removal or ramp spell "fit" (Matt 2026-12-15: two decks showed the 12-card cap).
 */
export function themeWeights(deck: Deck, lookup: (n: string) => Card | undefined): Map<string, number> {
  const w = new Map<string, number>();
  const v = deck.vision;
  const off = new Set(v?.offThemes ?? []);
  const put = (f: string, n: number) => { if (!off.has(f) && isMechanic(f)) w.set(f, Math.max(w.get(f) ?? 0, n)); };
  for (const f of v?.features ?? []) put(f, 2);
  for (const f of v?.goalFeatures ?? []) put(f, 2);
  for (const f of v?.starred ?? []) put(f, 3);
  const main = deck.cards.filter((c) => c.board === 'main');
  const counts = new Map<string, number>();
  for (const dc of main) {
    const c = lookup(dc.name);
    if (!c || c.isLand) continue;
    // Tribes only count when the deck chose them (every Human isn't a Human deck); themes and otags do.
    for (const f of new Set(featuresOf(c))) if (f.startsWith('theme:') || f.startsWith('otag:')) counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  const need = Math.max(tuning.returns.deckThemeMin, main.length * tuning.returns.deckThemeShare);
  for (const [f, n] of counts) if (n >= need && isVisionTheme(f)) put(f, 1);
  return w;
}

/**
 * The deck's chosen otag themes (2+ points), strongest first, for one Scryfall otag search (cards whose otags
 * aren't known on this device yet). A hit there is worth 2, so a theme the deck only leans on (1) isn't asked.
 */
export function otagThemes(weights: Map<string, number>, max = tuning.returns.deckOtags): string[] {
  return [...weights].filter(([f, n]) => f.startsWith('otag:') && n >= 2).sort((a, b) => b[1] - a[1]).slice(0, max).map(([f]) => f.slice(5));
}

/** Cards already decided on in this deck (in any board, skipped) or its commanders: never offered as new. */
function decided(deck: Deck): Set<string> {
  return new Set([...deck.cards.map((c) => c.name), ...deck.skipped, ...deck.commanders, ...(deck.companion ? [deck.companion] : [])]);
}

/**
 * New cards that fit: theme points from the card's own features, plus 2 when the otag search says it has
 * one of the deck's otag themes (and its own features didn't already count one). Best first.
 */
export function freshFits(deck: Deck, cards: Card[], weights: Map<string, number>, otagHits: Set<string>, price?: (c: Card) => number | null): FreshCard[] {
  const skip = decided(deck);
  const out: (FreshCard & { rank: number })[] = [];
  const seen = new Set<string>();
  for (const c of cards) {
    if (seen.has(c.name) || skip.has(c.name) || isBasic(c.name) || bracketHides(c, deck)) continue;
    seen.add(c.name);
    // Over the deck's own per-card cap: not a reason to come back.
    const p = price?.(c);
    if (deck.budgetCard && p != null && p > deck.budgetCard) continue;
    const why = fitWhy(c, weights);
    let points = why.reduce((t, f) => t + (weights.get(f) ?? 0), 0);
    if (!why.some((f) => f.startsWith('otag:')) && otagHits.has(norm(c.name))) points += 2;
    if (points >= tuning.returns.fitMin) out.push({ name: c.name, setName: c.setName, points, why, rank: c.edhrecRank ?? Infinity });
  }
  return out.sort((a, b) => b.points - a.points || a.rank - b.rank).slice(0, tuning.returns.freshKeep).map(({ rank: _r, ...f }) => f);
}

/** The deck's themes a card matches, strongest first (what "why it fits" shows). */
export function fitWhy(c: Card, weights: Map<string, number>): string[] {
  return [...new Set(featuresOf(c))].filter((f) => weights.get(f)).sort((a, b) => weights.get(b)! - weights.get(a)!);
}

/**
 * A real price drop: the latest price is at least tuning.returns.dropShare below the highest one seen in
 * the last dropWindowDays, and at least dropMin less money.
 */
export function priceDrop(rows: PriceRow[], cur: Currency): { was: number; now: number; day: string } | null {
  const i = cur === 'eur' ? 2 : 1;
  const pts = rows.filter((r) => r[i] != null);
  if (pts.length < 2) return null;
  const last = pts[pts.length - 1];
  const now = last[i] as number;
  const from = dayOf(Date.parse(last[0]) - tuning.returns.dropWindowDays * DAY);
  let top: PriceRow | undefined;
  for (const r of pts.slice(0, -1)) if (r[0] >= from && (!top || (r[i] as number) > (top[i] as number))) top = r;
  if (!top) return null;
  const was = top[i] as number;
  if (was - now < tuning.returns.dropMin || now > was * (1 - tuning.returns.dropShare)) return null;
  return { was, now, day: top[0] };
}

/** Cards you want but don't have in the 100 yet: Maybe pile (minus ones you later said no to), Sideboard, and (with a collection) deck cards you don't own. */
export function wantedCards(deck: Deck, collection: string[] | null): { name: string; board: Board }[] {
  const owned = collection?.length ? new Set(collection.map(norm)) : null;
  const out: { name: string; board: Board }[] = [];
  const seen = new Set<string>();
  for (const c of deck.cards) {
    if (seen.has(c.name) || isBasic(c.name) || (c.board === 'maybe' && c.passed)) continue;
    if (c.board === 'main' && (!owned || owned.has(norm(c.name)))) continue;
    seen.add(c.name);
    out.push({ name: c.name, board: c.board });
  }
  return out;
}

export const dropKey = (d: Pick<PriceDrop, 'name' | 'now'>) => `drop:${d.name}@${d.now}`;
export const freshKey = (name: string) => `fresh:${name}`;

/**
 * Do the deck's own rules hide this new card (your per-card cap, bracket, companion, theme rules, a signpost you just
 * passed)? Then it isn't counted either. A spent deck budget hides nothing here: a new card can replace a pricier one.
 * Cards not loaded yet pass.
 */
export function feedHides(deck: Deck, name: string): boolean {
  const c = cached(name);
  const cmdrs = deck.commanders.map((n) => cached(n));
  if (!c || !cmdrs.length || cmdrs.some((x) => !x)) return false;
  return !!excluded(c, deck, {} as DeckStats, [...new Set(cmdrs.flatMap((x) => x!.identity))], Infinity);
}

/** What's still worth showing: new cards not decided on since, drops on cards still wanted; nothing dismissed. */
export function pending(deck: Deck, r: ReturnsResult | undefined, dismissed: Set<string>, collection: string[] | null, cur: Currency): { fresh: FreshCard[]; drops: PriceDrop[] } {
  // A deck still near empty: its own feed is where new cards show up (and saved results from before this rule are hidden too).
  if (!r || deck.cards.filter((c) => c.board === 'main').length < tuning.returns.minCards) return { fresh: [], drops: [] };
  const skip = decided(deck);
  const fresh = (r.v ?? 1) < FIT_VERSION ? [] : r.fresh.filter((f) => !skip.has(f.name) && !dismissed.has(freshKey(f.name)) && !feedHides(deck, f.name));
  const wanted = new Map(wantedCards(deck, collection).map((w) => [w.name, w.board]));
  const drops = r.cur !== cur ? [] : r.drops
    .filter((d) => wanted.has(d.name) && !dismissed.has(dropKey(d)))
    // A card already in the 100 is yours; one still waiting to go in follows your rules.
    .filter((d) => { const c = cached(d.name); return wanted.get(d.name) === 'main' || !c || !ruleHides(c, deck); })
    .map((d) => ({ ...d, board: wanted.get(d.name)! }))
    .slice(0, tuning.returns.dropsMax);
  return { fresh, drops };
}

/** Saved results are checked again after tuning.returns.checkHours, or right away if the currency changed. */
export const isFresh = (r: ReturnsResult | undefined, cur: Currency, now = Date.now()) => !!r && r.cur === cur && (r.v ?? 1) >= FIT_VERSION && now - r.at < tuning.returns.checkHours * 3600e3;
