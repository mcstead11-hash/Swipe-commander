import type { Deck } from '../data/types';
import { comboMode } from './combos';

/**
 * Lean activity log for macro insights across all users (Matt 2026-12-12): swipes, adds, decks made
 * and finished, with deck context. No names, emails or deck names: just the account id (set by the
 * server), card and commander names, and a few deck settings. Batched; sent by state/account.ts.
 * Read in Supabase: schema `insights` (see supabase/migrations).
 */

export type EventKind = 'swipe' | 'love' | 'add' | 'remove' | 'cut' | 'undo' | 'finish' | 'deck_created' | 'deck_full' | 'deck_deleted' | 'deck_shared' | 'share_opened' | 'share_copied' | 'visit';

export interface AppEvent {
  kind: EventKind;
  at: string; // ISO time on the device
  deck_id?: string;
  commander?: string;
  card?: string;
  data?: Record<string, string | number | boolean | undefined>;
}

const MAX_QUEUE = 500;
let queue: AppEvent[] = [];
let sender: ((batch: AppEvent[]) => Promise<void>) | undefined;
/** The kind of place this visitor first came from (engine/visits.ts), sent with everything they do. */
let source: string | undefined;
export function setEventSource(s: string | undefined) { source = s; }
let timer: ReturnType<typeof setTimeout> | undefined;

/** The deck context every event carries. */
export function deckContext(d?: Deck) {
  if (!d) return {};
  return {
    deck_id: d.id,
    commander: d.commanders.join(' + ') || undefined,
    data: { spice: d.spice, bracket: d.bracket, mode: d.mode, format: d.format ?? 'commander', combos: comboMode(d), size: deckCount(d) },
  };
}

export const deckCount = (d: Deck) => d.cards.filter((c) => c.board === 'main').reduce((s, c) => s + c.qty, 0) + d.commanders.length;

export function logEvent(kind: EventKind, d?: Deck, extra: { card?: string; commander?: string; data?: AppEvent['data'] } = {}) {
  const ctx = deckContext(d);
  queue.push({ kind, at: new Date().toISOString(), deck_id: ctx.deck_id, commander: ctx.commander ?? extra.commander, card: extra.card, data: { src: source, ...ctx.data, ...extra.data } });
  if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE); // offline for ages: keep the newest
  schedule();
}

function schedule(ms = 10_000) {
  if (!sender || timer) return;
  timer = setTimeout(() => { timer = undefined; void flushEvents(); }, queue.length >= 40 ? 0 : ms);
}

/** Send what's queued (account.ts calls this when the app goes to the background too). */
export async function flushEvents() {
  if (!sender || !queue.length) return;
  const batch = queue.splice(0, 200);
  try { await sender(batch); } catch { queue = [...batch, ...queue].slice(-MAX_QUEUE); return; }
  if (queue.length) schedule(0);
}

/** account.ts plugs in the network send once there's a server account (guest or real). */
export function setEventSender(fn: ((batch: AppEvent[]) => Promise<void>) | undefined) {
  sender = fn;
  if (fn && queue.length) schedule(1000);
}

/** For tests. */
export const pendingEvents = () => queue;
export const clearEvents = () => { queue = []; };
