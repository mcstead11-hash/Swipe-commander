// In-app feedback: bug reports and ideas, sent to the Cloudflare worker's /feedback
// route (proxy/worker.js), which files them as GitHub issues labeled bug / idea / feedback
// plus from-app. Only app details go along: no name, deck names, collection, tokens or decklists.
import { tuning } from '../config/tuning';
import type { Deck } from '../data/types';

export type FeedbackKind = 'bug' | 'idea' | 'other';
export interface FeedbackPicture { type: 'image/jpeg' | 'image/png' | 'image/webp'; data: string /* base64, no data: prefix */ }
export type FeedbackContext = Partial<Record<'version' | 'place' | 'commanders' | 'deckSize' | 'deckMode' | 'bracket' | 'spice' | 'device' | 'browser' | 'screen' | 'installed' | 'online' | 'errors', string>>;

/* ---------- What the person was doing: a short trail of screens and recent errors ---------- */
const trail: string[] = [];
const errors: string[] = [];

/** Called by the app on every screen/tab change. */
export function notePlace(place: string) {
  if (trail[trail.length - 1] === place) return;
  trail.push(place);
  while (trail.length > tuning.feedback.trail) trail.shift();
}

/** Called for crashes and uncaught errors. Keeps the message only (first line, trimmed). */
export function noteError(e: unknown) {
  const msg = String((e as Error)?.message ?? e ?? '').split('\n')[0].trim().slice(0, 160);
  if (!msg || errors[errors.length - 1] === msg) return;
  errors.push(msg);
  while (errors.length > tuning.feedback.errors) errors.shift();
}

export function resetFeedbackTrail() { trail.length = 0; errors.length = 0; }

/** Rough device and browser from the user agent, no version numbers beyond major. */
export function describeDevice(ua: string): { device: string; browser: string } {
  const device = /iPad/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet')
    : /Windows/.test(ua) ? 'Windows' : /Macintosh/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'Unknown';
  const m = (re: RegExp) => ua.match(re)?.[1];
  const browser = m(/Edg\/(\d+)/) ? `Edge ${m(/Edg\/(\d+)/)}`
    : m(/SamsungBrowser\/(\d+)/) ? `Samsung Internet ${m(/SamsungBrowser\/(\d+)/)}`
    : m(/(?:Firefox|FxiOS)\/(\d+)/) ? `Firefox ${m(/(?:Firefox|FxiOS)\/(\d+)/)}`
    : m(/CriOS\/(\d+)/) ? `Chrome ${m(/CriOS\/(\d+)/)}`
    : m(/Chrome\/(\d+)/) ? `Chrome ${m(/Chrome\/(\d+)/)}`
    : m(/Version\/(\d+)[.\d]* .*Safari/) ? `Safari ${m(/Version\/(\d+)/)}`
    : 'Unknown';
  return { device, browser };
}

const deckSize = (d: Deck) => d.cards.filter((x) => x.board === 'main').reduce((s, x) => s + x.qty, 0) + d.commanders.length;

interface Env { version: string; ua: string; width: number; height: number; installed: boolean; online: boolean }

/** The details attached to a report. The deck is the one open most recently, if any. */
export function buildContext(deck: Deck | undefined, env: Env): FeedbackContext {
  const { device, browser } = describeDevice(env.ua);
  const ctx: FeedbackContext = {
    version: env.version,
    place: trail.join(' > ') || undefined,
    device,
    browser,
    screen: `${env.width}×${env.height}`,
    installed: env.installed ? 'Yes' : 'No',
    online: env.online ? 'Yes' : 'No',
  };
  if (deck) {
    ctx.commanders = deck.commanders.join(' + ');
    ctx.deckSize = `${deckSize(deck)}/100`;
    ctx.deckMode = deck.mode === 'upgrade' ? 'Upgrade' : 'Build';
    ctx.bracket = String(deck.bracket);
    if (deck.spice) ctx.spice = String(deck.spice);
  }
  if (errors.length) ctx.errors = errors.join(' / ');
  for (const k of Object.keys(ctx) as (keyof FeedbackContext)[]) if (ctx[k] === undefined) delete ctx[k];
  return ctx;
}

export const CONTEXT_LABELS: Record<keyof FeedbackContext, string> = {
  version: 'App version', place: 'Where you were', commanders: 'Commander', deckSize: 'Deck size', deckMode: 'Deck mode', bracket: 'Bracket', spice: 'Spice',
  device: 'Device', browser: 'Browser', screen: 'Screen size', installed: 'Installed app', online: 'Online', errors: 'Recent errors',
};

export const KIND_LABEL: Record<FeedbackKind, string> = { bug: 'Bug', idea: 'Idea', other: 'Other' };

/** Plain-text version for the copy fallback (when sending isn't set up or fails). */
export function reportText(kind: FeedbackKind, message: string, ctx: FeedbackContext): string {
  const lines = (Object.keys(ctx) as (keyof FeedbackContext)[]).map((k) => `${CONTEXT_LABELS[k]}: ${ctx[k]}`);
  return [`SwipeForge ${KIND_LABEL[kind].toLowerCase()} report`, '', message.trim(), '', ...lines].join('\n');
}

/** Same checks the worker makes, so people see problems before sending. '' = fine. */
export function checkMessage(message: string): string {
  const t = message.trim();
  if (t.length < 5) return 'Tell us a little more.';
  if (t.length > tuning.feedback.maxLength) return `Keep it under ${tuning.feedback.maxLength.toLocaleString()} characters.`;
  return '';
}

/** Is the worker's feedback route switched on (false when it's unreachable or has no token yet), and do reports go to a private place? */
export async function feedbackStatus(url = tuning.feedback.url): Promise<{ ready: boolean; private: boolean }> {
  const off = { ready: false, private: false };
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return off;
    const s = await res.json();
    return { ready: !!s.ready, private: s.private === true };
  } catch { return off; }
}

export async function sendFeedback(report: { kind: FeedbackKind; message: string; context: FeedbackContext; images: FeedbackPicture[]; website?: string }, url = tuning.feedback.url): Promise<{ ok: true; number: number } | { ok: false; error: string }> {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...report, message: report.message.trim() }) });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) return { ok: true, number: body.number };
    return { ok: false, error: body.error || 'Couldn\'t send it right now. Try again in a bit.' };
  } catch {
    return { ok: false, error: 'Couldn\'t reach the feedback service. Check your connection and try again.' };
  }
}
