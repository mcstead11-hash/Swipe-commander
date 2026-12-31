import { branchNo } from './lean';
import { tuning } from '../config/tuning';
import type { Card, Deck } from '../data/types';
import { cached } from '../data/cards';
import { steerFeatures, isSideTheme } from './steer';
import { themesOf } from './themes';
import { featuresOf } from './roles';

/**
 * Trait contrast: learn WHICH part of your picks you want.
 *
 * A pick has several traits at once (a Hydra is a creature type, an {X} cost and a +1/+1 counters card).
 * Steering on its own pulls toward all of them, so the feed offers other {X} cards. When you then skip
 * cards that share one of your picks' common traits (the {X} cost) but miss another one (Hydra), that's
 * evidence the missing trait is what you're after and the shared one isn't enough on its own.
 * The missing trait becomes "wanted" (cards with it are pulled up) and the shared one a "decoy" (cards that
 * only have the decoy are pushed down, and its pull from your picks fades). Nothing is hidden: it only steers.
 * Picking a card without the wanted trait weakens it again on its own (it stops being common to your picks).
 * Config: tuning.steering.contrast.
 */

/** Traits a card can be wanted for: its steering mechanics plus its own creature types and an {X} cost. */
export function traitsOf(card: Card): string[] {
  const out = new Set(steerFeatures(card));
  const faces = card.typeLine.split(' // ');
  for (const face of faces) {
    const [types, subs] = face.split(/\s+—\s+|\s+-\s+/);
    if (!/\bCreature\b/.test(types || '')) continue;
    for (const t of (subs || '').split(' ')) if (t) out.add('sub:' + t.toLowerCase());
  }
  if (/\{X\}/.test(card.manaCost || '')) out.add('cost:x');
  return [...out];
}

export interface Contrast {
  /** Traits your picks share that the cards you skipped were missing (0-1). */
  want: Map<string, number>;
  /** Traits your picks share that the skipped cards had anyway: not enough on their own (0-1). */
  decoy: Map<string, number>;
}

interface Swiped { traits: Set<string>; w: number; id: number }

function recent(deck: Deck): { picks: Swiped[]; skips: Swiped[] } {
  const S = tuning.steering, C = S.contrast;
  const picks: Swiped[] = [], skips: Swiped[] = [];
  let age = 0;
  for (let i = deck.history.length - 1; i >= 0 && age < C.window; i--) {
    const a = deck.history[i];
    if (branchNo(a)) continue;
    let kind: 'pick' | 'skip' | undefined, mult = 1;
    if (a.kind === 'swipe') { if (a.dir === 'right') { kind = 'pick'; if (a.strong) mult = 1.5; } else if (a.dir === 'left') { kind = 'skip'; mult = a.strong ? 2 : a.learnScale ?? 1; } } // a no blamed on quality says little about which part you want
    else if ((a.kind === 'add' && !a.quiet) || a.kind === 'superLike') kind = 'pick';
    else continue;
    const card = kind ? cached(a.name) : undefined;
    // Picks fade slowly (you're still after what you picked a while ago); skips fade like steering.
    if (card && kind) (kind === 'pick' ? picks : skips).push({ traits: new Set(traitsOf(card)), w: mult * Math.pow(0.5, age / (kind === 'pick' ? C.pickHalfLife : S.halfLife)), id: i });
    age++;
  }
  return { picks, skips };
}

/**
 * The traits of a pick that count here: mechanics and themes from that one card, but a creature type only
 * when another recent pick shares it (one Elf Druid that proliferates isn't a vote for Elves).
 */
function pickTraits(p: Swiped, picks: Swiped[]): Set<string> {
  const out = new Set<string>();
  for (const t of p.traits) if (!t.startsWith('sub:') || picks.some((q) => q !== p && q.traits.has(t))) out.add(t);
  return out;
}

/** What a skip shares with a pick, and what of the pick it misses. */
function split(core: Set<string>, traits: Set<string>): { shared: string[]; missing: string[] } {
  const shared: string[] = [], missing: string[] = [];
  for (const t of core) (traits.has(t) ? shared : missing).push(t);
  return { shared, missing };
}

const memo = new WeakMap<Deck['history'], Contrast | null>();

/**
 * Each skip is held against each recent pick. Shares some of the pick's traits but misses others: the missing ones
 * are what you wanted from that pick, the shared ones weren't enough. One pick is enough (Evolution Sage: skip a
 * couple of landfall cards and it learns you took it for proliferate). Picks that have the shared trait without the
 * wanted one count against the lesson (you also like that trait on its own).
 */
