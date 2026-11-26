import { tuning } from '../config/tuning';
import { featureLabel } from './score';
import { useGoalReader, type GoalRead } from './goal';

/**
 * Reads "What do you want this deck to do?" with a small Claude model, through
 * the app's Cloudflare worker (proxy/worker.js, POST /goal; the API key lives
 * there). Answers are cached by text, so the synchronous goal functions in
 * goal.ts use the model's reading once it has arrived, and the phrase list
 * until then, or when the worker isn't set up or can't be reached.
 */

const KEY = 'goal-ai-cache-v1';
const cache = new Map<string, GoalRead>();
const pending = new Map<string, Promise<GoalRead | null>>();
const norm = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ');
let enabled = true;
let down = 0; // when the worker last said it isn't set up (skip it for a while)

try {
  const saved = JSON.parse(localStorage.getItem(KEY) || '[]') as [string, GoalRead][];
  for (const [k, v] of saved) cache.set(k, v);
} catch { /* no storage: fine */ }

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify([...cache].slice(-tuning.goal.ai.cacheSize))); } catch { /* ignore */ }
}

useGoalReader((text) => (enabled ? cache.get(norm(text)) || null : null));

/** Turns the model reading on or off (Home > settings). Off = phrase list only. */
export function setGoalAI(on: boolean) { enabled = on; }

/** Every mechanic the model may answer with: the otags the app tags and searches, text themes, roles. */
export function goalVocab(): [string, string][] {
  const keys = new Set<string>();
  for (const t of tuning.steering.otags) keys.add('otag:' + t);
  for (const ts of Object.values(tuning.goal.otags)) for (const t of ts) keys.add('otag:' + t);
  for (const fs of Object.values(tuning.goal.keywords)) for (const f of fs) if (!f.startsWith('sub:')) keys.add(f);
  return [...keys].sort().map((k) => [k, featureLabel(k)]);
}

/** Has the model read this text already? */
export function goalReadByAI(text: string): boolean {
  return enabled && cache.has(norm(text));
}

/**
 * Asks the model to read the goal (once per text). Resolves to its reading, or
 * null when it's off, unreachable or slow; callers then keep the phrase list.
 */
export function readGoalAI(text: string, commanders: string[] = []): Promise<GoalRead | null> {
  const k = norm(text);
  if (!enabled || !k || !tuning.goal.ai.endpoint) return Promise.resolve(null);
  if (cache.has(k)) return Promise.resolve(cache.get(k)!);
  if (Date.now() - down < tuning.goal.ai.retryAfterMs) return Promise.resolve(null);
  if (pending.has(k)) return pending.get(k)!;
  const p = (async () => {
    try {
      const res = await fetch(tuning.goal.ai.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal: text.trim().slice(0, 600), commanders: commanders.slice(0, 2), vocab: goalVocab() }),
        signal: AbortSignal.timeout(tuning.goal.ai.timeoutMs),
      });
      if (res.status === 503 || res.status === 403) down = Date.now();
      if (!res.ok) return null;
      const a = await res.json() as { steps?: GoalRead['steps']; avoid?: string[]; tribes?: string[] };
      const read: GoalRead = {
        steps: (a.steps || []).map((s) => ({ text: s.text, role: s.role === 'finisher' ? 'finisher' : 'engine', features: s.features || [] })),
        avoid: a.avoid || [],
        tribes: a.tribes || [],
        by: 'ai',
      };
      if (!read.steps.length && !read.avoid.length) return null; // nothing understood: the phrase list may still find something
      cache.set(k, read); persist();
      return read;
    } catch {
      return null;
    } finally {
      pending.delete(k);
    }
  })();
  pending.set(k, p);
  return p;
}

/** Waits for the model's reading, but no longer than `ms`. */
export function readGoalAIWithin(text: string, commanders: string[], ms: number): Promise<GoalRead | null> {
  return Promise.race([readGoalAI(text, commanders), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}
