import { ruleHides } from './rules';
import { isPauper, legalInPauper } from './pauper';
import { priceOf, money } from './budget';
import { deckStats } from './stats';
import type { Card, CardPackage, Deck } from '../data/types';
import { cached, fitsIdentity, isPlayable, norm } from '../data/cards';

/** Base packages: reusable card bundles that drop into any deck whose colors allow them. */

export interface PackagePlan {
  add: Card[]; // will be added
  inDeck: string[]; // already in the deck
  offColor: string[]; // outside the commander's colors
  overBudget: string[]; // over the per-card cap
  ruledOut?: string[]; // your own Never Show rules (Profile > My Rules) leave these out
  notCommon?: string[]; // Pauper Commander decks: never printed at common (left out)
  overDeckBudget?: string; // adding the rest would take the deck past its budget (still added, just flagged)
  unknown: string[]; // not found on Scryfall
}

export function planPackage(pkg: CardPackage, deck: Deck, identity: string[]): PackagePlan {
  const plan: PackagePlan = { add: [], inDeck: [], offColor: [], overBudget: [], unknown: [] };
  const inDeck = new Set(deck.cards.filter((c) => c.board === 'main').map((c) => norm(c.name)));
  for (const c of deck.commanders) inDeck.add(norm(c));
  for (const name of pkg.cards) {
    const card = cached(name);
    if (!card) { plan.unknown.push(name); continue; }
    if (inDeck.has(norm(card.name))) plan.inDeck.push(card.name);
    else if (isPauper(deck) && fitsIdentity(card, identity as Card['identity']) && !legalInPauper(card)) (plan.notCommon ||= []).push(card.name);
    else if (!fitsIdentity(card, identity as Card['identity']) || (!isPauper(deck) && !isPlayable(card))) plan.offColor.push(card.name);
    else if (ruleHides(card, deck)) (plan.ruledOut ||= []).push(card.name);
    else if (deck.budgetCard && (priceOf(card) ?? 0) > deck.budgetCard) plan.overBudget.push(card.name);
    else plan.add.push(card);
  }
  if (deck.budgetDeck) {
    const total = deckStats(deck).price + plan.add.reduce((s, c) => s + (priceOf(c) || 0), 0);
    if (total > deck.budgetDeck + 1e-9) plan.overDeckBudget = `Takes the deck to ${money(total, undefined, 0)}, over your ${money(deck.budgetDeck, undefined, 0)} budget`;
  }
  return plan;
}

/** One example package so the feature isn't empty on first open. Edit or delete it freely. */
export const STARTER_PACKAGES: CardPackage[] = [
  {
    id: 'starter-rocks',
    name: 'Mana rocks',
    updatedAt: 0,
    cards: [
      'Sol Ring', 'Arcane Signet', 'Fellwar Stone', 'Mind Stone', "Commander's Sphere",
      'Azorius Signet', 'Dimir Signet', 'Rakdos Signet', 'Gruul Signet', 'Selesnya Signet',
      'Orzhov Signet', 'Izzet Signet', 'Golgari Signet', 'Boros Signet', 'Simic Signet',
      'Talisman of Progress', 'Talisman of Dominance', 'Talisman of Indulgence', 'Talisman of Impulse', 'Talisman of Unity',
      'Talisman of Hierarchy', 'Talisman of Creativity', 'Talisman of Resilience', 'Talisman of Conviction', 'Talisman of Curiosity',
    ],
  },
];
