import { tuning } from '../config/tuning';
import type { RejectEntry, Settings } from '../data/types';

/**
 * Cards you keep saying no to across decks (settings.rejected). A card skipped in several different decks
 * slides down every feed, a little more for each deck. It's never hidden, and picking it later wins it back.
 * Mostly invisible: only the card's "why" text mentions it.
 */

/** How many decks' worth of no still counts against a card after picks forgive some of it. */
export function rejectCount(e: RejectEntry | undefined): number {
  if (!e) return 0;
  return Math.max(0, e.decks.length - (e.picks || 0) * tuning.rejected.pickForgives);
}

/** 0 until a card is skipped in `minDecks` different decks, then 1, 2... up to `maxSteps`. */
export function rejectSteps(settings: Settings, name: string): number {
  const R = tuning.rejected;
  if (!R.on) return 0;
  const n = rejectCount(settings.rejected?.[name]);
  return n < R.minDecks ? 0 : Math.min(R.maxSteps, n - R.minDecks + 1);
}

/** Keeps the record from growing forever: the least recently touched entries go first. */
function prune(rec: Record<string, RejectEntry>): Record<string, RejectEntry> {
  const keys = Object.keys(rec);
  if (keys.length <= tuning.rejected.maxCards) return rec;
  const keep = keys.sort((a, b) => rec[b].at - rec[a].at).slice(0, tuning.rejected.maxCards);
  return Object.fromEntries(keep.map((k) => [k, rec[k]]));
}

/** The record after skipping `name` in deck `deckId` (a deck only counts once per card). */
export function noteReject(rec: Settings['rejected'], name: string, deckId: string, now = Date.now()): Record<string, RejectEntry> {
  const e = rec?.[name];
  if (e?.decks.includes(deckId)) return { ...rec, [name]: { ...e, at: now } };
  return prune({ ...rec, [name]: { decks: [...(e?.decks || []), deckId].slice(-20), ...(e?.picks ? { picks: e.picks } : {}), at: now } });
}

/** The record after picking `name` (swiped yes or added): it earns back some of the penalty. Unchanged if it was never rejected. */
export function notePick(rec: Settings['rejected'], name: string, now = Date.now()): Settings['rejected'] {
  const e = rec?.[name];
  if (!e || rejectCount(e) === 0) return rec;
  return { ...rec, [name]: { ...e, picks: (e.picks || 0) + 1, at: now } };
}

/** Sets one card's entry back (undo): `prev` null = it had none. */
export function restoreReject(rec: Settings['rejected'], name: string, prev: RejectEntry | null): Settings['rejected'] {
  const next = { ...(rec || {}) };
  if (prev) next[name] = prev;
  else delete next[name];
  return next;
}

/** Two devices' records combined (sync): every deck either one saw, the most picks, the latest touch. */
export function mergeRejected(a: Settings['rejected'], b: Settings['rejected']): Settings['rejected'] {
  if (!a) return b;
  if (!b) return a;
  const out: Record<string, RejectEntry> = { ...a };
  for (const [name, y] of Object.entries(b)) {
    const x = out[name];
    out[name] = !x ? y : { decks: [...new Set([...x.decks, ...y.decks])].slice(-20), ...(Math.max(x.picks || 0, y.picks || 0) ? { picks: Math.max(x.picks || 0, y.picks || 0) } : {}), at: Math.max(x.at, y.at) };
  }
  return prune(out);
}
