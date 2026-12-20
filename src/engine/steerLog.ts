import { tuning } from '../config/tuning';
import type { Card, Deck, Settings, SwipeDir } from '../data/types';
import type { Scored } from './score';
import { spiceOf, featureLabel } from './score';
import type { Momentum } from './steer';

/**
 * Admin-only steering log: what each card on the swipe screen was picked for, and what each swipe taught the feed.
 * Off for everyone; Matt turns it on per device (tap the version line on Profile 7 times). It lives in this
 * browser only (localStorage), is never sent anywhere, and keeps the last tuning.steerLog.keep entries.
 */

export interface LogEntry {
  at: number;
  deck: string; // deck id
  kind: 'show' | 'swipe' | 'undo';
  title: string;
  lines: string[];
}

const ADMIN_KEY = 'sf-admin';
const LOG_KEY = 'sf-steer-log';
const store = () => (typeof localStorage === 'undefined' ? undefined : localStorage);

export function adminOn(): boolean {
  try { return store()?.getItem(ADMIN_KEY) === '1'; } catch { return false; }
}

export function setAdmin(on: boolean) {
  try { if (on) store()?.setItem(ADMIN_KEY, '1'); else { store()?.removeItem(ADMIN_KEY); store()?.removeItem(LOG_KEY); } } catch { /* private mode */ }
  entries = on ? load() : [];
  emit();
}

let entries: LogEntry[] = load();
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };

function load(): LogEntry[] {
  try { return adminOn() ? JSON.parse(store()?.getItem(LOG_KEY) || '[]') : []; } catch { return []; }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { store()?.setItem(LOG_KEY, JSON.stringify(entries)); } catch { /* full */ } }, 300);
}

