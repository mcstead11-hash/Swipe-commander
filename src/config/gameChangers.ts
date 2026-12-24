/* ---------- Official Game Changer list ----------
 * Wizards' Commander Brackets update of 2026-12-14 (59 cards in five groups):
 * https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026
 * Kept here so flags are right even before Scryfall's game_changer field and saved cards catch up.
 * A card on this list is a Game Changer, one in `removed` isn't, and any other card keeps Scryfall's flag
 * (so a later addition Scryfall knows about still shows). Update this with each Wizards check-in.
 */
export const gameChangerGroups = {
  disruption: [
    'Aura Shards', 'Braids, Cabal Minion', 'Cyclonic Rift', 'Drannith Magistrate', 'Farewell', 'Fierce Guardianship',
    'Force of Will', 'Glacial Chasm', 'Grand Arbiter Augustin IV', 'Humility', 'Narset, Parter of Veils', 'Notion Thief',
    'Opposition Agent', 'Orcish Bowmasters', "Teferi's Protection", 'Tergrid, God of Fright', 'The Tabernacle at Pendrell Vale',
  ],
  tutors: [
    'Crop Rotation', 'Demonic Consultation', 'Demonic Tutor', 'Enlightened Tutor', 'Entomb', 'Gamble', 'Gifts Ungiven',
    'Imperial Seal', 'Intuition', 'Mystical Tutor', 'Natural Order', 'Survival of the Fittest', 'Tainted Pact',
    'Vampiric Tutor', 'Worldly Tutor',
  ],
  resourceAdvantage: [
    "Bolas's Citadel", 'Field of the Dead', 'Griselbrand', "Jeska's Will", 'Mana Drain', 'Necropotence', 'Rhystic Study',
    'Seedborn Muse', 'Smothering Tithe', 'Sylvan Primordial', 'The One Ring',
  ],
  /** Permanent Fast Mana: at most 3 at bracket 4, none at 3. */
  fastMana: [
    'Ancient Tomb', 'Chrome Mox', "Gaea's Cradle", 'Gemstone Caverns', 'Grim Monolith', "Lion's Eye Diamond", 'Mana Vault',
    "Mishra's Workshop", 'Mox Amber', 'Mox Diamond', 'Mox Opal', "Serra's Sanctum",
  ],
  comboPieces: ['Ad Nauseam', 'Displacer Kitten', "Thassa's Oracle", 'Underworld Breach'],
} as const;

/** Taken off the list on 2026-12-14. */
export const gameChangersRemoved = ['Biorhythm', 'Coalition Victory', 'Consecrated Sphinx', 'Panoptic Mirror'];
