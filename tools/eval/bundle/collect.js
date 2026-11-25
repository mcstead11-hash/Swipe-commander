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
    visionPerfect: 6,
    // matches a starred (perfect fit) theme
    comboOff: -8,
    // completes a 2-3 card infinite and the deck's combo setting is Off
    comboSeek: 4,
    // completes a 2-3 card infinite and the setting is Seek
    recentSimilar: -2.5,
    // very similar to a card you just saw (same type, mechanic, mana value)
    steer: 0,
    // set below in the steering pass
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
    jitter: 0.25
    // random exploration so the feed doesn't get stale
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
    targetPicks: 5,
    // rounds keep coming until you've picked this many cards
    maxRounds: 12,
    // ...or this many rounds have gone by (you can also tap Done any time)
    skipWeight: 1,
    // a skipped round counts against each shown card's mechanics this much
    passedWeight: 0.3,
    // the cards you didn't pick in a round you did pick from count a little against too
    rejectPenalty: 1.5,
    // how hard later rounds steer away from rejected mechanics
    cardsPerRound: 3,
    contrastPerRound: 1,
    // from round 2 on
    diversity: 2.5,
    // how hard round 1 pushes the options apart
    buildDiversity: 0.5,
    // how different the build-on options are from each other in later rounds
    visionFeatures: 6,
    // mechanic chips inferred from your picks
    seedCount: 3,
    // each vision mechanic counts like this many picked cards for mechanic overlap
    superLikeFeatures: 4,
    // most mechanics a super-like adds to the vision
    perfectMultiplier: 2.5,
    // a perfect-fit pick counts this many times a normal pick (chips, overlap, later rounds)
    poolSize: 150,
    // how many top candidates the rounds draw from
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
      maxMechanics: 4,
      // goal mechanics searched
      fadeFrom: 20,
      // goal cards in the deck before the goal boost starts fading...
      fadeTo: 45,
      // ...down to fadeFloor by this many
      fadeFloor: 0.35
    },
    chips: ["Go wide with tokens", "Steal opponents' stuff", "Big splashy turns", "Grind value from the graveyard", "Voltron one big threat", "Spells matter", "Drain and lifegain", "Lock the table down", "Mill everyone", "Blink and ETB value", "+1/+1 counters", "Landfall"],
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
      control: ["theme:theft"],
      big: ["theme:big"],
      splash: ["theme:big"],
      huge: ["theme:big"],
      ramp: ["theme:big", "theme:landfall"],
      graveyard: ["theme:graveyard"],
      recursion: ["theme:graveyard"],
      reanimat: ["theme:graveyard"],
      grind: ["theme:graveyard"],
      voltron: ["theme:voltron"],
      equipment: ["theme:voltron"],
      aura: ["theme:voltron", "theme:enchantments"],
      spell: ["theme:spells"],
      storm: ["theme:spells", "theme:copy"],
      copy: ["theme:copy"],
      drain: ["theme:lifegain", "theme:burn"],
      lifegain: ["theme:lifegain"],
      life: ["theme:lifegain"],
      burn: ["theme:burn"],
      damage: ["theme:burn"],
      lock: ["theme:stax"],
      stax: ["theme:stax"],
      tax: ["theme:stax"],
      mill: ["theme:mill"],
      blink: ["theme:blink", "theme:etb"],
      flicker: ["theme:blink"],
      etb: ["theme:etb"],
      counter: ["theme:counters"],
      "+1/+1": ["theme:counters"],
      landfall: ["theme:landfall"],
      lands: ["theme:landfall"],
      sacrifice: ["theme:sacrifice"],
      aristocrat: ["theme:sacrifice"],
      artifact: ["theme:artifacts"],
      enchantment: ["theme:enchantments"],
      discard: ["theme:discard"],
      wheel: ["theme:discard", "theme:draw"],
      flying: ["theme:flying"],
      fliers: ["theme:flying"],
      attack: ["theme:attack"],
      combat: ["theme:attack", "theme:big"],
      dragon: ["theme:dragons", "sub:dragon"],
      politic: ["theme:politics"],
      group: ["theme:politics"]
    },
    roundBoost: 1.5
    // how much the direction rounds favor cards matching your goal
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
    alternates: 6
    // swap options shown per card
  },
  challenge: {
    rollsPerPick: 3,
    // roll this many random commanders and keep the least played (1 = pure random)
    themeFromCommander: 0.4,
    // chance the theme comes from the commander's own mechanics instead of the list
    spinMs: { commander: 3200, theme: 2600 },
    // how long each wheel takes to land
    wheel: { turns: 3, freeSpeed: 0.5 },
    // full turns before landing; degrees per ms while waiting for a roll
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
    },
    // Scryfall query per mechanic, used to find deep cuts that share your deck's mechanics.
    mechanicQueries: {
      "theme:counters": 'o:"+1/+1 counter"',
      "theme:tokens": "o:create o:token",
      "theme:graveyard": "o:graveyard",
      "theme:lifegain": '(o:"gain" o:"life" or keyword:lifelink)',
      "theme:spells": 'o:"instant or sorcery"',
      "theme:artifacts": "o:artifact",
      "theme:enchantments": "o:enchantment",
      "theme:etb": "o:enters",
      "theme:attack": "o:attacks",
      "theme:discard": "o:discard",
      "theme:flying": "keyword:flying",
      "theme:blink": "o:exile o:return o:battlefield",
      "theme:landfall": '(keyword:landfall or o:"land you control enters" or o:"land enters" or o:"lands you control enter" or o:"additional land" or o:"land cards from your graveyard" or o:"for each land you control")',
      "theme:gifts": '(o:"opponent creates" or o:"opponent gains control" or o:"target player creates")',
      "theme:theft": `(o:"gain control of" or o:"you don't own")`,
      "theme:sacrifice": 'o:"sacrifice another"',
      "theme:transform": "(is:transform or is:mdfc o:transform)",
      "theme:sagas": "t:saga",
      "theme:ninjutsu": "(keyword:ninjutsu or o:unblocked)",
      "theme:mill": "o:mill",
      "theme:copy": "o:copy",
      "theme:stax": `(o:"can't" o:"each opponent")`
    }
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
      "gain-control",
      "threaten",
      "group-hug",
      "symmetrical",
      "punisher",
      "goad",
      "forced-attack",
      "monarch",
      "vote",
      "gives-opponent-tokens",
      "opponent-gains-life",
      "gift",
      "sacrifice-outlet",
      "death-trigger",
      "aristocrats",
      "edict",
      "token-generator",
      "tokens-matter",
      "anthem",
      "blink",
      "flicker",
      "clone",
      "copy-spell",
      "copy-permanent",
      "reanimation",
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
      "extra-land-drop",
      "land-destruction",
      "removal",
      "board-wipe",
      "counterspell",
      "bounce",
      "fight",
      "pacifism",
      "burn",
      "pinger",
      "life-drain",
      "lifegain",
      "evasion",
      "extra-combat",
      "extra-turn",
      "pump",
      "protection",
      "pillowfort",
      "stax",
      "tax",
      "lure",
      "chaos",
      "coin-flip",
      "enchantress",
      "spellslinger",
      "storm",
      "proliferate",
      "counters-matter",
      "equipment-matters",
      "voltron",
      "theft",
      "steal"
    ]
  },
  /* ---------- Steering: your last swipes change what comes next, right away ----------
   * Every swipe re-ranks everything after the card on screen. Recent accepts pull
   * toward their mechanics (Scryfall otags, text themes, keywords), skips push away,
   * newer swipes count more. Weight: weights.steer. Tested with tools/eval (live data).
   */
  steering: {
    halfLife: 5,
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
    commonShare: 0.25,
    // a mechanic on this share of the pool or more barely steers (e.g. "mentions artifacts")
    commonFloor: 0.1,
    scale: 1.2,
    // how much pull it takes to reach full strength (smaller = sharper)
    reasonMin: 0.4,
    // pull from one card needed to say "Because you added X"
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
    {
      key: "draw",
      label: "Card draw",
      otags: ["draw", "card-advantage"],
      target: 10,
      patterns: ["draw (a|two|three|\\w+) cards?", "draws? cards? equal", "exile the top .* you may play"]
    },
    {
      key: "removal",
      label: "Removal",
      otags: ["spot-removal", "removal"],
      target: 8,
      patterns: ["destroy target", "exile target (creature|artifact|enchantment|permanent|nonland)", "deals? \\d+ damage to (any )?target", "return target .* to its owner's hand"]
    },
    {
      key: "wipe",
      label: "Board wipes",
      otags: ["board-wipe", "sweeper"],
      target: 3,
      patterns: ["destroy all", "exile all (creatures|nonland|permanents)", "all creatures get -\\d", "each creature deals? .* damage"]
    },
    {
      key: "tutor",
      label: "Tutors",
      otags: ["tutor"],
      target: 2,
      patterns: ["search your library for a (card|creature|artifact|enchantment|instant|sorcery)"]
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
    jitterReshuffleEvery: 8
    // re-roll the random tiebreak every N swipes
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
    massLandDenial: ["destroy all lands", "each player sacrifices .* lands", "lands don't untap"],
    extraTurn: ["take an extra turn", "takes an extra turn"]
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
    // Moxfield blocks browser requests. Put a CORS proxy prefix here to
    // enable Moxfield link import (see worker/cors-proxy.js), e.g.
    // 'https://your-worker.workers.dev/?url='. Pasting text always works.
    corsProxy: "https://jolly-wave-86e5.mcstead11.workers.dev/?url="
    // your Cloudflare worker (proxy/worker.js); overridable in Home > Collection & sync
  }
};
let scryfallQueue = Promise.resolve();
function scryfallFetch(url, init) {
  const run = scryfallQueue.then(async () => {
    const res = await fetch(url, { ...init, headers: { Accept: "application/json", ...(init == null ? void 0 : init.headers) || {} } });
    await new Promise((r) => setTimeout(r, tuning.network.scryfallDelayMs));
    return res;
  });
  scryfallQueue = run.catch(() => void 0);
  return run;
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
const mem$1 = /* @__PURE__ */ new Map();
let idbOk = typeof indexedDB !== "undefined";
const stores = idbOk ? { cards: createStore("sc-cards", "kv"), meta: createStore("sc-meta", "kv"), app: createStore("sc-app", "kv") } : null;
async function kvGet(store, key) {
  if (stores && idbOk) {
    try {
      return await get(key, stores[store]);
    } catch {
      idbOk = false;
    }
  }
  return mem$1.get(store + ":" + key);
}
async function kvSet(store, key, val) {
  if (stores && idbOk) {
    try {
      return await set(key, val, stores[store]);
    } catch {
      idbOk = false;
    }
  }
  mem$1.set(store + ":" + key, val);
}
async function kvGetMany(store, keys) {
  if (stores && idbOk) {
    try {
      return await getMany(keys, stores[store]);
    } catch {
      idbOk = false;
    }
  }
  return keys.map((k) => mem$1.get(store + ":" + k));
}
async function kvSetMany(store, entries) {
  if (stores && idbOk) {
    try {
      return await setMany(entries, stores[store]);
    } catch {
      idbOk = false;
    }
  }
  for (const [k, v] of entries) mem$1.set(store + ":" + k, v);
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
  if (hit && Date.now() - hit.at < 3 * 864e5) return hit.page;
  const json = await getJson(BASE + path + ".json");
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
const STOP = /* @__PURE__ */ new Set(["want", "deck", "cards", "card", "that", "this", "with", "into", "more", "less", "lots", "play", "make", "have", "like", "some", "them", "they", "their", "from", "lean", "just", "game", "games", "good", "really", "should", "would", "every", "turn", "turns"]);
function themeMatches(theme, themes) {
  const words = theme.toLowerCase().split(/[^a-z0-9+]+/).filter((w) => w.length > 3 && !STOP.has(w));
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
    const themeText = [ctx.deck.theme, (_a = ctx.deck.vision) == null ? void 0 : _a.goal].filter(Boolean).join(" ");
    if (themeText) {
      for (const t of themeMatches(themeText, main.themes)) {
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
  const front = faces[0] || c;
  const typeLine = c.type_line || faces.map((f) => f.type_line).join(" // ");
  const frontType = front.type_line || typeLine;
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
    oracleId: c.oracle_id || front.oracle_id || c.id,
    manaCost: c.mana_cost ?? front.mana_cost ?? "",
    mv: c.cmc ?? 0,
    typeLine,
    oracle,
    colors: c.colors || front.colors || [],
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
  for (let p = 0; p < pages && url; p++) {
    try {
      const res = await scryfallFetch(url);
      if (!res.ok) break;
      const json = await res.json();
      out.push(...(json.data || []).map(trimCard));
      url = json.has_more ? json.next_page : null;
    } catch {
      break;
    }
  }
  remember(out);
  if (out.length) {
    await kvSetMany("cards", out.map((c) => [norm(c.name), c]));
    await kvSet("meta", key, { at: Date.now(), names: out.map((c) => c.name) });
  }
  return out;
}
const identityQuery = (ci) => ci.length ? ci.join("").toLowerCase() : "c";
const otagIndex = /* @__PURE__ */ new Map();
const flagIndex = /* @__PURE__ */ new Map();
const loadedIdentities = /* @__PURE__ */ new Set();
const cardOtags = /* @__PURE__ */ new Map();
function otagsOf(card) {
  return [...cardOtags.get(norm(card.name)) || []];
}
const compiled = tuning.roles.map((r) => ({ key: r.key, res: r.patterns.map((p) => new RegExp(p, "i")) }));
function spellText(card) {
  const faces = card.oracle.split("\n//\n");
  const types = card.typeLine.split(" // ");
  if (faces.length < 2 || card.isLand) return card.oracle;
  return faces.filter((_, i) => !/\bLand\b/.test(types[i] || "")).join("\n") || faces[0];
}
function heuristicRoles(card) {
  if (card.isLand) return [];
  const text = spellText(card).replace(/\([^)]*\)/g, "");
  return compiled.filter((r) => r.res.some((re) => re.test(text))).map((r) => r.key);
}
function rolesOf(card) {
  const tagged = otagIndex.get(norm(card.name));
  if (tagged && tagged.size) return [...tagged];
  return heuristicRoles(card);
}
function tag(index, name, key) {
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
  for (const role of tuning.roles) {
    const q = `(${role.otags.map((t) => `otag:${t}`).join(" or ")})${idq} f:commander -t:land`;
    const cards = await search(q, tuning.roleIndexPages);
    for (const c of cards) tag(otagIndex, c.name, role.key);
    found.push(...cards);
  }
  for (const [flag, tags] of Object.entries(tuning.bracketOtags)) {
    const q = `(${tags.map((t) => `otag:${t}`).join(" or ")})${idq} f:commander`;
    const cards = await search(q, 1);
    for (const c of cards) tag(flagIndex, c.name, flag);
  }
  return found;
}
function featuresOf(card) {
  const f = [];
  for (const r of rolesOf(card)) f.push("role:" + r);
  const faces = card.typeLine.split(" // ");
  faces.forEach((face, i) => {
    const types = face.split(/\s+—\s+|\s+-\s+/);
    for (const t of (types[0] || "").split(" ")) if (t && t !== "Legendary" && t !== "Basic" && (i === 0 || t !== "Land")) f.push("type:" + t.toLowerCase());
    for (const t of (types[1] || "").split(" ")) if (t) f.push("sub:" + t.toLowerCase());
  });
  if (faces.length > 1 || /\btransform/i.test(card.oracle)) f.push("theme:transform");
  f.push("mv:" + Math.min(6, Math.round(card.mv)));
  for (const k of card.keywords.slice(0, 6)) f.push("kw:" + k.toLowerCase());
  for (const [label, re] of THEME_HINTS) if (re.test(card.oracle)) f.push("theme:" + label);
  for (const t of otagsOf(card)) f.push("otag:" + t);
  return f;
}
const THEME_HINTS = [
  ["counters", /\+1\/\+1 counter/i],
  ["tokens", /create .* token/i],
  ["sacrifice", /sacrifice (a|another)/i],
  ["graveyard", /graveyard/i],
  ["lifegain", /gain .* life|lifelink/i],
  ["spells", /instant or sorcery/i],
  ["artifacts", /artifact/i],
  ["enchantments", /enchantment/i],
  ["etb", /enters( the battlefield)?/i],
  ["attack", /whenever .* attacks/i],
  ["draw", /draw/i],
  ["discard", /discard/i],
  ["flying", /flying/i],
  ["blink", /exile .* return .* to the battlefield/i],
  // Oracle text now reads "Whenever a land you control enters", so match that too.
  ["landfall", /landfall|lands? (you control )?enters?\b|lands? enter (the battlefield )?under your control|play an additional land|play (lands|land cards) from|land cards? from your graveyard|sacrifice a land|lands you control (have|are)|for each land you control/i],
  ["theft", /gain control of|you don't own|cast .* spells? (from among|exiled with)|an opponent's library/i],
  ["mill", /mills?\b|puts? the top .* cards? of (their|his or her) library into/i],
  ["voltron", /\bequip\b|equipped creature|enchanted creature gets/i],
  ["burn", /damage to each opponent|deals? \d+ damage to (each|any|target) (player|opponent)/i],
  ["stax", /can't (cast|attack|untap)|don't untap|cost \{\d\} more|costs? \{\d\} more/i],
  ["copy", /\bcop(y|ies)\b/i],
  ["big", /\{X\}|double (the|its)|extra combat/i],
  ["dragons", /\bdragon\b/i],
  ["politics", /each player|each opponent may|vote|goad/i],
  ["gifts", /(each|target) opponent creates|(target|an|each) (player|opponent) gains control|(target|each) (player|opponent) (draws|creates|puts)|under (an|target) opponent's control/i],
  ["ninjutsu", /ninjutsu|unblocked/i],
  ["sagas", /\bsagas?\b|lore counter|chapter/i]
];
function dumpIndexes() {
  const ser = (m) => Object.fromEntries([...m].map(([k, v]) => [k, [...v]]));
  return { roles: ser(otagIndex), flags: ser(flagIndex), otags: ser(cardOtags) };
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
function mechanicQuery(f) {
  const [kind, v] = f.split(":");
  if (kind === "sub") return `t:${v}`;
  if (kind === "kw") return `keyword:"${v}"`;
  return tuning.spice.mechanicQueries[f] || null;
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
async function gather(ctx) {
  var _a;
  const qs = goalQueries(((_a = ctx.deck.vision) == null ? void 0 : _a.goalFeatures) || []);
  const out = /* @__PURE__ */ new Map();
  for (const q of qs) {
    const cards = await search(`${q} id<=${identityQuery(ctx.identity)} f:commander -t:land${companionQuery(ctx.deck.companion)}`, tuning.goal.feed.searchPages);
    for (const c of cards) if (!out.has(c.name)) out.set(c.name, { name: c.name, signals: {}, reasons: [] });
  }
  return [...out.values()];
}
const goalSource = { id: "goal", label: "Your goal", gather, refresh: gather };
function goalFeatures(text, pool = []) {
  const t = text.toLowerCase();
  if (!t.trim()) return [];
  const out = /* @__PURE__ */ new Set();
  for (const [phrase, feats] of Object.entries(tuning.goal.keywords)) {
    if (t.includes(phrase)) feats.forEach((f) => out.add(f));
  }
  const subs = new Set(pool.flatMap((c) => (c.typeLine.split(" — ")[1] || "").toLowerCase().split(/\s+/).filter(Boolean)));
  for (const raw of t.split(/[^a-z-]+/)) {
    for (const w of singulars(raw)) if (w.length > 2 && subs.has(w)) out.add("sub:" + w);
  }
  return [...out];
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
export {
  collect,
  pack,
  tuning
};
