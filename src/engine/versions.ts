/**
 * Deck version history (Matt 2026-12-13): every change to a deck's cards is logged as a small diff,
 * so the Overview can show what changed and when and put an older list back.
 *
 * Edits close together fold into one version (a swipe session is one entry, not 60). Only diffs are
 * kept, never whole lists, so the deck JSON (and cloud sync) stays small. Restoring is itself a new
 * version, so a restore can be undone by restoring again.
 */
import type { Deck, DeckCard, Board, DeckVersion, VersionLine } from '../data/types';
import { tuning } from '../config/tuning';

export type { DeckVersion, VersionLine };

const key = (name: string, board: Board) => board + '|' + name;

function counts(cards: DeckCard[]) {
  const m = new Map<string, number>();
  for (const c of cards) m.set(key(c.name, c.board), (m.get(key(c.name, c.board)) ?? 0) + c.qty);
  return m;
}

/** What changed from one card list to the next (empty when nothing did). */
export function diffCards(before: DeckCard[], after: DeckCard[]): VersionLine[] {
  const a = counts(before), b = counts(after);
  const out: VersionLine[] = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const d = (b.get(k) ?? 0) - (a.get(k) ?? 0);
    if (!d) continue;
    const i = k.indexOf('|');
    out.push([k.slice(i + 1), k.slice(0, i) as Board, d]);
  }
  return out;
}

function mergeLines(a: VersionLine[], b: VersionLine[]): VersionLine[] {
  const m = new Map<string, VersionLine>();
  for (const [n, board, q] of [...a, ...b]) {
    const k = key(n, board);
    const prev = m.get(k);
    m.set(k, [n, board, (prev?.[2] ?? 0) + q]);
  }
  return [...m.values()].filter((l) => l[2] !== 0);
}

/**
 * Log a change to the deck's cards. Folds into the latest version when it came within
 * tuning.versions.foldMs of that version's last edit (and isn't a restore); otherwise starts a new one. A game logged
 * since that edit (`gameAt`) starts a new one too, so the record knows which cards were in for which games.
 */
export function recordVersion(versions: DeckVersion[] | undefined, before: DeckCard[], after: DeckCard[], now = Date.now(), restoredTo?: number, cfg = tuning.versions, gameAt = 0): DeckVersion[] | undefined {
  if (before === after) return versions;
  const lines = diffCards(before, after);
  if (!lines.length) return versions;
  const list = versions ?? [];
  const last = list[list.length - 1];
  if (last && restoredTo === undefined && last.restoredTo === undefined && now - last.end < cfg.foldMs && last.end >= gameAt) {
    const merged = mergeLines(last.lines, lines);
    const head = list.slice(0, -1);
    // A change undone within the window leaves nothing to show: drop the empty version.
    return merged.length ? [...head, { ...last, end: now, lines: merged }] : head;
  }
  const next = [...list, { at: now, end: now, lines, ...(restoredTo !== undefined ? { restoredTo } : {}) }];
  return next.length > cfg.keep ? next.slice(next.length - cfg.keep) : next;
}

/** Apply lines to a card list (sign = -1 runs them backwards). Keeps the list's order; new lines go at the end. */
function apply(cards: DeckCard[], lines: VersionLine[], sign: 1 | -1): DeckCard[] {
  const delta = new Map<string, number>();
  for (const [n, board, q] of lines) delta.set(key(n, board), (delta.get(key(n, board)) ?? 0) + q * sign);
  const out: DeckCard[] = [];
  for (const c of cards) {
    const k = key(c.name, c.board);
    const d = delta.get(k);
    if (d === undefined) { out.push(c); continue; }
    delta.delete(k);
    const qty = c.qty + d;
    if (qty > 0) out.push({ ...c, qty });
  }
  for (const [k, d] of delta) {
    if (d <= 0) continue;
    const i = k.indexOf('|');
    out.push({ name: k.slice(i + 1), board: k.slice(0, i) as Board, qty: d, addedBy: 'restore' });
  }
  return out;
}

/** The deck's cards as they were right after version `index` (walks back from today's list). */
export function cardsAt(deck: Pick<Deck, 'cards'> & { versions?: DeckVersion[] }, index: number): DeckCard[] {
  const vs = deck.versions ?? [];
  let cards = deck.cards;
  for (let i = vs.length - 1; i > index; i--) cards = apply(cards, vs[i].lines, -1);
  return cards;
}

/** Main-deck adds and cuts in a version, for the history list. Maybe-pile moves are left out of the summary. */
export function versionSummary(v: DeckVersion) {
  const main = v.lines.filter((l) => l[1] === 'main');
  return {
    added: main.filter((l) => l[2] > 0).map(([n, , q]) => (q > 1 ? `${q} ${n}` : n)),
    cut: main.filter((l) => l[2] < 0).map(([n, , q]) => (q < -1 ? `${-q} ${n}` : n)),
    maybe: v.lines.filter((l) => l[1] === 'maybe').length,
    side: v.lines.filter((l) => l[1] === 'side').length,
  };
}
