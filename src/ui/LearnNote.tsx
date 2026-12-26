import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { tuning } from '../config/tuning';
import { useStore, useDeck } from '../state/store';
import type { Card } from '../data/types';
import { learnNote, markNote, type LearnNote } from '../engine/learnNotes';
import type { Momentum } from '../engine/steer';
import { useBack } from './back';

/** The learning note on screen (engine/learnNotes.ts): the swipe screen decides it, the top bar shows it in the card count's spot. */
export const useNote = create<{ note?: LearnNote; open: boolean }>(() => ({ open: false }));
const clear = () => useNote.setState({ note: undefined, open: false });

/** Runs on the main feed: shows a note when a swipe taught the feed something worth saying. `quiet` = something else has the floor. */
export function useLearnNotes(card: Card | undefined, ranked: { card: Card }[], momentum: Momentum | undefined | null, prompt: string | undefined, quiet: boolean) {
  const deck = useDeck();
  const updateDeck = useStore((s) => s.updateDeck);
  const on = useStore((s) => s.settings.learnNotes) !== false;
  const swipes = deck?.swipeCount ?? 0;
  // The prompt always wins, and notes stay quiet for a while after it: counted from the last swipe it was up.
  useEffect(() => {
    if (!deck || !prompt) return;
    clear();
    if (deck.learnNotes?.at !== swipes) updateDeck({ learnNotes: markNote(deck) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prompt, swipes, deck?.id]);
  useEffect(() => {
    if (!deck || !on || quiet || prompt) return;
    const note = learnNote(deck, card, ranked.map((r) => r.card), momentum);
    if (!note) return;
    useNote.setState({ note, open: false });
    updateDeck({ learnNotes: markNote(deck, note.id) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.name, swipes, ranked, momentum, on, quiet, prompt, deck?.id]);
  // Undo takes back the swipe a note was about, and leaving the feed takes the note with it.
  const [last, setLast] = useState(swipes);
  useEffect(() => { if (swipes < last) clear(); setLast(swipes); }, [swipes, last]);
  useEffect(() => clear, [deck?.id]);
}

/** The note in the top bar. Fades by itself; the reason stays up until you close it. */
export function LearnNoteLine() {
  const { note, open } = useNote();
  useEffect(() => {
    if (!note || open) return;
    const t = window.setTimeout(clear, tuning.learnNotes.seconds * 1000);
    return () => window.clearTimeout(t);
  }, [note, open]);
  return note ? <span className="small learn-note">{note.text}</span> : null;
}

/** Tapping a note: why, and the way to turn notes off. */
export function LearnNoteWhy() {
  const { note, open } = useNote();
  const updateSettings = useStore((s) => s.updateSettings);
  useBack(open, clear);
  if (!note || !open) return null;
  return createPortal(
    <>
      <div className="spice-scrim" onClick={clear} />
      <div className="learn-why" role="dialog" aria-label={note.text}>
        <p>{note.why}</p>
        <button className="btn ghost" onClick={() => { updateSettings({ learnNotes: false }); clear(); }}>Turn Off Notes</button>
      </div>
    </>, document.body);
}
