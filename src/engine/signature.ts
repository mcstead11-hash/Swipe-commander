import { tuning } from '../config/tuning';
import type { Deck } from '../data/types';
import { cached } from '../data/cards';
import { isTutor } from './phase';
import { isResurfaced } from './resurface';
import type { Scored } from './score';

/**
 * Signature cards (Matt 2027-01-01): what this commander's decks play far more than other decks do. Goal words are worth
 * so many points that a key card whose text doesn't say them (Wall of Omens for Brago) never got near the top, and tutors
 * waited whatever their synergy. So they get a turn of their own, in the feed and in Finish (tuning.signature).
 * It goes by synergy and Quality, never by how widely a card is played.
 */

/** One card in this many is a signature card (0 = never: top spice, and bracket 1, where the idea leads). */
export function signatureEvery(deck: Deck): number {
  if (deck.bracket === 1) return 0;
  return tuning.signature.everyBySpice[deck.spice ?? tuning.spice.unsetDefault] ?? 0;
}

export function isSignature(s: Scored): boolean {
  const S = tuning.signature;
  return !s.card.isLand && (s.signals['edhrec.synergy'] ?? 0) >= S.minSynergy && (s.grades?.quality ?? 0) >= S.minQuality;
}

const value = (s: Scored) => (s.signals['edhrec.synergy'] ?? 0) * (s.grades?.quality ?? 0);

/** The signature cards still worth a turn, best first. Not ones you passed on before, in this deck or in several others. */
export function signatureCards(ranked: Scored[], deck: Deck): Scored[] {
  let tutors: boolean | undefined; // the deck has all the tutors it wants
  const full = () => tutors ??= deck.cards.filter((d) => { const c = d.board === 'main' ? cached(d.name) : undefined; return !!c && isTutor(c); }).length >= (tuning.bracketPower.tutors[deck.bracket]?.cap ?? tuning.phasing.tutorCap);
  return ranked.filter((s) => isSignature(s) && !s.signals.goalAvoid && !s.signals.comboOff && !s.signals.rejected
    && !isResurfaced(deck, s.card.name) && !(isTutor(s.card) && full())).sort((a, b) => value(b) - value(a));
}

/** Is this swipe position a signature turn? Even positions at 4 and 6, so it never takes the off-goal turn (sideEvery). */
export function signatureTurn(deck: Deck): boolean {
  const every = signatureEvery(deck);
  return every > 0 && (deck.swipeCount ?? 0) % every === 2;
}

/** The feed's signature card: one of the best few, drawn by chance so two decks for one commander don't open alike. */
export function pickSignature(ranked: Scored[], deck: Deck, rng: () => number): Scored | undefined {
  const top = signatureCards(ranked, deck).slice(0, tuning.signature.drawFrom);
  let r = rng() * top.reduce((a, s) => a + value(s), 0);
  for (const s of top) if ((r -= value(s)) <= 0) return s;
  return top[0];
}
