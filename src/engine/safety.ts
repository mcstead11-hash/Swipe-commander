/**
 * Reporting, blocking and moderation of published decks and builders (Matt 2026-12-25).
 * Server side: supabase/migrations/20261225b_report_block.sql. Until that has run, deck_page and public_profile
 * don't say `safety`, and nothing here shows. Reports are written by strangers: checked field by field, shown as plain text.
 */
import { avatarOk, ID, str, username } from './publicDecks';

export type Reason = 'offensive' | 'harassment' | 'spam' | 'other';
export const REPORT_NOTE_MAX = 300;

/** What a report can say. The words fit what's being reported; the keys are the server's. */
export const reasonsFor = (what: 'deck' | 'builder'): [Reason, string][] => [
  ['offensive', what === 'deck' ? 'Offensive name or primer' : 'Offensive username or picture'],
  ['harassment', 'Harassment or hate'],
  ['spam', 'Spam or ads'],
  ['other', 'Something else'],
];
const SHORT: Record<Reason, string> = { offensive: 'Offensive', harassment: 'Harassment or hate', spam: 'Spam', other: 'Other' };

export interface Report { reason: Reason; note?: string; at: number }
export interface ReportedDeck { id: string; name: string; primer?: string; who: string; by?: string; down: boolean; reports: Report[] }
export interface ReportedBuilder { who: string; by?: string; avatar?: string; reports: Report[] }
export interface ModReports {
  decks: ReportedDeck[];
  builders: ReportedBuilder[];
  removed: { id: string; name: string; by?: string }[];
  suspended: { who: string; by?: string }[];
}

type Row = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const list = <T>(x: unknown, read: (r: Row) => T | undefined): T[] =>
  (Array.isArray(x) ? x.map((r) => (r && typeof r === 'object' ? read(r as Row) : undefined)).filter((t): t is T => t !== undefined) : []);
const uuid = (x: unknown) => (typeof x === 'string' && UUID.test(x) ? x : undefined);
const shareId = (x: unknown) => (typeof x === 'string' && ID.test(x) ? x : undefined);
const deckName = (r: Row) => str(r.name, 80) ?? (Array.isArray(r.commanders) ? str(r.commanders[0], 80) : undefined) ?? 'Unnamed deck';

const readReport = (r: Row): Report => ({
  reason: (Object.keys(SHORT) as Reason[]).find((k) => k === r.reason) ?? 'other',
  note: str(r.note, REPORT_NOTE_MAX),
  at: typeof r.at === 'number' ? r.at : 0,
});

/** undefined = not a moderator. */
export function readModReports(raw: unknown): ModReports | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Row;
  return {
    decks: list(r.decks, (d) => {
      const id = shareId(d.id), who = uuid(d.who);
      return id && who ? { id, who, name: deckName(d), primer: str(d.primer, 6000), by: username(d.by), down: d.down === true, reports: list(d.reports, readReport) } : undefined;
    }),
    builders: list(r.builders, (b) => {
      const who = uuid(b.who);
      return who ? { who, by: username(b.by), avatar: avatarOk(b.avatar), reports: list(b.reports, readReport) } : undefined;
    }),
    removed: list(r.removed, (d) => { const id = shareId(d.id); return id ? { id, name: deckName(d), by: username(d.by) } : undefined; }),
    suspended: list(r.suspended, (b) => { const who = uuid(b.who); return who ? { who, by: username(b.by) } : undefined; }),
  };
}

export const readNames = (raw: unknown): string[] => (Array.isArray(raw) ? raw.map(username).filter((n): n is string => !!n) : []);

/** "3 reports · Spam, Offensive" */
export function reportSummary(reports: Report[]): string {
  const kinds = [...new Set(reports.map((r) => SHORT[r.reason]))];
  return `${reports.length} ${reports.length === 1 ? 'report' : 'reports'}${kinds.length ? ' · ' + kinds.join(', ') : ''}`;
}

/** Why a report or block didn't go through, in plain words. */
export const safetyError = (e: unknown): string =>
  /too many/.test(String(e)) ? 'That’s a lot of reports for one day. Try again tomorrow.'
  : /cannot (report|block)|is a moderator/.test(String(e)) ? 'That didn’t work for this one.'
  : 'Couldn’t reach the server. Try again.';
