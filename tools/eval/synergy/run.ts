/** Synergy pressure test. Run from the repo root: npx vite-node tools/eval/synergy/run.ts (add -- --v2 for the second try) */
import { readFileSync } from 'node:fs';
import { cardsFrom } from '../../../tests/strengthCards';
import { baseline, card, deck as mkDeck } from '../../../tests/fixtures';
import { seedCards, cached } from '../../../src/data/cards';
import { deckStats, targets } from '../../../src/engine/stats';
import { cutOrder } from '../../../src/engine/cut';
import { peerIndex } from '../../../src/engine/quality';
import { strengthIn } from '../../../src/engine/strength';
import { rolesOf } from '../../../src/engine/roles';
import type { Card, Deck, DeckCard } from '../../../src/data/types';
import type { Candidate } from '../../../src/sources/types';
import { DECKS, type TestDeck } from './decks';
import { read as read1, type Links } from './model';
import { read2, wipeOf, ownLoss, floorPower, oneTurnDraw, givesBack, type Links2 } from './model2';
import { roleWeight } from '../../../src/engine/reliable';
const V2 = process.argv.includes('--v2');
const read = V2 ? read2 : read1;

const LIFT: Record<string, Record<string, number>> = {}; // EDHREC lift by deck key, for decks run privately
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const all = cardsFrom(readFileSync(new URL('./cards.txt', import.meta.url), 'utf8')).map((c) => ({ ...c, edhrecRank: c.edhrecRank || undefined }) as Card);
const basic = (n: string) => card(n, { typeLine: `Basic Land — ${n}`, isLand: true, mv: 0, oracle: '', manaCost: '' });
seedCards([...all, ...['Mountain', 'Forest', 'Swamp', 'Plains', 'Island', 'Wastes'].map(basic)]);
const get = (n: string) => { const c = cached(n); if (!c) throw new Error('No card data: ' + n); return c; };
const COMBOS: string[][] = [['Thornbite Staff', 'Krenko, Mob Boss'], ['Mana Echoes', 'Krenko, Mob Boss'], ['Spike Feeder', 'Archangel of Thune'], ['Dramatic Reversal', 'Isochron Scepter']];

interface L { t: TestDeck; d: Deck; pool: Map<string, Candidate>; spells: Card[]; syn: Map<string, number>; tribes: string[] }
function load(t: TestDeck): L {
  const syn = new Map<string, number>(), pool = new Map<string, Candidate>(), names: string[] = [];
  for (const r of t.real.split('; ')) {
    const [n, inc, s] = r.split('|');
    names.push(n); if (s) syn.set(n, Number(s) / 100);
    if (inc) pool.set(n, { name: n, signals: { 'edhrec.inclusion': Number(inc) / 100, 'edhrec.synergy': Number(s) / 100 } } as unknown as Candidate);
  }
  for (const n of [...Object.keys(t.cut), ...Object.keys(t.keep), ...(t.extra || [])]) if (!names.includes(n)) names.push(n);
  const m = (name: string, qty = 1): DeckCard => ({ name, qty, board: 'main', addedBy: 'swipe' });
  const d = mkDeck({ id: t.key, commanders: [t.cmd], cards: [...names.map((n) => m(n)), ...Object.entries(t.lands).map(([n, q]) => m(n, q))] });
  const cmd = get(t.cmd), spells = names.map(get);
  // Tribes: a creature type the commander's own text names, or its own type when a fifth of the deck shares it.
  const sub = (cmd.typeLine.split(' — ')[1] || '').split(' ');
  const tribes = sub.filter((x) => spells.filter((c) => new RegExp(`\\b${x}\\b`).test(c.typeLine + ' ' + c.oracle)).length >= 12);
  return { t, d, pool, spells, syn, tribes };
}
const loaded = DECKS.map(load);

