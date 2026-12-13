import { useState } from 'react';
import type { Board, Deck, DeckCard } from '../data/types';
import { useStore } from '../state/store';

export const BOARD_LABEL: Record<Board, string> = { main: 'Deck', side: 'Sideboard', maybe: 'Maybe' };

/** Every tag used in the deck, most used first (suggestions in the tag editor). */
export function deckTags(deck: Pick<Deck, 'cards'>): string[] {
  const n = new Map<string, number>();
  for (const c of deck.cards) for (const t of c.tags || []) n.set(t, (n.get(t) || 0) + c.qty);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
}

/** Card sheet: where the card sits (Deck / Sideboard / Maybe), one tap to move it. */
export function BoardPicker({ dc, onMoved }: { dc: DeckCard; onMoved?: (to: Board) => void }) {
  const moveBoard = useStore((s) => s.moveBoard);
  return (
    <div className="seg board-pick" role="radiogroup" aria-label="Where this card goes">
      {(['main', 'side', 'maybe'] as Board[]).map((b) => (
        <button key={b} role="radio" aria-checked={dc.board === b} className={dc.board === b ? 'on' : ''}
          onClick={() => { if (dc.board !== b) { moveBoard(dc.name, b, dc.board); onMoved?.(b); } }}>{BOARD_LABEL[b]}</button>
      ))}
    </div>
  );
}

/** Card sheet: your own tags for this card. The first is its category when grouping by tag. */
export function TagEditor({ dc, deck }: { dc: DeckCard; deck: Deck }) {
  const setTags = useStore((s) => s.setTags);
  const [text, setText] = useState('');
  const tags = dc.tags || [];
  const add = (t: string) => { const v = t.trim(); if (v) setTags(dc.name, dc.board, [...tags, v]); setText(''); };
  const ideas = deckTags(deck).filter((t) => !tags.some((x) => x.toLowerCase() === t.toLowerCase()))
    .filter((t) => !text || t.toLowerCase().startsWith(text.trim().toLowerCase())).slice(0, 6);
  return (
    <div className="tag-edit">
      <div className="tag-row">
        {tags.map((t, i) => (
          <span key={t} className={'utag' + (i === 0 ? ' main' : '')} title={i === 0 ? 'Category (first tag)' : undefined}>
            {t}<button aria-label={`Remove tag ${t}`} onClick={() => setTags(dc.name, dc.board, tags.filter((x) => x !== t))}>×</button>
          </span>
        ))}
        {tags.length < 6 && (
          <form className="tag-new" onSubmit={(e) => { e.preventDefault(); add(text); }}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={tags.length ? 'Add tag' : 'Add a tag'} aria-label="Add a tag" maxLength={24} />
          </form>
        )}
      </div>
      {ideas.length > 0 && tags.length < 6 && (
        <div className="tag-row">{ideas.map((t) => <button key={t} className="utag idea" onClick={() => add(t)}>+ {t}</button>)}</div>
      )}
    </div>
  );
}
