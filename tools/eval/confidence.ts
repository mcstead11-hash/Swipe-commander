/**
 * Signpost confidence: players with a hidden target theme pick any option
 * that has it and tap "None of these" otherwise. How often does the target
 * show up within 5 rounds, and do they end up with a real base for it?
 */
import { cached } from '../../src/data/cards';
import { nextRound, rejectedFeatures, visionFeatures, type DirectionRound } from '../../src/engine/direction';
import type { Card, Deck } from '../../src/data/types';
import type { Candidate } from '../../src/sources/types';
import { snapshots, install } from './sim';

const GENERIC = new Set(['tutor', 'board-wipe', 'counterspell', 'spot-removal', 'mana-rock', 'mana-dork', 'cantrip', 'land-ramp', 'recursion', 'ritual', 'cost-reducer', 'impulse-draw', 'loot', 'rummage', 'cast-trigger', 'attack-trigger', 'symmetrical', 'fog', 'pacifism', 'graveyard-hate', 'hand-disruption', 'lifegain']);

function rng(seed: number) {
  let s = seed || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296;
}

export function confidenceReport(names = ['tatyova', 'teysa', 'zedruu'], seeds = 10, poolOtags = true, rounds = 5) {
  const lines: string[] = [];
  const all = { n: 0, seen: 0, base: 0, vision: 0, first: [] as number[] };
  const byKind: Record<string, typeof all> = {};
  for (const k of names) {
    const s = snapshots[k];
    if (!s) continue;
    install(s, poolOtags);
    const pool = new Map<string, Candidate>(s.candidates.map((c) => [c.name, c]));
    const cards = [...pool.keys()].map((n) => cached(n)).filter((c): c is Card => !!c && !c.isLand && c.identity.every((i) => s.identity.includes(i)));
    const inPool = new Set(cards.map((c) => c.name));
    // Target themes: every non-generic otag with at least 8 cards in this pool.
    const targets = Object.entries(s.otagMembers).filter(([t, m]) => !GENERIC.has(t) && m.filter((n) => inPool.has(n)).length >= 8);
    for (const [t, members] of targets) {
      const mem = new Set(members);
      const incl = members.filter((n) => inPool.has(n)).map((n) => pool.get(n)?.signals['edhrec.inclusion'] ?? 0);
      const kind = incl.reduce((a, b) => a + b, 0) / incl.length >= 0.15 ? 'popular for this commander' : 'off the EDHREC path';
      const agg = (byKind[kind] ||= { n: 0, seen: 0, base: 0, vision: 0, first: [] });
      for (let seed = 1; seed <= seeds; seed++) {
        const r = rng(seed * 97 + t.length);
        const deck: Deck = { id: 'c', name: 'c', commanders: s.commanders, bracket: 3, theme: '', cards: [], skipped: [], history: [], affinity: {}, mode: 'build', createdAt: 0, updatedAt: 0 };
        const log: DirectionRound[] = [], shown = new Set<string>(), picks: Card[] = [];
        let first = 0;
        for (let i = 1; i <= rounds; i++) {
          const opts = nextRound(cards, pool, picks, shown, deck, new Set(), r, [], rejectedFeatures(log));
          opts.forEach((c) => shown.add(c.name));
          const hit = opts.find((c) => mem.has(c.name)) || null;
          if (hit && !first) first = i;
          if (hit) picks.push(hit);
          log.push({ shown: opts, pick: hit });
        }
        const commanders = s.commanders.map((n) => cached(n)).filter((c): c is Card => !!c);
        const vis = visionFeatures(picks, commanders).features;
        for (const a of [all, agg]) {
          a.n++;
          if (first) { a.seen++; a.first.push(first); }
          if (picks.length >= 2) a.base++;
          if (vis.slice(0, 3).includes('otag:' + t)) a.vision++;
        }
      }
    }
    lines.push(`${k}: ${targets.length} target themes`);
  }
  const med = (x: number[]) => { const y = [...x].sort((a, b) => a - b); return y.length ? y[Math.floor(y.length / 2)] : NaN; };
  const fmt = (label: string, a: typeof all) => `${label}: target shown by round ${rounds} ${Math.round((a.seen / a.n) * 100)}% | 2+ on-target picks ${Math.round((a.base / a.n) * 100)}% | in the top 3 theme chips ${Math.round((a.vision / a.n) * 100)}% | median first round ${med(a.first)} (${a.n} runs)`;
  lines.push(fmt('ALL', all));
  for (const [kind, a] of Object.entries(byKind)) lines.push(fmt(kind, a));
  return lines.join('\n');
}
