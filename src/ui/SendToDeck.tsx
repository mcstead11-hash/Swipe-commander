import { useMemo, useState } from 'react';
import { useStore } from '../state/store';
import type { Board, Deck } from '../data/types';
import { deckSize } from './Home';

/** Deck or Maybe Pile, then which deck. Used by Free Swipe's Saved and by Lists. */
export function DeckTargets({ onPick, busy }: { onPick: (d: Deck, board: Board) => void; busy?: boolean }) {
  const decks = useStore((s) => s.decks);
  const [board, setBoard] = useState<Board>('main');
  const list = useMemo(() => [...decks].sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)), [decks]);
  return (
    <>
      <div className="row free-board" role="radiogroup" aria-label="Where they go">
        <button className={'chip' + (board === 'main' ? ' on' : '')} role="radio" aria-checked={board === 'main'} onClick={() => setBoard('main')}>Deck</button>
        <button className={'chip' + (board === 'maybe' ? ' on' : '')} role="radio" aria-checked={board === 'maybe'} onClick={() => setBoard('maybe')}>Maybe Pile</button>
      </div>
      {list.length ? (
        <ul className="list free-decks">
          {list.map((d) => (
            <li key={d.id} onClick={() => !busy && onPick(d, board)}>
              <span className="sr-name">{d.name}</span>
              <span className="muted small">{deckSize(d)}/100</span>
            </li>
          ))}
        </ul>
      ) : <p className="muted">No decks yet. Start one from Home, then send these to it.</p>}
    </>
  );
}

/** What Send to a Deck did, in one line. `kept`: they were never leaving where they are (a list), so don't say they stay saved. */
export function sentNote(deck: string, board: Board, added: number, offColor: number, had: number, kept = false): string {
  const where = board === 'maybe' ? `${deck}'s Maybe pile` : deck;
  const bits = [added ? `Added ${added} to ${where}.` : `Nothing new for ${where}.`];
  if (offColor) bits.push(`${offColor} ${offColor === 1 ? "isn't" : "aren't"} in its colors${kept ? '' : `, so ${offColor === 1 ? 'it stays' : 'they stay'} saved`}.`);
  if (had) bits.push(`${had} ${had === 1 ? 'was' : 'were'} already there.`);
  return bits.join(' ');
}