/** Supply of and demand for each resource in a deck, per 60 spells; the commander counts triple. */
function totals(l: L, tribes: string[], skip?: Card) {
  const S = new Map<string, number>(), D = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) || 0) + v);
  const cs = l.spells.filter((c) => c !== skip), k60 = 60 / Math.max(1, cs.length);
  for (const [c, x] of [...cs.map((c) => [c, k60] as const), [get(l.t.cmd), 3] as const]) {
    const r = read(c, tribes);
    r.gives.forEach((v, k) => add(S, k, v * x)); r.wants.forEach((v, k) => add(D, k, v * x));
  }
  // Directions the player picked for the deck count as demand, whatever the cards say.
  for (const k of PICKED[l.t.key] || []) if (!skip || l.t.own) add(D, k, 20);
  return { S, D };
}
const PICKED: Record<string, string[]> = {}; // directions the player picked, by deck key
const NEED: Record<string, number> = { body: 80, equip: 14, blink: 10, artifact: 26, dying: 14, fodder: 14, gyfill: 14, reuse: 12, landdrop: 18, spell: 28, copy: 10, tapper: 5, big: 10, token: 14, counter: 12, life: 8, landdies: 5, noncreature: 30, colorless: 35, mana: 8 };
const need = (k: string) => NEED[k] ?? 20;
const sat = (x: number) => Math.min(1, x);

/** A: how many cards in the deck link to this one (either way). The commander counts as 8; a repeating link counts 1.5. */
function countSyn(c: Card, l: L): number {
  const me = read(c, l.tribes);
  let n = 0;
  const link = (a: Links, b: Links) => [...a.wants].reduce((m, [k, v]) => (b.gives.has(k) ? Math.max(m, v >= 2 ? 1.5 : 1) : m), 0);
  for (const o of [...l.spells, get(l.t.cmd)]) {
    if (o === c) continue;
    const r = read(o, l.tribes), x = Math.max(link(me, r), link(r, me));
    n += x * (o.name === l.t.cmd ? 8 : 1);
  }
  return n;
}

/** B: worth of its links here, minus their worth in an average deck. Can go below zero. */
interface Opt { few?: boolean; strong?: boolean; combo?: boolean; member?: boolean }
const ALL: Opt = { few: true, strong: true, combo: true, member: true };
function liftSyn(c: Card, l: L, o: Opt): { v: number; pay: number; parts: string[] } {
  const me = read(c, l.tribes), here = totals(l, l.tribes, c);
  const others = loaded.filter((o) => o !== l && !o.t.own && o.t.cmd !== l.t.cmd).map((o) => totals(o, l.tribes, c));
  const avg = (m: 'S' | 'D', k: string) => others.reduce((a, o) => a + (o[m].get(k) || 0), 0) / others.length;
  const worth = (S: (k: string) => number, D: (k: string) => number) => {
    const p: [string, number][] = [];
    me.wants.forEach((v, k) => p.push(['wants ' + k, v * sat(S(k) / need(k))]));
    me.gives.forEach((v, k) => {
      const d = D(k); if (!d) return;
      const spare = o.few ? 1 / (1 + Math.max(0, S(k) / need(k) - 1)) : 1; // plenty already: each extra adds less
      p.push(['gives ' + k, Math.min(2.5, v) * (d / (d + 10)) * spare * (o.member && /^(tribe:|body|spell)/.test(k) ? 0.4 : 1)]);
    });
    me.clash.forEach((v, k) => p.push(['clashes with ' + k, k === 'body' ? -1.5 * sat(S(k) / 60) - (0) : -2.5 * sat(S(k) / need(k)) * (D(k) > 12 ? 1 : 0)]));
    return p;
  };
  const a = worth((k) => here.S.get(k) || 0, (k) => here.D.get(k) || 0), b = worth((k) => avg('S', k), (k) => avg('D', k));
  const diff = a.map(([k, v], i) => [k, v - (b.find((x) => x[0] === k)?.[1] ?? 0) ] as const).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]));
  if (V2) {
    // Feeding the commander's own ability counts on top: it is the one card always at hand.
    const cw = read(get(l.t.cmd), l.tribes).wants;
    me.gives.forEach((v, k) => { const w = cw.get(k); if (w && w >= 1.5 && !/^(tribe:|body|spell|token|colorless)/.test(k)) diff.push(['feeds commander ' + k, 0.25 * w * Math.min(2, v)]); });
    // A copier is worth as much as the deck has things for it to copy.
    const cp = (me as Links2).copies;
    if (cp && cp !== 'all' && cp !== 'spells') {
      const re = cp === 'creatures' ? /\bCreature\b/ : new RegExp(cp.type.replace('outlaw', 'Assassin|Mercenary|Pirate|Rogue|Warlock').replace(/ or /g, '|'), 'i');
      const x = sat(l.spells.filter((s) => s !== c && re.test(s.typeLine)).length / 20);
      for (let i = 0; i < diff.length; i++) if (/copy/.test(diff[i][0])) diff[i] = [diff[i][0] + ` (${Math.round(x * 100)}% of targets)`, diff[i][1] * x];
    }
    // A wipe: how much less of your own board it takes than in an average deck.
    const w = wipeOf(c);
    if (w) { const o2 = loaded.filter((o) => o !== l && !o.t.own && o.t.cmd !== l.t.cmd); diff.push(['wipe spares own board', 2.5 * (o2.reduce((a, o) => a + ownLoss(w, o.spells), 0) / o2.length - ownLoss(w, l.spells))]); }
    diff.sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]));
  }
  // Strong links beat many small ones: each next link counts half as much.
  let v = 0; diff.forEach(([, x], i) => { v += o.strong ? x * Math.pow(0.6, i) : x; });
  if (o.combo && COMBOS.some((s) => s.includes(c.name) && s.every((n) => n === l.t.cmd || l.spells.some((x) => x.name === n)))) { v += 2; diff.unshift(['combo', 2]); }
  const pay = a.filter(([k]) => k.startsWith('wants')).reduce((m, [k, x]) => Math.max(m, x - (b.find((y) => y[0] === k)?.[1] ?? 0)), 0);
  return { v, pay, parts: diff.slice(0, 3).map(([k, x]) => `${k} ${x.toFixed(1)}`) };
}

