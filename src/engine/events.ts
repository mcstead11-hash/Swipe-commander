import type { Deck } from '../data/types';
import { comboMode } from './combos';

/**
 * Lean activity log for macro insights across all users (Matt 2026-12-12): swipes, adds, decks made
 * and finished, with deck context. No names, emails or deck names: just the account id (set by the
 * server), card and commander names, and a few deck settings. Batched; sent by state/account.ts.
 * Read in Supabase: schema `insights` (see supabase/migrations).
 */

export type EventKind = 'swipe' | 'love' | 'add' | 'remove' | 'cut' | 'undo' | 'finish' | 'deck_created' | 'deck_full' | 'deck_deleted' | 'deck_shared' | 'share_opened' | 'share_copied' | 'visit' | 'step';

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

/** Our own checks (the Claude app's browser, automated ones) aren't people, so nothing they do is logged. */
export const isTestBrowser = (nav: { userAgent?: string; webdriver?: boolean } | undefined = globalThis.navigator) =>
  !!nav && (!!nav.webdriver || /\bClaude\/\d/.test(nav.userAgent || ''));

/** Setup steps, in order: where people get to before their first swipe (insights.setup_steps). */
export const SETUP_STEPS = ['intro', 'new', 'commander', 'goal', 'round1', 'round2', 'round3', 'vision'];
const stepsLogged = new Set<string>();
/** Each step once per deck (once per visit before there's a deck). */
export function logStep(step: string, d?: Deck) {
  const key = `${d?.id ?? ''}:${step}`;
  if (stepsLogged.has(key)) return;
  stepsLogged.add(key);
  logEvent('step', d, { data: { step } });
}

export function logEvent(kind: EventKind, d?: Deck, extra: { card?: string; commander?: string; data?: AppEvent['data'] } = {}) {
  if (isTestBrowser()) return;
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
  if (!fn || !queue.length) return;
  // Right away: someone who only glances at a shared deck is gone a second later.
  clearTimeout(timer);
  timer = undefined;
  schedule(0);
}

/** For tests. */
export const pendingEvents = () => queue;
export const clearEvents = () => { queue = []; stepsLogged.clear(); };
