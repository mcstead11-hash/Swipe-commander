import { useEffect, useState } from 'react';
import type { Card } from '../data/types';
import { cached, getCards } from '../data/cards';
import { ruleHides } from '../engine/rules';
import { IDEA_CARDS } from '../config/ideaCards';
import { Pic } from './picture';

/** Look up cards by name and redraw once they're in. A lookup that fails just leaves the cards face down. */
export function useCards(names: string[]) {
  const [, loaded] = useState(0);
  const key = names.join('|');
  useEffect(() => {
    if (!names.some((n) => !cached(n))) return;
    let live = true;
    void getCards(names).then(() => { if (live) loaded((x) => x + 1); }).catch(() => undefined);
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** One card picture, face down until it loads. The words beside it already say what it's for. */
export function CardPic({ card }: { card?: Card }) {
  return <span className={'card-pic' + (card ? '' : ' back')}>{card && <Pic src={card.images[0]} alt="" draggable={false} fallback={<span className="pick-fallback">{card.name}</span>} />}</span>;
}

/** Ideas as tiles with a few real cards on each, instead of a row of words on an empty screen (Matt 2026-12-30). */
export function IdeaTiles({ names, label, onPick }: { names: string[]; label: string; onPick: (name: string) => void }) {
  useCards(names.flatMap((n) => IDEA_CARDS[n] ?? []));
  return (
    <div className="idea-tiles" role="group" aria-label={label}>
      {names.map((n) => {
        const all = IDEA_CARDS[n] ?? [];
        const cards = all.map((x) => cached(x)).filter((c): c is Card => !!c && !ruleHides(c));
        return (
          <button key={n} className="idea-tile" onClick={() => onPick(n)}>
            <b>{n}</b>
            <span className="idea-fan" aria-hidden>{[0, 1, 2].map((i) => <CardPic key={i} card={cards[i]} />)}</span>
          </button>
        );
      })}
    </div>
  );
}
