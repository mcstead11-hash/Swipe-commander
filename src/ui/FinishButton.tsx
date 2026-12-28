import { Icon } from './Icons';

/** Finish My Deck on Deck and Overview: the quickest way to 100, so it's a full button (Matt 2026-12-28). Never on the swipe screen. */
export function FinishButton({ open, onClick }: { open: number; onClick: () => void }) {
  return (
    <button className="btn finish-go" onClick={onClick}>
      <Icon name="spark" size={20} /><span>Finish My Deck<small>Fill the last {open === 1 ? 'card' : `${open} cards`}</small></span>
    </button>
  );
}
