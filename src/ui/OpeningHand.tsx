import { useMemo } from 'react';
import type { Color, Deck } from '../data/types';
import { handOdds } from '../engine/openingHand';
import { tuning } from '../config/tuning';
import { Bar } from './StatsView';

const pct = (p: number) => `${Math.round(p * 100)}%`;
const shortName = (name: string) => name.split(' // ')[0].split(',')[0];

/** Stats tab: lands in the opening seven, and how often the deck plays on curve. Hidden until the deck is nearly full. */
export function OpeningHand({ deck, identity }: { deck: Deck; identity: Color[] }) {
  const odds = useMemo(() => handOdds(deck, identity), [deck.cards, deck.commanders, identity]);
  if (!odds) return null;
  const [lo, hi] = tuning.openingHand.goodLands;
  return (
    <>
      <h5>Opening Hand</h5>
      <div className="hand-tiles">
        <div><b>{odds.avgLands.toFixed(1)}</b><span className="muted small">Average lands</span></div>
        <div><b>{pct(odds.goodLands)}</b><span className="muted small">Hands with {lo} to {hi} lands</span></div>
      </div>
      {odds.curve.map((r) => <Bar key={r.turn} overOk have={r.chance} want={1} label={`On Curve, Turn ${r.turn}`} right={pct(r.chance)} />)}
      {odds.commanders.map((r) => <Bar key={r.name} overOk have={r.chance} want={1} label={`${shortName(r.name)} on Turn ${r.turn}`} right={pct(r.chance)} />)}
      <div className="muted small">A land every turn and a spell that costs exactly that much. Ramp and mulligans aren't counted.</div>
    </>
  );
}