/**
 * E: words this deck uses far more than other decks do ("face-down", "manifest", "landfall"), with no rules about what
 * they mean. A card scores by its few most telling words. Covers mechanics the link reader has no pattern for.
 */
const wordsOf = (c: Card) => new Set(((c.typeLine.split(' // ')[0] + ' ' + c.oracle).toLowerCase().replace(/\([^)]*\)/g, '').match(/[a-z][a-z'-]{3,}/g) || []));
function wordSyn(l: L): (c: Card) => number {
  const cmd = get(l.t.cmd), cw = wordsOf(cmd);
  const df = (cs: Card[]) => { const m = new Map<string, number>(); for (const c of cs) for (const w of wordsOf(c)) m.set(w, (m.get(w) || 0) + 1); return m; };
  const here = df(l.spells), others = loaded.filter((o) => o !== l && !o.t.own && o.t.cmd !== l.t.cmd).flatMap((o) => o.spells), out = df(others);
  return (c) => {
    const mine = wordsOf(c), xs: number[] = [];
    for (const w of mine) {
      const a = (here.get(w) || 0) - 1; // leave the card itself out
      if (a < 5 && !(a >= 3 && cw.has(w))) continue;
      const r = (a + 0.5) / l.spells.length / (((out.get(w) || 0) + 2) / others.length);
      if (r > 2) xs.push(Math.log(r) * (cw.has(w) ? 1.3 : 1));
    }
    return xs.sort((p, q) => q - p).slice(0, 3).reduce((q, x, i) => q + x * 0.6 ** i, 0) / 2;
  };
}

const rank = (xs: number[]) => { const s = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]); const r = Array(xs.length); for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j][0] === s[i][0]) j++; for (let q = i; q < j; q++) r[s[q][1]] = (i + j - 1) / 2; i = j; } return r as number[]; };
const spearman = (a: number[], b: number[]) => { const x = rank(a), y = rank(b), m = (x.length - 1) / 2; let n = 0, p = 0, q = 0; x.forEach((v, i) => { n += (v - m) * (y[i] - m); p += (v - m) ** 2; q += (y[i] - m) ** 2; }); return n / Math.sqrt(p * q); };
const REAL_WIPE = /destroy all creatures|exile all creatures|all creatures get -x|13 damage to each|destroy all nonland/i;

