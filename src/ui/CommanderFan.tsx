import { useEffect, useState } from 'react';
import type { Card } from '../data/types';
import { popularCommanders } from '../data/popular';
import { ruleHides } from '../engine/rules';
import { Pic } from './picture';

const CARDS = 5;

/**
 * Home's hand of real cards (Matt 2026-12-28): the week's popular commanders, each one a tap away from a new deck.
 * Face-down cards hold the space while they load; with no connection the fan steps aside.
 */
export function CommanderFan({ onPick }: { onPick: (name: string) => void }) {
  const [cards, setCards] = useState<Card[]>();
  useEffect(() => {
    let live = true;
    void popularCommanders().then((cs) => { if (live) setCards(cs.filter((c) => !ruleHides(c)).slice(0, CARDS)); });
    return () => { live = false; };
  }, []);
  if (cards && !cards.length) return null;
  const mid = ((cards?.length ?? CARDS) - 1) / 2;
  return (
    <div className="cfan" aria-busy={!cards}>
      <div className="cfan-cards">
        {(cards ?? Array.from({ length: CARDS }, () => undefined)).map((c, i) => {
          const off = i - mid;
          const style = { '--off': off, '--turn': `${off * 7}deg`, '--drop': `${off * off * 5}px`, zIndex: 10 - Math.round(Math.abs(off) * 2) } as React.CSSProperties;
          return c
            ? <button key={c.name} className="cfan-card" style={style} onClick={() => onPick(c.name)} aria-label={`Start a deck with ${c.name}`} title={c.name}>
                <Pic src={c.images[0]} alt="" draggable={false} fallback={<span className="pick-fallback">{c.name}</span>} />
              </button>
            : <span key={i} className="cfan-card back" style={style} aria-hidden />;
        })}
      </div>
      <p className="muted small">Popular this week. Tap one to build it.</p>
    </div>
  );
}
