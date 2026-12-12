import { useState } from 'react';
import type { Combo } from '../sources/spellbook';
import { comboUrl } from '../sources/spellbook';
import { Sheet } from './Sheets';
import { ManaText } from './Mana';

/**
 * Combo readout: tap the ∞ badge on a swipe card (or a combo on Overview). Each 2-3 card infinite,
 * from Commander Spellbook: the pieces (which you already run), what it needs, how it goes, what it makes.
 */
export function ComboSheet({ combos, card, have, onClose }: { combos: Combo[]; card?: string; have: Set<string>; onClose: () => void }) {
  const [i, setI] = useState(0);
  const c = combos[Math.min(i, combos.length - 1)];
  if (!c) return null;
  return (
    <Sheet onClose={onClose} title={combos.length > 1 ? `Infinite Combos (${combos.length})` : 'Infinite Combo'}>
      <div className="combo-sheet">
        {combos.length > 1 && (
          <div className="chips combo-tabs" role="tablist">
            {combos.map((x, n) => (
              <button key={n} role="tab" aria-selected={n === i} className={'chip' + (n === i ? ' on' : '')} onClick={() => setI(n)}>
                {x.cards.filter((p) => p !== card).join(' + ') || x.cards.join(' + ')}
              </button>
            ))}
          </div>
        )}
        <div className="combo-pieces">
          {c.cards.map((name, n) => {
            const tag = name === card ? 'This card' : have.has(name) ? 'In your deck' : 'Not in deck';
            return (
              <figure key={name} className={'combo-piece' + (have.has(name) || name === card ? '' : ' missing')}>
                {c.images?.[n] ? <img src={c.images[n]} alt={name} loading="lazy" /> : <div className="combo-noimg">{name}</div>}
                <figcaption><b>{name}</b><span className="muted small">{tag}</span></figcaption>
              </figure>
            );
          })}
        </div>
        {c.produces.length > 0 && (
          <><h5>Result</h5><ul className="notes">{c.produces.map((p) => <li key={p}>{p}</li>)}</ul></>
        )}
        {(c.prereqs?.length || c.mana) ? (
          <><h5>Setup</h5><ul className="notes">
            {c.mana && <li>Mana needed: <ManaText text={c.mana} /></li>}
            {c.prereqs?.map((p, n) => <li key={n}><ManaText text={p} /></li>)}
          </ul></>
        ) : null}
        {c.steps?.length ? (
          <><h5>Steps</h5><ol className="notes combo-steps">{c.steps.map((s, n) => <li key={n}><ManaText text={s} /></li>)}</ol></>
        ) : null}
        <a className="btn ghost wide" href={comboUrl(c)} target="_blank" rel="noopener noreferrer">Open on Commander Spellbook ↗</a>
      </div>
    </Sheet>
  );
}
