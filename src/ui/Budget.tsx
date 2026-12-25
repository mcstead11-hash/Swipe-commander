import { useBack } from './back';
import { useState } from 'react';
import { budgetTrack, budgetPaceLine, money, priciest } from '../engine/budget';
import { cached } from '../data/cards';
import type { Card, Deck } from '../data/types';
import type { BudgetView } from '../engine/budget';

/**
 * Budget tracker (decks with a deck budget only): spend vs target, with a tick showing how much
 * of the deck is built, so pace reads at a glance. `detailed` adds the priciest cards.
 */
export function BudgetTracker({ deck, stats, detailed, onOpenCard }: { deck: Deck; stats: BudgetView; detailed?: boolean; onOpenCard?: (name: string) => void }) {
  const t = budgetTrack(deck, stats);
  if (!t) return null;
  const top = detailed ? priciest(deck, deck.cards.filter((c) => c.board === 'main').map((c) => cached(c.name)).filter((c): c is Card => !!c)) : [];
  return (
    <div className={'budget-track pace-' + t.pace}>
      <div className="budget-head">
        <span><b>{money(t.spent, undefined, 0)}</b><span className="muted"> of {money(t.target, undefined, 0)}</span></span>
        <span className="muted small">{t.left >= 0 ? `${money(t.left, undefined, 0)} left` : `${money(-t.left, undefined, 0)} over`}</span>
      </div>
      <div className="budget-bar" role="img" aria-label={`${Math.round(t.spentShare * 100)}% of budget spent, ${Math.round(t.filledShare * 100)}% of deck built`}>
        <div className="budget-fill" style={{ width: Math.min(100, t.spentShare * 100) + '%' }} />
        <div className="budget-tick" style={{ left: t.filledShare * 100 + '%' }} title="How much of the deck is built" />
      </div>
      <div className="budget-line small">{budgetPaceLine(t)}</div>
      {t.openSlots > 0 && t.left > 0 && <div className="muted small">About {money(t.perSlot)} per open slot.</div>}
      {deck.budgetSkipCommander && <div className="muted small">Your commander isn't counted.</div>}
      {top.length > 0 && (
        <ul className="budget-top">
          {top.map(({ card, price }) => (
            <li key={card.name} onClick={onOpenCard ? () => onOpenCard(card.name) : undefined}>
              <span className="name">{card.name}</span><span className="muted">{money(price)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Small pill for the swipe screen: spend of target, with a hairline bar. Tap for the tracker. */
export function BudgetPill({ deck, stats }: { deck: Deck; stats: BudgetView }) {
  const [open, setOpen] = useState(false);
  useBack(open, () => setOpen(false));
  const t = budgetTrack(deck, stats);
  if (!t) return null;
  return (
    <div className="spice budget-pill-wrap">
      <button className={'spice-btn budget-pill pace-' + t.pace + (open ? ' on' : '')} onClick={() => setOpen(!open)} aria-label={`Budget: ${money(t.spent, undefined, 0)} of ${money(t.target, undefined, 0)}. Tap for details.`}>
        <span>{money(t.spent, undefined, 0)}<span className="muted">/{money(t.target, undefined, 0)}</span></span>
        <span className="budget-pill-bar" aria-hidden><span style={{ width: Math.min(100, t.spentShare * 100) + '%' }} /></span>
      </button>
      {open && (
        <>
          <div className="spice-scrim" onClick={() => setOpen(false)} />
          <div className="spice-pop budget-pop">
            <div className="spice-title">Budget</div>
            <BudgetTracker deck={deck} stats={stats} />
          </div>
        </>
      )}
    </div>
  );
}
