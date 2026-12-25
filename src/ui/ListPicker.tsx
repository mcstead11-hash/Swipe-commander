import { useState } from 'react';
import { useStore } from '../state/store';
import { listsOf, withCards, withoutCards } from '../engine/lists';
import { Sheet } from './Sheets';

export const LIST_NAME_MAX = 60;

/** Name a list and make it. */
export function NewListForm({ onCreate, autoFocus }: { onCreate: (name: string) => void; autoFocus?: boolean }) {
  const [name, setName] = useState('');
  return (
    <form className="list-new" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { onCreate(name.trim()); setName(''); } }}>
      <input className="input" value={name} maxLength={LIST_NAME_MAX} placeholder="New list name" aria-label="New list name" autoFocus={autoFocus} onChange={(e) => setName(e.target.value)} />
      <button className="btn" type="submit" disabled={!name.trim()}>Create</button>
    </form>
  );
}

/** Save a card to your lists (tap to add or take off), or move a pile of cards into one (`onMoved`). */
export function ListPicker({ names, onClose, onMoved }: { names: string[]; onClose: () => void; onMoved?: (list: string) => void }) {
  const packages = useStore((s) => s.packages);
  const savePackage = useStore((s) => s.savePackage);
  // Kept in the order they opened in, so a row doesn't jump to the top as you tap it.
  const [order] = useState(() => listsOf(packages).map((l) => l.id));
  const lists = listsOf(packages).sort((a, b) => (order.indexOf(a.id) + 1 || 1e6) - (order.indexOf(b.id) + 1 || 1e6));
  const has = (cards: string[]) => names.every((n) => cards.includes(n));
  return (
    <Sheet onClose={onClose} title={onMoved ? 'Move to a List' : 'Save to a List'}>
      {lists.length > 0 && (
        <ul className="list list-picks">
          {lists.map((l) => {
            const on = !onMoved && has(l.cards);
            return (
              <li key={l.id}>
                <button aria-pressed={onMoved ? undefined : on} onClick={() => {
                  savePackage({ ...l, cards: on ? withoutCards(l.cards, names) : withCards(l.cards, names) });
                  onMoved?.(l.name);
                }}>
                  <span className="sr-name">{l.name}</span>
                  <span className="muted small">{l.cards.length}</span>
                  {!onMoved && <span className={'list-check' + (on ? ' on' : '')} aria-hidden>{on ? '✓' : ''}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <NewListForm onCreate={(name) => { savePackage({ name, cards: names, list: true }); onMoved?.(name); }} />
      {!onMoved && <button className="btn ghost wide" onClick={onClose}>Done</button>}
    </Sheet>
  );
}
