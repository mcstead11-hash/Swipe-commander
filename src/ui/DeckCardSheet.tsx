import { useState } from 'react';
import { useStore } from '../state/store';
import { canHaveMany } from '../engine/copies';
import type { Card } from '../data/types';
import { useStats } from './hooks';
import { CardDetails, Sheet } from './Sheets';
import { Icon } from './Icons';

/**
 * A card opened from a list of the deck's own cards (Stats, Overview, Need Basics): its details, plus Cut, which sends
 * it to the Maybe Deck like Cut mode does (Matt 2026-12-31). Keep it mounted with no card: it also holds the Undo note.
 */
export function DeckCardSheet({ card, onClose }: { card?: Card; onClose: () => void }) {
  const { deck } = useStats();
  const { cutCard, undo } = useStore();
  const [cutAt, setCutAt] = useState<number>(); // how long the history was right after our cut
  if (!deck) return null;
  // Commanders aren't cut here, and a card that isn't in the deck (a Maybe, one already gone) has nothing to cut.
  const dc = card && !deck.commanders.includes(card.name) ? deck.cards.find((c) => c.name === card.name && c.board === 'main') : undefined;
  const one = !!card && !!dc && dc.qty > 1 && canHaveMany(card);
  // Undo takes back the newest change, so the note goes as soon as anything else happens.
  const last = deck.history[deck.history.length - 1];
  const ours = last?.kind === 'cut' && deck.history.length === cutAt ? last : undefined;
  const cut = () => {
    if (!dc) return;
    cutCard(dc.name);
    setCutAt(deck.history.length + 1);
    onClose();
  };
  return (
    <>
      {ours && !card && (
        <div className="hm-undo" role="status">
          <span>{ours.toMaybe ? `Moved ${ours.name} to Maybe` : `Cut ${ours.before.qty > 1 ? 'one ' : ''}${ours.name}`}</span>
          <button className="link" onClick={undo}>Undo</button>
          <button className="hm-undo-x" aria-label="Hide" onClick={() => setCutAt(undefined)}><Icon name="close" size={16} /></button>
        </div>
      )}
      {card && (
        <Sheet onClose={onClose}>
          <CardDetails card={card} actions={dc && <button className="btn ghost" onClick={cut}>{one ? 'Cut One' : 'Cut'}</button>} />
        </Sheet>
      )}
    </>
  );
}
