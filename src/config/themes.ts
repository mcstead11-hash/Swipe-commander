/**
 * The theme taxonomy: the only deck directions the app ever shows as a theme
 * (signpost labels, theme chips, "You keep picking X", Stats themes, Challenge).
 *
 * Roles every deck runs (ramp, draw, removal, wipes, tutors, counterspells,
 * protection) live in tuning.roles and are never themes.
 *
 * How a card earns a theme (engine/themes.ts):
 *   - a Scryfall oracle tag in `otags` (strongest signal; tagger.scryfall.com),
 *   - a `text` rule matching the card's own rules text, with reminder text,
 *     evergreen keyword lines and passing mentions ("player or planeswalker",
 *     "destroy target artifact") taken out first,
 *   - a `keywords` ability the card has that IS the mechanic (Landfall, Storm),
 *   - its own type (`types`, a weaker hint: an Equipment is an Equipment card).
 * `not` rules veto text matches. A card keeps its 2-3 strongest themes.
 *
 * Patterns are case-insensitive regex source strings. Order matters only for
 * ties: earlier = more specific, wins.
 */
export interface ThemeDef {
  key: string;
  label: string; // Title Case, as shown on chips
  otags?: string[];
  weakOtags?: string[]; // broad tags: only count alongside another signal
  text?: string[];
  keywords?: string[]; // keyword abilities that are this mechanic
  types?: string; // regex on the type line
  cost?: string; // regex on the mana cost
  needsCost?: boolean; // no theme without a cost match (Big X needs an X to pay)
  typeIf?: string; // the type only counts when the text also matches this
  broad?: boolean; // a label, not a deck goal: never a "You keep picking" prompt, Stats theme or vision chip unless your commander has it
  not?: string[]; // text that vetoes the text rules (not otags)
  repeat?: string[]; // text that only counts in full on a repeating line (whenever / at the beginning of / an activated ability); a one-shot counts a little
  query: string; // Scryfall search for cards of this theme (deep cuts, 🎯 more like this)
}

const N = '(?:a|an|one|two|three|four|five|x|that many|\\d+)';

