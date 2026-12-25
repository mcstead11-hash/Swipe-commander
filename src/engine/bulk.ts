import { cached, isBasic } from '../data/cards';
import type { Board, Deck, DeckAction, DeckCard } from '../data/types';
import { maxCopies } from './copies';
import { unstarVision } from './swipe';

/** One deck entry: the same name can sit on two boards (a basic in the deck and in Maybe). */
export type CardRef = Pick<DeckCard, 'name' | 'board'>;
export type BulkOp =
  /** dropBasics: basic lands leave the deck instead of moving (they'd only clutter Maybe). */
  | { what: 'move'; to: Board; dropBasics?: boolean }
  | { what: 'remove' }
  | { what: 'tag'; tag: string }
  | { what: 'untag'; tag: string };
export type BulkAction = Extract<DeckAction, { kind: 'bulk' }>;

export const MAX_TAGS = 6;
export const refKey = (c: CardRef) => c.board + ':' + c.name;
export const cleanTag = (t: string) => t.trim().replace(/\s+/g, ' ').slice(0, 24);
export const hasTag = (c: Pick<DeckCard, 'tags'>, tag: string) => !!c.tags?.some((t) => t.toLowerCase() === tag.toLowerCase());

/** Tags, moves or removes several cards as one step on the undo list. Commanders never move. Same deck back = nothing to do. */
export function applyBulk(d: Deck, refs: CardRef[], op: BulkOp): Deck {
  const want = new Set(refs.map(refKey));
  const picked = d.cards.filter((c) => want.has(refKey(c)) && !(c.board === 'main' && d.commanders.includes(c.name)));
  const tag = op.what === 'tag' || op.what === 'untag' ? cleanTag(op.tag) : '';
  const hit = picked.filter((c) =>
    op.what === 'move' ? c.board !== op.to
      : op.what === 'tag' ? !!tag && !hasTag(c, tag) && (c.tags?.length || 0) < MAX_TAGS
        : op.what === 'untag' ? hasTag(c, tag) : true);
  if (!hit.length) return d;

  const hits = new Set(hit);
  const before = [...hit];
  const after: CardRef[] = [];
  const dropped = (c: DeckCard) => op.what === 'move' && !!op.dropBasics && isBasic(c.name);
  const copies = (list: DeckCard[]) => list.reduce((n, c) => n + c.qty, 0);
  const basics = copies(hit.filter(dropped));
  let vision = d.vision;
  let cards: DeckCard[];
  if (op.what === 'remove') cards = d.cards.filter((c) => !hits.has(c));
  else if (op.what === 'move') {
    cards = d.cards.filter((c) => !hits.has(c));
    for (const c of hit) {
      if (dropped(c)) continue;
      after.push({ name: c.name, board: op.to });
      if (op.to === 'maybe') vision = unstarVision(vision, c.name); // a maybe isn't a perfect fit
      const i = cards.findIndex((x) => x.name === c.name && x.board === op.to);
      if (i < 0) { cards.push({ ...c, board: op.to, passed: undefined }); continue; } // moving it by hand is a fresh decision
      // Already there: fold the copies together, never past what a deck can run.
      const there = cards[i];
      if (d.cards.includes(there)) before.push(there);
      const card = cached(c.name);
      const cap = Math.max(there.qty, c.qty, card ? maxCopies(card) : 1);
      cards[i] = { ...there, qty: Math.min(cap, there.qty + c.qty), tags: there.tags ?? c.tags };
    }
  } else {
    after.push(...hit.map(({ name, board }) => ({ name, board })));
    cards = d.cards.map((c) => {
      if (!hits.has(c)) return c;
      const tags = op.what === 'tag' ? [...(c.tags || []), tag] : c.tags!.filter((t) => t.toLowerCase() !== tag.toLowerCase());
      const { tags: _old, ...rest } = c;
      return tags.length ? { ...rest, tags } : rest;
    });
  }
  const action: BulkAction = {
    kind: 'bulk', what: op.what, count: copies(hit) - basics, before, after, ...(basics ? { basics } : {}),
    ...(op.what === 'move' ? { to: op.to } : {}), ...(tag ? { tag } : {}), ...(vision !== d.vision ? { prevVision: d.vision } : {}),
  };
  return { ...d, cards, vision, history: [...d.history, action] };
}

/** Undo half: every touched entry goes back as it was. */
export function undoBulk(cards: DeckCard[], a: BulkAction): DeckCard[] {
  const touched = new Set([...a.after, ...a.before].map(refKey));
  return [...cards.filter((c) => !touched.has(refKey(c))), ...a.before];
}

/** What a bulk step did, in a few words ("Moved 3 cards to Maybe"). */
export function bulkLabel(a: BulkAction): string {
  const n = `${a.count} card${a.count === 1 ? '' : 's'}`;
  if (a.what === 'move') return `Moved ${n} to ${a.to === 'main' ? 'the deck' : a.to === 'side' ? 'the Sideboard' : 'Maybe'}${a.basics ? `, removed ${a.basics} basic${a.basics === 1 ? '' : 's'}` : ''}`;
  if (a.what === 'remove') return `Removed ${n}`;
  return a.what === 'tag' ? `Tagged ${n} ${a.tag}` : `Took ${a.tag} off ${n}`;
}
