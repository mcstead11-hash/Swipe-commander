import type { Card } from '../data/types';
import { ManaCost } from './Mana';

/** Tappable card rows (name and mana cost) for Stats drawers and the Lands tab's Need Basics sheet. */
export function CardList({ cards, onOpen, empty = 'None yet', dim, tag }: { cards: Card[]; onOpen: (n: string) => void; empty?: string; dim?: readonly string[]; tag?: { names: readonly string[]; label: string } }) {
  if (!cards.length) return <p className="muted small stats-empty">{empty}</p>;
  return (
    <ul className="deck-list stats-list">
      {cards.map((c) => (
        <li key={c.name} className={'deck-row' + (dim?.includes(c.name) ? ' conditional' : '')} onClick={() => onOpen(c.name)}>
          <span className="name">{c.name}{dim?.includes(c.name) && <span className="cond-tag">Conditional</span>}{tag?.names.includes(c.name) && <span className="cond-tag">{tag.label}</span>}</span>
          <ManaCost cost={c.manaCost} />
        </li>
      ))}
    </ul>
  );
}
