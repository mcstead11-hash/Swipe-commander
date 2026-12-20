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

/** One labeled row of an entry: plain text, or a list of named items with an up/down tone. */
export interface LogRow {
  label: string;
  text?: string;
  items?: { name: string; value?: string; tone?: 'up' | 'down' }[];
}

export interface LogEntry {
  at: number;
  deck: string; // deck id
  kind: 'show' | 'swipe' | 'undo';
  action: string; // Shown, Add, Skip, Love It, Not For This Deck, Maybe, Undo
  card: string;
  summary?: string; // one short line under the title
  rows: LogRow[];
  more?: LogRow[]; // detail rows, folded away until tapped
}

const ADMIN_KEY = 'sf-admin';
const LOG_KEY = 'sf-steer-log-2'; // v2: labeled rows (v1 entries were plain lines)
const store = () => (typeof localStorage === 'undefined' ? undefined : localStorage);

export function adminOn(): boolean {
  try { return store()?.getItem(ADMIN_KEY) === '1'; } catch { return false; }
}

export function setAdmin(on: boolean) {
  try { if (on) store()?.setItem(ADMIN_KEY, '1'); else { store()?.removeItem(ADMIN_KEY); store()?.removeItem(LOG_KEY); store()?.removeItem('sf-steer-log'); } } catch { /* private mode */ }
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

const rowText = (r: LogRow) => `${r.label}: ${r.text ?? (r.items || []).map((x) => (x.tone === 'up' ? '↑ ' : x.tone === 'down' ? '↓ ' : '') + x.name + (x.value ? ` ${x.value}` : '')).join(', ')}`;

/** Plain text of a deck's log, oldest first, for pasting into a bug report or a chat. */
export function logText(list: LogEntry[]): string {
  return list.map((e) => [`[${new Date(e.at).toLocaleTimeString()}] ${e.action}: ${e.card}`, ...(e.summary ? [e.summary] : []),
    ...[...e.rows, ...(e.more || [])].map(rowText)].join('\n  ')).join('\n\n');
}

const num = (x: number) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(1);
// featureLabel plurals some types oddly ("Sorcerys"); fix that here.
const label = (f: string) => { let l: string; try { l = featureLabel(f); } catch { l = f; } return l.replace(/([^aeiou])ys$/i, '$1ies'); };
const tone = (x: number) => (x > 0 ? 'up' : 'down') as 'up' | 'down';

/** Plain names for score signals (engine/score.ts). Anything missing shows its key. */
export const SIGNAL_NAMES: Record<string, string> = {
  goal: 'Your goal', goalAvoid: 'Goal says no', vision: 'Deck vision', visionPerfect: 'Perfect-fit theme', steer: 'Recent swipes',
  mechanicOverlap: 'Shares your picks\' themes', affinity: 'Your taste', theme: 'Matches a theme', tribe: 'Creature type',
  lookingFor: 'Like your 🎯 card', 'lookingFor.found': 'Like your 🎯 card', 'lookingFor.otag': 'Tagged like your 🎯 card',
  'edhrec.synergy': 'EDHREC synergy', 'edhrec.inclusion': 'EDHREC play rate', 'edhrec.theme': 'EDHREC theme page', 'edhrec.budget': 'EDHREC budget list',
  'scryfall.popularity': 'Popularity', 'userDecks.frequency': 'In your favorite decks', 'history.picked': 'Picked in other decks',
  'spellbook.combo': 'Combo piece', comboSeek: 'Combo (Seek)', comboOff: 'Combo (Off)', 'spice.deepcut': 'Deep-cut bonus',
  roleGap: 'Fills a short role', cleanWipe: 'Needed wipe', curveFit: 'Fits the curve', curveOver: 'Curve too high', checkGap: 'Fixes a deck check',
  themeBalance: 'Payoff/enabler balance', owned: 'You own it', nearBudget: 'Near budget', budgetPace: 'Budget pace', noRole: 'No role',
  rejected: 'Passed on in other decks', recentSimilar: 'Like cards just shown', extraCounter: 'Extra counterspell', bigRamp: 'Big ramp',
  rampMisfit: 'Wrong kind of ramp', stapleCap: 'Staple cap', staplePhase: 'Staple held back early', powerStaple: 'Bracket staple',
  bracketPower: 'Bracket power', concept: 'Fits your concept', conditional: 'Conditional role', unbacked: 'Theme not backed by text',
  untapped: 'Enters untapped', landQuality: 'Land quality', mdfcLand: 'Doubles as a land',
};
export const signalName = (k: string) => SIGNAL_NAMES[k] ?? k;

/** Each signal's share of the score (value × weight), biggest first. */
export function contributions(s: Scored, deck: Deck): [string, number][] {
  const w: Record<string, number> = { ...tuning.weights, ...spiceOf(deck).weights };
  return Object.entries(s.signals)
    .map(([k, v]) => [k, v * (w[k] ?? 0)] as [string, number])
    .filter(([k, c]) => Math.abs(c) >= 0.05 && k !== 'jitter')
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
}

const grade = (x: number | undefined) => (x === undefined ? 'n/a' : `${Math.round(x)}/10`);

/** Why the card now on screen came up: where it sits in the ranking, its biggest signals, its grades. */
export function describeShown(s: Scored, deck: Deck, ranked: Scored[], why: string[]): Omit<LogEntry, 'at'> {
  const pos = ranked.findIndex((r) => r.card.name === s.card.name);
  const summary = [pos >= 0 ? `Rank ${pos + 1} of ${ranked.length}` : 'Not in the ranking', `score ${s.score.toFixed(1)}`,
    ...(s.grades ? [`Quality ${grade(s.grades.quality)}`, `Fit ${grade(s.grades.fit)}`] : [])].join(' · ');
  const rows: LogRow[] = [];
  const how = [...why];
  if (pos >= tuning.feed.sampleTopN) how.push(`Picked from below the top ${tuning.feed.sampleTopN} (wildcard, side theme, role gap or land slot)`);
  if (how.length) rows.push({ label: 'Came up', text: how.join('. ') });
  const parts = contributions(s, deck).slice(0, tuning.steerLog.signals);
  if (parts.length) rows.push({ label: 'Score from', items: parts.map(([k, c]) => ({ name: signalName(k), value: num(c), tone: tone(c) })) });
  const more: LogRow[] = [];
  if (s.reasons.length) more.push({ label: 'Card says', text: s.reasons.slice(0, 3).join(' · ') });
  if (s.grades) more.push({ label: 'Gates', text: `Theme signals count ×${s.grades.qGate.toFixed(2)} (quality), popularity ×${s.grades.fGate.toFixed(2)} (fit)` });
  const top = ranked.slice(0, tuning.steerLog.top);
  if (top.length) more.push({ label: 'Top of the feed now', items: top.map((r) => ({ name: r.card.name, value: r.score.toFixed(1) })) });
  return { deck: deck.id, kind: 'show', action: 'Shown', card: s.card.name, summary, rows, more };
}

const SWIPE_WORD: Record<SwipeDir, [string, string]> = { left: ['Skip', 'Not For This Deck'], right: ['Add', 'Love It'], up: ['Maybe', 'Maybe'] };

/** What one swipe changed underneath: taste, quality bars, stars, skip state, and the steering pull after it. */
export function describeSwipe(card: Card | undefined, name: string, dir: SwipeDir, strong: boolean, before: Deck, after: Deck,
  settingsBefore: Settings, settingsAfter: Settings, m?: Momentum | null): Omit<LogEntry, 'at'> {
  const rows: LogRow[] = [];
  const act = after.history[after.history.length - 1];
  const sw = act?.kind === 'swipe' && act.name === name ? act : undefined;
  let summary: string | undefined;
  if (sw?.blame === 'quality') summary = 'Counted as "not good enough", not "wrong theme"';
  else if (sw?.blame === 'fit') summary = 'Counted as "wrong theme for this deck"';
  // Taste on this card's features (everything else only fades a little each swipe).
  const taste = (sw?.features ?? [])
    .map((f) => [f, (after.affinity[f] || 0) - (before.affinity[f] || 0)] as const)
    .filter(([, d]) => Math.abs(d) >= tuning.steerLog.minChange)
    .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))
    .slice(0, tuning.steerLog.signals);
  if (taste.length) rows.push({ label: 'Taste', items: taste.map(([f, d]) => ({ name: label(f), value: num(d * 10), tone: tone(d) })) });
  const bars = Object.keys({ ...before.qualityBars, ...after.qualityBars })
    .map((k) => [k, (after.qualityBars?.[k] ?? 0) - (before.qualityBars?.[k] ?? 0)] as const)
    .filter(([, d]) => Math.abs(d) >= 0.01);
  if (bars.length) rows.push({ label: 'Pickier about', items: bars.map(([k, d]) => ({ name: label(k), value: d > 0 ? 'stricter' : 'looser', tone: tone(-d) })) });
  const starred = (after.vision?.starred || []).filter((f) => !(before.vision?.starred || []).includes(f));
  if (starred.length) rows.push({ label: 'Starred', items: starred.map((f) => ({ name: label(f), tone: 'up' })) });
  if (dir === 'left') {
    const n = after.skips?.[name]?.n ?? 1;
    const ra = settingsAfter.rejected?.[name]?.decks.length ?? 0, rb = settingsBefore.rejected?.[name]?.decks.length ?? 0;
    rows.push({ label: 'This card', text: (n >= 2 ? 'Won\'t show again in this deck' : `Rests ${tuning.feed.resurfaceAfter} swipes, may come back once`)
      + (ra !== rb && ra >= 2 ? `. Skipped in ${ra} decks, so it's pushed down everywhere` : '') });
  }
  const more: LogRow[] = [];
  if (m) {
    const pull = [...m.pull].filter(([, v]) => Math.abs(v) >= 0.1).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, tuning.steerLog.signals);
    if (pull.length) rows.push({ label: 'Feed leans', items: pull.map(([f, v]) => ({ name: label(f), value: num(v), tone: tone(v) })) });
    const want = [...(m.contrast?.want ?? [])].filter(([, v]) => v > 0.05);
    const decoy = [...(m.contrast?.decoy ?? [])].filter(([, v]) => v > 0.05);
    if (want.length) more.push({ label: 'Learned you want', items: want.map(([f]) => ({ name: label(f), tone: 'up' })) });
    if (decoy.length) more.push({ label: 'Not enough on its own', items: decoy.map(([f]) => ({ name: label(f), tone: 'down' })) });
    if (m.tribes?.size) more.push({ label: 'Creature types steering', items: [...m.tribes].map((f) => ({ name: label(f) })) });
  }
  if (!card) rows.push({ label: 'Note', text: 'Card not loaded yet, so its traits are unknown' });
  return { deck: after.id, kind: 'swipe', action: SWIPE_WORD[dir][strong ? 1 : 0], card: name, summary, rows, more };
}
