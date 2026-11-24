import { tuning } from '../config/tuning';
import type { Card } from '../data/types';

/** Turns "what do you want this deck to do?" into mechanic keys (same as theme chips). */
export function goalFeatures(text: string, pool: Card[] = []): string[] {
  const t = text.toLowerCase();
  if (!t.trim()) return [];
  const out = new Set<string>();
  for (const [phrase, feats] of Object.entries(tuning.goal.keywords)) {
    if (t.includes(phrase)) feats.forEach((f) => out.add(f));
  }
  // Creature types: "elves" -> sub:elf, "zombies" -> sub:zombie, when cards with that type exist
  const subs = new Set(pool.flatMap((c) => (c.typeLine.split(' — ')[1] || '').toLowerCase().split(/\s+/).filter(Boolean)));
  for (const raw of t.split(/[^a-z-]+/)) {
    for (const w of singulars(raw)) if (w.length > 2 && subs.has(w)) out.add('sub:' + w);
  }
  return [...out];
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