export function contrast(deck: Deck): Contrast | undefined {
  const C = tuning.steering.contrast;
  if (!C.on) return undefined;
  const hit = memo.get(deck.history);
  if (hit !== undefined) return hit ?? undefined;
  const { picks, skips } = recent(deck);
  const want = new Map<string, number>(), decoy = new Map<string, number>();
  const seen = new Map<string, Set<number>>(); // which skips back each decoy: one skip on its own is ambiguous
  const cores = picks.map((p) => pickTraits(p, picks));
  for (const s of skips) {
    // The pick this skip looks most like (the most shared traits) is the one it's being compared with.
    let best: { shared: string[]; missing: string[]; w: number } | undefined;
    picks.forEach((p, i) => {
      const { shared, missing } = split(cores[i], s.traits);
      if (!shared.length || !missing.length) return;
      if (!best || shared.length * p.w > best.shared.length * best.w) best = { shared, missing, w: p.w };
    });
    if (!best) continue;
    const e = s.w * Math.min(1, best.w);
    for (const t of best.missing) want.set(t, (want.get(t) || 0) + e);
    for (const t of best.shared) { decoy.set(t, (decoy.get(t) || 0) + e); seen.set(t, (seen.get(t) || new Set()).add(s.id)); }
  }
  // It takes two skips that both had the trait (one could be about that card), unless it was a "definitely not".
  const strongNo = skips.some((s) => s.w >= 1.5);
  if (!strongNo && ![...seen.values()].some((v) => v.size >= C.minSkips)) { memo.set(deck.history, null); return undefined; }
  if (!want.size) { memo.set(deck.history, null); return undefined; }
  // Picks with a decoy trait but none of the wanted ones: you do like that trait on its own.
  for (const p of picks) {
    if ([...want.keys()].some((t) => p.traits.has(t))) continue;
    const hits = [...decoy.keys()].filter((t) => p.traits.has(t));
    if (!hits.length) continue;
    for (const t of hits) decoy.set(t, (decoy.get(t) || 0) - C.counter * p.w);
    for (const t of want.keys()) want.set(t, (want.get(t) || 0) - C.counter * p.w);
  }
  const out: Contrast = { want: new Map(), decoy: new Map() };
  for (const t of new Set([...want.keys(), ...decoy.keys()])) {
    const v = ((want.get(t) || 0) - (decoy.get(t) || 0)) / C.fullAt;
    if (v > 0) out.want.set(t, Math.min(1, v));
    else if (v < 0) out.decoy.set(t, Math.min(1, -v));
  }
  const res = out.want.size ? out : undefined; // a decoy only means something next to a trait you do want
  memo.set(deck.history, res ?? null);
  return res;
}

/**
 * Contrast score for a card (-1..1): having a wanted trait pulls it up; having only decoy traits
 * (and none of the wanted ones) pushes it down. `trait` is the strongest wanted trait it has.
 */
export function contrastScore(card: Card, c: Contrast): { value: number; trait?: string } {
  const C = tuning.steering.contrast;
  const traits = traitsOf(card);
  let has = 0, trait: string | undefined, dec = 0;
  for (const t of traits) {
    const v = c.want.get(t);
    if (v && v > has) { has = v; trait = t; }
    dec = Math.max(dec, c.decoy.get(t) || 0);
  }
  if (has) return { value: C.pull * has, trait };
  if (dec) return { value: -C.push * dec * Math.max(...c.want.values()) };
  return { value: 0 };
}

/** How much a goal/vision boost on these features should back off: all of them are decoys (1 = keep it all). */
export function decoyRelax(features: string[], c: Contrast | undefined): number {
  if (!c || !features.length) return 1;
  const C = tuning.steering.contrast;
  let least = 1;
  for (const f of features) least = Math.min(least, c.decoy.get(f) || 0);
  return least > 0 ? Math.max(C.relaxFloor, 1 - least) : 1;
}

/**
 * Is this a card with only the part of your picks you've shown you don't want on its own (a decoy, no wanted trait)? Then it's about what the
 * card is (fit), not how good it is, so it shouldn't raise the theme's Quality bar.
 */
export function missesShared(deck: Deck, card: Card): boolean {
  const c = contrast(deck);
  if (!c) return false;
  const traits = traitsOf(card);
  const at = tuning.steering.contrast.blameAt; // only once the lesson is clear, so a few weak cards can't talk it into existence
  return traits.some((t) => (c.decoy.get(t) || 0) >= at) && !traits.some((t) => c.want.has(t)) && Math.max(...c.want.values()) >= at;
}