const verbose = process.argv.includes('-v');
const sum: Record<string, number[][]> = {};
for (const l of loaded) {
  const stats = deckStats(l.d), want = targets(baseline, stats, get(l.t.cmd).identity).roles;
  const peers = peerIndex(all, l.pool);
  const today = cutOrder(l.d, stats, baseline, l.pool, peers).filter((x) => !x.card.isLand);
  const T = new Map(today.map((x) => [x.card.name, x.keep]));
  // The same job rule for A, B and C, so only the synergy part differs: under target is protected, over target gives way.
  const wipers = l.spells.filter((x) => wipeOf(x)), reals = wipers.filter((x) => wipeOf(x)!.real);
  const job = (c: Card) => {
    let j = 0;
    if (V2) {
      for (const r of rolesOf(c)) if (want[r] && r !== 'wipe') { const have = stats.roles[r] ?? 0, k = (r === 'draw' && oneTurnDraw(c)) || (r === 'removal' && givesBack(c)) ? 0 : roleWeight(c, r); if (have <= want[r]) j = Math.max(j, 0.35 * k); else j = j || -0.1; }
      const w = wipeOf(c), n = l.spells.filter((x) => wipeOf(x) || rolesOf(x).includes('wipe')).length;
      if (w || rolesOf(c).includes('wipe')) j = Math.max(j, w?.real && reals.length <= 2 ? 0.6 * w.sure : n <= 4 ? 0.35 * (w?.sure ?? 1) : j || -0.1);
      return j;
    }
    for (const r of rolesOf(c)) if (want[r]) { const have = stats.roles[r] ?? 0; j = have <= want[r] ? Math.max(j, 0.35) : j || -0.1; }
    if (REAL_WIPE.test(c.oracle) && l.spells.filter((x) => REAL_WIPE.test(x.oracle)).length <= 2) j = 0.6;
    return j;
  };
  const pw = (c: Card) => Math.max(strengthIn(c, l.d).v, V2 ? floorPower(c, read2(c, l.tribes)) : 0);
  const play = (c: Card) => Math.min(1, (l.pool.get(c.name)?.signals['edhrec.inclusion'] ?? 0) / 0.5);
  const top = Math.max(...l.spells.map((c) => countSyn(c, l)));
  const synA = (c: Card) => countSyn(c, l) / top;
  const sq = (x: number) => 1 / (1 + Math.exp(-1.6 * (x - 0.5)));
  const lift = (o: Opt) => { const m = new Map(l.spells.map((c) => [c.name, liftSyn(c, l, o)])); return (c: Card) => m.get(c.name)!; };
  const bL = lift({}), cL = lift(ALL);
  const synB = (c: Card) => sq(bL(c).v), synC = (c: Card) => sq(cL(c).v);
  // The strict bar: weak-looking cards lose their synergy, whatever they do. The fair bar: only cards that are merely
  // on theme (a Goblin, an instant) need the bar; a payoff is judged by how much it does in THIS deck.
  const strict = (c: Card, s: number) => (s > 0.5 ? 0.5 + (s - 0.5) * clamp((pw(c) - 0.08) / 0.17) : s);
  const power = (c: Card, L: { pay: number }) => Math.max(pw(c), clamp(L.pay / 2) * 0.7);
  // Past a job's target a card gives way, unless its synergy is great (Matt). Protection (target 1) has no ceiling.
  const over = (c: Card, s: number, old = false) => { const j = job(c); if (j >= 0) return j; return old ? j : rolesOf(c).some((r) => ['ramp', 'draw', 'removal', 'wipe'].includes(r) && (stats.roles[r] ?? 0) > want[r]) ? -0.2 * (1 - s) : 0; };
  // No play data in A-D: the trap cards aren't on these EDHREC pages, so any play weight would give them away.
  const mix = (s: number, c: Card, p = pw(c), oldJob = true, w = 0.65) => w * s + (1 - w) * p + over(c, s, oldJob);
  const variant = (o: Opt, bar: 'strict' | 'fair' | 'none', oldJob = false) => { const L = lift(o); return (c: Card) => { const x = L(c), s = sq(x.v); return bar === 'strict' ? mix(strict(c, s), c, pw(c), oldJob) : mix(bar === 'fair' && x.pay < 0.5 ? strict(c, s) : s, c, bar === 'fair' ? power(c, x) : pw(c), oldJob); }; };
  const ws = wordSyn(l);
  const synE = (c: Card) => { const b = bL(c).v, w = ws(c); return sq(b < -0.6 ? Math.max(b, w - 0.6) : Math.max(b, w)); }; // links or words, whichever finds more
  // F: links, and shared words only when the reader finds nothing in the commander's own text (a blind spot it can notice).
  const cr = read(get(l.t.cmd), l.tribes), blind = ![...cr.gives.keys(), ...cr.wants.keys()].some((k) => k !== 'body' && k !== 'big' && k !== 'life' && k !== 'tapper');
  if (process.argv.includes('-v')) console.log(l.t.key, 'reader blind to commander:', blind);
  const synF = (c: Card) => (blind ? synE(c) : synB(c));
  const V: Record<string, (c: Card) => number> = {
    today: (c) => T.get(c.name)!, 'A count': (c) => mix(synA(c), c), 'B lift': (c) => mix(synB(c), c),
    'C as proposed': variant(ALL, 'strict', true), 'D fair bar': variant(ALL, 'fair'),
    'E lift+words': (c) => mix(synE(c), c, power(c, bL(c)), false), 'F lift, words if blind': (c) => mix(synF(c), c, pw(c), true), ' words only': (c) => mix(sq(ws(c)), c, pw(c), false),
    ' D -few': variant({ ...ALL, few: false }, 'fair'), ' D -strong': variant({ ...ALL, strong: false }, 'fair'), ' D -combo': variant({ ...ALL, combo: false }, 'fair'),
    ' D -member': variant({ ...ALL, member: false }, 'fair'), ' D no bar': variant(ALL, 'none'), ' A +fair job': (c) => mix(synA(c), c, pw(c), false),
    ...Object.fromEntries([0.2, 0.4, 0.65, 0.85, 1].flatMap((w) => [[` A synergy ${w}`, (c: Card) => mix(synA(c), c, pw(c), true, w)], [` B synergy ${w}`, (c: Card) => mix(synB(c), c, pw(c), true, w)], [` B fairpow ${w}`, (c: Card) => mix(synB(c), c, power(c, bL(c)), false, w)]])),
    ' power only': (c) => pw(c) + job(c), ' play only': (c) => play(c),
  };
  if (l.t.own) {
  const val = (c: Card) => mix(synF(c), c, power(c, bL(c)), false);
  console.log(`\n## ${l.t.key} tribes ${l.tribes} blind ${blind} roles ${Object.entries(want).filter(([, w]) => w).map(([r, w]) => `${r} ${stats.roles[r] ?? 0}/${w}`).join(' ')}`);
  const lift2 = LIFT[l.t.key];
  if (lift2) { const cs = l.spells.filter((c) => lift2[c.name]); const L = cs.map((c) => lift2[c.name]); console.log(`EDHREC lift agreement on ${cs.length} cards: today ${spearman(cs.map((c) => T.get(c.name)!), L).toFixed(2)}, new score ${spearman(cs.map(val), L).toFixed(2)}, new synergy part ${spearman(cs.map(synF), L).toFixed(2)}`); }
  const todayPos = new Map(today.map((x, i) => [x.card.name, i + 1]));
  [...l.spells].sort((a, b) => val(a) - val(b)).forEach((c, i) => console.log(`${String(i + 1).padStart(2)} ${c.name.padEnd(30)} ${val(c).toFixed(2)} syn ${synF(c).toFixed(2)} (B ${bL(c).v.toFixed(1)}) pow ${pw(c).toFixed(2)} job ${over(c, synF(c)).toFixed(2)} [${rolesOf(c)}] today ${todayPos.get(c.name)} real ${l.syn.has(c.name) ? Math.round(100 * l.syn.get(c.name)!) : '-'} | ${bL(c).parts.join(', ')}`));
    continue;
  }
  const real = l.spells.filter((c) => l.syn.has(c.name));
  const core = [...l.syn].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([n]) => n); // the deck's heart: its 15 highest real EDHREC synergies (a fixed cutoff left Shalai with none)
  const keep = [...new Set([...core, ...Object.keys(l.t.keep)])], cut = Object.keys(l.t.cut);
  console.log(`\n## ${l.t.key}${l.t.holdout ? '  [HOLDOUT]' : ''}  spells ${l.spells.length}, tribes ${l.tribes}, roles ${Object.entries(want).filter(([, w]) => w).map(([r, w]) => `${r} ${stats.roles[r] ?? 0}/${w}`).join(' ')}`);
  for (const [n, f] of Object.entries(V)) {
    const order = [...l.spells].sort((a, b) => f(a) - f(b)), pos = new Map(order.map((c, i) => [c.name, i + 1]));
    let win = 0; for (const k of keep) for (const c of cut) win += pos.get(k)! > pos.get(c)! ? 1 : 0;
    const auc = win / keep.length / cut.length;
    const cutN = cut.length, hit = order.slice(0, cutN).filter((c) => cut.includes(c.name)).length;
    const bad = keep.filter((k) => pos.get(k)! <= 15);
    const s = n === 'A count' ? synA : n === 'B lift' ? synB : n === 'E lift+words' ? synE : n === 'D fair bar' ? synC : undefined;
    const rho = s ? spearman(real.map(s), real.map((c) => l.syn.get(c.name)!)) : NaN;
    const at = (re: RegExp) => { const xs = cut.filter((c) => re.test(l.t.cut[c])); return xs.length ? xs.reduce((a, c) => a + pos.get(c)! / order.length, 0) / xs.length : NaN; };
    (sum[n] ||= []).push([auc, hit, cutN, bad.length, rho, at(/weak, on theme|outlet, weak/), at(/strong, off/)]);
    if (n.startsWith(' ') || (l.t.fresh && !process.argv.includes('--fresh'))) continue;
    console.log(`${n.padEnd(14)} right order ${(auc * 100).toFixed(0)}%  traps in first ${cutN}: ${hit}  hearts in first 15: ${bad.length} ${bad.join(', ')}  rho ${rho.toFixed(2)}`);
    console.log('   first 12: ' + order.slice(0, 12).map((c) => c.name + (cut.includes(c.name) ? '*' : keep.includes(c.name) ? ' (!)' : '')).join('; '));
    console.log('   traps at: ' + [...cut, ...Object.keys(l.t.keep).map((x) => x)].map((c) => `${c} ${pos.get(c)}`).join(', '));
    if (verbose && s) console.log('   top syn: ' + [...l.spells].sort((a, b) => s(b) - s(a)).slice(0, 12).map((c) => c.name).join('; '));
  }
  if (verbose && (!l.t.fresh || process.argv.includes('--fresh'))) for (const c of l.spells) console.log(`     ${c.name.padEnd(32)} real ${l.syn.has(c.name) ? Math.round(l.syn.get(c.name)! * 100) : '-'}  A ${countSyn(c, l).toFixed(0)}  B ${liftSyn(c, l, {}).v.toFixed(1)}  C ${liftSyn(c, l, ALL).v.toFixed(1)}  pow ${pw(c).toFixed(2)} job ${job(c)} [${rolesOf(c)}] ${liftSyn(c, l, ALL).parts.join(', ')}`);
}
console.log('\n## Totals: right order % (decks used while fixing rules) | fresh deck');
const pc = (x: number[][], i: number) => { const v = x.map((y) => y[i]).filter((q) => !Number.isNaN(q)); return v.length ? (100 * v.reduce((a, q) => a + q, 0) / v.length).toFixed(0) + '%' : '-'; };
const showFresh = process.argv.includes('--fresh');
for (const [n, r] of Object.entries(sum)) {
  const f = (x: number[][]) => `order ${(100 * x.reduce((a, y) => a + y[0], 0) / x.length).toFixed(0)}%  traps ${x.reduce((a, y) => a + y[1], 0)}/${x.reduce((a, y) => a + y[2], 0)}  hearts in first 15: ${x.reduce((a, y) => a + y[3], 0)}  rho ${(x.reduce((a, y) => a + y[4], 0) / x.length).toFixed(2)}  weak-on-theme at ${pc(x, 5)}  strong-off-theme at ${pc(x, 6)}`;
  console.log(`${n.padEnd(24)} ${f(r.filter((_, i) => !loaded[i].t.fresh))}` + (showFresh ? `   |   ${f(r.filter((_, i) => loaded[i].t.fresh))}` : ''));
}
