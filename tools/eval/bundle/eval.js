const tuning = {
  /* ---------- Scoring weights ----------
   * A card's score = sum(signal * weight). Signals are roughly 0..1
   * (synergy can be -1..1). Source signals are named "<source>.<signal>".
   */
  weights: {
    // Source signals (produced by modules in src/sources)
    "edhrec.synergy": 2,
    "edhrec.inclusion": 3,
    "edhrec.theme": 1.5,
    // card appears on an EDHREC theme page matching your theme notes
    "edhrec.budget": 1,
    // card appears on the commander's EDHREC budget page (only when a budget is set)
    "scryfall.popularity": 1,
    // derived from Scryfall's edhrec_rank
    "spellbook.combo": 1.5,
    // completes a combo with cards already in the deck
    "userDecks.frequency": 2,
    // share of your favorite decks that run it
    "history.picked": 1,
    // you picked it in other decks
    // Engine signals (computed in src/engine/score.ts)
    roleGap: 3,
    // fills a role that's below its target
    curveFit: 1,
    // its mana value bucket is below the target curve
    curveOver: -1,
    // its mana value bucket is already over target
    affinity: 1.5,
    // learned from your swipes (this deck + global)
    theme: 2,
    // matches words in your theme notes
    owned: 1.5,
    // only when the collection toggle is on
    nearBudget: -2,
    // price close to the remaining deck budget
    noRole: -0.3,
    // card fills none of the tracked roles
    vision: 2.5,
    // matches the deck vision from the direction rounds
    goal: 5,
    // matches a mechanic from "What do you want this deck to do?" (fades as the deck fills with them; tuning.goal.feed)
    goalAvoid: -4,
    // has a mechanic the goal says no to ("no sacrifice", "stop their recursion")
    visionPerfect: 6,
    // matches a starred (perfect fit) theme
    comboOff: -8,
    // completes a 2-3 card infinite and the deck's combo setting is Off
    comboSeek: 4,
    // completes a 2-3 card infinite and the setting is Seek
    recentSimilar: -2.5,
    // very similar to a card you just saw (same type, mechanic, mana value)
    steer: 6,
    // pull from your last few swipes toward their mechanics, away from skipped ones (see steering below)
    mechanicOverlap: 0.75,
    // shares creature types, keywords or mechanics with cards you've picked
    lookingFor: 7,
    // resembles a card you marked 🎯 (features + oracle phrases); see lookingFor below
    "lookingFor.found": 0.5,
    // found by a text search built from a 🎯 card
    "lookingFor.otag": 3,
    // shares a Scryfall otag with a 🎯 card (found by an otag search)
    "spice.deepcut": 0,
    // rarely played (EDHREC rank past spice.deepCutRank); raised by spice levels
    jitter: 0.25,
    // random exploration so the feed doesn't get stale
    extraCounter: -1.5,
    // not a control deck and it already has its counterspells: lean toward removal instead
    unbacked: -2
    // no goal set: no source vouches for the card and it fits nothing you picked (see feed.noGoal)
  },
  /* ---------- Feed phasing: unique cards first, "vegetables" later ----------
   * The main feed opens with cards that make the deck unique (synergy,
   * theme, combos). Generic staples (ramp, draw, removal...) with low
   * synergy are held back, then phase in once you've picked enough core
   * cards. Staples that synergize with your picks are allowed early.
   */
  phasing: {
    stapleRoles: ["ramp", "draw", "removal", "wipe", "counter", "protection", "tutor"],
    ubiquitousRank: 300,
    // EDHREC rank at or below this = played in nearly every deck of its colors (staple whatever its role)
    ubiquitousInclusion: 0.4,
    // ...or in this share of this commander's decks with no synergy
    tutorPenalty: -14,
    // tutors (not land fetches) are held back like ubiquitous staples early...
    tutorLatePenalty: -2,
    // ...still sit well behind other cards later...
    tutorCap: 3,
    // ...and once the deck has this many tutors, more are pushed way down
    ubiquitousPenalty: -14,
    // early score for those: held back almost entirely until the deck has a theme base
    synergyCutoff: 0.15,
    // EDHREC synergy at or above this = synergistic, not a vegetable
    coreUntil: 25,
    // core (non-staple) picks before staples start appearing
    rampUp: 15,
    // over this many more core picks, staples phase fully in
    earlyPenalty: -6,
    // score for a generic staple at phase 0 (scaled down to 0 as it phases in)
    latePenalty: -0.75,
    // generic staples still sit slightly behind synergistic ones later
    applyInRoleFeeds: false
    // Roles tab feeds ignore phasing
  },
  /* ---------- Deck direction (rounds after picking the commander) ----------
   * Round 1 shows deliberately different directions; later rounds build on
   * your picks and keep `contrastPerRound` card(s) that go somewhere else.
   * Picks aren't added to the deck; their mechanics steer the feed.
   */
  direction: {
    rounds: 3,
    // signpost rounds; pick as many of each round's cards as fit (or none)
    skipWeight: 1,
    // a skipped round counts against each shown card's mechanics this much
    passedWeight: 0.3,
    // the cards you didn't pick in a round you did pick from count a little against too
    rejectPenalty: 1.5,
    // how hard later rounds steer away from rejected mechanics
    cardsPerRound: 3,
    openRounds: 2,
    // the first rounds show 3 different, not-yet-seen directions even after a pick...
    contrastPerRound: 1,
    // ...then each round builds on your picks plus this many new direction(s)
    diversity: 2.5,
    // how hard round 1 pushes the options apart
    buildDiversity: 0.5,
    // how different the build-on options are from each other in later rounds
    visionFeatures: 6,
    // mechanic chips inferred from your picks
    secondaryThemeWeight: 0.5,
    // a pick's lesser themes (beyond its 2-3 defining ones) count this much toward the chips
    themeOptions: 8,
    // theme chips offered on the deck vision screen (near-duplicates merged)
    themesOn: 2,
    // how many of the strongest start selected; the rest start greyed out
    themesOnMax: 3,
    // ...up to this many when the next one is nearly as strong
    extraThemeAt: 0.75,
    // "nearly as strong": at least this share of the top theme's weight
    goalThemeWeight: 3,
    // a theme your goal names first counts like this many picks (later ones less)
    seedCount: 3,
    // each vision mechanic counts like this many picked cards for mechanic overlap
    superLikeFeatures: 4,
    // most mechanics a super-like adds to the vision
    perfectMultiplier: 2.5,
    // a perfect-fit pick counts this many times a normal pick (chips, overlap, later rounds)
    poolSize: 300,
    // how many top candidates the rounds draw from
    // Keyword abilities that are deck directions. Any other keyword (Compleated, Ward, Flash...) is never a theme chip or signpost label.
    keywordThemes: [
      "landfall",
      "proliferate",
      "infect",
      "toxic",
      "poisonous",
      "storm",
      "cascade",
      "mill",
      "convoke",
      "delirium",
      "flashback",
      "madness",
      "cycling",
      "ninjutsu",
      "populate",
      "amass",
      "morph",
      "foretell",
      "mutate",
      "exploit",
      "dredge",
      "affinity",
      "improvise",
      "prowess",
      "magecraft",
      "constellation",
      "heroic",
      "raid",
      "threshold",
      "escape",
      "unearth",
      "persist",
      "undying",
      "myriad",
      "goad",
      "venture into the dungeon",
      "initiative",
      "monarch",
      "connive",
      "discover",
      "explore",
      "surveil",
      "blitz",
      "casualty",
      "encore",
      "eternalize",
      "embalm",
      "adapt",
      "evolve",
      "outlast",
      "training",
      "backup",
      "squad",
      "party",
      "energy",
      "devotion",
      "treasure",
      "investigate",
      "food",
      "learn",
      "crew",
      "equip",
      "reconfigure",
      "aftermath",
      "suspend",
      "rebound",
      "retrace",
      "jump-start"
    ],
    minClusterSize: 3,
    // a mechanic needs this many cards in that pool to count as a direction (one per option, never repeated across rounds)
    roundNoise: 0.8
    // randomness in each round so the same commander doesn't always get the same options
  },
  /* ---------- "What do you want this deck to do?" ----------
   * Phrases in your answer map to mechanics (same keys as theme chips).
   * Creature types are matched automatically ("elves" -> elf cards).
   * `chips` are the quick picks shown under the question.
   */
  goal: {
    // The goal pulls its own candidates: Scryfall searches for each goal mechanic in your colors.
    feed: {
      searchPages: 2,
      // pages (175 cards each, most-played first) per goal mechanic
      maxMechanics: 6,
      // goal mechanics searched (a plan with several steps gets one or two per step)
      fadeFrom: 20,
      // goal cards in the deck before the goal boost starts fading...
      fadeTo: 45,
      // ...down to fadeFloor by this many
      fadeFloor: 0.35
    },
    // Quick chips: real Commander archetypes. Each inserts its label into the goal text, which goal.otags/keywords map to mechanics
    // (a test checks every chip finds at least one otag). The goal step ranks them by fit with your commander and pool.
    chips: [
      "Tokens",
      "Aristocrats",
      "+1/+1 Counters",
      "Landfall",
      "Spellslinger",
      "Artifacts",
      "Enchantress",
      "Voltron",
      "Reanimator",
      "Blink & ETB",
      "Lifegain & Drain",
      "Theft",
      "Group Hug",
      "Donate",
      "Wheels",
      "Mill",
      "Self-Mill",
      "Stax",
      "Extra Combats",
      "Ramp Into Big Creatures",
      "Clones",
      "Goad",
      "Pillowfort",
      "Superfriends",
      "Vehicles"
    ],
    chipsShown: 10,
    // chips visible before "More"
    chipCommanderWeight: 25,
    // a chip the commander's own text fits counts as this many pool cards
    keywords: {
      removal: ["role:removal"],
      "kill spell": ["role:removal"],
      interaction: ["role:removal", "role:counter"],
      "more ramp": ["role:ramp"],
      "mana rocks": ["role:ramp"],
      "card draw": ["role:draw"],
      "more cards": ["role:draw"],
      "board wipe": ["role:wipe"],
      wipes: ["role:wipe"],
      wrath: ["role:wipe"],
      counterspell: ["role:counter"],
      tutor: ["role:tutor"],
      protection: ["role:protection"],
      token: ["theme:tokens"],
      "go wide": ["theme:tokens", "theme:attack"],
      wide: ["theme:tokens"],
      steal: ["theme:theft"],
      theft: ["theme:theft"],
      "opponents' stuff": ["theme:theft"],
      control: ["role:removal", "role:counter"],
      big: ["theme:big-creatures", "theme:big"],
      huge: ["theme:big-creatures"],
      ramp: ["theme:big-creatures", "theme:landfall"],
      graveyard: ["theme:graveyard"],
      recursion: ["theme:graveyard"],
      reanimat: ["theme:reanimator", "theme:graveyard"],
      grind: ["role:draw"],
      voltron: ["theme:voltron"],
      equipment: ["theme:equipment", "theme:voltron"],
      aura: ["theme:voltron", "theme:enchantments"],
      spell: ["theme:spells"],
      storm: ["theme:spells", "theme:copy"],
      copy: ["theme:copy"],
      drain: ["theme:drain", "theme:lifegain"],
      lifegain: ["theme:lifegain"],
      life: ["theme:lifegain"],
      burn: ["theme:burn"],
      damage: ["theme:burn"],
      lock: ["theme:stax"],
      stax: ["theme:stax"],
      tax: ["theme:stax"],
      mill: ["theme:mill"],
      blink: ["theme:blink"],
      flicker: ["theme:blink"],
      etb: ["theme:blink", "theme:creature-etb"],
      bounce: ["theme:bounce"],
      animate: ["theme:animate"],
      "into creatures": ["theme:animate"],
      "become creatures": ["theme:animate"],
      "turn them into": ["theme:animate"],
      "swing out": ["theme:overrun", "theme:attack"],
      swing: ["theme:attack"],
      "alpha strike": ["theme:overrun"],
      "attack with everything": ["theme:overrun"],
      overrun: ["theme:overrun"],
      pump: ["theme:overrun"],
      "artifact token": ["theme:artifact-tokens"],
      treasure: ["theme:artifact-tokens"],
      clue: ["theme:artifact-tokens"],
      food: ["theme:artifact-tokens"],
      "x spell": ["theme:big"],
      stomp: ["theme:big-creatures"],
      "huge creature": ["theme:big-creatures"],
      "big creature": ["theme:big-creatures"],
      toughness: ["theme:toughness"],
      defender: ["theme:toughness"],
      "one hit": ["theme:voltron"],
      "one shot": ["theme:voltron"],
      "beat them": ["theme:attack"],
      "+1/+1 counter": ["theme:counters"],
      "counters on": ["theme:counters"],
      "flood the board": ["theme:tokens"],
      "board of": ["theme:tokens"],
      army: ["theme:tokens"],
      "make them huge": ["theme:overrun"],
      "make them bigger": ["theme:overrun"],
      "giant spell": ["theme:big"],
      "huge spell": ["theme:big"],
      "big spell": ["theme:big"],
      cheat: ["theme:cheat"],
      "into play": ["theme:cheat"],
      "attack each other": ["theme:goad", "kw:goad"],
      "fight each other": ["theme:goad", "kw:goad"],
      goad: ["theme:goad", "kw:goad"],
      "commander damage": ["theme:voltron"],
      "+1/+1": ["theme:counters"],
      landfall: ["theme:landfall"],
      lands: ["theme:landfall"],
      superfriends: ["theme:superfriends"],
      planeswalker: ["theme:superfriends"],
      vehicle: ["theme:vehicles"],
      crew: ["theme:vehicles"],
      auras: ["theme:auras"],
      historic: ["theme:historic"],
      legendar: ["theme:historic"],
      sacrifice: ["theme:sacrifice"],
      aristocrat: ["theme:sacrifice"],
      artifact: ["theme:artifacts"],
      enchantment: ["theme:enchantments"],
      discard: ["theme:discard"],
      wheel: ["theme:discard"],
      flying: ["theme:flying"],
      fliers: ["theme:flying"],
      attack: ["theme:attack"],
      combat: ["theme:attack"],
      dragon: ["sub:dragon"],
      politic: ["theme:politics"],
      group: ["theme:group-hug"],
      "extra turn": ["theme:extra-turns"],
      "extra combat": ["theme:extra-combat"],
      infect: ["theme:poison"],
      poison: ["theme:poison"],
      toxic: ["theme:poison"],
      clone: ["theme:clones"],
      pillow: ["theme:pillowfort"],
      donat: ["theme:gifts"],
      monarch: ["theme:politics"],
      vote: ["theme:politics"],
      ninja: ["theme:ninjutsu"],
      saga: ["theme:sagas"],
      "from exile": ["theme:exile-cast"],
      coin: ["theme:chaos"],
      chaos: ["theme:chaos"],
      cycling: ["theme:cycling"],
      morph: ["theme:face-down"],
      "face down": ["theme:face-down"]
    },
    // Ways people say things -> the words the phrase lists below know. Rewritten before matching
    // (whole words; longest first). Typos within one letter of a known word are fixed first.
    synonyms: {
      creatures: ["dudes", "guys", "critters", "beaters", "bodies", "minions", "monsters", "beasties"],
      "big creatures": ["fatties", "fatty", "fat creatures", "beefy creatures", "stompy creatures", "stompy", "titans", "eldrazi", "dinosaurs", "huge creatures", "massive creatures", "giant creatures", "large creatures"],
      "big spell": ["x spells", "x spell", "bombs", "bomb", "huge finisher", "big finisher", "giant spell", "huge spells", "big spells", "15 drop", "10 drop", "high cmc", "expensive spells", "expensive stuff"],
      graveyard: ["yard", "gy", "bin", "graveyards", "grave", "discard pile", "the dead"],
      sacrifice: ["sac", "sacc", "sacs", "sacing", "saccing", "sacking", "kill my own", "feed them to", "feed my creatures to", "trade in", "trade my creatures in"],
      "go wide": ["swarm", "horde", "wide board", "flood the field", "fill the board", "flood the board", "lots of creatures", "tons of creatures", "a million creatures"],
      tokens: ["1/1s", "1/1", "servos", "thopters", "spirits tokens", "token makers", "token generation"],
      pump: ["buff", "buffs", "boost", "make them all huge", "make them huge", "make them bigger", "anthems", "team pump", "mass pump"],
      attack: ["smash face", "beatdown", "beat down", "combat damage", "hit them", "run people over", "go face", "aggro", "swing for", "hit hard"],
      "mana dork": ["mana elves", "mana dorks", "dorks", "elfball", "mana creatures"],
      ramp: ["big mana", "lots of mana", "huge mana", "tons of mana", "mana ramp", "accelerate", "acceleration", "ramping"],
      flying: ["flyers", "flyer", "fliers", "flier", "fly over", "in the air", "air force", "skies"],
      evasion: ["evasive", "unblockable creatures", "cant be blocked"],
      drain: ["lose life", "loses life", "bleed", "life loss", "drain them", "siphon"],
      punish: ["hurt them", "hurts them", "that hurt", "make them pay", "tax them for"],
      give: ["give away", "hand my opponents", "hand them", "dump on", "saddle them with", "give them"],
      steal: ["nick", "yoink", "snatch", "pilfer", "take control", "control magic", "take their", "swipe their"],
      etb: ["enters the battlefield", "enter the battlefield", "enters-the-battlefield", "enter abilities", "enter triggers", "etbs", "etb triggers", "when they enter"],
      blink: ["exile and return", "exiling and returning", "bounce and replay", "flickering", "flickers"],
      mill: ["deck out", "deck them", "deck everyone", "deck people", "empty library", "empty their library", "library is empty", "mill out", "milling"],
      "self-mill": ["mill myself", "fill the yard", "fill my yard", "fill my graveyard", "fill graveyard", "self mill", "selfmill", "stock the graveyard", "dump cards in my graveyard"],
      "+1/+1 counter": ["plus one counters", "+1 counters", "p1p1", "proliferate", "proliferating"],
      lifegain: ["gain life", "life gain", "gaining life", "soul sisters", "lifelink"],
      "extra land": ["extra lands", "lands a turn", "lands per turn", "more lands", "additional lands", "multiple lands"],
      landfall: ["land drops", "fetch lands", "fetchlands", "fetches", "lands entering"],
      voltron: ["commander damage", "commander dmg", "suit up", "suited up", "one big creature", "one giant creature", "single big threat"],
      equipment: ["swords", "equip", "equipped", "gear"],
      wheel: ["draw seven", "draw 7", "new hands", "refill hands", "refill everyones hand", "refill their hands", "wheels", "wheeling"],
      enchantress: ["constellation", "enchantments enter", "enchantment enters"],
      "extra combat": ["additional combat", "extra combats", "extra combat phases", "combat phases", "combat steps", "more combats", "additional combats"],
      goad: ["attack anyone but me", "force them to attack", "force my opponents to attack", "make them attack", "forced to attack", "attack each other", "fight each other"],
      pillowfort: ["propaganda", "ghostly prison", "cant attack me", "nobody attacks me", "leave me alone", "dont attack me", "turtle"],
      clone: ["clones", "copy creatures", "copies of creatures", "copy their creatures", "copy the best creature"],
      planeswalker: ["walkers", "planeswalkers", "loyalty", "ult them", "ultimates"],
      vehicle: ["vehicles", "crew", "pilot"],
      stax: ["prison", "lock pieces", "lock the table", "rule of law", "hatebears", "taxing", "miserable", "resource denial"],
      "group hug": ["help the table", "help the whole table", "help everyone", "everyone gets", "whole table", "gifts for all", "make friends", "so they like me", "everybody gets", "help my opponents"],
      spellslinger: ["prowess", "magecraft", "cast a lot of spells", "instants and sorceries", "instant and sorcery", "every instant", "noncreature spells"],
      "copy spell": ["fork", "twincast", "copy my spells", "copy spells", "cast them twice", "cast twice", "copy every instant"],
      ping: ["little damage", "pingers", "pinging", "damage triggers"],
      "board wipe": ["wipe the board", "clear the board", "keep the board clear", "sweepers", "sweeper", "board wipes", "wraths", "mass removal", "nuke the board"],
      removal: ["kill spells", "kill everything", "swords to plowshares", "spot removal", "answers", "kill their stuff", "destroy their stuff"],
      counterspell: ["counter their spells", "counter spells", "counterspells", "permission", "draw go", "draw-go"],
      "card draw": ["draw cards", "draw a lot", "draw lots", "draw tons", "card advantage", "ridiculous amount of cards", "lots of cards"],
      reanimate: ["bring back", "reanimator", "resurrect", "revive", "raise the dead", "return them from the graveyard", "return from the graveyard"],
      recur: ["cast from the graveyard", "cast from graveyard", "play from the graveyard", "play stuff from it", "from the graveyard", "recursion"],
      discard: ["chuck my hand", "chuck my whole hand", "pitch", "dump my hand", "empty my hand", "discard my hand"],
      "artifact token": ["clues", "treasures", "food tokens", "blood tokens", "map tokens"],
      cheat: ["for free", "put into play", "sneak attack", "cheat out", "cheating"],
      "extra turn": ["additional turns", "extra turns", "take another turn"],
      animate: ["manlands", "into creatures", "become creatures", "turn my artifacts into", "turn my lands into", "animated"],
      aristocrat: ["aristocrats", "death triggers", "blood artist"],
      burn: ["direct damage", "deal damage", "damage to each opponent"],
      tribal: ["typal"]
    },
    roundBoost: 1.5,
    // how much the direction rounds favor cards matching your goal
    // Phrases -> Scryfall otags, so free text finds mechanics ("give my opponents stuff" -> donate).
    // Any word that is itself an otag in steering.otags ("bounce", "wheel", "clone") also matches.
    otags: {
      "give": ["donate"],
      "giving": ["donate"],
      "donat": ["donate"],
      "gift": ["donate"],
      "opponents stuff": ["donate"],
      "opponents things": ["donate"],
      "hand out": ["donate"],
      "steal": ["theft", "threaten"],
      "theft": ["theft"],
      "borrow": ["threaten"],
      "take their": ["theft", "threaten"],
      "sacrific": ["sacrifice-outlet", "death-trigger"],
      "aristocrat": ["sacrifice-outlet", "death-trigger"],
      "dies": ["death-trigger"],
      "death": ["death-trigger"],
      "landfall": ["landfall", "lands-matter"],
      "lands": ["lands-matter", "extra-land"],
      "extra land": ["extra-land"],
      "bounce": ["bounce"],
      "return to hand": ["bounce"],
      "blink": ["blink", "flicker-creature"],
      "flicker": ["blink", "flicker-creature"],
      "clone": ["clone"],
      "copy": ["copy", "copy-spell"],
      "reanimat": ["reanimate"],
      "graveyard": ["self-mill", "reanimate"],
      "self-mill": ["self-mill"],
      "mill": ["mill"],
      "wheel": ["wheel"],
      "discard": ["discard", "discard-matters"],
      "madness": ["madness"],
      "group hug": ["group-hug"],
      "help everyone": ["group-hug"],
      "punish": ["punisher"],
      "pillow": ["pillowfort"],
      "leave me alone": ["pillowfort"],
      "tax": ["tax"],
      "stax": ["tax", "symmetrical"],
      "goad": ["goad"],
      "extra combat": ["extra-combat"],
      "counters": ["counters-matter"],
      "+1/+1": ["counters-matter"],
      "token": ["synergy-token"],
      "go wide": ["synergy-token", "anthem"],
      "anthem": ["anthem"],
      "lifegain": ["synergy-lifegain", "lifegain-matters"],
      "gain life": ["synergy-lifegain", "lifegain-matters"],
      "drain": ["life-drain"],
      "enchant": ["enchantress", "synergy-enchantment"],
      "artifact": ["synergy-artifact"],
      "equipment": ["synergy-equipment"],
      "voltron": ["synergy-equipment"],
      "for value": ["sacrifice-outlet"],
      "cash in": ["sacrifice-outlet"],
      "cash it": ["sacrifice-outlet"],
      "cash them": ["sacrifice-outlet"],
      "lots of life": ["synergy-lifegain", "lifegain-matters"],
      "into damage": ["life-drain"],
      "graveyard hate": ["graveyard-hate"],
      "exile my opponents": ["graveyard-hate"],
      "stop their recursion": ["graveyard-hate"],
      "exile their graveyard": ["graveyard-hate"],
      "their graveyard": ["graveyard-hate"],
      "opponents graveyard": ["graveyard-hate"],
      "hate their graveyard": ["graveyard-hate"],
      "when they die": ["death-trigger"],
      "die": ["death-trigger"],
      "counter everything": ["counterspell"],
      "counter spells": ["counterspell"],
      "counter their": ["counterspell"],
      counterspell: ["counterspell"],
      "protect my commander": ["protects-permanent"],
      "new hand": ["wheel"],
      unblockable: ["gives-evasion"],
      evasion: ["gives-evasion"],
      "can't be blocked": ["gives-evasion"],
      recur: ["recursion"],
      "over and over": ["recursion"],
      fodder: ["sacrifice-outlet"],
      "sac ": ["sacrifice-outlet"],
      "bring back": ["reanimate"],
      "bring it all back": ["reanimate"],
      "fill my graveyard": ["self-mill"],
      "swing out": ["anthem", "extra-combat"],
      "alpha strike": ["anthem", "extra-combat"],
      "attack with everything": ["anthem", "extra-combat"],
      pump: ["anthem"],
      "ramp into": ["land-ramp"],
      ramp: ["land-ramp", "mana-rock"],
      "everyone draw": ["group-hug"],
      "each player draw": ["group-hug"],
      "instant": ["cast-trigger"],
      "sorcer": ["cast-trigger"],
      "spellsling": ["cast-trigger"],
      "extra turn": ["extra-turn"],
      "chaos": ["coin-flip"],
      "coin": ["coin-flip"],
      "random": ["coin-flip"],
      "vote": ["voting"],
      "ping": ["pinger"],
      "untap": ["untapper"],
      "lure": ["lure"]
    }
  },
  /* ---------- Combos (2-3 card infinites, via Commander Spellbook) ----------
   * Per deck: off = push combo-completing cards way down, flag = show an ∞
   * badge, seek = boost them. Combos with more than maxCards pieces are ignored.
   */
  combos: {
    default: "flag",
    maxCards: 3,
    infiniteOnly: true
    // only combos whose results include something infinite
    // weights: comboOff / comboSeek in `weights` above
  },
  /* ---------- Challenge: roll a surprising commander + theme ---------- */
  // "Finish my deck": fills the open slots, spells first, then lands.
  finish: {
    poolDepth: 250,
    // re-rank only the best N candidates after each pick (speed)
    nonbasicShareMono: 0.2,
    // share of open land slots given to nonbasic lands
    nonbasicShareMulti: 0.45,
    alternates: 6,
    // swap options shown per card
    // Balance swaps: when the finished deck is still short on a core role, offer to swap your weakest
    // off-role picks for the best cards in that role (shown in the review, off until you tap them).
    balanceBelow: 0.75,
    // a role under this share of its target gets swap suggestions
    maxSwaps: 6
  },
  /* ---------- Balance: keep the basics on track while you swipe ----------
   * Once staples have started phasing in, every Nth card in the main feed is
   * the best card for the role you're furthest behind on (removal, ramp...),
   * judged against the target scaled to how many spells you've picked.
   */
  balance: {
    every: 5,
    // every Nth card fills your biggest role gap (0 = off)
    roles: ["removal", "ramp", "draw", "wipe", "counter"],
    // counterspells only count in blue decks
    // Only in control decks (goal or themes include one of controlFeatures): each counterspell past the
    // counterspell target counts as this much removal, up to `cap`. Other blue decks lean on real removal:
    // counterspells past the target score `weights.extraCounter`, and the gap slot never chases counters.
    counterAsRemoval: { each: 0.5, cap: 4 },
    controlFeatures: ["role:counter", "otag:counterspell"],
    fullAt: 60,
    // spells at which the full role targets apply
    minGap: 0.25
    // how far behind (share of the full target) before a gap slot kicks in
  },
  challenge: {
    rollsPerPick: 1,
    // 1 = plain random commander; more = roll that many and keep the least played
    themeFromCommander: 0.4,
    // chance the theme comes from the commander's own mechanics instead of the list
    spinMs: { commander: 3200, theme: 2600, partner: 2400 },
    // how long each wheel takes to land
    wheel: { turns: 3, freeSpeed: 0.5, flickSpeed: 0.8 },
    // flickSpeed: degrees per ms; a faster release counts as a real spin // full turns before landing; degrees per ms while waiting for a roll
    // The partner wheel that pops out under the commander wheel when the roll has Partner, a Background, etc.
    partnerWheel: { scale: 0.8 },
    // size relative to the commander wheel (keep in sync with .wheel.small in styles.css)
    reelLength: 18,
    // decoy rows that fly past before the result
    // Shown flying past on the commander reel until real rolls fill it in.
    reelDecoys: [
      "Atraxa, Praetors' Voice",
      "Krenko, Mob Boss",
      "Meren of Clan Nel Toth",
      "Edgar Markov",
      "The Ur-Dragon",
      "Kenrith, the Returned King",
      "Muldrotha, the Gravetide",
      "Lathril, Blade of the Elves",
      "Yuriko, the Tiger's Shadow",
      "Chulane, Teller of Tales",
      "Prosper, Tome-Bound",
      "Sythis, Harvest's Hand",
      "Wilhelt, the Rotcleaver",
      "Kaalia of the Vast",
      "Omnath, Locus of Creation",
      "Feather, the Redeemed"
    ],
    themes: [
      "Artifact tokens",
      "Enchantress",
      "Go-wide tokens",
      "Stealing opponents' cards",
      "Graveyard value",
      "Voltron",
      "Spellslinger",
      "Lifegain and drain",
      "Stax and taxes",
      "Mill",
      "Blink and ETBs",
      "+1/+1 counters",
      "Landfall",
      "Sacrifice / aristocrats",
      "Discard and wheels",
      "Flyers",
      "Big X spells",
      "Copy everything",
      "Dragons",
      "Group hug politics",
      "One creature type",
      "Only commons",
      "No creatures but the commander",
      "Extra combats",
      "Lands matter",
      "Chaos and randomness"
    ]
  },
  /* ---------- Spice (1-5, per deck, set on the swipe screen) ----------
   * 1 = close to consensus. 5 = mostly deep cuts and wildcards.
   * Each level's `weights` override the weights above. `explore` is the
   * chance the next card is drawn from further down the ranking, up to
   * `exploreDepth` places. `deepPages` = how many random-order Scryfall
   * pages per deck mechanic to pull in as extra candidates (0 = none).
   */
  spice: {
    default: 2,
    deepCutRank: 3e3,
    topMechanics: 3,
    // how many of the deck's most common mechanics to search for deep cuts
    levels: {
      1: { label: "Mild", explore: 0.1, exploreDepth: 25, deepPages: 0, weights: {} },
      2: {
        label: "A little",
        explore: 0.15,
        exploreDepth: 40,
        deepPages: 1,
        weights: { "edhrec.inclusion": 1.5, "scryfall.popularity": 0.5, mechanicOverlap: 1.5, affinity: 2, "spice.deepcut": 0.5 }
      },
      3: {
        label: "Medium",
        explore: 0.2,
        exploreDepth: 60,
        deepPages: 1,
        weights: { "edhrec.inclusion": 0, "scryfall.popularity": 0, "edhrec.synergy": 2.5, mechanicOverlap: 2.5, affinity: 2.5, theme: 2.5, "spice.deepcut": 1 }
      },
      4: {
        label: "Hot",
        explore: 0.3,
        exploreDepth: 100,
        deepPages: 2,
        weights: { "edhrec.inclusion": -1.5, "scryfall.popularity": -1.5, "edhrec.synergy": 2, mechanicOverlap: 3, affinity: 3, theme: 3, "spice.deepcut": 2, roleGap: 2, "userDecks.frequency": 1 }
      },
      5: {
        label: "Wild",
        explore: 0.45,
        exploreDepth: 200,
        deepPages: 2,
        weights: { "edhrec.inclusion": -3, "scryfall.popularity": -3, "edhrec.synergy": 1.5, mechanicOverlap: 3.5, affinity: 3, theme: 3, "spice.deepcut": 3, roleGap: 1.5, "userDecks.frequency": 0.5, jitter: 1 }
      }
    }
    // Scryfall query per theme: config/themes.ts (`query`).
  },
  /* ---------- 🎯 "What I'm looking for" ---------- */
  lookingFor: {
    featureShare: 0.45,
    // similarity = this much shared features (types, keywords, roles, themes)...
    phraseShare: 0.55,
    // ...plus this much shared oracle-text phrases
    minToShow: 0.2,
    // below this a card isn't called "like your 🎯 card"
    searchesPerCard: 4,
    // Scryfall searches run from each 🎯 card to find more like it
    targets: "perfect",
    // which vision picks count as 🎯 targets: 'perfect' (starred) picks
    otagShare: 0.5,
    // in similarity, how much shared Scryfall otags count (the rest is features + phrases)
    otagGroupSize: 8,
    // tags tested per lookup search (bigger = fewer searches for cards with few tags)
    maxOtagSearches: 5,
    // otag searches run per 🎯 card to find more like it
    // Scryfall oracle tags checked for 🎯 cards (tagger.scryfall.com). Unknown names just never match.
    otags: [
      "donate",
      "threaten",
      "group-hug",
      "symmetrical",
      "punisher",
      "opponent-gains-life",
      "sacrifice-outlet",
      "death-trigger",
      "edict",
      "anthem",
      "blink",
      "flicker",
      "clone",
      "copy-spell",
      "copy-permanent",
      "recursion",
      "self-mill",
      "mill",
      "graveyard-hate",
      "wheel",
      "loot",
      "rummage",
      "impulse-draw",
      "cantrip",
      "card-advantage",
      "draw",
      "tutor",
      "discard",
      "hand-disruption",
      "ramp",
      "mana-rock",
      "mana-dork",
      "cost-reducer",
      "ritual",
      "untapper",
      "land-destruction",
      "removal",
      "board-wipe",
      "counterspell",
      "bounce",
      "pacifism",
      "burn",
      "pinger",
      "life-drain",
      "lifegain",
      "evasion",
      "extra-combat",
      "extra-turn",
      "protection",
      "pillowfort",
      "tax",
      "lure",
      "coin-flip",
      "enchantress",
      "counters-matter",
      "equipment-matters",
      "theft"
    ]
  },
  /* ---------- Steering: your last swipes change what comes next, right away ----------
   * Every swipe re-ranks everything after the card on screen. Recent accepts pull
   * toward their mechanics (Scryfall otags, text themes, keywords), skips push away,
   * newer swipes count more. Weight: weights.steer. Tested with tools/eval (live data).
   */
  steering: {
    halfLife: 3,
    // a swipe this many swipes ago counts half as much as the newest one
    window: 20,
    // swipes looked back at
    accept: 1,
    // right swipe
    maybe: 0.5,
    // up (maybe pile)
    add: 1,
    // manual add from search
    superLike: 2,
    // 🎯
    skip: -0.6,
    // left swipe: pushes away from that card's mechanics
    rareShare: 0.02,
    // a mechanic on this share of the pool (or less) steers at full strength...
    commonFloor: 0.1,
    // ...fading as it gets common, down to this (e.g. "mentions artifacts")
    scale: 1.2,
    // how much pull it takes to reach full strength (smaller = sharper)
    reasonMin: 0.4,
    // pull from one card needed to say "Because you added X"
    // Side themes: something you keep picking that isn't in your deck goal.
    goalRelaxAt: 2.5,
    // net skip pull on a goal mechanic that halves its goal boost (keep skipping goal cards and the goal backs off)...
    goalRelaxFloor: 0.25,
    // ...down to this share of the boost
    sideEvery: 4,
    // every Nth card comes from your strongest off-goal theme (0 = off)...
    sideMinAccepts: 1,
    // ...once you've picked this many of its cards recently
    sideMinIdf: 0.3,
    // themes on more of the pool than this rarity allows don't count (e.g. "mentions artifacts")
    suggestSeconds: 8,
    // the "You keep picking X" line hides itself after this long (a bar shows the time left)
    suggestAgainAfter: 12,
    // after ✕ or a timeout, it only comes back once this many more cards of that theme are in the deck; a second ✕/timeout ends it for the deck
    suggestAt: 3,
    // picks of an off-goal theme before offering "Add X to your goal?"
    // Side themes are only ever taxonomy themes (config/themes.ts), never roles or raw tags.
    tagPages: 1,
    // Scryfall pages (175 most-played) per otag when tagging the pool
    // Mechanic otags looked up for the whole pool when a deck opens, so steering can see them.
    otags: [
      "landfall",
      "lands-matter",
      "extra-land",
      "land-ramp",
      "sacrifice-outlet",
      "free-sacrifice-outlet",
      "death-trigger",
      "edict",
      "synergy-sacrifice",
      "synergy-token",
      "anthem",
      "blink",
      "flicker-creature",
      "clone",
      "copy-spell",
      "copy",
      "reanimate",
      "recursion",
      "self-mill",
      "mill",
      "wheel",
      "loot",
      "rummage",
      "impulse-draw",
      "cantrip",
      "discard",
      "hand-disruption",
      "discard-matters",
      "madness",
      "mana-rock",
      "mana-dork",
      "cost-reducer",
      "ritual",
      "untapper",
      "bounce",
      "pacifism",
      "pinger",
      "life-drain",
      "lifegain",
      "synergy-lifegain",
      "lifegain-matters",
      "extra-combat",
      "pillowfort",
      "tax",
      "lure",
      "coin-flip",
      "enchantress",
      "synergy-enchantment",
      "synergy-artifact",
      "synergy-equipment",
      "counters-matter",
      "theft",
      "donate",
      "threaten",
      "group-hug",
      "symmetrical",
      "punisher",
      "voting",
      "cast-trigger",
      "attack-trigger",
      "graveyard-hate",
      "tutor",
      "fog",
      "board-wipe",
      "counterspell",
      "spot-removal"
    ]
  },
  /* ---------- Learning from swipes ---------- */
  learning: {
    right: 1,
    left: -0.4,
    maybe: 0.4,
    manualAdd: 1.2,
    superLike: 3,
    // "this is what I'm looking for"
    swapIn: 0.8,
    swapOut: -0.5,
    deckRate: 0.15,
    // how fast this deck's affinity moves
    globalRate: 0.05,
    // how fast your cross-deck affinity moves
    globalShare: 0.4,
    // how much global affinity counts vs. deck affinity
    clamp: 3,
    // max absolute affinity per feature
    decay: 0.97,
    // each swipe, this deck's existing taste fades a little so early picks don't dominate
    saturateAt: 10
    // once this many deck cards share a mechanic, matching it counts for less
  },
  /* ---------- Roles ----------
   * Each role is detected from Scryfall oracle tags (otags) first, then
   * oracle-text patterns as a fallback. `target` is the default count
   * used until you import favorite decks (then your average is used).
   */
  roles: [
    {
      key: "ramp",
      label: "Ramp",
      otags: ["ramp"],
      target: 10,
      patterns: ["add \\{[wubrgc]", "search your library for (a|up to \\w+) (basic )?lands?", "add (one|two|three) mana", "put (a|that) land card onto the battlefield"]
    },
    // excludeOtags: Scryfall tags are hierarchical, so a parent tag pulls in
    // children we don't want counted (otag:tutor includes land tutors like
    // Cultivate and Path to Exile; otag:card-advantage includes recursion;
    // otag:draw includes one-shot cantrips like Opt or Pentarch Ward).
    {
      key: "draw",
      label: "Card Draw",
      otags: ["draw", "impulse-draw"],
      excludeOtags: ["cantrip"],
      target: 10,
      patterns: ["draw (a|two|three|\\w+) cards?", "draws? cards? equal", "exile the top .* you may play"]
    },
    {
      key: "removal",
      label: "Removal",
      otags: ["spot-removal", "removal"],
      excludeOtags: ["board-wipe", "sweeper"],
      target: 8,
      patterns: ["destroy target", "exile target (creature|artifact|enchantment|permanent|nonland)", "deals? \\d+ damage to (any )?target", "return target .* to its owner's hand"]
    },
    {
      key: "wipe",
      label: "Board Wipes",
      otags: ["board-wipe", "sweeper"],
      target: 3,
      patterns: ["destroy all", "exile all (creatures|nonland|permanents)", "all creatures get -\\d", "each creature deals? .* damage"]
    },
    {
      key: "tutor",
      label: "Tutors",
      otags: ["tutor"],
      excludeOtags: ["tutor-land"],
      target: 2,
      patterns: ["search your library for an? (card|creature|artifact|enchantment|instant|sorcery|aura|equipment|planeswalker|legendary)"]
    },
    {
      key: "counter",
      label: "Counterspells",
      otags: ["counterspell"],
      target: 2,
      patterns: ["counter target"]
    },
    {
      key: "protection",
      label: "Protection",
      otags: ["protects-permanent", "hexproof-granter", "indestructible-granter"],
      target: 3,
      patterns: ["gains? (hexproof|indestructible|shroud)", "phase out", "protection from"]
    },
    {
      key: "recursion",
      label: "Recursion",
      otags: ["recursion", "reanimate"],
      target: 3,
      patterns: ["return target .* from your graveyard", "from your graveyard to (the battlefield|your hand)"]
    }
  ],
  /* How many Scryfall result pages (175 cards each) to load per role
   * when building the role index for a color identity. */
  roleIndexPages: 2,
  /* ---------- Deck shape defaults (used before you import favorite decks) ---------- */
  defaults: {
    lands: 36,
    // Target count of nonland cards at each mana value. Index = MV (6 means 6+).
    curve: [1, 11, 14, 13, 9, 6, 7]
  },
  /* ---------- Lands ---------- */
  lands: {
    mdfcLandValue: 0.5
    // a spell // land double-faced card counts as this much of a land
  },
  /* ---------- Stats tab ---------- */
  analytics: {
    // Roles that count as interaction (a card in several counts once).
    interaction: ["removal", "wipe", "counter"],
    roleLight: 0.7,
    // count / target below this shows as "Light" (target pro-rated while the deck is unfinished)
    neverLight: ["tutor"],
    // roles never marked Light (counterspells are also skipped outside blue)
    roleHeavy: 1.4,
    // above this shows as "Heavy"
    // Color sources: each color should have at least its share of pips times your
    // total sources, and never fewer than this many once it has pips.
    minSources: 8,
    sourcesLowBelow: 0.85,
    // sources / wanted below this reads as "Low"
    rockSourceValue: 0.5,
    // a mana rock or dork counts as this much of a source
    themes: 6,
    // top themes shown
    themeMinCards: 3
    // a theme needs this many cards to show
  },
  /* ---------- Deck notes on the overview ("light on draw") ---------- */
  notes: {
    lightBelow: 0.7,
    // count / target below this = "light"
    heavyAbove: 1.4,
    // count / target above this = "heavy"
    curveHeavyBy: 3
    // a mana value bucket this many over target = "heavy on N-drops"
  },
  /* ---------- Swap stack ---------- */
  swap: {
    mvRange: 1,
    // replacement mana value within +/- this
    priceFactor: 1.5,
    // replacement price at most this x the original...
    priceSlack: 2,
    // ...plus this many dollars
    size: 12
    // cards in the stack
  },
  /* ---------- Feed ---------- */
  feed: {
    resurfaceAfter: 100,
    // a card you skipped can come back once after this many swipes; skip it again and it's gone for this deck
    lookahead: 3,
    // images to preload
    reasonsTop: 80,
    // the top N of a ranked feed get their "why" text (the rest are scored without it, for speed)
    refillBelow: 40,
    // fetch more candidates when unseen pool drops below this
    explore: 0.1,
    // chance the next card is drawn from further down the ranking (spice levels override)
    exploreDepth: 25,
    // Variety
    sampleTopN: 6,
    // otherwise pick randomly among the top N, weighted by score...
    temperature: 0.8,
    // ...higher = flatter odds among those N, 0 = always the #1 card
    recentWindow: 6,
    // compare each candidate with the last N cards you were shown
    recentSimilarity: 0.45,
    // overlap (0-1) with a recent card above which it's "too similar"
    jitterReshuffleEvery: 8,
    // re-roll the random tiebreak every N swipes
    // With no deck goal there's nothing to steer by early on, so lean on what
    // the sources know about this commander instead of random pulled-in cards.
    noGoal: { synergyBoost: 1.5, unbackedUpToSpice: 3 }
  },
  /* ---------- Commander Brackets (1-5) ----------
   * A card is flagged if adding it would push the deck past these limits.
   * Infinity = no limit.
   */
  brackets: {
    1: { label: "Exhibition", gameChangers: 0, massLandDenial: false, extraTurns: 0, twoCardCombos: false, tutors: 2 },
    2: { label: "Core", gameChangers: 0, massLandDenial: false, extraTurns: 1, twoCardCombos: false, tutors: Infinity },
    3: { label: "Upgraded", gameChangers: 3, massLandDenial: false, extraTurns: 1, twoCardCombos: false, tutors: Infinity },
    4: { label: "Optimized", gameChangers: Infinity, massLandDenial: true, extraTurns: Infinity, twoCardCombos: true, tutors: Infinity },
    5: { label: "cEDH", gameChangers: Infinity, massLandDenial: true, extraTurns: Infinity, twoCardCombos: true, tutors: Infinity }
  },
  bracketOtags: { massLandDenial: ["mass-land-denial"], extraTurn: ["extra-turn"] },
  bracketPatterns: {
    massLandDenial: ["destroy all lands", "destroy all (?:[a-z]+, )*(?:[a-z]+,? )?and lands", "each player sacrifices .* lands", "lands don't untap", "return all lands", "exile all lands", "destroy all nonbasic lands"],
    extraTurn: ["take an extra turn", "takes an extra turn"]
  },
  // Mass land denial (Commander Brackets: cards that destroy, exile, bounce or
  // keep tapped many lands per player). A flag must be confirmed by the card's
  // own text; loyalty abilities costing −6 or more (ultimates) don't count.
  bracketMld: {
    ignoreUltimatesFrom: 6,
    confirm: [
      "(destroy|exile|return) all (?:[a-z]+, )*(?:[a-z]+ )?(?:and )?(?:non[a-z]+ )?lands",
      "(each|that) player (sacrifices|destroys) .*lands?",
      "sacrifices? (?:all|half|x|two|three|four|five) .*lands",
      "lands? (?:don't|doesn't|do not) untap",
      "lands? (?:players|opponents) control (?:don.t untap|are|become)",
      "each land (?:is|becomes|loses)",
      "nonbasic lands are mountains",
      "destroy .*(?:all|each) .*lands?",
      "tap all lands",
      "can't untap more than (?:one|two) lands?"
    ]
  },
  /* ---------- Upgrade mode: weight overrides per goal ---------- */
  upgrade: { cutOptions: 4 },
  // other cards offered as the cut for each suggested add
  upgradeGoals: {
    powerUp: { label: "Power up", weights: { "edhrec.inclusion": 4, "scryfall.popularity": 2, curveFit: 1.5 }, cutBias: "weakest" },
    powerDown: { label: "Power down", weights: { "edhrec.inclusion": -1, "scryfall.popularity": -1, "edhrec.synergy": 2.5 }, cutBias: "strongest" },
    budget: { label: "Cut cost", weights: { nearBudget: -4 }, cutBias: "priciest" },
    theme: { label: "Theme shift", weights: { theme: 5, "edhrec.theme": 4, affinity: 0.5 }, cutBias: "offTheme" },
    // Free text ("more removal", "lean into sacrifice"...): parsed like the deck goal, steers via vision features.
    custom: { label: "Something else", weights: { vision: 5, visionPerfect: 6, theme: 3, mechanicOverlap: 1.5, "edhrec.synergy": 1.5 }, cutBias: "offGoal" }
  },
  /* ---------- Network ---------- */
  network: {
    scryfallDelayMs: 100,
    // Scryfall asks for 50-100ms between requests
    retries: 3,
    // retries for a Scryfall request that comes back busy (429) or broken (5xx)
    retryBaseMs: 800,
    // first retry waits this long, then doubles (or Scryfall's Retry-After)
    // Moxfield blocks browser requests. Put a CORS proxy prefix here to
    // enable Moxfield link import (see proxy/worker.js), e.g.
    // 'https://your-worker.workers.dev/?url='. Pasting text always works.
    corsProxy: "https://jolly-wave-86e5.mcstead11.workers.dev/?url="
    // your Cloudflare worker (proxy/worker.js); overridable in Home > Collection & sync
  }
};
let scryfallQueue = Promise.resolve();
let scryfallFailures = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function scryfallFetch(url, init) {
  const N2 = tuning.network;
  const run2 = scryfallQueue.then(async () => {
    let res;
    let err;
    for (let attempt2 = 0; attempt2 <= N2.retries; attempt2++) {
      try {
        res = await fetch(url, { ...init, headers: { Accept: "application/json", ...(init == null ? void 0 : init.headers) || {} } });
        err = void 0;
        if (res.status !== 429 && res.status < 500) break;
        const after = Number(res.headers.get("Retry-After"));
        await sleep(after > 0 ? Math.min(after * 1e3, 1e4) : N2.retryBaseMs * 2 ** attempt2);
      } catch (e) {
        err = e;
        if (typeof navigator !== "undefined" && navigator.onLine === false) break;
        await sleep(N2.retryBaseMs * 2 ** attempt2);
      }
    }
    await sleep(N2.scryfallDelayMs);
    if (err || !res || res.status === 429 || res.status >= 500) scryfallFailures++;
    if (err) throw err;
    return res;
  });
  scryfallQueue = run2.catch(() => void 0);
  return run2;
}
async function getJson(url, init) {
  try {
    const res = await fetch(url, init);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
function withProxy(url, proxy = tuning.network.corsProxy) {
  const p = proxy.trim();
  if (!p) return url;
  return p.includes("{url}") ? p.replace("{url}", encodeURIComponent(url)) : p + encodeURIComponent(url);
}
function promisifyRequest(request) {
  return new Promise((resolve, reject) => {
    request.oncomplete = request.onsuccess = () => resolve(request.result);
    request.onabort = request.onerror = () => reject(request.error);
  });
}
function createStore(dbName, storeName) {
  const request = indexedDB.open(dbName);
  request.onupgradeneeded = () => request.result.createObjectStore(storeName);
  const dbp = promisifyRequest(request);
  return (txMode, callback) => dbp.then((db) => callback(db.transaction(storeName, txMode).objectStore(storeName)));
}
let defaultGetStoreFunc;
function defaultGetStore() {
  if (!defaultGetStoreFunc) {
    defaultGetStoreFunc = createStore("keyval-store", "keyval");
  }
  return defaultGetStoreFunc;
}
function get(key, customStore = defaultGetStore()) {
  return customStore("readonly", (store) => promisifyRequest(store.get(key)));
}
function set(key, value, customStore = defaultGetStore()) {
  return customStore("readwrite", (store) => {
    store.put(value, key);
    return promisifyRequest(store.transaction);
  });
}
function setMany(entries, customStore = defaultGetStore()) {
  return customStore("readwrite", (store) => {
    entries.forEach((entry) => store.put(entry[1], entry[0]));
    return promisifyRequest(store.transaction);
  });
}
function getMany(keys, customStore = defaultGetStore()) {
  return customStore("readonly", (store) => Promise.all(keys.map((key) => promisifyRequest(store.get(key)))));
}
function clear(customStore = defaultGetStore()) {
  return customStore("readwrite", (store) => {
    store.clear();
    return promisifyRequest(store.transaction);
  });
}
const mem$1 = /* @__PURE__ */ new Map();
const hasIdb = typeof indexedDB !== "undefined";
const stores = hasIdb ? { cards: createStore("sc-cards", "kv"), meta: createStore("sc-meta", "kv"), app: createStore("sc-app", "kv") } : null;
const ok = { cards: hasIdb, meta: hasIdb, app: hasIdb };
const saveListeners = /* @__PURE__ */ new Set();
const report$1 = (store, good) => {
  if (store === "app") saveListeners.forEach((f) => f(good));
};
async function attempt(store, fn, fallback, write = false) {
  if (stores && ok[store]) {
    try {
      const v = await fn(stores[store]);
      if (write) report$1(store, true);
      return v;
    } catch (e) {
      if (store !== "app" && (e == null ? void 0 : e.name) === "QuotaExceededError") {
        try {
          await clear(stores[store]);
          return await fn(stores[store]);
        } catch {
        }
      }
      if (store === "app") {
        if (write) report$1(store, false);
        return fallback();
      }
      ok[store] = false;
    }
  }
  if (write && stores) report$1(store, false);
  return fallback();
}
function kvGet(store, key) {
  return attempt(store, (s) => get(key, s), () => mem$1.get(store + ":" + key));
}
function kvSet(store, key, val) {
  return attempt(store, (s) => set(key, val, s), () => {
    mem$1.set(store + ":" + key, val);
  }, true);
}
function kvGetMany(store, keys) {
  return attempt(store, (s) => getMany(keys, s), () => keys.map((k) => mem$1.get(store + ":" + k)));
}
function kvSetMany(store, entries) {
  return attempt(store, (s) => setMany(entries, s), () => {
    for (const [k, v] of entries) mem$1.set(store + ":" + k, v);
  }, true);
}
const BASE = "https://json.edhrec.com/pages/commanders/";
function edhrecSlug(names) {
  const s = (n) => n.split(" // ")[0].toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-");
  return names.map(s).sort().join("-");
}
async function loadPage(path) {
  var _a, _b, _c;
  const key = "edhrec:" + path;
  const hit = await kvGet("meta", key);
  if (hit && hit.page.cards.length && Date.now() - hit.at < 3 * 864e5) return hit.page;
  let json = await getJson(BASE + path + ".json");
  const redirect = typeof (json == null ? void 0 : json.redirect) === "string" ? json.redirect.replace(/^\/?commanders\//, "").replace(/^\//, "") : "";
  if (redirect && redirect !== path) json = await getJson(BASE + redirect + ".json");
  if (!json) return null;
  const lists = ((_b = (_a = json.container) == null ? void 0 : _a.json_dict) == null ? void 0 : _b.cardlists) || [];
  const seen = /* @__PURE__ */ new Set();
  const cards = [];
  for (const list of lists) {
    for (const cv of list.cardviews || []) {
      if (seen.has(cv.name)) continue;
      seen.add(cv.name);
      const inclusion = cv.potential_decks ? (cv.num_decks ?? cv.inclusion ?? 0) / cv.potential_decks : 0;
      cards.push({ name: cv.name, synergy: cv.synergy ?? 0, inclusion });
    }
  }
  const themes = (((_c = json.panels) == null ? void 0 : _c.taglinks) || []).map((t) => ({ label: t.value, slug: t.slug }));
  const page = { cards, themes };
  await kvSet("meta", key, { at: Date.now(), page });
  return page;
}
const STOP$1 = /* @__PURE__ */ new Set(["want", "deck", "cards", "card", "that", "this", "with", "into", "more", "less", "lots", "play", "make", "have", "like", "some", "them", "they", "their", "from", "lean", "just", "game", "games", "good", "really", "should", "would", "every", "turn", "turns"]);
function themeMatches(theme, themes) {
  const words = theme.toLowerCase().split(/[^a-z0-9+]+/).filter((w) => w.length > 3 && !STOP$1.has(w));
  return themes.filter((t) => words.some((w) => t.label.toLowerCase().includes(w) || t.slug.includes(w))).slice(0, 2);
}
const edhrecSource = {
  id: "edhrec",
  label: "EDHREC",
  async gather(ctx) {
    var _a, _b;
    const slug = edhrecSlug(ctx.deck.commanders);
    const main = await loadPage(slug);
    if (!main) return [];
    const out = /* @__PURE__ */ new Map();
    for (const c of main.cards) {
      out.set(c.name, {
        name: c.name,
        signals: { "edhrec.synergy": c.synergy, "edhrec.inclusion": c.inclusion },
        reasons: [`In ${Math.round(c.inclusion * 100)}% of EDHREC decks${c.synergy > 0.1 ? `, +${Math.round(c.synergy * 100)}% synergy` : ""}`]
      });
    }
    const themeText2 = [ctx.deck.theme, (_a = ctx.deck.vision) == null ? void 0 : _a.goal].filter(Boolean).join(" ");
    if (themeText2) {
      for (const t of themeMatches(themeText2, main.themes)) {
        const page = await loadPage(`${slug}/${t.slug}`);
        for (const c of (page == null ? void 0 : page.cards) || []) {
          const cand = out.get(c.name) || { name: c.name, signals: {}, reasons: [] };
          cand.signals["edhrec.theme"] = Math.max(cand.signals["edhrec.theme"] || 0, c.inclusion);
          (_b = cand.signals)["edhrec.synergy"] ?? (_b["edhrec.synergy"] = c.synergy);
          cand.reasons.push(`Popular in ${t.label} builds`);
          out.set(c.name, cand);
        }
      }
    }
    if (ctx.deck.budgetCard || ctx.deck.budgetDeck) {
      const page = await loadPage(`${slug}/budget`);
      for (const c of (page == null ? void 0 : page.cards) || []) {
        const cand = out.get(c.name) || { name: c.name, signals: { "edhrec.inclusion": c.inclusion }, reasons: [] };
        cand.signals["edhrec.budget"] = 1;
        cand.reasons.push("On the EDHREC budget list");
        out.set(c.name, cand);
      }
    }
    return [...out.values()];
  }
};
const front = (c) => c.typeLine.split(" // ")[0];
const isPermanent = (c) => /Creature|Artifact|Enchantment|Planeswalker|Battle|Land/.test(front(c));
const TYPES$1 = ["Creature", "Artifact", "Enchantment", "Planeswalker", "Instant", "Sorcery", "Battle", "Kindred", "Tribal"];
const ACTIVATED_KEYWORDS = /^(Equip|Crew|Cycling|Ninjutsu|Level up|Reconfigure|Outlast|Scavenge|Unearth|Embalm|Eternalize|Channel|Transmute|Forecast|Boast|Exhaust)\b/;
const typesOf = (c) => TYPES$1.filter((t) => front(c).includes(t));
const COMPANIONS = {
  "Lurrus of the Dream-Den": {
    name: "Lurrus of the Dream-Den",
    rule: "Every permanent has mana value 2 or less",
    check: (c) => isPermanent(c) && c.mv > 2 ? `permanent with mana value ${c.mv}` : null
  },
  "Keruga, the Macrosage": {
    name: "Keruga, the Macrosage",
    rule: "Every nonland card has mana value 3 or more",
    check: (c) => c.mv < 3 ? `mana value ${c.mv}` : null
  },
  "Gyruda, Doom of Depths": {
    name: "Gyruda, Doom of Depths",
    rule: "Every nonland card has an even mana value",
    check: (c) => c.mv % 2 ? `odd mana value (${c.mv})` : null
  },
  "Obosh, the Preypiercer": {
    name: "Obosh, the Preypiercer",
    rule: "Every nonland card has an odd mana value",
    check: (c) => c.mv % 2 ? null : `even mana value (${c.mv})`
  },
  "Jegantha, the Wellspring": {
    name: "Jegantha, the Wellspring",
    rule: "No card has the same mana symbol twice in its cost",
    check: (c) => {
      const syms = (c.manaCost.split(" // ")[0].match(/\{[^}]+\}/g) || []).filter((s) => !/^\{\d+\}$/.test(s));
      const dup = syms.find((s, i) => syms.indexOf(s) !== i);
      return dup ? `two ${dup} in its cost` : null;
    }
  },
  "Kaheera, the Orphanguard": {
    name: "Kaheera, the Orphanguard",
    rule: "Every creature is a Cat, Elemental, Nightmare, Dinosaur or Beast",
    check: (c) => /Creature/.test(front(c)) && !/\b(Cat|Elemental|Nightmare|Dinosaur|Beast)\b/.test(front(c)) ? "creature of another type" : null
  },
  "Zirda, the Dawnwaker": {
    name: "Zirda, the Dawnwaker",
    rule: "Every permanent has an activated ability",
    check: (c) => {
      if (!isPermanent(c)) return null;
      const lines = c.oracle.replace(/\([^)]*\)/g, "").replace(/"[^"]*"/g, "").split("\n");
      return lines.some((l) => /^[^:]{1,80}:/.test(l) || ACTIVATED_KEYWORDS.test(l)) ? null : "no activated ability";
    }
  },
  "Umori, the Collector": {
    name: "Umori, the Collector",
    rule: "Every nonland card shares a card type",
    check: (c, deck) => {
      const counts = TYPES$1.map((t) => [t, deck.filter((d) => typesOf(d).includes(t)).length]).sort((x, y) => y[1] - x[1]);
      if (!counts[0][1]) return null;
      const main = counts[0][0];
      return typesOf(c).includes(main) ? null : `not a ${main.toLowerCase()}`;
    }
  },
  "Lutri, the Spellchaser": { name: "Lutri, the Spellchaser", rule: "No duplicate nonland cards (always true in Commander)", check: () => null },
  "Yorion, Sky Nomad": { name: "Yorion, Sky Nomad", rule: "Needs 20 extra cards, which Commander does not allow", check: () => null }
};
const companionRule = (name) => name ? COMPANIONS[name] || null : null;
function companionBlock(card, companion, deck = []) {
  const r = companionRule(companion);
  if (!r || card.isLand || card.name === companion) return null;
  return r.check(card, deck.filter((d) => !d.isLand && d.name !== card.name));
}
const QUERY = {
  "Lurrus of the Dream-Den": "-(t:permanent mv>2)",
  "Keruga, the Macrosage": "mv>=3",
  "Gyruda, Doom of Depths": "mv:even",
  "Obosh, the Preypiercer": "mv:odd",
  "Kaheera, the Orphanguard": "-(t:creature -t:cat -t:elemental -t:nightmare -t:dinosaur -t:beast)"
};
const companionQuery = (name) => name && QUERY[name] ? " " + QUERY[name] : "";
const API = "https://api.scryfall.com";
const mem = /* @__PURE__ */ new Map();
const norm = (name) => name.trim().toLowerCase().replace(/\s+/g, " ");
const frontFace = (name) => name.split(" // ")[0];
function trimCard(c) {
  var _a, _b, _c, _d, _e;
  const faces = c.card_faces || [];
  const front2 = faces[0] || c;
  const typeLine = c.type_line || faces.map((f) => f.type_line).join(" // ");
  const frontType = front2.type_line || typeLine;
  const backType = ((_a = faces[1]) == null ? void 0 : _a.type_line) || "";
  const images = c.image_uris ? [c.image_uris.normal] : faces.map((f) => {
    var _a2;
    return (_a2 = f.image_uris) == null ? void 0 : _a2.normal;
  }).filter(Boolean);
  const oracle = c.oracle_text ?? faces.map((f) => f.oracle_text || "").join("\n//\n");
  const isLand = /\bLand\b/.test(frontType);
  const price = ((_b = c.prices) == null ? void 0 : _b.usd) ?? ((_c = c.prices) == null ? void 0 : _c.usd_foil) ?? ((_d = c.prices) == null ? void 0 : _d.usd_etched);
  return {
    name: c.name,
    id: c.id,
    oracleId: c.oracle_id || front2.oracle_id || c.id,
    manaCost: c.mana_cost ?? front2.mana_cost ?? "",
    mv: c.cmc ?? 0,
    typeLine,
    oracle,
    colors: c.colors || front2.colors || [],
    identity: c.color_identity || [],
    images,
    priceUsd: price != null ? Number(price) : null,
    edhrecRank: c.edhrec_rank ?? null,
    gameChanger: !!c.game_changer,
    keywords: c.keywords || [],
    isLand,
    isMdfcLand: c.layout === "modal_dfc" && !isLand && /\bLand\b/.test(backType),
    producedMana: c.produced_mana || [],
    legalCommander: ((_e = c.legalities) == null ? void 0 : _e.commander) === "legal",
    scryfallUri: c.scryfall_uri || ""
  };
}
function remember(cards) {
  for (const c of cards) {
    mem.set(norm(c.name), c);
    mem.set(norm(frontFace(c.name)), c);
  }
}
function cached(name) {
  return mem.get(norm(name));
}
function seedCards(cards) {
  remember(cards);
}
async function getCards(names) {
  const out = /* @__PURE__ */ new Map();
  const want = [...new Set(names.map(norm))];
  let missing = want.filter((n) => !mem.has(n));
  if (missing.length) {
    const fromDb = await kvGetMany("cards", missing);
    remember(fromDb.filter(Boolean));
    missing = missing.filter((n) => !mem.has(n));
  }
  for (let i = 0; i < missing.length; i += 75) {
    const batch = missing.slice(i, i + 75);
    try {
      const res = await scryfallFetch(API + "/cards/collection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifiers: batch.map((name) => ({ name })) })
      });
      if (!res.ok) continue;
      const json = await res.json();
      const cards = (json.data || []).map(trimCard);
      remember(cards);
      await kvSetMany("cards", cards.flatMap((c) => [[norm(c.name), c], [norm(frontFace(c.name)), c]]));
    } catch {
    }
  }
  for (const n of want) {
    const c = mem.get(n);
    if (c) out.set(n, c);
  }
  return out;
}
async function search(query, pages = 1, order = "edhrec") {
  const key = `search:${order}:${pages}:${query}`;
  const hit = await kvGet("meta", key);
  if (hit && Date.now() - hit.at < 864e5) {
    const m = await getCards(hit.names);
    return hit.names.map((n) => m.get(norm(n))).filter(Boolean);
  }
  const out = [];
  let url = `${API}/cards/search?order=${order}&q=${encodeURIComponent(query)}`;
  let complete = true;
  for (let p = 0; p < pages && url; p++) {
    try {
      const res = await scryfallFetch(url);
      if (!res.ok) {
        if (res.status !== 404) complete = false;
        break;
      }
      const json = await res.json();
      out.push(...(json.data || []).map(trimCard));
      url = json.has_more ? json.next_page : null;
    } catch {
      complete = false;
      break;
    }
  }
  remember(out);
  if (out.length) await kvSetMany("cards", out.map((c) => [norm(c.name), c]));
  if (complete) {
    await kvSet("meta", key, { at: Date.now(), names: out.map((c) => c.name) });
  }
  return out;
}
const identityQuery = (ci) => ci.length ? ci.join("").toLowerCase() : "c";
function fitsIdentity(card, ci) {
  return card.identity.every((c) => ci.includes(c));
}
function isBasic(name) {
  return /^(Snow-Covered )?(Plains|Island|Swamp|Mountain|Forest|Wastes)$/.test(name);
}
const N = "(?:a|an|one|two|three|four|five|x|that many|\\d+)";
const THEMES = [
  {
    key: "gifts",
    label: "Donate",
    otags: ["donate"],
    text: ["(?:an?|target|each) (?:opponent|player) gains control of", "(?:each|target) opponent creates", "under (?:an|target) opponent's control", "exchange control of"],
    query: '(otag:donate or o:"opponent gains control" or o:"opponent creates")'
  },
  {
    key: "theft",
    label: "Theft",
    otags: ["threaten"],
    weakOtags: ["theft"],
    text: ["gain control of (?:target|all|each|up to|another)(?![^.]*\\byou control\\b)", "spells? you don't own", "cards? you don't own", "cast [^.]*(?:from among|exiled with)[^.]*(?:opponent|they don't|you don't own)", "(?:an|target) opponent's library[^.]*(?:you may (?:cast|play)|face down|onto the battlefield under your control)", "exile the top card of each (?:player|opponent)'s library", "(?:from|in) (?:an opponent's|each opponent's|their) graveyards?[^.]*(?:under your control|you may cast)"],
    query: `(otag:theft or otag:threaten or o:"gain control of" or o:"you don't own")`
  },
  {
    key: "group-hug",
    label: "Group Hug",
    weakOtags: ["group-hug"],
    text: ["each player (?:draws|may draw|may put a land|puts? a land|adds|gains)", "each other player (?:draws|may draw)", "that player draws an additional card"],
    query: '(otag:group-hug or o:"each player draws" or o:"each player may")'
  },
  {
    key: "goad",
    label: "Goad",
    otags: ["synergy-goad"],
    keywords: ["Goad"],
    text: ["\\bgoad", "creatures (?:your opponents|target opponent|each opponent) controls? attack each combat if able", "attacks? a player other than you"],
    query: '(keyword:goad or o:goad or o:"attacks each combat if able")'
  },
  {
    key: "politics",
    label: "Politics",
    otags: ["voting", "synergy-vote"],
    keywords: ["Council's dilemma", "Will of the council", "Monarch", "The initiative", "Initiative"],
    text: ["\\bvotes?\\b", "become the monarch", "the monarch", "take the initiative", "each opponent may", "any player may pay"],
    query: '(o:vote or o:monarch or o:initiative or o:"each opponent may")'
  },
  {
    key: "pillowfort",
    label: "Pillowfort",
    otags: ["pillowfort"],
    text: ["can't attack you (?:or |unless)", "creatures can't attack you", "damage that would be dealt to you[^.]*prevent", "attacks? you[^.]*pays? \\{"],
    query: `(otag:pillowfort or o:"can't attack you")`
  },
  {
    key: "stax",
    label: "Stax",
    weakOtags: ["tax"],
    text: ["(?:spells?|abilities) (?:your opponents cast |each opponent casts |players cast )?costs? \\{\\d\\} more", "cost \\{\\d\\} more to (?:cast|activate)", "don't untap during", "can't untap", "players can't (?:cast|search|draw|gain)", "each player can't cast more than", "your opponents can't (?:cast|search|draw|gain|untap)", "can't cast more than one spell", "your opponents control enter (?:the battlefield )?tapped", "opponents control can't be activated", "enters? (?:the battlefield )?tapped(?=[^.]*(?:opponent|each player|creatures your opponents control|nonbasic))"],
    query: `(otag:tax or o:"costs {1} more" or o:"don't untap" or o:"can't cast more than")`
  },
  {
    key: "extra-turns",
    label: "Extra Turns",
    otags: ["extra-turn"],
    text: ["take an extra turn", "takes? an extra turn", "extra turn after this one"],
    query: '(otag:extra-turn or o:"extra turn")'
  },
  {
    key: "extra-combat",
    label: "Extra Combats",
    otags: ["extra-combat"],
    text: ["additional combat phase", "extra combat"],
    query: '(otag:extra-combat or o:"additional combat phase")'
  },
  {
    key: "poison",
    label: "Poison & Infect",
    otags: ["synergy-poison"],
    keywords: ["Infect", "Toxic", "Poisonous"],
    text: ["poison counters?", "\\binfect\\b", "\\btoxic\\b", "\\bcorrupted\\b"],
    query: '(keyword:infect or keyword:toxic or o:"poison counter")'
  },
  {
    key: "superfriends",
    label: "Superfriends",
    weakOtags: ["synergy-planeswalker"],
    types: "\\bPlaneswalker\\b",
    text: ["loyalty (?:counters?|abilit)", "(?<!creature or |creature and/or |artifact or )planeswalkers? (?:you control|spells?|cards?)", "(?<!creature or |creature and/or |artifact or )planeswalker (?:you control|spell|card)", "for each planeswalker", "planeswalkers? (?:get|have|gain)", "another planeswalker"],
    not: ["loyalty counter on it if it's a planeswalker"],
    // Spark Double copying a walker
    query: '(t:planeswalker or o:"loyalty" or o:"planeswalkers you control" or o:"planeswalker spell")'
  },
  {
    key: "landfall",
    label: "Landfall",
    otags: ["landfall", "extra-land"],
    weakOtags: ["lands-matter"],
    keywords: ["Landfall"],
    text: ["\\blandfall\\b", "whenever (?:a|one or more) lands? (?:you control )?enters?", "lands? enters? (?:the battlefield )?under your control", "play an additional land", "play (?:lands|land cards|any number of lands) from", "land cards? from your graveyard", "for each land you control", "number of lands you control", "sacrifice a land:"],
    query: '(otag:landfall or otag:lands-matter or keyword:landfall or o:"land you control enters" or o:"additional land")'
  },
  {
    key: "reanimator",
    label: "Reanimator",
    otags: ["mass-reanimation"],
    weakOtags: ["reanimate"],
    text: ["return (?:target|up to \\w+ target|all|each|any number of target)? ?(?:\\w+ )?(?:creature|permanent) cards? (?:with [^.]+ )?from (?:your|a|any|all) graveyards? (?:to|onto) the battlefield", "put (?:target|a|any number of|all)? ?(?:\\w+ )?creature cards? from (?:a|your|any|all) graveyards? onto the battlefield", "(?:creature|permanent|nonland|artifact|enchantment) cards? [^.]*from your graveyard (?:to|onto) the battlefield", "returns? all creature cards[^.]*to the battlefield", "creature cards? (?:exiled this way|put into [^.]*graveyards?)[^.]*(?:to|onto) the battlefield"],
    query: '(otag:reanimate or o:"from your graveyard to the battlefield" or o:"from a graveyard onto the battlefield")'
  },
  {
    key: "graveyard",
    label: "Graveyard",
    weakOtags: ["self-mill", "recursion"],
    keywords: ["Dredge", "Threshold", "Delirium"],
    // recasting itself (Flashback, Escape, Delve) isn't caring about the graveyard
    text: ["for each [^.]*cards? in your graveyard", "(?:seven|\\w+|\\d+) or more cards in your graveyard", "number of [^.]*cards? in your graveyard", "(?:cast|play) [^.]*from your graveyard", "exile [^.]*cards? from your graveyard:", "your graveyard (?:has|contains)", "(?<!\\b(?:player|opponent|opponents|they|who|controller) )\\bmills? " + N + " cards?", "put the top [^.]* cards? of your library into your graveyard", "whenever [^.]*cards? (?:are|is) put into your graveyard", "leaves? your graveyard"],
    not: ["exile (?:target|each) (?:player|opponent)'s graveyard"],
    query: '(otag:self-mill or o:"from your graveyard" or o:"cards in your graveyard")'
  },
  {
    key: "mill",
    label: "Mill",
    weakOtags: ["synergy-mill", "mill"],
    text: ["(?:target|each) (?:player|opponent) mills", "each opponent mills", "target opponent mills", "puts? the top [^.]* cards? of (?:target|each) (?:player|opponent)'s library into", "into (?:their|his or her) graveyard", "whenever an opponent mills", "opponent would mill", "cards? in (?:each|an) opponent's graveyard"],
    query: '(otag:mill or o:"opponent mills" or o:"target player mills")'
  },
  {
    key: "discard",
    label: "Discard & Wheels",
    otags: ["wheel", "discard-matters", "synergy-discard", "madness"],
    keywords: ["Madness"],
    text: ["each player discards (?:their|his or her) hand", "discards? (?:your|their) hand(?:,)? then draws?", "whenever you discard", "whenever (?:a player|an opponent|one or more players?) discards", "whenever you cycle or discard", "for each card discarded"],
    query: '(otag:wheel or otag:discard-matters or keyword:madness or o:"whenever you discard")'
  },
  {
    key: "sacrifice",
    label: "Sacrifice",
    otags: ["free-sacrifice-outlet", "synergy-sacrifice"],
    weakOtags: ["sacrifice-outlet", "death-trigger"],
    text: ["sacrifice (?:a|another|one or more|x|an?) (?:other )?(?:nontoken )?(?:creatures?|artifacts?|permanents?)[^.]*:", "whenever (?:a|another|one or more) (?:other )?(?:nontoken )?creatures? (?:you control )?(?:dies|die)", "whenever you sacrifice", "you may sacrifice (?:a|another) (?:other )?(?:nontoken )?creature", "sacrifices? another creature", "as an additional cost to cast this spell, sacrifice an? (?:creature|artifact|permanent)", "whenever a creature dies", "whenever [^.]*another creature (?:you control )?dies", "creature dying causes a triggered ability", "creatures? (?:you control )?(?:dies|die) this turn", "\\bexploit\\b", "\\bcasualty\\b"],
    query: '(otag:sacrifice-outlet or otag:death-trigger or o:"whenever you sacrifice")'
  },
  {
    key: "tokens",
    label: "Tokens",
    otags: ["synergy-token", "token-doubler"],
    keywords: ["Populate", "Amass", "Myriad", "Fabricate", "Squad", "Incubate"],
    text: ["create (?:" + N + "|a number of|that many|x)? ?[^.]*creature tokens?", "create [^.]*\\b(?:\\d+|x)/(?:\\d+|x)\\b[^.]*tokens?", "creature tokens? you control", "tokens? you control", "whenever (?:you create|one or more) [^.]*tokens?", "\\bpopulate\\b", "twice that many [^.]*tokens", "for each token"],
    not: ["opponent creates"],
    query: '(otag:synergy-token or o:"create" o:"creature token")'
  },
  {
    key: "artifact-tokens",
    label: "Treasure & Clues",
    otags: ["synergy-treasure", "synergy-food", "synergy-clue"],
    text: ["create[^.]*\\b(?:treasure|clue|food|blood|map|powerstone|gold|junk|incubator)\\b[^.]*tokens?", "\\b(?:treasures?|clues?|foods?) you control", "sacrifice an? (?:treasure|clue|food)", "whenever you sacrifice (?:a|an)? ?(?:treasure|clue|food|artifact)", "\\binvestigate\\b"],
    keywords: ["Investigate"],
    not: ["its controller creates", "opponent creates"],
    query: '(o:"create" (o:treasure or o:clue or o:food or o:blood or o:powerstone))'
  },
  {
    key: "counters",
    label: "+1/+1 Counters",
    otags: ["counter-doubler", "synergy-proliferate"],
    weakOtags: ["counters-matter"],
    keywords: ["Proliferate", "Adapt", "Evolve", "Outlast", "Training", "Backup", "Bolster", "Support", "Modular", "Graft", "Riot"],
    repeat: ["\\+1/\\+1 counters?"],
    text: ["\\+1/\\+1 counters? would be put", "enters? with (?:\\w+ )?(?:additional )?\\+1/\\+1 counters?", "for each \\+1/\\+1 counter", "\\+1/\\+1 counters? on (?:each|all)", "double the number of [^.]*counters", "twice that many [^.]*counters", "\\bproliferate\\b", "counters? on each (?:other )?creature you control", "with (?:one or more |a )?counters on (?:it|them)", "would put one or more counters on"],
    not: ["loyalty counter", "lore counter"],
    query: '(otag:counters-matter or o:"+1/+1 counter" or o:proliferate)'
  },
  {
    key: "lifegain",
    label: "Lifegain",
    otags: ["lifegain-matters", "synergy-lifegain"],
    text: ["whenever you gain life", "if you would gain life", "you've gained [^.]*life this turn", "(?:creatures|other creatures|creature tokens|\\w+s) you control (?:have|has) lifelink", "with lifelink you control", "(?:whenever|at the beginning of)[^.]*you gain \\d+ life", "life total[^.]*(?:greater|more) than your starting", "for each 1 life you gained"],
    query: '(otag:lifegain-matters or o:"whenever you gain life")'
  },
  {
    key: "drain",
    label: "Drain",
    otags: ["life-drain"],
    text: ["each opponent loses \\d+ life", "each opponent loses x life", "target opponent loses \\d+ life and you gain", "whenever an opponent loses life", "each opponent loses life equal", "(?:they|that player) loses? \\d+ life"],
    query: '(otag:life-drain or o:"each opponent loses")'
  },
  {
    key: "burn",
    label: "Burn",
    weakOtags: ["pinger", "punisher"],
    text: ["deals? \\d+ damage to each opponent", "damage to each opponent", "deals? x damage to each opponent", "whenever a source you control deals noncombat damage", "if an? (?:\\w+ )?source you control would deal (?:noncombat )?damage", "if a source would deal damage to an opponent", "damage to each other opponent", "deals damage to an opponent, that source"],
    query: '(o:"damage to each opponent" or otag:pinger)'
  },
  {
    key: "spells",
    label: "Spellslinger",
    weakOtags: ["synergy-instant", "synergy-sorcery"],
    keywords: ["Magecraft", "Prowess", "Storm"],
    text: ["whenever you cast (?:or copy )?an instant or sorcery", "whenever you cast an? (?:instant|sorcery)", "instant (?:or|and) sorcery spells? (?:you cast )?costs?", "instant (?:and|or) sorcery cards? (?:in|from) your", "whenever you cast a noncreature spell", "noncreature spells? you cast", "\\bmagecraft\\b", "\\bstorm\\b", "for each instant (?:and|or) sorcery"],
    query: '(otag:synergy-spellslinger or o:"whenever you cast an instant or sorcery" or keyword:magecraft)'
  },
  {
    key: "copy",
    label: "Copy Spells",
    otags: ["copy-spell"],
    text: ["copy (?:target|that|it|the next|each) [^.]*(?:instant|sorcery|spell)", "copy that spell", "copies? of (?:that|target) spell", "copy it[^.]*(?:spell)"],
    query: '(otag:copy-spell or o:"copy target instant" or o:"copy that spell")'
  },
  {
    key: "clones",
    label: "Clones",
    otags: ["clone", "copy-permanent"],
    weakOtags: ["copy-creature"],
    text: ["enter (?:the battlefield )?as a copy of", "becomes? a copy of", "create a token that's a copy of", "tokens? that are copies of"],
    query: `(otag:clone or o:"as a copy of" or o:"token that's a copy")`
  },
  {
    key: "blink",
    label: "Blink",
    otags: ["blink", "flicker", "flicker-creature"],
    text: ["exile (?:up to (?:one|two|x) )?(?:another )?(?:target )?(?:creatures?|permanents?|nonland permanents?|artifacts?) you (?:control|own)[^.]*,? then return (?:it|them|that card|those cards)", "exile [^.]* you control[^.]*\\. return (?:it|that card|those cards|them) to the battlefield"],
    query: "(otag:blink or otag:flicker-creature)"
  },
  {
    key: "bounce",
    label: "Bounce & Replay",
    text: ["return (?:target |another target |up to (?:one|two) target |a |an |another )?(?:\\w+ )?(?:nonland )?(?:permanents?|creatures?|lands?|artifacts?|enchantments?) you (?:control|own) to (?:its|their) owner's hand", "return [^.]* you control to (?:its owner's|your) hand", "return (?:a|an|another) (?:\\w+ )?(?:land|creature|permanent) you control to its owner's hand"],
    query: `(o:"you control to its owner's hand" or o:"you control to your hand")`
  },
  {
    key: "creature-etb",
    label: "Creatures Entering",
    text: ["whenever (?:another|a|one or more)(?: other)?(?: nontoken)? creatures?(?: tokens?)? (?:you control )?enters?\\b", "whenever (?:another|a) creature enters (?:the battlefield )?under your control", "(?:creatures?|permanents?) entering (?:the battlefield )?(?:causes|cause) a triggered ability"],
    query: '(o:"another creature you control enters" or o:"creature you control enters" or o:"triggers an additional time")'
  },
  {
    key: "artifacts",
    label: "Artifacts",
    otags: ["synergy-artifact"],
    keywords: ["Affinity", "Improvise", "Metalcraft", "Fabricate", "Modular"],
    text: ["artifacts? you control", "artifact creatures? you control", "whenever (?:you cast )?an? (?:other )?artifact (?:spell|you control enters|enters)", "artifact spells? (?:you cast )?costs?", "for each artifact", "number of artifacts", "artifact (?:creature )?cards? (?:from|in) your", "\\bmetalcraft\\b", "\\baffinity for artifacts\\b", "\\bimprovise\\b"],
    query: '(otag:synergy-artifact or o:"artifacts you control" or o:"artifact spell")'
  },
  {
    key: "enchantments",
    label: "Enchantress",
    otags: ["enchantress", "synergy-enchantment"],
    keywords: ["Constellation"],
    text: ["whenever you cast an? (?:aura|enchantment)", "enchantments? you control", "whenever an? (?:other )?enchantment (?:you control )?enters", "enchantment spells? (?:you cast )?costs?", "for each enchantment", "\\bconstellation\\b", "enchantment cards? (?:from|in) your"],
    query: '(otag:enchantress or o:"enchantments you control" or o:"enchantment spell")'
  },
  {
    key: "equipment",
    label: "Equipment",
    otags: ["synergy-equipment"],
    types: "\\bEquipment\\b",
    text: ["equipment (?:you control|spells?|cards?)", "whenever an equipment", "attach (?:target|an|any number of) equipment", "for each equipment", "equipped creatures? you control", "\\bequipment\\b[^.]*\\bcosts?\\b"],
    query: '(t:equipment or otag:synergy-equipment or o:"equipment you control")'
  },
  {
    key: "auras",
    label: "Auras",
    otags: ["synergy-aura"],
    types: "\\bAura\\b",
    typeIf: "enchanted creature (?:gets \\+|has|gains|can't be blocked)|on enchanted creature",
    // a removal or ramp Aura (Imprisoned in the Moon, Utopia Sprawl) isn't an Auras card
    text: ["auras? (?:you control|spells?|cards?)", "whenever an aura", "cast an aura", "enchanted by an aura", "for each aura", "aura spells?"],
    query: '(t:aura or o:"aura spell" or o:"auras you control")'
  },
  {
    key: "voltron",
    label: "Voltron",
    text: ["(?:equipped|enchanted) creature gets \\+\\d+/\\+\\d+", "(?:equipped|enchanted) creature (?:has|gains?) double strike", "commander damage", "for each (?:aura|equipment) attached", "attached to (?:it|a creature you control)"],
    not: ["gets -\\d+/-\\d+", "enchant creature an opponent controls", "can't attack or block"],
    query: '(o:"equipped creature gets" or o:"enchanted creature gets +")'
  },
  {
    key: "vehicles",
    label: "Vehicles",
    otags: ["synergy-vehicle"],
    types: "\\bVehicle\\b",
    keywords: ["Crew"],
    text: ["\\bvehicles?\\b", "\\bcrews?\\b", "\\bcrewed\\b"],
    query: "(t:vehicle or o:vehicle or o:crew)"
  },
  {
    key: "historic",
    label: "Legends & Historic",
    otags: ["synergy-legendary", "synergy-historic"],
    text: ["\\bhistoric\\b", "(?<!non)legendary (?:creatures?|spells?|permanents?|cards?)(?! named)", "for each legendary"],
    query: '(o:historic or o:"legendary spell" or o:"legendary creature you control")'
  },
  {
    key: "sagas",
    label: "Sagas",
    otags: ["synergy-saga"],
    types: "\\bSaga\\b",
    text: ["\\bsagas?\\b", "lore counters?", "chapter abilit"],
    query: '(t:saga or o:"lore counter")'
  },
  {
    key: "cheat",
    label: "Cheat Into Play",
    weakOtags: ["cheat-into-play"],
    text: ["put (?:a|an|that|any number of|up to \\w+) [^.]*(?:creature|permanent|artifact|enchantment|nonland) cards? [^.]*from your hand onto the battlefield", "(?:creature|permanent|nonland) cards? from among them onto the battlefield", "reveal cards from the top of your library until you reveal [^.]*(?:creature|permanent) card[^.]*onto the battlefield"],
    query: '(o:"from your hand onto the battlefield" or o:"from among them onto the battlefield")'
  },
  {
    key: "big",
    label: "Big X Spells",
    cost: "\\{X\\}",
    needsCost: true,
    // X in the cost (1) plus X doing something big (2); an X tutor (Green Sun's Zenith) isn't a big spell.
    text: ["spells? with \\{x\\} in (?:its|their) mana costs?", "deals? x damage", "draws? x cards", "half x", "creates? x ", "\\bx \\+1/\\+1 counters", "(?:gains?|loses?) x life", "\\bx target", "x/x", "put x ", "x is (?:twice|equal to)", "mills? x"],
    query: "(m:{X} -t:land)"
  },
  {
    key: "big-creatures",
    label: "Big Creatures",
    weakOtags: ["power-matters"],
    keywords: ["Ferocious"],
    text: ["creatures? (?:spells? )?with (?:power|mana value) [4-9] or greater", "power [4-9] or greater", "greatest power among", "total power of", "creature spells? (?:you cast )?with power", "ferocious"],
    query: '(o:"power 4 or greater" or o:"greatest power" or o:ferocious)'
  },
  {
    key: "toughness",
    label: "Toughness Matters",
    otags: ["synergy-defender"],
    weakOtags: ["toughness-matters"],
    text: ["damage equal to its toughness", "combat damage equal to (?:its|their) toughness", "assigns combat damage equal to its toughness", "creatures? (?:you control )?with defender", "greatest toughness", "toughness greater than its power"],
    query: '(o:"equal to its toughness" or o:"with defender")'
  },
  {
    key: "overrun",
    label: "Team Pump",
    otags: ["anthem"],
    text: ["creatures you control get \\+\\d+/\\+\\d+", "other creatures you control get \\+", "creatures you control gain trample", "creatures you control gain [^.]*double strike", "creatures you control get \\+x/\\+x", "double the power (?:and toughness )?of each creature you control"],
    query: '(otag:anthem or o:"creatures you control get +")'
  },
  {
    key: "attack",
    label: "Combat Triggers",
    weakOtags: ["attack-trigger"],
    keywords: ["Myriad", "Battle cry", "Melee", "Raid", "Mentor"],
    text: ["whenever (?:you attack|one or more (?:other )?creatures you control attack|a creature you control attacks|another creature you control attacks)", "whenever (?:one or more )?(?:creatures you control|tokens you control) attack", "creature attacking causes a triggered ability", "\\braid\\b", "attacking creatures you control get", "whenever (?:one or more )?(?:other )?(?:creatures you control|a creature you control|another creature you control) deals? combat damage to (?:a player|an opponent)"],
    query: '(o:"whenever you attack" or o:"creatures you control attack")'
  },
  {
    key: "ninjutsu",
    label: "Ninjutsu",
    keywords: ["Ninjutsu", "Commander ninjutsu", "Sneak"],
    text: ["\\bninjutsu\\b", "unblocked (?:attacking )?creature"],
    query: "(keyword:ninjutsu or o:unblocked)"
  },
  {
    key: "flying",
    label: "Flyers",
    otags: ["synergy-flying"],
    text: ["(?:creatures?|permanents?|spells?|cards?) (?:you control )?with flying", "flying creatures", "\\bflyers?\\b"],
    query: '(o:"creatures you control with flying" or o:"flying creatures you control")'
  },
  {
    key: "animate",
    label: "Animate Noncreatures",
    weakOtags: ["animate"],
    text: ["becomes? an? (?:\\d+/\\d+ )?(?:artifact |enchantment )?creature", "(?:artifacts|noncreature artifacts|enchantments|lands) you control (?:are|become)[^.]*creatures", "is an? (?:\\d+/\\d+ )?(?:artifact )?creature in addition"],
    not: ["^\\{t\\}: .*becomes? an? .*creature until end of turn"],
    query: '(o:"becomes an artifact creature" or o:"becomes a creature" or o:"are artifact creatures")'
  },
  {
    key: "exile-cast",
    label: "Cast From Exile",
    weakOtags: ["cast-from-exile"],
    keywords: ["Foretell", "Plot", "Suspend"],
    text: ["whenever you cast a spell from (?:exile|anywhere other than your hand)", "cast (?:spells?|cards?) from exile", "play (?:lands and )?cast spells from among cards? exiled", "\\bforetell\\b", "\\bplot\\b", "cards? you own in exile"],
    query: '(o:"cast a spell from exile" or o:"spells from exile" or keyword:foretell)'
  },
  {
    key: "tribal",
    label: "Tribal",
    text: ["creature type of your choice", "the chosen (?:creature )?type", "chosen creature type", "share a creature type", "every creature type", "creatures? of the chosen type", "each creature type"],
    query: '(o:"chosen type" or o:"creature type of your choice")'
  },
  {
    key: "cascade",
    label: "Cascade",
    keywords: ["Cascade", "Discover"],
    text: ["\\bcascade\\b", "\\bdiscover \\d", "whenever you cascade"],
    query: "(keyword:cascade or keyword:discover)"
  },
  {
    key: "chaos",
    label: "Chaos",
    otags: ["coin-flip", "dice-roll", "synergy-dice"],
    text: ["flip a coin", "roll (?:a|two|one or more) (?:d\\d+|dice|die)", "whenever you roll", "chosen at random", "at random"],
    query: '(otag:coin-flip or o:"flip a coin" or o:"roll a")'
  },
  {
    key: "face-down",
    label: "Face-Down",
    otags: ["synergy-face-down"],
    keywords: ["Morph", "Megamorph", "Disguise", "Manifest", "Cloak", "Manifest dread"],
    text: ["face-down", "turned face up", "\\bmanifest\\b", "\\bcloak\\b"],
    query: "(o:face-down or keyword:morph or keyword:disguise)"
  },
  {
    key: "cycling",
    label: "Cycling",
    otags: ["synergy-cycling"],
    text: ["whenever you cycle", "cycle or discard", "cycling abilities"],
    query: '(o:"whenever you cycle")'
  }
];
const EVERGREEN_KEYWORDS = [
  "flying",
  "haste",
  "vigilance",
  "trample",
  "reach",
  "defender",
  "deathtouch",
  "lifelink",
  "menace",
  "first strike",
  "double strike",
  "hexproof",
  "indestructible",
  "flash",
  "shroud",
  "fear",
  "intimidate",
  "skulk",
  "horsemanship",
  "prowess"
];
const themeTuning = {
  otag: 3,
  // a strong Scryfall tag
  weakOtag: 1,
  // a broad tag (needs another signal)
  text: 2,
  // first text rule that matches
  textMore: 1,
  // a second, different text rule
  weakText: 1,
  // a `repeat` rule on a one-shot line
  keyword: 2.5,
  // the card has the mechanic's keyword
  type: 2,
  // the card's own type (an Equipment is an Equipment card, a planeswalker a Superfriends card)
  cost: 1,
  // its mana cost (an {X} spell): needs text too
  min: 2,
  // score needed to have the theme
  shown: 3,
  // most themes named for a card
  thirdAt: 0.6
  // a 3rd theme only if it scores this share of the card's top theme
};
const compiled$1 = THEMES.map((def) => ({
  def,
  text: (def.text || []).map((p) => new RegExp(p, "im")),
  not: (def.not || []).map((p) => new RegExp(p, "im")),
  repeat: (def.repeat || []).map((p) => new RegExp(p, "i")),
  types: def.types ? new RegExp(def.types, "i") : void 0,
  cost: def.cost ? new RegExp(def.cost, "i") : void 0,
  typeIf: def.typeIf ? new RegExp(def.typeIf, "im") : void 0,
  otags: new Set(def.otags || []),
  weak: new Set(def.weakOtags || []),
  kws: new Set((def.keywords || []).map((k) => k.toLowerCase()))
}));
const byKey = new Map(THEMES.map((d) => [d.key, d]));
const byOtag = /* @__PURE__ */ new Map();
const byKeyword = /* @__PURE__ */ new Map();
for (const c of compiled$1) {
  for (const t of [...c.otags, ...c.weak]) if (!byOtag.has(t)) byOtag.set(t, c.def.key);
  for (const k of c.kws) if (!byKeyword.has(k)) byKeyword.set(k, c.def.key);
}
const themeDef = (key) => byKey.get(key);
const isThemeKey = (key) => byKey.has(key);
const themeLabel = (key) => {
  var _a;
  return ((_a = byKey.get(key)) == null ? void 0 : _a.label) ?? key;
};
const themeOtags = () => [...byOtag.keys()];
function themeOfFeature(f) {
  const i = f.indexOf(":");
  const kind = f.slice(0, i), v = f.slice(i + 1);
  if (kind === "theme") return byKey.has(v) ? v : void 0;
  if (kind === "otag") return byOtag.get(v);
  if (kind === "kw") return byKeyword.get(v);
  return void 0;
}
const themeText = (card) => caringText(withoutUltimates(spellText(card)));
const withoutUltimates = (t) => t.split("\n").filter((l) => {
  const m = /^[−-](\d+):/.exec(l.trim());
  return !(m && Number(m[1]) >= tuning.bracketMld.ignoreUltimatesFrom);
}).join("\n");
const REPEATS$1 = /\bwhenever\b|\bat the beginning of\b|^[^"]*:/i;
const cache$1 = /* @__PURE__ */ new WeakMap();
function themeScores(card) {
  const v = indexStamp();
  const hit = cache$1.get(card);
  if (hit && hit.v === v) return hit.s;
  const s = compute(card);
  cache$1.set(card, { v, s });
  return s;
}
function compute(card) {
  if (card.isLand) return [];
  const text = themeText(card);
  const tags = new Set(otagsOf(card));
  const kws = new Set(card.keywords.map((k) => k.toLowerCase()));
  const frontTypes = card.isMdfcLand ? card.typeLine.split(" // ")[0] : card.typeLine;
  const out = [];
  compiled$1.forEach((c, order) => {
    const costHit = !!c.cost && c.cost.test(card.manaCost.split(" // ")[0]);
    if (c.def.needsCost && !costHit) return;
    let score = 0;
    const why = [];
    const tag2 = [...c.otags].find((t) => tags.has(t));
    if (tag2) {
      score += themeTuning.otag;
      why.push("otag:" + tag2);
    } else {
      const w = [...c.weak].find((t) => tags.has(t));
      if (w) {
        score += themeTuning.weakOtag;
        why.push("otag:" + w);
      }
    }
    const kw = [...c.kws].find((k) => kws.has(k));
    if (kw) {
      score += themeTuning.keyword;
      why.push("kw:" + kw);
    }
    if (!c.not.some((re) => re.test(text))) {
      const hits = c.text.filter((re) => re.test(text)).length;
      const lines = text.split("\n");
      const rep = c.repeat.filter((re) => lines.some((l) => re.test(l) && REPEATS$1.test(l))).length;
      const once = !hits && !rep && c.repeat.some((re) => re.test(text));
      if (hits + rep) {
        score += themeTuning.text + (hits + rep > 1 ? themeTuning.textMore : 0);
        why.push("text");
      } else if (once) {
        score += themeTuning.weakText;
        why.push("once");
      }
    }
    if (c.types && c.types.test(frontTypes) && (!c.typeIf || c.typeIf.test(text))) {
      score += themeTuning.type;
      why.push("type");
    }
    if (costHit) {
      score += themeTuning.cost;
      why.push("cost");
    }
    if (score >= themeTuning.min) out.push({ key: c.def.key, score: score - order * 1e-4, why });
  });
  return out.sort((a, b) => b.score - a.score);
}
const themesOf = (card) => themeScores(card).map((t) => t.key);
function definingThemes(card, n = themeTuning.shown) {
  var _a;
  const s = themeScores(card);
  const top = ((_a = s[0]) == null ? void 0 : _a.score) || 0;
  return s.filter((t, i) => i < 2 || t.score >= top * themeTuning.thirdAt).slice(0, n).map((t) => t.key);
}
const otagIndex = /* @__PURE__ */ new Map();
const flagIndex = /* @__PURE__ */ new Map();
const loadedIdentities = /* @__PURE__ */ new Set();
const cardOtags = /* @__PURE__ */ new Map();
function addCardOtags(name, tags) {
  indexVersion++;
  const n = norm(name);
  if (!cardOtags.has(n)) cardOtags.set(n, /* @__PURE__ */ new Set());
  for (const t of tags) cardOtags.get(n).add(t);
}
const otagCache = /* @__PURE__ */ new WeakMap();
function otagsOf(card) {
  const hit = otagCache.get(card);
  if (hit && hit.v === indexVersion) return hit.t;
  const t = [...cardOtags.get(norm(card.name)) || []];
  otagCache.set(card, { v: indexVersion, t });
  return t;
}
const compiled = tuning.roles.map((r) => ({ key: r.key, res: r.patterns.map((p) => new RegExp(p, "i")) }));
function spellText(card) {
  const faces = card.oracle.split("\n//\n");
  const types = card.typeLine.split(" // ");
  if (faces.length < 2 || card.isLand) return card.oracle;
  return faces.filter((_, i) => !/\bLand\b/.test(types[i] || "")).join("\n") || faces[0];
}
const REPEATS = /\bwhenever\b|\bat the beginning of\b|^[^"]*:/i;
function drawsCards(text, res) {
  return text.split("\n").some((line) => res.some((re) => {
    const m = re.exec(line);
    if (!m) return false;
    const once = /^draws? a card/i.test(m[0]) && !/draws? a card for each/i.test(line.slice(m.index));
    return !once || REPEATS.test(line);
  }));
}
function heuristicRoles(card) {
  if (card.isLand) return [];
  const text = spellText(card).replace(/\([^)]*\)/g, "");
  return compiled.filter((r) => r.key === "draw" ? drawsCards(text, r.res) : r.res.some((re) => re.test(text))).map((r) => r.key);
}
const roleCache = /* @__PURE__ */ new WeakMap();
function rolesOf(card) {
  const hit = roleCache.get(card);
  if (hit && hit.v === indexVersion) return hit.r;
  const tagged = otagIndex.get(norm(card.name));
  const r = tagged && tagged.size ? [...tagged] : heuristicRoles(card);
  roleCache.set(card, { v: indexVersion, r });
  return r;
}
function roleSource(card) {
  const tagged = otagIndex.get(norm(card.name));
  return tagged && tagged.size ? "otag" : "text";
}
function mldText(oracle) {
  return oracle.split("\n").filter((l) => {
    const m = /^[−-](\d+):/.exec(l.trim());
    return !(m && Number(m[1]) >= tuning.bracketMld.ignoreUltimatesFrom);
  }).join("\n");
}
function isMassLandDenial(card) {
  const text = mldText(card.oracle);
  return tuning.bracketMld.confirm.some((p) => new RegExp(p, "i").test(text));
}
function bracketFlagsOf(card) {
  const out = new Set(flagIndex.get(norm(card.name)) || []);
  const text = card.oracle;
  for (const [flag, pats] of Object.entries(tuning.bracketPatterns)) {
    if (pats.some((p) => new RegExp(p, "i").test(flag === "massLandDenial" ? mldText(text) : text))) out.add(flag);
  }
  if (out.has("massLandDenial") && !isMassLandDenial(card)) out.delete("massLandDenial");
  return [...out];
}
function tag(index, name, key) {
  indexVersion++;
  const n = norm(name);
  if (!index.has(n)) index.set(n, /* @__PURE__ */ new Set());
  index.get(n).add(key);
}
async function loadRoleIndex(ci) {
  const key = ci === "all" ? "all" : identityQuery(ci);
  const idq = ci === "all" ? "" : ` id<=${key}`;
  const found = [];
  if (loadedIdentities.has(key)) return found;
  loadedIdentities.add(key);
  const failedBefore = scryfallFailures;
  for (const role of tuning.roles) {
    const not = (role.excludeOtags || []).map((t) => ` -otag:${t}`).join("");
    const q = `(${role.otags.map((t) => `otag:${t}`).join(" or ")})${not}${idq} f:commander -t:land`;
    const cards = await search(q, tuning.roleIndexPages);
    for (const c of cards) tag(otagIndex, c.name, role.key);
    found.push(...cards);
  }
  for (const [flag, tags] of Object.entries(tuning.bracketOtags)) {
    const q = `(${tags.map((t) => `otag:${t}`).join(" or ")})${idq} f:commander`;
    const cards = await search(q, 1);
    for (const c of cards) tag(flagIndex, c.name, flag);
  }
  if (scryfallFailures > failedBefore) loadedIdentities.delete(key);
  return found;
}
function caresAboutType(card, sub) {
  const v = sub.replace(/^sub:/, "");
  const re = new RegExp(`\\b${v.replace(/[^a-z-]/g, "")}(s|es)?\\b`, "i");
  const first = card.name.split(" // ")[0];
  return re.test(card.oracle.split(first).join(""));
}
function steeringFeatures(card) {
  const all = featuresOf(card);
  const hit = featureCache.get(card);
  if (hit.s) return hit.s;
  hit.s = all.filter((f) => !f.startsWith("mv:") && !EVERGREEN_KW.has(f) && (!f.startsWith("sub:") || caresAboutType(card, f)));
  return hit.s;
}
const EVERGREEN_KW = new Set(EVERGREEN_KEYWORDS.map((k) => "kw:" + k));
let indexVersion = 0;
const indexStamp = () => indexVersion;
const featureCache = /* @__PURE__ */ new WeakMap();
function featuresOf(card) {
  const hit = featureCache.get(card);
  if (hit && hit.v === indexVersion) return hit.f;
  const f = computeFeatures(card);
  featureCache.set(card, { v: indexVersion, f });
  return f;
}
function computeFeatures(card) {
  const f = [];
  for (const r of rolesOf(card)) f.push("role:" + r);
  const faces = card.typeLine.split(" // ");
  faces.forEach((face, i) => {
    const types = face.split(/\s+—\s+|\s+-\s+/);
    for (const t of (types[0] || "").split(" ")) if (t && t !== "Legendary" && t !== "Basic" && (i === 0 || t !== "Land")) f.push("type:" + t.toLowerCase());
    for (const t of (types[1] || "").split(" ")) if (t) f.push("sub:" + t.toLowerCase());
  });
  f.push("mv:" + Math.min(6, Math.round(card.mv)));
  for (const k of card.keywords.slice(0, 6)) f.push("kw:" + k.toLowerCase());
  for (const t of themesOf(card)) f.push("theme:" + t);
  for (const t of otagsOf(card)) f.push("otag:" + t);
  return f;
}
const RECIPIENT = "(?:player|opponent|creature|battle|permanent)s?";
const INCIDENTAL = [
  [/\([^)]*\)/g, ""],
  // The card's own evergreen keywords ("Flying, vigilance") say nothing about what the deck does.
  [/^(?:(?:flying|haste|vigilance|trample|reach|defender|deathtouch|lifelink|menace|first strike|double strike|hexproof|indestructible|flash|ward(?: ?\{[^}]*\})*|protection from [a-z ]+)(?:, |$))+$/gim, ""],
  [/\bexcept by creatures with flying( (and|or) reach)?/gi, ""],
  // "you or a planeswalker you control" (attack restrictions, pillowfort)
  [/\byou(?:,| or|, or) (?:an? |one or more )?planeswalkers? you control\b/gi, "you"],
  // "player or planeswalker", "creature, player, or planeswalker", "planeswalker or player"
  [new RegExp(`\\b${RECIPIENT}(?:,? (?:or|and) |, )(?:${RECIPIENT}(?:,? (?:or|and) |, ))*planeswalkers?\\b`, "gi"), "player"],
  [new RegExp(`\\bplaneswalkers?(?:,? (?:or|and) |, )${RECIPIENT}\\b`, "gi"), "player"],
  // Removal / counter clauses that don't target your own stuff
  [/\b(?:destroy|exile|counter)s? (?:up to (?:one|two|three|x|\d+) )?(?:another )?(?:target|all|each|any number of target)\b(?![^.;\n]*\byou (?:control|own)\b)[^.;\n]*/gi, "remove"]
];
function caringText(oracle) {
  let t = oracle;
  for (const [re, to] of INCIDENTAL) t = t.replace(re, to);
  return t;
}
function dumpIndexes() {
  const ser = (m) => Object.fromEntries([...m].map(([k, v]) => [k, [...v]]));
  return { roles: ser(otagIndex), flags: ser(flagIndex), otags: ser(cardOtags) };
}
function loadIndexes(d) {
  indexVersion++;
  for (const [k, v] of Object.entries(d.roles)) otagIndex.set(k, new Set(v));
  for (const [k, v] of Object.entries(d.flags)) flagIndex.set(k, new Set(v));
  for (const [k, v] of Object.entries(d.otags)) cardOtags.set(k, new Set(v));
}
function toCandidate(c) {
  const pop = c.edhrecRank ? Math.max(0, 1 - Math.log10(c.edhrecRank) / 4.5) : 0;
  return { name: c.name, signals: { "scryfall.popularity": pop }, reasons: [] };
}
const scryfallSource = {
  id: "scryfall",
  label: "Scryfall",
  async gather(ctx) {
    const cards = await loadRoleIndex(ctx.identity);
    return cards.filter((c) => !c.isLand).map(toCandidate);
  },
  async more(ctx, page) {
    const q = `id<=${identityQuery(ctx.identity)} f:commander -t:land${companionQuery(ctx.deck.companion)}`;
    const cards = await search(q, page + 1);
    return cards.slice(page * 175).map(toCandidate);
  }
};
const STOP = /* @__PURE__ */ new Set(["a", "an", "the", "of", "to", "and", "or", "you", "your", "it", "its", "that", "this", "is", "are", "on", "in", "for", "with", "from", "at", "as", "be", "if", "may", "each", "until", "end", "turn", "card", "cards", "control", "target", "~", "#"]);
function prep(card) {
  let t = card.oracle.replace(/\([^)]*\)/g, " ");
  for (const face of card.name.split(" // ")) t = t.split(face).join("~");
  return t.replace(/\b(this (creature|artifact|enchantment|card|saga))\b/gi, "~");
}
function clean(t) {
  return t.replace(/\{[^}]+\}/g, " ").replace(/[+-]?\d+\/[+-]?\d+|\b\d+\b|\bx\b/gi, "#").toLowerCase().replace(/[^a-z#~'\s/-]/g, " ").replace(/\s+/g, " ").trim();
}
function oracleText(card) {
  return clean(prep(card));
}
function shingles(text, n = 3) {
  const w = text.split(" ").filter(Boolean);
  const out = /* @__PURE__ */ new Set();
  for (let i = 0; i + n <= w.length; i++) {
    const g = w.slice(i, i + n);
    if (g.filter((x) => !STOP.has(x)).length >= 1) out.add(g.join(" "));
  }
  return out;
}
const cache = /* @__PURE__ */ new Map();
function profile(card) {
  const key = card.name + "#" + otagsOf(card).length;
  const hit = cache.get(key);
  if (hit) return hit;
  const p = {
    name: card.name,
    features: new Set(steeringFeatures(card)),
    phrases: shingles(oracleText(card))
  };
  cache.set(key, p);
  return p;
}
function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let i = 0;
  for (const x of a) if (b.has(x)) i++;
  return i / (a.size + b.size - i);
}
function cardSimilarity(a, b) {
  const A = profile(a), B = profile(b);
  const feat = jaccard(A.features, B.features);
  let shared = 0;
  for (const x of A.phrases) if (B.phrases.has(x)) shared++;
  const phr = A.phrases.size && B.phrases.size ? Math.min(1, shared / Math.min(A.phrases.size, B.phrases.size) * 1.5) : 0;
  const S = tuning.lookingFor;
  const base = Math.min(1, S.featureShare * feat + S.phraseShare * phr);
  const tb = otagsOf(b);
  if (!tb.length) return base;
  const ta = new Set(otagsOf(a));
  const tagShare = tb.filter((t) => ta.has(t)).length / tb.length;
  return Math.min(1, S.otagShare * Math.min(1, tagShare * 2) + (1 - S.otagShare) * base);
}
const simCache = /* @__PURE__ */ new WeakMap();
function similarityCached(card, t) {
  const stamp = indexStamp();
  let e = simCache.get(card);
  if (!e || e.v !== stamp) simCache.set(card, e = { v: stamp, m: /* @__PURE__ */ new Map() });
  const m = e.m;
  let v = m.get(t);
  if (v === void 0) m.set(t, v = cardSimilarity(card, t));
  return v;
}
function lookingForMatch(card, targets2) {
  let best = 0, target;
  for (const t of targets2) {
    if (t.name === card.name) continue;
    const v = similarityCached(card, t);
    if (v > best) {
      best = v;
      target = t;
    }
  }
  return { value: best, target };
}
function keyPhrases(card, max = 3) {
  const clauses = prep(card).split(/[.;:\n•—]|\/\/|, then |\bwhenever\b|\bwhen\b|\bif you do\b/i).map(clean).map((c) => c.replace(/^(~ )?(enters|attacks)( the battlefield)?\s*,?\s*/, "").replace(/^[\s,]+|[\s,]+$/g, "")).filter((c) => c.split(" ").length >= 3 && c.split(" ").length <= 16 && !/^(i|ii|iii|iv)( |$)/.test(c));
  return [...new Set(clauses)].slice(0, max);
}
function phraseQuery(phrase) {
  const w = phrase.split(" ").filter((x) => !["~", "#"].includes(x));
  let best = null, bestScore = 0;
  for (let n = 3; n >= 2; n--) {
    for (let i = 0; i + n <= w.length; i++) {
      const g = w.slice(i, i + n);
      const score = g.filter((x) => !STOP.has(x)).length + n * 0.1;
      if (score > bestScore && g.filter((x) => !STOP.has(x)).length >= 2) {
        best = g;
        bestScore = score;
      }
    }
  }
  return best ? `o:"${best.join(" ")}"` : null;
}
function relevantCombos(combos) {
  return combos.filter((c) => c.cards.length >= 2 && c.cards.length <= tuning.combos.maxCards && (!tuning.combos.infiniteOnly || c.produces.some((p) => /infinite/i.test(p))));
}
const comboMode = (deck) => deck.comboMode ?? tuning.combos.default;
function comboPieces(almost, deck) {
  const have = /* @__PURE__ */ new Set([...deck.commanders, ...deck.cards.filter((c) => c.board === "main").map((c) => c.name)]);
  const out = /* @__PURE__ */ new Map();
  for (const combo of relevantCombos(almost)) {
    const missing = combo.cards.filter((n) => !have.has(n));
    if (missing.length !== 1) continue;
    out.set(missing[0], [...out.get(missing[0]) || [], combo]);
  }
  return out;
}
function mainCards(deck) {
  return deck.cards.filter((c) => c.board === "main").map((c) => ({ card: cached(c.name), qty: c.qty })).filter((x) => x.card);
}
function isControlDeck(deck) {
  const v = deck.vision;
  const f = [...(v == null ? void 0 : v.goalFeatures) || [], ...(v == null ? void 0 : v.features) || [], ...(v == null ? void 0 : v.starred) || []];
  const avoid = new Set((v == null ? void 0 : v.goalAvoid) || []);
  return f.some((x) => tuning.balance.controlFeatures.includes(x) && !avoid.has(x));
}
function deckStats(deck) {
  var _a;
  const cards = mainCards(deck);
  const roles = Object.fromEntries(tuning.roles.map((r) => [r.key, 0]));
  const curve = Array(7).fill(0);
  const pips = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  const sources2 = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  let realLands = 0, mdfcs = 0, price = 0, mvSum = 0, nonlandCount = 0;
  const nonland = [];
  const gameChangers = [], massLandDenial = [], extraTurns = [], tutors = [];
  const all = [...cards, ...deck.commanders.map((n) => ({ card: cached(n), qty: 1 })).filter((x) => x.card)];
  for (const { card, qty } of all) {
    price += (card.priceUsd || 0) * qty;
    if (card.gameChanger) gameChangers.push(card.name);
    const flags = bracketFlagsOf(card);
    if (flags.includes("massLandDenial")) massLandDenial.push(card.name);
    if (flags.includes("extraTurn")) extraTurns.push(card.name);
    if (rolesOf(card).includes("tutor")) tutors.push(card.name);
    if (card.isLand) {
      realLands += qty;
      for (const m of card.producedMana) if (m in sources2) sources2[m] += qty;
      continue;
    }
    if (card.isMdfcLand) {
      mdfcs += qty;
      for (const m of card.producedMana) if (m in sources2) sources2[m] += qty * tuning.lands.mdfcLandValue;
    } else if (card.producedMana.length && rolesOf(card).includes("ramp")) {
      for (const m of card.producedMana) if (m in sources2) sources2[m] += qty * tuning.analytics.rockSourceValue;
    }
    if (deck.commanders.includes(card.name)) continue;
    nonland.push(card);
    nonlandCount += qty;
    mvSum += card.mv * qty;
    curve[Math.min(6, Math.round(card.mv))] += qty;
    for (const r of rolesOf(card)) if (r in roles) roles[r] += qty;
    for (const sym of card.manaCost.match(/\{[^}]+\}/g) || []) {
      for (const c of "WUBRG") if (sym.includes(c)) pips[c] += qty;
    }
  }
  const blue = isControlDeck(deck) && deck.commanders.some((n) => {
    var _a2;
    return (_a2 = cached(n)) == null ? void 0 : _a2.identity.includes("U");
  });
  const C = tuning.balance.counterAsRemoval;
  const counterTarget = ((_a = tuning.roles.find((r) => r.key === "counter")) == null ? void 0 : _a.target) ?? 2;
  const removalFromCounters = blue ? Math.min(C.cap, Math.max(0, roles.counter - counterTarget) * C.each) : 0;
  roles.removal += removalFromCounters;
  const size = cards.reduce((s, c) => s + c.qty, 0) + deck.commanders.length;
  return {
    size,
    nonland,
    roles,
    removalFromCounters,
    curve,
    realLands,
    mdfcs,
    lands: realLands + mdfcs * tuning.lands.mdfcLandValue,
    pips,
    sources: sources2,
    price,
    avgMv: nonlandCount ? mvSum / nonlandCount : 0,
    gameChangers,
    massLandDenial,
    extraTurns,
    tutors
  };
}
function targets(baseline2) {
  const roles = {};
  for (const r of tuning.roles) roles[r.key] = baseline2.deckCount ? baseline2.roles[r.key] ?? r.target : r.target;
  return {
    roles,
    curve: baseline2.deckCount ? baseline2.curve : tuning.defaults.curve,
    lands: baseline2.deckCount ? baseline2.lands : tuning.defaults.lands
  };
}
function deckNotes(stats, baseline2, identity) {
  const t = targets(baseline2);
  const notes = [];
  const progress = Math.min(1, stats.size / 100);
  const neverLight2 = (key) => tuning.analytics.neverLight.includes(key) || key === "counter" && false;
  for (const r of tuning.roles) {
    const want = t.roles[r.key] * Math.max(progress, 0.25);
    const have = stats.roles[r.key];
    if (want >= 1 && !neverLight2(r.key) && have / want < tuning.notes.lightBelow) notes.push(`Light on ${r.label.toLowerCase()} (${+have.toFixed(1)} of ${t.roles[r.key]})`);
    else if (t.roles[r.key] > 0 && have / t.roles[r.key] > tuning.notes.heavyAbove) notes.push(`Heavy on ${r.label.toLowerCase()} (${+have.toFixed(1)} vs ${t.roles[r.key]})`);
  }
  stats.curve.forEach((n, mv) => {
    const want = (t.curve[mv] || 0) * Math.max(progress, 0.25);
    if (n - want >= tuning.notes.curveHeavyBy) notes.push(`Heavy on ${mv === 6 ? "6+" : mv}-drops (${n} vs ~${Math.round(t.curve[mv] || 0)})`);
  });
  if (stats.size >= 60) {
    const landWant = t.lands;
    if (stats.lands < landWant - 2) notes.push(`Low on lands (${fmt(stats.lands)} of ${landWant})`);
  }
  for (const c of "WUBRG") {
    if (stats.pips[c] >= 8 && stats.realLands >= 20 && stats.sources[c] < stats.pips[c] / 3) {
      notes.push(`${colorName(c)} sources look thin for ${stats.pips[c]} ${colorName(c).toLowerCase()} pips`);
    }
  }
  return notes;
}
const fmt = (n) => Number.isInteger(n) ? String(n) : n.toFixed(1);
const colorName = (c) => ({ W: "White", U: "Blue", B: "Black", R: "Red", G: "Green" })[c] || c;
function bracketStatus(deck, stats, combos) {
  const rule = tuning.brackets[deck.bracket];
  const problems = [];
  if (stats.gameChangers.length > rule.gameChangers) problems.push(`${stats.gameChangers.length} Game Changers (limit ${rule.gameChangers})`);
  if (!rule.massLandDenial && stats.massLandDenial.length) problems.push(`Mass land denial: ${stats.massLandDenial.join(", ")}`);
  if (stats.extraTurns.length > rule.extraTurns) problems.push(`${stats.extraTurns.length} extra-turn cards`);
  if (stats.tutors.length > rule.tutors) problems.push(`${stats.tutors.length} tutors (limit ${rule.tutors})`);
  const two = relevantCombos(combos).filter((c) => c.cards.length === 2);
  if (!rule.twoCardCombos && two.length) problems.push(`Two-card combo: ${two[0].cards.join(" + ")}`);
  return { within: problems.length === 0, problems };
}
function bracketFlags(card, deck, stats, status, almost) {
  if (!status.within) return [];
  const rule = tuning.brackets[deck.bracket];
  const out = [];
  if (card.gameChanger && stats.gameChangers.length + 1 > rule.gameChangers) out.push("Game Changer");
  const flags = bracketFlagsOf(card);
  if (flags.includes("massLandDenial") && !rule.massLandDenial) out.push("Mass land denial");
  if (flags.includes("extraTurn") && stats.extraTurns.length + 1 > rule.extraTurns) out.push("Extra turns");
  if (rolesOf(card).includes("tutor") && stats.tutors.length + 1 > rule.tutors) out.push("Tutor limit");
  if (!rule.twoCardCombos && relevantCombos(almost).some((c) => c.cards.length === 2 && c.cards.includes(card.name))) out.push("Two-card combo");
  return out;
}
function isTutor(card) {
  var _a;
  if (card.isLand) return false;
  const t = card.oracle;
  if (/search your library for (a|an|up to \w+|any number of|two|three)? ?(\w+ )?(card|creature|artifact|enchantment|instant|sorcery|planeswalker|legendary|equipment|aura|permanent)s?\b/i.test(t) && !/search your library for (a|an|up to \w+|two)? ?(basic )?(land|forest|plains|island|swamp|mountain)/i.test(t)) return true;
  return rolesOf(card).includes("tutor") && !/\bland\b|forest|plains|island|swamp|mountain/i.test(((_a = t.match(/search your library for [^.]*/i)) == null ? void 0 : _a[0]) || "x land");
}
function isUbiquitous(card, cand) {
  if (card.isLand) return false;
  const P = tuning.phasing;
  const sig = (cand == null ? void 0 : cand.signals) || {};
  if ((sig["edhrec.synergy"] ?? 0) >= P.synergyCutoff || sig["spellbook.combo"]) return false;
  if (card.edhrecRank != null && card.edhrecRank <= P.ubiquitousRank) return true;
  return (sig["edhrec.inclusion"] ?? 0) >= P.ubiquitousInclusion && (sig["edhrec.synergy"] ?? 0) < 0.05;
}
function isGenericStaple(card, cand, themeHit = false) {
  if (card.isLand) return false;
  const P = tuning.phasing;
  if (isUbiquitous(card, cand) || isTutor(card)) return true;
  const roles = rolesOf(card);
  if (!roles.some((r) => P.stapleRoles.includes(r))) return false;
  const sig = (cand == null ? void 0 : cand.signals) || {};
  if ((sig["edhrec.synergy"] ?? 0) >= P.synergyCutoff) return false;
  if (sig["spellbook.combo"] || sig["edhrec.theme"] || themeHit) return false;
  return true;
}
function staplePhase(deck, pool) {
  const P = tuning.phasing;
  let core = 0;
  for (const dc of deck.cards) {
    if (dc.board !== "main") continue;
    const c = cached(dc.name);
    if (!c || c.isLand) continue;
    if (!isGenericStaple(c, pool.get(c.name))) core += dc.qty;
  }
  if (core <= P.coreUntil) return 0;
  return Math.min(1, (core - P.coreUntil) / Math.max(1, P.rampUp));
}
function steerFeatures(card) {
  return steeringFeatures(card).filter((f) => !f.startsWith("role:") && !f.startsWith("type:") && f !== "theme:transform");
}
const dfCache = /* @__PURE__ */ new WeakMap();
let otagVersion = 0;
function bumpOtagVersion() {
  otagVersion++;
}
function poolStats(cards) {
  const hit = dfCache.get(cards);
  if (hit && hit.otagKey === otagVersion) return hit;
  const df = /* @__PURE__ */ new Map();
  for (const c of cards) for (const f of new Set(steerFeatures(c))) df.set(f, (df.get(f) || 0) + 1);
  const out = { n: cards.length, df, otagKey: otagVersion };
  dfCache.set(cards, out);
  return out;
}
function momentum(deck, pool) {
  const S = tuning.steering;
  const { n, df } = poolStats(pool);
  const idf = (f) => {
    const share = Math.max(1, df.get(f) || 0) / Math.max(1, n);
    return Math.max(S.commonFloor, Math.min(1, Math.log(1 / share) / Math.log(1 / S.rareShare)));
  };
  const pull = /* @__PURE__ */ new Map();
  const accepts = [];
  let age = 0;
  for (let i = deck.history.length - 1; i >= 0 && age < S.window; i--) {
    const a = deck.history[i];
    let sign = 0;
    if (a.kind === "swipe") sign = a.dir === "right" ? S.accept : a.dir === "up" ? S.maybe : S.skip;
    else if (a.kind === "add") sign = S.add;
    else if (a.kind === "superLike") sign = S.superLike;
    else continue;
    const name = a.kind === "swipe" || a.kind === "add" || a.kind === "superLike" ? a.name : "";
    const card = cached(name);
    if (!card) {
      age++;
      continue;
    }
    const w = sign * Math.pow(0.5, age / S.halfLife);
    const feats = new Set(steerFeatures(card));
    for (const f of feats) pull.set(f, (pull.get(f) || 0) + w);
    if (sign > 0) accepts.push({ name: card.name, w, feats });
    age++;
  }
  if (!pull.size) return void 0;
  return { pull, accepts, idf };
}
function steerScore(card, m) {
  const S = tuning.steering;
  const feats = steerFeatures(card);
  if (!feats.length) return { value: 0 };
  let s = 0;
  for (const f of feats) {
    const p = m.pull.get(f);
    if (p) s += p * m.idf(f);
  }
  const value = Math.tanh(s / S.scale);
  let because, via, best = 0;
  for (const a of m.accepts) {
    let c = 0, top = 0, topF = "";
    for (const f of feats) if (a.feats.has(f)) {
      const v = a.w * m.idf(f);
      c += v;
      if (v > top || v === top && f.startsWith("otag:")) {
        top = v;
        topF = f;
      }
    }
    if (c > best) {
      best = c;
      because = a.name;
      via = topF;
    }
  }
  return best >= S.reasonMin && value > 0 ? { value, because, via } : { value };
}
function isSideTheme(f) {
  return f.startsWith("theme:") && isThemeKey(f.slice(6));
}
function sideTheme(deck, m, minAccepts, includeDismissed = false) {
  var _a, _b;
  if (!m) return void 0;
  const S = tuning.steering;
  const own = /* @__PURE__ */ new Set([...((_a = deck.vision) == null ? void 0 : _a.goalFeatures) || [], ...((_b = deck.vision) == null ? void 0 : _b.features) || [], ...includeDismissed ? [] : deck.dismissedThemes || []]);
  const count = /* @__PURE__ */ new Map();
  for (const a of m.accepts) for (const f of a.feats) {
    if (own.has(f) || !isSideTheme(f) || m.idf(f) < S.sideMinIdf) continue;
    count.set(f, (count.get(f) || 0) + 1);
  }
  let best, bestV = 0;
  for (const [f, n] of count) {
    if (n < minAccepts) continue;
    const v = (m.pull.get(f) || 0) * m.idf(f);
    if (v > bestV) {
      bestV = v;
      best = { feature: f, count: n };
    }
  }
  return best;
}
function featureSimilarity(a, b) {
  const A = new Set(a.filter((f) => !f.startsWith("role:"))), B = new Set(b.filter((f) => !f.startsWith("role:")));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}
