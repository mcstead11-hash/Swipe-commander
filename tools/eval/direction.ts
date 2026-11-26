/**
 * Signpost (deck direction) rounds: how varied are the first rounds?
 * Replays rounds on a live snapshot and counts distinct mechanics shown.
 */
import { cached } from '../../src/data/cards';
import { nextRound, rejectedFeatures, type DirectionRound } from '../../src/engine/direction';
import { isGenericStaple } from '../../src/engine/phase';
import type { Card, Deck } from '../../src/data/types';
import type { Candidate } from '../../src/sources/types';
import type { Snapshot } from './collect';
import { snapshots, install } from './sim';

// Role-ish tags don't count as a deck direction.
const GENERIC = new Set(['tutor', 'board-wipe', 'counterspell', 'spot-removal', 'mana-rock', 'mana-dork', 'cantrip', 'land-ramp', 'recursion', 'ritual', 'cost-reducer', 'impulse-draw', 'loot', 'rummage', 'cast-trigger', 'attack-trigger', 'symmetrical', 'fog', 'pacifism', 'graveyard-hate', 'hand-disruption']);

function rng(seed: number) {
  let s = seed || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296;
}

/** A card's "direction": its rarest non-generic otag in the pool (ground truth from Scryfall). */
function themeOf(s: Snapshot) {
  const size = new Map(Object.entries(s.otagMembers).map(([t, n]) => [t, n.length]));
  const tagsOf = new Map<string, string[]>();
  for (const [t, names] of Object.entries(s.otagMembers)) if (!GENERIC.has(t)) for (const n of names) tagsOf.set(n, [...(tagsOf.get(n) || []), t]);
  return (name: string) => (tagsOf.get(name) || []).sort((a, b) => (size.get(a)! - size.get(b)!))[0];
}

export function directionRun(s: Snapshot, persona: 'skip' | 'pick', rounds: number, seed: number) {
  const pool = new Map<string, Candidate>(s.candidates.map((c) => [c.name, c]));
  const cards = [...pool.keys()].map((n) => cached(n)).filter((c): c is Card => !!c && !c.isLand && c.identity.every((i) => s.identity.includes(i)));
  const deck: Deck = { id: 'dir', name: 'd', commanders: s.commanders, bracket: 3, theme: '', cards: [], skipped: [], history: [], affinity: {}, mode: 'build', createdAt: 0, updatedAt: 0 };
  const r = rng(seed);
  const log: DirectionRound[] = [];
  const shown = new Set<string>();
  const picks: Card[] = [];
  const all: Card[][] = [];
  for (let i = 0; i < rounds; i++) {
    const opts = nextRound(cards, pool, picks, shown, deck, new Set(), r, s.goalFeatures, rejectedFeatures(log));
    opts.forEach((c) => shown.add(c.name));
    all.push(opts);
    const pick = persona === 'pick' ? opts[Math.floor(r() * opts.length)] : null;
    if (pick) picks.push(pick);
    log.push({ shown: opts, picks: pick ? [pick] : [] });
  }
  return { rounds: all, pool };
}

export function directionReport(names = ['tatyova', 'teysa', 'zedruu', 'teysa-goal'], seeds = 20, poolOtags = true) {
  const out: string[] = [];
  for (const k of names) {
    const s = snapshots[k];
    if (!s) continue;
    install(s, poolOtags);
    const theme = themeOf(s);
    for (const persona of ['skip', 'pick'] as const) {
      let distinct = 0, untagged = 0, staples = 0, incl = 0, n = 0, r1 = 0;
      for (let seed = 1; seed <= seeds; seed++) {
        const { rounds, pool } = directionRun(s, persona, 3, seed * 31);
        const flat = rounds.flat();
        const th = flat.map((c) => theme(c.name));
        distinct += new Set(th.filter(Boolean)).size;
        r1 += new Set(rounds[0].map((c) => theme(c.name) || c.name)).size;
        untagged += th.filter((x) => !x).length;
        staples += flat.filter((c) => isGenericStaple(c, pool.get(c.name))).length;
        incl += flat.reduce((a, c) => a + (pool.get(c.name)?.signals['edhrec.inclusion'] ?? 0), 0);
        n += flat.length;
      }
      out.push(`${k} (${persona === 'skip' ? '"None of these" x3' : 'picks each round'}): distinct mechanics in 9 cards ${(distinct / seeds).toFixed(1)} | round 1 all different ${Math.round((r1 / seeds / 3) * 100)}% | no theme tag ${Math.round((untagged / n) * 100)}% | staples ${Math.round((staples / n) * 100)}% | avg EDHREC inclusion ${Math.round((incl / n) * 100)}%`);
    }
  }
  return out.join('\n');
}
