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
import { goalFeatures } from '../../src/engine/goal';
import { addCardOtags } from '../../src/engine/roles';
import { bumpOtagVersion } from '../../src/engine/steer';
import { tuning } from '../../src/config/tuning';

const GENERIC = new Set(['tutor', 'board-wipe', 'counterspell', 'spot-removal', 'mana-rock', 'mana-dork', 'cantrip', 'land-ramp', 'recursion', 'ritual', 'cost-reducer', 'impulse-draw', 'loot', 'rummage', 'cast-trigger', 'attack-trigger', 'symmetrical', 'fog', 'pacifism', 'graveyard-hate', 'hand-disruption', 'lifegain']);

function rng(seed: number) {
  let s = seed || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296;
}

export function confidenceReport(names = ['tatyova', 'teysa', 'zedruu'], seeds = 10, poolOtags = true, rounds = tuning.direction.rounds, withGoal = false) {
  const lines: string[] = [];
  const all = { n: 0, seen: 0, seen1: 0, base: 0, vision: 0, first: [] as number[], parsed: 0 };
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
      const agg = (byKind[kind] ||= { n: 0, seen: 0, seen1: 0, base: 0, vision: 0, first: [], parsed: 0 });
      // With a goal: the player types the theme's name; goal cards are pulled in like the app does before round 1.
      const gf = withGoal ? goalFeatures(t.replace(/-/g, ' ')) : [];
      let runCards = cards, runPool = pool;
      if (gf.length) {
        runPool = new Map(pool); runCards = [...cards];
        for (const g of gf.filter((f) => f.startsWith('otag:'))) {
          const tag = g.slice(5);
          for (const n of (s.otagMembers[tag] || [])) {
            addCardOtags(n, [tag]);
            const c = cached(n);
            if (c && !c.isLand && !runPool.has(n) && c.identity.every((i) => s.identity.includes(i))) { runPool.set(n, { name: n, signals: {}, reasons: [] }); runCards.push(c); }
          }
        }
        bumpOtagVersion();
      }
      for (let seed = 1; seed <= seeds; seed++) {
        const r = rng(seed * 97 + t.length);
        const deck: Deck = { id: 'c', name: 'c', commanders: s.commanders, bracket: 3, theme: '', cards: [], skipped: [], history: [], affinity: {}, mode: 'build', createdAt: 0, updatedAt: 0 };
        const log: DirectionRound[] = [], shown = new Set<string>(), picks: Card[] = [];
        let first = 0;
        for (let i = 1; i <= rounds; i++) {
          const opts = nextRound(runCards, runPool, picks, shown, deck, new Set(), r, gf, rejectedFeatures(log));
          opts.forEach((c) => shown.add(c.name));
          const hits = opts.filter((c) => mem.has(c.name)); // multi-select: picks every card on target
          if (hits.length && !first) first = i;
          picks.push(...hits);
          log.push({ shown: opts, picks: hits });
        }
        const commanders = s.commanders.map((n) => cached(n)).filter((c): c is Card => !!c);
        const vis = visionFeatures(picks, commanders).features;
        for (const a of [all, agg]) {
          a.n++;
          if (first) { a.seen++; a.first.push(first); }
          if (first === 1) a.seen1++;
          if (gf.includes('otag:' + t)) a.parsed++;
          if (picks.length >= 2) a.base++;
          if (vis.slice(0, 3).includes('otag:' + t)) a.vision++;
        }
      }
    }
    lines.push(`${k}: ${targets.length} target themes`);
  }
  const med = (x: number[]) => { const y = [...x].sort((a, b) => a - b); return y.length ? y[Math.floor(y.length / 2)] : NaN; };
  const fmt = (label: string, a: typeof all) => `${label}: ${withGoal ? `goal understood ${Math.round((a.parsed / a.n) * 100)}% | ` : ''}shown in round 1 ${Math.round((a.seen1 / a.n) * 100)}% | target shown by round ${rounds} ${Math.round((a.seen / a.n) * 100)}% | 2+ on-target picks ${Math.round((a.base / a.n) * 100)}% | in the top 3 theme chips ${Math.round((a.vision / a.n) * 100)}% | median first round ${med(a.first)} (${a.n} runs)`;
  lines.push(fmt('ALL', all));
  for (const [kind, a] of Object.entries(byKind)) lines.push(fmt(kind, a));
  return lines.join('\n');
}
