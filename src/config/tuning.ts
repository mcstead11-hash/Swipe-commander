/**
 * ============================================================
 *  TUNING CONFIG: every knob for suggestions lives here.
 * ============================================================
 * Change numbers here and reload. Nothing else in the app hard-codes
 * weights, targets or thresholds.
 */

export const tuning = {
  /* ---------- Scoring weights ----------
   * A card's score = sum(signal * weight). Signals are roughly 0..1
   * (synergy can be -1..1). Source signals are named "<source>.<signal>".
   */
  weights: {
    // Source signals (produced by modules in src/sources)
    'edhrec.synergy': 2.0,
    'edhrec.inclusion': 3.0,
    'edhrec.theme': 1.5, // card appears on an EDHREC theme page matching your theme notes
    'edhrec.budget': 1.0, // card appears on the commander's EDHREC budget page (only when a budget is set)
    'scryfall.popularity': 1.0, // derived from Scryfall's edhrec_rank
    'spellbook.combo': 1.5, // completes a combo with cards already in the deck
    'userDecks.frequency': 2.0, // share of your favorite decks that run it
    'history.picked': 1.0, // you picked it in other decks

    // Engine signals (computed in src/engine/score.ts)
    roleGap: 3.0, // fills a role that's below its target
    cleanWipe: 3.0, // wipes every creature and the deck has no such wipe yet (wipes below); phased in like roleGap
    curveFit: 1.0, // its mana value bucket is below the target curve
    curveOver: -1.0, // its mana value bucket is already over target
    affinity: 1.5, // learned from your swipes (this deck + global)
    theme: 2.0, // matches words in your theme notes
    owned: 1.5, // only when the collection toggle is on
    nearBudget: -2.0, // price close to the remaining deck budget
    budgetPace: -3.0, // pricey card while spending runs ahead of filling the deck (engine/budget.ts budgetPace)
    noRole: -0.3, // card fills none of the tracked roles
    vision: 2.5, // matches the deck vision from the direction rounds
    goal: 5, // matches a mechanic from "What do you want this deck to do?" (fades as the deck fills with them; tuning.goal.feed)
    tribe: 5, // is one of the creature types your goal picked (Tribal > Advisors); fades as the deck fills with them (tuning.goal.tribe)
    rejected: -1.5, // per step: you've skipped this card in other decks too (rejected below); never hidden
    gameLean: 2, // your logged games: like cards that carried (+), as slow as ones that felt dead (-); grows game by game (games below)
    playedDead: -3, // per game this very card felt dead in this deck
    rule: 5, // your own Show More (+) / Show Less (-) rules, in every deck (engine/rules.ts)
    goalAvoid: -4, // has a mechanic the goal says no to ("no sacrifice", "stop their recursion")
    visionPerfect: 6, // matches a starred (perfect fit) theme
    comboOff: -8, // completes a 2-3 card infinite and the deck's combo setting is Off
    comboSeek: 4, // completes a 2-3 card infinite and the setting is Seek
    recentSimilar: -2.5, // very similar to a card you just saw (same type, mechanic, mana value)
    lean: 3, // left over from a branch you just added cards from (branch below); fades out over leanSwipes
    steer: 6, // pull from your last few swipes toward their mechanics, away from skipped ones (see steering below)
    mechanicOverlap: 0.75, // shares creature types, keywords or mechanics with cards you've picked
    lookingFor: 7, // resembles a card you marked 🎯 (features + oracle phrases); see lookingFor below
    'lookingFor.found': 0.5, // found by a text search built from a 🎯 card
    'lookingFor.otag': 3, // shares a Scryfall otag with a 🎯 card (found by an otag search)
    cardQuality: 0, // the Quality grade itself (engine/quality.ts), used by Upgrade's power up / down
    'spice.deepcut': 0, // rarely played (EDHREC rank past spice.deepCutRank); raised by spice levels
    jitter: 0.25, // random exploration so the feed doesn't get stale
    extraCounter: -1.5, // not a control deck and it already has its counterspells: lean toward removal instead
    checkGap: 3, // Guided mode: fixes a failed deck check (no win conditions, no answer to indestructible...); see checks below
    bigRamp: 3, // top-heavy deck (lots of 6+ drops or X spells): ramp that makes 2+ mana or puts lands onto the battlefield goes up, one-mana dorks a bit down (bigMana below)
    rampMisfit: -1, // ramp that doesn't fit the deck: costs as much as the commander, or Cultivate-style fixing in a 1-2 color deck (finish.staples.rampFit)
    stapleCap: -3, // swipe feed: off-theme staple once the deck has its spice share of them (finish.staples.capBySpice); lowered, never hidden
    bracketPower: 1, // bracket power tags (bracketPower below): fast mana, tutors, Game Changers up at 4-5, down at 1-2
    concept: 6, // bracket 1: fits the deck's concept (words of the idea in name, types, text, flavor text or artist)
    themeBalance: 6, // one of your themes is short on enablers (or payoffs) and this card is one (themeBalance below)
    conditional: -0.75, // fills Ramp, Removal or Card Draw only conditionally (Zell Dincht, Lightning Bolt): reliable ones first (reliability below)
    unbacked: -2, // no goal set: no source vouches for the card and it fits nothing you picked (see feed.noGoal)
  } as Record<string, number>,

  /* ---------- Feed phasing: unique cards first, "vegetables" later ----------
   * The main feed opens with cards that make the deck unique (synergy,
   * theme, combos). Generic staples (ramp, draw, removal...) with low
   * synergy are held back, then phase in once you've picked enough core
   * cards. Staples that synergize with your picks are allowed early.
   */
  phasing: {
    stapleRoles: ['ramp', 'draw', 'removal', 'wipe', 'gyhate', 'counter', 'protection', 'tutor'],
    ubiquitousRank: 300, // EDHREC rank at or below this = played in nearly every deck of its colors (staple whatever its role)
    ubiquitousInclusion: 0.4, // ...or in this share of this commander's decks with no synergy
    tutorPenalty: -14, // tutors (not land fetches) are held back like ubiquitous staples early...
    tutorLatePenalty: -2, // ...still sit well behind other cards later...
    tutorCap: 3, // ...and once the deck has this many tutors, more are pushed way down
    ubiquitousPenalty: -14, // early score for those: held back almost entirely until the deck has a theme base
    synergyCutoff: 0.15, // EDHREC synergy at or above this = synergistic, not a vegetable
    coreUntil: 25, // core (non-staple) picks before staples start appearing
    rampUp: 15, // over this many more core picks, staples phase fully in
    earlyPenalty: -6, // score for a generic staple at phase 0 (scaled down to 0 as it phases in)
    latePenalty: -0.75, // generic staples still sit slightly behind synergistic ones later
    applyInRoleFeeds: false, // Roles tab feeds ignore phasing
  },

  /* ---------- Deck direction (rounds after picking the commander) ----------
   * Round 1 shows deliberately different directions; later rounds build on
   * your picks and keep `contrastPerRound` card(s) that go somewhere else.
   * Picks aren't added to the deck; their mechanics steer the feed.
   */
  direction: {
    rounds: 3, // signpost rounds; pick as many of each round's cards as fit (or none)
    skipWeight: 1, // a skipped round counts against each shown card's mechanics this much
    passedWeight: 0.3, // the cards you didn't pick in a round you did pick from count a little against too
    rejectPenalty: 1.5, // how hard later rounds steer away from rejected mechanics
    cardsPerRound: 3,
    ideasWaitMs: 12_000, // the goal step's idea buttons hold placeholders for the commander's cards at most this long
    imageWaitMs: 3000, // a round waits at most this long for its card pictures before showing anyway
    prefetchDelayMs: 350, // after your picks settle, work out the likely next round and load its pictures ahead
    openRounds: 2, // the first rounds show 3 different, not-yet-seen directions even after a pick...
    contrastPerRound: 1, // ...then each round builds on your picks plus this many new direction(s)
    diversity: 2.5, // how hard round 1 pushes the options apart
    buildDiversity: 0.5, // how different the build-on options are from each other in later rounds
    visionFeatures: 6, // mechanic chips inferred from your picks
    secondaryThemeWeight: 0.5, // a pick's lesser themes (beyond its 2-3 defining ones) count this much toward the chips
    themeOptions: 8, // theme chips offered on the deck vision screen (near-duplicates merged)
    themesOn: 2, // how many of the strongest start selected; the rest start greyed out
    themesOnMax: 3, // ...up to this many when the next one is nearly as strong
    extraThemeAt: 0.75, // "nearly as strong": at least this share of the top theme's weight
    goalThemeWeight: 3, // a theme your goal names first counts like this many picks (later ones less)
    seedCount: 3, // each vision mechanic counts like this many picked cards for mechanic overlap
    superLikeFeatures: 4, // most mechanics a super-like adds to the vision
    perfectMultiplier: 2.5, // a perfect-fit pick counts this many times a normal pick (chips, overlap, later rounds)
    poolSize: 300, // how many top candidates the rounds draw from
    earlyMinPool: 40, // round 1 starts once the commander's EDHREC cards are in (not the whole pool) if at least this many spells came back
    // Keyword abilities that are deck directions. Any other keyword (Compleated, Ward, Flash...) is never a theme chip or signpost label.
    keywordThemes: ['landfall', 'proliferate', 'infect', 'toxic', 'poisonous', 'storm', 'cascade', 'mill', 'convoke', 'delirium', 'flashback',
      'madness', 'cycling', 'ninjutsu', 'populate', 'amass', 'morph', 'foretell', 'mutate', 'exploit', 'dredge', 'affinity', 'improvise',
      'prowess', 'magecraft', 'constellation', 'heroic', 'raid', 'threshold', 'escape', 'unearth', 'persist', 'undying', 'myriad', 'goad',
      'venture into the dungeon', 'initiative', 'monarch', 'connive', 'discover', 'explore', 'surveil', 'blitz', 'casualty', 'encore',
      'eternalize', 'embalm', 'adapt', 'evolve', 'outlast', 'training', 'backup', 'squad', 'party', 'energy', 'devotion', 'treasure',
      'investigate', 'food', 'learn', 'crew', 'equip', 'reconfigure', 'aftermath', 'suspend', 'rebound', 'retrace', 'jump-start'] as string[],
    minClusterSize: 3, // a mechanic needs this many cards in that pool to count as a direction (one per option, never repeated across rounds)
    roundNoise: 0.8, // randomness in each round so the same commander doesn't always get the same options
    labelPoolBonus: 1.5, // a signpost label gets up to this much extra for a theme the commander's pool is full of...
    labelPoolShare: 0.15, // ...full at this share of the pool's spells
    // A creature type your picks share becomes a theme chip (Hydras), even when no card's text names it.
    tribe: {
      minPicks: 3, // at least this many picks of the type (one fewer if your commander is one or cares about it, never under 2)...
      minShare: 0.3, // ...and this share of all your picks
      common: ['human', 'wizard', 'warrior', 'soldier', 'shaman', 'cleric', 'rogue', 'knight', 'druid', 'elemental', 'beast', 'spirit', 'advisor', 'artificer'] as string[], // incidental almost everywhere...
      commonShare: 0.6, // ...so they need this share of your picks
      weight: 1, // each pick of the type counts like one defining theme
    },
  },

  /* ---------- "What do you want this deck to do?" ----------
   * Phrases in your answer map to mechanics (same keys as theme chips).
   * Creature types are matched automatically ("elves" -> elf cards).
   * `chips` are the quick picks shown under the question.
   */
  goal: {
    // The goal pulls its own candidates: Scryfall searches for each goal mechanic in your colors.
    feed: {
      searchPages: 2, // pages (175 cards each, most-played first) per goal mechanic
      maxMechanics: 8, // goal mechanics searched (a plan with several steps gets one or two per step)
      fadeFrom: 20, // goal cards in the deck before the goal boost starts fading...
      fadeTo: 45, // ...down to fadeFloor by this many
      fadeFloor: 0.35,
      // A goal mechanic on this share of the pool or less pulls at full strength; commoner ones (Tokens in a token
      // commander's pool) fade on a log scale down to commonFloor, so the specific parts of the plan lead.
      rareShare: 0.05,
      commonFloor: 0.5,
      lightShare: 0.4, // parts you only want "a little" of pull at this share of the goal's strength, however many you've picked (Matt 2026-12-26)
      searchShare: 0.85, // goal step's progress bar: share of the bar the searches fill; fetching the found cards fills the rest
    },
    // Goals about size, not text (engine/goalBodies.ts): "high mv creatures", and big ones you can play for less.
    bodies: { bigMv: 6, discountMv: 5, smallMv: 3, smallPower: 2 },
    // Words the goal can't read are looked up as Scryfall otags (engine/goalGuess.ts): at most this many lookups per pause
    // in typing, and a tag needs this many Commander cards to be offered.
    guess: { waitMs: 900, lookups: 8, minCards: 8, maxTextCards: 1500, perWord: 2, shown: 3, keepDays: 30 }, // maxTextCards: a word on more cards than this says nothing about a deck
    // Quick chips: real Commander archetypes. Each inserts its label into the goal text, which goal.otags/keywords map to mechanics
    // (a test checks every chip finds at least one otag). The goal step ranks them by fit with your commander and pool.
    chips: ['Tokens', 'Aristocrats', '+1/+1 Counters', 'Landfall', 'Spellslinger', 'Artifacts', 'Enchantress', 'Voltron', 'Reanimator',
      'Blink & ETB', 'Lifegain & Drain', 'Theft', 'Group Hug', 'Donate', 'Wheels', 'Mill', 'Self-Mill', 'Stax', 'Extra Combats',
      'Ramp Into Big Creatures', 'Clones', 'Goad', 'Pillowfort', 'Superfriends', 'Vehicles', 'Tribal'],
    chipsShown: 10, // chips visible before "More"
    chipCommanderWeight: 25, // a chip the commander's own text fits counts as this many pool cards
    // Tribal: once the goal says Tribal, a "Which creature type?" row offers types (engine/tribes.ts).
    tribe: {
      minPool: 3, // a type needs this many cards in the commander's pool to be offered (types the commander is or cares about always are)
      deckWeight: 5, // each deck card of the type counts like this many pool cards when ordering
      shown: 8, // types visible before "More"
      // A picked type is the deck's backbone, so its cards get their own boost (weights.tribe) on top of the goal's...
      fadeFrom: 25, // ...in full until the deck has this many of them...
      fadeTo: 40, // ...fading to fadeFloor by this many
      fadeFloor: 0.4,
    },
    keywords: {
      removal: ['role:removal'], 'kill things': ['role:removal'], 'kill stuff': ['role:removal'], 'kill creatures': ['role:removal'], 'destroy things': ['role:removal'], 'destroy creatures': ['role:removal'], 'kill spell': ['role:removal'], interaction: ['role:removal', 'role:counter'], 'more ramp': ['role:ramp'], 'mana rocks': ['role:ramp'],
      'card draw': ['role:draw'], 'more cards': ['role:draw'], 'board wipe': ['role:wipe'], wipes: ['role:wipe'], wrath: ['role:wipe'],
      counterspell: ['role:counter'], tutor: ['role:tutor'], protection: ['role:protection'],
      token: ['theme:tokens'], 'go wide': ['theme:tokens', 'theme:attack'], wide: ['theme:tokens'],
      steal: ['theme:theft'], theft: ['theme:theft'], 'opponents\' stuff': ['theme:theft'], control: ['role:removal', 'role:counter'],
      'big$': ['theme:big-creatures', 'body:big'], 'go big$': ['theme:big'], 'big stuff': ['theme:big'], 'big thing': ['theme:big'], 'something big': ['theme:big'], biggest: ['theme:big-creatures'], bigger: ['theme:big-creatures'], nonbasic: ['text:nonbasic land'], huge: ['theme:big-creatures'], ramp: ['theme:big-creatures', 'theme:landfall', 'theme:lands'],
      graveyard: ['theme:graveyard'], recursion: ['theme:graveyard'], reanimat: ['theme:reanimator', 'theme:graveyard'], grind: ['role:draw'],
      voltron: ['theme:voltron'], equipment: ['theme:equipment', 'theme:voltron'], aura: ['theme:voltron', 'theme:enchantments'],
      spell: ['theme:spells'], storm: ['theme:storm', 'theme:spells', 'theme:copy'], copy: ['theme:copy'],
      drain: ['theme:drain', 'theme:lifegain'], lifegain: ['theme:lifegain'], life: ['theme:lifegain'], burn: ['theme:burn'], damage: ['theme:burn'],
      lock: ['theme:stax'], stax: ['theme:stax'], tax: ['theme:stax'],
      mill: ['theme:mill'], blink: ['theme:blink'], flicker: ['theme:blink'], etb: ['theme:blink', 'theme:creature-etb'],
      animate: ['theme:animate'], 'into creatures': ['theme:animate'], 'become creatures': ['theme:animate'], 'turn them into': ['theme:animate'],
      'swing out': ['theme:attack'], swing: ['theme:attack'], 'alpha strike': ['theme:attack'], 'attack with everything': ['theme:attack'],
      'artifact token': ['theme:artifact-tokens'], treasure: ['theme:artifact-tokens'], clue: ['theme:artifact-tokens'], food: ['theme:food'],
      'x spell': ['theme:big'], stomp: ['theme:big-creatures'], 'huge creature': ['theme:big-creatures'], 'big creature': ['theme:big-creatures', 'body:big'], toughness: ['theme:toughness'], defender: ['theme:toughness'], 'one hit$': ['theme:voltron'], 'one shot$': ['theme:voltron'], 'beat them': ['theme:attack'],
      '+1/+1 counter': ['theme:counters'], 'counters on': ['theme:counters'],
      'flood the board': ['theme:tokens'], 'board of': ['theme:tokens'], army: ['theme:tokens'],
      'giant spell': ['theme:big'], 'huge spell': ['theme:big'], 'big spell': ['theme:big'], cheat: ['theme:cheat'], 'into play': ['theme:cheat'],
      'attack each other': ['theme:goad', 'kw:goad'], 'fight each other': ['theme:goad', 'kw:goad'], goad: ['theme:goad', 'kw:goad'], 'commander damage': ['theme:voltron'], '+1/+1': ['theme:counters'], landfall: ['theme:landfall', 'theme:lands'], lands: ['theme:landfall', 'theme:lands'],
      fight: ['theme:fight'], ping: ['theme:pingers'], 'small sweeper': ['theme:pingers'], fights: ['theme:fight'], mutate: ['theme:mutate'], energy: ['theme:energy'], dungeon: ['theme:dungeon'], venture: ['theme:dungeon'],
      party: ['theme:party'], devotion: ['theme:devotion'], domain: ['theme:domain'], 'basic land types': ['theme:domain'], snow: ['theme:snow'],
      kicker: ['theme:kicker'], kicked: ['theme:kicker'], werewol: ['theme:werewolves'], 'day and night': ['theme:werewolves'], daybound: ['theme:werewolves'],
      flashback: ['theme:flashback'], 'from my graveyard': ['theme:flashback', 'theme:graveyard'], untap: ['theme:untap'], 'tap my': ['theme:untap'], 'commander tap': ['theme:untap'], 'tap creatures': ['theme:untap'], 'tap abilit': ['theme:untap'], dice: ['theme:chaos'], 'd20': ['theme:chaos'], 'exile stuff': ['theme:exile-cast'], walls: ['theme:toughness'], 'tap and untap': ['theme:untap'],
      'small creatures': ['body:small'], onecreaturespell: ['body:one-target'], // from REWRITES
      'each player draw': ['body:table-draw'], 'everyone draw': ['body:table-draw'], 'everybody draw': ['body:table-draw'], 'whole table draw': ['body:table-draw'],
      hitsaplayer: ['theme:attack', 'text:combat damage to a player'], // "when they hit", from REWRITES
      'flash$': ['theme:flash'], 'opponents\' turn': ['theme:flash'], 'hand size': ['theme:big-hand'], 'big hand': ['theme:big-hand'], 'top of my library': ['theme:topdeck'], 'top of library': ['theme:topdeck'], 'top of my deck': ['theme:topdeck'], 'top of the deck': ['theme:topdeck'], topdeck: ['theme:topdeck'],
      'exile matters': ['theme:exile-matters'], multicolor: ['theme:multicolor'], 'gold cards': ['theme:multicolor'], colorless: ['theme:colorless'], eldrazi: ['theme:colorless'],
      exalted: ['theme:lone-attacker'], 'attack alone': ['theme:lone-attacker'], experience: ['theme:experience'], 'lands matter': ['theme:lands'], 'extra lands': ['theme:lands'],
      tribal: ['theme:tribal'], 'creature type': ['theme:tribal'], 'death trigger': ['theme:aristocrats'], 'when creatures die': ['theme:aristocrats'],
      proliferate: ['theme:proliferate'], 'counters of all kinds': ['theme:proliferate'], '-1/-1': ['theme:minus-counters'], wither: ['theme:minus-counters'],
     
      'group slug': ['theme:group-slug'], 'hurt everyone': ['theme:group-slug'], 'punish': ['theme:group-slug'], adventure: ['theme:adventure'], foretell: ['theme:adventure'],
      suspend: ['theme:time-counters'], 'time counter': ['theme:time-counters'], 'odd mana': ['theme:mana-value'], 'even mana': ['theme:mana-value'], 'mana value matters': ['theme:mana-value'], 'high mana value creature': ['body:big', 'theme:big-creatures'], bounce: ['theme:bounce'],
      superfriends: ['theme:superfriends'], planeswalker: ['theme:superfriends'], vehicle: ['theme:vehicles'], crew: ['theme:vehicles'], auras: ['theme:auras'], historic: ['theme:historic'], legendar: ['theme:historic'],
      sacrifice: ['theme:sacrifice', 'theme:aristocrats'], aristocrat: ['theme:aristocrats', 'theme:sacrifice'], artifact: ['theme:artifacts'], enchantment: ['theme:enchantments'],
      discard: ['theme:discard'], wheel: ['theme:discard'], flying: ['theme:flying'], fliers: ['theme:flying'],
      attack: ['theme:attack'], combat: ['theme:attack'], dragon: ['sub:dragon'], politic: ['theme:politics'], group: ['theme:group-hug'], 'extra turn': ['theme:extra-turns'], 'extra combat': ['theme:extra-combat'], infect: ['theme:poison'], poison: ['theme:poison'], toxic: ['theme:poison'], clone: ['theme:clones'], pillow: ['theme:pillowfort'], donat: ['theme:gifts'], monarch: ['theme:monarch'], vote: ['theme:politics'], ninja: ['theme:ninjutsu'], saga: ['theme:sagas'], 'from exile': ['theme:exile-cast'], coin: ['theme:chaos'], chaos: ['theme:chaos'], cycling: ['theme:cycling'], morph: ['theme:face-down'], 'face down': ['theme:face-down'],
    } as Record<string, string[]>,
    // Ways people say things -> the words the phrase lists below know. Rewritten before matching
    // (whole words; longest first). Typos within one letter of a known word are fixed first.
    synonyms: {
      creatures: ['dudes', 'guys', 'critters', 'beaters', 'bodies', 'minions', 'monsters', 'beasties'],
      'big creatures': ['fatties', 'fatty', 'fat creatures', 'beefy creatures', 'stompy creatures', 'stompy', 'titans', 'eldrazi', 'dinosaurs', 'huge creatures', 'massive creatures', 'giant creatures', 'large creatures'],
      'big spell': ['x spells', 'x spell', 'bombs', 'bomb', 'huge finisher', 'big finisher', 'giant spell', 'huge spells', 'big spells', 'fireball', 'fireballs', 'expensive spells', 'expensive stuff'],
      graveyard: ['yard', 'gy', 'bin', 'graveyards', 'grave', 'discard pile', 'the dead'],
      sacrifice: ['sac', 'sacc', 'sacs', 'sacing', 'saccing', 'sacking', 'kill my own', 'feed them to', 'feed my creatures to', 'trade in', 'trade my creatures in'],
      'go wide': ['swarm', 'horde', 'wide board', 'flood the field', 'fill the board', 'flood the board', 'lots of creatures', 'tons of creatures', 'a million creatures'],
      tokens: ['1/1s', '1/1', 'servos', 'thopters', 'spirits tokens', 'token makers', 'token generation'],
      pump: ['buff', 'buffs', 'boost', 'make them all huge', 'make them huge', 'make them bigger', 'anthems', 'team pump', 'mass pump'],
      attack: ['smash face', 'beatdown', 'beat down', 'combat damage', 'hit them', 'run people over', 'go face', 'aggro', 'swing for', 'hit hard'],
      'mana dork': ['mana elves', 'mana dorks', 'dorks', 'elfball', 'mana creatures'],
      ramp: ['big mana', 'lots of mana', 'huge mana', 'tons of mana', 'mana ramp', 'accelerate', 'acceleration', 'ramping'],
      flying: ['flyers', 'flyer', 'fliers', 'flier', 'fly over', 'in the air', 'air force', 'skies'],
      evasion: ['evasive', 'unblockable creatures', 'cant be blocked'],
      drain: ['lose life', 'loses life', 'bleed', 'life loss', 'drain them', 'siphon'],
      punish: ['hurt them', 'hurts them', 'that hurt', 'hurt', 'hurts', 'make them pay', 'tax them for'],
      give: ['give away', 'hand them', 'give them'],
      'give opponents': ['hand my opponents', 'hand opponents', 'hand the table', 'dump on my opponents', 'dump on', 'saddle them with', 'saddle my opponents with'],
      steal: ['nick', 'yoink', 'snatch', 'pilfer', 'take control', 'control magic', 'take their', 'swipe their'],
      etb: ['enters the battlefield', 'enter the battlefield', 'enters-the-battlefield', 'enter abilities', 'enter triggers', 'etbs', 'etb triggers', 'when they enter'],
      bounce: ['bounce and replay', 'return to my hand', 'return them to my hand', 'return my creatures to my hand', 'return creatures to my hand', 'back to my hand', 'pick up my creatures', 'replay them'],
      blink: ['exile and return', 'exiling and returning', 'flickering', 'flickers'],
      mill: ['deck out', 'deck them', 'deck everyone', 'deck people', 'empty library', 'empty their library', 'library is empty', 'mill out', 'milling'],
      'self-mill': ['mill myself', 'fill the yard', 'fill my yard', 'fill my graveyard', 'fill graveyard', 'self mill', 'selfmill', 'stock the graveyard', 'dump cards in my graveyard'],
      '+1/+1 counter': ['plus one counters', '+1 counters', 'p1p1', 'proliferate', 'proliferating'],
      lifegain: ['gain life', 'life gain', 'gaining life', 'soul sisters', 'lifelink'],
      'extra land': ['extra lands', 'lands a turn', 'lands per turn', 'more lands', 'additional lands', 'multiple lands'],
      landfall: ['land drops', 'fetch lands', 'fetchlands', 'fetches', 'lands entering'],
      voltron: ['commander damage', 'commander dmg', 'suit up', 'suited up', 'one big creature', 'one giant creature', 'single big threat'],
      equipment: ['swords', 'equip', 'equipped', 'gear'],
      wheel: ['draw seven', 'draw 7', 'new hands', 'refill hands', 'refill everyones hand', 'refill their hands', 'wheels', 'wheeling'],
      enchantress: ['constellation', 'enchantments enter', 'enchantment enters'],
      'extra combat': ['additional combat', 'extra combats', 'extra combat phases', 'combat phases', 'combat steps', 'more combats', 'additional combats'],
      goad: ['attack anyone but me', 'force them to attack', 'force my opponents to attack', 'make them attack', 'forced to attack', 'attack each other', 'fight each other'],
      pillowfort: ['propaganda', 'ghostly prison', 'cant attack me', 'nobody attacks me', 'leave me alone', 'dont attack me', 'turtle'],
      clone: ['clones', 'copy creatures', 'copies of creatures', 'copy their creatures', 'copy the best creature'],
      planeswalker: ['walkers', 'planeswalkers', 'loyalty', 'ult them', 'ultimates'],
      vehicle: ['vehicles', 'crew', 'pilot'],
      stax: ['prison', 'lock pieces', 'lock the table', 'rule of law', 'hatebears', 'taxing', 'miserable', 'resource denial'],
      'group hug': ['help the table', 'help the whole table', 'help everyone', 'everyone gets cards', 'everyone gets stuff', 'everyone gets something', 'everyone gets extra', 'everyone gets more', 'gifts for all', 'make friends', 'so they like me', 'everybody gets cards', 'everybody gets stuff', 'everybody gets something', 'everybody gets extra', 'help my opponents'],
      spellslinger: ['prowess', 'magecraft', 'cast a lot of spells', 'instants and sorceries', 'instant and sorcery', 'every instant', 'noncreature spells'],
      'copy spell': ['fork', 'twincast', 'copy my spells', 'copy spells', 'cast them twice', 'cast twice', 'copy every instant'],
      ping: ['little damage', 'pingers', 'pinging', 'damage triggers', 'tim', 'tims'],
      'small sweeper': ['small sweepers', 'small wipes', 'small wipe', 'mini wipes', 'mini sweepers', 'kill small creatures', 'kill x/1s', 'kill tokens'],
      'board wipe': ['wipe the board', 'clear the board', 'keep the board clear', 'sweepers', 'sweeper', 'board wipes', 'wraths', 'mass removal', 'nuke the board'],
      removal: ['kill spells', 'kill everything', 'swords to plowshares', 'spot removal', 'answers', 'kill their stuff', 'destroy their stuff'],
      counterspell: ['counter their spells', 'counter spells', 'counter magic', 'countermagic', 'counterspells', 'permission', 'draw go', 'draw-go'],
      'card draw': ['draw cards', 'draw a lot', 'draw lots', 'draw tons', 'card advantage', 'ridiculous amount of cards', 'lots of cards'],
      reanimate: ['bring back', 'reanimator', 'resurrect', 'revive', 'raise the dead', 'return them from the graveyard', 'return from the graveyard'],
      recur: ['cast from the graveyard', 'cast from graveyard', 'play from the graveyard', 'play stuff from it', 'from the graveyard', 'recursion'],
      discard: ['chuck my hand', 'chuck my whole hand', 'pitch', 'dump my hand', 'empty my hand', 'discard my hand'],
      'artifact token': ['clues', 'treasures', 'food tokens', 'blood tokens', 'map tokens'],
      cheat: ['for free', 'put into play', 'sneak attack', 'cheat out', 'cheating'],
      'free spells': ['spells for free', 'spells without paying'],
      'extra turn': ['additional turns', 'extra turns', 'take another turn'],
      animate: ['manlands', 'into creatures', 'become creatures', 'turn my artifacts into', 'turn my lands into', 'animated'],
      aristocrat: ['aristocrats', 'death triggers', 'blood artist'],
      burn: ['direct damage', 'deal damage', 'damage to each opponent'],
      tribal: ['typal', 'kindred'],
    } as Record<string, string[]>,
    roundBoost: 1.5, // how much the direction rounds favor cards matching your goal
    // Phrases -> Scryfall otags, so free text finds mechanics ("give my opponents stuff" -> donate).
    // Any word that is itself an otag in steering.otags ("bounce", "wheel", "clone") also matches.
    otags: {
      // "give ... opponents" is read in engine/goal.ts (shapedStep): "give my creatures flying" isn't donate.
      'donat': ['donate'], 'gift': ['donate'], "opponents stuff": ['donate'], 'opponents things': ['donate'], 'hand out': ['donate'],
      'cheaper than': ['cheaper-than-mv'], 'less than their mana value': ['cheaper-than-mv'], 'less than its mana value': ['cheaper-than-mv'], 'alternate cost': ['cheaper-than-mv'], 'alternative cost': ['cheaper-than-mv'], 'alternate casting': ['cheaper-than-mv'], 'free spell': ['potentially-free'], 'free casting': ['potentially-free'],
      'steal': ['theft', 'threaten'], 'theft': ['theft'], 'borrow': ['threaten'], 'take their': ['theft', 'threaten'],
      'sacrific': ['sacrifice-outlet', 'death-trigger'], 'aristocrat': ['sacrifice-outlet', 'death-trigger'], 'dies': ['death-trigger'], 'death$': ['death-trigger'], 'deaths$': ['death-trigger'],
      'landfall': ['landfall', 'lands-matter'], 'lands': ['lands-matter', 'extra-land'], 'extra land': ['extra-land'],
      'bounce': ['bounce'], 'return to hand': ['bounce'], 'blink': ['blink', 'flicker-creature'], 'flicker': ['blink', 'flicker-creature'],
      'clone': ['clone'], 'copy': ['copy', 'copy-spell'], 'reanimat': ['reanimate'], 'graveyard': ['self-mill', 'reanimate'], 'self-mill': ['self-mill'],
      'mill': ['mill'], 'wheel': ['wheel'], 'discard': ['discard', 'discard-matters'], 'madness': ['madness'],
      'group hug': ['group-hug'], 'help everyone': ['group-hug'], 'punish': ['punisher'], 'pillow': ['pillowfort'], 'leave me alone': ['pillowfort'],
      'tax': ['tax'], 'stax': ['tax', 'symmetrical'], 'goad': ['goad'], 'extra combat': ['extra-combat'], 'counters$': ['counters-matter'], '+1/+1': ['counters-matter'],
      'token': ['synergy-token'], 'go wide': ['synergy-token', 'anthem'], 'anthem': ['anthem'], 'lifegain': ['synergy-lifegain', 'lifegain-matters'], 'gain life': ['synergy-lifegain', 'lifegain-matters'],
      'drain': ['life-drain'], 'enchant': ['enchantress', 'synergy-enchantment'], 'artifact': ['synergy-artifact'], 'equipment': ['synergy-equipment'], 'voltron': ['synergy-equipment'],
      'use them for value': ['sacrifice-outlet'], 'use for value': ['sacrifice-outlet'], 'tokens for value': ['sacrifice-outlet'], 'cash in': ['sacrifice-outlet'], 'cash it': ['sacrifice-outlet'], 'cash them': ['sacrifice-outlet'], 'lots of life': ['synergy-lifegain', 'lifegain-matters'], 'into damage': ['life-drain'], 'graveyard hate': ['graveyard-hate'], 'exile my opponents': ['graveyard-hate'], 'stop their recursion': ['graveyard-hate'], 'exile their graveyard': ['graveyard-hate'], 'their graveyard': ['graveyard-hate'], 'opponents graveyard': ['graveyard-hate'], 'hate their graveyard': ['graveyard-hate'], 'when they die': ['death-trigger'], 'die': ['death-trigger'],
      'counter everything': ['counterspell'], 'counter spells': ['counterspell'], 'counter their': ['counterspell'], counterspell: ['counterspell'], 'protect my commander': ['protects-permanent'],
      'new hand': ['wheel'], unblockable: ['gives-evasion'], evasion: ['gives-evasion'], "can't be blocked": ['gives-evasion'], recur: ['recursion'], fodder: ['sacrifice-outlet'], 'sac ': ['sacrifice-outlet'], 'bring back': ['reanimate'], 'bring it all back': ['reanimate'], 'fill my graveyard': ['self-mill'],
      'swing out': ['anthem', 'extra-combat'], 'alpha strike': ['anthem', 'extra-combat'], 'attack with everything': ['anthem', 'extra-combat'], pump: ['anthem'], 'ramp into': ['land-ramp'], ramp: ['land-ramp', 'mana-rock'],
      'everyone draw': ['group-hug'], 'everybody draw': ['group-hug'], 'whole table draw': ['group-hug'], 'each player draw': ['group-hug'], 'instant': ['cast-trigger'], 'sorcer': ['cast-trigger'], 'spellsling': ['cast-trigger'], 'extra turn': ['extra-turn'],
      'cost reduc': ['cost-reducer'], 'reduce the cost': ['cost-reducer'], 'cost less': ['cost-reducer'], 'costs less': ['cost-reducer'],
      'double counters': ['counter-doubler'], 'double my counters': ['counter-doubler'], 'double the counters': ['counter-doubler'], 'counter doubl': ['counter-doubler'], 'double my +1/+1': ['counter-doubler'], 'double the +1/+1': ['counter-doubler'], 'double +1/+1': ['counter-doubler'], 'move +1/+1': ['counter-movement'], 'move counters': ['counter-movement'],
      'double damage': ['damage-doubler'], 'double my damage': ['damage-doubler'], 'double the damage': ['damage-doubler'], 'damage doubl': ['damage-doubler'],
      'power matters': ['power-matters'], 'whenever i draw': ['draw-matters'], 'draw triggers': ['draw-matters'], 'draw matters': ['draw-matters'],
      'chaos': ['coin-flip'], 'coin': ['coin-flip'], 'random': ['coin-flip'], 'vote': ['voting'], 'ping': ['pinger'], 'untap': ['untapper'], 'lure': ['lure'],
    } as Record<string, string[]>,
  },

  /* ---------- Combos (2-3 card infinites, via Commander Spellbook) ----------
   * Per deck: off = push combo-completing cards way down, flag = show an ∞
   * badge, seek = boost them. Combos with more than maxCards pieces are ignored.
   */
  combos: {
    default: 'flag' as 'off' | 'flag' | 'seek',
    maxCards: 3,
    infiniteOnly: true, // only combos whose results include something infinite
    // weights: comboOff / comboSeek in `weights` above
  },

  /* ---------- Challenge: roll a surprising commander + theme ---------- */
  // "Finish my deck": fills the open slots, spells first, then lands.
  finish: {
    promptFrom: 50, // deck size before Deck and Overview show a Finish My Deck button (Matt 2026-12-12)
    swipeFrom: 25, // deck size before the swipe screen's top bar shows a small Finish button (Matt 2026-12-30)
    // Each part of a goal gets at least minShare of the spells (all parts together at most maxTotal), unless it has had
    // `skippedAt` more noes than yeses.
    goalParts: { minShare: 0.1, maxTotal: 0.5, skippedAt: 2 },
    poolDepth: 250, // re-rank only the best N candidates after each pick (speed)
    nonbasicShareMono: 0.2, // share of open land slots given to nonbasic lands
    nonbasicShareMulti: 0.45,
    alternates: 6, // swap options shown per card
    // Balance swaps: when the finished deck is still short on a core role, offer to swap your weakest
    // off-role picks for the best cards in that role (shown in the review, off until you tap them).
    balanceBelow: 0.75, // a role under this share of its target gets swap suggestions
    maxSwaps: 6,
    // Nonbasic lands in multicolor decks: the usual ranking (top `considerTop`, scored 1..0 by position)
    // plus a nudge toward lands making the colors your pips need most (need = pip share minus source share, x needScale, capped at 1), and toward duals/tri-lands.
    fixing: { considerTop: 60, needScale: 2, needWeight: 0.6, multiWeight: 0.3, colorlessPenalty: 0.25 },
    // Basics are split last, from the finished spell list (and re-split in the review when you swap or remove cards).
    // Each color aims at a source count: its pip share of the land count, but never under minSources when it has
    // pips (commander pips count, weighted). Duals count for both colors, so a color can't be starved just because
    // the duals already cover it on paper. Whatever's left after the gaps goes by pip share; every color with pips
    // gets at least minEach basics (so fetches and basic-searching ramp can find one). Zero-pip identity colors aim at
    // minSourcesNoPips. Numbers are guesses to calibrate.
    basics: { minSources: 12, minSourcesNoPips: 3, minEach: 2, commanderPipWeight: 3 },
    // Pick rounds before the fill: one round per core role the deck is short on. "Just Build It" skips them.
    rounds: {
      roles: ['removal', 'wipe', 'draw', 'ramp', 'gyhate', 'counter'], // in this order; counterspells only in blue control decks
      options: 3, // cards per round
      minShort: 1, // a role needs at least this many more cards (vs its full target) to get a round
      // Which cards a round shows: proven staples first (half play rate, half the Quality grade), fit with the deck as a tiebreak.
      // popularity = max(EDHREC inclusion for this commander / inclusionFull, overall EDHREC rank on a log scale to rankFloor).
      // minPopularityBySpice: the bar a card must clear to be offered (0.35 = about top 600 overall, or in 17%+ of this
      // commander's decks); mvOverMax: how far over mvFrom a card may go. Cards below the bar only fill a thin round.
      // themeFit: boost for staples that also fit your vision/goal/mechanics (only among cards that clear the bar).
      staple: { conditional: 0.5, popularity: 1, quality: 1, themeFit: 0.8, inclusionFull: 0.5, rankFloor: 20000, fit: 0.35, synergy: 0.4, manaValue: 0.15,
        mvFrom: { ramp: 3, gyhate: 3, default: 4 } as Record<string, number>, mvOverMax: 2,
        // The popularity bar loosens as spice rises, so deep cuts can show at 4 and 5 (the mana bar stays).
        minPopularityBySpice: { 1: 0.35, 2: 0.35, 3: 0.25, 4: 0.15, 5: 0.08 } as Record<number, number> },
    },
    // Staple cap: how many popular staples that don't fit the deck's themes the fill may add, as a share of the
    // spell slots it fills (your pick-round picks don't count). On-theme staples (Sylvan Library in enchantress) are free.
    // The swipe feed uses the same shares, counted over the spells in the deck so far (weights.stapleCap).
    // Starting guesses, to calibrate on real decks.
    staples: {
      capBySpice: { 1: 0.45, 2: 0.35, 3: 0.25, 4: 0.15, 5: 0.08 } as Record<number, number>,
      stapleAt: 0.5, // popularity (same scale as rounds.staple) at which a card is a staple: about top 140 overall, or in 25%+ of this commander's decks
      onThemeAt: 0.35, // theme fit (vision, goal, theme words, looking for, EDHREC theme) at or above this = on theme, so free
      // Swaps: a less-played card for the same job may take a staple's slot if it's at least as good, or a bit
      // worse but clearly more on theme (theme fit up by themeGainMin+). Each point of theme gain is worth
      // themeWeightBySpice score points (spice 1 = 0, so it always keeps the staple). At most mvOverStaple more
      // mana than the staple, and it must clear the pick rounds' mana and popularity bars.
      themeGainMin: 0.3,
      themeWeightBySpice: { 1: 0, 2: 0.5, 3: 1, 4: 1.75, 5: 2.5 } as Record<number, number>,
      mvOverStaple: 1,
      considerTop: 40, // how far down the ranking to look for swaps and alternatives
      // Role-aware (Matt 2026-11-29, from the reference videos): card draw is never capped (but gets no extra
      // priority either). The first few off-theme staples in each core role are free (Swords, Arcane Signet...),
      // the same at every spice (Matt 2026-12-12). Past that they count against the share above.
      uncappedRoles: ['draw'],
      freeByRole: { removal: 3, ramp: 4, wipe: 2, counter: 2 } as Record<string, number>,
      // Ramp fit: a ramp card fits when it costs less than the commander (no 3-mana ramp into a 3-drop commander),
      // and land-to-hand fixing ramp (Cultivate, Kodama's Reach) fits only 3+ color decks or decks with
      // fixingTopEnd+ cards at 6+ mana. A misfit ramp staple never gets a free slot, and scores weights.rampMisfit.
      // Commanders at or over anyMvFrom: any ramp fits.
      rampFit: { anyMvFrom: 6, fixingColors: 3, fixingTopEnd: 4 },
    },
  },
  /* ---------- Big mana: ramp that scales with the curve (engine/ramp.ts) ----------
   * Matt 2026-12-01: a deck full of big spells or X spells should ramp more, and ramp bigger (land ramp,
   * mana doublers, rocks that tap for 2+) to reach high mana. `need` (0-1) rises with the average mana value
   * of your non-ramp spells (avgFrom to avgFull) or the share of them that are 6+ drops or X spells (shareFrom
   * to shareFull; an X spell counts xWeight). A commander with {X} in its cost adds commanderX. Judged once
   * you have minSpells spells. The ramp target grows by up to extraRamp (rounded need × extraRamp), big ramp
   * scores weights.bigRamp × need (land ramp landShare of that), one-mana dorks smallPenalty × need, and from
   * relaxFitAt ramp costing as much as the commander still fits (you're ramping into the top end). Nudges only.
   */
  bigMana: {
    minSpells: 12,
    topMv: 6,
    xWeight: 1,
    avgFrom: 3.3, avgFull: 4.3,
    shareFrom: 0.12, shareFull: 0.3,
    commanderX: 0.25,
    extraRamp: 3,
    landShare: 0.7,
    smallPenalty: -0.3,
    relaxFitAt: 0.5,
  },

  /* ---------- Balance: keep the basics on track while you swipe ----------
   * Once staples have started phasing in, every Nth card in the main feed is
   * the best card for the role you're furthest behind on (removal, ramp...),
   * judged against the target scaled to how many spells you've picked.
   */
  balance: {
    every: 5, // every Nth card fills your biggest role gap (0 = off)
    roles: ['removal', 'ramp', 'draw', 'wipe', 'gyhate', 'counter'], // counterspells only count in blue decks
    // Only in control decks (goal or themes include one of controlFeatures): each counterspell past the
    // counterspell target counts as this much removal, up to `cap`. Other blue decks lean on real removal:
    // counterspells past the target score `weights.extraCounter`, and the gap slot never chases counters.
    counterAsRemoval: { each: 0.5, cap: 4 },
    controlFeatures: ['role:counter', 'otag:counterspell'],
    fullAt: 60, // spells at which the full role targets apply
    minGap: 0.25, // how far behind (share of the full target) before a gap slot kicks in
  },
  challenge: {
    rollsPerPick: 1, // 1 = plain random commander; more = roll that many and keep the least played
    themeFromCommander: 0.4, // chance the theme comes from the commander's own mechanics instead of the list
    // Every wheel (commander, theme, partner) spins the same way: same duration, same distance, same easing,
    // so a Both reroll starts and lands in sync. While waiting for a roll, wheels free-spin at the landing's start speed.
    wheel: { spinMs: 1000, turns: 2, flickSpeed: 0.8 }, // spinMs: time to land; turns: full turns per spin; flickSpeed: degrees per ms, a faster release counts as a real spin
    // The partner wheel that pops out under the commander wheel when the roll has Partner, a Background, etc.
    partnerWheel: { scale: 0.8 }, // size relative to the commander wheel (keep in sync with .wheel.small in styles.css)
    reelLength: 18, // decoy rows that fly past before the result
    // Shown flying past on the commander reel until real rolls fill it in.
    reelDecoys: ['Atraxa, Praetors\' Voice', 'Krenko, Mob Boss', 'Meren of Clan Nel Toth', 'Edgar Markov', 'The Ur-Dragon', 'Kenrith, the Returned King',
      'Muldrotha, the Gravetide', 'Lathril, Blade of the Elves', 'Yuriko, the Tiger\'s Shadow', 'Chulane, Teller of Tales', 'Prosper, Tome-Bound',
      'Sythis, Harvest\'s Hand', 'Wilhelt, the Rotcleaver', 'Kaalia of the Vast', 'Omnath, Locus of Creation', 'Feather, the Redeemed'],
    themes: [
      'Artifact tokens', 'Enchantress', 'Go-wide tokens', 'Stealing opponents\' cards', 'Graveyard value', 'Voltron', 'Spellslinger',
      'Lifegain and drain', 'Stax and taxes', 'Mill', 'Blink and ETBs', '+1/+1 counters', 'Landfall', 'Sacrifice / aristocrats',
      'Discard and wheels', 'Flyers', 'Big X spells', 'Copy everything', 'Dragons', 'Group hug politics', 'One creature type',
      'Only commons', 'No creatures but the commander', 'Extra combats', 'Lands matter', 'Chaos and randomness',
    ],
    // A roll never pairs a commander with its #1 theme (Matt 2026-12-25; engine/challenge.ts). Which popular themes each
    // wheel theme stands for: EDHREC theme slugs and our own theme keys (config/themes.ts). Themes in one row count as the same.
    themeMeans: {
      'Artifact tokens': ['artifact-tokens', 'artifacts', 'treasure', 'clues', 'food', 'blood', 'affinity'],
      'Enchantress': ['enchantments', 'enchantress'],
      'Go-wide tokens': ['tokens', 'go-wide', 'populate'],
      'Stealing opponents\' cards': ['theft'],
      'Graveyard value': ['graveyard', 'reanimator', 'self-mill', 'dredge', 'descend'],
      'Voltron': ['voltron', 'equipment', 'auras'],
      'Spellslinger': ['spells', 'spellslinger'],
      'Lifegain and drain': ['lifegain', 'drain', 'lifedrain'],
      'Stax and taxes': ['stax', 'hatebears', 'prison'],
      'Mill': ['mill'],
      'Blink and ETBs': ['blink', 'creature-etb', 'etb'],
      '+1/+1 counters': ['counters', 'plus-1-plus-1-counters'],
      'Landfall': ['landfall', 'lands', 'lands-matter'],
      'Sacrifice / aristocrats': ['sacrifice', 'aristocrats'],
      'Discard and wheels': ['discard', 'wheels', 'self-discard', 'madness'],
      'Flyers': ['flying'],
      'Big X spells': ['big', 'x-spells'],
      'Copy everything': ['copy', 'spell-copy', 'clones'],
      'Dragons': ['dragons'],
      'Group hug politics': ['group-hug', 'politics', 'voting'],
      'One creature type': ['tribal'], // any creature type (Goblins, Elves) counts as this too
      'Only commons': [],
      'No creatures but the commander': ['creatureless'],
      'Extra combats': ['extra-combat', 'extra-combats'],
      'Lands matter': ['landfall', 'lands', 'lands-matter'],
      'Chaos and randomness': ['chaos', 'coin-flip', 'dice-rolling'],
    } as Record<string, string[]>,
    // EDHREC "themes" that say how strong or fast a deck is, not what it's about: skipped when looking for the #1.
    notThemes: ['combo', 'control', 'midrange', 'aggro', 'tempo', 'toolbox', 'ramp', 'big-mana', 'card-draw', 'good-stuff', 'commander-matters', 'zoo', 'rock',
      'turbo', 'glass-cannon', 'counterspells', 'cantrips', 'mana-dorks', 'mana-rocks', 'ad-nauseam', 'power', 'unnatural', 'old-school', 'tron',
      'activated-abilities', 'triggered-abilities', 'custom-cards'],
    topThemeWaitMs: 4000, // longest a spin waits on EDHREC for a commander's #1 theme before ruling out the card's own main themes instead
    topThemeTries: 6, // commanders (or partners) tried when rerolling next to a theme that stays put
  },

  /* ---------- Spice (1-5, per deck, set on the swipe screen) ----------
   * 1 = tried-and-true picks. 5 = mostly deep cuts and wildcards.
   * Each level's `weights` override the weights above. `explore` is the
   * chance the next card is drawn from further down the ranking, up to
   * `exploreDepth` places. `deepPages` = how many random-order Scryfall
   * pages per deck mechanic to pull in as extra candidates (0 = none).
   */
  spice: {
    default: 3, // new decks start at Medium (Matt 2026-12-08)
    unsetDefault: 2, // older decks that never picked a level stay at Mild, what they had before
    deepCutRank: 3000,
    topMechanics: 3, // how many of the deck's most common mechanics to search for deep cuts
    levels: {
      1: { label: 'Plain', blurb: 'Proven picks.', explore: 0.1, exploreDepth: 25, deepPages: 0, weights: {} },
      2: { label: 'Mild', blurb: 'Proven picks, a few fresh ideas.', explore: 0.15, exploreDepth: 40, deepPages: 1,
        weights: { 'edhrec.inclusion': 1.5, 'scryfall.popularity': 0.5, mechanicOverlap: 1.5, affinity: 2, 'spice.deepcut': 0.5 } },
      3: { label: 'Medium', blurb: 'More cards built around your themes.', explore: 0.2, exploreDepth: 60, deepPages: 1,
        weights: { 'edhrec.inclusion': 0, 'scryfall.popularity': 0, 'edhrec.synergy': 2.5, mechanicOverlap: 2.5, affinity: 2.5, theme: 2.5, 'spice.deepcut': 1 } },
      4: { label: 'Hot', blurb: 'Lesser-played cards that fit your themes.', explore: 0.3, exploreDepth: 100, deepPages: 2,
        weights: { 'edhrec.inclusion': -1.5, 'scryfall.popularity': -1.5, 'edhrec.synergy': 2, mechanicOverlap: 3, affinity: 3, theme: 3, 'spice.deepcut': 2, roleGap: 2, 'userDecks.frequency': 1 } },
      5: { label: 'Flaming', blurb: 'Deep cuts and surprises.', explore: 0.45, exploreDepth: 200, deepPages: 2,
        weights: { 'edhrec.inclusion': -3, 'scryfall.popularity': -3, 'edhrec.synergy': 1.5, mechanicOverlap: 3.5, affinity: 3, theme: 3, 'spice.deepcut': 3, roleGap: 1.5, 'userDecks.frequency': 0.5, jitter: 1 } },
    } as Record<number, { label: string; blurb: string; explore: number; exploreDepth: number; deepPages: number; weights: Record<string, number> }>,
    // Scryfall query per theme: config/themes.ts (`query`).
  },

  /* ---------- Branch Off (engine/branch.ts) ---------- */
  branch: {
    adds: 4, // after this many adds it asks, once: keep swiping, switch, or go back (Matt 2026-12-31: "until it's like 3-5 adds")
    moreAdds: 10, // Keep Swiping runs this many more adds without asking, then the branch is done (Matt 2026-12-31)
    askMs: 500, // the last card flies off before it asks
    switchTo: 6, // other traits offered then
    enough: 5, // a best guess needs this many cards, else the next one is tried...
    guesses: 4, // ...up to this many
    instantFrom: 2, // with this many matches already loaded, swiping starts on them while Scryfall finds the rest
    // Which trait says most about a card, first to last (the rest follow)
    guessWhen: ['when:enters', 'when:others-enter', 'when:others-die', 'when:damage', 'when:attacks', 'when:dies', 'when:cast', 'when:turn'],
    guessDo: ['do:many', 'do:retrigger', 'do:copy', 'do:blink', 'do:recursion', 'do:remove', 'do:counterspell', 'do:draw', 'do:tutor', 'do:drain', 'do:counters', 'do:artifacts', 'do:creatures', 'do:tokens', 'do:cheaper', 'do:mana', 'do:sac', 'do:team'],
    pages: 2, // Scryfall result pages read per ask (175 cards each)
    perThing: 0.8, // when you asked for token makers, each thing a card makes is worth this much...
    maxThings: 4, // ...up to this many
    cheapMv: 3, // a card costing this much or less offers a "2 Mana or Less" chip
    leanSwipes: 20, // after a branch you added from, the main feed leans that way for this many swipes, fading out
    leanCards: 60, // how many of the cards left in the branch it leans toward
  },

  /* ---------- 🎯 "What I'm looking for" ---------- */
  lookingFor: {
    featureShare: 0.45, // similarity = this much shared features (types, keywords, roles, themes)...
    phraseShare: 0.55, // ...plus this much shared oracle-text phrases
    minToShow: 0.2, // below this a card isn't called "like your 🎯 card"
    searchesPerCard: 4, // Scryfall searches run from each 🎯 card to find more like it
    targets: 'perfect', // which vision picks count as 🎯 targets: 'perfect' (starred) picks
    otagShare: 0.5, // in similarity, how much shared Scryfall otags count (the rest is features + phrases)
    weakOtagWeight: 0.25, // a broad tag (a theme's weak otag, e.g. death-trigger) counts this much of a specific one
    otagMinWeight: 2, // tag share is out of at least this many tags, so one shared tag on a lightly tagged card isn't a match
    otagGroupSize: 8, // tags tested per lookup search (bigger = fewer searches for cards with few tags)
    maxOtagSearches: 5, // otag searches run per 🎯 card to find more like it
    // Scryfall oracle tags checked for 🎯 cards (tagger.scryfall.com). Unknown names just never match.
    otags: [
      'donate', 'threaten', 'group-hug', 'symmetrical', 'punisher',       'opponent-gains-life',       'sacrifice-outlet', 'death-trigger', 'edict', 'anthem',
      'blink', 'flicker', 'clone', 'copy-spell', 'copy-permanent', 'recursion', 'self-mill', 'mill', 'graveyard-hate',
      'wheel', 'loot', 'rummage', 'impulse-draw', 'cantrip', 'card-advantage', 'draw', 'tutor', 'discard', 'hand-disruption',
      'ramp', 'mana-rock', 'mana-dork', 'cost-reducer', 'ritual', 'untapper', 'land-destruction',
      'removal', 'board-wipe', 'counterspell', 'bounce', 'pacifism', 'burn', 'pinger', 'life-drain', 'lifegain',
      'evasion', 'extra-combat', 'extra-turn', 'protection', 'pillowfort', 'tax', 'lure', 'coin-flip',
      'enchantress', 'counters-matter', 'equipment-matters', 'theft',     ] as string[],
  },

  /* ---------- Steering: your last swipes change what comes next, right away ----------
   * Every swipe re-ranks everything after the card on screen. Recent accepts pull
   * toward their mechanics (Scryfall otags, text themes, keywords), skips push away,
   * newer swipes count more. Weight: weights.steer. Tested with tools/eval (live data).
   */
  /* ---------- Halfway check-in ----------
   * Once per deck, when about half the spell slots are filled from the swipe feed, a sheet shows what the
   * deck leans toward so far (its top themes, from the cards in it) next to the themes you chose, so you can
   * keep going, steer toward or away from a theme, or redo the direction. A nudge: one tap closes it for good.
   */
  /** Cut mode (engine/cut.ts): a deck over 100 swaps the Swipe tab for a stack of its own cards, weakest first. */
  cut: {
    on: true,
    roleKeep: 0.35, // added to a card's keep score for each role the deck is at or under its target on (cutting it opens a gap)
    starKeep: 2, // star picks (★ perfect fit) come last
    roleFit: 5, // ramp, removal, draw and the like count as at least this much Fit: they do their job in any deck
    sideFrom: 5, // a theme this many of the deck's spells share is part of its plan, even when its chip is off...
    sideFit: 5, // ...so those cards count as at least this much Fit, and the line never calls them off theme
    unreadBelow: 0.5, // share of a card's text the rules must understand before a cut line calls it weak
    sameJob: 0.25, // swaps: when the deck has enough of the new card's job, cards doing that job move up this much
    fillsGap: 0.15, // swaps: a new card that fills a role the deck is short on is worth this much more
    clearGain: 0.06, // swaps: the new card has to beat the cut by this much (0-1) to call it an upgrade
    basicKeep: -0.5, // keep score of a basic land when the deck has more lands than it needs (extra basics are the easiest cut)
    nonbasicKeep: 0.25, // nonbasic land floor (plus its play rate) when there are extra lands
    // Refine (Matt 2026-12-31): the same stack for a deck of any size, oldest cards first.
    refineFrom: 25, // offered from this many cards; before that there's no shape to judge against
    aloneFrom: 30, // spells the deck needs before a theme can count as left behind (Refine says so under the card)
    aloneUpTo: 2, // a card is left behind when at most this many other cards share any theme it's here for
    landKeep: 1.7, // added to every land when the deck isn't over its land target, so spells come up first
  },

  /**
   * Reasons to come back (Matt 2026-12-14): new cards that fit a deck, and cards you want that got cheaper.
   * Quiet pills on Home's deck rows and a "For This Deck" section on Overview (engine/returns.ts, state/returns.ts).
   */
  /** Rulebreaker commanders: pages (175 cards each) of the off-color cards only they can run, most-played first. */
  rulebreaker: { searchPages: 2 },
  returns: {
    newDays: 75, // a card counts as new for this many days after its first printing
    freshPages: 2, // Scryfall pages of new cards per deck (175 each)
    fitMin: 2, // theme points a new card needs: a chosen theme is 2 (starred 3), a theme the deck's cards lean on is 1
    deckThemeShare: 0.08, // a theme the deck's own cards lean on: at least this share of its main cards...
    deckThemeMin: 3, // ...and at least this many cards
    deckOtags: 6, // most otag themes asked about per deck (one Scryfall search)
    freshKeep: 60, // fitting new cards remembered per deck, so the queue doesn't end while more fit
    freshMax: 12, // new cards pictured on Overview at most; the sheet goes through all of them
    toCutsMs: 1200, // after the last new card, a deck over 100 moves on to its cut flow after this pause
    dropShare: 0.15, // a price drop is at least this share of the highest price seen...
    dropMin: 0.5, // ...and at least this much money (in your currency)
    dropWindowDays: 60, // the highest price is looked for this far back
    dropsMax: 8, // price drops listed per deck at most
    checkHours: 12, // a deck is checked again after this long (searches are cached for a day anyway)
    homeDecks: 6, // Home checks this many most recently changed decks, one after another, in the background
    minCards: 50, // decks with fewer main cards than this aren't checked or shown: their swipe feed is where new cards come up (Matt 2026-12-15: a 11-card deck said 12 new)
  },

  // Finish My Deck offered when picks dry up (Matt 2026-12-25, again since 2026-12-29, engine/finishOffer.ts): a sheet after a swipe.
  // After a long run of no's the feed goes back to the deck's strongest theme cards (Matt 2026-12-29, engine/dryRun.ts).
  // Skips push away from what you skipped, so a run of them used to drift toward cards with nothing to do with the deck.
  dryRun: {
    after: 10, // no's in a row (0 = off)
    cards: 5, // this many cards from your themes, taking turns, then...
    every: 10, // ...the usual feed again, until this many no's after the start; any yes or maybe ends the run
    minQuality: 6, minFit: 7.5, // what counts as a strong theme card (grades out of 10)
  },

  // Signature cards: what this commander's decks play far more than other decks do, whether or not the text says the goal's
  // words (Matt 2027-01-01, engine/signature.ts). By synergy and Quality, never by play rate.
  signature: {
    everyBySpice: { 1: 4, 2: 5, 3: 6, 4: 10, 5: 0 } as Record<number, number>, // one feed card in this many, and that share of Finish's spells (0 = none)
    minSynergy: 0.15, // EDHREC synergy from here up
    minQuality: 5, // and a decent card
    drawFrom: 5, // the feed draws among this many of the best, so decks for one commander don't all open alike
  },

  finishOffer: {
    on: true,
    max: 3, // offers per deck
    again: 60, // swipes between offers
    from: 25, // cards in the deck (commanders included), same as the Finish button (finish.swipeFrom): people run dry well before 50
    lastSwipes: 25, // looks at this many of your latest swipes...
    maxAdds: 2, // ...and offers when no more than this many were adds
  },

  halfway: {
    on: true,
    at: 0.5, // share of the spell slots (100 - commanders - land target) filled when it shows
    skipPast: 0.75, // a deck already past this share when the feed opens (an import) never gets it
    themes: 5, // deck themes shown at most
    thinBelow: 3, // a theme you chose with fewer cards than this is called out as still light
  },

  // Learning notes (Matt 2026-12-25, engine/learnNotes.ts): the swipe screen says now and then how your swipes changed the feed.
  learnNotes: {
    on: true,
    firstAfter: 6, // swipes on a deck before the first one
    every: 15, // at most one in this many swipes, and quiet this long after a "You keep picking X" prompt
    perDeck: 4, // notes per deck, ever
    seconds: 4, // how long one stays up
    pickierAt: 1.2, // a theme's learned Quality bar worth mentioning (two skips on weak cards)
    lookAhead: 10, // "More X" needs...
    minComing: 3, // ...this many X cards among the next lookAhead
    maxChars: 40, // longer than this and the note drops the card's name (it's in the reason)
  },

  // Finished-deck reveal (Matt 2026-12-14, engine/reveal.ts): once, when a build deck reaches 100 cards.
  reveal: {
    on: true,
    themes: 4, // theme chips shown
    stars: 5, // strongest cards shown
    combos: 3, // infinite combos listed
    // The game plan (engine/gamePlan.ts): a few "Engine" lines, then how it wins.
    plan: {
      minCards: 3, // a theme needs this many cards to be part of the plan
      winCards: 5, // ...and this many to be called the win when the goal doesn't name one
      minEngine: 2, maxEngine: 3, // engine lines
      sameCards: 0.7, // a theme sharing this much of its cards with a line above adds nothing new
      examples: 2, // cards named per line
      combatCreatures: 10, // creatures it takes to say it wins through combat when nothing else does
      noNote: ['attack', 'big-creatures', 'lands', 'landfall'], // goal themes never flagged as light: decks do these without theme cards
    },
    // Strongest cards: Quality + Fit (both must be good), plus EDHREC synergy, combo pieces and top-theme cards.
    synergyWeight: 3, comboBonus: 2, themeBonus: 1,
    signatureSynergy: 0.35, // EDHREC synergy at which a card reads "Signature card for X"
    fastBelow: 2.6, // avg MV under this = a fast deck
    interaction: { plentyAt: 1.1, lightBelow: 0.7 }, // interaction vs its typical count
    regularAt: 0.3, // in this share of the commander's EDHREC decks = a regular
    ownBelow: 0.05, // under this share (or not listed) = your own pick
    compareRoles: ['ramp', 'draw', 'removal', 'wipe'],
    compare: { nearCount: 1, nearShare: 0.15, nearLands: 1, nearMv: 0.25 }, // within these = On Par
  },

  steering: {
    halfLife: 3, // a swipe this many swipes ago counts half as much as the newest one
    window: 20, // swipes looked back at
    accept: 1, // right swipe
    maybe: 0.5, // up (maybe pile)
    add: 1, // manual add from search
    superLike: 2, // 🎯
    skip: -0.6, // left swipe: pushes away from that card's mechanics
    strongYes: 2, // swipe up / long-press Add ("definitely yes"): pulls like a 🎯
    strongNo: -1.8, // long-press Skip ("definitely not"): pushes away three times as hard as a skip
    rareShare: 0.02, // a mechanic on this share of the pool (or less) steers at full strength...
    commonFloor: 0.1, // ...fading as it gets common, down to this (e.g. "mentions artifacts")
    scale: 1.2, // how much pull it takes to reach full strength (smaller = sharper)
    reasonMin: 0.4, // pull from one card needed to say "Because you added X"
    // Side themes: something you keep picking that isn't in your deck goal.
    goalRelaxAt: 2.5, // net skip pull on a goal mechanic that halves its goal boost (keep skipping goal cards and the goal backs off)...
    goalRelaxFloor: 0.25, // ...down to this share of the boost
    // Goal turns: swipes pull toward one part of a goal, so the others could vanish before you ever saw them. A part of the
    // goal unseen for `after` swipes (`leadAfter` for the first thing asked for) gets one of every `every` cards. Each no it
    // has had beyond its yeses makes it wait longer.
    goalTurn: { every: 2, after: 6, leadAfter: 3 },
    sideEvery: 4, // every Nth card comes from your strongest off-goal theme (0 = off)...
    // ...but less often while you keep turning those down: every `per` off-goal no's in a row stretch the gap by another
    // sideEvery, up to `max` times it. The next off-goal yes brings it back (Matt 2026-12-29).
    sideBackoff: { per: 4, max: 3 },
    sideMinAccepts: 1, // ...once you've picked this many of its cards recently
    sideMinIdf: 0.3, // themes on more of the pool than this rarity allows don't count (e.g. "mentions artifacts")
    suggestSeconds: 8, // the "You keep picking X" line hides itself after this long (a bar shows the time left)
    suggestAgainAfter: 12, // after ✕ or a timeout, it only comes back once this many more cards of that theme are in the deck; a second ✕/timeout ends it for the deck
    suggestAt: 3, // picks of an off-goal theme before offering "Add X to your goal?"
    // Creature types steer when your picks keep sharing one (four Advisors), even if no card's text names the type.
    // A type the goal names always does. Before this only cards that care about a type ("other Elves") steered.
    tribe: {
      minPicks: 2, // recent picks of the type before it steers...
      minShare: 0.3, // ...and this share of recent picks
      commonShare: 0.5, // types that are everywhere (tuning.direction.tribe.common: Human, Wizard...) need this share
    },
    // Side themes are only ever taxonomy themes (config/themes.ts), never roles or raw tags.
    // Which part of your picks you want (engine/contrast.ts). Hydras have an {X} cost; skip a few {X} cards that
    // aren't Hydras and the feed learns it's the Hydra you're after, not the {X}. Works for any trait: creature
    // types, mechanics, themes, an {X} cost. Steers only, never hides.
    contrast: {
      on: true,
      window: 30, // swipes looked back at
      minSkips: 2, // skips that share the same part of a pick before it's learned (a "definitely not" counts alone)
      blameAt: 0.5, // once the lesson is this strong, a no on a card with only the not-enough part is blamed on fit, not quality
      pickHalfLife: 12, // a pick this many swipes ago counts half (picks fade slowly: you're still after them)
      fullAt: 0.9, // skip weight for full strength: one fresh skip that matches part of a pick nearly does it, two do
      counter: 0.6, // a pick with the not-enough trait but none of the wanted ones weakens the lesson by this much of its weight
      pull: 1.2, // cards with the trait you want get this much extra steering (before tanh, like scale)
      push: 1.2, // cards with only the not-enough trait get pushed this much
      damp: 0.8, // that trait's pull from your picks fades by this share
      relaxFloor: 0.35, // goal/vision boosts on only that trait back off down to this share
      // After you pick a card with two or more themes, the feed shows each theme in turn (evenly at first), then
      // leans toward the one you keep taking. Matt: "show equal amounts of either portion, then weight toward one".
      probe: {
        on: false, // off (Matt 2026-12-08 chose fix 1, faster learning from skips, over this split)
        length: 14, // swipes after the pick that the split lasts
        maxThemes: 3, // themes of the pick that take turns (its strongest ones)
        newThemeUnder: 3, // a normal pick starts a split when one of its themes has this many deck cards or fewer (swipe up / 🎯 always do)
        settledAt: 0.72, // once one theme has this share of the split, it's settled: steering takes over
        reach: 60, // how far down the ranked feed a probe card can come from
      },
    },
    tagPages: 1, // Scryfall pages (175 most-played) per otag when tagging the pool
    // Mechanic otags looked up for the whole pool when a deck opens, so steering can see them.
    otags: ['landfall', 'lands-matter', 'extra-land', 'land-ramp', 'sacrifice-outlet', 'free-sacrifice-outlet', 'death-trigger', 'edict',
      'synergy-sacrifice', 'synergy-token', 'anthem', 'blink', 'flicker-creature', 'clone', 'copy-spell', 'copy', 'reanimate', 'recursion',
      'self-mill', 'mill', 'wheel', 'loot', 'rummage', 'impulse-draw', 'cantrip', 'discard', 'hand-disruption', 'discard-matters', 'madness',
      'mana-rock', 'mana-dork', 'cost-reducer', 'ritual', 'untapper', 'bounce', 'pacifism', 'pinger', 'life-drain', 'lifegain', 'synergy-lifegain',
      'lifegain-matters', 'extra-combat', 'pillowfort', 'tax', 'lure', 'coin-flip', 'enchantress', 'synergy-enchantment', 'synergy-artifact',
      'synergy-equipment', 'counters-matter', 'theft', 'donate', 'threaten', 'group-hug', 'symmetrical', 'punisher', 'voting', 'cast-trigger',
      'attack-trigger', 'graveyard-hate', 'tutor', 'fog', 'board-wipe', 'counterspell', 'spot-removal'] as string[],
  },

  /* ---------- Learning from swipes ---------- */
  learning: {
    right: 1.0,
    left: -0.4,
    maybe: 0.4,
    manualAdd: 1.2,
    superLike: 3.0, // "this is what I'm looking for"
    strongYes: 3.0, // swipe up / long-press Add: adds the card and stars its mechanics like a 🎯 perfect fit
    strongNo: -1.2, // long-press Skip: blacklists the card for this deck right away and pushes its mechanics down
    swapIn: 0.8,
    swapOut: -0.5,
    deckRate: 0.15, // how fast this deck's affinity moves
    globalRate: 0.05, // how fast your cross-deck affinity moves
    globalShare: 0.4, // how much global affinity counts vs. deck affinity
    clamp: 3, // max absolute affinity per feature
    decay: 0.97, // each swipe, this deck's existing taste fades a little so early picks don't dominate
    saturateAt: 10, // once this many deck cards share a mechanic, matching it counts for less
  },

  /* ---------- Two grades per card: Quality and Fit (engine/quality.ts) ----------
   * Quality (0-10): is it a good card? Mostly what its text does for its mana and whether this deck has
   * the cards it needs (config/strength.ts, Matt 2026-12-23), with how widely it's played (EDHREC, your
   * favorite decks) as the smaller share (strength.playShare), then compared
   * with cards that do the same job (same theme or role) at about the same mana value.
   * Fit (0-10): does it do what this deck is about? Its themes against your goal, vision and the
   * themes you keep picking: a real payoff or engine scores high, a passing mention low.
   * The score needs both: every positive "want" signal (goal, vision, steering, role gap...) is
   * multiplied by a quality gate, and positive popularity signals by a fit gate. So a bad card can't
   * ride a theme to the top, and a good card can't ride popularity past your themes (it still comes
   * in through role slots: roleGap, the balance slot, Finish). Starting guesses, to calibrate live.
   */
  quality: {
    on: true, // false = old additive scoring (the eval harness compares both)
    // Absolute popularity from Scryfall's EDHREC rank: a logistic curve on log10(rank).
    rankMid: 6000, // rank that reads as 50% (a decent, playable card)...
    rankSlope: 3, // ...how sharply it falls off around there (rank 1,000 ≈ 0.9, 20,000 ≈ 0.17)
    noRank: 0.4, // no EDHREC rank at all (brand-new card): unknown, a bit below middling
    inclusionFull: 0.35, // in this share of this commander's decks = full marks (square-root curve below that)
    themeInclusionFull: 0.3, // same for the matching EDHREC theme page
    favoriteFull: 0.5, // same for your favorite decks
    // Compared with peers: cards in the pool that share a job (a defining theme, a role, a tribe it cares
    // about) within mvWindow mana. Percentile of merit among them, best job counts.
    relativeShare: 0.35, // Quality = 10 × ((1 - relativeShare) × merit + relativeShare × percentile)
    mvWindow: 1,
    minPeers: 6, // fewer peers than this: no comparison (percentile = its own popularity)
    gameChangerMin: 8, // a Game Changer is at least this good
    // The bar Quality must clear before the "want" signals count in full. Lower spice = pickier.
    barBySpice: { 1: 5, 2: 4.25, 3: 3.75, 4: 3.25, 5: 3 } as Record<number, number>,
    gateWidth: 0.9, // softness of the bar (Quality points); about ±2 widths from full to floor
    gateFloor: 0.08, // a card far below the bar keeps this share of its want signals
    // Fit gate on popularity: an off-theme popular card keeps this share of its popularity score.
    fit: {
      payoff: 1, // the theme is one of the card's defining themes, from a Scryfall tag or keyword, or 2+ text rules
      leans: 0.8, // defining theme from one text rule
      touches: 0.45, // has the theme, but it's not what the card is about
      once: 0.25, // a one-shot mention of a repeating mechanic
      tribeCares: 1, // its text cares about your tribe (a lord, a tribal payoff)
      tribeBody: 0.55, // just is one of your tribe
      tag: 0.8, // a Scryfall tag or keyword in your vision that isn't a taxonomy theme
      enabler: 0.75, // makes one of your themes happen (themeBalance enablers: an extra land drop for landfall)
      secondHit: 0.2, // each further theme of yours it hits adds this (up to 1)
      themePage: 0.5, // on the matching EDHREC theme page: at least this (plus its inclusion there)
      synergyFrom: 0.2, // EDHREC synergy with your commander at or above this counts as fit...
      synergyBase: 0.4, // ...at least this plus the synergy
      affinityActiveAt: 1, // a theme you've picked enough (deck taste this high) counts as one of your themes
      bar: 3.5, // Fit the popularity gate centers on
      gateWidth: 1.2,
      gateFloor: 0.35,
      // What your recent picks pull toward (signals in score.ts TASTE_SIGNALS) counts by Fit too (Matt 2026-12-29: cards on
      // none of the deck's themes were 39% of spells shown and got 89% no's). An off-theme card keeps `early` of that pull in
      // a new deck, so a side theme can start, down to `late` once the deck has `by` cards. A theme you keep picking becomes
      // one of the deck's themes (affinityActiveAt), and off-goal slots (steering.sideEvery) are untouched.
      taste: { early: 0.7, late: 0.3, by: 40 },
    },
    // Swipe learning blames the weaker grade.
    learning: {
      goodQuality: 6, // a no on a card at least this good that's on theme is a mild "not this theme right now"
      onTheme: 5, // Fit at or above this = on one of your themes
      qualityNoThemeShare: 0.1, // a no blamed on quality pushes the card's themes down only this much (of a normal no)
      softNoThemeShare: 0.5, // a no on a good, on-theme card: half a push (a few in a row and the theme does drop)
      raise: 0.6, // a no blamed on quality raises the Quality bar for the card's themes by this...
      strongRaise: 1.2, // ...or this for "definitely not"
      lower: 0.35, // accepting a card under its bar lowers the bar for its themes by this
      maxRaise: 3, // learned bar change per theme stays within [-maxLower, +maxRaise]
      maxLower: 1.5,
    },
    signpostWeight: 1.5, // signpost rounds: (merit - 0.5) × this, so a theme's flag-bearer is a good card
  },

  /* ---------- Payoffs vs enablers, per theme (engine/themeBalance.ts) ----------
   * Many themes need two kinds of cards: payoffs that reward the thing happening (landfall triggers,
   * death triggers, magecraft) and enablers that make it happen (extra land drops, fetching lands,
   * sacrifice outlets, cheap spells). For your active themes (goal, vision, and themes your own cards show: fromDeck), the deck's count of each
   * is compared with `ratio` (enablers per payoff). When one side runs short, its cards get a boost
   * (weights.themeBalance, gated by Quality like any theme signal) and a "Why this card" line.
   * You can also ask for one side ("More Enablers" / "More Payoffs") from a card's details or the
   * Stats tab: that side gets the full boost (manualNeed) until you set it back to Balanced.
   * A card can be both (Ancient Greenwarden). Patterns are case-insensitive regex on rules text.
   */
  themeBalance: {
    minCards: 4, // theme cards in the deck before the balance is judged
    slack: 0.25, // a side within this share of its target isn't short
    manualNeed: 1, // boost (0-1) for the side you asked for
    // Themes the deck's own cards show, even when you never picked them as a direction (an imported list, Finish,
    // search adds): a theme that's defining for at least `min` of your spells, and `share` of them, counts as one of
    // your themes, so its cards fit and its short side (sac outlets for a pile of death triggers) gets surfaced.
    // At most `max` such themes, most cards first. Broad themes (Creature Spells) never count; themes you turned off stay off.
    fromDeck: { min: 5, share: 0.12, max: 3 },
    themes: {
      landfall: {
        ratio: 1,
        lands: true, // fetch lands and bounce lands are landfall enablers too (Lands feed)
        payoff: { otags: ['landfall'], text: ['\\blandfall\\b', 'whenever (?:a|one or more) lands? (?:you control )?enters?', 'for each land you control', 'number of lands you control', 'lands? entering the battlefield causes'] },
        enabler: { otags: ['extra-land', 'land-ramp', 'fetchland', 'land-recursion'], text: ['play (?:an|two|\\w+) additional lands?', 'play (?:lands|land cards) from (?:your graveyard|the top)', 'search your library for [^.]*\\blands?\\b[^.]*onto the battlefield', 'search your library for an? (?:basic )?(?:plains|island|swamp|mountain|forest)[^.]*onto the battlefield', 'put (?:up to )?(?:a|an|one|two|three|x|that) [^.]*land cards? [^.]*onto the battlefield', 'return (?:up to \\w+ )?(?:target )?land cards? from your graveyard to the battlefield', 'sacrifice an?(?: \\w+)? land', 'return a land you control to its owner', 'return (?:a|an untapped) land you control to its owner\'s hand', 'you may put a land card from your hand onto the battlefield'] },
      },
      tokens: {
        ratio: 2,
        payoff: { otags: ['token-doubler'], text: ['creature tokens? you control (?:get|have)', 'tokens? you control get', 'whenever (?:you create|one or more) [^.]*tokens?', 'for each (?:creature )?token you control', 'creates? twice that many', 'that many [^.]*tokens are created instead', 'tokens? that\'s a copy of (?:each|that creature)', 'creatures you control get \\+'] },
        enabler: { otags: [], text: ['create (?:a|an|one|two|three|four|five|x|that many|\\d+|a number of)[^.]*creature tokens?', '\\bpopulate\\b'] },
      },
      // Death triggers (Blood Artist, Zulaport Cutthroat) need things to die: sac outlets and fodder (creature tokens).
      // A lone Scryfall death-trigger tag only counts when the card really is Aristocrats ("when this dies" isn't).
      aristocrats: {
        ratio: 1.5,
        payoff: { otags: ['death-trigger'], text: ['whenever (?:a|another|one or more) (?:other )?(?:nontoken )?creatures? (?:you control )?(?:dies|die)', 'whenever a creature dies', 'whenever [^.]*another creature (?:you control )?dies', 'whenever [^.]* or another creature (?:you control )?dies', 'whenever [^.]*\\banother creature\\b[^.]*\\b(?:dies|die)\\b', 'whenever (?:you sacrifice|a player sacrifices) (?:a|another) creature'] },
        enabler: { otags: ['sacrifice-outlet', 'free-sacrifice-outlet'], text: ['sacrifice (?:another|a|an|x|two) (?:other )?(?:nontoken )?(?:creature|artifact|permanent)s?(?:[^.]*)?:', 'as an additional cost to cast this spell, sacrifice a creature', 'create (?:a|an|one|two|three|four|five|x|that many|\\d+|a number of)[^.]*creature tokens?', '\\bexploit\\b', '\\bcasualty\\b'] },
      },
      sacrifice: {
        ratio: 1.5,
        payoff: { otags: ['death-trigger', 'aristocrats'], text: ['whenever (?:another |a )?(?:nontoken )?creature (?:you control )?dies', 'whenever (?:you sacrifice|a player sacrifices)', 'whenever one or more (?:other )?creatures (?:you control )?die'] },
        enabler: { otags: ['sacrifice-outlet', 'free-sacrifice-outlet'], text: ['sacrifice (?:another|a|an|x|two) (?:creature|artifact|permanent)s?(?:[^.]*)?:', 'as an additional cost to cast this spell, sacrifice a creature'] },
      },
      spells: {
        ratio: 3,
        payoff: { otags: ['synergy-instant', 'synergy-sorcery'], text: ['whenever you cast (?:or copy )?an instant or sorcery', 'whenever you cast an? (?:instant|sorcery)', '\\bmagecraft\\b', 'whenever you cast a noncreature spell', 'for each instant (?:and|or) sorcery'] },
        enabler: { types: '\\b(?:Instant|Sorcery)\\b', otags: [], text: [] },
      },
      enchantments: {
        ratio: 2.5,
        payoff: { otags: ['enchantress'], text: ['whenever you cast an? (?:aura|enchantment)', 'whenever an? (?:other )?enchantment (?:you control )?enters', '\\bconstellation\\b', 'for each enchantment you control'] },
        enabler: { types: '\\bEnchantment\\b', otags: [], text: [] },
      },
      artifacts: {
        ratio: 2.5,
        payoff: { otags: ['synergy-artifact'], text: ['whenever (?:an|another|one or more) (?:nontoken )?artifacts? (?:you control )?enters?', 'for each artifact you control', 'artifacts? you control (?:get|have)', 'whenever you cast an artifact'] },
        enabler: { types: '\\bArtifact\\b', otags: [], text: ['create (?:a|an|one|two|three|x)[^.]*(?:treasure|clue|food|blood|map|powerstone|thopter|servo)'] },
      },
      lifegain: {
        ratio: 1.5,
        payoff: { otags: ['lifegain-matters'], text: ['whenever you gain life', 'if you would gain life', 'for each 1 life you gained', 'life you gained this turn', 'if you gained (?:\\d+ or more )?life this turn'] },
        enabler: { otags: ['lifegain', 'lifelink-granter'], text: ['you gain \\d+ life', 'you gain life equal', 'gain \\d+ life', 'have lifelink'] },
      },
      counters: {
        ratio: 1.5,
        payoff: { otags: ['counter-doubler'], text: ['for each \\+1/\\+1 counter', 'with (?:a|one or more) \\+1/\\+1 counters? on (?:it|them)', '\\+1/\\+1 counters? would be put', 'double the number of [^.]*counters', 'whenever (?:you put )?one or more \\+1/\\+1 counters'] },
        enabler: { otags: [], text: ['put (?:a|an|one|two|three|x|that many|\\d+) \\+1/\\+1 counters? on (?:target|each|another|up to)', '\\bproliferate\\b', 'enters? with (?:an? )?(?:additional )?\\+1/\\+1 counter[^.]*(?:on (?:each|target)|for each)'] },
      },
      graveyard: {
        ratio: 1,
        payoff: { otags: ['reanimate', 'recursion'], text: ['from your graveyard to (?:the battlefield|your hand)', 'cards? in your graveyard', 'cast [^.]*from your graveyard', 'play [^.]*from your graveyard'] },
        enabler: { otags: ['self-mill'], text: ['mill (?:a|one|two|three|four|five|x|\\d+) cards?', 'put the top [^.]* cards? of your library into your graveyard', 'discard (?:a|two|three|x|that many|any number of) cards?(?:[^.]*then draw| ,|\\.)', '\\bsurveil\\b', '\\bdredge\\b'] },
      },
    } as Record<string, { ratio: number; lands?: boolean; payoff: { otags: string[]; text: string[]; types?: string }; enabler: { otags: string[]; text: string[]; types?: string } }>,
  },

  /* ---------- Roles ----------
   * Each role is detected from Scryfall oracle tags (otags) first, then
   * oracle-text patterns as a fallback. `target` is the default count
   * used until you import favorite decks (then your average is used).
   */
  /* ---------- Reliable vs conditional (Matt 2026-12-08) ----------
   * Two kinds of Ramp, Removal and Card Draw: reliable counts as 1, conditional as `conditional` (half),
   * in Stats, role targets, Finish and the feeds (engine/reliable.ts). Board wipes keep the full-wipe rule.
   */
  reliability: {
    roles: ['ramp', 'removal', 'draw'],
    conditional: 0.5,
    fixedFrom: 5, // fixed damage or -N/-N below this (Lightning Bolt) is conditional removal; Dismember's -5 is reliable
  },

  /* ---------- Deck page ---------- */
  deckPage: {
    priceBands: [1, 5, 20], // price groups and filters: under 1, 1 to 5, 5 to 20, 20 and up (in the chosen currency)
  },

  /* ---------- Unconditional board wipes (Matt 2026-12-01) ----------
   * A deck wants at least one wipe that destroys or exiles every creature, with no exceptions for
   * flying, toughness and the like (roles.ts unconditionalWipe). Conditional wipes (Whiptongue Hydra,
   * damage sweepers) still count as board wipes, they just don't cover this one. A nudge, never forced:
   * with none in the deck, unconditional wipes rank higher in the feed (weights.cleanWipe, phased in
   * like other staples), Finish treats the wipe role as short and its pick round leads with one,
   * and Stats says so.
   */
  wipes: {
    unconditionalMin: 1,
    noteFrom: 60, // deck size before the Overview note shows
    note: 'No board wipe that clears every creature yet',
  },

  roles: [
    { key: 'ramp', label: 'Ramp', otags: ['ramp'], target: 10,
      patterns: ['add \\{[wubrgc]', 'search your library for (a|up to \\w+) (basic )?lands?', 'add (one|two|three) mana', 'put (a|that) land card onto the battlefield',
        'twice as much (?:of that )?mana', 'tapped for mana, [^.]*adds? (?:an )?additional', 'adds? (?:one )?additional (?:mana|\\{)'] }, // mana doublers (Mana Reflection, Mirari's Wake)
    // excludeOtags: Scryfall tags are hierarchical, so a parent tag pulls in
    // children we don't want counted (otag:tutor includes land tutors like
    // Cultivate and Path to Exile; otag:card-advantage includes recursion;
    // otag:draw includes one-shot cantrips like Opt or Pentarch Ward).
    { key: 'draw', label: 'Card Draw', otags: ['draw', 'impulse-draw'], excludeOtags: ['cantrip'], target: 10,
      patterns: ['draw (a|two|three|\\w+) cards?', 'draws? \\w+ additional cards?', 'draws? cards? equal', 'exile the top .* you may play'] },
    { key: 'removal', label: 'Removal', otags: ['spot-removal', 'removal'], excludeOtags: ['board-wipe', 'sweeper'], target: 8,
      patterns: ['destroy target', 'exile target (creature|artifact|enchantment|permanent|nonland)', 'deals? \\d+ damage to (any )?target', 'return target .* to its owner\'s hand'] },
    // Mass Interaction (Matt 2026-12-12: one role, not two): board wipes (creature sweepers) plus everything else
    // that answers the whole table at once: fogs, Propaganda-style attack taxes, edicts for each opponent, and
    // sweepers that only hit artifacts or enchantments (Fade from History, Vandalblast's overload).
    // Key stays 'wipe' so saved decks, goal words (role:wipe) and the full-wipe rule (tuning.wipes) keep working.
    { key: 'wipe', label: 'Mass Interaction', otags: ['board-wipe', 'sweeper', 'fog'], target: 4,
      patterns: ['destroy all', 'exile all (creatures|nonland|permanents)', 'all creatures get [-−](\\d|x)', 'creatures your opponents control get [-−]', 'damage to each creature', 'return all (creatures|nonland permanents)', 'each creature deals? .* damage',
        'prevent all combat damage', "creatures can't attack you", "can't attack you or (?:a )?planeswalkers? you control unless", '(?:destroy|exile) all (?:artifacts|enchantments|noncreature)', 'each opponent sacrifices (?:a|an|one) (?:creature|nonland)'] },
    // Graveyard hate (Matt 2026-11-29): every deck should have 1, separate from mass interaction.
    { key: 'gyhate', label: 'Graveyard Hate', otags: ['graveyard-hate'], target: 1,
      patterns: ['exile (?:all cards from )?(?:all|each opponent\'s|target player\'s|each player\'s) graveyards?', 'exile all graveyards', 'exile (?:up to \\w+ )?target cards? from (?:a|an opponent\'s|any) graveyard', "cards in graveyards can't", 'if a card would be put into an opponent\'s graveyard'] },
    { key: 'tutor', label: 'Tutors', otags: ['tutor'], excludeOtags: ['tutor-land'], target: 2,
      patterns: ['search your library for an? (card|creature|artifact|enchantment|instant|sorcery|aura|equipment|planeswalker|legendary)'] },
    // `colors`: the role only has a target when the deck has one of these colors. Outside them the
    // role is hidden on Stats and never chased (no target in Finish, staple rounds or feed scoring).
    { key: 'counter', label: 'Counterspells', otags: ['counterspell'], target: 2, colors: ['U'],
      patterns: ['counter target'] },
    // Protection (Matt 2026-11-29): Finish aims for 1; pick as many more as you like.
    { key: 'protection', label: 'Protection', otags: ['protects-permanent', 'hexproof-granter', 'indestructible-granter'], target: 1,
      patterns: ['gains? (hexproof|indestructible|shroud)', 'phase out', 'protection from'] },
    { key: 'recursion', label: 'Recursion', otags: ['recursion', 'reanimate'], target: 3,
      patterns: ['return target .* from your graveyard', 'from your graveyard to (the battlefield|your hand)'] },
  ],

  /* How many Scryfall result pages (175 cards each) to load per role
   * when building the role index for a color identity. */
  roleIndexPages: 2,

  /* ---------- Deck shape defaults (used before you import favorite decks) ---------- */
  defaults: {
    lands: 38, // see lands.target, which is what the targets use
    // Target count of nonland cards at each mana value. Index = MV (6 means 6+).
    curve: [1, 11, 14, 13, 9, 6, 7],
  },

  /* ---------- Lands ---------- */
  lands: {
    mdfcLandValue: 1, // a spell // land double-faced card counts as this much of a land (Matt 2026-12-12: a full land, was 0.5)
    // Land target for every deck (Matt: 38, counting MDFCs and other land sources toward it).
    // Favorite Decks don't change it. Only a very low curve goes lower: once a deck has `lowCurveMinSpells`
    // spells, each `lowCurveStep` of average mana value under `lowCurveBelow` drops one land, down to `minTarget` (Matt: 36 is the low end).
    target: 38,
    lowCurveBelow: 2.4,
    lowCurveStep: 0.2,
    lowCurveMinSpells: 30,
    minTarget: 36,
    // The lines above are only the suggestion: a target you pick on a deck (deck.landTarget) can be anything in this range.
    pick: { min: 0, max: 99 },
    // Land quality (Matt 2026-12-04: "good lands should still surface, spice should just adjust the variety").
    // Lands rank on how widely they're played (EDHREC inclusion for this commander, or overall EDHREC rank),
    // the same at every spice level, so fetches, shocks and other staple duals stay on top. Spice's popularity
    // and deep-cut weights don't apply to lands. qualityWeight: how much that counts in a land's score.
    qualityWeight: 4,
    // Spice only changes variety: this share of land cards (Lands tab and land slots in the main feed) comes from
    // a little deeper in the land ranking (past the top few, up to varietyDepth) instead of the very best one.
    varietyBySpice: { 1: 0, 2: 0.1, 3: 0.2, 4: 0.3, 5: 0.4 } as Record<number, number>,
    varietyDepth: 30,
    // Lands tab: this share of cards is a spell // land card (best-ranked first), when one is around.
    mdfcTabShare: 0.25,
    // Auto-cut a basic (Matt 2026-12-07): adding a nonbasic land or MDFC to a deck already at its land target
    // takes one basic out (Lands tab, main feed, search adds). Pip weighted: the basic whose color has the most
    // sources over its pip-share target goes; colors you cast keep finish.basics.minEach. Undo puts it back.
    autoCutBasics: { on: true, noteMs: 2600 },
    // Untapped lands (Matt 2026-12-08): once the deck has a bunch of lands that enter tapped, lands that come in
    // untapped rank higher and always-tapped ones lower (Lands tab, main-feed land slots, Finish). Tapped lands are
    // counted from engine/tapped.ts: always tapped (triomes, gain lands, bounce lands) = 1, sometimes tapped
    // (check, fast, slow, shock "pay 2 life" lands) = maybeCounts, so they read as mostly untapped. The lean grows
    // from 0 at startAt tapped lands to full at fullAt; weight is its size in a land's score (landQuality is 4),
    // pickWeight its size when Finish and land slots pick among the top lands (positions score 1..0).
    untapped: { on: true, startAt: 3, fullAt: 8, maybeCounts: 0.25, weight: 1.5, pickWeight: 0.5 },
  },

  /* ---------- Lands in the main swipe feed ----------
   * Lands live in their own Lands feed, but once the deck is past `startAt` cards (Matt: "past 45/50") the
   * main feed starts mixing in nonbasic lands and spell // land MDFCs, more and more as it fills. The chance
   * a card is a land grows from `startShare` at `startAt` cards to `endShare` at `fullAt`, and never goes over
   * the share of open slots that still need to be lands (land target minus lands you have, MDFCs count as 1).
   * Land slots stop once nonbasics reach `maxNonbasic` of the land target (the rest is left for basics);
   * decks about lands (landfall, lands matter) get `themedMaxNonbasic` instead. A land slot is an MDFC
   * `mdfcShare` of the time, if a good one (in the top `mdfcDepth` of the spell ranking) is around; otherwise
   * the best nonbasic land, nudged toward colors you're short on (finish.fixing), sampled from the top `topN`.
   * Colors, budget, bracket and skips apply like any other card.
   */
  landFeed: {
    startAt: 45,
    fullAt: 85,
    startShare: 0.12,
    endShare: 0.6,
    maxNonbasic: { mono: 0.45, multi: 0.75 } as { mono: number; multi: number },
    themedMaxNonbasic: 0.9,
    themedFeatures: ['otag:landfall', 'otag:lands-matter', 'otag:extra-land', 'theme:landfall', 'kw:landfall'],
    mdfcShare: 0.35,
    mdfcDepth: 120,
    mdfcMinFit: 4, // a spell // land card needs at least this Fit (0-10) to take a land slot (no themes yet = always fits)
    // Spell // land cards (Matt 2026-12-08: "show more" of them): a bonus in their score as spells (weights scale,
    // curveFit is 1), and they can take a land slot before spells are full too (they're spells first).
    // The Lands tab shows one about lands.mdfcTabShare of the time when a decent one is around.
    mdfcBonus: 1,
    topN: 4,
    // Before spells fill every non-land slot (Matt 2026-12-01: "only highly synergistic lands before the 63 playable mark"),
    // a land slot only takes a land with Fit at least this (0-1: landfall payoffs, theme lands, EDHREC synergy 0.35+),
    // at most this share of the feed. Generic lands wait for the Lands tab; spell // land cards can still take the slot mdfcShare of the time.
    onThemeFit: 0.75,
    onThemeShare: 0.15,
    // Once spells fill up, the swipe screen moves you to the Lands tab once (with a short note). Off = false.
    autoSwitch: true,
    // Nudge on the swipe screen once your spells fill every slot that isn't for lands (Matt: around 62-63 nonland cards):
    // the open slots left are no more than the lands still needed. Off = false.
    alert: true,
  },

  /* ---------- Maybe cards near the end (Matt 2026-12-08) ----------
   * Once `slotsLeft` or fewer spell (nonland) slots are open, the main swipe feed starts mixing in cards from the
   * deck's Maybe pile, about `share` of the time (rolled per swipe position, so Undo lands on the same answer).
   * Best-scoring Maybe cards come first. Each Maybe card comes back once: right adds it, Maybe leaves it in the pile,
   * left leaves it there too, marked as passed (only the Deck tab takes cards out of the pile). Build decks only (not Upgrade or Cut mode).
   * Colors, budget, concept and companion rules still apply. Off = slotsLeft 0.
   */
  maybeFeed: {
    slotsLeft: 10,
    share: 0.4,
    // A card you just sent to the Maybe pile waits this many history steps before it can come back.
    rest: 20,
  },

  /* ---------- Cards from the list the commander came from (Matt 2026-12-26) ----------
   * Pick a commander from one of your lists and that list's other cards that fit come up about `share` of the time
   * (rolled per deck and swipe position, so Undo lands on the same answer), after the first `after` swipes, best-scoring
   * first, until each has been shown once.
   * Its lands wait for the Lands tab. engine/listFeed.ts. Off = 0.
   */
  listFeed: { share: 0.2, after: 2 },

  /* ---------- Stats tab ---------- */
  /* ---------- Overview: the deck's front page ---------- */
  overview: {
    roles: ['ramp', 'draw', 'removal', 'wipe'], // the counts shown there; Stats has the rest
    notes: 3, // Worth a Look lines before Show More
    cards: 6, // the deck's key cards shown under The Plan
  },

  analytics: {
    stackLabelFrom: 0.13, // curve split by type: a color block at least this share of the chart height shows its count
    // Roles that count as interaction (a card in several counts once).
    interaction: ['removal', 'wipe', 'counter'],
    roleLight: 0.7, // count / target below this shows as "Light" (target pro-rated while the deck is unfinished)
    neverLight: ['tutor'], // roles never marked Light (roles outside the deck's colors are hidden entirely)
    flagsFrom: 30, // deck size before Stats shows Light / Missing flags, so a new deck doesn't look broken (Matt 2026-12-12)
    roleHeavy: 1.4, // above this shows as "Heavy"
    // Color sources: each color should have at least its share of pips times your
    // total sources, and never fewer than this many once it has pips.
    minSources: 8,
    sourcesLowBelow: 0.85, // sources / wanted below this reads as "Low"
    rockSourceValue: 0.5, // a mana rock or dork counts as this much of a source
    themes: 6, // top themes shown
    themeMinCards: 3, // a theme needs this many cards to show
  },

  /* ---------- Your Style: what your finished decks have in common (engine/style.ts) ----------
   * Typical counts are starting guesses, to calibrate on real decks. */
  style: {
    decks: 3, // finished decks it takes to unlock (Matt 2026-12-25)
    minDecks: 2, // a habit, theme or card has to show in at least this many decks
    agree: 0.6, // ...and this share of them has to lean the same way
    share: 0.3, minDiff: 1.5, // a count stands out this far from typical (whichever is more)
    lands: 2, mv: 0.45, bracket: 0.75, spice: 1, // the same for lands, average mana value, bracket and spice
    typicalMv: 3.05,
    mdfcs: 2,
    // Roles whose target is only a floor for Finish: most decks run more.
    typicalRoles: { protection: 3, gyhate: 2 } as Record<string, number>,
    types: { Creature: 28, Instant: 10, Sorcery: 8, Artifact: 10, Enchantment: 7, Planeswalker: 1 } as Record<string, number>,
    bigFrom: 5, cheapTo: 2, // mana values that count as the cards behind expensive or cheap spells
    behind: 6, // cards shown behind a habit
    odd: { far: 2, lead: 1.25 }, // the odd deck out: one count this many stand-out steps off the others, and this much further off overall than the next
    traits: 6, // habits listed
    headline: 3, // ...and named in the headline
    themesPerDeck: 3, // a deck's top themes that count
    themes: 5, regulars: 8, // shown
    missingOk: 3, // cards of a deck that may fail to load before that deck is left out for now
    tagWaitMs: 5000, // show the page after this even if card tags are still loading; the counts settle when they land
    stapleRank: 100, // cards in EDHREC's top this many are in everyone's decks, so never "yours"
  },

  /* ---------- Opening hand odds on Stats (engine/openingHand.ts) ---------- */
  openingHand: {
    from: 90, // deck size (with commanders) before the odds show; a half-built deck's odds mean nothing
    goodLands: [2, 4], // lands in the opening seven that count as a comfortable hand
    turns: [2, 3, 4, 5], // turns shown under On Curve (few decks want a one-drop every game)
    maxTurn: 10, // commanders costing more than this get no "on turn N" row
    deals: 5000, // hands dealt; more is smoother but slower (5,000 is good to about 1 point)
    seed: 20261224, // fixed, so the same deck always shows the same odds
  },

  /* ---------- Guided mode checks (settings.guided, on by default; Matt 2026-11-29) ----------
   * With Guided mode on, Stats shows these checks, the Overview shows deck notes, and once the deck has
   * `fromSpells` spells the feed and Finish give cards that fix a failed check `weights.checkGap`.
   * Off: no checks, no notes, no nudges. Nothing is ever blocked either way. Patterns are matched on spell text.
   */
  checks: {
    fromSpells: 30,
    list: [
      { key: 'winCon', label: 'Win Conditions', want: 3, hint: 'Cards that can end the game from a typical board',
        patterns: ['you win the game', 'each opponent loses (?:\\d+|x|that much|half)', 'loses life equal to', 'damage equal to [^.]* to each opponent',
          'creatures you control get \\+\\w+/\\+\\w+ and gain trample', 'additional combat phase', 'double (?:the )?damage', 'deals? double', 'infect',
          'each opponent mills', 'poison counters?'] },
      { key: 'exileAnswer', label: 'Answers to Indestructible', want: 1, hint: 'Exile, edicts, -X/-X or tuck effects',
        patterns: ['exile (?:another )?target (?:creature|permanent|nonland|artifact|enchantment|planeswalker)', '(?:each opponent|target player|target opponent) sacrifices', 'exile all (?:creatures|nonland|permanents)',
          'gets? [-−](?:\\d|x)/[-−](?:\\d|x)', "into (?:its|their) owner's library", 'shuffles? (?:it|that permanent) into (?:its|their) (?:owner\'s )?library', 'on (?:the )?(?:top|bottom) of (?:its|their) owner\'s library'] },
      { key: 'landAnswer', label: 'Answers to Lands', want: 1, hint: 'Something that can hit a problem land',
        patterns: ['(?:destroy|exile) target (?:nonbasic )?land', '(?:destroy|exile) target permanent', 'target (?:artifact|creature|enchantment)?(?:, )?(?:or )?land', 'target nonbasic land', 'destroy target (?:artifact, )?(?:enchantment, )?or land'] },
      { key: 'gyhate', label: 'Graveyard Hate', want: 1, hint: 'Every deck should have at least one', role: 'gyhate', patterns: [] as string[] },
    ] as { key: string; label: string; want: number; hint: string; role?: string; patterns: string[] }[],
  },

  /* ---------- Deck notes on the overview ("light on draw") ---------- */
  notes: {
    lightBelow: 0.7, // count / target below this = "light"
    heavyAbove: 1.4, // count / target above this = "heavy"
    curveHeavyBy: 3, // a mana value bucket this many over target = "heavy on N-drops"
  },

  /* ---------- Prices and budget caps (engine/budget.ts) ---------- */
  budget: {
    eurPerUsd: 0.92, // only for cards missing a price in your currency (shown with ≈)
    // Deck cap (Matt 2026-11-27). Basics count as free.
    reservePerSlot: 0.75, // kept back per open nonland slot when there's plenty...
    reserveTightShare: 0.8, // ...on small budgets, this share of an even split of what's left...
    reserveFloor: 0.1, // ...but at least this (bulk commons), and never more than the even split itself
    landBuyShare: 0.45, // share of the lands still missing expected to be nonbasics you pay for (same as finish.nonbasicShareMulti): a land's price is weighed against what's left split over those too
    ceilingShare: 0.15, // Matt: no single card over this share of the money left (2027-01-01; was of the whole budget) in feeds/Finish/Upgrade ($15 on a fresh $100, $4.50 with $30 left; commanders exempt); your own per-card cap wins; search adds still allowed
    ceilingEvenShares: 1, // ...but never under this many even shares of what's left, so the last half dozen slots can still spend it (2 let a $4.68 card through on $50 with 10 slots to go)
    paceFreeShares: 2, // pacing: cards up to this many even per-slot shares are never pushed down
    paceFullAhead: 0.25, // pacing is at full strength when spend share runs this far ahead of fill share...
    paceFullShares: 8, // ...for cards this many even shares or pricier
    priceyEvenShares: 4, // swipe price tag turns orange above this many even shares (same bar as nearBudget), or when pacing pushes it down
    trackAheadBy: 0.1, // budget tracker says "running ahead" when spend share leads deck-built share by this much
    trackRoomBy: 0.2, // ...and "plenty of room" when it trails by this much
    priceMaxAgeDays: 7, // cached cards are fetched again after this, so prices stay current
    priceWaitMs: 4000, // budget decks: new cards with no price wait this long for one before they can be offered
    lowPriceBatch: 20, // names per cheapest-printing lookup (Scryfall search, prefer:usd-low)
  },

  /* ---------- Swap stack ---------- */
  swap: {
    mvRange: 1, // replacement mana value within +/- this
    priceFactor: 1.5, // replacement price at most this x the original...
    priceSlack: 2, // ...plus this many dollars
    size: 12, // cards in the stack
  },

  /* ---------- "How did it play?": games you log (engine/games.ts) ---------- */
  games: {
    step: 0.34, // how much one game pushes a lean (weights.gameLean); three games in a row reach the full weight
    noteLength: 200,
    notesShown: 3, // Stats > Game Nights: latest notes
    findCards: 24, // Find Cards: how many come up
    leanGames: 10, // only the latest games with marked cards steer suggestions
    slowFrom: 5, // "Too Slow" says something about other cards only from this mana value; below it, just about that card
    deadKeep: 0.12, // Cut mode: each game a card felt dead takes this off its keep score; each game it carried adds it (up to maxMarks)
    maxMarks: 3,
    keep: 200, // games kept per deck (the record counts these)
    logShown: 5, // the list of games: how many before Show All
    statRows: 4, // Stats > Game Nights: cards per list
    pips: 8, // ...and the latest games drawn as marks
  },

  /* ---------- Cards you keep saying no to, across decks (engine/rejected.ts) ---------- */
  rejected: {
    on: true,
    minDecks: 2, // skipped in this many different decks before it counts (one deck's no is about that deck)
    maxSteps: 4, // each extra deck adds a step of weights.rejected, up to this many (-1.5 at 2 decks ... -6 at 5+)
    pickForgives: 2, // each later pick (yes swipe or add) takes this many decks off its count
    maxCards: 3000, // cards remembered; the least recently touched drop off first
  },

  /* ---------- Card pictures ---------- */
  // Scryfall's image host sometimes stalls (Matt 2026-12-12). A picture still not in after slowMs shows the card's
  // text instead, then is re-checked every probeEveryMs (up to probeTries times) and swaps back in once it loads.
  images: {
    slowMs: 6000,
    probeEveryMs: 15000,
    probeTries: 20,
  },

  /** Tokens a deck makes (data/tokens.ts): how long a card's token list is kept before asking Scryfall again. */
  tokens: { maxAgeDays: 30 },

  /* ---------- Version history (engine/versions.ts) ---------- */
  versions: {
    foldMs: 30 * 60_000, // card changes within 30 minutes of the last one fold into the same version (a swipe session = one entry)
    keep: 80, // oldest versions drop off past this many
  },

  /* ---------- Feed ---------- */
  feed: {
    howMany: { picks: [1, 5, 10, 15, 20] }, // many-copies card (Relentless Rats) on top of a swipe feed: count strip under it; Add puts in that many
    longPressMs: 450, // hold Add or Skip this long for "definitely yes" / "definitely not" (swipe up is also definitely yes)
    cardHold: { ringMs: 200, openMs: 685, slack: 10, stay: 16 }, // hold the swipe card to save it to a list: ring shows, lists bubble out (ms; 5% slower since Matt 2026-12-25); px of movement that makes it a swipe; px within which lifting keeps the menu open
    resurfaceAfter: 100, // a card you skipped can come back once after this many swipes; skip it again and it's gone for this deck
    resurfaceEvery: 10, // cards coming back (skipped or passed signposts) are spread out: at most 1 in any run of this many cards (Matt 2026-12-08)
    lookahead: 3, // images to preload
    fastStartCards: 75, // a new deck's first cards: this many of the commander page's best go in the pool ahead of the other searches, so swiping starts while the rest loads (engine/fastStart.ts; 75 = one Scryfall lookup)
    buffer: 1, // cards locked in behind the one on screen, picked and image-decoded ahead so the next card shows instantly (1-2; more = steering is felt later)
    rerankDelayMs: 60, // after a swipe, wait this long (so the next card paints first) before re-ranking the pool in the background
    rerankSliceMs: 6, // ...in slices this long, handing the screen back in between so a drag never stutters
    rerankPatienceMs: 1500, // out of date this long (prices and tags still arriving after a deck opens), a newer change no longer restarts the re-rank: it finishes first (ui/rerank.ts)
    reasonsTop: 80, // the top N of a ranked feed get their "why" text (the rest are scored without it, for speed)
    narrowFillBelow: 20, // a card-type or role feed (opened from Stats) with fewer cards left than this searches Scryfall for more of that kind
    narrowFillPages: 4, // ...looking through at most this many result pages at a time (the first ones are often all in the pool already)
    refillBelow: 40, // fetch more candidates when unseen pool drops below this
    explore: 0.1, // chance the next card is drawn from further down the ranking (spice levels override)
    exploreDepth: 25,
    // Variety
    sampleTopN: 6, // otherwise pick randomly among the top N, weighted by score...
    temperature: 0.8, // ...higher = flatter odds among those N, 0 = always the #1 card
    recentWindow: 6, // compare each candidate with the last N cards you were shown
    recentSimilarity: 0.45, // overlap (0-1) with a recent card above which it's "too similar"
    jitterReshuffleEvery: 8, // re-roll the random tiebreak every N swipes
    // With no deck goal there's nothing to steer by early on, so lean on what
    // the sources know about this commander instead of random pulled-in cards.
    noGoal: { synergyBoost: 1.5, unbackedUpToSpice: 3 },
  },

  /* ---------- Commander Brackets (1-5) ----------
   * Wizards' update of 2026-12-14 (config/gameChangers.ts has the source). A card is flagged if
   * adding it would push the deck past these limits. Infinity = no limit. Tutors have no limit of
   * their own any more (the strong ones are Game Changers). "No intent to take multiple extra
   * turns" at 1-3 reads as one extra-turn card at most. `turns` = about how many turns a game
   * goes before you'd expect to lose (shown as a guide).
   */
  brackets: {
    1: { label: 'Exhibition', turns: 9, gameChangers: 0, fastManaGameChangers: 0, massLandDenial: false, extraTurns: 1, twoCardCombos: false, tutors: Infinity },
    2: { label: 'Battlecruiser', turns: 8, gameChangers: 0, fastManaGameChangers: 0, massLandDenial: false, extraTurns: 1, twoCardCombos: false, tutors: Infinity },
    3: { label: 'Clash', turns: 7, gameChangers: 3, fastManaGameChangers: 0, massLandDenial: false, extraTurns: 1, twoCardCombos: false, tutors: Infinity },
    4: { label: 'High-Power', turns: 5, gameChangers: 6, fastManaGameChangers: 3, massLandDenial: false, extraTurns: Infinity, twoCardCombos: true, tutors: Infinity },
    5: { label: 'Unlimited', gameChangers: Infinity, fastManaGameChangers: Infinity, massLandDenial: true, extraTurns: Infinity, twoCardCombos: true, tutors: Infinity },
  } as Record<number, BracketRule>,
  /* ---------- Bracket 1 concept ----------
   * At bracket 1 the goal box becomes "What's the idea behind this deck?": a flavor, story or art
   * style, plus optional self-imposed rules (no rares, one set...). The idea steers scoring
   * (weights.concept); rules limit the pool, since you chose them. See engine/concept.ts.
   */
  concept: {
    wordsForFull: 1, // a card matching this many words of the idea counts as a full fit
    maxWords: 4, // Scryfall searches per idea (one per word)
    searchPages: 2,
    cheapUsd: 1, // "Under $1" rule (in your currency: Under €1 when prices are in euros)
    roundBoost: 4, // signpost rounds: boost for cards that fit the idea
    // Finish at bracket 1: fill roles with on-concept cards even if they're a bit weaker.
    finish: { stapleCap: 0.15, swapSpice: 5, roundsThemeFit: 2.5 },
  },

  /* ---------- Bracket power: source and favor what each bracket wants ----------
   * Brackets also steer picks (on top of the flags above). Each card gets power tags
   * (engine/power.ts): Game Changer, fast mana, efficient tutor, free spell, cheap
   * interaction, and clunky (6+ mana). Per bracket, each tag adds `tags[tag]` score
   * (negative = pushed down, never hidden). Theme and synergy still lead: these sit
   * below goal (5) and vision (2.5-6) weights. Starting guesses, to calibrate.
   */
  bracketPower: {
    levels: {
      // Bracket 1 pushes power way down. Tutors that find the deck's own theme (an Elf tutor in elves) are exempt (onThemeTutors).
      1: { tags: { gameChanger: -6, fastMana: -3, tutor: -4, freeSpell: -3, cheapInteraction: 0, clunky: 0 } },
      2: { tags: { gameChanger: -3, fastMana: -1, tutor: -1, freeSpell: -1, cheapInteraction: 0.25, clunky: 0 } },
      3: { tags: { gameChanger: 1, fastMana: 0.5, tutor: 0.25, freeSpell: 0.25, cheapInteraction: 0.5, clunky: -0.25 } },
      // 4 High-Power (new 2026-12-14): strong but capped (6 Game Changers, 3 of them fast mana). 5 Unlimited = old 4 + cEDH.
      4: { tags: { gameChanger: 2, fastMana: 2.5, tutor: 2, freeSpell: 1.5, cheapInteraction: 1.25, clunky: -0.75 } },
      5: { tags: { gameChanger: 3.5, fastMana: 4.5, tutor: 4, freeSpell: 3.5, cheapInteraction: 2, clunky: -1.75 } },
    } as Record<number, { tags: Record<string, number> }>,
    maxBoost: 5, // total boost cap per card (a free, fast Game Changer tutor doesn't run away)
    fastManaMv: 1, // fast mana: nonland mana source at or under this mana value (plus 2-mana sources that make 2+ mana)
    tutorMv: 2, // full tutor credit at or under this mana value; tutorMv+1 gets 60%, more gets 30%
    cheapMv: 2, // cheap interaction: removal or counterspell at or under this mana value
    clunkyMv: 6, // clunky: nonland at or over this mana value
    // From this bracket, power cards (any positive tag) don't count toward the spice staple cap and
    // aren't swapped out for on-theme alternatives: an optimized deck wants its Sol Ring and Demonic Tutor.
    capExemptFrom: 4,
    onThemeTutorsUpTo: 2, // at brackets up to this, a tutor that fetches the deck's theme isn't pushed down
    // From this bracket, power cards phase in sooner: their early "vegetable" hold-back is multiplied by this.
    // Theme cards still lead the first picks at every bracket.
    phaseRelief: { 4: 0.6, 5: 0.35 } as Record<number, number>,
    // Tutor limits by bracket (phasing): early/late penalties and how many tutors before more are pushed down.
    tutors: {
      4: { early: -8, late: 0, cap: 6 },
      5: { early: -5, late: 0, cap: 99 },
    } as Record<number, { early: number; late: number; cap: number }>,
    // Finish pick rounds: score per point of bracket power (popularity counts 2).
    roundsWeight: 0.5,
    // Sourcing: extra Scryfall searches (most-played first) so the pool holds what the bracket wants.
    // Listed searches run at and above their bracket. Pages of 175 cards.
    searches: [
      { from: 3, query: 'is:gamechanger', pages: 1 },
      { from: 4, query: 'mv<=1 o:/add \\{/ -t:land', pages: 1 },
      { from: 4, query: 'mv=2 (o:"add {C}{C}" OR o:"add two mana" OR o:"add three mana") -t:land', pages: 1 },
      { from: 4, query: 'otag:tutor -otag:tutor-land mv<=3', pages: 1 },
      { from: 4, query: '(o:"rather than pay this spell\'s mana cost" OR o:"cast this spell without paying its mana cost")', pages: 1 },
      { from: 5, query: '(otag:counterspell OR otag:spot-removal) mv<=2', pages: 1 },
    ],
  },
  bracketOtags: { massLandDenial: ['mass-land-denial'], extraTurn: ['extra-turn'] },
  bracketPatterns: {
    massLandDenial: ['destroy all lands', 'destroy all (?:[a-z]+, )*(?:[a-z]+,? )?and lands', 'each player sacrifices .* lands', 'lands don\'t untap', 'return all lands', 'exile all lands', 'destroy all nonbasic lands'],
    extraTurn: ['take an extra turn', 'takes an extra turn'],
  },

  // Mass land denial (Commander Brackets: cards that destroy, exile, bounce or
  // keep tapped many lands per player). A flag must be confirmed by the card's
  // own text; loyalty abilities costing −6 or more (ultimates) don't count.
  bracketMld: {
    ignoreUltimatesFrom: 6,
    confirm: [
      '(destroy|exile|return) all (?:[a-z]+, )*(?:[a-z]+ )?(?:and )?(?:non[a-z]+ )?lands',
      '(each|that) player (sacrifices|destroys) .*lands?',
      'sacrifices? (?:all|half|x|two|three|four|five) .*lands',
      "lands? (?:don't|doesn't|do not) untap",
      'lands? (?:players|opponents) control (?:don.t untap|are|become)',
      'each land (?:is|becomes|loses)',
      'nonbasic lands are mountains',
      'destroy .*(?:all|each) .*lands?',
      'tap all lands',
      "can't untap more than (?:one|two) lands?",
    ],
  },

  /* ---------- Upgrade mode: weight overrides per goal ---------- */
  upgrade: {
    cutOptions: 4, // other cards offered as the cut for each suggested add
    minGain: 1, // Power up: the add must score at least this much higher than the cut
    budgetMaxShare: 0.8, // Cut cost: the add must cost at most this share of the cut (and have a known price)
  },
  /**
   * Upgrade Focus (Matt 2026-12-17): an imported deck starts on Best Swaps, no goal asked up front.
   * The Focus pill on the Upgrade tab switches it; `blurb` is its line in the popover.
   */
  upgradeGoals: {
    // Default: first fix roles Stats calls light (an add for that role, cutting from a heavy role or the weakest card),
    // then clear upgrades that fit the deck's own themes (read from the list on import).
    best: { label: 'Best Swaps', blurb: 'Fixes what Stats flags, then better cards for your themes', weights: { cardQuality: 4, 'edhrec.inclusion': 1, 'edhrec.synergy': 2.5, vision: 3, visionPerfect: 6, theme: 3, affinity: 1 }, cutBias: 'weakest' },
    powerUp: { label: 'Stronger', blurb: 'More played, stronger cards', weights: { cardQuality: 6, 'edhrec.inclusion': 1.5, 'scryfall.popularity': 0.5, curveFit: 1.5, bracketPower: 1.5 }, cutBias: 'weakest' },
    powerDown: { label: 'Lower Power', blurb: 'Swaps the strongest cards for gentler ones', weights: { cardQuality: -2, 'edhrec.inclusion': -0.5, 'scryfall.popularity': -0.5, 'edhrec.synergy': 2.5, bracketPower: 0 }, cutBias: 'strongest' },
    budget: { label: 'Cheaper', blurb: 'Same jobs for less money', weights: { nearBudget: -4 }, cutBias: 'priciest' },
    theme: { label: 'More On Theme', blurb: 'Swaps off-theme cards for on-theme ones', weights: { theme: 5, 'edhrec.theme': 4, affinity: 0.5 }, cutBias: 'offTheme' },
    // Free text ("more removal", "lean into sacrifice"...): parsed like the deck goal, steers via vision features.
    custom: { label: 'Something Else', blurb: 'Type what should change', weights: { vision: 5, visionPerfect: 6, theme: 3, mechanicOverlap: 1.5, 'edhrec.synergy': 1.5 }, cutBias: 'offGoal' },
  } as Record<string, { label: string; weights: Record<string, number>; cutBias: string; blurb?: string }>,

  /* ---------- Network ---------- */
  /** New Deck's commander picker (src/data/popular.ts). */
  picker: {
    popular: 6, // popular commanders shown before you type, from EDHREC's most built this week
    // Used when EDHREC can't be reached (and to top up its list): long-time favorites across the colors.
    fallback: ['Atraxa, Praetors\' Voice', 'Edgar Markov', 'The Ur-Dragon', 'Krenko, Mob Boss', 'Meren of Clan Nel Toth', 'Yuriko, the Tiger\'s Shadow',
      'Talrand, Sky Summoner', 'Lathril, Blade of the Elves', 'Miirym, Sentinel Wyrm'],
  },
  network: {
    scryfallDelayMs: 100, // Scryfall asks for 50-100ms between requests (start to start)
    scryfallLimitedGapMs: 550, // card searches and collection lookups: Scryfall allows 2 a second (500ms); a little slack. Going over blocks everything for 30s
    scryfallConcurrency: 3, // Scryfall requests open at once (starts are still paced above); replies take 1-2s, so overlapping them is most of the speed
    searchStaleDays: 30, // a saved Scryfall search answers at once for up to this long (fresh for a day; older than that, it's asked again in the background)
    retryAfterCapMs: 10_000, // longest wait honored from a 429's Retry-After before trying again
    retries: 3, // retries for a Scryfall request that comes back busy (429) or broken (5xx)
    retryBaseMs: 800, // first retry waits this long, then doubles (or Scryfall's Retry-After)
    timeoutMs: 15_000, // a request that hasn't answered by then is dropped and retried (stalled phone connections otherwise hang for minutes)
    cacheTimeoutMs: 4_000, // the on-device card cache (IndexedDB) counts as a miss if it hasn't answered by then
    loadTimeoutMs: 45_000, // opening a deck stops showing the loader after this long and offers Retry (the load keeps going)
    stuckAfterMs: 20_000, // any other loader (screens, signposts, profiles) offers Retry after this long (ui/Loader.tsx)
    bootStuckMs: 10_000, // the app's first "Loading…" offers Reload after this long (saved decks are never touched)
    // Our own copy of EDHREC pages and Scryfall searches (supabase/functions/card-cache): used only when the
    // site itself fails, so a slow or down source never leaves the feed empty. '' turns it off.
    serverCache: 'https://dedbpjqrmpbtzoggmtdp.supabase.co/functions/v1/card-cache',
    serverCacheTimeoutMs: 12_000,
    // Moxfield blocks browser requests. Put a CORS proxy prefix here to
    // enable Moxfield link import (see proxy/worker.js), e.g.
    // 'https://your-worker.workers.dev/?url='. Pasting text always works.
    corsProxy: 'https://jolly-wave-86e5.mcstead11.workers.dev/?url=', // your Cloudflare worker (proxy/worker.js); overridable in Profile > Advanced
  },
  /** In-app bug reports and ideas (Profile > Send Feedback). They become GitHub issues via the worker's /feedback route. engine/feedback.ts */
  feedback: {
    url: 'https://jolly-wave-86e5.mcstead11.workers.dev/feedback', // proxy/worker.js handleFeedback; GET says whether it's set up
    maxLength: 4000, // characters (the worker checks the same)
    maxPictures: 3,
    pictureMaxSide: 1600, // px: pictures are shrunk to this long edge and re-saved as JPEG before sending
    pictureQuality: 0.82,
    pictureMaxBytes: 1_100_000, // after shrinking; the worker allows up to 1.5 MB each
    trail: 4, // recent screens sent along ("deck/swipe > home > profile")
    errors: 3, // recent error messages sent along
  },
  /** Error reporting to Supabase (engine/errorLog.ts): admin-only insights.errors views. */
  errorLog: {
    perSession: 25, // most problems sent from one page load (each distinct one once)
    maxMessage: 300, // characters (the table checks the same)
    batchMs: 5_000, // wait to send a few together
  },
  /** Collection links (Profile > Collection). engine/collectionImport.ts */
  collectionImport: {
    moxfieldPageSize: 100, // rows per Moxfield page (what Moxfield's own page asks for)
    archidektPageSize: 100, // Archidekt may ignore this and send its own page size; we follow its "next" links
    maxPages: 400, // safety stop: ~40k distinct cards on Moxfield
    pageDelayMs: 250, // pause between pages so big collections don't get rate-limited
  },
  /** Whole-profile import (Upgrade or Finish > Import a Whole Profile). engine/profileImport.ts */
  profileImport: {
    pageSize: 100, // decks per list page
    maxPages: 10, // safety stop: the newest 1,000 decks
    pageDelayMs: 300, // pause between list pages
    deckDelayMs: 600, // pause between deck imports so neither site gets hammered
  },
  /** Your own rules for every deck (Profile > My Rules, engine/rules.ts and state/rules.ts). */
  rules: {
    refreshDays: 7, // how old a rule's saved card list gets before it's fetched again (new sets)
    maxCards: 8000, // widest card list a rule may keep on the device
    nameRun: 4, // pieces between commas and "and" tried together as one card name
    maxNames: 60, // card names looked up while reading one rule
    preview: 10, // cards shown before a rule is saved
    deckNames: 3, // your decks named under a rule for some decks
    roundLean: 2, // Show More / Less in the direction rounds
    commanderRolls: 5, // Challenge rolls again up to this often when a rule rules the commander out
  },
  /** Admin-only steering log on the swipe screen (engine/steerLog.ts); off for everyone, per device. */
  steerLog: {
    keep: 300, // entries kept on this device (all decks)
    signals: 6, // signals / taste changes / pulls listed per entry
    top: 5, // cards listed in "Top of the feed now"
    fewLeft: 80, // under this many cards left to show, the log says so
    minChange: 0.02, // smallest taste change worth listing (each swipe fades every taste a little)
    unlockTaps: 7, // taps on Profile's version line to turn admin tools on or off
  },
};

export interface BracketRule {
  label: string;
  /** About how many turns before you'd expect to lose (no guide at 5). */
  turns?: number;
  gameChangers: number;
  /** Permanent Fast Mana Game Changers (Mox Opal, Ancient Tomb...), counted inside gameChangers too. */
  fastManaGameChangers: number;
  massLandDenial: boolean;
  extraTurns: number;
  twoCardCombos: boolean;
  tutors: number;
}

export type RoleKey = (typeof tuning.roles)[number]['key'];
export type Tuning = typeof tuning;
