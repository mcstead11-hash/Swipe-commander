import { useState } from 'react';
import { Sheet } from './Sheets';
import { useStore } from '../state/store';
import { versionSummary, cardsAt } from '../engine/versions';
import type { Deck } from '../data/types';

const when = (t: number) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const mainCount = (cards: Deck['cards']) => cards.filter((c) => c.board === 'main').reduce((n, c) => n + c.qty, 0);

/** Deck > Overview > Version History: what changed and when, with Restore on every older version. */
export function HistorySheet({ deck, onClose }: { deck: Deck; onClose: () => void }) {
  const restoreVersion = useStore((s) => s.restoreVersion);
  const [open, setOpen] = useState<number>();
  const [done, setDone] = useState('');
  const vs = deck.versions ?? [];
  const rows = vs.map((v, i) => ({ v, i })).reverse();
  return (
    <Sheet onClose={onClose} title="Version History">
      {done && <div className="flag-box">{done}</div>}
      {!rows.length && <p className="muted">Changes to your cards show up here.</p>}
      <ul className="history">
        {rows.map(({ v, i }) => {
          const s = versionSummary(v);
          const latest = i === vs.length - 1;
          const restored = v.restoredTo !== undefined;
          return (
            <li key={v.at} className={open === i ? 'open' : undefined}>
              <button className="history-row" onClick={() => setOpen(open === i ? undefined : i)} aria-expanded={open === i}>
                <span className="history-when">{when(v.end)}{latest && <span className="history-now">Current</span>}</span>
                <span className="history-sum">
                  {restored ? `Restored ${when(v.restoredTo!)}` : <>
                    {s.added.length > 0 && <span className="history-add">+{s.added.length}</span>}
                    {s.cut.length > 0 && <span className="history-cut">−{s.cut.length}</span>}
                    {!s.added.length && !s.cut.length && <span className="muted">Maybe pile</span>}
                  </>}
                </span>
              </button>
              {open === i && (
                <div className="history-body">
                  {s.added.length > 0 && <p><b className="history-add">Added</b> {s.added.join(', ')}</p>}
                  {s.cut.length > 0 && <p><b className="history-cut">Cut</b> {s.cut.join(', ')}</p>}
                  {s.side > 0 && <p className="muted small">{s.side} Sideboard {s.side === 1 ? 'change' : 'changes'}</p>}
                  {s.maybe > 0 && <p className="muted small">{s.maybe} Maybe pile {s.maybe === 1 ? 'change' : 'changes'}</p>}
                  {!latest && (
                    <button className="btn ghost wide" onClick={() => {
                      restoreVersion(i);
                      setOpen(undefined);
                      setDone(`Back to ${when(v.end)} (${mainCount(cardsAt(deck, i))} cards). Your newer list is saved above.`);
                    }}>Restore This Version</button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
