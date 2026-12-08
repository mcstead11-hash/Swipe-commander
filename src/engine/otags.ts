import { tuning } from '../config/tuning';
import type { Card } from '../data/types';
import { search } from '../data/cards';
import { kvGet, kvSet } from '../data/cache';
import { scryfallFailures } from '../data/http';
import { addCardOtags, otagsOf } from './roles';
import { themeOtags } from './themes';

/**
 * Which Scryfall oracle tags (otags) a card has. Scryfall's API doesn't list a
 * card's tags, so we ask "is this card in otag:X?" for the tags in
 * tuning.lookingFor.otags, a group at a time (one search per group, then
 * one per tag only inside groups that hit). Cached per card for a month.
 */
const inflight = new Map<string, Promise<string[]>>();

export function lookupOtags(card: Card): Promise<string[]> {
  const key = 'otags:' + card.oracleId;
  if (!inflight.has(key)) inflight.set(key, run(card, key));
  return inflight.get(key)!;
}

async function run(card: Card, key: string): Promise<string[]> {
  const hit = await kvGet<{ at: number; tags: string[] }>('meta', key);
  if (hit && Date.now() - hit.at < 30 * 86400e3) { addCardOtags(card.name, hit.tags); return hit.tags; }
  const id = `oracleid:${card.oracleId}`;
  const all = [...new Set([...tuning.lookingFor.otags, ...themeOtags()])];
  const size = tuning.lookingFor.otagGroupSize;
  const found: string[] = [];
  let ok = false;
  for (let i = 0; i < all.length; i += size) {
    const group = all.slice(i, i + size);
    const anyHit = (await search(`${id} (${group.map((t) => `otag:${t}`).join(' or ')})`, 1)).length > 0;
    ok = true;
    if (!anyHit) continue;
    if (group.length === 1) { found.push(group[0]); continue; }
    for (const t of group) if ((await search(`${id} otag:${t}`, 1)).length) found.push(t);
  }
  addCardOtags(card.name, found);
  if (ok && (found.length || (typeof navigator !== 'undefined' && navigator.onLine))) await kvSet('meta', key, { at: Date.now(), tags: found });
  return found.length ? found : otagsOf(card);
}

/**
 * Tags the whole pool with mechanic otags (tuning.steering.otags): one search
 * per tag in your colors, most-played first. Steering and mechanic overlap
 * then see "donate" or "sacrifice outlet" instead of just "creature, 3 MV".
 * Searches are cached for a day.
 */
const taggedIdentities = new Set<string>();
const tagMembers = new Map<string, string[]>(); // otag -> cards found for it (most-played first)
/** Cards tagged with an otag by tagPool (empty until it ran). */
export const membersOf = (tag: string) => tagMembers.get(tag) || [];
export async function tagPool(identityQ: string, format = 'f:commander'): Promise<boolean> {
  const key = identityQ + ' ' + format; // Pauper Commander decks tag their commons pool separately
  if (taggedIdentities.has(key)) return false;
  taggedIdentities.add(key);
  const failedBefore = scryfallFailures;
  const S = tuning.steering;
  for (const t of new Set([...S.otags, ...themeOtags()])) {
    try {
      const cards = await search(`otag:${t} id<=${identityQ} ${format} -t:land`, S.tagPages, 'edhrec', { background: true });
      for (const c of cards) addCardOtags(c.name, [t]);
      tagMembers.set(t, cards.map((c) => c.name));
    } catch { /* offline: skip */ }
  }
  // Some searches failed (Scryfall busy or offline): try again next time a deck opens.
  if (scryfallFailures > failedBefore) taggedIdentities.delete(key);
  return true;
}
