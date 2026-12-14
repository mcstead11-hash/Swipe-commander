import { getJson } from './http';
import { kvGet, kvSet } from './cache';
import { getCards, norm, canBeCommander } from './cards';
import { tuning } from '../config/tuning';
import type { Card } from './types';

/**
 * Popular commanders for the New Deck picker, so someone new can tap one instead of having to know a name
 * (Matt 2026-12-14, faster first minute). EDHREC's most-built commanders of the past week, saved for a day;
 * a short fixed list when EDHREC can't be reached. Each costs nothing extra once cached: one card lookup.
 */
const URL = 'https://json.edhrec.com/pages/commanders/week.json';
const KEY = 'edhrec:popular-commanders';

/** Names from EDHREC's commanders page: single commanders only (a partner pair reads "A + B"). */
export function popularNames(json: unknown): string[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const lists: any[] = (json as any)?.container?.json_dict?.cardlists || [];
  const names: string[] = [];
  for (const l of lists) for (const cv of l?.cardviews || []) if (typeof cv?.name === 'string' && !cv.name.includes(' + ')) names.push(cv.name);
  return [...new Set(names)];
}

let mem: Promise<Card[]> | undefined;
export function popularCommanders(n = tuning.picker.popular): Promise<Card[]> {
  mem ??= (async () => {
    const hit = await kvGet<{ at: number; names: string[] }>('meta', KEY);
    let names = hit && Date.now() - hit.at < 86400e3 ? hit.names : [];
    if (!names.length) {
      names = popularNames(await getJson(URL)).slice(0, 24);
      if (names.length) await kvSet('meta', KEY, { at: Date.now(), names });
      else names = hit?.names?.length ? hit.names : tuning.picker.fallback;
    }
    // Topped up from the fixed list, so a short or odd answer still fills the row.
    const want = [...new Set([...names.slice(0, n * 2), ...tuning.picker.fallback])];
    const db = await getCards(want);
    return want.map((x) => db.get(norm(x))).filter((c): c is Card => !!c && c.legalCommander && canBeCommander(c)).slice(0, n);
  })().catch(() => []);
  const p = mem;
  // An empty answer (offline) is asked again next time.
  void p.then((cs) => { if (!cs.length && mem === p) mem = undefined; });
  return p;
}