/* ---------- Split probe: show each part of a multi-theme pick, then lean toward the part you take ----------
 * Pick a card with two themes (landfall and proliferate) and the feed would mostly show whichever theme it already
 * leans on, so you never get to say yes to the other one. For a while after such a pick, the feed shows both themes
 * in turn, evenly at first; each yes or no on a theme's cards moves the split toward the side you keep taking.
 * Strong picks (swipe up, 🎯) always start one; a normal pick starts one when it brings a theme the deck barely has.
 * Config: tuning.steering.contrast.probe.
 */

export interface Probe { pick: string; themes: string[]; shown: number[]; share: number[]; since: number }

/** The deck's main-deck count of a theme. */
function deckThemeCount(deck: Deck, key: string): number {
  let n = 0;
  for (const dc of deck.cards) { if (dc.board !== 'main') continue; const c = cached(dc.name); if (c && themesOf(c).includes(key)) n += dc.qty; }
  return n;
}

const probeMemo = new WeakMap<Deck['history'], Probe | null>();

export function splitProbe(deck: Deck): Probe | undefined {
  const P = tuning.steering.contrast.probe;
  if (!tuning.steering.contrast.on || !P.on) return undefined;
  const hit = probeMemo.get(deck.history);
  if (hit !== undefined) return hit ?? undefined;
  let res: Probe | undefined;
  const h = deck.history;
  // The newest pick (within the probe's length) that has two or more real themes.
  for (let i = h.length - 1, age = 0; i >= 0 && age < P.length && !res; i--) {
    const a = h[i];
    if (a.kind !== 'swipe' && a.kind !== 'add' && a.kind !== 'superLike') continue;
    if ((a.kind === 'add' && a.quiet) || branchNo(a)) continue;
    age++;
    const isPick = a.kind === 'superLike' || a.kind === 'add' || a.dir === 'right';
    if (!isPick) continue;
    const card = cached(a.name);
    if (!card) continue;
    const themes = themesOf(card).filter((k) => isSideTheme('theme:' + k)).slice(0, P.maxThemes);
    if (themes.length < 2) continue;
    const strong = a.kind === 'superLike' || (a.kind === 'swipe' && !!a.strong) || !!deck.vision?.perfect?.includes(a.name);
    if (!strong && !themes.some((k) => deckThemeCount(deck, k) <= P.newThemeUnder)) continue;
    // What you did with each theme's cards since that pick.
    const shown = themes.map(() => 0), yes = themes.map(() => 0), no = themes.map(() => 0);
    let since = 0;
    for (let j = i + 1; j < h.length; j++) {
      const b = h[j];
      if (b.kind !== 'swipe' || branchNo(b)) continue;
      since++;
      const c = cached(b.name);
      if (!c) continue;
      const ts = themesOf(c);
      themes.forEach((k, x) => {
        if (!ts.includes(k)) return;
        shown[x]++;
        if (b.dir === 'right') yes[x] += b.strong ? 2 : 1;
        else if (b.dir === 'left') no[x] += b.strong ? 2 : (b.learnScale ?? 1);
      });
    }
    // Even at first, then toward what you take (a yes counts for a theme, a no against).
    const pref = themes.map((_, x) => (1 + yes[x]) / (2 + yes[x] + no[x]));
    const sum = pref.reduce((s, v) => s + v, 0);
    res = { pick: card.name, themes, shown, share: pref.map((v) => v / sum), since };
  }
  probeMemo.set(deck.history, res ?? null);
  return res;
}

/** Which theme the probe wants next: the one furthest behind its share (undefined when the probe is done). */
export function probeTheme(p: Probe, ahead = 0): string | undefined {
  const P = tuning.steering.contrast.probe;
  if (Math.max(...p.share) >= P.settledAt || p.since + ahead >= P.length) return undefined; // settled or over: steering takes it from here
  // `ahead` = cards already queued in front of this one (assumed to follow the same split), so the queue alternates too.
  const shown = p.shown.slice();
  let key: string | undefined;
  for (let step = 0; step <= ahead; step++) {
    const total = shown.reduce((s, v) => s + v, 0) + 1;
    let best = -Infinity, x0 = 0;
    p.themes.forEach((k, x) => { const d = p.share[x] * total - shown[x]; if (d > best) { best = d; key = k; x0 = x; } });
    shown[x0]++;
  }
  return key;
}

/** Is this card one of the probe theme's cards (and a real one, not a passing mention)? */
export const hasTheme = (card: Card, key: string) => featuresOf(card).includes('theme:' + key);