export function logEntries(): LogEntry[] { return entries; }
export function subscribeLog(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

export function addEntry(e: Omit<LogEntry, 'at'>) {
  if (!adminOn()) return;
  entries = [...entries, { ...e, at: Date.now() }].slice(-tuning.steerLog.keep);
  save();
  emit();
}

export function clearLog(deckId?: string) {
  entries = deckId ? entries.filter((e) => e.deck !== deckId) : [];
  save();
  emit();
}

/** Plain text of a deck's log, oldest first, for pasting into a bug report or a chat. */
export function logText(list: LogEntry[]): string {
  return list.map((e) => `[${new Date(e.at).toLocaleTimeString()}] ${e.title}\n${e.lines.map((l) => '  ' + l).join('\n')}`).join('\n\n');
}

const num = (x: number) => (x > 0 ? '+' : '') + (Math.abs(x) >= 10 ? x.toFixed(0) : x.toFixed(1));
const label = (f: string) => { try { return featureLabel(f); } catch { return f; } };

/** Each signal's share of the score (value × weight), biggest first. */
export function contributions(s: Scored, deck: Deck): [string, number][] {
  const w: Record<string, number> = { ...tuning.weights, ...spiceOf(deck).weights };
  return Object.entries(s.signals)
    .map(([k, v]) => [k, v * (w[k] ?? 0)] as [string, number])
    .filter(([k, c]) => Math.abs(c) >= 0.05 && k !== 'jitter')
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
}

/** Why the card now on screen came up: where it sits in the ranking, its biggest signals, its grades. */
export function describeShown(s: Scored, deck: Deck, ranked: Scored[], why: string[]): Omit<LogEntry, 'at'> {
  const pos = ranked.findIndex((r) => r.card.name === s.card.name);
  const lines: string[] = [];
  lines.push(`${pos >= 0 ? `#${pos + 1} of ${ranked.length}` : 'Not in the ranking'} · score ${s.score.toFixed(1)}${s.grades ? ` · Quality ${s.grades.quality.toFixed(1)} / Fit ${s.grades.fit?.toFixed(1) ?? 'n/a'} (gates ×${s.grades.qGate.toFixed(2)} / ×${s.grades.fGate.toFixed(2)})` : ''}`);
  if (pos >= tuning.feed.sampleTopN) lines.push(`Picked from deeper than the top ${tuning.feed.sampleTopN}: wildcard, side theme, role gap or land slot`);
  for (const w of why) lines.push(w);
  const parts = contributions(s, deck).slice(0, tuning.steerLog.signals);
  if (parts.length) lines.push('Signals: ' + parts.map(([k, c]) => `${k} ${num(c)}`).join(', '));
  if (s.reasons.length) lines.push('Why text: ' + s.reasons.slice(0, 3).join(' | '));
  const top = ranked.slice(0, tuning.steerLog.top).map((r) => `${r.card.name} ${r.score.toFixed(1)}`);
  if (top.length) lines.push('Top now: ' + top.join(', '));
  return { deck: deck.id, kind: 'show', title: `Shown: ${s.card.name}`, lines };
}

const SWIPE_WORD: Record<SwipeDir, [string, string]> = { left: ['Skip', 'Not For This Deck'], right: ['Add', 'Love It'], up: ['Maybe', 'Maybe'] };

/** What one swipe changed underneath: taste, quality bars, stars, skip state, and the steering pull after it. */
export function describeSwipe(card: Card | undefined, name: string, dir: SwipeDir, strong: boolean, before: Deck, after: Deck,
  settingsBefore: Settings, settingsAfter: Settings, m?: Momentum | null): Omit<LogEntry, 'at'> {
  const lines: string[] = [];
  const act = after.history[after.history.length - 1];
  const sw = act?.kind === 'swipe' && act.name === name ? act : undefined;
  if (sw?.blame) lines.push(`No blamed on ${sw.blame}${sw.learnScale !== undefined && sw.learnScale !== 1 ? ` (theme learning ×${sw.learnScale.toFixed(2)})` : ''}`);
  // Taste on this card's features (the rest only fade a little each swipe).
  const feats = sw?.features ?? [];
  const taste = feats
    .map((f) => [f, before.affinity[f] || 0, after.affinity[f] || 0] as const)
    .filter(([, a, b]) => Math.abs(b - a) >= 0.01)
    .sort((x, y) => Math.abs(y[2] - y[1]) - Math.abs(x[2] - x[1]))
    .slice(0, tuning.steerLog.signals);
  if (taste.length) lines.push('Deck taste: ' + taste.map(([f, a, b]) => `${label(f)} ${a.toFixed(2)}→${b.toFixed(2)}`).join(', '));
  const bars = Object.keys({ ...before.qualityBars, ...after.qualityBars })
    .filter((k) => (before.qualityBars?.[k] ?? 0) !== (after.qualityBars?.[k] ?? 0))
    .map((k) => `${label(k)} ${(before.qualityBars?.[k] ?? 0).toFixed(2)}→${(after.qualityBars?.[k] ?? 0).toFixed(2)}`);
  if (bars.length) lines.push('Quality bar: ' + bars.join(', '));
  const starred = (after.vision?.starred || []).filter((f) => !(before.vision?.starred || []).includes(f));
  if (starred.length) lines.push('Starred themes: ' + starred.map(label).join(', '));
  if (dir === 'left') {
    const n = after.skips?.[name]?.n ?? 1;
    lines.push(n >= 2 ? 'Blacklisted for this deck' : `Rests ${tuning.feed.resurfaceAfter} swipes, then may come back once`);
    const rb = settingsBefore.rejected?.[name]?.decks.length ?? 0, ra = settingsAfter.rejected?.[name]?.decks.length ?? 0;
    if (ra !== rb) lines.push(`Passed on in ${ra} deck${ra === 1 ? '' : 's'} (cross-deck push-down from 2)`);
  }
  if (m) {
    const pull = [...m.pull].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, tuning.steerLog.signals);
    if (pull.length) lines.push('Steering pull: ' + pull.map(([f, v]) => `${label(f)} ${num(v)}`).join(', '));
    const want = [...(m.contrast?.want ?? [])].filter(([, v]) => v > 0.05).map(([f, v]) => `${label(f)} ${v.toFixed(2)}`);
    const decoy = [...(m.contrast?.decoy ?? [])].filter(([, v]) => v > 0.05).map(([f, v]) => `${label(f)} ${v.toFixed(2)}`);
    if (want.length) lines.push('Learned you want: ' + want.join(', '));
    if (decoy.length) lines.push('Not enough alone: ' + decoy.join(', '));
    if (m.tribes?.size) lines.push('Steering creature types: ' + [...m.tribes].map(label).join(', '));
  }
  if (!card) lines.push('Card not in the cache, so its features are unknown');
  return { deck: after.id, kind: 'swipe', title: `${SWIPE_WORD[dir][strong ? 1 : 0]}: ${name}`, lines };
}
