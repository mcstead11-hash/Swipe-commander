import { tuning } from '../config/tuning';
import type { Card, Deck } from '../data/types';
import { cached } from '../data/cards';
import { otagsOf, cardStamp } from './roles';
import { themeLabel, backsFeature } from './themes';
import { deckThemes } from './quality';

/**
 * Payoffs vs enablers per theme (tuning.themeBalance): a landfall deck needs landfall triggers AND ways to
 * put extra lands down; an aristocrats deck needs death triggers AND sacrifice outlets. For the deck's
 * active themes this counts both sides and says which one is short, so the feed can lean on it.
 */

export type Side = 'payoff' | 'enabler';
type Def = { otags: string[]; text: string[]; types?: string };

const compiled = new Map<string, { payoff: { re: RegExp[]; types?: RegExp; otags: Set<string> }; enabler: { re: RegExp[]; types?: RegExp; otags: Set<string> } }>();
function defOf(key: string) {
  let c = compiled.get(key);
  if (c) return c;
  const d = tuning.themeBalance.themes[key];
  if (!d) return undefined;
  const mk = (x: Def) => ({ re: x.text.map((p) => new RegExp(p, 'im')), types: x.types ? new RegExp(x.types, 'i') : undefined, otags: new Set(x.otags) });
  c = { payoff: mk(d.payoff), enabler: mk(d.enabler) };
  compiled.set(key, c);
  return c;
}
export const hasBalance = (key: string) => !!tuning.themeBalance.themes[key];

const sideCache = new WeakMap<Card, { v: number; m: Map<string, Side[]> }>();
/** Which side(s) of a theme a card is on. A card can be both (Ancient Greenwarden in landfall). */
export function sidesOf(card: Card, key: string): Side[] {
  if (card.isLand && !tuning.themeBalance.themes[key]?.lands) return [];
  const v = cardStamp(card);
  let hit = sideCache.get(card);
  if (!hit || hit.v !== v) sideCache.set(card, (hit = { v, m: new Map() }));
  const got = hit.m.get(key);
  if (got) return got;
  const def = defOf(key);
  const out: Side[] = [];
  if (def) {
    const text = card.oracle.replace(/\([^)]*\)/g, '');
    const tags = otagsOf(card);
    const type = card.isMdfcLand ? card.typeLine.split(' // ')[0] : card.typeLine;
    for (const side of ['payoff', 'enabler'] as Side[]) {
      const d = def[side];
      if (card.isLand && side === 'payoff' && !d.re.some((re) => re.test(text))) continue; // a land is only a payoff by its own text
      if (tags.some((t) => d.otags.has(t) && backsFeature(card, 'otag:' + t)) || d.re.some((re) => re.test(text)) || (!!d.types && d.types.test(type))) out.push(side);
    }
  }
  hit.m.set(key, out);
  return out;
}

export interface BalanceRow {
  key: string; label: string;
  payoffs: Card[]; enablers: Card[];
  ratio: number; // enablers wanted per payoff
  short?: Side; // the side the deck needs more of (auto or asked for)
  need: number; // 0-1, how badly
  asked?: Side; // you asked for this side
}

const rowCache = new WeakMap<Deck, BalanceRow[]>();
/** Payoff / enabler counts for each of the deck's active themes that has a balance definition. */
export function themeBalance(deck: Deck, lookup: (n: string) => Card | undefined = cached): BalanceRow[] {
  const hit = rowCache.get(deck);
  if (hit) return hit;
  const T = tuning.themeBalance;
  const keys = [...deckThemes(deck).keys.keys()].filter(hasBalance);
  for (const k of Object.keys(deck.themeSteer || {})) if (hasBalance(k) && !keys.includes(k)) keys.push(k);
  const main = deck.cards.filter((c) => c.board === 'main').map((c) => lookup(c.name)).filter((c): c is Card => !!c);
  const rows = keys.map((key) => {
    const payoffs: Card[] = [], enablers: Card[] = [];
    for (const c of main) {
      const s = sidesOf(c, key);
      if (s.includes('payoff')) payoffs.push(c);
      if (s.includes('enabler')) enablers.push(c);
    }
    const ratio = T.themes[key].ratio;
    const asked = deck.themeSteer?.[key];
    let short: Side | undefined, need = 0;
    if (asked) { short = asked; need = T.manualNeed; }
    else if (payoffs.length + enablers.length >= T.minCards) {
      const P = payoffs.length, E = enablers.length;
      const wantE = ratio * P, wantP = E / ratio;
      if (E < wantE * (1 - T.slack)) { short = 'enabler'; need = Math.min(1, (wantE - E) / Math.max(2, wantE)); }
      else if (P < wantP * (1 - T.slack)) { short = 'payoff'; need = Math.min(1, (wantP - P) / Math.max(2, wantP)); }
    }
    return { key, label: themeLabel(key), payoffs, enablers, ratio, short, need, asked };
  });
  rowCache.set(deck, rows);
  return rows;
}

/** Boost for a card on the short side of one of your themes (the strongest such need), with its "why" line. */
export function balanceBoost(card: Card, deck: Deck): { value: number; reason: string } | undefined {
  let best: BalanceRow | undefined;
  for (const r of themeBalance(deck)) {
    if (!r.short || r.need <= 0) continue;
    if (!sidesOf(card, r.key).includes(r.short)) continue;
    if (!best || r.need > best.need) best = r;
  }
  if (!best) return undefined;
  const side = best.short === 'enabler' ? 'enablers' : 'payoffs';
  const reason = best.asked
    ? `You asked for more ${best.label} ${side}`
    : `Your ${best.label} deck needs more ${side} (${best.payoffs.length} payoff${best.payoffs.length === 1 ? '' : 's'}, ${best.enablers.length} enabler${best.enablers.length === 1 ? '' : 's'})`;
  return { value: best.need, reason };
}
