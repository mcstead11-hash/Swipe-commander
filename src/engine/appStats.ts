/**
 * App Stats: totals across everyone, for Matt only (Matt 2026-12-25).
 * Server side, including who may see it: supabase/migrations/20261225c_app_stats.sql.
 * Card names come from other people's devices: checked field by field, shown as plain text.
 */
import { str } from './publicDecks';

export const RANGES = [7, 30, 120] as const; // days; the activity log keeps 120
/** With fewer people than this swiping, the page says the numbers are mostly their taste. */
export const FEW_PEOPLE = 10;

export interface Day { day: string; swipes: number; people: number }
export interface CardRow { card: string; land: boolean; yes: number; no: number; maybe: number; people: number }
export interface Stop { key: string; label: string; decks: number; people: number }
export interface AppStatsData {
  people: number; swipers: number;
  yes: number; no: number; maybe: number; love: number; never: number;
  /** Every day from the first with a swipe to today, quiet ones included. */
  days: Day[];
  loved: CardRow[]; skipped: CardRow[];
  decks: number; builders: number; finished: number; going: number;
  stops: Stop[];
}

/** How far a deck got before it was dropped; the keys are the server's. */
const STOPS: [string, string][] = [
  ['none', 'Before the first swipe'], ['u25', 'Under 25 cards'], ['u50', '25 to 49 cards'], ['u75', '50 to 74 cards'], ['u100', '75 to 99 cards'],
];

type Row = Record<string, unknown>;
const obj = (x: unknown): Row => (x && typeof x === 'object' ? (x as Row) : {});
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);
const rows = (x: unknown) => (Array.isArray(x) ? x.map(obj) : []);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const nextDay = (d: string) => new Date(Date.parse(d + 'T00:00:00Z') + 86_400_000).toISOString().slice(0, 10);

/** Fill the quiet days in, so a gap looks like one. */
export function fillDays(days: Day[], to: string): Day[] {
  if (!days.length || !DAY.test(to)) return days;
  const by = new Map(days.map((d) => [d.day, d]));
  const out: Day[] = [];
  for (let d = days[0].day; d <= to && out.length < 130; d = nextDay(d)) out.push(by.get(d) ?? { day: d, swipes: 0, people: 0 });
  return out;
}

const readCards = (x: unknown): CardRow[] => rows(x).flatMap((r) => {
  const card = str(r.card, 200);
  return card ? [{ card, land: r.land === true, yes: num(r.yes), no: num(r.no), maybe: num(r.maybe), people: num(r.people) }] : [];
});

/** undefined = this account may not see it. */
export function readAppStats(raw: unknown): AppStatsData | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Row, stops = obj(r.stops);
  const days = rows(r.days).filter((d) => typeof d.day === 'string' && DAY.test(d.day)).map((d) => ({ day: d.day as string, swipes: num(d.swipes), people: num(d.people) }));
  return {
    people: num(r.people), swipers: num(r.swipers),
    yes: num(r.yes), no: num(r.no), maybe: num(r.maybe), love: num(r.love), never: num(r.never),
    days: fillDays(days, typeof r.to === 'string' ? r.to : ''),
    loved: readCards(r.loved), skipped: readCards(r.skipped),
    decks: num(r.decks), builders: num(r.builders), finished: num(obj(stops.finished).decks), going: num(obj(stops.going).decks),
    stops: STOPS.map(([key, label]) => ({ key, label, decks: num(obj(stops[key]).decks), people: num(obj(stops[key]).people) })),
  };
}

export const count = (n: number, one: string, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export const share = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)}%` : '0%');
/** "Tue, Dec 22" */
export const dayLabel = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

/* ---------- New Visitors (supabase/migrations/20261229_app_visitors.sql) ---------- */

export interface Visitor {
  /** What the server calls this row (never the account id). Empty until it has 20261229b_my_browsers.sql. */
  key: string;
  /** When they first came and were last active, in ms. */
  first: number; last: number;
  swipes: number; decks: number; finished: number;
  /** Cards in the deck they last touched. */
  size: number;
  member: boolean; src: string; step: string;
}
export interface VisitorData {
  now: number; people: number; today: number; swiped: number; started: number; finished: number;
  /** Opened the site and did nothing: mostly bots. */
  idle: number;
  list: Visitor[];
  /** The viewer's own browsers, not counted above. */
  mine: Visitor[];
}

const visitor = (v: Row): Visitor => ({
  key: str(v.key, 40) ?? '', first: num(v.first), last: num(v.last), swipes: num(v.swipes), decks: num(v.decks), finished: num(v.finished), size: num(v.size),
  member: v.member === true, src: str(v.src, 20) ?? '', step: str(v.step, 20) ?? '',
});

/** undefined = this account may not see it, or the server doesn't have it yet. */
export function readVisitors(raw: unknown): VisitorData | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Row;
  return {
    now: num(r.now), people: num(r.people), today: num(r.today), swiped: num(r.swiped), started: num(r.started), finished: num(r.finished), idle: num(r.idle),
    list: rows(r.list).map(visitor), mine: rows(r.mine).map(visitor),
  };
}

/** Active this recently reads as here right now (the app sends activity every few seconds). */
const HERE_MS = 5 * 60_000;
export const isHere = (v: Visitor, now: number) => now - v.last < HERE_MS;

/** "12 min ago" */
export function since(at: number, now: number): string {
  const min = Math.max(0, Math.floor((now - at) / 60_000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${count(Math.floor(min / 60), 'hour')} ago`;
  return `${Math.floor(min / 1440)} days ago`;
}

/** Setup steps by engine/events.ts logStep: where someone who hasn't swiped yet has got to. */
const STEPS = new Map(Object.entries({
  intro: 'Saw the intro', new: 'Opened New Deck', commander: 'Picked a commander', goal: 'Set a goal',
  round1: 'Picking a direction', round2: 'Picking a direction', round3: 'Picking a direction', vision: 'Saw the deck plan',
}));

/** What a visitor has done, in one line. */
export function visitorLine(v: Visitor): string {
  const parts: string[] = [];
  if (v.swipes) parts.push(count(v.swipes, 'swipe'));
  if (v.decks) parts.push(count(v.decks, 'deck'));
  if (v.finished) parts.push(`${v.finished} finished`);
  else if (v.decks && v.size > 2) parts.push(`${v.size} of 100 cards`);
  if (!v.swipes && STEPS.has(v.step)) parts.push(STEPS.get(v.step)!);
  return parts.join(' · ') || 'Just looked around';
}

const SOURCES = new Map(Object.entries({
  direct: 'a direct link', 'shared-deck': 'a shared deck', search: 'search', social: 'social media', 'mtg-site': 'a Magic site', discord: 'Discord',
  reddit: 'Reddit', 'r-edh': 'r/EDH', 'r-edhbrews': 'r/EDHBrews', 'r-magictcg': 'r/magicTCG', youtube: 'YouTube', store: 'a store', creator: 'a creator', tester: 'the test group', precon: 'a precon post', mtgnexus: 'MTG Nexus', pdh: 'a Pauper Commander group',
}));
/** "From Discord", or nothing when it isn't known. */
export const sourceLabel = (src: string): string => (SOURCES.has(src) ? `From ${SOURCES.get(src)}` : '');
