import { tuning } from '../config/tuning';
import type { Card, Deck } from '../data/types';
import type { Candidate } from '../sources/types';
import { cached } from '../data/cards';
import { rolesOf } from './roles';

/** "Vegetables": cards whose job is a staple role and that don't synergize with this deck. */
/** A real tutor: finds a nonland card. Land fetches like Cultivate don't count. */
export function isTutor(card: Card): boolean {
  if (card.isLand) return false;
  const t = card.oracle;
  if (/search your library for (a|an|up to \w+|any number of|two|three)? ?(\w+ )?(card|creature|artifact|enchantment|instant|sorcery|planeswalker|legendary|equipment|aura|permanent)s?\b/i.test(t)
    && !/search your library for (a|an|up to \w+|two)? ?(basic )?(land|forest|plains|island|swamp|mountain)/i.test(t)) return true;
  return rolesOf(card).includes('tutor') && !/\bland\b|forest|plains|island|swamp|mountain/i.test(t.match(/search your library for [^.]*/i)?.[0] || 'x land');
}

/**
 * "Ubiquitous": played everywhere regardless of commander (e.g. Heroic Intervention, Swords).
 * Top of Scryfall's EDHREC rank, or in a big share of this commander's decks with no synergy.
 */
export function isUbiquitous(card: Card, cand?: Candidate): boolean {
  if (card.isLand) return false;
  const P = tuning.phasing;
  const sig = cand?.signals || {};
  if ((sig['edhrec.synergy'] ?? 0) >= P.synergyCutoff || sig['spellbook.combo']) return false;
  if (card.edhrecRank != null && card.edhrecRank <= P.ubiquitousRank) return true;
  return (sig['edhrec.inclusion'] ?? 0) >= P.ubiquitousInclusion && (sig['edhrec.synergy'] ?? 0) < 0.05;
}

export function isGenericStaple(card: Card, cand?: Candidate, themeHit = false): boolean {
  if (card.isLand) return false;
  const P = tuning.phasing;
  if (isUbiquitous(card, cand) || isTutor(card)) return true;
  const roles = rolesOf(card);
  if (!roles.some((r) => P.stapleRoles.includes(r))) return false;
  const sig = cand?.signals || {};
  if ((sig['edhrec.synergy'] ?? 0) >= P.synergyCutoff) return false;
  if (sig['spellbook.combo'] || sig['edhrec.theme'] || themeHit) return false;
  return true;
}

/** How far staples have phased in, 0..1, based on core picks so far. */
export function staplePhase(deck: Deck, pool: Map<string, Candidate>): number {
  const P = tuning.phasing;
  let core = 0;
  for (const dc of deck.cards) {
    if (dc.board !== 'main') continue;
    const c = cached(dc.name);
    if (!c || c.isLand) continue;
    if (!isGenericStaple(c, pool.get(c.name))) core += dc.qty;
  }
  if (core <= P.coreUntil) return 0;
  return Math.min(1, (core - P.coreUntil) / Math.max(1, P.rampUp));
}

export function corePicks(deck: Deck, pool: Map<string, Candidate>) {
  return deck.cards.filter((dc) => {
    const c = cached(dc.name);
    return dc.board === 'main' && c && !c.isLand && !isGenericStaple(c, pool.get(c.name));
  }).length;
}
