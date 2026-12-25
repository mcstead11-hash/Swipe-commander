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
