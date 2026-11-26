import { tuning } from '../config/tuning';
import type { Card } from '../data/types';

export interface PlanStep { text: string; features: string[]; role: 'engine' | 'finisher' }

const FINISH = /\b(swing|win|kill|finish|attack|beat|overrun|alpha|one[- ]shot|close (it|the game)|drain|burn (them|everyone)|lethal|take over)/;

/** Mechanics one phrase asks for: Scryfall otags first, then text themes. */
function phraseFeatures(t: string): string[] {
  const starts = (p: string) => new RegExp('(^|[^a-z])' + p.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).test(t); // phrase at the start of a word
  const found = new Map<string, number>(); // feature -> longest phrase that matched it (longer = more specific)
  const hit = (f: string, len: number) => found.set(f, Math.max(found.get(f) || 0, len));
  for (const [phrase, ts] of Object.entries(tuning.goal.otags)) if (starts(phrase)) ts.forEach((x) => hit('otag:' + x, phrase.length));
  for (const tag of tuning.steering.otags) if (starts(tag.replace(/-/g, ' ')) || starts(tag)) hit('otag:' + tag, tag.length);
  for (const [phrase, feats] of Object.entries(tuning.goal.keywords)) if (starts(phrase)) feats.forEach((f) => hit(f, phrase.length));
  // Most specific first; otags before text themes on ties.
  return [...found].sort((a, b) => b[1] - a[1] || Number(b[0].startsWith('otag:')) - Number(a[0].startsWith('otag:'))).map(([f]) => f);
}

/**
 * A win plan split into steps ("make artifact tokens | use them for value |
 * animate them | swing out"), each with its mechanics. The last step, or any
 * step about attacking/winning, is the finisher; the rest are the engine.
 */
export function goalPlan(text: string): PlanStep[] {
  const t = text.toLowerCase().replace(/\b(i want to|i'd like to|i wanna|my deck should|the deck should|want to)\b/g, ' ');
  const parts = t.split(/[,;.!]|\b(?:and then|then|before|after|so that|so|until|while|to|and|by|into)\b/).map((x) => x?.trim()).filter((x): x is string => !!x && x.length > 1);
  const steps = parts.map((p) => ({ text: p, features: phraseFeatures(p), role: 'engine' as PlanStep['role'] })).filter((x) => x.features.length);
  steps.forEach((x, i) => { if (FINISH.test(x.text) || (i === steps.length - 1 && steps.length > 1)) x.role = 'finisher'; });
  return steps;
}

/** Turns "what do you want this deck to do?" into mechanic keys (same as theme chips), every step of the plan represented early. */
export function goalFeatures(text: string, pool: Card[] = []): string[] {
  const t = text.toLowerCase();
  if (!t.trim()) return [];
  const out: string[] = [];
  const add = (f: string) => { if (!out.includes(f)) out.push(f); };
  // Round-robin over the plan's steps so each step gets a mechanic near the front (goal searches and round 1 use the first few).
  const steps = goalPlan(text).map((x) => x.features);
  for (let i = 0; steps.some((f) => f[i]); i++) for (const f of steps) if (f[i]) add(f[i]);
  // Phrases that span the clause split ("opponents stuff", "extra combat").
  phraseFeatures(t).forEach(add);
  // Creature types: "elves" -> sub:elf, "zombies" -> sub:zombie, when cards with that type exist
  const subs = new Set(pool.flatMap((c) => (c.typeLine.split(' — ')[1] || '').toLowerCase().split(/\s+/).filter(Boolean)));
  for (const raw of t.split(/[^a-z-]+/)) {
    for (const w of singulars(raw)) if (w.length > 2 && subs.has(w)) add('sub:' + w);
  }
  return out;
}

function singulars(w: string): string[] {
  const out = [w];
  if (w.endsWith('ves')) out.push(w.slice(0, -3) + 'f');
  if (w.endsWith('ies')) out.push(w.slice(0, -3) + 'y');
  if (w.endsWith('es')) out.push(w.slice(0, -2));
  if (w.endsWith('s')) out.push(w.slice(0, -1));
  if (w === 'men') out.push('man');
  return out;
}

/**
 * Goal chips ordered by fit: chips the commander's own text fits come first,
 * then by how many pool cards share the chip's mechanics. Ties keep config order.
 */
export function rankChips(chips: string[], commanders: Card[], pool: Card[], featuresOf: (c: Card) => string[]): string[] {
  const cmd = commanders.map((c) => new Set(featuresOf(c)));
  const poolF = pool.map((c) => new Set(featuresOf(c)));
  const score = (chip: string) => {
    const fs = goalFeatures(chip);
    const fits = (set: Set<string>) => fs.some((f) => set.has(f));
    return cmd.filter(fits).length * tuning.goal.chipCommanderWeight + poolF.filter(fits).length;
  };
  return chips.map((c, i) => ({ c, i, s: score(c) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.c);
}