export const THEMES: ThemeDef[] = [
  { key: 'gifts', label: 'Donate', otags: ['donate'],
    text: ['(?:an?|target|each) (?:opponent|player) gains control of', '(?:each|target) opponent creates', 'under (?:an|target) opponent\'s control', 'exchange control of'],
    query: '(otag:donate or o:"opponent gains control" or o:"opponent creates")' },
  { key: 'theft', label: 'Theft', otags: ['threaten'], weakOtags: ['theft'],
    text: ['gain control of (?:target|all|each|up to|another)(?![^.]*(?<!as long as )\\byou control\\b)', 'spells? you don\'t own', 'cards? you don\'t own', 'cast [^.]*(?:from among|exiled with)[^.]*(?:opponent|they don\'t|you don\'t own)', '(?:an|target) opponent\'s library[^.]*(?:you may (?:cast|play)|face down|onto the battlefield under your control)', 'exile the top card of each (?:player|opponent)\'s library', '(?:from|in) (?:an opponent\'s|each opponent\'s|their) graveyards?[^.]*(?:under your control|you may cast)', 'onto the battlefield under your control from (?:their|an opponent\'s|its owner\'s) graveyard'],
    query: '(otag:theft or otag:threaten or o:"gain control of" or o:"you don\'t own")' },
  { key: 'group-hug', label: 'Group Hug', weakOtags: ['group-hug'],
    text: ['each player (?:draws|may draw|may put a land|puts? a land|adds|gains)', 'each other player (?:draws|may draw)', 'that player draws an additional card'],
    query: '(otag:group-hug or o:"each player draws" or o:"each player may")' },
  { key: 'goad', label: 'Goad', otags: ['synergy-goad'], keywords: ['Goad'],
    text: ['\\bgoad', 'creatures (?:your opponents|target opponent|each opponent) controls? attack each combat if able', 'attacks? a player other than you'],
    query: '(keyword:goad or o:goad or o:"attacks each combat if able")' },
  { key: 'politics', label: 'Politics', otags: ['voting', 'synergy-vote'], keywords: ['Council\'s dilemma', 'Will of the council'],
    text: ['\\bvotes?\\b', 'each opponent may', 'any player may pay'],
    query: '(o:vote or o:"each opponent may")' },
  { key: 'monarch', label: 'Monarch & Initiative', keywords: ['Monarch', 'The initiative', 'Initiative'],
    text: ['become the monarch', 'the monarch', 'take the initiative', 'have the initiative'],
    query: '(o:monarch or o:initiative)' },
  { key: 'pillowfort', label: 'Pillowfort', otags: ['pillowfort'],
    text: ['can\'t attack you (?:or |unless)', 'creatures can\'t attack you', 'damage that would be dealt to you[^.]*prevent', 'attacks? you[^.]*pays? \\{'],
    query: '(otag:pillowfort or o:"can\'t attack you")' },
  { key: 'stax', label: 'Stax', weakOtags: ['tax'],
    text: ['(?:spells?|abilities) (?:your opponents cast |each opponent casts |players cast )?costs? \\{\\d\\} more', 'cost \\{\\d\\} more to (?:cast|activate)', 'don\'t untap during', 'can\'t untap', 'players can\'t (?:cast|search|draw|gain)', 'each player can\'t cast more than', 'your opponents can\'t (?:cast|search|draw|gain|untap)', 'can\'t cast more than one spell', 'your opponents control enter (?:the battlefield )?tapped', 'opponents control can\'t be activated', 'enters? (?:the battlefield )?tapped(?=[^.]*(?:opponent|each player|creatures your opponents control|nonbasic))'],
    query: '(otag:tax or o:"costs {1} more" or o:"don\'t untap" or o:"can\'t cast more than")' },
  { key: 'extra-turns', label: 'Extra Turns', otags: ['extra-turn'],
    text: ['take an extra turn', 'takes? an extra turn', 'extra turn after this one'],
    query: '(otag:extra-turn or o:"extra turn")' },
  { key: 'extra-combat', label: 'Extra Combats', otags: ['extra-combat'],
    text: ['additional combat phase', 'extra combat'],
    query: '(otag:extra-combat or o:"additional combat phase")' },
  { key: 'poison', label: 'Poison & Infect', otags: ['synergy-poison'], keywords: ['Infect', 'Toxic', 'Poisonous'],
    text: ['poison counters?', '\\binfect\\b', '\\btoxic\\b', '\\bcorrupted\\b'],
    query: '(keyword:infect or keyword:toxic or o:"poison counter")' },
  { key: 'superfriends', label: 'Superfriends', weakOtags: ['synergy-planeswalker'], types: '\\bPlaneswalker\\b',
    text: ['loyalty (?:counters?|abilit)', '(?<!creature or |creature and/or |artifact or )planeswalkers? (?:you control|spells?|cards?)', '(?<!creature or |creature and/or |artifact or )planeswalker (?:you control|spell|card)', 'for each planeswalker', 'planeswalkers? (?:get|have|gain)', 'another planeswalker'],
    not: ['loyalty counter on it if it\'s a planeswalker'], // Spark Double copying a walker
    query: '(t:planeswalker or o:"loyalty" or o:"planeswalkers you control" or o:"planeswalker spell")' },
  { key: 'landfall', label: 'Landfall', otags: ['landfall'], keywords: ['Landfall'],
    text: ['\\blandfall\\b', 'whenever (?:a|one or more) lands? (?:you control )?enters?', 'lands? enters? (?:the battlefield )?under your control'],
    query: '(otag:landfall or keyword:landfall or o:"land you control enters")' },
  // Land count and extra land drops, kept apart from landfall triggers.
  { key: 'lands', label: 'Lands Matter', otags: ['extra-land'], weakOtags: ['lands-matter'],
    text: ['play (?:an|two|three|any number of) additional lands?', 'play (?:lands|land cards|any number of lands) from', 'land cards? from your graveyard', 'for each land you control', 'number of lands you control', 'sacrifice a land:', '(?:seven|eight|ten|\\d+) or more lands', 'lands you control have'],
    query: '(otag:extra-land or otag:lands-matter or o:"additional land" or o:"lands you control")' },
  { key: 'reanimator', label: 'Reanimator', otags: ['mass-reanimation'], weakOtags: ['reanimate'],
    text: ['return (?:target|up to \\w+ target|all|each|any number of target)? ?(?:\\w+ )?(?:creature|permanent) cards? (?:with [^.]+ )?from (?:your|a|any|all) graveyards? (?:to|onto) the battlefield', 'put (?:target|a|any number of|all)? ?(?:\\w+ )?creature cards? from (?:a|your|any|all) graveyards? onto the battlefield', '(?:creature|permanent|nonland|artifact|enchantment) cards? [^.]*from your graveyard (?:to|onto) the battlefield', 'returns? all creature cards[^.]*to the battlefield', 'creature cards? (?:exiled this way|put into [^.]*graveyards?)[^.]*(?:to|onto) the battlefield', 'enchant creature card in a graveyard', 'puts? all (?:creature )?cards (?:they|you) exiled this way onto the battlefield', 'return enchanted creature card to the battlefield', 'exiles all creature cards from their graveyard[^.]*then[^.]*onto the battlefield', 'search your library for (?:a|up to \\w+) (?:creature )?cards?, put (?:it|that card|them|those cards) into your graveyard'],
    query: '(otag:reanimate or o:"from your graveyard to the battlefield" or o:"from a graveyard onto the battlefield")' },
  { key: 'graveyard', label: 'Graveyard', weakOtags: ['self-mill', 'recursion'], keywords: ['Dredge', 'Threshold', 'Delirium'], // recasting itself (Flashback, Escape, Delve) isn't caring about the graveyard
    text: ['for each [^.]*cards? in your graveyard', '(?:seven|\\w+|\\d+) or more cards in your graveyard', 'number of [^.]*cards? in your graveyard', '(?:cast|play) [^.]*from your graveyard', 'exile [^.]*cards? from your graveyard:', 'your graveyard (?:has|contains)', '(?<!\\b(?:player|opponent|opponents|they|who|controller) )\\bmills? ' + N + ' cards?', 'put the top [^.]* cards? of your library into your graveyard', 'whenever [^.]*cards? (?:are|is) put into your graveyard', 'leaves? your graveyard'],
    not: ['exile (?:target|each) (?:player|opponent)\'s graveyard'],
    query: '(otag:self-mill or o:"from your graveyard" or o:"cards in your graveyard")' },
  { key: 'mill', label: 'Mill', weakOtags: ['synergy-mill', 'mill'],
    text: ['(?:target|each) (?:player|opponent) mills', 'each opponent mills', 'target opponent mills', 'puts? the top [^.]* cards? of (?:target|each) (?:player|opponent)\'s library into', 'into (?:their|his or her) graveyard', 'whenever an opponent mills', 'opponent would mill', 'cards? in (?:each|an) opponent\'s graveyard'],
    query: '(otag:mill or o:"opponent mills" or o:"target player mills")' },
  { key: 'discard', label: 'Discard & Wheels', otags: ['wheel', 'discard-matters', 'synergy-discard', 'madness'], keywords: ['Madness'],
    text: ['each player discards (?:their|his or her) hand', 'discards? (?:your|their) hand(?:,)? then draws?', 'whenever you discard', 'whenever (?:a player|an opponent|one or more players?) discards', 'whenever you cycle or discard', 'for each card discarded'],
    query: '(otag:wheel or otag:discard-matters or keyword:madness or o:"whenever you discard")' },
  { key: 'sacrifice', label: 'Sacrifice', otags: ['free-sacrifice-outlet', 'synergy-sacrifice'], weakOtags: ['sacrifice-outlet'],
    text: ['sacrifice (?:a|another|one or more|x|an?) (?:other )?(?:nontoken )?(?:creatures?|artifacts?|permanents?)[^.]*:', 'whenever you sacrifice', 'you may sacrifice (?:a|another) (?:other )?(?:nontoken )?creature', 'sacrifices? another creature', 'as an additional cost to cast this spell, sacrifice an? (?:creature|artifact|permanent)', '\\bexploit\\b', '\\bcasualty\\b'],
    query: '(otag:sacrifice-outlet or o:"whenever you sacrifice")' },
  // Paid off when creatures die (Blood Artist, Grave Pact); Sacrifice is the outlets.
  { key: 'aristocrats', label: 'Aristocrats', weakOtags: ['death-trigger'],
    text: ['whenever (?:a|another|one or more) (?:other )?(?:nontoken )?creatures? (?:you control )?(?:dies|die)', 'whenever a creature dies', 'whenever [^.]*another creature (?:you control )?dies', 'creature dying causes a triggered ability', 'creatures? (?:you control )?(?:dies|die) this turn', 'whenever [^.]* or another creature (?:you control )?dies',
      'whenever (?:a|another|one or more) (?:nontoken )?creatures? (?:an opponent controls|your opponents control|you don\'t control) (?:dies|die)'],
    query: '(otag:death-trigger or o:"whenever another creature you control dies" or o:"whenever a creature you control dies" or o:"creature an opponent controls dies")' },
  { key: 'tokens', label: 'Tokens', otags: ['synergy-token', 'token-doubler'], keywords: ['Populate', 'Amass', 'Myriad', 'Fabricate', 'Squad', 'Incubate'],
    text: ['create (?:' + N + '|a number of|that many|x)? ?[^.]*creature tokens?', 'create [^.]*\\b(?:\\d+|x)/(?:\\d+|x)\\b[^.]*tokens?', 'creature tokens? you control', 'tokens? you control', 'whenever (?:you create|one or more) [^.]*tokens?', '\\bpopulate\\b', 'twice that many [^.]*tokens', 'for each token', 'tokens? would be created', 'those tokens plus'],
    not: ['opponent creates'],
    query: '(otag:synergy-token or o:"create" o:"creature token")' },
  { key: 'food', label: 'Food', otags: ['synergy-food'],
    text: ['create[^.]*\\bfood\\b[^.]*tokens?', '\\bfoods? you control', 'sacrifice an? food', 'whenever you sacrifice (?:a|an)? ?food'],
    not: ['its controller creates', 'opponent creates'],
    query: '(o:food)' },
  { key: 'artifact-tokens', label: 'Treasure & Clues', otags: ['synergy-treasure', 'synergy-clue'],
    text: ['create[^.]*\\b(?:treasure|clue|blood|map|powerstone|gold|junk|incubator)\\b[^.]*tokens?', '\\b(?:treasures?|clues?) you control', 'sacrifice an? (?:treasure|clue)', 'whenever you sacrifice (?:a|an)? ?(?:treasure|clue|artifact)', '\\binvestigate\\b'],
    keywords: ['Investigate'],
    not: ['its controller creates', 'opponent creates'],
    query: '(o:"create" (o:treasure or o:clue or o:food or o:blood or o:powerstone))' },
  { key: 'counters', label: '+1/+1 Counters', otags: ['counter-doubler'], weakOtags: ['counters-matter'], keywords: ['Adapt', 'Evolve', 'Outlast', 'Training', 'Backup', 'Bolster', 'Support', 'Modular', 'Graft', 'Riot'],
    repeat: ['\\+1/\\+1 counters?'],
    text: ['\\+1/\\+1 counters? would be put', '(?:one or more )?counters would be put on (?:a|each|that)', '(?:creatures?|permanents?) (?:you control )?with (?:a |one or more )?\\+1/\\+1 counters? on (?:it|them)', 'enters? with (?:\\w+ )?(?:additional )?\\+1/\\+1 counters?', 'for each \\+1/\\+1 counter', '\\+1/\\+1 counters? on (?:each|all)', 'double the number of [^.]*counters?', 'twice that many [^.]*counters', 'counters? on each (?:other )?creature you control', 'with (?:one or more |a )?counters on (?:it|them)', 'would put one or more counters on'],
    not: ['loyalty counter', 'lore counter'],
    query: '(otag:counters-matter or o:"+1/+1 counter")' },
  { key: 'minus-counters', label: '-1/-1 Counters', keywords: ['Wither', 'Persist'],
    text: ['-1/-1 counters?', '\\bwither\\b', '\\bpersist\\b'],
    query: '(o:"-1/-1 counter" or keyword:wither or keyword:persist)' },
  // Every kind of counter at once (Atraxa): +1/+1, loyalty, poison, charge.
  { key: 'proliferate', label: 'Proliferate', otags: ['synergy-proliferate'], keywords: ['Proliferate'],
    text: ['\\bproliferate\\b', 'each kind of counter', 'counters? of each kind', 'double the number of each kind', 'whenever you proliferate'],
    query: '(keyword:proliferate or o:proliferate or o:"each kind of counter")' },
  { key: 'lifegain', label: 'Lifegain', otags: ['lifegain-matters', 'synergy-lifegain'],
    text: ['whenever you gain life', 'if you would gain life', 'you\'ve gained [^.]*life this turn', '(?:creatures|other creatures|creature tokens|\\w+s) you control (?:have|has) lifelink', 'with lifelink you control', '(?:whenever|at the beginning of)[^.]*you gain \\d+ life', 'life total[^.]*(?:greater|more) than your starting', 'for each 1 life you gained'],
    query: '(otag:lifegain-matters or o:"whenever you gain life")' },
  { key: 'drain', label: 'Drain', otags: ['life-drain'],
    text: ['each opponent loses \\d+ life', 'each opponent loses x life', 'target opponent loses \\d+ life and you gain', 'whenever an opponent loses life', 'each opponent loses life equal', '(?:they|that player) loses? \\d+ life'],
    query: '(otag:life-drain or o:"each opponent loses")' },
  { key: 'burn', label: 'Burn', weakOtags: ['pinger', 'punisher'],
    text: ['deals? \\d+ damage to each opponent', 'damage to each opponent', 'deals? x damage to each opponent', 'whenever a source you control deals noncombat damage', 'if an? (?:\\w+ )?source you control would deal (?:noncombat )?damage', 'if a source would deal damage to an opponent', 'damage to each other opponent', 'deals damage to an opponent, that source'],
    query: '(o:"damage to each opponent" or otag:pinger)' },
  // Pingers and small sweepers: keep killing little creatures and tokens (Tim pingers, Pestilence, -1/-1 to their whole board).
  { key: 'pingers', label: 'Pingers', otags: ['pinger'],
    repeat: ['deals? 1 damage to (?:any target|target creature|target (?:creature or )?player|another target)'],
    text: ['deals? 1 damage to each (?:other )?creature', 'damage to each creature (?:your opponents control|you don\'t control|target (?:player|opponent) controls)',
      'creatures? (?:your opponents control|you don\'t control|target (?:player|opponent) controls) gets? -\\d/-\\d', '(?:each|all) (?:other )?creatures? gets? -1/-1',
      '-1/-1 counter on each creature (?:your opponents control|you don\'t control)'],
    query: '(otag:pinger or o:"1 damage to each creature" or o:"opponents control get -1/-1" or o:"don\'t control get -1/-1")' },
  { key: 'spells', label: 'Spellslinger', weakOtags: ['synergy-instant', 'synergy-sorcery'], keywords: ['Magecraft', 'Prowess'],
    text: ['whenever you cast (?:or copy )?an instant or sorcery', 'whenever you cast an? (?:instant|sorcery)', 'instant (?:or|and) sorcery spells? (?:you cast )?costs?', 'instant (?:and|or) sorcery cards? (?:in|from) your', 'whenever you cast a noncreature spell', 'noncreature spells? you cast', '\\bmagecraft\\b', 'for each instant (?:and|or) sorcery', '(?:instant (?:or|and) sorcery|instant or sorcery) (?:cards? )?from your graveyard', 'card that\'s an instant or sorcery'],
    query: '(otag:synergy-spellslinger or o:"whenever you cast an instant or sorcery" or keyword:magecraft)' },
  { key: 'storm', label: 'Storm', keywords: ['Storm'],
    text: ['\\bstorm\\b', 'for each (?:other )?spell (?:you\'ve )?cast (?:before it )?this turn', 'number of (?:other )?spells (?:you\'ve )?cast this turn', 'copy it for each other', 'spells? you\'ve cast this turn', '(?:second|third|fourth|fifth) spell (?:you cast )?(?:each|this) turn'],
    query: '(keyword:storm or o:"spells cast this turn" or o:"spell you\'ve cast this turn")' },
  { key: 'copy', label: 'Copy Spells', otags: ['copy-spell'],
    text: ['copy (?:target|that|it|the next|each) [^.]*(?:instant|sorcery|spell)', 'copy that spell', 'copies? of (?:that|target) spell', 'copy it[^.]*(?:spell)'],
    query: '(otag:copy-spell or o:"copy target instant" or o:"copy that spell")' },
  { key: 'clones', label: 'Clones', otags: ['clone', 'copy-permanent'], weakOtags: ['copy-creature'],
    text: ['enter (?:the battlefield )?as a copy of', 'becomes? a copy of', 'create a token that\'s a copy of', 'tokens? that are copies of'],
    query: '(otag:clone or o:"as a copy of" or o:"token that\'s a copy")' },
  { key: 'blink', label: 'Blink', otags: ['blink', 'flicker', 'flicker-creature'],
    text: ['exile (?:up to (?:one|two|x) |any number of )?(?:another )?(?:target )?(?:non-?\\w+ )?(?:creatures?|permanents?|nonland permanents?|artifacts?) you (?:control|own)[^.]*,? then return (?:it|them|that card|those cards)', 'exile [^.]* you control[^.]*\\. return (?:it|that card|those cards|them) to the battlefield'],
    query: '(otag:blink or otag:flicker-creature)' },
  { key: 'bounce', label: 'Bounce & Replay',
    text: ['return (?:target |another target |up to (?:one|two) target |a |an |another )?(?:\\w+ )?(?:nonland )?(?:permanents?|creatures?|lands?|artifacts?|enchantments?) you (?:control|own) to (?:its|their) owner\'s hand', 'return [^.]* you control to (?:its owner\'s|your) hand', 'return (?:a|an|another) (?:\\w+ )?(?:land|creature|permanent) you control to its owner\'s hand'],
    query: '(o:"you control to its owner\'s hand" or o:"you control to your hand")' },
  { key: 'creature-etb', label: 'Creatures Entering',
    text: ['whenever (?:another|a|one or more)(?: other)?(?: nontoken)? creatures?(?: tokens?)? (?:you control )?enters?\\b', 'whenever (?:another|a) creature enters (?:the battlefield )?under your control', '(?:creatures?|permanents?) entering (?:the battlefield )?(?:causes|cause) a triggered ability'],
    query: '(o:"another creature you control enters" or o:"creature you control enters" or o:"triggers an additional time")' },
  { key: 'creature-spells', label: 'Creature Spells', broad: true, // most creature decks would trip it
    // Engines that pay off for casting creatures (Beast Whisperer, Guardian Project, Rhythm of the Wild), not one creature's own ETB.
    text: ['whenever you cast a (?:creature|nontoken creature) spell', 'creature spells you (?:cast|control) (?:cost|can\'t be countered|have)', 'whenever a (?:nontoken )?creature you control enters, if it wasn\'t cast', 'creature spells? (?:you cast )?(?:have|gain) (?:flash|cascade|convoke)', 'you may cast creature spells as though', 'cast creature spells from', 'whenever you cast your first creature spell'],
    repeat: ['\\bcreature spells?'],
    query: '(o:"whenever you cast a creature spell" or o:"creature spells you cast cost")' },
  { key: 'artifacts', label: 'Artifacts', otags: ['synergy-artifact'], keywords: ['Affinity', 'Improvise', 'Metalcraft', 'Fabricate', 'Modular'],
    text: ['artifacts? you control', 'artifact creatures? you control', 'whenever (?:you cast )?an? (?:other )?artifact (?:spell|you control enters|enters)', 'artifact spells? (?:you cast )?costs?', 'for each artifact', 'number of artifacts', 'artifact (?:creature )?cards? (?:from|in) your', '\\bmetalcraft\\b', '\\baffinity for artifacts\\b', '\\bimprovise\\b'],
    query: '(otag:synergy-artifact or o:"artifacts you control" or o:"artifact spell")' },
  { key: 'enchantments', label: 'Enchantress', otags: ['enchantress', 'synergy-enchantment'], keywords: ['Constellation'],
    text: ['whenever you cast an? (?:aura|enchantment)', 'enchantments? you control', 'whenever an? (?:other )?enchantment (?:you control )?enters', 'enchantment spells? (?:you cast )?costs?', 'for each enchantment', '\\bconstellation\\b', 'enchantment cards? (?:from|in) your'],
    query: '(otag:enchantress or o:"enchantments you control" or o:"enchantment spell")' },
  { key: 'equipment', label: 'Equipment', otags: ['synergy-equipment'], types: '\\bEquipment\\b',
    text: ['equipment (?:you control|spells?|cards?)', 'whenever an equipment', 'attach (?:target|an|any number of) equipment', 'for each equipment', 'equipped creatures? you control', '\\bequipment\\b[^.]*\\bcosts?\\b'],
    query: '(t:equipment or otag:synergy-equipment or o:"equipment you control")' },
  { key: 'auras', label: 'Auras', otags: ['synergy-aura'], types: '\\bAura\\b',
    typeIf: 'enchanted creature (?:gets \\+|has|gains|can\'t be blocked)|on enchanted creature', // a removal or ramp Aura (Imprisoned in the Moon, Utopia Sprawl) isn't an Auras card
    text: ['auras? (?:you control|spells?|cards?)', 'whenever an aura', 'cast an aura', 'enchanted by an aura', 'for each aura', 'aura spells?'],
    query: '(t:aura or o:"aura spell" or o:"auras you control")' },
  { key: 'voltron', label: 'Voltron',
    text: ['(?:equipped|enchanted) creature gets \\+\\d+/\\+\\d+', '(?:equipped|enchanted) creature (?:has|gains?) double strike', 'commander damage', 'for each (?:aura|equipment) attached', 'attached to (?:it|a creature you control)'],
    not: ['gets -\\d+/-\\d+', 'enchant creature an opponent controls', 'can\'t attack or block'],
    query: '(o:"equipped creature gets" or o:"enchanted creature gets +")' },
  { key: 'vehicles', label: 'Vehicles', otags: ['synergy-vehicle'], types: '\\bVehicle\\b', keywords: ['Crew'],
    text: ['\\bvehicles?\\b', '\\bcrews?\\b', '\\bcrewed\\b'],
    query: '(t:vehicle or o:vehicle or o:crew)' },
  { key: 'historic', label: 'Legends & Historic', otags: ['synergy-legendary', 'synergy-historic'],
    text: ['\\bhistoric\\b', '(?<!non)legendary (?:creatures?|spells?|permanents?|cards?)(?! named)', 'for each legendary'],
    query: '(o:historic or o:"legendary spell" or o:"legendary creature you control")' },
  { key: 'sagas', label: 'Sagas', otags: ['synergy-saga'], types: '\\bSaga\\b',
    text: ['\\bsagas?\\b', 'lore counters?', 'chapter abilit'],
    query: '(t:saga or o:"lore counter")' },
  { key: 'cheat', label: 'Cheat Into Play', weakOtags: ['cheat-into-play'],
    text: ['put (?:a|an|that|any number of|up to \\w+) [^.]*(?:creature|permanent|artifact|enchantment|nonland) cards? [^.]*from your hand onto the battlefield', '(?:creature|permanent|nonland) cards? from among them onto the battlefield', 'reveal cards from the top of your library until you reveal [^.]*(?:creature|permanent) card[^.]*onto the battlefield'],
    query: '(o:"from your hand onto the battlefield" or o:"from among them onto the battlefield")' },
  { key: 'big', label: 'Big X Spells', cost: '\\{X\\}', needsCost: true,
    // X in the cost (1) plus X doing something big (2); an X tutor (Green Sun's Zenith) isn't a big spell.
    text: ['spells? with \\{x\\} in (?:its|their) mana costs?', 'deals? x damage', 'draws? x cards', 'half x', 'creates? x ', '\\bx \\+1/\\+1 counters', '(?:gains?|loses?) x life', '\\bx target', 'x/x', 'put x ', 'x is (?:twice|equal to)', 'mills? x'],
    query: '(m:{X} -t:land)' },
  { key: 'big-creatures', label: 'Big Creatures', weakOtags: ['power-matters'], keywords: ['Ferocious'],
    text: ['creatures? (?:spells? )?with (?:power|mana value) [4-9] or greater', 'power [4-9] or greater', 'greatest power among', 'total power of', 'creature spells? (?:you cast )?with power', 'ferocious'],
    query: '(o:"power 4 or greater" or o:"greatest power" or o:ferocious)' },
  { key: 'toughness', label: 'Toughness Matters', otags: ['synergy-defender'], weakOtags: ['toughness-matters'],
    text: ['damage equal to its toughness', 'combat damage equal to (?:its|their) toughness', 'assigns combat damage equal to its toughness', 'creatures? (?:you control )?with defender', 'greatest toughness', 'toughness greater than its power'],
    query: '(o:"equal to its toughness" or o:"with defender")' },
  { key: 'attack', label: 'Combat Triggers', weakOtags: ['attack-trigger'], keywords: ['Myriad', 'Battle cry', 'Melee', 'Raid', 'Mentor'],
    text: ['whenever (?:you attack|one or more (?:other )?creatures you control attack|a creature you control attacks|another creature you control attacks)', 'whenever (?:one or more )?(?:creatures you control|tokens you control) attack', 'creature attacking causes a triggered ability', '\\braid\\b', 'attacking creatures you control get', 'whenever (?:one or more )?(?:other )?(?:creatures you control|a creature you control|another creature you control) deals? combat damage to (?:a player|an opponent)'],
    query: '(o:"whenever you attack" or o:"creatures you control attack")' },
  { key: 'ninjutsu', label: 'Ninjutsu', keywords: ['Ninjutsu', 'Commander ninjutsu', 'Sneak'],
    text: ['\\bninjutsu\\b', 'unblocked (?:attacking )?creature'],
    query: '(keyword:ninjutsu or o:unblocked)' },
  { key: 'flying', label: 'Flyers', otags: ['synergy-flying'],
    text: ['(?:creatures?|permanents?|spells?|cards?) (?:you control )?with flying', 'flying creatures', '\\bflyers?\\b'],
    query: '(o:"creatures you control with flying" or o:"flying creatures you control")' },
  { key: 'animate', label: 'Animate Noncreatures', weakOtags: ['animate'],
    text: ['becomes? an? (?:\\d+/\\d+ )?(?:artifact |enchantment )?creature', '(?:artifacts|noncreature artifacts|enchantments|lands) you control (?:are|become)[^.]*creatures', 'is an? (?:\\d+/\\d+ )?(?:artifact )?creature in addition'],
    not: ['^\\{t\\}: .*becomes? an? .*creature until end of turn'],
    query: '(o:"becomes an artifact creature" or o:"becomes a creature" or o:"are artifact creatures")' },
  { key: 'exile-cast', label: 'Cast From Exile', weakOtags: ['cast-from-exile'], keywords: ['Foretell', 'Plot', 'Suspend'],
    text: ['whenever you cast a spell from (?:exile|anywhere other than your hand)', 'cast (?:spells?|cards?) from exile', 'play (?:lands and )?cast spells from among cards? exiled', '\\bforetell\\b', '\\bplot\\b', 'cards? you own in exile'],
    query: '(o:"cast a spell from exile" or o:"spells from exile" or keyword:foretell)' },
  // Hurts everyone, you included or not (Nekusar, Sheoldred): punishing what opponents do.
  { key: 'group-slug', label: 'Group Slug', weakOtags: ['punisher'],
    text: ['whenever (?:an opponent|a player) draws a card, [^.]*(?:damage|loses? \\d+ life|loses? life)', 'each player (?:loses|is dealt|takes) ', 'deals? \\d+ damage to each player', 'whenever (?:an opponent|a player) casts [^.]*(?:deals? \\d+ damage to that player|loses? \\d+ life)', 'at the beginning of each player\'s upkeep, [^.]*(?:deals?|loses?)'],
    query: '(o:"each player loses" or o:"damage to each player" or (o:"opponent draws" o:damage))' },
  { key: 'adventure', label: 'Adventure & Foretell',
    text: ['\\badventure\\b', 'adventure spells?', 'adventurer cards?', 'foretold', '(?:has|have|gains?) foretell', 'whenever you foretell'],
    query: '(o:adventure or o:foretold)' },
  { key: 'time-counters', label: 'Time Counters',
    text: ['time counters?', '\\bvanishing\\b', 'cards? with suspend', 'suspended (?:card|spell)s?', '(?:has|have|gains?) suspend'],
    query: '(o:"time counter" or o:"with suspend" or keyword:vanishing)' },
  { key: 'mana-value', label: 'Odd & Even', 
    text: ['\\b(?:odd|even) mana values?', 'mana values? (?:is |are )?(?:odd|even)', 'whenever you cast a spell with (?:mana value|an? (?:odd|even))', 'spells? you cast with mana value [0-9x]+ or (?:greater|less)', 'mana value equal to (?:the number|its|that)', 'has (?:an )?(?:odd|even) mana value'],
    query: '(o:"odd mana value" or o:"even mana value" or o:"with mana value")' },
  { key: 'fight', label: 'Fight',
    text: ['\\bfights? (?:target|up to one target|another target|any number of)', 'fights? (?:it|that creature|each other)', 'whenever (?:a creature you control|it) fights', 'fights? up to one'],
    query: '(o:fights or o:"fight")' },
  { key: 'mutate', label: 'Mutate', keywords: ['Mutate'],
    text: ['\\bmutates?\\b', 'mutated creature', 'whenever this creature mutates'],
    query: '(keyword:mutate or o:mutate)' },
  { key: 'energy', label: 'Energy',
    text: ['\\{e\\}', 'energy counters?'],
    query: '(o:"{E}" or o:"energy counter")' },
  { key: 'dungeon', label: 'Dungeons', keywords: ['Venture into the dungeon'],
    text: ['venture into the dungeon', 'completed? a dungeon', 'the undercity', 'room abilit'],
    query: '(o:venture or o:dungeon)' },
  { key: 'party', label: 'Party', keywords: ['Party'],
    text: ['\\bparty\\b', 'cleric, rogue, warrior,? (?:and|or) wizard'],
    query: '(o:party)' },
  { key: 'devotion', label: 'Devotion', keywords: ['Devotion'],
    text: ['devotion to', '\\bdevotion\\b'],
    query: '(o:devotion)' },
  { key: 'domain', label: 'Domain', keywords: ['Domain'],
    text: ['\\bdomain\\b', 'basic land types? among lands you control'],
    query: '(o:"basic land types among lands you control")' },
  { key: 'snow', label: 'Snow', types: '\\bSnow\\b', typeIf: 'snow|\\{s\\}',
    text: ['\\bsnow (?:permanents?|lands?|creatures?|mana|sources?|artifacts?)', '\\{s\\}', 'snow you control'],
    query: '(o:snow or o:"{S}")' },
  // A kicker card on its own isn't a kicker deck; payoffs for kicking are.
  { key: 'kicker', label: 'Kicker',
    text: ['kicked spells?', 'whenever you cast a kicked', 'kicker costs?', 'multikicked', 'spells? you cast (?:that )?(?:have|has) kicker'],
    query: '(o:"kicked spell" or o:"kicker cost")' },
  { key: 'werewolves', label: 'Day & Night', keywords: ['Daybound', 'Nightbound'],
    text: ['\\b(?:day|night)bound\\b', 'it becomes (?:day|night)', 'if it\'s (?:day|night)', 'werewolf', 'transform (?:all|each|target|up to one target) (?:humans?|werewolf|werewolves)'],
    query: '(o:daybound or o:"becomes night" or t:werewolf)' },
  // Casting from the graveyard as a plan (giving flashback, payoffs), not a card's own flashback.
  { key: 'flashback', label: 'Flashback',
    text: ['(?:has|have|gains?|gain) flashback', 'flashback costs?', 'whenever you cast a spell from your graveyard', '(?:cast|play) (?:instant and sorcery|instant or sorcery) (?:spells|cards) from your graveyard', 'cast (?:spells|cards) from your graveyard', 'flashback cost equal'],
    query: '(o:"have flashback" or o:"gains flashback" or o:"cast a spell from your graveyard")' },
  { key: 'untap', label: 'Tap & Untap', keywords: ['Inspired'],
    text: ['untap (?:target|another target|all|each|up to (?:one|two|x) target) (?:creature|permanent|artifact|nonland permanent)s?', 'whenever [^.]* becomes untapped', '\\binspired\\b', 'whenever (?:a|another|one or more) (?:other )?creatures? you control becomes? tapped', 'tap an untapped creature you control:', 'untap (?:it|them) during each other player\'s untap step'],
    query: '(o:"untap target" or o:"becomes untapped" or o:"untap all")' },
  { key: 'flash', label: 'Flash', 
    text: ['(?:spells|creature spells|cards|nonland cards|permanent spells) (?:as though they had|have) flash', 'cast (?:spells|creature spells) as though they had flash', 'whenever you cast a spell during an opponent\'s turn', 'during (?:each|an) opponent\'s turn', 'if it\'s not your turn'],
    query: '(o:"as though they had flash" or o:"during an opponent\'s turn")' },
  { key: 'big-hand', label: 'Big Hand',
    text: ['no maximum hand size', 'for each card in your hand', 'number of cards in your hand', '(?:seven|eight|five) or more cards in (?:your )?hand', 'maximum hand size'],
    not: ['opponent\'s maximum hand size'],
    query: '(o:"no maximum hand size" or o:"cards in your hand")' },
  { key: 'topdeck', label: 'Top of Library',
    text: ['(?:play|cast) (?:[a-z]+ ){0,5}(?:spells?|lands?|cards?) (?:from|off) the top of your library', 'look at the top card of your library (?:any time|at any time)', 'play with the top card of your library revealed', 'top card of your library revealed', 'whenever you (?:cast|play) (?:[a-z]+ ){0,4}(?:spells?|lands?|cards?) from the top of your library'],
    query: '(o:"from the top of your library" or o:"top card of your library any time")' },
  { key: 'exile-matters', label: 'Exile Matters',
    text: ['whenever one or more (?:other )?cards are put into exile', 'cards? you own in exile', 'for each [^.]*card[^.]* (?:you own )?in exile', 'number of cards (?:you own )?in exile', 'cards? in exile with'],
    query: '(o:"put into exile" or o:"cards you own in exile")' },
  { key: 'multicolor', label: 'Multicolor',
    text: ['multicolored (?:spells?|creatures?|permanents?|cards?)', 'whenever you cast a multicolored', 'two or more colors', 'for each color among', 'each color of mana spent'],
    query: '(o:multicolored or o:"for each color")' },
  { key: 'colorless', label: 'Colorless',
    text: ['colorless (?:spells?|creatures?|permanents?|nonland|cards?)', 'whenever you cast a colorless', 'spend only colorless mana', 'colorless mana (?:to|for)'],
    query: '(o:"colorless spell" or o:"colorless creature" or t:eldrazi)' },
  { key: 'lone-attacker', label: 'Lone Attacker', keywords: ['Exalted'],
    text: ['\\bexalted\\b', 'attacks alone', 'whenever a creature you control attacks alone'],
    query: '(keyword:exalted or o:"attacks alone")' },
  { key: 'experience', label: 'Experience Counters',
    text: ['experience counters?'],
    query: '(o:"experience counter")' },
  { key: 'tribal', label: 'Tribal',
    text: ['creature type of your choice', 'the chosen (?:creature )?type', 'chosen creature type', 'share a creature type', 'every creature type', 'shares? (?:at least one|a) creature type', 'creatures? of the chosen type', 'each creature type'],
    query: '(o:"chosen type" or o:"creature type of your choice")' },
  { key: 'cascade', label: 'Cascade', keywords: ['Cascade', 'Discover'],
    text: ['\\bcascade\\b', '\\bdiscover \\d', 'whenever you cascade'],
    query: '(keyword:cascade or keyword:discover)' },
  { key: 'chaos', label: 'Chaos', otags: ['coin-flip', 'dice-roll', 'synergy-dice'],
    text: ['flip a coin', 'roll (?:a|two|one or more) (?:d\\d+|dice|die)', 'whenever you roll', 'chosen at random', 'at random'],
    query: '(otag:coin-flip or o:"flip a coin" or o:"roll a")' },
  { key: 'face-down', label: 'Face-Down', otags: ['synergy-face-down'], keywords: ['Morph', 'Megamorph', 'Disguise', 'Manifest', 'Cloak', 'Manifest dread'],
    text: ['face-down', 'turned face up', '\\bmanifest\\b', '\\bcloak\\b'],
    query: '(o:face-down or keyword:morph or keyword:disguise)' },
  { key: 'cycling', label: 'Cycling', otags: ['synergy-cycling'],
    text: ['whenever you cycle', 'cycle or discard', 'cycling abilities'],
    query: '(o:"whenever you cycle")' },
];

