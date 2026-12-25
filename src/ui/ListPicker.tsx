import { useState } from 'react';
import { useStore } from '../state/store';
import { bundlesOf, listsOf, withCards, withoutCards } from '../engine/lists';
import { Sheet } from './Sheets';

export const LIST_NAME_MAX = 60;

/** Name a list and make it. */
export function NewListForm({ onCreate, autoFocus, label = 'New list name', suggest = '' }: { onCreate: (name: string) => void; autoFocus?: boolean; label?: string; suggest?: string }) {
  const [name, setName] = useState(suggest);
  return (
    <form className="list-new" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { onCreate(name.trim()); setName(''); } }}>
      <input className="input" value={name} maxLength={LIST_NAME_MAX} placeholder={label} aria-label={label} autoFocus={autoFocus} onChange={(e) => setName(e.target.value)} />
      <button className="btn" type="submit" disabled={!name.trim()}>Create</button>
    </form>
  );
}

/**
 * Save a card to your lists (tap to add or take off), or put a pile of cards into one (`onMoved`, adds only).
 * `into` 'package' offers your packages instead, so a list's cards can go there too (Matt 2026-12-25).
 */
export function ListPicker({ names, onClose, onMoved, into = 'list', title, hint, suggest }: { names: string[]; onClose: () => void; onMoved?: (list: string) => void; into?: 'list' | 'package'; title?: string; hint?: string; suggest?: string }) {
  const pick = into === 'list' ? listsOf : bundlesOf;
  const packages = useStore((s) => s.packages);
  const savePackage = useStore((s) => s.savePackage);
  // Kept in the order they opened in, so a row doesn't jump to the top as you tap it.
  const [order] = useState(() => pick(packages).map((l) => l.id));
  const lists = pick(packages).sort((a, b) => (order.indexOf(a.id) + 1 || 1e6) - (order.indexOf(b.id) + 1 || 1e6));
  const has = (cards: string[]) => names.every((n) => cards.includes(n));
  return (
    <Sheet onClose={onClose} title={title || (onMoved ? 'Move to a List' : 'Save to a List')}>
      {hint && <p className="muted small">{hint}</p>}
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
      <NewListForm suggest={suggest} label={into === 'list' ? undefined : 'New package name'} onCreate={(name) => { savePackage({ name, cards: names, list: into === 'list' }); onMoved?.(name); }} />
      {!onMoved && <button className="btn ghost wide" onClick={onClose}>Done</button>}
    </Sheet>
  );
}
