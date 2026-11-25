/**
 * Steering evaluation, step 1 (runs in a browser, e.g. on the live app's origin):
 * gathers a deck's real candidate pool from the app's own sources (EDHREC,
 * Scryfall role index, goal searches, deep cuts) plus Scryfall otag
 * memberships, and returns a JSON snapshot that tools/eval/sim.ts replays
 * offline. Build: npx vite build -c tools/eval/vite.config.ts
 */
import { edhrecSource } from '../../src/sources/edhrec';
import { scryfallSource } from '../../src/sources/scryfall';
import { goalSource } from '../../src/sources/goal';
import { spiceSource } from '../../src/sources/spice';
import { getCards, search, identityQuery, cached, norm } from '../../src/data/cards';
import { dumpIndexes } from '../../src/engine/roles';
import { goalFeatures } from '../../src/engine/goal';
import type { Card, Color, Deck } from '../../src/data/types';
import type { Candidate } from '../../src/sources/types';
import { tuning } from '../../src/config/tuning';

export interface Snapshot {
  commanders: string[];
  identity: Color[];
  goal: string;
  goalFeatures: string[];
  cards: Omit<Card, 'images' | 'scryfallUri'>[];
  candidates: Candidate[];
  indexes: ReturnType<typeof dumpIndexes>;
  otagMembers: Record<string, string[]>; // otag -> pool card names that have it (most-played pages in the identity)
}

export async function collect(opts: { commanders: string[]; goal?: string; spice?: number; tags: string[]; tagPages?: number; log?: (s: string) => void }): Promise<Snapshot> {
  const log = opts.log || (() => {});
  const db = await getCards(opts.commanders);
  const commanders = opts.commanders.map((n) => db.get(norm(n))!).filter(Boolean);
  const identity = [...new Set(commanders.flatMap((c) => c.identity))] as Color[];
  const gf = goalFeatures(opts.goal || '');
  const deck: Deck = { id: 'eval', name: 'eval', commanders: commanders.map((c) => c.name), bracket: 3, spice: opts.spice ?? 2, theme: '', cards: [], skipped: [], history: [], affinity: {}, mode: 'build', createdAt: 0, updatedAt: 0,
    vision: { picks: [], features: [], goal: opts.goal || '', goalFeatures: gf } };
  const ctx = { deck, commanders, identity, baseline: { deckCount: 0, roles: {}, curve: tuning.defaults.curve, lands: 36, cardFrequency: {} }, settings: { collectionOn: false, collection: [], globalAffinity: {}, pickCounts: {} }, favorites: [] };
  const pool = new Map<string, Candidate>();
  const merge = (cands: Candidate[]) => {
    for (const c of cands) {
      const prev = pool.get(c.name);
      if (!prev) { pool.set(c.name, { ...c, signals: { ...c.signals }, reasons: [...c.reasons] }); continue; }
      for (const [k, v] of Object.entries(c.signals)) prev.signals[k] = Math.max(prev.signals[k] ?? -Infinity, v);
    }
  };
  for (const s of [edhrecSource, scryfallSource, goalSource, spiceSource]) {
    log('source ' + s.id);
    merge(await s.gather(ctx).catch(() => []));
  }
  for (let p = 1; p <= 2; p++) { log('more ' + p); merge(await scryfallSource.more!(ctx, p)); }
  await getCards([...pool.keys()]);
  const otagMembers: Record<string, string[]> = {};
  const idq = identityQuery(identity);
  for (const t of opts.tags) {
    log('otag ' + t);
    const found = await search(`otag:${t} id<=${idq} f:commander -t:land`, opts.tagPages ?? 2);
    otagMembers[t] = found.map((c) => c.name);
  }
  const cards = [...new Set([...pool.keys(), ...Object.values(otagMembers).flat()])]
    .map((n) => cached(n)).filter((c): c is Card => !!c && c.identity.every((x) => identity.includes(x)))
    .map(({ images: _i, scryfallUri: _u, ...rest }) => rest);
  return { commanders: deck.commanders, identity, goal: opts.goal || '', goalFeatures: gf, cards, candidates: [...pool.values()], indexes: dumpIndexes(), otagMembers };
}

/** Gzip + base64 a snapshot so it can be read out of the browser in chunks. */
export async function pack(snap: Snapshot): Promise<string> {
  const stream = new Blob([JSON.stringify(snap)]).stream().pipeThrough(new CompressionStream('gzip'));
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}
export { tuning };
