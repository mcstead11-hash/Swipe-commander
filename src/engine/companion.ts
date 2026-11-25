import type { Card } from '../data/types';

/**
 * Companion deckbuilding rules. With a companion set, every card in the deck
 * (commanders included) has to meet its condition, so the feed, Finish and
 * Upgrade only offer cards that do, and the Deck tab flags any that don't.
 */
export interface CompanionRule {
  name: string;
  rule: string; // short plain-English summary
  /** null when the card is fine; otherwise a short reason. `deck` = the other nonland cards already in the deck. */
  check: (card: Card, deck: Card[]) => string | null;
}

const front = (c: Card) => c.typeLine.split(' // ')[0];
const isPermanent = (c: Card) => /Creature|Artifact|Enchantment|Planeswalker|Battle|Land/.test(front(c));
const TYPES = ['Creature', 'Artifact', 'Enchantment', 'Planeswalker', 'Instant', 'Sorcery', 'Battle', 'Kindred', 'Tribal'];
const ACTIVATED_KEYWORDS = /^(Equip|Crew|Cycling|Ninjutsu|Level up|Reconfigure|Outlast|Scavenge|Unearth|Embalm|Eternalize|Channel|Transmute|Forecast|Boast|Exhaust)\b/;
const typesOf = (c: Card) => TYPES.filter((t) => front(c).includes(t));

export const COMPANIONS: Record<string, CompanionRule> = {
  'Lurrus of the Dream-Den': {
    name: 'Lurrus of the Dream-Den', rule: 'Every permanent has mana value 2 or less',
    check: (c) => (isPermanent(c) && c.mv > 2 ? `permanent with mana value ${c.mv}` : null),
  },
  'Keruga, the Macrosage': {
    name: 'Keruga, the Macrosage', rule: 'Every nonland card has mana value 3 or more',
    check: (c) => (c.mv < 3 ? `mana value ${c.mv}` : null),
  },
  'Gyruda, Doom of Depths': {
    name: 'Gyruda, Doom of Depths', rule: 'Every nonland card has an even mana value',
    check: (c) => (c.mv % 2 ? `odd mana value (${c.mv})` : null),
  },
  'Obosh, the Preypiercer': {
    name: 'Obosh, the Preypiercer', rule: 'Every nonland card has an odd mana value',
    check: (c) => (c.mv % 2 ? null : `even mana value (${c.mv})`),
  },
  'Jegantha, the Wellspring': {
    name: 'Jegantha, the Wellspring', rule: 'No card has the same mana symbol twice in its cost',
    check: (c) => {
      const syms = (c.manaCost.split(' // ')[0].match(/\{[^}]+\}/g) || []).filter((s) => !/^\{\d+\}$/.test(s));
      const dup = syms.find((s, i) => syms.indexOf(s) !== i);
      return dup ? `two ${dup} in its cost` : null;
    },
  },
  'Kaheera, the Orphanguard': {
    name: 'Kaheera, the Orphanguard', rule: 'Every creature is a Cat, Elemental, Nightmare, Dinosaur or Beast',
    check: (c) => (/Creature/.test(front(c)) && !/\b(Cat|Elemental|Nightmare|Dinosaur|Beast)\b/.test(front(c)) ? 'creature of another type' : null),
  },
  'Zirda, the Dawnwaker': {
    name: 'Zirda, the Dawnwaker', rule: 'Every permanent has an activated ability',
    check: (c) => {
      if (!isPermanent(c)) return null;
      const lines = c.oracle.replace(/\([^)]*\)/g, '').replace(/"[^"]*"/g, '').split('\n');
      return lines.some((l) => /^[^:]{1,80}:/.test(l) || ACTIVATED_KEYWORDS.test(l)) ? null : 'no activated ability';
    },
  },
  'Umori, the Collector': {
    name: 'Umori, the Collector', rule: 'Every nonland card shares a card type',
    check: (c, deck) => {
      // The deck's main card type is the one everything has to share.
      const counts = TYPES.map((t) => [t, deck.filter((d) => typesOf(d).includes(t)).length] as const).sort((x, y) => y[1] - x[1]);
      if (!counts[0][1]) return null;
      const main = counts[0][0];
      return typesOf(c).includes(main) ? null : `not a ${main.toLowerCase()}`;
    },
  },
  'Lutri, the Spellchaser': { name: 'Lutri, the Spellchaser', rule: 'No duplicate nonland cards (always true in Commander)', check: () => null },
  'Yorion, Sky Nomad': { name: 'Yorion, Sky Nomad', rule: 'Needs 20 extra cards, which Commander does not allow', check: () => null },
};

export const companionRule = (name?: string) => (name ? COMPANIONS[name] || null : null);

/** Why a card breaks the deck's companion rule, or null. Lands are always allowed. */
export function companionBlock(card: Card, companion: string | undefined, deck: Card[] = []): string | null {
  const r = companionRule(companion);
  if (!r || card.isLand || card.name === companion) return null;
  return r.check(card, deck.filter((d) => !d.isLand && d.name !== card.name));
}

/** Extra Scryfall search clause so candidate searches only fetch cards the companion allows. */
const QUERY: Record<string, string> = {
  'Lurrus of the Dream-Den': '-(t:permanent mv>2)',
  'Keruga, the Macrosage': 'mv>=3',
  'Gyruda, Doom of Depths': 'mv:even',
  'Obosh, the Preypiercer': 'mv:odd',
  'Kaheera, the Orphanguard': '-(t:creature -t:cat -t:elemental -t:nightmare -t:dinosaur -t:beast)',
};
export const companionQuery = (name?: string) => (name && QUERY[name] ? ' ' + QUERY[name] : '');
