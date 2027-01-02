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

/** Spend of target for the top bar's small line, on every tab that offers cards (Swipe, Stats, Lands). The tracker itself is under the pepper, and in Your Lands. */
export function BudgetFigure({ deck, stats }: { deck: Deck; stats: BudgetView }) {
  const t = budgetTrack(deck, stats);
  if (!t) return null;
  return <> · <span className={'budget-figure pace-' + t.pace}>{money(t.spent, undefined, 0)}/{money(t.target, undefined, 0)}</span></>;
}

/** The Deck header's line for a deck with a budget: cost, budget, and what's left. Cents show when whole dollars would read the same. */
export function BudgetLine({ deck, stats }: { deck: Deck; stats: BudgetView }) {
  const t = budgetTrack(deck, stats);
  if (!t) return null;
  const close = Math.abs(t.left) >= 0.005 && money(t.spent, undefined, 0) === money(t.target, undefined, 0);
  const left = Math.abs(t.left);
  return (
    <div className={'hero-budget pace-' + t.pace}>
      <span><b>{money(t.spent, undefined, close ? 2 : 0)}</b> of {money(t.target, undefined, 0)} budget</span>
      <span className="budget-bar" aria-hidden><span className="budget-fill" style={{ width: Math.min(100, t.spentShare * 100) + '%' }} /></span>
      {left >= 0.005 && <span className="hb-left">{money(left, undefined, left < 10 ? 2 : 0)} {t.left > 0 ? 'left' : 'over'}</span>}
    </div>
  );
}
