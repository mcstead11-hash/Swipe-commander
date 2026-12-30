import { tuning } from '../config/tuning';
import type { Deck } from '../data/types';
import { Icon } from './Icons';

/** Finish My Deck on Deck and Overview: the quickest way to 100, so it's a full button (Matt 2026-12-28). */
export function FinishButton({ open, onClick }: { open: number; onClick: () => void }) {
  return (
    <button className="btn finish-go" onClick={onClick}>
      <Icon name="spark" size={20} /><span>Finish My Deck<small>Fill the last {open === 1 ? 'card' : `${open} cards`}</small></span>
    </button>
  );
}

/** Does the swipe screen's top bar show Finish yet? Decks being built, from tuning.finish.swipeFrom cards until they're full. */
export const showsFinishPill = (deck: Pick<Deck, 'mode'>, size: number): boolean =>
  deck.mode === 'build' && size >= tuning.finish.swipeFrom && size < 100;

/** Finish on the main swipe feed: small, in the top bar, so the card and the main buttons keep their room (Matt 2026-12-30). */
export function FinishPill({ open, onClick }: { open: number; onClick: () => void }) {
  return (
    <button className="finish-pill" onClick={onClick} aria-label="Finish My Deck" title={`Finish My Deck: fill the last ${open === 1 ? 'card' : `${open} cards`}`}>
      <Icon name="spark" size={14} />Finish
    </button>
  );
}