/**
 * Creature types people build around. A card whose text names one (Dragonlord's
 * Servant: "Dragon spells you cast cost {1} less") cares about that tribe even
 * when it isn't one itself.
 */
export const TRIBE_TYPES = ['advisor', 'ally', 'angel', 'ape', 'assassin', 'avatar', 'bat', 'bear', 'beast', 'bird', 'cat', 'cleric', 'construct',
  'demon', 'devil', 'dinosaur', 'djinn', 'dog', 'dragon', 'drake', 'dwarf', 'eldrazi', 'elemental', 'elephant', 'elf', 'faerie', 'fish', 'fox',
  'frog', 'fungus', 'giant', 'gnome', 'goat', 'goblin', 'golem', 'gorgon', 'griffin', 'horror', 'human', 'hydra', 'illusion', 'insect', 'kavu',
  'kithkin', 'knight', 'kor', 'kraken', 'leviathan', 'lizard', 'merfolk', 'minotaur', 'monk', 'mouse', 'mutant', 'myr', 'naga', 'ninja',
  'octopus', 'ogre', 'ooze', 'orc', 'otter', 'pegasus', 'phoenix', 'phyrexian', 'pilot', 'pirate', 'plant', 'rabbit', 'rat', 'rebel', 'rogue',
  'samurai', 'saproling', 'satyr', 'scarecrow', 'serpent', 'shade', 'shaman', 'shapeshifter', 'skeleton', 'sliver', 'snake', 'soldier',
  'sphinx', 'spider', 'spirit', 'squirrel', 'thopter', 'treefolk', 'troll', 'turtle', 'unicorn', 'vampire', 'vedalken', 'warlock', 'warrior',
  'wall', 'werewolf', 'wizard', 'wolf', 'wurm', 'zombie'];

/** Keyword lines a card can have without caring about anything (Flying, vigilance). */
export const EVERGREEN_KEYWORDS = ['flying', 'haste', 'vigilance', 'trample', 'reach', 'defender', 'deathtouch', 'lifelink', 'menace',
  'first strike', 'double strike', 'hexproof', 'indestructible', 'flash', 'shroud', 'fear', 'intimidate', 'skulk', 'horsemanship', 'prowess'];

export const themeTuning = {
  otag: 3, // a strong Scryfall tag
  weakOtag: 1, // a broad tag (needs another signal)
  text: 2, // first text rule that matches
  textMore: 1, // a second, different text rule
  weakText: 1, // a `repeat` rule on a one-shot line
  keyword: 2.5, // the card has the mechanic's keyword
  type: 2, // the card's own type (an Equipment is an Equipment card, a planeswalker a Superfriends card)
  cost: 1, // its mana cost (an {X} spell): needs text too
  min: 2, // score needed to have the theme
  shown: 3, // most themes named for a card
  thirdAt: 0.6, // a 3rd theme only if it scores this share of the card's top theme
};