const spiceLevel = (deck) => Math.min(5, Math.max(1, deck.spice ?? tuning.spice.default));
const spiceOf = (deck) => tuning.spice.levels[spiceLevel(deck)];
function deckFeatureCounts(deck, lookup) {
  var _a, _b, _c;
  const m = /* @__PURE__ */ new Map();
  for (const dc of deck.cards) {
    if (dc.board !== "main") continue;
    const c = lookup(dc.name);
    if (!c || c.isLand) continue;
    for (const f of featuresOf(c)) if (isMechanic(f)) m.set(f, (m.get(f) || 0) + dc.qty);
  }
  for (const n of deck.commanders) {
    const c = lookup(n);
    if (c) {
      for (const f of featuresOf(c)) if (isMechanic(f)) m.set(f, (m.get(f) || 0) + 3);
    }
  }
  const starred = new Set(((_a = deck.vision) == null ? void 0 : _a.starred) || []);
  for (const f of [...((_b = deck.vision) == null ? void 0 : _b.features) || [], ...((_c = deck.vision) == null ? void 0 : _c.goalFeatures) || []]) {
    const n = tuning.direction.seedCount * (starred.has(f) ? tuning.direction.perfectMultiplier : 1);
    m.set(f, (m.get(f) || 0) + n);
  }
  return m;
}
const isMechanic = (f) => f.startsWith("sub:") || f.startsWith("kw:") || f.startsWith("theme:") || f.startsWith("otag:");
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) % 1e4 / 1e4;
}
const themeWordCache = /* @__PURE__ */ new Map();
function themeWords(theme) {
  const hit = themeWordCache.get(theme);
  if (hit) return hit;
  const w = themeWordsRaw(theme);
  if (themeWordCache.size > 50) themeWordCache.clear();
  themeWordCache.set(theme, w);
  return w;
}
function themeWordsRaw(theme) {
  const stop = /* @__PURE__ */ new Set(["the", "and", "with", "deck", "for", "that", "cards", "card", "lots", "more", "want", "like"]);
  return theme.toLowerCase().split(/[^a-z0-9+/-]+/).filter((w) => w.length > 2 && !stop.has(w));
}
function affinityScore(features, deck, settings) {
  if (!features.length) return { value: 0, top: "" };
  let sum = 0, best = 0, top = "";
  for (const f of features) {
    const v = (deck.affinity[f] || 0) + tuning.learning.globalShare * (settings.globalAffinity[f] || 0);
    sum += v;
    if (v > best) {
      best = v;
      top = f;
    }
  }
  return { value: Math.max(-1, Math.min(1, sum / Math.sqrt(features.length) / tuning.learning.clamp)), top };
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const tutorCache = /* @__PURE__ */ new WeakMap();
function tutorCount(deck) {
  let n = tutorCache.get(deck);
  if (n === void 0) {
    n = deck.cards.filter((dc) => dc.board === "main" && (() => {
      const c = cached(dc.name);
      return !!c && isTutor(c);
    })()).length;
    tutorCache.set(deck, n);
  }
  return n;
}
const goalCountCache = /* @__PURE__ */ new WeakMap();
function goalCardCount(deck, gf) {
  const hit = goalCountCache.get(deck);
  if (hit !== void 0) return hit;
  let n = 0;
  for (const dc of deck.cards) {
    if (dc.board !== "main") continue;
    const c = cached(dc.name);
    if (c && !c.isLand && featuresOf(c).some((f) => gf.includes(f))) n += dc.qty;
  }
  goalCountCache.set(deck, n);
  return n;
}
const featureLabel = (f) => cap(rawFeatureLabel(f));
const chipLabel = (f) => {
  const t = themeOfFeature(f);
  return t ? themeLabel(t) : plainChipLabel(f);
};
const plainChipLabel = (f) => rawFeatureLabel(f).replace(/ cards$/, "").replace(/(^|[\s/(-])([a-z])/g, (_, p, c) => p + c.toUpperCase()).replace(/\b(Etb|Ltb|Mv)\b/g, (m) => m.toUpperCase());
const CHIP_SYNONYMS = {
  "flicker creature": "blink",
  flicker: "blink",
  "flicker permanent": "blink",
  "sacrifice outlet": "sacrifice",
  "free sacrifice outlet": "sacrifice",
  "life gain": "lifegain",
  "lifegain matter": "lifegain",
  "lifegains matter": "lifegain",
  reanimation: "reanimate"
};
const chipKey = (f) => {
  const t = themeOfFeature(f);
  if (t) return t;
  const k = chipLabel(f).toLowerCase().replace(/s matter$/, "").replace(/s$/, "");
  return CHIP_SYNONYMS[k] ?? k;
};
const rawFeatureLabel = (f) => {
  var _a;
  const [kind, v] = f.split(":");
  if (kind === "role") return ((_a = tuning.roles.find((r) => r.key === v)) == null ? void 0 : _a.label.toLowerCase()) || v;
  if (kind === "mv") return `${v}-drops`;
  if (kind === "otag" && themeOfFeature(f)) return themeLabel(themeOfFeature(f));
  if (kind === "otag") return v.startsWith("synergy-") ? `${v.slice(8)}s matter` : v.replace(/-/g, " ");
  if (kind === "theme") return isThemeKey(v) ? themeLabel(v) : `${v} cards`;
  if (kind === "sub" || kind === "kw") return `${v} cards`;
  return v + (kind === "type" ? "s" : "");
};
function skipState(deck, name) {
  var _a;
  if (!deck.skipped.includes(name)) return null;
  const s = ((_a = deck.skips) == null ? void 0 : _a[name]) ?? { n: 1, at: 0 };
  if (s.n >= 2) return "blacklisted";
  return (deck.swipeCount ?? 0) - s.at < tuning.feed.resurfaceAfter ? "skipped" : null;
}
function passedSignpost(deck, name) {
  var _a;
  const v = deck.vision;
  if (!((_a = v == null ? void 0 : v.passed) == null ? void 0 : _a.includes(name))) return false;
  return (deck.swipeCount ?? 0) - (v.passedAt ?? 0) < tuning.feed.resurfaceAfter;
}
function excluded(card, deck, stats, identity) {
  if (deck.cards.some((c) => c.name === card.name) && !/^Basic/.test(card.typeLine)) return "in deck";
  const skip = skipState(deck, card.name);
  if (skip) return skip;
  if (passedSignpost(deck, card.name)) return "passed signpost";
  if (deck.commanders.includes(card.name) || deck.companion === card.name) return "commander";
  if (!fitsIdentity(card, identity)) return "colors";
  if (!card.legalCommander) return "not legal";
  if (deck.companion) {
    const others = deck.companion.startsWith("Umori") ? deck.cards.filter((c) => c.board === "main").map((c) => cached(c.name)).filter((c) => !!c) : [];
    const why = companionBlock(card, deck.companion, others);
    if (why) return "companion";
  }
  if (deck.budgetCard && (card.priceUsd ?? 0) > deck.budgetCard) return "over card budget";
  if (deck.budgetDeck && (card.priceUsd ?? 0) > deck.budgetDeck - stats.price) return "over deck budget";
  return null;
}
function scoreCard(card, cand, ctx, full = true) {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i;
  const w = { ...tuning.weights, ...spiceOf(ctx.deck).weights, ...ctx.weights || {} };
  const signals = { ...(cand == null ? void 0 : cand.signals) || {} };
  const reasons = [];
  const t = targets(ctx.baseline);
  const roles = rolesOf(card);
  let gap = 0, gapRole = "";
  for (const r of roles) {
    const want = t.roles[r] || 0;
    if (!want) continue;
    const g = Math.max(0, want - (ctx.stats.roles[r] || 0)) / want;
    if (g > gap) {
      gap = g;
      gapRole = r;
    }
  }
  if (gap > 0) {
    signals.roleGap = gap;
    const label = tuning.roles.find((r) => r.key === gapRole).label;
    full && reasons.push(`Fills ${label.toLowerCase()} (${+ctx.stats.roles[gapRole].toFixed(1)} of ${t.roles[gapRole]})`);
  }
  if (!roles.length && !card.isLand) signals.noRole = 1;
  if (roles.includes("counter") && !roles.includes("removal") && (ctx.stats.roles.counter || 0) >= (t.roles.counter || 0) && !isControlDeck(ctx.deck)) signals.extraCounter = 1;
  if (!card.isLand) {
    const b = Math.min(6, Math.round(card.mv));
    const totalTarget = t.curve.reduce((a, x) => a + x, 0) || 1;
    const nonland = ctx.stats.curve.reduce((a, x) => a + x, 0);
    const progress = nonland / totalTarget;
    const want = t.curve[b] || 0;
    const fill = want ? ctx.stats.curve[b] / want : 1;
    if (ctx.stats.curve[b] >= want && want >= 0 && nonland > 10) signals.curveOver = Math.min(1, (ctx.stats.curve[b] - want + 1) / 3);
    else if (fill < progress) signals.curveFit = Math.min(1, progress - fill);
  }
  const aff = affinityScore(featuresOf(card), ctx.deck, ctx.settings);
  if (aff.value) signals.affinity = aff.value;
  if (aff.value > 0.15 && aff.top) full && reasons.push(`You've been picking ${featureLabel(aff.top)}`);
  if (ctx.momentum && w.steer && !card.isLand) {
    const st = steerScore(card, ctx.momentum);
    if (st.value) signals.steer = st.value;
    if (st.because) full && reasons.unshift(`Because you added ${st.because}${st.via ? ` (${featureLabel(st.via)})` : ""}`);
  }
  if (ctx.deckFeatures && ctx.deckFeatures.size) {
    const mine = featuresOf(card).filter(isMechanic);
    let sum = 0;
    const shared = [];
    for (const f of mine) {
      const n = ctx.deckFeatures.get(f) || 0;
      if (n >= 2) {
        const sat = tuning.learning.saturateAt;
        const v = n <= sat ? Math.min(1, n / 6) : Math.max(0.2, 1 - (n - sat) / sat);
        sum += v;
        shared.push(f);
      }
    }
    if (sum > 0) {
      signals.mechanicOverlap = Math.min(1, sum / Math.sqrt(Math.max(1, mine.length)));
      full && reasons.push(`Shares ${shared.slice(0, 3).map(featureLabel).join(", ")} with your picks`);
    }
  }
  const gf = (((_a = ctx.deck.vision) == null ? void 0 : _a.goalFeatures) || []).filter((f) => !f.startsWith("role:"));
  if (gf.length && !card.isLand) {
    const hits = featuresOf(card).filter((f) => gf.includes(f));
    if (hits.length) {
      const G = tuning.goal.feed;
      const have = goalCardCount(ctx.deck, gf);
      let fade = have <= G.fadeFrom ? 1 : Math.max(G.fadeFloor, 1 - (1 - G.fadeFloor) * (have - G.fadeFrom) / Math.max(1, G.fadeTo - G.fadeFrom));
      if (ctx.momentum) {
        const S = tuning.steering;
        const p = Math.min(0, ...hits.map((f) => ctx.momentum.pull.get(f) || 0));
        if (p < 0) fade *= Math.max(S.goalRelaxFloor, 1 / (1 - p / S.goalRelaxAt));
      }
      signals.goal = fade;
      full && reasons.unshift(`On your goal: ${hits.slice(0, 2).map(featureLabel).join(", ")}`);
    }
  }
  const avoid = ((_b = ctx.deck.vision) == null ? void 0 : _b.goalAvoid) || [];
  if (avoid.length && !card.isLand) {
    const hits = featuresOf(card).filter((f) => avoid.includes(f));
    if (hits.length) {
      signals.goalAvoid = 1;
      full && reasons.push(`Your goal says no to ${featureLabel(hits[0])}`);
    }
  }
  const vf = [...((_c = ctx.deck.vision) == null ? void 0 : _c.features) || [], ...((_d = ctx.deck.vision) == null ? void 0 : _d.goalFeatures) || []];
  if (vf.length) {
    const hits = featuresOf(card).filter((f) => vf.includes(f));
    const star = new Set(((_e = ctx.deck.vision) == null ? void 0 : _e.starred) || []);
    const starHits = hits.filter((f) => star.has(f));
    const normal = hits.filter((f) => !star.has(f));
    if (normal.length) signals.vision = Math.min(1, normal.length / 2);
    if (starHits.length) signals.visionPerfect = Math.min(1, starHits.length / 2);
    if (hits.length && full) {
      const label = [...starHits.map((f) => "★ " + featureLabel(f)), ...normal.map(featureLabel)].slice(0, 3).join(", ");
      full && reasons.unshift(`${starHits.length ? "Perfect fit for" : "Fits"} your vision: ${label}`);
    }
  }
  if (!card.isLand && ((_g = (_f = ctx.deck.vision) == null ? void 0 : _f.perfect) == null ? void 0 : _g.length)) {
    const targets2 = ctx.deck.vision.perfect.map((n) => cached(n)).filter(Boolean);
    const m = lookingForMatch(card, targets2);
    if (m.value > 0) signals.lookingFor = m.value;
    if (m.target && m.value >= tuning.lookingFor.minToShow) full && reasons.unshift(`Like your 🎯 ${m.target.name}`);
  }
  if (!card.edhrecRank || card.edhrecRank > tuning.spice.deepCutRank) {
    signals["spice.deepcut"] = 1;
    if (spiceLevel(ctx.deck) >= 3) full && reasons.push("Deep cut: rarely played");
  }
  const words = themeWords(ctx.deck.theme);
  if (words.length) {
    const text = (card.oracle + " " + card.typeLine + " " + card.name).toLowerCase();
    const hits = words.filter((x) => text.includes(x.replace(/s$/, "")));
    if (hits.length) {
      signals.theme = Math.min(1, hits.length / Math.min(2, words.length));
      full && reasons.push(`Matches your theme: ${hits.join(", ")}`);
    }
  }
  if (ctx.settings.collectionOn && ctx.settings.collection.some((n) => norm(n) === norm(card.name))) {
    signals.owned = 1;
    full && reasons.push("You own it");
  }
  if (ctx.deck.budgetDeck && card.priceUsd) {
    const remaining = Math.max(1, ctx.deck.budgetDeck - ctx.stats.price);
    const slotsLeft = Math.max(1, 100 - ctx.stats.size);
    if (card.priceUsd > remaining / slotsLeft * 4) signals.nearBudget = Math.min(1, card.priceUsd / remaining);
  }
  if (ctx.phase !== void 0 && isGenericStaple(card, cand, !!signals.theme)) {
    const P = tuning.phasing;
    signals.staplePhase = 1;
    const tutor = isTutor(card);
    const early = tutor ? P.tutorPenalty : isUbiquitous(card, cand) ? P.ubiquitousPenalty : P.earlyPenalty;
    const late = tutor ? tutorCount(ctx.deck) >= P.tutorCap ? P.tutorPenalty : P.tutorLatePenalty : P.latePenalty;
    w.staplePhase = early * (1 - ctx.phase) + late * ctx.phase;
    if (signals.roleGap) {
      signals.roleGap *= ctx.phase;
      if (!signals.roleGap) reasons.splice(reasons.findIndex((r) => r.startsWith("Fills")), 1);
    }
  }
  const combos = (_h = ctx.comboMap) == null ? void 0 : _h.get(card.name);
  if (combos == null ? void 0 : combos.length) {
    const mode = comboMode(ctx.deck);
    const partners = combos[0].cards.filter((n) => n !== card.name).join(" + ");
    if (mode === "off") {
      signals.comboOff = 1;
      delete signals["spellbook.combo"];
    }
    if (mode === "seek") signals.comboSeek = 1;
    full && reasons.unshift(`Completes an infinite combo with ${partners}${combos[0].produces[0] ? ` (${combos[0].produces[0]})` : ""}`);
  }
  if ((_i = ctx.recent) == null ? void 0 : _i.length) {
    const mine = featuresOf(card);
    const sim = Math.max(...ctx.recent.map((r) => featureSimilarity(mine, r)));
    if (sim > tuning.feed.recentSimilarity) signals.recentSimilar = sim;
  }
  if (!card.isLand && !gf.length) {
    const N2 = tuning.feed.noGoal;
    w["edhrec.synergy"] = (w["edhrec.synergy"] ?? 0) * N2.synergyBoost;
    const vouched = Object.entries((cand == null ? void 0 : cand.signals) || {}).some(([k, v]) => v > 0 && /^(edhrec|userDecks|history|spellbook)\./.test(k));
    const fits = signals.vision || signals.visionPerfect || signals.lookingFor || (signals.steer ?? 0) > 0 || signals.theme || signals.owned;
    if (!vouched && !fits && spiceLevel(ctx.deck) <= N2.unbackedUpToSpice) signals.unbacked = 1;
  }
  signals.jitter = hash(card.name + ctx.deck.id + Math.floor(ctx.deck.history.length / tuning.feed.jitterReshuffleEvery));
  let score = 0;
  for (const [k, v] of Object.entries(signals)) score += v * (w[k] ?? 0);
  if (!full) return { card, score, signals, reasons, roles };
  const all = [...(cand == null ? void 0 : cand.reasons) || [], ...reasons];
  const ordered = spiceLevel(ctx.deck) >= 3 ? [...all.filter((r) => !/EDHREC decks|budget list/.test(r)), ...all.filter((r) => /EDHREC decks|budget list/.test(r))] : all;
  return { card, score, signals, reasons: ordered, roles };
}
function rank(cards, pool, ctx, identity) {
  if (ctx.momentum === void 0) ctx = { ...ctx, momentum: momentum(ctx.deck, cards) ?? null };
  const ranked = cards.filter((c) => !excluded(c, ctx.deck, ctx.stats, identity)).map((c) => scoreCard(c, pool.get(c.name), ctx, false)).sort((a, b) => b.score - a.score);
  const top = Math.min(ranked.length, tuning.feed.reasonsTop);
  for (let i = 0; i < top; i++) ranked[i] = scoreCard(ranked[i].card, pool.get(ranked[i].card.name), ctx);
  return ranked;
}
function pickNext(ranked, rng2 = Math.random, explore = tuning.feed.explore, depth = tuning.feed.exploreDepth, topN = tuning.feed.sampleTopN, temperature = tuning.feed.temperature) {
  if (!ranked.length) return void 0;
  if (rng2() < explore) return ranked[Math.floor(rng2() * Math.min(depth, ranked.length))];
  if (temperature <= 0 || topN <= 1) return ranked[0];
  const top = ranked.slice(0, topN);
  const weights = top.map((s) => Math.exp((s.score - top[0].score) / temperature));
  let r = rng2() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < top.length; i++) if ((r -= weights[i]) <= 0) return top[i];
  return top[0];
}
function pickFeed(ranked, deck, m, rng2 = Math.random, explore, depth, gapRole) {
  var _a, _b, _c, _d;
  const S = tuning.steering;
  const n = deck.swipeCount ?? 0;
  const B = tuning.balance;
  const sideSlot = S.sideEvery > 0 && (((_b = (_a = deck.vision) == null ? void 0 : _a.goalFeatures) == null ? void 0 : _b.length) || 0) > 0 && n % S.sideEvery === S.sideEvery - 1;
  if (gapRole && B.every > 0 && n % B.every === B.every - 1 && !sideSlot) {
    const pick = ranked.find((r) => r.roles.includes(gapRole));
    if (pick) return pick;
  }
  if (S.sideEvery > 0 && (((_d = (_c = deck.vision) == null ? void 0 : _c.goalFeatures) == null ? void 0 : _d.length) || 0) > 0 && n % S.sideEvery === S.sideEvery - 1) {
    const side = sideTheme(deck, m, S.sideMinAccepts);
    if (side) {
      const pick = ranked.find((r) => featuresOf(r.card).includes(side.feature) && !r.signals.goal);
      if (pick) return pick;
    } else {
      const off = ranked.filter((r) => !r.signals.goal);
      const pick = pickNext(off, rng2, 0, 1, tuning.feed.sampleTopN * 2);
      if (pick) return pick;
    }
  }
  return pickNext(ranked, rng2, explore, depth);
}
function learn(deckAff, globalAff, features, signal) {
  const L = tuning.learning;
  const d = {}, g = { ...globalAff };
  for (const [k, v] of Object.entries(deckAff)) if (Math.abs(v * L.decay) > 0.01) d[k] = v * L.decay;
  const clamp = (x) => Math.max(-L.clamp, Math.min(L.clamp, x));
  for (const f of features) {
    d[f] = clamp((d[f] || 0) + signal * L.deckRate);
    g[f] = clamp((g[f] || 0) + signal * L.globalRate);
  }
  return { deck: d, global: g };
}
function mechanicQuery(f) {
  const [kind, v] = f.split(":");
  if (kind === "sub") return `t:${v}`;
  if (kind === "kw") return `keyword:"${v}"`;
  const t = themeOfFeature(f);
  return t ? themeDef(t).query : null;
}
async function deepCuts(ctx) {
  const pages = spiceOf(ctx.deck).deepPages;
  if (!pages) return [];
  const counts = deckFeatureCounts(ctx.deck, cached);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, tuning.spice.topMechanics);
  const out = [];
  for (const [f] of top) {
    const q = mechanicQuery(f);
    if (!q) continue;
    const cards = await search(`${q} id<=${identityQuery(ctx.identity)} f:commander -t:land${companionQuery(ctx.deck.companion)}`, pages, "random");
    for (const c of cards) out.push({ name: c.name, signals: {}, reasons: [] });
  }
  return out;
}
const spiceSource = { id: "spice", label: "Deep cuts", gather: deepCuts, refresh: deepCuts };
function goalQueries(features) {
  return features.filter((f) => !f.startsWith("role:")).map((f) => f.startsWith("otag:") ? `otag:${f.slice(5)}` : mechanicQuery(f)).filter((q) => !!q).slice(0, tuning.goal.feed.maxMechanics);
}
async function gather$1(ctx) {
  var _a, _b;
  const qs = goalQueries(((_a = ctx.deck.vision) == null ? void 0 : _a.goalFeatures) || []);
  const out = /* @__PURE__ */ new Map();
  for (const q of qs) {
    const tag2 = (_b = /^otag:([a-z0-9-]+)$/.exec(q)) == null ? void 0 : _b[1];
    const cards = await search(`${q} id<=${identityQuery(ctx.identity)} f:commander -t:land${companionQuery(ctx.deck.companion)}`, tuning.goal.feed.searchPages);
    for (const c of cards) {
      if (tag2) addCardOtags(c.name, [tag2]);
      if (!out.has(c.name)) out.set(c.name, { name: c.name, signals: {}, reasons: [] });
    }
  }
  return [...out.values()];
}
const goalSource = { id: "goal", label: "Your goal", gather: gather$1, refresh: gather$1 };
const FINISH = /\b(swing|win|kill|finish|attack|beat|overrun|alpha|one[- ]shot|close (it|the game)|drain|burn (them|everyone)|lethal|take over)/;
const strip = (p) => p.replace(/['\u2018\u2019]/g, "");
const esc = (p) => p.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
function phraseFeatures(t) {
  const starts = (p) => new RegExp("(^|[^a-z])" + esc(strip(p))).test(t);
  const found = /* @__PURE__ */ new Map();
  const hit = (f, len) => found.set(f, Math.max(found.get(f) || 0, len));
  for (const [phrase, ts] of Object.entries(tuning.goal.otags)) if (starts(phrase)) ts.forEach((x) => hit("otag:" + x, phrase.length));
  for (const tag2 of tuning.steering.otags) if (starts(tag2.replace(/-/g, " ")) || starts(tag2)) hit("otag:" + tag2, tag2.length);
  for (const [phrase, feats] of Object.entries(tuning.goal.keywords)) if (starts(phrase)) feats.forEach((f) => hit(f, phrase.length));
  if (found.has("otag:graveyard-hate") && !/\b(my|mine|own)\b/.test(t)) for (const f of ["otag:self-mill", "otag:reanimate", "otag:recursion", "theme:graveyard", "otag:mill", "theme:mill"]) found.delete(f);
  return [...found].sort((a, b) => b[1] - a[1] || Number(b[0].startsWith("otag:")) - Number(a[0].startsWith("otag:"))).map(([f]) => f);
}
let lexicon = null;
function lex() {
  if (lexicon) return lexicon;
  const G = tuning.goal;
  const phrases = [
    ...Object.keys(G.otags),
    ...Object.keys(G.keywords),
    ...Object.keys(G.synonyms),
    ...Object.values(G.synonyms).flat(),
    ...tuning.steering.otags.map((x) => x.replace(/-/g, " ")),
    ...G.chips.map((c) => c.toLowerCase())
  ];
  const words = new Set(phrases.flatMap((p) => strip(p).split(/[^a-z]+/)).filter((w) => w.length >= 3));
  for (const w of COMMON) words.add(w);
  const synMap = /* @__PURE__ */ new Map();
  for (const [canon, vs] of Object.entries(G.synonyms)) for (const v of vs) synMap.set(strip(v), canon);
  const alts = [...synMap.keys()].sort((a, b) => b.length - a.length).map(esc);
  lexicon = {
    words,
    synMap,
    stems: [...words].filter((w) => w.length >= 4),
    long: [...words].filter((w) => w.length >= 5),
    syn: new RegExp(`(^|[^a-z0-9+/])(${alts.join("|")})(?![a-z])`, "g")
  };
  return lexicon;
}
const COMMON = [
  "drawn",
  "these",
  "those",
  "their",
  "there",
  "where",
  "every",
  "would",
  "could",
  "should",
  "which",
  "other",
  "about",
  "after",
  "again",
  "while",
  "until",
  "until",
  "start",
  "games",
  "great",
  "cards",
  "card",
  "spells",
  "plays",
  "stuff",
  "thing",
  "things",
  "turns",
  "times",
  "board",
  "build",
  "built",
  "large",
  "small",
  "still",
  "stack",
  "match",
  "makes",
  "lives",
  "leave",
  "loves",
  "force",
  "trade",
  "early",
  "later",
  "mostly",
  "never",
  "maybe",
  "lethal",
  "opponent",
  "opponents",
  "people",
  "player",
  "players",
  "everyone",
  "everybody",
  "value",
  "grind",
  "having",
  "giving",
  "using",
  "being"
];
function dist(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let row = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      row = Math.min(row, d[i][j]);
    }
    if (row > max) return max + 1;
  }
  return d[a.length][b.length];
}
function fixWord(w) {
  const L = lex();
  if (w.length < 5 || L.words.has(w) || L.stems.some((s) => w.startsWith(s))) return w;
  const max = w.length >= 8 ? 2 : 1;
  let best = "", bestD = max + 1, tie = false;
  for (const k of L.long) {
    const d = Math.min(dist(w, k, max), w.length > k.length ? dist(w.slice(0, k.length), k, max) : max + 1);
    if (d < bestD) {
      best = k;
      bestD = d;
      tie = false;
    } else if (d === bestD && k !== best) tie = true;
  }
  return bestD <= max && !tie ? best : w;
}
function normalizeGoal(text) {
  let t = strip(text.toLowerCase()).replace(/&/g, " and ").replace(/\s+/g, " ");
  t = t.replace(/[a-z]+/g, fixWord);
  const L = lex();
  return t.replace(L.syn, (_m, pre, v) => pre + (L.synMap.get(v) ?? v));
}
const NEGATE = /\b(?:no|not|without|dont|do not|doesnt|does not|never|avoid|stop|hate|hating|anti|against|shut down|instead of)\b/;
const AGAINST = /\b(?:stop|hate|hating|anti|against|shut down)\b/;
const DENIAL = /* @__PURE__ */ new Set(["otag:graveyard-hate", "otag:counterspell", "role:counter", "otag:tax", "theme:stax", "otag:symmetrical", "role:removal", "otag:spot-removal", "role:wipe", "otag:board-wipe", "otag:pillowfort", "otag:hand-disruption", "otag:fog"]);
const HATE = [[/^(?:otag:(?:self-mill|reanimate|recursion)|theme:graveyard)$/, "otag:graveyard-hate"], [/^(?:theme:spells|otag:cast-trigger)$/, "otag:counterspell"]];
const LEAD = /\b(i want to|id like to|i wanna|my deck should|the deck should|want to)\b/g;
const SPLIT = /[,;.!]|\b(?:and then|then|before|after|so that|so|until|while|to|and|by|into)\b/;
function phraseRead(text) {
  const avoid = /* @__PURE__ */ new Set();
  const steps = [];
  const t = normalizeGoal(text);
  for (const clause of t.split(/[,;.!:]|\bbut\b|\bjust\b|\binstead\b/)) {
    const neg = NEGATE.exec(clause);
    const end = neg ? clause.slice(neg.index).search(/\band\b/) : -1;
    const negEnd = neg ? end < 0 ? clause.length : neg.index + end : 0;
    const pos = (neg ? clause.slice(0, neg.index) + " , " + clause.slice(negEnd) : clause).replace(LEAD, " ");
    if (neg) {
      const rest = clause.slice(neg.index, negEnd);
      const hate = AGAINST.test(neg[0]);
      const fs = phraseFeatures(rest);
      const wanted = hate ? fs.filter((f) => DENIAL.has(f)) : [];
      for (const f of fs) {
        const h = hate && HATE.find(([re]) => re.test(f));
        if (h) {
          if (!wanted.includes(h[1])) wanted.push(h[1]);
          avoid.add(f);
        } else if (!wanted.includes(f)) avoid.add(f);
        if (hate && f === "otag:graveyard-hate") ["otag:self-mill", "otag:reanimate", "otag:recursion", "theme:graveyard"].forEach((x) => avoid.add(x));
      }
      if (wanted.length) steps.push({ text: rest.trim(), features: wanted, role: "engine" });
    }
    for (const p of pos.split(SPLIT).map((x) => x == null ? void 0 : x.trim()).filter((x) => !!x && x.length > 1)) {
      const features = phraseFeatures(p).filter((f) => !avoid.has(f));
      if (features.length) steps.push({ text: p, features, role: "engine" });
    }
  }
  steps.forEach((x, i) => {
    if (FINISH.test(x.text) || i === steps.length - 1 && steps.length > 1) x.role = "finisher";
  });
  return { steps: steps.map((x) => ({ ...x, features: x.features.filter((f) => !avoid.has(f)) })).filter((x) => x.features.length), avoid: [...avoid], tribes: [] };
}
function readGoal(text) {
  return phraseRead(text);
}
function goalAvoid(text) {
  return text.trim() ? readGoal(text).avoid : [];
}
function goalFeatures(text, pool = [], given) {
  const t = text.toLowerCase();
  if (!t.trim()) return [];
  const out = [];
  const add = (f) => {
    if (!out.includes(f)) out.push(f);
  };
  const read = readGoal(text);
  const avoid = new Set(read.avoid);
  const steps = read.steps.map((x) => x.features);
  for (let i = 0; steps.some((f) => f[i]); i++) for (const f of steps) if (f[i]) add(f[i]);
  phraseFeatures(normalizeGoal(text)).filter((f) => !avoid.has(f)).forEach(add);
  const subs = new Set(pool.flatMap((c) => (c.typeLine.split(" — ")[1] || "").toLowerCase().split(/\s+/).filter(Boolean)));
  for (const w of read.tribes) if (!pool.length || subs.has(w)) add("sub:" + w);
  for (const raw of t.split(/[^a-z-]+/)) {
    for (const w of singulars(raw)) if (w.length > 2 && subs.has(w)) add("sub:" + w);
  }
  return out;
}
function singulars(w) {
  const out = [w];
  if (w.endsWith("ves")) out.push(w.slice(0, -3) + "f");
  if (w.endsWith("ies")) out.push(w.slice(0, -3) + "y");
  if (w.endsWith("es")) out.push(w.slice(0, -2));
  if (w.endsWith("s")) out.push(w.slice(0, -1));
  if (w === "men") out.push("man");
  return out;
}
function goalVision(text, pool = []) {
  const avoid = goalAvoid(text);
  return { goal: text.trim() || void 0, goalFeatures: goalFeatures(text, pool), goalAvoid: avoid.length ? avoid : void 0 };
}
async function collect(opts) {
  const log = opts.log || (() => {
  });
  const db = await getCards(opts.commanders);
  const commanders = opts.commanders.map((n) => db.get(norm(n))).filter(Boolean);
  const identity = [...new Set(commanders.flatMap((c) => c.identity))];
  const gf = goalFeatures(opts.goal || "");
  const deck = {
    id: "eval",
    name: "eval",
    commanders: commanders.map((c) => c.name),
    bracket: 3,
    spice: opts.spice ?? 2,
    theme: "",
    cards: [],
    skipped: [],
    history: [],
    affinity: {},
    mode: "build",
    createdAt: 0,
    updatedAt: 0,
    vision: { picks: [], features: [], goal: opts.goal || "", goalFeatures: gf }
  };
  const ctx = { deck, commanders, identity, baseline: { deckCount: 0, roles: {}, curve: tuning.defaults.curve, lands: 36, cardFrequency: {} }, settings: { collectionOn: false, collection: [], globalAffinity: {}, pickCounts: {} }, favorites: [] };
  const pool = /* @__PURE__ */ new Map();
  const merge = (cands) => {
    for (const c of cands) {
      const prev = pool.get(c.name);
      if (!prev) {
        pool.set(c.name, { ...c, signals: { ...c.signals }, reasons: [...c.reasons] });
        continue;
      }
      for (const [k, v] of Object.entries(c.signals)) prev.signals[k] = Math.max(prev.signals[k] ?? -Infinity, v);
    }
  };
  for (const s of [edhrecSource, scryfallSource, goalSource, spiceSource]) {
    log("source " + s.id);
    merge(await s.gather(ctx).catch(() => []));
  }
  for (let p = 1; p <= 2; p++) {
    log("more " + p);
    merge(await scryfallSource.more(ctx, p));
  }
  await getCards([...pool.keys()]);
  const otagMembers = {};
  const idq = identityQuery(identity);
  for (const t of opts.tags) {
    log("otag " + t);
    const found = await search(`otag:${t} id<=${idq} f:commander -t:land`, opts.tagPages ?? 2);
    otagMembers[t] = found.map((c) => c.name);
  }
  const cards = [.../* @__PURE__ */ new Set([...pool.keys(), ...Object.values(otagMembers).flat()])].map((n) => cached(n)).filter((c) => !!c && c.identity.every((x) => identity.includes(x))).map(({ images: _i, scryfallUri: _u, ...rest }) => rest);
  return { commanders: deck.commanders, identity, goal: opts.goal || "", goalFeatures: gf, cards, candidates: [...pool.values()], indexes: dumpIndexes(), otagMembers };
}
async function pack(snap) {
  const stream = new Blob([JSON.stringify(snap)]).stream().pipeThrough(new CompressionStream("gzip"));
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 32768) s += String.fromCharCode(...buf.subarray(i, i + 32768));
  return btoa(s);
}
const mech = (c) => new Set(featuresOf(c).filter(isMechanic));
const hitsGoal = (c, goal) => goal.some((g) => mech(c).has(g));
function similarity(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}
function directionScore(c, cand) {
  const s = (cand == null ? void 0 : cand.signals) || {};
  let v = (s["edhrec.synergy"] ?? 0) * 3 + (s["edhrec.inclusion"] ?? 0) + (s["spellbook.combo"] ?? 0) + (s["edhrec.theme"] ?? 0);
  v += Math.min(1, mech(c).size / 4) * 0.5;
  if (isGenericStaple(c, cand)) v -= 3;
  return v;
}
const caresAbout = (c, f) => !f.startsWith("sub:") || new RegExp("\\b" + f.slice(4).replace(/[^a-z]/g, ".").replace(/f$/, "") + "(f|fs|ves|s|es)?\\b", "i").test(c.oracle.replace(new RegExp(c.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), ""));
const PREFER = ["otag:", "theme:", "kw:", "sub:"];
function visionFeatures(picks, commanders, perfect = /* @__PURE__ */ new Set()) {
  const counts = /* @__PURE__ */ new Map();
  const rep = /* @__PURE__ */ new Map();
  const all = /* @__PURE__ */ new Map();
  const starred = /* @__PURE__ */ new Set();
  const cmdr = new Set(commanders.flatMap((c) => [...mech(c)]));
  for (const c of picks) {
    const w = perfect.has(c.name) ? tuning.direction.perfectMultiplier : 1;
    const seen = /* @__PURE__ */ new Set();
    const defining = new Set(cardThemes(c));
    for (const f of themeFeaturesOf(c)) {
      const k = chipKey(f);
      if (!all.has(k)) all.set(k, /* @__PURE__ */ new Set());
      all.get(k).add(f);
      const r = rep.get(k);
      if (!r || PREFER.findIndex((p) => f.startsWith(p)) < PREFER.findIndex((p) => r.startsWith(p))) rep.set(k, f);
      if (seen.has(k)) continue;
      seen.add(k);
      counts.set(k, (counts.get(k) || 0) + w * (cmdr.has(f) ? 1.5 : 1) * (defining.has(f) ? 1 : tuning.direction.secondaryThemeWeight));
      if (w > 1) starred.add(k);
    }
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const keys = sorted.slice(0, tuning.direction.visionFeatures).map(([k]) => k);
  const features = keys.map((k) => rep.get(k));
  const groups = sorted.map(([k, w]) => ({ key: k, features: [rep.get(k), ...[...all.get(k)].filter((f) => f !== rep.get(k))], weight: w, starred: starred.has(k) }));
  return { features, starred: keys.filter((k) => starred.has(k)).map((k) => rep.get(k)), groups };
}
function themeOptions(goalFeats, picks, commanders, perfect = /* @__PURE__ */ new Set()) {
  const D = tuning.direction;
  const groups = /* @__PURE__ */ new Map();
  const get2 = (k) => {
    let g = groups.get(k);
    if (!g) groups.set(k, g = { key: k, label: "", features: [], weight: 0, goalW: 0, starred: false });
    return g;
  };
  const addF = (g, f) => {
    if (!g.features.includes(f)) g.features.push(f);
    const l = chipLabel(f);
    if (!g.label || l.length < g.label.length) g.label = l;
  };
  goalFeats.filter(isChipFeature).forEach((f, i) => {
    const g = get2(chipKey(f));
    addF(g, f);
    g.goalW = Math.max(g.goalW, D.goalThemeWeight / (1 + i * 0.5));
  });
  for (const v of visionFeatures(picks, commanders, perfect).groups) {
    const g = get2(v.key);
    v.features.forEach((f) => addF(g, f));
    g.weight += v.weight;
    g.starred || (g.starred = v.starred);
  }
  return [...groups.values()].map(({ goalW, ...g }) => ({ ...g, weight: g.weight + goalW })).sort((a, b) => Number(b.starred) - Number(a.starred) || b.weight - a.weight).slice(0, D.themeOptions);
}
function defaultThemesOn(opts) {
  var _a;
  const D = tuning.direction;
  const top = ((_a = opts[0]) == null ? void 0 : _a.weight) || 0;
  return new Set(opts.filter((o, i) => o.starred || i < D.themesOn || i < D.themesOnMax && o.weight >= top * D.extraThemeAt).map((o) => o.key));
}
function cardThemes(c, _pool, n = 3) {
  const out = definingThemes(c, n).map((k) => "theme:" + k);
  for (const f of tribesOf(c)) if (out.length < n && out.length < 2) out.push(f);
  return out;
}
const tribesOf = (c) => [...new Set(featuresOf(c).filter((f) => f.startsWith("sub:") && caresAbout(c, f)))];
const isChipFeature = (f) => f.startsWith("sub:") || !!themeOfFeature(f);
const EVERGREEN$1 = /* @__PURE__ */ new Set(["kw:flying", "kw:haste", "kw:vigilance", "kw:trample", "kw:reach", "kw:defender", "kw:deathtouch", "kw:lifelink", "kw:menace", "kw:first strike", "kw:double strike", "kw:hexproof", "kw:indestructible", "kw:flash", "kw:ward", "kw:enchant", "kw:equip", "theme:etb", "theme:draw", "theme:transform"]);
const KW_THEMES = new Set(tuning.direction.keywordThemes.map((k) => "kw:" + k));
const themeWorthy = (f) => !f.startsWith("kw:") || KW_THEMES.has(f);
const directionFeatures = (c) => steerFeatures(c).filter((f) => !EVERGREEN$1.has(f) && themeWorthy(f));
const themeFeaturesOf = (c) => [...themesOf(c).map((k) => "theme:" + k), ...tribesOf(c)];
function clusterer(pool) {
  const df = /* @__PURE__ */ new Map();
  for (const c of pool) for (const f of new Set(directionFeatures(c))) df.set(f, (df.get(f) || 0) + 1);
  const min = tuning.direction.minClusterSize;
  return (c) => {
    let best, bn = Infinity;
    for (const f of directionFeatures(c)) {
      const n = df.get(f) || 0;
      if (n >= min && (n < bn || n === bn && f.startsWith("otag:"))) {
        bn = n;
        best = f;
      }
    }
    return best;
  };
}
function rejectedFeatures(log) {
  const D = tuning.direction;
  const out = /* @__PURE__ */ new Map();
  const liked = new Set(log.flatMap((r) => r.picks.flatMap((p) => [...mech(p)])));
  for (const r of log) {
    const w = r.picks.length ? D.passedWeight : D.skipWeight;
    for (const c of r.shown) {
      if (r.picks.some((p) => p.name === c.name)) continue;
      for (const f of mech(c)) if (!liked.has(f)) out.set(f, (out.get(f) || 0) + w);
    }
  }
  return out;
}
function nextRound(pool, cands, picks, shown, deck, perfect = /* @__PURE__ */ new Set(), rng2 = Math.random, seed = [], rejected = /* @__PURE__ */ new Map()) {
  const D = tuning.direction;
  const eligible = pool.filter((c) => !c.isLand && !shown.has(c.name) && !deck.commanders.includes(c.name)).map((c) => {
    const f = mech(c);
    const goalHits = seed.filter((x) => f.has(x)).length;
    let rej = 0;
    for (const x of f) rej += rejected.get(x) || 0;
    const penalty = f.size ? D.rejectPenalty * rej / f.size : 0;
    return { c, base: directionScore(c, cands.get(c.name)) + rng2() * D.roundNoise + goalHits * tuning.goal.roundBoost - penalty, f };
  }).filter((x) => x.f.size > 0).sort((a, b) => b.base - a.base).slice(0, D.poolSize);
  if (!eligible.length) return [];
  const out = [];
  const diversePick = (from, n, lambda = D.diversity) => {
    for (let k = 0; k < n && from.length; k++) {
      let best = -Infinity, bi = 0;
      from.forEach((x, i) => {
        if (out.includes(x)) return;
        const maxSim = Math.max(0, ...out.map((o) => similarity(o.f, x.f)));
        const v = x.base - lambda * maxSim;
        if (v > best) {
          best = v;
          bi = i;
        }
      });
      if (best > -Infinity) out.push(from[bi]);
    }
  };
  const cluster = clusterer(eligible.map((x) => x.c));
  const seen = new Set([...shown].map((n) => pool.find((c) => c.name === n)).filter((c) => !!c).map(cluster).filter(Boolean));
  const spread = (n) => {
    const champs = /* @__PURE__ */ new Map();
    for (const x of eligible) {
      if (out.includes(x)) continue;
      const k = cluster(x.c);
      if (!k || seen.has(k) || out.some((o) => cluster(o.c) === k)) continue;
      if (!champs.has(k)) champs.set(k, x);
    }
    const ranked = [...champs.values()];
    diversePick(ranked, n, D.diversity);
  };
  const round = Math.floor(shown.size / D.cardsPerRound);
  if (seed.length) {
    const shownCards = [...shown].map((n) => pool.find((c) => c.name === n)).filter((c) => !!c);
    const covered = new Set(shownCards.flatMap((c) => [...mech(c)]));
    const want = round === 0 ? D.cardsPerRound - 1 : 1;
    for (const g of seed) {
      if (out.length >= want) break;
      if (covered.has(g)) continue;
      const x = eligible.find((e) => e.f.has(g) && !out.includes(e) && !out.some((o) => o.f.has(g) || cluster(o.c) === cluster(e.c)));
      if (x) {
        out.push(x);
        x.f.forEach((f) => covered.add(f));
      }
    }
    out.forEach((o) => {
      const k = cluster(o.c);
      if (k) seen.add(k);
    });
  }
  if (!picks.length || round < D.openRounds) {
    spread(D.cardsPerRound - out.length);
    if (out.length < D.cardsPerRound) diversePick(eligible, D.cardsPerRound - out.length);
  } else {
    const picked = new Set(picks.flatMap((p) => [...mech(p)]));
    const star = new Set(picks.filter((p) => perfect.has(p.name)).flatMap((p) => [...mech(p)]));
    const withFit = eligible.map((x) => ({
      ...x,
      fit: similarity(x.f, picked) + [...x.f].filter((f) => picked.has(f)).length * 0.15 + [...x.f].filter((f) => star.has(f)).length * 0.15 * (D.perfectMultiplier - 1)
    }));
    const building = [...withFit].sort((a, b) => b.fit * 2 + b.base - (a.fit * 2 + a.base));
    const nBuild = Math.max(0, D.cardsPerRound - D.contrastPerRound - out.length);
    diversePick(building.slice(0, 40).map((x) => ({ ...x, base: x.base + x.fit * 2 })), nBuild, D.buildDiversity);
    const before = out.length;
    spread(D.cardsPerRound - out.length);
    if (out.length === before) {
      const contrast = withFit.filter((x) => x.fit < 0.1 && !out.some((o) => o.c === x.c)).sort((a, b) => b.base - a.base);
      out.push(...contrast.slice(0, D.cardsPerRound - out.length));
    }
    if (out.length < D.cardsPerRound) diversePick(eligible, D.cardsPerRound - out.length);
  }
  return out.map((x) => x.c);
}
function swipeDeck(d, settings, name, dir) {
  var _a;
  const card = cached(name);
  const features = card ? featuresOf(card) : [];
  const sig = { right: tuning.learning.right, left: tuning.learning.left, up: tuning.learning.maybe }[dir];
  const r = learn(d.affinity, settings.globalAffinity, features, sig);
  const prevSkip = ((_a = d.skips) == null ? void 0 : _a[name]) ?? (d.skipped.includes(name) ? { n: 1, at: 0 } : void 0);
  const action = { kind: "swipe", name, dir, features, prevSkip };
  const nextSettings = { ...settings, globalAffinity: r.global };
  if (dir === "right") nextSettings.pickCounts = { ...settings.pickCounts, [name]: (settings.pickCounts[name] || 0) + 1 };
  const cards = [...d.cards];
  const swipeCount = (d.swipeCount ?? 0) + 1;
  const skips = dir === "left" ? { ...d.skips || {}, [name]: { n: ((prevSkip == null ? void 0 : prevSkip.n) ?? 0) + 1, at: swipeCount } } : d.skips;
  if (dir !== "left") {
    const existing = cards.findIndex((c) => c.name === name);
    if (existing >= 0) cards.splice(existing, 1);
    cards.push({ name, qty: 1, board: dir === "right" ? "main" : "maybe", addedBy: "swipe" });
  }
  const skipped = dir === "left" && !d.skipped.includes(name) ? [...d.skipped, name] : d.skipped;
  return { deck: { ...d, cards, affinity: r.deck, skipped, skips, swipeCount, history: [...d.history, action].slice(-200) }, settings: nextSettings };
}
const snapshots = {};
const loadSnapshot = (name) => snapshots[name];
const installed = /* @__PURE__ */ new Set();
function install(s, poolOtags) {
  if (installed.has(s)) return;
  installed.add(s);
  seedCards(s.cards.map((c) => ({ ...c, images: [], scryfallUri: "" })));
  loadIndexes(s.indexes);
  const tagged = /* @__PURE__ */ new Set([...tuning.steering.otags, ...themeOtags()]);
  if (poolOtags) {
    for (const [t, names] of Object.entries(s.otagMembers)) for (const n of names.slice(0, 175 * tuning.steering.tagPages)) if (tagged.has(t)) addCardOtags(n, [t]);
  }
  bumpOtagVersion();
}
const simOpts = { seeds: 8, pullIn: true, poolOtags: true };
const settings0$1 = { collectionOn: false, collection: [], globalAffinity: {}, pickCounts: {} };
const baseline$1 = { deckCount: 0, roles: {}, curve: tuning.defaults.curve, lands: 36, cardFrequency: {} };
function rng$3(seed) {
  let s = seed || 1;
  return () => ((s = Math.imul(s ^ s >>> 15, 2246822507) + 2654435769) >>> 0) / 4294967296;
}
function run$1(s, persona, n, seed, onShow) {
  const pool = new Map(s.candidates.map((c) => [c.name, c]));
  const cards = [...new Set(s.candidates.map((c) => c.name))].map((x) => cached(x)).filter((c) => !!c && !c.isLand && c.identity.every((i) => s.identity.includes(i)));
  let deck = {
    id: "eval" + seed,
    name: "eval",
    commanders: s.commanders,
    bracket: 3,
    spice: 2,
    theme: "",
    cards: [],
    skipped: [],
    history: [],
    affinity: {},
    mode: "build",
    createdAt: 0,
    updatedAt: 0,
    vision: { picks: [], features: [], goal: s.goal, goalFeatures: s.goalFeatures }
  };
  let settings = settings0$1;
  const r = rng$3(seed);
  const pulled = /* @__PURE__ */ new Set();
  const pullIn = simOpts.pullIn && simOpts.poolOtags;
  const shown = [];
  for (let i = 0; i < n; i++) {
    const stats = deckStats(deck);
    const ctx = { deck, stats, baseline: baseline$1, settings, phase: staplePhase(deck, pool), deckFeatures: deckFeatureCounts(deck, cached), recent: recent$1(deck) };
    const m = momentum(deck, cards) ?? null;
    const ranked = rank(cards, pool, { ...ctx, momentum: m }, s.identity);
    const sp = spiceOf(deck);
    const next = pickFeed(ranked, deck, m, r, sp.explore, sp.exploreDepth);
    if (!next) break;
    const liked = persona.likes(next.card.name, i);
    shown.push({ name: next.card.name, liked });
    onShow == null ? void 0 : onShow(i, deck, next.card.name);
    ({ deck, settings } = swipeDeck(deck, settings, next.card.name, liked ? "right" : "left"));
    if (liked && pullIn) {
      for (const t of otagsOf(next.card)) {
        if (pulled.has(t)) continue;
        pulled.add(t);
        for (const nm of (s.otagMembers[t] || []).slice(0, 175 * tuning.steering.tagPages)) {
          const c = cached(nm);
          if (c && !c.isLand && !pool.has(nm) && c.identity.every((x) => s.identity.includes(x))) {
            pool.set(nm, { name: nm, signals: {}, reasons: [] });
            cards.push(c);
          }
        }
      }
    }
  }
  return shown;
}
function recent$1(deck) {
  const out = [];
  for (let i = deck.history.length - 1; i >= 0 && out.length < tuning.feed.recentWindow; i--) {
    const a = deck.history[i];
    if (a.kind === "swipe" || a.kind === "add") out.push(a.features);
  }
  return out;
}
function baseRate(s, likes, k = 40) {
  const pool = new Map(s.candidates.map((c) => [c.name, c]));
  const cards = [...pool.keys()].map((x) => cached(x)).filter((c) => !!c && !c.isLand && c.identity.every((i) => s.identity.includes(i)));
  const deck = { id: "base", name: "b", commanders: s.commanders, bracket: 3, spice: 2, theme: "", cards: [], skipped: [], history: [], affinity: {}, mode: "build", createdAt: 0, updatedAt: 0, vision: { picks: [], features: [], goal: s.goal, goalFeatures: s.goalFeatures } };
  const stats = deckStats(deck);
  const ranked = rank(cards, pool, { deck, stats, baseline: baseline$1, settings: settings0$1, phase: staplePhase(deck, pool), deckFeatures: deckFeatureCounts(deck, cached) }, s.identity);
  const top = ranked.slice(0, k);
  return top.filter((x) => likes(x.card.name)).length / Math.max(1, top.length);
}
const memberSet = (s, tags) => new Set(tags.flatMap((t) => s.otagMembers[t] || []));
function windows(s, persona, wins, seeds = simOpts.seeds, hit) {
  const n = Math.max(...wins.map((w) => w[1]));
  const sums = wins.map(() => 0);
  for (let seed = 1; seed <= seeds; seed++) {
    const shown = run$1(s, persona, n, seed * 101);
    wins.forEach(([a, b], k) => {
      const part = shown.slice(a, b);
      sums[k] += part.filter((x, j) => hit ? hit(x.name, a + j) : x.liked).length / Math.max(1, part.length);
    });
  }
  return sums.map((x) => x / seeds);
}
const pct = (x) => `${Math.round(x * 100)}%`.padStart(4);
const SCENARIOS = [
  { snap: "tatyova", label: "Tatyova, no goal: player wants landfall", like: ["landfall", "lands-matter"] },
  { snap: "teysa", label: "Teysa Karlov, no goal: player wants sacrifice/death triggers", like: ["sacrifice-outlet", "death-trigger"] },
  { snap: "zedruu", label: "Zedruu, no goal: player wants donate/give-away", like: ["donate", "threaten", "group-hug", "punisher"] },
  { snap: "tatyova-goal", label: 'Tatyova, goal "landfall": player wants only bounce', like: ["bounce"] },
  { snap: "tatyova-goal", label: 'Tatyova, goal "landfall": player takes landfall and bounce (bounce share)', like: ["landfall", "lands-matter", "bounce"], hit: ["bounce"] },
  { snap: "teysa-goal", label: 'Teysa, goal "tokens": player takes tokens and lifegain (lifegain share)', like: ["synergy-token", "lifegain", "life-drain"], hit: ["lifegain", "life-drain"] }
];
const PIVOTS = [
  { snap: "teysa", label: "Teysa: sacrifice for 15 swipes, then switches to lifegain", a: ["sacrifice-outlet", "death-trigger"], b: ["lifegain", "life-drain"] }
];
const AVOIDS = [
  { snap: "tatyova", label: "Tatyova: player takes anything except mana dorks/rocks", avoid: ["mana-dork", "mana-rock"] }
];
function report(poolOtags, only) {
  installed.clear();
  simOpts.poolOtags = poolOtags;
  const lines = [];
  const W = [[0, 10], [10, 20], [20, 40]];
  for (const sc of SCENARIOS) {
    if (only && !only.includes(sc.snap)) continue;
    const s = loadSnapshot(sc.snap);
    install(s, poolOtags);
    const like = memberSet(s, sc.like);
    const hitSet = sc.hit ? memberSet(s, sc.hit) : like;
    const base = baseRate(s, (n) => hitSet.has(n));
    const w = windows(s, { label: sc.label, likes: (n) => like.has(n) }, W, simOpts.seeds, (n) => hitSet.has(n));
    lines.push(`${sc.label}
  unsteered top-40: ${pct(base)} | swipes 1-10: ${pct(w[0])} | 11-20: ${pct(w[1])} | 21-40: ${pct(w[2])}`);
  }
  for (const p of PIVOTS) {
    if (only && !only.includes(p.snap)) continue;
    const s = loadSnapshot(p.snap);
    install(s, poolOtags);
    const A = memberSet(s, p.a), B = memberSet(s, p.b);
    const base = baseRate(s, (n) => B.has(n));
    const w = windows(s, { label: p.label, likes: (n, i) => i < 15 ? A.has(n) : B.has(n) }, [[10, 15], [15, 25], [25, 40]], simOpts.seeds, (n) => B.has(n));
    const wa = windows(s, { label: p.label, likes: (n, i) => i < 15 ? A.has(n) : B.has(n) }, [[10, 15], [15, 25], [25, 40]], simOpts.seeds, (n) => A.has(n) && !B.has(n));
    lines.push(`${p.label}
  new theme share: unsteered ${pct(base)} | swipes 11-15: ${pct(w[0])} | 16-25: ${pct(w[1])} | 26-40: ${pct(w[2])}
  old theme share:                swipes 11-15: ${pct(wa[0])} | 16-25: ${pct(wa[1])} | 26-40: ${pct(wa[2])}`);
  }
  for (const a of AVOIDS) {
    if (only && !only.includes(a.snap)) continue;
    const s = loadSnapshot(a.snap);
    install(s, poolOtags);
    const X = memberSet(s, a.avoid);
    const base = baseRate(s, (n) => X.has(n));
    const w = windows(s, { label: a.label, likes: (n) => !X.has(n) }, W, simOpts.seeds, (n) => X.has(n));
    lines.push(`${a.label}
  share of avoided cards: unsteered ${pct(base)} | swipes 1-10: ${pct(w[0])} | 11-20: ${pct(w[1])} | 21-40: ${pct(w[2])}`);
  }
  return lines.join("\n");
}
const GENERIC$2 = /* @__PURE__ */ new Set(["tutor", "board-wipe", "counterspell", "spot-removal", "mana-rock", "mana-dork", "cantrip", "land-ramp", "recursion", "ritual", "cost-reducer", "impulse-draw", "loot", "rummage", "cast-trigger", "attack-trigger", "symmetrical", "fog", "pacifism", "graveyard-hate", "hand-disruption"]);
function rng$2(seed) {
  let s = seed || 1;
  return () => ((s = Math.imul(s ^ s >>> 15, 2246822507) + 2654435769) >>> 0) / 4294967296;
}
function themeOf(s) {
  const size = new Map(Object.entries(s.otagMembers).map(([t, n]) => [t, n.length]));
  const tagsOf = /* @__PURE__ */ new Map();
  for (const [t, names] of Object.entries(s.otagMembers)) if (!GENERIC$2.has(t)) for (const n of names) tagsOf.set(n, [...tagsOf.get(n) || [], t]);
  return (name) => (tagsOf.get(name) || []).sort((a, b) => size.get(a) - size.get(b))[0];
}
function directionRun(s, persona, rounds, seed) {
  const pool = new Map(s.candidates.map((c) => [c.name, c]));
  const cards = [...pool.keys()].map((n) => cached(n)).filter((c) => !!c && !c.isLand && c.identity.every((i) => s.identity.includes(i)));
  const deck = { commanders: s.commanders };
  const r = rng$2(seed);
  const log = [];
  const shown = /* @__PURE__ */ new Set();
  const picks = [];
  const all = [];
  for (let i = 0; i < rounds; i++) {
    const opts = nextRound(cards, pool, picks, shown, deck, /* @__PURE__ */ new Set(), r, s.goalFeatures, rejectedFeatures(log));
    opts.forEach((c) => shown.add(c.name));
    all.push(opts);
    const pick = persona === "pick" ? opts[Math.floor(r() * opts.length)] : null;
    if (pick) picks.push(pick);
    log.push({ shown: opts, picks: pick ? [pick] : [] });
  }
  return { rounds: all, pool };
}
function directionReport(names = ["tatyova", "teysa", "zedruu", "teysa-goal"], seeds = 20, poolOtags = true) {
  const out = [];
  for (const k of names) {
    const s = snapshots[k];
    if (!s) continue;
    install(s, poolOtags);
    const theme = themeOf(s);
    for (const persona of ["skip", "pick"]) {
      let distinct = 0, untagged = 0, staples = 0, incl = 0, n = 0, r1 = 0;
      for (let seed = 1; seed <= seeds; seed++) {
        const { rounds, pool } = directionRun(s, persona, 3, seed * 31);
        const flat = rounds.flat();
        const th = flat.map((c) => theme(c.name));
        distinct += new Set(th.filter(Boolean)).size;
        r1 += new Set(rounds[0].map((c) => theme(c.name) || c.name)).size;
        untagged += th.filter((x) => !x).length;
        staples += flat.filter((c) => isGenericStaple(c, pool.get(c.name))).length;
        incl += flat.reduce((a, c) => {
          var _a;
          return a + (((_a = pool.get(c.name)) == null ? void 0 : _a.signals["edhrec.inclusion"]) ?? 0);
        }, 0);
        n += flat.length;
      }
      out.push(`${k} (${persona === "skip" ? '"None of these" x3' : "picks each round"}): distinct mechanics in 9 cards ${(distinct / seeds).toFixed(1)} | round 1 all different ${Math.round(r1 / seeds / 3 * 100)}% | no theme tag ${Math.round(untagged / n * 100)}% | staples ${Math.round(staples / n * 100)}% | avg EDHREC inclusion ${Math.round(incl / n * 100)}%`);
    }
  }
  return out.join("\n");
}
const GENERIC$1 = /* @__PURE__ */ new Set(["tutor", "board-wipe", "counterspell", "spot-removal", "mana-rock", "mana-dork", "cantrip", "land-ramp", "recursion", "ritual", "cost-reducer", "impulse-draw", "loot", "rummage", "cast-trigger", "attack-trigger", "symmetrical", "fog", "pacifism", "graveyard-hate", "hand-disruption", "lifegain"]);
function rng$1(seed) {
  let s = seed || 1;
  return () => ((s = Math.imul(s ^ s >>> 15, 2246822507) + 2654435769) >>> 0) / 4294967296;
}
function confidenceReport(names = ["tatyova", "teysa", "zedruu"], seeds = 10, poolOtags = true, rounds = tuning.direction.rounds, withGoal = false) {
  const lines = [];
  const all = { n: 0, seen: 0, seen1: 0, base: 0, vision: 0, first: [], parsed: 0 };
  const byKind = {};
  for (const k of names) {
    const s = snapshots[k];
    if (!s) continue;
    install(s, poolOtags);
    const pool = new Map(s.candidates.map((c) => [c.name, c]));
    const cards = [...pool.keys()].map((n) => cached(n)).filter((c) => !!c && !c.isLand && c.identity.every((i) => s.identity.includes(i)));
    const inPool = new Set(cards.map((c) => c.name));
    const targets2 = Object.entries(s.otagMembers).filter(([t, m]) => !GENERIC$1.has(t) && m.filter((n) => inPool.has(n)).length >= 8);
    for (const [t, members] of targets2) {
      const mem2 = new Set(members);
      const incl = members.filter((n) => inPool.has(n)).map((n) => {
        var _a;
        return ((_a = pool.get(n)) == null ? void 0 : _a.signals["edhrec.inclusion"]) ?? 0;
      });
      const kind = incl.reduce((a, b) => a + b, 0) / incl.length >= 0.15 ? "popular for this commander" : "off the EDHREC path";
      const agg = byKind[kind] || (byKind[kind] = { n: 0, seen: 0, seen1: 0, base: 0, vision: 0, first: [], parsed: 0 });
      const gf = withGoal ? goalFeatures(t.replace(/-/g, " ")) : [];
      let runCards = cards, runPool = pool;
      if (gf.length) {
        runPool = new Map(pool);
        runCards = [...cards];
        for (const g of gf.filter((f) => f.startsWith("otag:"))) {
          const tag2 = g.slice(5);
          for (const n of s.otagMembers[tag2] || []) {
            addCardOtags(n, [tag2]);
            const c = cached(n);
            if (c && !c.isLand && !runPool.has(n) && c.identity.every((i) => s.identity.includes(i))) {
              runPool.set(n, { name: n, signals: {}, reasons: [] });
              runCards.push(c);
            }
          }
        }
        bumpOtagVersion();
      }
      for (let seed = 1; seed <= seeds; seed++) {
        const r = rng$1(seed * 97 + t.length);
        const deck = { commanders: s.commanders };
        const log = [], shown = /* @__PURE__ */ new Set(), picks = [];
        let first = 0;
        for (let i = 1; i <= rounds; i++) {
          const opts = nextRound(runCards, runPool, picks, shown, deck, /* @__PURE__ */ new Set(), r, gf, rejectedFeatures(log));
          opts.forEach((c) => shown.add(c.name));
          const hits = opts.filter((c) => mem2.has(c.name));
          if (hits.length && !first) first = i;
          picks.push(...hits);
          log.push({ shown: opts, picks: hits });
        }
        const commanders = s.commanders.map((n) => cached(n)).filter((c) => !!c);
        const vis = visionFeatures(picks, commanders).features;
        for (const a of [all, agg]) {
          a.n++;
          if (first) {
            a.seen++;
            a.first.push(first);
          }
          if (first === 1) a.seen1++;
          if (gf.includes("otag:" + t)) a.parsed++;
          if (picks.length >= 2) a.base++;
          if (vis.slice(0, 3).includes("otag:" + t)) a.vision++;
        }
      }
    }
    lines.push(`${k}: ${targets2.length} target themes`);
  }
  const med = (x) => {
    const y = [...x].sort((a, b) => a - b);
    return y.length ? y[Math.floor(y.length / 2)] : NaN;
  };
  const fmt2 = (label, a) => `${label}: ${withGoal ? `goal understood ${Math.round(a.parsed / a.n * 100)}% | ` : ""}shown in round 1 ${Math.round(a.seen1 / a.n * 100)}% | target shown by round ${rounds} ${Math.round(a.seen / a.n * 100)}% | 2+ on-target picks ${Math.round(a.base / a.n * 100)}% | in the top 3 theme chips ${Math.round(a.vision / a.n * 100)}% | median first round ${med(a.first)} (${a.n} runs)`;
  lines.push(fmt2("ALL", all));
  for (const [kind, a] of Object.entries(byKind)) lines.push(fmt2(kind, a));
  return lines.join("\n");
}
const URL = "https://backend.commanderspellbook.com/find-my-combos";
let lastKey = "";
let lastResult = { included: [], almost: [] };
async function findCombos(commanders, main, proxy) {
  var _a, _b;
  const key = commanders.join("|") + "#" + [...main].sort().join("|");
  if (key === lastKey) return lastResult;
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ commanders: commanders.map((card) => ({ card })), main: main.map((card) => ({ card })) })
  };
  const via = withProxy(URL, proxy);
  let json = via !== URL ? await getJson(via, init) : null;
  if (!json) json = await getJson(URL, init);
  const toCombo = (v) => ({
    cards: (v.uses || []).map((u) => {
      var _a2;
      return (_a2 = u.card) == null ? void 0 : _a2.name;
    }).filter(Boolean),
    produces: (v.produces || []).map((p) => {
      var _a2;
      return ((_a2 = p.feature) == null ? void 0 : _a2.name) || p.name;
    }).filter(Boolean)
  });
  const result = {
    included: (((_a = json == null ? void 0 : json.results) == null ? void 0 : _a.included) || []).map(toCombo),
    almost: (((_b = json == null ? void 0 : json.results) == null ? void 0 : _b.almostIncluded) || []).map(toCombo),
    available: !!(json == null ? void 0 : json.results)
  };
  if (result.available) {
    lastKey = key;
    lastResult = result;
  }
  return result;
}
async function combosFor(ctx) {
  const main = ctx.deck.cards.filter((c) => c.board === "main").map((c) => c.name);
  if (!main.length) return [];
  const { almost: all } = await findCombos(ctx.deck.commanders, main, ctx.settings.corsProxy);
  const almost = relevantCombos(all);
  const have = /* @__PURE__ */ new Set([...main, ...ctx.deck.commanders]);
  const out = /* @__PURE__ */ new Map();
  for (const combo of almost) {
    const missing = combo.cards.filter((n) => !have.has(n));
    if (missing.length !== 1) continue;
    const name = missing[0];
    const cand = out.get(name) || { name, signals: { "spellbook.combo": 1 }, reasons: [] };
    out.set(name, cand);
  }
  return [...out.values()];
}
const spellbookSource = {
  id: "spellbook",
  label: "Commander Spellbook",
  gather: combosFor,
  refresh: combosFor
};
const userDecksSource = {
  id: "userDecks",
  label: "Your decks",
  async gather(ctx) {
    const out = /* @__PURE__ */ new Map();
    for (const [name, share] of Object.entries(ctx.baseline.cardFrequency)) {
      out.set(name, {
        name,
        signals: { "userDecks.frequency": share },
        reasons: [`In ${Math.round(share * ctx.baseline.deckCount)} of your ${ctx.baseline.deckCount} favorite decks`]
      });
    }
    for (const [name, n] of Object.entries(ctx.settings.pickCounts)) {
      const cand = out.get(name) || { name, signals: {}, reasons: [] };
      cand.signals["history.picked"] = Math.min(1, n / 3);
      cand.reasons.push(`You picked it in ${n} other deck${n > 1 ? "s" : ""}`);
      out.set(name, cand);
    }
    return [...out.values()];
  }
};
const inflight = /* @__PURE__ */ new Map();
function lookupOtags(card) {
  const key = "otags:" + card.oracleId;
  if (!inflight.has(key)) inflight.set(key, run(card, key));
  return inflight.get(key);
}
async function run(card, key) {
  const hit = await kvGet("meta", key);
  if (hit && Date.now() - hit.at < 30 * 864e5) {
    addCardOtags(card.name, hit.tags);
    return hit.tags;
  }
  const id = `oracleid:${card.oracleId}`;
  const all = [.../* @__PURE__ */ new Set([...tuning.lookingFor.otags, ...themeOtags()])];
  const size = tuning.lookingFor.otagGroupSize;
  const found = [];
  let ok2 = false;
  for (let i = 0; i < all.length; i += size) {
    const group = all.slice(i, i + size);
    const anyHit = (await search(`${id} (${group.map((t) => `otag:${t}`).join(" or ")})`, 1)).length > 0;
    ok2 = true;
    if (!anyHit) continue;
    if (group.length === 1) {
      found.push(group[0]);
      continue;
    }
    for (const t of group) if ((await search(`${id} otag:${t}`, 1)).length) found.push(t);
  }
  addCardOtags(card.name, found);
  if (ok2 && (found.length || typeof navigator !== "undefined" && navigator.onLine)) await kvSet("meta", key, { at: Date.now(), tags: found });
  return found.length ? found : otagsOf(card);
}
const taggedIdentities = /* @__PURE__ */ new Set();
const tagMembers = /* @__PURE__ */ new Map();
const membersOf = (tag2) => tagMembers.get(tag2) || [];
async function tagPool(identityQ) {
  if (taggedIdentities.has(identityQ)) return false;
  taggedIdentities.add(identityQ);
  const failedBefore = scryfallFailures;
  const S = tuning.steering;
  for (const t of /* @__PURE__ */ new Set([...S.otags, ...themeOtags()])) {
    try {
      const cards = await search(`otag:${t} id<=${identityQ} f:commander -t:land`, S.tagPages);
      for (const c of cards) addCardOtags(c.name, [t]);
      tagMembers.set(t, cards.map((c) => c.name));
    } catch {
    }
  }
  if (scryfallFailures > failedBefore) taggedIdentities.delete(identityQ);
  return true;
}
const EVERGREEN = /* @__PURE__ */ new Set(["flying", "haste", "vigilance", "trample", "reach", "defender", "deathtouch", "lifelink", "menace", "first strike", "hexproof", "indestructible", "flash", "transform"]);
const GENERIC = /* @__PURE__ */ new Set(["theme:attack", "theme:graveyard", "theme:tokens", "theme:artifacts", "theme:enchantments", "theme:flying"]);
function lookingForQueries(card) {
  const f = steeringFeatures(card);
  const themes = f.filter((x) => x.startsWith("theme:") && !GENERIC.has(x));
  const kws = f.filter((x) => x.startsWith("kw:") && !EVERGREEN.has(x.slice(3)));
  const subs = f.filter((x) => x.startsWith("sub:"));
  const phrases = keyPhrases(card, 4).map(phraseQuery).filter(Boolean);
  const mech2 = [...themes, ...kws, ...subs].map(mechanicQuery).filter(Boolean);
  const out = [];
  for (let i = 0; out.length < tuning.lookingFor.searchesPerCard && (i < phrases.length || i < mech2.length); i++) {
    if (phrases[i]) out.push(phrases[i]);
    if (mech2[i] && out.length < tuning.lookingFor.searchesPerCard) out.push(mech2[i]);
  }
  return [...new Set(out)];
}
const BROAD = /* @__PURE__ */ new Set(["removal", "draw", "card-advantage", "ramp", "tutor", "board-wipe", "counterspell", "protection", "cantrip", "lifegain", "evasion", "pump"]);
async function gather(ctx) {
  var _a;
  const targets2 = (((_a = ctx.deck.vision) == null ? void 0 : _a.perfect) || []).map((n) => cached(n)).filter(Boolean);
  const out = [];
  const idq = `id<=${identityQuery(ctx.identity)} f:commander -t:land${companionQuery(ctx.deck.companion)}`;
  for (const t of targets2) {
    const tags = (await lookupOtags(t)).sort((a, b) => Number(BROAD.has(a)) - Number(BROAD.has(b))).slice(0, tuning.lookingFor.maxOtagSearches);
    for (const tag2 of tags) {
      const cards = await search(`otag:${tag2} ${idq}`, 1);
      for (const c of cards) {
        addCardOtags(c.name, [tag2]);
        if (c.name !== t.name) out.push({ name: c.name, signals: { "lookingFor.otag": 1 }, reasons: [`Tagged “${tag2.replace(/-/g, " ")}” on Scryfall, like your 🎯 ${t.name.split(" // ")[0]}`] });
      }
    }
    for (const q of lookingForQueries(t)) {
      const cards = await search(`${q} id<=${identityQuery(ctx.identity)} f:commander -t:land${companionQuery(ctx.deck.companion)}`, 1);
      for (const c of cards) if (c.name !== t.name) out.push({ name: c.name, signals: { "lookingFor.found": 1 }, reasons: [] });
    }
  }
  return out;
}
const lookingForSource = { id: "lookingFor", label: "More like your 🎯 cards", gather, refresh: gather };
const sources = [edhrecSource, scryfallSource, spellbookSource, userDecksSource, spiceSource, lookingForSource, goalSource];
const BASICS = { W: "Plains", U: "Island", B: "Swamp", R: "Mountain", G: "Forest" };
function groupOf(s) {
  const gap = s.reasons.find((r) => r.startsWith("Fills "));
  if (gap) {
    const role = tuning.roles.find((r) => gap.toLowerCase().startsWith("fills " + r.label.toLowerCase()));
    if (role) return role.label;
  }
  const first = tuning.roles.find((r) => s.roles.includes(r.key));
  return first && !s.signals.vision && !s.signals.mechanicOverlap ? first.label : "Synergy";
}
function blocker(deck, input, stats) {
  const status = bracketStatus(deck, stats, input.combos.included);
  const pieces = comboMode(deck) === "off" ? comboPieces(input.combos.almost, deck) : /* @__PURE__ */ new Map();
  return (card) => bracketFlags(card, deck, stats, status, input.combos.almost).length > 0 || pieces.has(card.name);
}
const withCards = (deck, cards) => ({ ...deck, cards });
function planFinish(input) {
  const { baseline: baseline2, settings, pool, identity } = input;
  let deck = input.deck;
  let stats = deckStats(deck);
  const t = targets(baseline2);
  const landsWanted = Math.max(0, Math.ceil(t.lands - stats.lands));
  const open = Math.max(0, 100 - stats.size);
  const spellsWanted = Math.max(0, open - Math.min(open, landsWanted));
  const adds = [];
  const mk = (d) => ({ deck: d, stats: deckStats(d), baseline: baseline2, settings, deckFeatures: deckFeatureCounts(d, cached) });
  let shortlist = rank(input.poolCards.filter((c) => !c.isLand), pool, mk(deck), identity).slice(0, tuning.finish.poolDepth).map((s) => s.card);
  let leftovers = [];
  for (let i = 0; i < spellsWanted; i++) {
    const isBlocked = blocker(deck, input, stats);
    const ranked = rank(shortlist, pool, mk(deck), identity).filter((s) => !isBlocked(s.card));
    const best = ranked[0];
    if (!best) break;
    adds.push({ name: best.card.name, qty: 1, group: groupOf(best), reason: best.reasons[0] || "", kind: "spell" });
    deck = withCards(deck, [...deck.cards, { name: best.card.name, qty: 1, board: "main", addedBy: "finish" }]);
    stats = deckStats(deck);
    shortlist = shortlist.filter((c) => c !== best.card);
    leftovers = ranked.slice(1);
  }
  const landCap = () => Math.min(Math.max(0, 100 - stats.size), Math.max(0, Math.ceil(t.lands - stats.lands)));
  let landSlots = landCap();
  const share = identity.length <= 1 ? tuning.finish.nonbasicShareMono : tuning.finish.nonbasicShareMulti;
  const nonbasicCount = Math.round(landSlots * share);
  const landBlocked = blocker(deck, input, stats);
  const landRank = rank(input.landCards.filter((c) => !isBasic(c.name)), pool, mk(deck), identity).filter((s) => !landBlocked(s.card));
  for (const s of landRank.slice(0, nonbasicCount)) {
    adds.push({ name: s.card.name, qty: 1, group: "Lands", reason: s.reasons[0] || "", kind: "land" });
    deck = withCards(deck, [...deck.cards, { name: s.card.name, qty: 1, board: "main", addedBy: "finish" }]);
  }
  stats = deckStats(deck);
  landSlots = landCap();
  const basics = identity.length ? identity.map((c) => BASICS[c]) : ["Wastes"];
  const totalPips = identity.reduce((s, c) => s + stats.pips[c], 0);
  let left = landSlots;
  basics.forEach((b, i) => {
    const c = identity[i];
    const share2 = totalPips ? (stats.pips[c] || 0) / totalPips : 1 / basics.length;
    const n = i === basics.length - 1 ? left : Math.min(left, Math.round(landSlots * share2));
    left -= n;
    if (n > 0) adds.push({ name: b, qty: n, group: "Basic lands", reason: c ? `Split by ${c} pips` : "", kind: "basic" });
  });
  const swaps = balanceSwaps(deck, input, adds, t.roles);
  return { adds, swaps, spellsWanted, landsWanted, alternates: leftovers, landAlternates: landRank.slice(nonbasicCount) };
}
function balanceSwaps(done, input, adds, roleTargets) {
  var _a, _b;
  const F = tuning.finish;
  const stats = deckStats(done);
  const short = tuning.balance.roles.filter((r) => (r !== "counter" || input.identity.includes("U") && isControlDeck(input.deck)) && (roleTargets[r] || 0) > 0 && (stats.roles[r] || 0) < roleTargets[r] * F.balanceBelow);
  if (!short.length) return [];
  const ctx = { deck: done, stats, baseline: input.baseline, settings: input.settings, deckFeatures: deckFeatureCounts(done, cached) };
  const isBlocked = blocker(done, input, stats);
  const keep = /* @__PURE__ */ new Set([...done.commanders, ...((_a = done.vision) == null ? void 0 : _a.picks) || [], ...((_b = done.vision) == null ? void 0 : _b.perfect) || []]);
  const added = new Set(adds.map((a) => a.name));
  const cuts = done.cards.filter((c) => c.board === "main" && !keep.has(c.name)).map((c) => cached(c.name)).filter((c) => !!c && !c.isLand && !isBasic(c.name)).map((c) => scoreCard(c, input.pool.get(c.name), ctx)).filter((x) => !x.roles.some((r) => short.includes(r))).sort((a, b) => Number(added.has(b.card.name)) - Number(added.has(a.card.name)) || a.score - b.score);
  const candidates = rank(input.poolCards.filter((c) => !c.isLand), input.pool, ctx, input.identity).filter((x) => !isBlocked(x.card));
  const out = [];
  const used = /* @__PURE__ */ new Set();
  for (const role of short) {
    const label = tuning.roles.find((r) => r.key === role).label.toLowerCase();
    let need = Math.ceil(roleTargets[role] * F.balanceBelow) - (stats.roles[role] || 0);
    for (const c of candidates) {
      if (need <= 0 || out.length >= F.maxSwaps) break;
      if (!c.roles.includes(role) || used.has(c.card.name)) continue;
      const cut = cuts.find((x) => !used.has(x.card.name));
      if (!cut) break;
      used.add(c.card.name);
      used.add(cut.card.name);
      out.push({ cut: cut.card.name, add: c.card.name, role: tuning.roles.find((r) => r.key === role).label, reason: `${+(stats.roles[role] || 0).toFixed(1)} ${label} of ${roleTargets[role]}` });
      need--;
    }
  }
  return out;
}
function applyAdds(cards, adds, cuts = []) {
  const out = cards.filter((c) => !(c.board === "main" && cuts.includes(c.name))).map((c) => ({ ...c }));
  for (const a of adds) {
    const i = out.findIndex((c) => c.name === a.name && c.board === "main");
    if (i >= 0) out[i].qty += a.qty;
    else {
      const m = out.findIndex((c) => c.name === a.name && c.board === "maybe");
      if (m >= 0) out.splice(m, 1);
      out.push({ name: a.name, qty: a.qty, board: "main", addedBy: "finish" });
    }
  }
  return out;
}
const TYPES = ["Creature", "Planeswalker", "Battle", "Instant", "Sorcery", "Artifact", "Enchantment"];
const neverLight = (key, identity) => tuning.analytics.neverLight.includes(key) || key === "counter" && !identity.includes("U");
const byMv = (a, b) => a.mv - b.mv || a.name.localeCompare(b.name);
const level = (have, want, progress = 1) => {
  if (!want) return "ok";
  if (have / (want * progress) < tuning.analytics.roleLight) return "light";
  return have / want > tuning.analytics.roleHeavy ? "heavy" : "ok";
};
function spells(deck) {
  const out = [];
  for (const dc of deck.cards) {
    if (dc.board !== "main" || deck.commanders.includes(dc.name)) continue;
    const c = cached(dc.name);
    if (c && !c.isLand) for (let i = 0; i < dc.qty; i++) out.push(c);
  }
  return out;
}
function analyze(deck, baseline2, identity, stats = deckStats(deck)) {
  const t = targets(baseline2);
  const nonland = spells(deck);
  const unique = [...new Map(nonland.map((c) => [c.name, c])).values()].sort(byMv);
  const rolesBy = new Map(unique.map((c) => [c.name, rolesOf(c)]));
  const progress = Math.max(0.25, Math.min(1, stats.size / 100));
  const roles = tuning.roles.map((r) => {
    const cards = unique.filter((c) => rolesBy.get(c.name).includes(r.key));
    const count = stats.roles[r.key] ?? cards.length;
    return { key: r.key, label: r.label, count, target: t.roles[r.key], level: neverLight(r.key, identity) && count < t.roles[r.key] ? "ok" : level(count, t.roles[r.key], progress), cards, fromOtags: cards.filter((c) => roleSource(c) === "otag").length };
  });
  const inter = unique.filter((c) => rolesBy.get(c.name).some((r) => tuning.analytics.interaction.includes(r)));
  const main = deck.cards.filter((d) => d.board === "main");
  let basics = 0, nonbasics = 0;
  const mdfcs = [];
  for (const dc of main) {
    const c = cached(dc.name);
    if (!c) continue;
    if (c.isLand) {
      if (isBasic(c.name)) basics += dc.qty;
      else nonbasics += dc.qty;
    } else if (c.isMdfcLand) mdfcs.push(c);
  }
  const curveCards = Array.from({ length: 7 }, () => []);
  for (const c of unique) curveCards[Math.min(6, Math.round(c.mv))].push(c);
  const totalPips = identity.reduce((s, c) => s + (stats.pips[c] || 0), 0);
  const totalSources = Math.max(stats.lands, t.lands * Math.min(1, stats.size / 100));
  const colors = identity.map((c) => {
    const pips = stats.pips[c] || 0;
    const share = totalPips ? pips / totalPips : 0;
    const want = pips ? Math.max(tuning.analytics.minSources * Math.min(1, stats.size / 100), Math.round(totalSources * share)) : 0;
    let heaviest;
    for (const card of unique) {
      const n = (card.manaCost.split(" // ")[0].match(/\{[^}]+\}/g) || []).filter((s) => s.includes(c)).length;
      if (n >= 2 && (!heaviest || n > heaviest.pips)) heaviest = { name: card.name, pips: n };
    }
    const sources2 = stats.sources[c] || 0;
    return { color: c, pips, sources: sources2, want: Math.round(want), low: want > 0 && sources2 / want < tuning.analytics.sourcesLowBelow, heaviest };
  });
  const types = TYPES.map((label) => {
    const cards = unique.filter((c) => c.typeLine.split(" // ")[0].includes(label));
    return { label, count: cards.reduce((s, c) => s + nonland.filter((x) => x === c).length, 0), cards };
  }).filter((x) => x.count);
  return {
    stats,
    roles,
    interaction: { count: inter.length, cards: inter },
    lands: { effective: stats.lands, real: stats.realLands, basics, nonbasics, mdfcs, target: t.lands, level: level(stats.lands, t.lands) },
    curve: { counts: stats.curve, target: t.curve, cards: curveCards },
    colors,
    types,
    themes: deckThemes(deck)
  };
}
function deckThemes(deck) {
  const groups = /* @__PURE__ */ new Map();
  const add = (c, w) => {
    const seen = /* @__PURE__ */ new Set();
    for (const f of themeFeaturesOf(c)) {
      const k = chipKey(f);
      if (seen.has(k)) continue;
      seen.add(k);
      if (!groups.has(k)) groups.set(k, { label: chipLabel(f), cards: /* @__PURE__ */ new Map(), weight: 0 });
      const g = groups.get(k);
      g.cards.set(c.name, c);
      g.weight += w;
    }
  };
  for (const n of deck.commanders) {
    const c = cached(n);
    if (c) add(c, 2);
  }
  for (const c of new Map(spells(deck).map((c2) => [c2.name, c2])).values()) add(c, 1);
  return [...groups.entries()].map(([key, g]) => ({ key, label: g.label, count: [...g.cards.values()].filter((c) => !deck.commanders.includes(c.name)).length, cards: [...g.cards.values()].sort(byMv), weight: g.weight })).filter((g) => g.count >= tuning.analytics.themeMinCards).sort((a, b) => b.weight - a.weight || a.label.localeCompare(b.label)).slice(0, tuning.analytics.themes).map(({ weight: _w, ...g }) => g);
}
function biggestGap(stats, baseline2, identity, deck) {
  const B = tuning.balance;
  const t = targets(baseline2);
  const progress = Math.min(1, stats.nonland.length / B.fullAt);
  let best;
  let bestD = 0;
  for (const role of B.roles) {
    if (role === "counter" && (!identity.includes("U") || !isControlDeck(deck))) continue;
    const full = t.roles[role] || 0;
    const want = full * progress;
    if (want < 1) continue;
    const have = stats.roles[role] || 0;
    const d = (want - have) / full;
    if (d > bestD) {
      bestD = d;
      best = { role, have, want: full };
    }
  }
  return bestD >= B.minGap ? best : void 0;
}
const goalFit = (s) => (s.signals.vision || 0) + (s.signals.visionPerfect || 0) * 1.5 + (s.signals.theme || 0) + (s.signals.lookingFor || 0) + (s.signals.mechanicOverlap || 0) * 0.3;
function rankCuts(goal, pool, ctx) {
  const g = tuning.upgradeGoals[goal] || tuning.upgradeGoals.powerUp;
  const weights = { ...tuning.weights, ...g.weights, roleGap: 0, curveFit: 0, curveOver: 0 };
  const sctx = { ...ctx, weights };
  const deckCards = ctx.deck.cards.filter((c) => c.board === "main").map((c) => cached(c.name)).filter((c) => !!c && !c.isLand && !ctx.deck.commanders.includes(c.name));
  const cutScore = (s) => {
    switch (g.cutBias) {
      case "strongest":
        return -((s.signals["edhrec.inclusion"] || 0) + (s.signals["scryfall.popularity"] || 0) + (s.card.gameChanger ? 2 : 0));
      case "priciest":
        return -(s.card.priceUsd || 0);
      case "offTheme":
        return (s.signals.theme || 0) + (s.signals["edhrec.theme"] || 0) + (s.signals.affinity || 0);
      case "offGoal":
        return goalFit(s);
      default:
        return s.score;
    }
  };
  const cuts = deckCards.map((c) => scoreCard(c, pool.get(c.name), sctx)).sort((a, b) => cutScore(a) - cutScore(b));
  return { cuts, sctx };
}
function upgradePairs(goal, pool, candidates, ctx, identity, dismissed, limit = 30) {
  var _a;
  const g = tuning.upgradeGoals[goal];
  if (!g) return [];
  const { cuts, sctx } = rankCuts(goal, pool, ctx);
  const adds = candidates.filter((c) => !c.isLand && !excluded(c, ctx.deck, ctx.stats, identity)).map((c) => scoreCard(c, pool.get(c.name), sctx)).sort((a, b) => b.score - a.score);
  const used = /* @__PURE__ */ new Set();
  const pairs = [];
  for (const cut of cuts) {
    if (pairs.length >= limit) break;
    const cutRoles = rolesOf(cut.card);
    const add = adds.find((a) => {
      if (used.has(a.card.name) || dismissed.has(cut.card.name + ">" + a.card.name)) return false;
      if (cutRoles.length && !a.roles.some((r) => cutRoles.includes(r))) return false;
      if (goal === "budget" && (a.card.priceUsd ?? 0) >= (cut.card.priceUsd ?? 0) * 0.8) return false;
      if (goal === "powerUp" && a.score <= cut.score) return false;
      if (goal === "powerDown" && (a.signals["scryfall.popularity"] || 0) >= (cut.signals["scryfall.popularity"] || 0)) return false;
      if (goal === "custom" && goalFit(a) <= goalFit(cut)) return false;
      if (goal === "theme" && (a.signals.theme || 0) + (a.signals["edhrec.theme"] || 0) <= (cut.signals.theme || 0) + (cut.signals["edhrec.theme"] || 0)) return false;
      return true;
    });
    if (!add) continue;
    used.add(add.card.name);
    const role = cutRoles[0] ? (_a = tuning.roles.find((r) => r.key === cutRoles[0])) == null ? void 0 : _a.label.toLowerCase() : "";
    const why = {
      strongest: "One of the strongest cards in the deck",
      weakest: "Weakest fit in the deck",
      offTheme: "Least on-theme card",
      offGoal: "Least in line with your goal",
      priciest: "One of the priciest cards"
    };
    let note = role ? `Same role: ${role}` : why[g.cutBias] || "Weakest fit in the deck";
    if (goal === "custom") note = add.reasons.find((r) => /vision|theme|🎯/.test(r)) || note;
    if (goal === "budget" && cut.card.priceUsd != null && add.card.priceUsd != null) note = `Saves $${(cut.card.priceUsd - add.card.priceUsd).toFixed(2)}`;
    const addRoles = add.roles;
    const others = cuts.filter((c) => c !== cut);
    const sameRole = others.filter((c) => addRoles.length && c.roles.some((r) => addRoles.includes(r)));
    const alts = [...sameRole, ...others.filter((c) => !sameRole.includes(c))].slice(0, tuning.upgrade.cutOptions);
    pairs.push({ cut, add, note, alts });
  }
  return pairs;
}
const baseline = { deckCount: 0, roles: {}, curve: [...tuning.defaults.curve], lands: tuning.defaults.lands, cardFrequency: {} };
const settings0 = { collectionOn: false, collection: [], globalAffinity: {}, pickCounts: {} };
function rng(seed) {
  let s = seed || 1;
  return () => ((s = Math.imul(s ^ s >>> 15, 2246822507) + 2654435769) >>> 0) / 4294967296;
}
const now = () => performance.now();
async function mergeInto(w, cands) {
  for (const c of cands) {
    const prev = w.pool.get(c.name);
    if (!prev) {
      w.pool.set(c.name, { ...c, signals: { ...c.signals }, reasons: [...c.reasons] });
      continue;
    }
    for (const [k, v] of Object.entries(c.signals)) prev.signals[k] = Math.max(prev.signals[k] ?? -Infinity, v);
  }
  const db = await getCards(cands.map((c) => c.name));
  const have = new Set(w.poolCards.map((c) => c.name)), haveL = new Set(w.landCards.map((c) => c.name));
  for (const c of db.values()) {
    if (!c.identity.every((x) => w.identity.includes(x))) continue;
    if (c.isLand) {
      if (!haveL.has(c.name)) {
        haveL.add(c.name);
        w.landCards.push(c);
      }
    } else if (!have.has(c.name)) {
      have.add(c.name);
      w.poolCards.push(c);
    }
  }
}
async function averageDeck(names) {
  var _a, _b;
  try {
    const r = await fetch(`https://json.edhrec.com/pages/average-decks/${edhrecSlug(names)}.json`);
    if (!r.ok) return [];
    const j = await r.json();
    if (Array.isArray(j.deck)) return j.deck.map((l) => l.replace(/^\d+\s+/, "").trim());
    const lists = ((_b = (_a = j.container) == null ? void 0 : _a.json_dict) == null ? void 0 : _b.cardlists) || [];
    return lists.flatMap((l) => (l.cardviews || []).map((c) => c.name));
  } catch {
    return [];
  }
}
async function openWorld(cfg) {
  const errors = [];
  const t0 = now();
  const db = await getCards([...cfg.commanders, ...cfg.companion ? [cfg.companion] : []]);
  const commanders = cfg.commanders.map((n) => db.get(norm(n))).filter((c) => !!c);
  if (commanders.length !== cfg.commanders.length) errors.push("commander not found");
  const identity = [...new Set(commanders.flatMap((c) => c.identity))];
  const deck = {
    id: "p-" + cfg.commanders.join("+"),
    name: "pressure",
    commanders: commanders.map((c) => c.name),
    companion: cfg.companion,
    bracket: cfg.bracket ?? 3,
    spice: cfg.spice,
    comboMode: cfg.comboMode,
    budgetCard: cfg.budgetCard,
    budgetDeck: cfg.budgetDeck,
    theme: "",
    cards: [],
    skipped: [],
    history: [],
    affinity: {},
    mode: "build",
    createdAt: 0,
    updatedAt: 0,
    vision: { picks: [], features: [], goal: cfg.goal, goalFeatures: [] }
  };
  const w = { deck, pool: /* @__PURE__ */ new Map(), poolCards: [], landCards: [], identity, commanders, avg: [], gatherMs: 0, tagMs: 0, errors };
  const ctx = () => ({ deck: w.deck, commanders, identity, baseline, settings: settings0, favorites: [] });
  const results = await Promise.all(sources.map(async (s) => {
    try {
      return await s.gather(ctx());
    } catch (e) {
      errors.push("source " + s.id + ": " + e);
      return [];
    }
  }));
  await mergeInto(w, results.flat());
  const lands = await search(`t:land -t:basic id<=${identityQuery(identity)} f:commander`, 2).catch(() => []);
  await mergeInto(w, lands.map((c) => ({ name: c.name, signals: { "scryfall.popularity": c.edhrecRank ? Math.max(0, 1 - Math.log10(c.edhrecRank) / 4.5) : 0 }, reasons: [] })));
  await getCards(["Plains", "Island", "Swamp", "Mountain", "Forest", "Wastes"]);
  w.gatherMs = now() - t0;
  const t1 = now();
  await tagPool(identityQuery(identity));
  bumpOtagVersion();
  w.tagMs = now() - t1;
  w.avg = await averageDeck(w.deck.commanders);
  if (w.avg.length) await getCards(w.avg);
  return w;
}
function signposts(w, r, noneOfThese = false) {
  var _a;
  const gv = goalVision(((_a = w.deck.vision) == null ? void 0 : _a.goal) || "", w.poolCards);
  const seed = gv.goalFeatures;
  const shown = /* @__PURE__ */ new Set();
  const picks = [];
  const log = [];
  let goalInR1 = false, goalShown = 0;
  for (let i = 0; i < tuning.direction.rounds; i++) {
    const opts2 = nextRound(w.poolCards, w.pool, picks, shown, w.deck, /* @__PURE__ */ new Set(), r, seed, rejectedFeatures(log));
    opts2.forEach((c) => shown.add(c.name));
    const hits = noneOfThese ? [] : seed.length ? opts2.filter((c) => hitsGoal(c, seed)) : opts2.slice(0, 1);
    if (seed.length && hits.length) {
      goalShown += hits.length;
      if (i === 0) goalInR1 = true;
    }
    picks.push(...hits);
    log.push({ shown: opts2, picks: hits });
  }
  const opts = themeOptions(seed, picks, w.commanders);
  const on = defaultThemesOn(opts);
  const off = new Set(opts.filter((o) => !on.has(o.key)).flatMap((o) => o.features));
  w.deck = { ...w.deck, vision: {
    picks: picks.map((p) => p.name),
    features: opts.filter((o) => on.has(o.key)).flatMap((o) => o.features),
    perfect: [],
    starred: opts.filter((o) => on.has(o.key) && o.starred).flatMap((o) => o.features),
    ...gv,
    goalFeatures: gv.goalFeatures.filter((f) => !off.has(f)),
    offThemes: off.size ? [...off] : void 0,
    passed: [...shown].filter((n) => !picks.some((p) => p.name === n)),
    passedAt: 0
  } };
  return { goalFeatures: gv.goalFeatures, goalInR1, goalShown, chips: opts.filter((o) => on.has(o.key)).map((o) => o.label), roundsShown: log.map((l) => l.shown.length) };
}
function recent(deck) {
  const out = [];
  for (let i = deck.history.length - 1; i >= 0 && out.length < tuning.feed.recentWindow; i--) {
    const a = deck.history[i];
    if (a.kind === "swipe" || a.kind === "add") out.push(a.features);
  }
  return out;
}
function swipeUntil(w, r, maxSwipes, wantSpells, combos) {
  var _a, _b, _c, _d;
  const log = [];
  const goal = ((_a = w.deck.vision) == null ? void 0 : _a.goalFeatures) || [];
  const visionF = ((_b = w.deck.vision) == null ? void 0 : _b.features) || [];
  const avg = new Set(w.avg);
  const pulled = /* @__PURE__ */ new Set();
  let settings = settings0;
  for (let i = 0; i < maxSwipes; i++) {
    const deck = w.deck;
    const stats = deckStats(deck);
    if (stats.nonland.length >= wantSpells) break;
    const t = now();
    const ctx = { deck, stats, baseline, settings, phase: staplePhase(deck, w.pool), deckFeatures: deckFeatureCounts(deck, cached), recent: recent(deck), comboMap: comboPieces(combos.almost, deck) };
    const m = momentum(deck, w.poolCards) ?? null;
    const ranked = rank(w.poolCards, w.pool, { ...ctx, momentum: m }, w.identity);
    const sp = spiceOf(deck);
    const gapRole = (ctx.phase ?? 0) > 0 ? (_c = biggestGap(stats, baseline, w.identity, deck)) == null ? void 0 : _c.role : void 0;
    const next = pickFeed(ranked, deck, m, r, sp.explore, sp.exploreDepth, gapRole);
    const rankMs = now() - t;
    if (!next) break;
    const c = next.card;
    const sig = ((_d = w.pool.get(c.name)) == null ? void 0 : _d.signals) || {};
    const incl = sig["edhrec.inclusion"] ?? 0, syn = sig["edhrec.synergy"] ?? 0;
    const g = goal.length > 0 && hitsGoal(c, goal);
    const v = !goal.length && visionF.length > 0 && hitsGoal(c, visionF);
    const status = bracketStatus(deck, stats, combos.included);
    const flagged = bracketFlags(c, deck, stats, status, combos.almost).length > 0;
    const p = flagged ? 0 : g || v ? 0.9 : incl >= 0.3 || syn >= 0.25 ? 0.6 : incl >= 0.12 ? 0.25 : 0.08;
    const liked = r() < p;
    log.push({ name: c.name, liked, goal: g, vision: v, incl, syn, flagged, inAvg: avg.has(c.name), rankMs, poolSize: w.poolCards.length, staple: !!next.signals.staple });
    w.deck = swipeDeck(deck, settings, c.name, liked ? "right" : "left").deck;
    if (liked) {
      const extra = otagsOf(c).filter((t2) => !pulled.has(t2) && (pulled.add(t2), true)).flatMap(membersOf);
      if (extra.length) {
        for (const n of extra) if (!w.pool.has(n)) w.pool.set(n, { name: n, signals: {}, reasons: [] });
        for (const n of extra) {
          const cc = cached(n);
          if (cc && !cc.isLand && cc.identity.every((x) => w.identity.includes(x)) && !w.poolCards.includes(cc)) w.poolCards.push(cc);
        }
      }
    }
  }
  return log;
}
function evaluate(w, deck, combos) {
  var _a;
  const stats = deckStats(deck);
  const main = deck.cards.filter((c) => c.board === "main");
  const dupes = main.filter((c) => c.qty > 1 && !isBasic(c.name)).map((c) => c.name);
  const names = main.map((c) => c.name);
  const dupNames = names.filter((n, i) => names.indexOf(n) !== i);
  const offColor = main.filter((c) => {
    const k = cached(c.name);
    return k && !fitsIdentity(k, w.identity);
  }).map((c) => c.name);
  const illegal = main.filter((c) => {
    const k = cached(c.name);
    return k && !k.legalCommander;
  }).map((c) => c.name);
  const missing = main.filter((c) => !cached(c.name)).map((c) => c.name);
  const companionBreaks = deck.companion ? main.filter((c) => {
    const k = cached(c.name);
    return k && companionBlock(k, deck.companion, []);
  }).map((c) => c.name) : [];
  const budgetBreaks = deck.budgetCard ? main.filter((c) => {
    var _a2;
    return (((_a2 = cached(c.name)) == null ? void 0 : _a2.priceUsd) ?? 0) > deck.budgetCard;
  }).map((c) => c.name) : [];
  const status = bracketStatus(deck, stats, combos);
  const t = targets(baseline);
  const goal = ((_a = deck.vision) == null ? void 0 : _a.goalFeatures) || [];
  const spells2 = stats.nonland.filter((c) => !deck.commanders.includes(c.name));
  const goalShare = goal.length ? spells2.filter((c) => hitsGoal(c, goal)).length / Math.max(1, spells2.length) : null;
  const avgSet = new Set(w.avg);
  const nonbasic = main.filter((c) => !isBasic(c.name));
  const overlap = w.avg.length ? nonbasic.filter((c) => avgSet.has(c.name)).length / Math.max(1, nonbasic.length) : null;
  const a = analyze(deck, baseline, w.identity, stats);
  const notes = deckNotes(stats, baseline);
  const basics = main.filter((c) => isBasic(c.name)).reduce((s, c) => s + c.qty, 0);
  return {
    size: stats.size,
    dupes: [...dupes, ...dupNames],
    offColor,
    illegal,
    missing,
    companionBreaks,
    budgetBreaks,
    bracketOk: status.within,
    bracketProblems: status.problems,
    lands: +stats.lands.toFixed(1),
    realLands: stats.realLands,
    basics,
    mdfcs: stats.mdfcs,
    avgMv: +stats.avgMv.toFixed(2),
    curve: stats.curve,
    roles: stats.roles,
    roleTargets: t.roles,
    lightRoles: a.roles.filter((r) => r.level === "light").map((r) => r.key),
    heavyRoles: a.roles.filter((r) => r.level === "heavy").map((r) => r.key),
    notes,
    lowColors: a.colors.filter((c) => c.low).map((c) => c.color),
    goalShare,
    overlap,
    price: Math.round(stats.price),
    gameChangers: stats.gameChangers.length,
    tutors: stats.tutors.length,
    themes: a.themes.slice(0, 4).map((t2) => `${t2.label} ${t2.count}`)
  };
}
function evaluateAvg(w) {
  if (!w.avg.length) return null;
  const counts = /* @__PURE__ */ new Map();
  for (const n of w.avg) counts.set(n, (counts.get(n) || 0) + 1);
  const deck = { ...w.deck, cards: [...counts].filter(([n]) => !w.deck.commanders.includes(n)).map(([name, qty]) => ({ name, qty, board: "main", addedBy: "import" })) };
  const e = evaluate(w, deck, []);
  return { size: e.size, lands: e.lands, avgMv: e.avgMv, roles: e.roles, goalShare: e.goalShare, price: e.price, gameChangers: e.gameChangers, lightRoles: e.lightRoles, missing: e.missing.length };
}
async function finish(w, deck) {
  const combos = await findCombos(deck.commanders, deck.cards.filter((c) => c.board === "main").map((c) => c.name)).catch(() => ({ included: [], almost: [] }));
  const t = now();
  const plan = planFinish({ deck, baseline, settings: settings0, pool: w.pool, poolCards: w.poolCards, landCards: w.landCards, identity: w.identity, combos });
  const ms = now() - t;
  const done = { ...deck, cards: applyAdds(deck.cards, plan.adds) };
  const after = await findCombos(done.commanders, done.cards.filter((c) => c.board === "main").map((c) => c.name)).catch(() => ({ included: [], almost: [] }));
  const infinite2 = relevantCombos(after.included).filter((c) => c.cards.length === 2).map((c) => c.cards.join(" + "));
  return { deck: done, ms, spellsWanted: plan.spellsWanted, landsWanted: plan.landsWanted, added: plan.adds.reduce((s, a) => s + a.qty, 0), eval: evaluate(w, done, after.included), combosIncluded: relevantCombos(after.included).length, infinite2 };
}
async function pressure(cfg, seed = 1) {
  const r = rng(seed);
  const w = await openWorld(cfg);
  if (!w.commanders.length) return { cfg, errors: w.errors };
  const sign = signposts(w, r, cfg.noneOfThese);
  const afterSign = w.deck;
  const poolAtStart = { spells: w.poolCards.length, lands: w.landCards.length, candidates: w.pool.size };
  const instant = await finish(w, afterSign);
  const combos0 = { included: [], almost: [] };
  const wantSpells = 100 - Math.ceil(tuning.defaults.lands) - w.deck.commanders.length;
  const log = swipeUntil(w, r, 260, wantSpells, combos0);
  const built = await finish(w, w.deck);
  const accepted = log.filter((x) => x.liked);
  const at = (n) => {
    let k = 0;
    for (let i = 0; i < log.length; i++) if (log[i].liked && ++k >= n) return i + 1;
    return null;
  };
  const first = log.slice(0, 50);
  const share = (xs, f) => +(xs.filter(f).length / Math.max(1, xs.length)).toFixed(2);
  const defensible = (x) => x.goal || x.vision || x.incl >= 0.1 || x.syn >= 0.15 || x.inAvg;
  const ms = log.map((x) => x.rankMs).sort((a, b) => a - b);
  return {
    cfg,
    errors: w.errors,
    gatherMs: Math.round(w.gatherMs),
    tagMs: Math.round(w.tagMs),
    avgDeckCards: w.avg.length,
    poolAtStart,
    poolAtEnd: w.poolCards.length,
    signposts: sign,
    swipes: {
      total: log.length,
      accepted: accepted.length,
      acceptRate: share(log, (x) => x.liked),
      to20: at(20),
      to40: at(40),
      toFull: at(wantSpells),
      first50: { goal: share(first, (x) => x.goal), vision: share(first, (x) => x.vision), edhrec: share(first, (x) => x.incl >= 0.1 || x.syn >= 0.15 || x.inAvg), defensible: share(first, defensible), inAvg: share(first, (x) => x.inAvg), flagged: share(first, (x) => x.flagged), lowSignal: share(first, (x) => !defensible(x)) },
      all: { goal: share(log, (x) => x.goal), defensible: share(log, defensible), inAvg: share(log, (x) => x.inAvg) },
      rankMsMedian: +(ms[Math.floor(ms.length / 2)] || 0).toFixed(1),
      rankMsP95: +(ms[Math.floor(ms.length * 0.95)] || 0).toFixed(1),
      firstTen: log.slice(0, 10).map((x) => x.name)
    },
    instant: { ms: Math.round(instant.ms), added: instant.added, ...instant.eval, combos: instant.combosIncluded, infinite2: instant.infinite2 },
    built: { ms: Math.round(built.ms), added: built.added, ...built.eval, combos: built.combosIncluded, infinite2: built.infinite2 },
    avg: evaluateAvg(w)
  };
}
const CONFIGS = [
  { commanders: ["Tatyova, Benthic Druid"], goal: "landfall, bounce my lands back to hand" },
  { commanders: ["Teysa Karlov"], goal: "aristocrats: sacrifice tokens and drain everyone" },
  { commanders: ["Zedruu the Greathearted"], goal: "give my opponents bad permanents", bracket: 2 },
  { commanders: ["Atraxa, Praetors' Voice"], goal: "proliferate superfriends", bracket: 4 },
  { commanders: ["Krenko, Mob Boss"], goal: "goblins go wide" },
  { commanders: ["Talrand, Sky Summoner"], goal: "spellslinger, cast lots of instants and sorceries" },
  { commanders: ["K'rrik, Son of Yawgmoth"], goal: "pay life for value, black devotion" },
  { commanders: ["Light-Paws, Emperor's Voice"], goal: "auras voltron" },
  { commanders: ["Ezuri, Renegade Leader"], goal: "elf tribal" },
  { commanders: ["Kenrith, the Returned King"] },
  { commanders: ["Karn, Legacy Reforged"], goal: "big artifacts" },
  { commanders: ["Thrasios, Triton Hero", "Tymna the Weaver"], bracket: 4 },
  { commanders: ["Rograkh, Son of Rohgahh", "Silas Renn, Seeker Adept"], goal: "artifacts recursion" },
  { commanders: ["Wilson, Refined Grizzly", "Raised by Giants"], goal: "voltron one big creature" },
  { commanders: ["Abdel Adrian, Gorion's Ward", "Candlekeep Sage"], goal: "blink creatures for ETB value" },
  { commanders: ["The Thirteenth Doctor", "Yasmin Khan"], goal: "time counters, suspend" },
  { commanders: ["Edgar Markov"], goal: "vampires", companion: "Lurrus of the Dream-Den" },
  { commanders: ["Rhys the Redeemed"], goal: "tokens", companion: "Kaheera, the Orphanguard" },
  { commanders: ["Sythis, Harvest's Hand"], goal: "enchantress", bracket: 2 },
  { commanders: ["Meren of Clan Nel Toth"], goal: "sacrifice creatures and reanimate them" },
  { commanders: ["Muldrotha, the Gravetide"], goal: "self mill and play from graveyard" },
  { commanders: ["Lathril, Blade of the Elves"], goal: "elves tokens drain" },
  { commanders: ["The Ur-Dragon"], goal: "dragons", bracket: 4 },
  { commanders: ["Yuriko, the Tiger's Shadow"], goal: "ninjas" },
  { commanders: ["Prosper, Tome-Bound"], goal: "exile cards and play them, treasure" },
  { commanders: ["Niv-Mizzet, Parun"], goal: "draw cards to ping opponents, wheels" },
  { commanders: ["Gishath, Sun's Avatar"], goal: "dinosaurs" },
  { commanders: ["Ghave, Guru of Spores"], goal: "+1/+1 counters and tokens" },
  { commanders: ["Kinnan, Bonder Prodigy"], goal: "infinite mana combo", bracket: 5, comboMode: "seek", spice: 1 },
  { commanders: ["Edric, Spymaster of Trest"], goal: "evasive creatures draw", bracket: 2, budgetCard: 2 },
  { commanders: ["Chulane, Teller of Tales"], budgetDeck: 150 },
  { commanders: ["Lord Windgrace"], goal: "lands in graveyard", spice: 4 },
  { commanders: ["Sliver Gravemother"], goal: "slivers" },
  { commanders: ["Kozilek, the Great Distortion"], goal: "eldrazi ramp", spice: 5 }
];
async function runAll(cfgs = CONFIGS, from = 0) {
  var _a;
  const g = globalThis;
  g.__pressure ?? (g.__pressure = { done: 0, total: cfgs.length, results: [] });
  g.__pressure.total = cfgs.length;
  for (let i = from; i < cfgs.length; i++) {
    g.__pressure.current = cfgs[i].commanders.join(" + ");
    try {
      g.__pressure.results[i] = await pressure(cfgs[i], i + 1);
    } catch (e) {
      g.__pressure.results[i] = { cfg: cfgs[i], crash: String(e), stack: (_a = e == null ? void 0 : e.stack) == null ? void 0 : _a.slice(0, 600) };
    }
    g.__pressure.done = i + 1;
  }
  g.__pressure.current = void 0;
  return g.__pressure;
}
async function upgradeCheck(cfg) {
  const w = await openWorld(cfg);
  if (!w.avg.length) return { cfg, error: "no average deck" };
  const counts = /* @__PURE__ */ new Map();
  for (const n of w.avg) if (!w.deck.commanders.includes(n)) counts.set(n, (counts.get(n) || 0) + 1);
  const deck = { ...w.deck, mode: "upgrade", cards: [...counts].map(([name, qty]) => ({ name, qty, board: "main", addedBy: "import" })) };
  const out = { cfg: cfg.commanders.join(" + "), deckSize: deckStats(deck).size };
  for (const goal of ["powerUp", "powerDown", "budget", "custom"]) {
    const d = goal === "custom" ? { ...deck, vision: { ...deck.vision, ...goalVision(cfg.goal || "more removal", w.poolCards) } } : deck;
    const stats = deckStats(d);
    const ctx = { deck: d, stats, baseline, settings: settings0, deckFeatures: deckFeatureCounts(d, cached) };
    const t = now();
    const pairs = upgradePairs(goal, w.pool, w.poolCards, ctx, w.identity, /* @__PURE__ */ new Set());
    const ms = now() - t;
    const bad = pairs.filter((p) => !fitsIdentity(p.add.card, w.identity) || d.cards.some((c) => c.name === p.add.card.name));
    const roleMatch = pairs.filter((p) => {
      const r = rolesOf(p.cut.card);
      return !r.length || p.add.roles.some((x) => r.includes(x));
    }).length;
    const saved = pairs.reduce((s, p) => s + ((p.cut.card.priceUsd ?? 0) - (p.add.card.priceUsd ?? 0)), 0);
    const gcIn = pairs.filter((p) => p.add.card.gameChanger).length, gcOut = pairs.filter((p) => p.cut.card.gameChanger).length;
    out[goal] = { pairs: pairs.length, ms: Math.round(ms), bad: bad.length, roleMatch, saved: Math.round(saved), gcIn, gcOut, sample: pairs.slice(0, 4).map((p) => `${p.cut.card.name} -> ${p.add.card.name}`) };
  }
  return out;
}
async function perfProbe(cfg, swipes = 300) {
  const w = await openWorld(cfg);
  const r = rng(7);
  const samples = [];
  let settings = settings0;
  const pulled = /* @__PURE__ */ new Set();
  for (let i = 0; i < swipes; i++) {
    const deck = w.deck;
    const t2 = now();
    const stats = deckStats(deck);
    const ctx = { deck, stats, baseline, settings, phase: staplePhase(deck, w.pool), deckFeatures: deckFeatureCounts(deck, cached), recent: recent(deck) };
    const m = momentum(deck, w.poolCards) ?? null;
    const ranked = rank(w.poolCards, w.pool, { ...ctx, momentum: m }, w.identity);
    const next = pickFeed(ranked, deck, m, r);
    const ms = now() - t2;
    if (i % 20 === 0) samples.push({ i, pool: w.poolCards.length, ms: Math.round(ms) });
    if (!next) break;
    const like = stats.size < 64 && r() < 0.7;
    ({ deck: w.deck, settings } = swipeDeck(deck, settings, next.card.name, like ? "right" : "left"));
    if (like) for (const n of otagsOf(next.card).filter((t22) => !pulled.has(t22) && (pulled.add(t22), true)).flatMap(membersOf)) {
      const cc = cached(n);
      if (cc && !cc.isLand && cc.identity.every((x) => w.identity.includes(x)) && !w.pool.has(n)) {
        w.pool.set(n, { name: n, signals: {}, reasons: [] });
        w.poolCards.push(cc);
      }
    }
  }
  const json = JSON.stringify(w.deck);
  const t = now();
  for (let k = 0; k < 20; k++) JSON.stringify(Array(1).fill(w.deck));
  const ser = (now() - t) / 20;
  return { cfg: cfg.commanders.join(" + "), samples, deckBytes: json.length, historyLen: w.deck.history.length, skipped: w.deck.skipped.length, serializeMs: +ser.toFixed(2) };
}
async function feedProbe(cfg, n = 30, seed = 1) {
  var _a;
  const r = rng(seed);
  const w = await openWorld(cfg);
  const sign = signposts(w, r, cfg.noneOfThese);
  const combos0 = { included: [], almost: [] };
  const log = swipeUntil(w, r, n, 999, combos0);
  const withEdh = w.poolCards.filter((c) => {
    var _a2;
    return (((_a2 = w.pool.get(c.name)) == null ? void 0 : _a2.signals["edhrec.inclusion"]) ?? 0) > 0;
  }).length;
  const stats = deckStats(w.deck);
  const ctx = { deck: w.deck, stats, baseline, settings: settings0, phase: staplePhase(w.deck, w.pool), deckFeatures: deckFeatureCounts(w.deck, cached), recent: recent(w.deck), comboMap: /* @__PURE__ */ new Map() };
  const ranked = rank(w.poolCards, w.pool, { ...ctx, momentum: momentum(w.deck, w.poolCards) ?? null }, w.identity);
  const top = ranked.slice(0, 15).map((x) => {
    var _a2;
    return { name: x.card.name, score: +x.score.toFixed(2), sig: Object.fromEntries(Object.entries(x.signals).map(([k, v]) => [k, +(+v).toFixed(2)])), src: (_a2 = w.pool.get(x.card.name)) == null ? void 0 : _a2.signals };
  });
  return { sign, vision: (_a = w.deck.vision) == null ? void 0 : _a.features, pool: w.poolCards.length, withEdh, avg: w.avg.length, log: log.map((x) => `${x.liked ? "+" : "-"} ${x.name} i${x.incl.toFixed(2)} s${x.syn.toFixed(2)}${x.inAvg ? " AVG" : ""}`), top };
}
const pressure$1 = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  CONFIGS,
  feedProbe,
  openWorld,
  perfProbe,
  pressure,
  runAll,
  tuning,
  upgradeCheck
}, Symbol.toStringTag, { value: "Module" }));
async function unpack(b64) {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"));
  return JSON.parse(await new Response(stream).text());
}
function patch(target, p) {
  for (const [k, v] of Object.entries(p)) {
    if (v && typeof v === "object" && !Array.isArray(v)) patch(target[k], v);
    else target[k] = v;
  }
}
export {
  AVOIDS,
  PIVOTS,
  SCENARIOS,
  collect,
  confidenceReport,
  directionReport,
  install,
  pack,
  patch,
  pressure$1 as pressure,
  report,
  run$1 as run,
  simOpts,
  snapshots,
  themeOtags,
  tuning,
  unpack
};
