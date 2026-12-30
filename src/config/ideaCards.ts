/**
 * Cards pictured on an idea's tile (Lists and Free Swipe). Only pictures: what you swipe comes from the idea's own
 * search. The first three a player's rules allow are shown, so each has spares.
 */
export const IDEA_CARDS: Record<string, string[]> = {
  'Mana Rocks': ['Arcane Signet', 'Sol Ring', 'Fellwar Stone', 'Mind Stone', 'Thought Vessel'],
  'Card Draw': ["Night's Whisper", 'Rhystic Study', 'Harmonize', 'Phyrexian Arena', 'Sign in Blood'],
  Removal: ['Beast Within', 'Swords to Plowshares', 'Chaos Warp', 'Path to Exile', 'Generous Gift'],
  'Commanders to Try': ['Krenko, Mob Boss', "Atraxa, Praetors' Voice", 'Meren of Clan Nel Toth', 'Edgar Markov', 'The Ur-Dragon'],
  'Hidden Treasures': ["Conjurer's Closet", 'Mirage Mirror', 'Strionic Resonator', 'Helm of the Host', 'Vedalken Orrery'],
  'Interesting Cards': ['Hive Mind', 'Panharmonicon', 'Possibility Storm', 'Thousand-Year Storm', 'Eye of the Storm'],
  'Blue Mana Rocks': ['Sky Diamond', 'Midnight Clock', 'Azorius Signet', 'Dimir Signet', 'Izzet Signet'],
  'Cheap Green Removal': ["Nature's Claim", 'Beast Within', "Kenrith's Transformation", 'Ram Through', 'Return to Nature'],
  'Black Sacrifice Outlets': ['Carrion Feeder', 'Viscera Seer', 'Woe Strider', 'Yahenni, Undying Partisan', 'Bloodthrone Vampire'],
  Elves: ['Elvish Mystic', 'Elvish Archdruid', 'Priest of Titania', 'Llanowar Elves', 'Elvish Warmaster'],
  'Red Token Makers Under $2': ['Dragon Fodder', 'Young Pyromancer', "Krenko's Command", 'Hordeling Outburst', 'Empty the Warrens'],
  'Instant Card Draw': ['Opt', 'Fact or Fiction', 'Brainstorm', 'Think Twice', 'Frantic Search'],
};
/** The pair on the Upgrade screen: a plain card out, a better one for the same job in. */
export const SWAP_PAIR = { out: 'Divination', in: 'Fact or Fiction' };
