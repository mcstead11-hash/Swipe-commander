import { Icon } from './Icons';
import { useState } from 'react';
import { useStore } from '../state/store';
import type { Deck, PlayedGame } from '../data/types';
import { deckNotes, editGame, wantsOf } from '../engine/games';

const day = (at: number) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** Notes from "How did it play?", newest first. They change nothing by themselves; Find Cards is there for when you want it (Matt 2026-12-27). */
export function DeckNotes({ deck, onFind, max }: { deck: Deck; onFind: (game: number) => void; max?: number }) {
  const updateDeck = useStore((s) => s.updateDeck);
  const [gone, setGone] = useState<PlayedGame>(); // the note you just removed, for Undo
  const setNote = (g: PlayedGame, note?: string) => updateDeck({ games: editGame(deck.games, g.at, (x) => ({ ...x, note })) });
  return (
    <>
      <ul className="gp-list">
        {deckNotes(deck).slice(0, max).map((g) => (
          <li key={g.at}><span className="gp-who">{g.note}<span className="muted small">{day(g.at)}</span></span>
            {wantsOf(g).length > 0 && <button className="link" onClick={() => onFind(g.at)}>Find Cards</button>}
            <button className="gp-x" aria-label={`Remove note: ${g.note}`} onClick={() => { setGone(g); setNote(g); }}>✕</button></li>
        ))}
      </ul>
      {gone && <p className="muted small" role="status">Note removed. <button className="link" onClick={() => { setNote(gone, gone.note); setGone(undefined); }}>Undo</button></p>}
    </>
  );
}

/** The Deck tab's row: the latest note, tap for all of them. Stays while a removed note can still be undone. */
export function DeckNotesRow({ deck, onFind }: { deck: Deck; onFind: (game: number) => void }) {
  const [open, setOpen] = useState(false);
  const notes = deckNotes(deck);
  if (!notes.length && !open) return null;
  return (
    <section className="deck-notes" aria-label="Notes">
      <button className="deck-notes-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <b className="with-icon"><Icon name="note" size={16} /> Notes</b><span className="muted small">{notes.length}</span>{!open && <span className="deck-notes-last muted small">{notes[0].note}</span>}
      </button>
      {open && <DeckNotes deck={deck} onFind={onFind} />}
    </section>
  );
}
