import type { CardPackage } from '../data/types';

/**
 * Ready-made lists (Matt 2026-12-25: "start new builders off with a few template lists"). New builders get them all;
 * everyone else can add one from the Lists screen. Ordinary lists from then on: edit, add to or delete them freely.
 * Colors are kept even, so any deck gets a few cards from each. No Game Changers, so adding one never moves a bracket.
 */
export const TEMPLATE_LISTS: CardPackage[] = [
  {
    id: 'template-mana-rocks', name: 'Mana Rocks', updatedAt: 0, list: true,
    cards: [
      'Sol Ring', 'Arcane Signet', 'Fellwar Stone', 'Mind Stone', 'Thought Vessel', "Commander's Sphere",
      'Azorius Signet', 'Dimir Signet', 'Rakdos Signet', 'Gruul Signet', 'Selesnya Signet',
      'Orzhov Signet', 'Izzet Signet', 'Golgari Signet', 'Boros Signet', 'Simic Signet',
      'Talisman of Progress', 'Talisman of Dominance', 'Talisman of Indulgence', 'Talisman of Impulse', 'Talisman of Unity',
      'Talisman of Hierarchy', 'Talisman of Creativity', 'Talisman of Resilience', 'Talisman of Conviction', 'Talisman of Curiosity',
    ],
  },
  {
    // Good cards most decks pass over.
    id: 'template-hidden-treasures', name: 'Hidden Treasures', updatedAt: 0, list: true,
    cards: [
      'Redemption Arc', 'Dawn Charm', 'Tragic Arrogance',
      'Synthetic Destiny', 'Perplexing Test', 'Asinine Antics',
      'Parting Thoughts', 'Within Range', 'Withering Boon',
      "Enchanter's Bane", 'Charging Cinderhorn', 'Mob Rule',
      'Creeperhulk', 'Gruff Triplets', 'Healing Technique',
      'Cauldron of Souls', 'Acorn Catapult', 'Underdark Rift',
    ],
  },
  {
    id: 'template-card-draw', name: 'Card Draw', updatedAt: 0, list: true,
    cards: [
      'Esper Sentinel', 'Welcoming Vampire', 'Mentor of the Meek',
      'Mulldrifter', 'Fact or Fiction', 'Pull from Tomorrow',
      "Night's Whisper", 'Read the Bones', 'Phyrexian Arena',
      'Light Up the Stage', 'Reckless Impulse', 'Outpost Siege',
      'Harmonize', 'Beast Whisperer', 'Guardian Project',
      'Skullclamp',
    ],
  },
  {
    id: 'template-removal', name: 'Removal', updatedAt: 0, list: true,
    cards: [
      'Swords to Plowshares', 'Path to Exile', 'Generous Gift',
      'Pongify', 'Rapid Hybridization', 'Reality Shift',
      'Infernal Grasp', 'Go for the Throat', 'Feed the Swarm',
      'Chaos Warp', 'Abrade', 'Lightning Bolt',
      'Beast Within', "Kenrith's Transformation", 'Krosan Grip',
    ],
  },
  {
    id: 'template-commanders', name: 'Commanders to Try', updatedAt: 0, list: true,
    cards: [
      'Krenko, Mob Boss', 'Meren of Clan Nel Toth', 'Talrand, Sky Summoner', 'Lathril, Blade of the Elves', 'Giada, Font of Hope',
      'Wilhelt, the Rotcleaver', 'Isshin, Two Heavens as One', 'Prosper, Tome-Bound', "Kykar, Wind's Fury", "Gishath, Sun's Avatar",
    ],
  },
];

/** The one sample package handed out before ready-made lists. */
const OLD_STARTER = 'starter-rocks';
/** Handed out by the app and never changed since. */
export const untouched = (p: CardPackage) => !p.updatedAt && (p.id === OLD_STARTER || TEMPLATE_LISTS.some((t) => t.id === p.id));
/** Someone who has never started a deck or saved anything: give them the ready-made lists once (deleting them sticks). */
export const isNewBuilder = (decks: number, startedAt: number | undefined, packages: CardPackage[]) =>
  !decks && !startedAt && packages.length === 1 && packages[0].id === OLD_STARTER && untouched(packages[0]);
