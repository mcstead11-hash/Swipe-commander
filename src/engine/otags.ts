import { tuning } from '../config/tuning';
import type { Card } from '../data/types';
import { search } from '../data/cards';
import { kvGet, kvSet } from '../data/cache';
import { addCardOtags, otagsOf } from './roles';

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
  const all = tuning.lookingFor.otags;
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
