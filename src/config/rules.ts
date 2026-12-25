/**
 * Your own rules (Profile > My Rules): the card groups the rule reader knows by name, on top of the ones
 * Free Swipe already knows (engine/freeSwipe.ts PHRASES and theme names). First match wins, so put longer or
 * narrower phrases first. Patterns run on lowercase text with apostrophes removed.
 *
 * `cards` = a closed list, matched right on the device. `q` = a Scryfall search, whose card names are saved.
 * `also` = another thing the same words could mean, offered as a choice before the rule is saved.
 */
export interface RuleGroup { re: RegExp; label: string; q?: string; cards?: string[]; also?: { label: string; q?: string; cards?: string[] } }

export const ORIGINAL_DUALS = ['Tundra', 'Underground Sea', 'Badlands', 'Taiga', 'Savannah', 'Scrubland', 'Volcanic Island', 'Bayou', 'Plateau', 'Tropical Island'];
const DUALS = { label: 'original dual lands', cards: ORIGINAL_DUALS };
const TWO_COLOR = { label: 'every two-color land', q: '(t:land id=2)' };

export const RULE_GROUPS: RuleGroup[] = [
  // "alpha/beta dual lands", "ABUR duals", "OG duals", "original dual lands from Alpha"
  { re: /\b(?:(?:alpha|beta|unlimited|revised|abur?|abu|originals?|og|old(?:[ -]school)?|true|real|reserved list)(?:[\s/,&-]+(?:and |or )?))+dual(?: ?lands?|s)?\b(?: from (?:alpha|beta)(?:(?:\/| and | or )(?:alpha|beta))?)?|\bdual(?: ?lands|s) from (?:alpha|beta)(?:(?:\/| and | or )(?:alpha|beta))?/, ...DUALS },
  { re: /\bdual(?: ?lands?|s)\b/, ...DUALS, also: TWO_COLOR },
  { re: /\b(?:two|2)[ -]colou?r lands?\b/, ...TWO_COLOR },
  { re: /\bfetch(?: ?lands?|es)\b/, label: 'fetch lands', q: 'is:fetchland' },
  { re: /\bshock(?: ?lands?|s)\b/, label: 'shock lands', q: 'is:shockland' },
  { re: /\bcheck ?lands?\b/, label: 'check lands', q: 'is:checkland' },
  { re: /\bfast ?lands?\b/, label: 'fast lands', q: 'is:fastland' },
  { re: /\bslow ?lands?\b/, label: 'slow lands', q: 'is:slowland' },
  { re: /\bpain ?lands?\b/, label: 'pain lands', q: 'is:painland' },
  { re: /\bfilter ?lands?\b/, label: 'filter lands', q: 'is:filterland' },
  { re: /\b(?:bounce ?lands?|karoos?)\b/, label: 'bounce lands', q: 'is:bounceland' },
  { re: /\bscry ?lands?\b/, label: 'scry lands', q: 'is:scryland' },
  { re: /\bsurveil ?lands?\b/, label: 'surveil lands', q: 'is:surveilland' },
  { re: /\bgain ?lands?\b/, label: 'gain lands', q: 'is:gainland' },
  { re: /\b(?:man|creature) ?lands?\b/, label: 'creature lands', q: 'is:creatureland' },
  { re: /\b(?:triomes?|tri(?:cycle)? ?lands?)\b/, label: 'three-color lands', q: '(is:triland or is:triome)' },
  { re: /\bpathways?\b/, label: 'pathway lands', q: 'is:pathway' },
  { re: /\bbattlebond ?lands?|\bbond ?lands?|\bcrowd ?lands?\b/, label: 'bond lands', q: 'is:bondland' },
  { re: /\breserved[ -]?list\b/, label: 'Reserved List cards', q: 'is:reserved' },
  // First printed in a Universes Beyond set; a Sol Ring reprinted in one doesn't count.
  { re: /\b(?:universes? beyond|ub cards?|crossover cards?)\b/, label: 'Universes Beyond cards', q: '(is:universesbeyond -is:reprint)' },
  { re: /\b(?:mass land (?:destruction|denial)|mld)\b/, label: 'mass land destruction', q: 'otag:mass-land-denial' },
  { re: /\bland destruction\b/, label: 'land destruction', q: '(otag:mass-land-denial or o:"destroy target land")' },
  { re: /\bland tutors?\b/, label: 'land tutors', q: 'otag:tutor-land' },
  { re: /\btutors?\b/, label: 'tutors', q: '(otag:tutor -otag:tutor-land)' }, // Cultivate and fetches aren't what "tutors" means
  { re: /\bfree spells?\b/, label: 'free spells', q: '(o:"rather than pay this spell\'s mana cost" or o:"cast this spell without paying its mana cost")' },
  { re: /\bfast mana\b/, label: 'fast mana', q: '((otag:mana-rock mv<=1) or (otag:mana-rock is:gamechanger) or otag:ritual)' },
  { re: /\bphyrexian mana\b/, label: 'Phyrexian mana cards', q: 'is:phyrexian' },
  { re: /\bvanilla(?: creatures?)?\b/, label: 'vanilla creatures', q: 'is:vanilla' },
  { re: /\b(?:mdfcs?|spell ?lands?|modal double[ -]faced cards?)\b/, label: 'modal double-faced cards', q: 'is:mdfc' },
];

/** Words that ask for something a card rule can't do, with where it lives instead. */
export const RULE_HINTS: [RegExp, string][] = [
  [/\bcombos?\b|\binfinites?\b/, 'Combos are set per deck: Overview, then Combos.'],
  [/\bspice\b|\bspic(?:y|ier)\b/, 'Spice is set per deck, from the pepper on the swipe screen.'],
  [/\bbrackets?\b/, 'To keep a rule to some brackets, say which: "at bracket 2 or lower".'],
  [/\b(?:stickers?|attractions?|un-?cards|acorn|silver[ -]border(?:ed)?|banned)\b/, 'Those never show up here anyway.'],
  [/\b(?:in|for|with) (?:my |any |all |every )?(?:\w+ )+decks?\b|\bdecks?\b/, 'For some decks, name a color, bracket, commander or theme, like "in my blue decks".'],
  [/\bbasics?(?: lands?)?\b/, 'Basic lands always stay, so your decks can cast their spells.'],
  [/\b(?:expensive|pricey|cheap|budget|costly)\b/, 'Give it a price, like "over $20", or a cost, like "over 6 mana".'],
  [/\b(?:over|under|above|below|than) \d+$/, 'Is that a price or a mana cost? Try "over $20" or "over 6 mana".'],
];

/** Tap-to-try rules; one goes away once you have it. */
export const RULE_EXAMPLES = ['Never show original dual lands', 'No cards over $20', 'No extra turns or mass land destruction', 'Fewer counterspells in blue decks', 'No tutors at bracket 2 or lower', 'More Dragons', 'No Universes Beyond'];

/** Keyword abilities a rule can name; checked on the card itself. */
export const RULE_KEYWORDS = ['double strike', 'first strike', 'flying', 'flash', 'haste', 'trample', 'lifelink', 'deathtouch', 'vigilance', 'menace', 'hexproof', 'indestructible', 'reach', 'defender', 'ward', 'shroud',
  'annihilator', 'infect', 'toxic', 'cascade', 'storm', 'affinity', 'convoke', 'delve', 'flashback', 'eternalize', 'persist', 'undying', 'prowess', 'protection', 'partner', 'mutate', 'morph', 'suspend', 'foretell', 'cycling', 'kicker', 'landfall', 'changeling'];
