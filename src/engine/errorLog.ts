import { tuning } from '../config/tuning';
import { describeDevice } from './feedback';

/**
 * Error reporting (Matt 2026-12-14): crashes, uncaught errors, loads that hang and card sites that
 * fail are sent to Supabase (public.app_errors, insert-only) so bugs show up before anyone reports
 * them. Admin-only views in the `insights` schema read them (insights.errors, insights.errors_recent).
 *
 * App details only: kind, message, the screen trail, version, device, browser, online. Never names,
 * deck names, decklists, collection or tokens. A deck's commander goes along for deck-load problems,
 * as the activity log already does. Each distinct problem is sent once per page load, with a cap.
 */

export type ErrorKind = 'crash' | 'error' | 'stuck' | 'source';

export interface ErrorReport {
  kind: ErrorKind;
  at: string; // device time, ISO
  message: string;
  place?: string; // where it happened (screen or load name)
  version?: string;
  device?: string;
  browser?: string;
  online?: boolean;
  data?: Record<string, string | number | boolean | undefined>;
}

declare const __APP_VERSION__: string;
const appVersion = () => (typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev');

let queue: ErrorReport[] = [];
const seen = new Set<string>();
let sent = 0;
let sender: ((batch: ErrorReport[]) => Promise<void>) | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let currentPlace = '';

/** The app calls this on every screen change, so a report says where it happened. */
export function setErrorPlace(place: string) { currentPlace = place; }

/** Browser noise that isn't ours: extensions, cross-origin scripts, resize observers. */
const NOISE = /^(Script error\.?|ResizeObserver loop|Non-Error promise rejection captured)|chrome-extension:|moz-extension:|safari-extension:/i;

/** One line, trimmed, no URLs' query strings (they can carry search text). */
export function cleanMessage(e: unknown): string {
  const raw = e instanceof Error ? `${e.name && e.name !== 'Error' ? e.name + ': ' : ''}${e.message}` : String((e as { message?: unknown })?.message ?? e ?? '');
  return raw.split('\n')[0].replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, '$1').trim().slice(0, tuning.errorLog.maxMessage);
}

/** Note a problem. Same kind + message is sent once per page load; at most tuning.errorLog.perSession in all. */
export function reportError(kind: ErrorKind, e: unknown, extra: { place?: string; data?: ErrorReport['data'] } = {}) {
  const message = cleanMessage(e);
  if (!message || NOISE.test(message)) return;
  const key = kind + '|' + message;
  if (seen.has(key) || sent + queue.length >= tuning.errorLog.perSession) return;
  seen.add(key);
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const { device, browser } = describeDevice(nav?.userAgent || '');
  queue.push({
    kind, at: new Date().toISOString(), message,
    place: (extra.place || currentPlace || undefined)?.slice(0, 120),
    version: appVersion().slice(0, 40), device, browser,
    online: nav ? nav.onLine !== false : undefined,
    data: extra.data,
  });
  schedule();
}

function schedule(ms = tuning.errorLog.batchMs) {
  if (!sender || timer || !queue.length) return;
  timer = setTimeout(() => { timer = undefined; void flushErrors(); }, ms);
}

export async function flushErrors() {
  if (!sender || !queue.length) return;
  const batch = queue.splice(0, 20);
  try { await sender(batch); sent += batch.length; } catch { queue = [...batch, ...queue]; return; }
  if (queue.length) schedule(0);
}

/** account.ts plugs in the network send once there's a server account (guest or real). */
export function setErrorSender(fn: ((batch: ErrorReport[]) => Promise<void>) | undefined) {
  sender = fn;
  if (fn && queue.length) schedule(1000);
}

/** For tests. */
export const pendingErrors = () => queue;
export const resetErrorLog = () => { queue = []; seen.clear(); sent = 0; currentPlace = ''; clearTimeout(timer); timer = undefined; sender = undefined; };
