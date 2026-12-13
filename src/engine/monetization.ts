import { monetization, type PerkKey, type StoreKey } from '../config/monetization';
import type { Deck } from '../data/types';
import { isBasic } from '../data/cards';

/**
 * The one door every monetization feature goes through.
 *  - Feature gates: `enabled(flag)`. UI for a money feature renders nothing when it's false.
 *  - Buy links: build them with `buyUrl` / `buyLinks`, never by hand, so partner ids and
 *    the off switch apply everywhere.
 *  - Supporter extras: check `hasPerk(perk)`. It's false while the supporter flag is off,
 *    and the tier is always 'free' until real sign-in exists.
 * Core deckbuilding must never call hasPerk: the app stays free (Fan Content Policy).
 */

type Cfg = typeof monetization;
export type Tier = 'free' | 'supporter';

export const enabled = (flag: keyof Cfg['flags'], cfg: Cfg = monetization) => cfg.flags[flag] === true;

let tier: Tier = 'free';
/** Set by state/account.ts from the signed-in profile (profiles.tier, only the server can change it). */
export const setTier = (t: Tier) => { tier = t; };
/** The user's tier: 'free' when signed out. */
export const entitlement = (): Tier => tier;

/** Whether a supporter extra is unlocked. Off flag or free tier = locked. */
export function hasPerk(perk: PerkKey, cfg: Cfg = monetization, tier: Tier = entitlement()): boolean {
  return enabled('supporter', cfg) && tier === 'supporter' && perk in cfg.perks;
}

export interface BuyLine { name: string; qty: number }

/** Cards in the deck (commanders included; Sideboard, Maybe Deck and basics left out) that the collection lacks. */
export function missingCards(deck: Pick<Deck, 'commanders' | 'cards'>, collection: string[] = []): BuyLine[] {
  const owned = new Set(collection.map((n) => n.toLowerCase()));
  const out = new Map<string, number>();
  const add = (name: string, qty: number) => {
    if (isBasic(name) || owned.has(name.toLowerCase())) return;
    out.set(name, (out.get(name) ?? 0) + qty);
  };
  for (const c of deck.commanders) add(c, 1);
  for (const dc of deck.cards) if (dc.board === 'main' && !deck.commanders.includes(dc.name)) add(dc.name, dc.qty);
  return [...out].map(([name, qty]) => ({ name, qty }));
}

/** A store's cart/mass-entry link for these cards, with our partner id when one is set. Null when off or empty. */
export function buyUrl(store: StoreKey, lines: BuyLine[], cfg: Cfg = monetization): string | null {
  if (!enabled('buyLinks', cfg) || !lines.length) return null;
  const s = cfg.stores[store];
  if (!s) return null;
  const list = lines.map((l) => `${l.qty} ${l.name}`).join(s.lineSep);
  let url = s.url.replace('{list}', encodeURIComponent(list));
  if (s.partnerId) url += (url.includes('?') ? '&' : '?') + `${s.partnerParam}=${encodeURIComponent(s.partnerId)}`;
  return url;
}

/** Every store's link, ordered for the user's currency. Empty when the flag is off. */
export function buyLinks(lines: BuyLine[], currency: 'usd' | 'eur' = 'usd', cfg: Cfg = monetization) {
  if (!enabled('buyLinks', cfg)) return [];
  return cfg.storeOrder[currency]
    .map((key) => ({ key, label: cfg.stores[key].label, url: buyUrl(key, lines, cfg) }))
    .filter((l): l is { key: StoreKey; label: string; url: string } => !!l.url);
}
