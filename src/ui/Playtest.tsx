import { useMemo, useState } from 'react';
import type { Card } from '../data/types';
import { cached } from '../data/cards';
import { useDeck } from '../state/store';
import { CardImage } from './SwipeStack';
import { Sheet } from './Sheets';

function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

/** Draw 7 from the 99 (commanders excluded), London mulligan, draw, reset. */
export function PlaytestSheet({ onClose }: { onClose: () => void }) {
  const deck = useDeck();
  const pool = useMemo(() => {
    if (!deck) return [] as Card[];
    const out: Card[] = [];
    for (const dc of deck.cards) {
      if (dc.board !== 'main' || deck.commanders.includes(dc.name)) continue;
      const c = cached(dc.name);
      if (c) for (let i = 0; i < dc.qty; i++) out.push(c);
    }
    return out;
  }, [deck]);
  type Hand = { hand: Card[]; library: Card[]; kept: boolean };
  const deal = (): Hand => { const lib = shuffle(pool); return { hand: lib.slice(0, 7), library: lib.slice(7), kept: false }; };
  const [state, setState] = useState<Hand>(deal);
  const [mulligans, setMulligans] = useState(0);
  const [toBottom, setToBottom] = useState<Set<number>>(new Set());
  const [drawn, setDrawn] = useState(0);

  if (!deck) return null;
  const lands = state.hand.filter((c) => c.isLand || c.isMdfcLand).length;
  const choosing = mulligans > 0 && !state.kept && drawn === 0;

  const restart = (m: number) => { setState(deal()); setMulligans(m); setToBottom(new Set()); setDrawn(0); };
  const keep = () => {
    const bottom = state.hand.filter((_, i) => toBottom.has(i));
    setState({ hand: state.hand.filter((_, i) => !toBottom.has(i)), library: [...state.library, ...bottom], kept: true });
    setToBottom(new Set());
  };
  const draw = () => {
    if (!state.library.length) return;
    setState({ ...state, hand: [...state.hand, state.library[0]], library: state.library.slice(1) });
    setDrawn(drawn + 1);
  };

  return (
    <Sheet onClose={onClose} title="Playtest Hand">
      {pool.length < 7 ? <div className="muted">Add at least 7 cards to the deck to draw a hand.</div> : (
        <>
          <div className="muted small">
            {state.library.length} in library · {lands} land{lands === 1 ? '' : 's'} in hand
            {mulligans > 0 ? ` · mulligan ${mulligans}` : ''}{drawn ? ` · drew ${drawn}` : ''}
          </div>
          {choosing && <div className="flag-box">Tap {mulligans} card{mulligans > 1 ? 's' : ''} to put on the bottom ({toBottom.size}/{mulligans}).</div>}
          <div className="hand">
            {state.hand.map((c, i) => (
              <button key={i} className={'hand-card' + (toBottom.has(i) ? ' bottom' : '') + (i >= state.hand.length - drawn ? ' new' : '')}
                onClick={() => {
                  if (!choosing) return;
                  const s = new Set(toBottom);
                  if (s.has(i)) s.delete(i); else if (s.size < mulligans) s.add(i);
                  setToBottom(s);
                }}>
                <CardImage card={c} zoom={!choosing} />
              </button>
            ))}
          </div>
          <div className="row wrap center">
            {choosing ? (
              <button className="btn" disabled={toBottom.size !== mulligans} onClick={keep}>Keep {7 - mulligans}</button>
            ) : (
              <button className="btn" onClick={draw} disabled={!state.library.length}>Draw</button>
            )}
            <button className="btn ghost" onClick={() => restart(mulligans + 1)} disabled={mulligans >= 6}>Mulligan</button>
            <button className="btn ghost" onClick={() => restart(0)}>Reset</button>
          </div>
        </>
      )}
    </Sheet>
  );
}
