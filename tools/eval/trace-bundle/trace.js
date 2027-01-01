const p = {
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
    cleanWipe: 3,
    // wipes every creature and the deck has no such wipe yet (wipes below); phased in like roleGap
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
    budgetPace: -3,
    // pricey card while spending runs ahead of filling the deck (engine/budget.ts budgetPace)
    noRole: -0.3,
    // card fills none of the tracked roles
    vision: 2.5,
    // matches the deck vision from the direction rounds
    goal: 5,
    // matches a mechanic from "What do you want this deck to do?" (fades as the deck fills with them; tuning.goal.feed)
    tribe: 5,
    // is one of the creature types your goal picked (Tribal > Advisors); fades as the deck fills with them (tuning.goal.tribe)
    rejected: -1.5,
    // per step: you've skipped this card in other decks too (rejected below); never hidden
    gameLean: 2,
    // your logged games: like cards that carried (+), as slow as ones that felt dead (-); grows game by game (games below)
    playedDead: -3,
    // per game this very card felt dead in this deck
    rule: 5,
    // your own Show More (+) / Show Less (-) rules, in every deck (engine/rules.ts)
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
    lean: 3,
    // left over from a branch you just added cards from (branch below); fades out over leanSwipes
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
    cardQuality: 0,
    // the Quality grade itself (engine/quality.ts), used by Upgrade's power up / down
    "spice.deepcut": 0,
    // rarely played (EDHREC rank past spice.deepCutRank); raised by spice levels
    jitter: 0.25,
    // random exploration so the feed doesn't get stale
    extraCounter: -1.5,
    // not a control deck and it already has its counterspells: lean toward removal instead
    checkGap: 3,
    // Guided mode: fixes a failed deck check (no win conditions, no answer to indestructible...); see checks below
    bigRamp: 3,
    // top-heavy deck (lots of 6+ drops or X spells): ramp that makes 2+ mana or puts lands onto the battlefield goes up, one-mana dorks a bit down (bigMana below)
    rampMisfit: -1,
    // ramp that doesn't fit the deck: costs as much as the commander, or Cultivate-style fixing in a 1-2 color deck (finish.staples.rampFit)
    stapleCap: -3,
    // swipe feed: off-theme staple once the deck has its spice share of them (finish.staples.capBySpice); lowered, never hidden
    bracketPower: 1,
    // bracket power tags (bracketPower below): fast mana, tutors, Game Changers up at 4-5, down at 1-2
    concept: 6,
    // bracket 1: fits the deck's concept (words of the idea in name, types, text, flavor text or artist)
    themeBalance: 6,
    // one of your themes is short on enablers (or payoffs) and this card is one (themeBalance below)
    conditional: -0.75,
    // fills Ramp, Removal or Card Draw only conditionally (Zell Dincht, Lightning Bolt): reliable ones first (reliability below)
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
    stapleRoles: ["ramp", "draw", "removal", "wipe", "gyhate", "counter", "protection", "tutor"],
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
    applyInRoleFeeds: !1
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
    ideasWaitMs: 12e3,
    // the goal step's idea buttons hold placeholders for the commander's cards at most this long
    imageWaitMs: 3e3,
    // a round waits at most this long for its card pictures before showing anyway
    prefetchDelayMs: 350,
    // after your picks settle, work out the likely next round and load its pictures ahead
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
    earlyMinPool: 40,
    // round 1 starts once the commander's EDHREC cards are in (not the whole pool) if at least this many spells came back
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
    roundNoise: 0.8,
    // randomness in each round so the same commander doesn't always get the same options
    labelPoolBonus: 1.5,
    // a signpost label gets up to this much extra for a theme the commander's pool is full of...
    labelPoolShare: 0.15,
    // ...full at this share of the pool's spells
    // A creature type your picks share becomes a theme chip (Hydras), even when no card's text names it.
    tribe: {
      minPicks: 3,
      // at least this many picks of the type (one fewer if your commander is one or cares about it, never under 2)...
      minShare: 0.3,
      // ...and this share of all your picks
      common: ["human", "wizard", "warrior", "soldier", "shaman", "cleric", "rogue", "knight", "druid", "elemental", "beast", "spirit", "advisor", "artificer"],
      // incidental almost everywhere...
      commonShare: 0.6,
      // ...so they need this share of your picks
      weight: 1
      // each pick of the type counts like one defining theme
    }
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
      maxMechanics: 8,
      // goal mechanics searched (a plan with several steps gets one or two per step)
      fadeFrom: 20,
      // goal cards in the deck before the goal boost starts fading...
      fadeTo: 45,
      // ...down to fadeFloor by this many
      fadeFloor: 0.35,
      // A goal mechanic on this share of the pool or less pulls at full strength; commoner ones (Tokens in a token
      // commander's pool) fade on a log scale down to commonFloor, so the specific parts of the plan lead.
      rareShare: 0.05,
      commonFloor: 0.5,
      lightShare: 0.4,
      // parts you only want "a little" of pull at this share of the goal's strength, however many you've picked (Matt 2026-12-26)
      searchShare: 0.85
      // goal step's progress bar: share of the bar the searches fill; fetching the found cards fills the rest
    },
    // Goals about size, not text (engine/goalBodies.ts): "high mv creatures", and big ones you can play for less.
    bodies: { bigMv: 6, discountMv: 5, smallMv: 3, smallPower: 2 },
    // Words the goal can't read are looked up as Scryfall otags (engine/goalGuess.ts): at most this many lookups per pause
    // in typing, and a tag needs this many Commander cards to be offered.
    guess: { waitMs: 900, lookups: 8, minCards: 8, maxTextCards: 1500, perWord: 2, shown: 3, keepDays: 30 },
    // maxTextCards: a word on more cards than this says nothing about a deck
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
      "Vehicles",
      "Tribal"
    ],
    chipsShown: 10,
    // chips visible before "More"
    chipCommanderWeight: 25,
    // a chip the commander's own text fits counts as this many pool cards
    // Tribal: once the goal says Tribal, a "Which creature type?" row offers types (engine/tribes.ts).
    tribe: {
      minPool: 3,
      // a type needs this many cards in the commander's pool to be offered (types the commander is or cares about always are)
      deckWeight: 5,
      // each deck card of the type counts like this many pool cards when ordering
      shown: 8,
      // types visible before "More"
      // A picked type is the deck's backbone, so its cards get their own boost (weights.tribe) on top of the goal's...
      fadeFrom: 25,
      // ...in full until the deck has this many of them...
      fadeTo: 40,
      // ...fading to fadeFloor by this many
      fadeFloor: 0.4
    },
    keywords: {
      removal: ["role:removal"],
      "kill things": ["role:removal"],
      "kill stuff": ["role:removal"],
      "kill creatures": ["role:removal"],
      "destroy things": ["role:removal"],
      "destroy creatures": ["role:removal"],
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
      big$: ["theme:big-creatures", "body:big"],
      "go big$": ["theme:big"],
      "big stuff": ["theme:big"],
      "big thing": ["theme:big"],
      "something big": ["theme:big"],
      biggest: ["theme:big-creatures"],
      bigger: ["theme:big-creatures"],
      nonbasic: ["text:nonbasic land"],
      huge: ["theme:big-creatures"],
      ramp: ["theme:big-creatures", "theme:landfall", "theme:lands"],
      graveyard: ["theme:graveyard"],
      recursion: ["theme:graveyard"],
      reanimat: ["theme:reanimator", "theme:graveyard"],
      grind: ["role:draw"],
      voltron: ["theme:voltron"],
      equipment: ["theme:equipment", "theme:voltron"],
      aura: ["theme:voltron", "theme:enchantments"],
      spell: ["theme:spells"],
      storm: ["theme:storm", "theme:spells", "theme:copy"],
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
      animate: ["theme:animate"],
      "into creatures": ["theme:animate"],
      "become creatures": ["theme:animate"],
      "turn them into": ["theme:animate"],
      "swing out": ["theme:attack"],
      swing: ["theme:attack"],
      "alpha strike": ["theme:attack"],
      "attack with everything": ["theme:attack"],
      "artifact token": ["theme:artifact-tokens"],
      treasure: ["theme:artifact-tokens"],
      clue: ["theme:artifact-tokens"],
      food: ["theme:food"],
      "x spell": ["theme:big"],
      stomp: ["theme:big-creatures"],
      "huge creature": ["theme:big-creatures"],
      "big creature": ["theme:big-creatures", "body:big"],
      toughness: ["theme:toughness"],
      defender: ["theme:toughness"],
      "one hit$": ["theme:voltron"],
      "one shot$": ["theme:voltron"],
      "beat them": ["theme:attack"],
      "+1/+1 counter": ["theme:counters"],
      "counters on": ["theme:counters"],
      "flood the board": ["theme:tokens"],
      "board of": ["theme:tokens"],
      army: ["theme:tokens"],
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
      landfall: ["theme:landfall", "theme:lands"],
      lands: ["theme:landfall", "theme:lands"],
      fight: ["theme:fight"],
      ping: ["theme:pingers"],
      "small sweeper": ["theme:pingers"],
      fights: ["theme:fight"],
      mutate: ["theme:mutate"],
      energy: ["theme:energy"],
      dungeon: ["theme:dungeon"],
      venture: ["theme:dungeon"],
      party: ["theme:party"],
      devotion: ["theme:devotion"],
      domain: ["theme:domain"],
      "basic land types": ["theme:domain"],
      snow: ["theme:snow"],
      kicker: ["theme:kicker"],
      kicked: ["theme:kicker"],
      werewol: ["theme:werewolves"],
      "day and night": ["theme:werewolves"],
      daybound: ["theme:werewolves"],
      flashback: ["theme:flashback"],
      "from my graveyard": ["theme:flashback", "theme:graveyard"],
      untap: ["theme:untap"],
      "tap my": ["theme:untap"],
      "commander tap": ["theme:untap"],
      "tap creatures": ["theme:untap"],
      "tap abilit": ["theme:untap"],
      dice: ["theme:chaos"],
      d20: ["theme:chaos"],
      "exile stuff": ["theme:exile-cast"],
      walls: ["theme:toughness"],
      "tap and untap": ["theme:untap"],
      "small creatures": ["body:small"],
      onecreaturespell: ["body:one-target"],
      // from REWRITES
      "each player draw": ["body:table-draw"],
      "everyone draw": ["body:table-draw"],
      "everybody draw": ["body:table-draw"],
      "whole table draw": ["body:table-draw"],
      hitsaplayer: ["theme:attack", "text:combat damage to a player"],
      // "when they hit", from REWRITES
      flash$: ["theme:flash"],
      "opponents' turn": ["theme:flash"],
      "hand size": ["theme:big-hand"],
      "big hand": ["theme:big-hand"],
      "top of my library": ["theme:topdeck"],
      "top of library": ["theme:topdeck"],
      "top of my deck": ["theme:topdeck"],
      "top of the deck": ["theme:topdeck"],
      topdeck: ["theme:topdeck"],
      "exile matters": ["theme:exile-matters"],
      multicolor: ["theme:multicolor"],
      "gold cards": ["theme:multicolor"],
      colorless: ["theme:colorless"],
      eldrazi: ["theme:colorless"],
      exalted: ["theme:lone-attacker"],
      "attack alone": ["theme:lone-attacker"],
      experience: ["theme:experience"],
      "lands matter": ["theme:lands"],
      "extra lands": ["theme:lands"],
      tribal: ["theme:tribal"],
      "creature type": ["theme:tribal"],
      "death trigger": ["theme:aristocrats"],
      "when creatures die": ["theme:aristocrats"],
      proliferate: ["theme:proliferate"],
      "counters of all kinds": ["theme:proliferate"],
      "-1/-1": ["theme:minus-counters"],
      wither: ["theme:minus-counters"],
      "group slug": ["theme:group-slug"],
      "hurt everyone": ["theme:group-slug"],
      punish: ["theme:group-slug"],
      adventure: ["theme:adventure"],
      foretell: ["theme:adventure"],
      suspend: ["theme:time-counters"],
      "time counter": ["theme:time-counters"],
      "odd mana": ["theme:mana-value"],
      "even mana": ["theme:mana-value"],
      "mana value matters": ["theme:mana-value"],
      "high mana value creature": ["body:big", "theme:big-creatures"],
      bounce: ["theme:bounce"],
      superfriends: ["theme:superfriends"],
      planeswalker: ["theme:superfriends"],
      vehicle: ["theme:vehicles"],
      crew: ["theme:vehicles"],
      auras: ["theme:auras"],
      historic: ["theme:historic"],
      legendar: ["theme:historic"],
      sacrifice: ["theme:sacrifice", "theme:aristocrats"],
      aristocrat: ["theme:aristocrats", "theme:sacrifice"],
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
      monarch: ["theme:monarch"],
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
      "big spell": ["x spells", "x spell", "bombs", "bomb", "huge finisher", "big finisher", "giant spell", "huge spells", "big spells", "fireball", "fireballs", "expensive spells", "expensive stuff"],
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
      punish: ["hurt them", "hurts them", "that hurt", "hurt", "hurts", "make them pay", "tax them for"],
      give: ["give away", "hand them", "give them"],
      "give opponents": ["hand my opponents", "hand opponents", "hand the table", "dump on my opponents", "dump on", "saddle them with", "saddle my opponents with"],
      steal: ["nick", "yoink", "snatch", "pilfer", "take control", "control magic", "take their", "swipe their"],
      etb: ["enters the battlefield", "enter the battlefield", "enters-the-battlefield", "enter abilities", "enter triggers", "etbs", "etb triggers", "when they enter"],
      bounce: ["bounce and replay", "return to my hand", "return them to my hand", "return my creatures to my hand", "return creatures to my hand", "back to my hand", "pick up my creatures", "replay them"],
      blink: ["exile and return", "exiling and returning", "flickering", "flickers"],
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
      "group hug": ["help the table", "help the whole table", "help everyone", "everyone gets cards", "everyone gets stuff", "everyone gets something", "everyone gets extra", "everyone gets more", "gifts for all", "make friends", "so they like me", "everybody gets cards", "everybody gets stuff", "everybody gets something", "everybody gets extra", "help my opponents"],
      spellslinger: ["prowess", "magecraft", "cast a lot of spells", "instants and sorceries", "instant and sorcery", "every instant", "noncreature spells"],
      "copy spell": ["fork", "twincast", "copy my spells", "copy spells", "cast them twice", "cast twice", "copy every instant"],
      ping: ["little damage", "pingers", "pinging", "damage triggers", "tim", "tims"],
      "small sweeper": ["small sweepers", "small wipes", "small wipe", "mini wipes", "mini sweepers", "kill small creatures", "kill x/1s", "kill tokens"],
      "board wipe": ["wipe the board", "clear the board", "keep the board clear", "sweepers", "sweeper", "board wipes", "wraths", "mass removal", "nuke the board"],
      removal: ["kill spells", "kill everything", "swords to plowshares", "spot removal", "answers", "kill their stuff", "destroy their stuff"],
      counterspell: ["counter their spells", "counter spells", "counter magic", "countermagic", "counterspells", "permission", "draw go", "draw-go"],
      "card draw": ["draw cards", "draw a lot", "draw lots", "draw tons", "card advantage", "ridiculous amount of cards", "lots of cards"],
      reanimate: ["bring back", "reanimator", "resurrect", "revive", "raise the dead", "return them from the graveyard", "return from the graveyard"],
      recur: ["cast from the graveyard", "cast from graveyard", "play from the graveyard", "play stuff from it", "from the graveyard", "recursion"],
      discard: ["chuck my hand", "chuck my whole hand", "pitch", "dump my hand", "empty my hand", "discard my hand"],
      "artifact token": ["clues", "treasures", "food tokens", "blood tokens", "map tokens"],
      cheat: ["for free", "put into play", "sneak attack", "cheat out", "cheating"],
      "free spells": ["spells for free", "spells without paying"],
      "extra turn": ["additional turns", "extra turns", "take another turn"],
      animate: ["manlands", "into creatures", "become creatures", "turn my artifacts into", "turn my lands into", "animated"],
      aristocrat: ["aristocrats", "death triggers", "blood artist"],
      burn: ["direct damage", "deal damage", "damage to each opponent"],
      tribal: ["typal", "kindred"]
    },
    roundBoost: 1.5,
    // how much the direction rounds favor cards matching your goal
    // Phrases -> Scryfall otags, so free text finds mechanics ("give my opponents stuff" -> donate).
    // Any word that is itself an otag in steering.otags ("bounce", "wheel", "clone") also matches.
    otags: {
      // "give ... opponents" is read in engine/goal.ts (shapedStep): "give my creatures flying" isn't donate.
      donat: ["donate"],
      gift: ["donate"],
      "opponents stuff": ["donate"],
      "opponents things": ["donate"],
      "hand out": ["donate"],
      "cheaper than": ["cheaper-than-mv"],
      "less than their mana value": ["cheaper-than-mv"],
      "less than its mana value": ["cheaper-than-mv"],
      "alternate cost": ["cheaper-than-mv"],
      "alternative cost": ["cheaper-than-mv"],
      "alternate casting": ["cheaper-than-mv"],
      "free spell": ["potentially-free"],
      "free casting": ["potentially-free"],
      steal: ["theft", "threaten"],
      theft: ["theft"],
      borrow: ["threaten"],
      "take their": ["theft", "threaten"],
      sacrific: ["sacrifice-outlet", "death-trigger"],
      aristocrat: ["sacrifice-outlet", "death-trigger"],
      dies: ["death-trigger"],
      death$: ["death-trigger"],
      deaths$: ["death-trigger"],
      landfall: ["landfall", "lands-matter"],
      lands: ["lands-matter", "extra-land"],
      "extra land": ["extra-land"],
      bounce: ["bounce"],
      "return to hand": ["bounce"],
      blink: ["blink", "flicker-creature"],
      flicker: ["blink", "flicker-creature"],
      clone: ["clone"],
      copy: ["copy", "copy-spell"],
      reanimat: ["reanimate"],
      graveyard: ["self-mill", "reanimate"],
      "self-mill": ["self-mill"],
      mill: ["mill"],
      wheel: ["wheel"],
      discard: ["discard", "discard-matters"],
      madness: ["madness"],
      "group hug": ["group-hug"],
      "help everyone": ["group-hug"],
      punish: ["punisher"],
      pillow: ["pillowfort"],
      "leave me alone": ["pillowfort"],
      tax: ["tax"],
      stax: ["tax", "symmetrical"],
      goad: ["goad"],
      "extra combat": ["extra-combat"],
      counters$: ["counters-matter"],
      "+1/+1": ["counters-matter"],
      token: ["synergy-token"],
      "go wide": ["synergy-token", "anthem"],
      anthem: ["anthem"],
      lifegain: ["synergy-lifegain", "lifegain-matters"],
      "gain life": ["synergy-lifegain", "lifegain-matters"],
      drain: ["life-drain"],
      enchant: ["enchantress", "synergy-enchantment"],
      artifact: ["synergy-artifact"],
      equipment: ["synergy-equipment"],
      voltron: ["synergy-equipment"],
      "use them for value": ["sacrifice-outlet"],
      "use for value": ["sacrifice-outlet"],
      "tokens for value": ["sacrifice-outlet"],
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
      die: ["death-trigger"],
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
      "everybody draw": ["group-hug"],
      "whole table draw": ["group-hug"],
      "each player draw": ["group-hug"],
      instant: ["cast-trigger"],
      sorcer: ["cast-trigger"],
      spellsling: ["cast-trigger"],
      "extra turn": ["extra-turn"],
      "cost reduc": ["cost-reducer"],
      "reduce the cost": ["cost-reducer"],
      "cost less": ["cost-reducer"],
      "costs less": ["cost-reducer"],
      "double counters": ["counter-doubler"],
      "double my counters": ["counter-doubler"],
      "double the counters": ["counter-doubler"],
      "counter doubl": ["counter-doubler"],
      "double my +1/+1": ["counter-doubler"],
      "double the +1/+1": ["counter-doubler"],
      "double +1/+1": ["counter-doubler"],
      "move +1/+1": ["counter-movement"],
      "move counters": ["counter-movement"],
      "double damage": ["damage-doubler"],
      "double my damage": ["damage-doubler"],
      "double the damage": ["damage-doubler"],
      "damage doubl": ["damage-doubler"],
      "power matters": ["power-matters"],
      "whenever i draw": ["draw-matters"],
      "draw triggers": ["draw-matters"],
      "draw matters": ["draw-matters"],
      chaos: ["coin-flip"],
      coin: ["coin-flip"],
      random: ["coin-flip"],
      vote: ["voting"],
      ping: ["pinger"],
      untap: ["untapper"],
      lure: ["lure"]
    }
  },
  /* ---------- Combos (2-3 card infinites, via Commander Spellbook) ----------
   * Per deck: off = push combo-completing cards way down, flag = show an ∞
   * badge, seek = boost them. Combos with more than maxCards pieces are ignored.
   */
  combos: {
    default: "flag",
    maxCards: 3,
    infiniteOnly: !0
    // only combos whose results include something infinite
    // weights: comboOff / comboSeek in `weights` above
  },
  /* ---------- Challenge: roll a surprising commander + theme ---------- */
  // "Finish my deck": fills the open slots, spells first, then lands.
  finish: {
    promptFrom: 50,
    // deck size before Deck and Overview show a Finish My Deck button (Matt 2026-12-12)
    swipeFrom: 25,
    // deck size before the swipe screen's top bar shows a small Finish button (Matt 2026-12-30)
    // Each part of a goal gets at least minShare of the spells (all parts together at most maxTotal), unless it has had
    // `skippedAt` more noes than yeses.
    goalParts: { minShare: 0.1, maxTotal: 0.5, skippedAt: 2 },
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
      roles: ["removal", "wipe", "draw", "ramp", "gyhate", "counter"],
      // in this order; counterspells only in blue control decks
      options: 3,
      // cards per round
      minShort: 1,
      // a role needs at least this many more cards (vs its full target) to get a round
      // Which cards a round shows: proven staples first (half play rate, half the Quality grade), fit with the deck as a tiebreak.
      // popularity = max(EDHREC inclusion for this commander / inclusionFull, overall EDHREC rank on a log scale to rankFloor).
      // minPopularityBySpice: the bar a card must clear to be offered (0.35 = about top 600 overall, or in 17%+ of this
      // commander's decks); mvOverMax: how far over mvFrom a card may go. Cards below the bar only fill a thin round.
      // themeFit: boost for staples that also fit your vision/goal/mechanics (only among cards that clear the bar).
      staple: {
        conditional: 0.5,
        popularity: 1,
        quality: 1,
        themeFit: 0.8,
        inclusionFull: 0.5,
        rankFloor: 2e4,
        fit: 0.35,
        synergy: 0.4,
        manaValue: 0.15,
        mvFrom: { ramp: 3, gyhate: 3, default: 4 },
        mvOverMax: 2,
        // The popularity bar loosens as spice rises, so deep cuts can show at 4 and 5 (the mana bar stays).
        minPopularityBySpice: { 1: 0.35, 2: 0.35, 3: 0.25, 4: 0.15, 5: 0.08 }
      }
    },
    // Staple cap: how many popular staples that don't fit the deck's themes the fill may add, as a share of the
    // spell slots it fills (your pick-round picks don't count). On-theme staples (Sylvan Library in enchantress) are free.
    // The swipe feed uses the same shares, counted over the spells in the deck so far (weights.stapleCap).
    // Starting guesses, to calibrate on real decks.
    staples: {
      capBySpice: { 1: 0.45, 2: 0.35, 3: 0.25, 4: 0.15, 5: 0.08 },
      stapleAt: 0.5,
      // popularity (same scale as rounds.staple) at which a card is a staple: about top 140 overall, or in 25%+ of this commander's decks
      onThemeAt: 0.35,
      // theme fit (vision, goal, theme words, looking for, EDHREC theme) at or above this = on theme, so free
      // Swaps: a less-played card for the same job may take a staple's slot if it's at least as good, or a bit
      // worse but clearly more on theme (theme fit up by themeGainMin+). Each point of theme gain is worth
      // themeWeightBySpice score points (spice 1 = 0, so it always keeps the staple). At most mvOverStaple more
      // mana than the staple, and it must clear the pick rounds' mana and popularity bars.
      themeGainMin: 0.3,
      themeWeightBySpice: { 1: 0, 2: 0.5, 3: 1, 4: 1.75, 5: 2.5 },
      mvOverStaple: 1,
      considerTop: 40,
      // how far down the ranking to look for swaps and alternatives
      // Role-aware (Matt 2026-11-29, from the reference videos): card draw is never capped (but gets no extra
      // priority either). The first few off-theme staples in each core role are free (Swords, Arcane Signet...),
      // the same at every spice (Matt 2026-12-12). Past that they count against the share above.
      uncappedRoles: ["draw"],
      freeByRole: { removal: 3, ramp: 4, wipe: 2, counter: 2 },
      // Ramp fit: a ramp card fits when it costs less than the commander (no 3-mana ramp into a 3-drop commander),
      // and land-to-hand fixing ramp (Cultivate, Kodama's Reach) fits only 3+ color decks or decks with
      // fixingTopEnd+ cards at 6+ mana. A misfit ramp staple never gets a free slot, and scores weights.rampMisfit.
      // Commanders at or over anyMvFrom: any ramp fits.
      rampFit: { anyMvFrom: 6, fixingColors: 3, fixingTopEnd: 4 }
    }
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
    avgFrom: 3.3,
    avgFull: 4.3,
    shareFrom: 0.12,
    shareFull: 0.3,
    commanderX: 0.25,
    extraRamp: 3,
    landShare: 0.7,
    smallPenalty: -0.3,
    relaxFitAt: 0.5
  },
  /* ---------- Balance: keep the basics on track while you swipe ----------
   * Once staples have started phasing in, every Nth card in the main feed is
   * the best card for the role you're furthest behind on (removal, ramp...),
   * judged against the target scaled to how many spells you've picked.
   */
  balance: {
    every: 5,
    // every Nth card fills your biggest role gap (0 = off)
    roles: ["removal", "ramp", "draw", "wipe", "gyhate", "counter"],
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
    // Every wheel (commander, theme, partner) spins the same way: same duration, same distance, same easing,
    // so a Both reroll starts and lands in sync. While waiting for a roll, wheels free-spin at the landing's start speed.
    wheel: { spinMs: 1500, turns: 3, flickSpeed: 0.8 },
    // spinMs: time to land; turns: full turns per spin; flickSpeed: degrees per ms, a faster release counts as a real spin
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
    ],
    // A roll never pairs a commander with its #1 theme (Matt 2026-12-25; engine/challenge.ts). Which popular themes each
    // wheel theme stands for: EDHREC theme slugs and our own theme keys (config/themes.ts). Themes in one row count as the same.
    themeMeans: {
      "Artifact tokens": ["artifact-tokens", "artifacts", "treasure", "clues", "food", "blood", "affinity"],
      Enchantress: ["enchantments", "enchantress"],
      "Go-wide tokens": ["tokens", "go-wide", "populate"],
      "Stealing opponents' cards": ["theft"],
      "Graveyard value": ["graveyard", "reanimator", "self-mill", "dredge", "descend"],
      Voltron: ["voltron", "equipment", "auras"],
      Spellslinger: ["spells", "spellslinger"],
      "Lifegain and drain": ["lifegain", "drain", "lifedrain"],
      "Stax and taxes": ["stax", "hatebears", "prison"],
      Mill: ["mill"],
      "Blink and ETBs": ["blink", "creature-etb", "etb"],
      "+1/+1 counters": ["counters", "plus-1-plus-1-counters"],
      Landfall: ["landfall", "lands", "lands-matter"],
      "Sacrifice / aristocrats": ["sacrifice", "aristocrats"],
      "Discard and wheels": ["discard", "wheels", "self-discard", "madness"],
      Flyers: ["flying"],
      "Big X spells": ["big", "x-spells"],
      "Copy everything": ["copy", "spell-copy", "clones"],
      Dragons: ["dragons"],
      "Group hug politics": ["group-hug", "politics", "voting"],
      "One creature type": ["tribal"],
      // any creature type (Goblins, Elves) counts as this too
      "Only commons": [],
      "No creatures but the commander": ["creatureless"],
      "Extra combats": ["extra-combat", "extra-combats"],
      "Lands matter": ["landfall", "lands", "lands-matter"],
      "Chaos and randomness": ["chaos", "coin-flip", "dice-rolling"]
    },
    // EDHREC "themes" that say how strong or fast a deck is, not what it's about: skipped when looking for the #1.
    notThemes: [
      "combo",
      "control",
      "midrange",
      "aggro",
      "tempo",
      "toolbox",
      "ramp",
      "big-mana",
      "card-draw",
      "good-stuff",
      "commander-matters",
      "zoo",
      "rock",
      "turbo",
      "glass-cannon",
      "counterspells",
      "cantrips",
      "mana-dorks",
      "mana-rocks",
      "ad-nauseam",
      "power",
      "unnatural",
      "old-school",
      "tron",
      "activated-abilities",
      "triggered-abilities",
      "custom-cards"
    ],
    topThemeWaitMs: 4e3,
    // longest a spin waits on EDHREC for a commander's #1 theme before ruling out the card's own main themes instead
    topThemeTries: 6
    // commanders (or partners) tried when rerolling next to a theme that stays put
  },
  /* ---------- Spice (1-5, per deck, set on the swipe screen) ----------
   * 1 = tried-and-true picks. 5 = mostly deep cuts and wildcards.
   * Each level's `weights` override the weights above. `explore` is the
   * chance the next card is drawn from further down the ranking, up to
   * `exploreDepth` places. `deepPages` = how many random-order Scryfall
   * pages per deck mechanic to pull in as extra candidates (0 = none).
   */
  spice: {
    default: 3,
    // new decks start at Medium (Matt 2026-12-08)
    unsetDefault: 2,
    // older decks that never picked a level stay at Mild, what they had before
    deepCutRank: 3e3,
    topMechanics: 3,
    // how many of the deck's most common mechanics to search for deep cuts
    levels: {
      1: { label: "Plain", blurb: "Proven picks.", explore: 0.1, exploreDepth: 25, deepPages: 0, weights: {} },
      2: {
        label: "Mild",
        blurb: "Proven picks, a few fresh ideas.",
        explore: 0.15,
        exploreDepth: 40,
        deepPages: 1,
        weights: { "edhrec.inclusion": 1.5, "scryfall.popularity": 0.5, mechanicOverlap: 1.5, affinity: 2, "spice.deepcut": 0.5 }
      },
      3: {
        label: "Medium",
        blurb: "More cards built around your themes.",
        explore: 0.2,
        exploreDepth: 60,
        deepPages: 1,
        weights: { "edhrec.inclusion": 0, "scryfall.popularity": 0, "edhrec.synergy": 2.5, mechanicOverlap: 2.5, affinity: 2.5, theme: 2.5, "spice.deepcut": 1 }
      },
      4: {
        label: "Hot",
        blurb: "Lesser-played cards that fit your themes.",
        explore: 0.3,
        exploreDepth: 100,
        deepPages: 2,
        weights: { "edhrec.inclusion": -1.5, "scryfall.popularity": -1.5, "edhrec.synergy": 2, mechanicOverlap: 3, affinity: 3, theme: 3, "spice.deepcut": 2, roleGap: 2, "userDecks.frequency": 1 }
      },
      5: {
        label: "Flaming",
        blurb: "Deep cuts and surprises.",
        explore: 0.45,
        exploreDepth: 200,
        deepPages: 2,
        weights: { "edhrec.inclusion": -3, "scryfall.popularity": -3, "edhrec.synergy": 1.5, mechanicOverlap: 3.5, affinity: 3, theme: 3, "spice.deepcut": 3, roleGap: 1.5, "userDecks.frequency": 0.5, jitter: 1 }
      }
    }
    // Scryfall query per theme: config/themes.ts (`query`).
  },
  /* ---------- Branch Off (engine/branch.ts) ---------- */
  branch: {
    adds: 4,
    // after this many adds it asks, once: keep swiping, switch, or go back (Matt 2026-12-31: "until it's like 3-5 adds")
    moreAdds: 10,
    // Keep Swiping runs this many more adds without asking, then the branch is done (Matt 2026-12-31)
    askMs: 500,
    // the last card flies off before it asks
    switchTo: 6,
    // other traits offered then
    enough: 5,
    // a best guess needs this many cards, else the next one is tried...
    guesses: 4,
    // ...up to this many
    instantFrom: 2,
    // with this many matches already loaded, swiping starts on them while Scryfall finds the rest
    // Which trait says most about a card, first to last (the rest follow)
    guessWhen: ["when:enters", "when:others-enter", "when:others-die", "when:damage", "when:attacks", "when:dies", "when:cast", "when:turn"],
    guessDo: ["do:many", "do:retrigger", "do:copy", "do:blink", "do:recursion", "do:remove", "do:counterspell", "do:draw", "do:tutor", "do:drain", "do:counters", "do:artifacts", "do:creatures", "do:tokens", "do:cheaper", "do:mana", "do:sac", "do:team"],
    pages: 2,
    // Scryfall result pages read per ask (175 cards each)
    perThing: 0.8,
    // when you asked for token makers, each thing a card makes is worth this much...
    maxThings: 4,
    // ...up to this many
    cheapMv: 3,
    // a card costing this much or less offers a "2 Mana or Less" chip
    leanSwipes: 20,
    // after a branch you added from, the main feed leans that way for this many swipes, fading out
    leanCards: 60
    // how many of the cards left in the branch it leans toward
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
    weakOtagWeight: 0.25,
    // a broad tag (a theme's weak otag, e.g. death-trigger) counts this much of a specific one
    otagMinWeight: 2,
    // tag share is out of at least this many tags, so one shared tag on a lightly tagged card isn't a match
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
  /* ---------- Halfway check-in ----------
   * Once per deck, when about half the spell slots are filled from the swipe feed, a sheet shows what the
   * deck leans toward so far (its top themes, from the cards in it) next to the themes you chose, so you can
   * keep going, steer toward or away from a theme, or redo the direction. A nudge: one tap closes it for good.
   */
  /** Cut mode (engine/cut.ts): a deck over 100 swaps the Swipe tab for a stack of its own cards, weakest first. */
  cut: {
    on: !0,
    roleKeep: 0.35,
    // added to a card's keep score for each role the deck is at or under its target on (cutting it opens a gap)
    starKeep: 2,
    // star picks (★ perfect fit) come last
    roleFit: 5,
    // ramp, removal, draw and the like count as at least this much Fit: they do their job in any deck
    unreadBelow: 0.5,
    // share of a card's text the rules must understand before a cut line calls it weak
    sameJob: 0.25,
    // swaps: when the deck has enough of the new card's job, cards doing that job move up this much
    fillsGap: 0.15,
    // swaps: a new card that fills a role the deck is short on is worth this much more
    clearGain: 0.06,
    // swaps: the new card has to beat the cut by this much (0-1) to call it an upgrade
    basicKeep: -0.5,
    // keep score of a basic land when the deck has more lands than it needs (extra basics are the easiest cut)
    nonbasicKeep: 0.25,
    // nonbasic land floor (plus its play rate) when there are extra lands
    // Refine (Matt 2026-12-31): the same stack for a deck of any size, oldest cards first.
    refineFrom: 25,
    // offered from this many cards; before that there's no shape to judge against
    aloneFrom: 30,
    // spells the deck needs before a theme can count as left behind (Refine says so under the card)
    aloneUpTo: 2,
    // a card is left behind when at most this many other cards share any theme it's here for
    landKeep: 1.7
    // added to every land when the deck isn't over its land target, so spells come up first
  },
  /**
   * Reasons to come back (Matt 2026-12-14): new cards that fit a deck, and cards you want that got cheaper.
   * Quiet pills on Home's deck rows and a "For This Deck" section on Overview (engine/returns.ts, state/returns.ts).
   */
  /** Rulebreaker commanders: pages (175 cards each) of the off-color cards only they can run, most-played first. */
  rulebreaker: { searchPages: 2 },
  returns: {
    newDays: 75,
    // a card counts as new for this many days after its first printing
    freshPages: 2,
    // Scryfall pages of new cards per deck (175 each)
    fitMin: 2,
    // theme points a new card needs: a chosen theme is 2 (starred 3), a theme the deck's cards lean on is 1
    deckThemeShare: 0.08,
    // a theme the deck's own cards lean on: at least this share of its main cards...
    deckThemeMin: 3,
    // ...and at least this many cards
    deckOtags: 6,
    // most otag themes asked about per deck (one Scryfall search)
    freshKeep: 60,
    // fitting new cards remembered per deck, so the queue doesn't end while more fit
    freshMax: 12,
    // new cards pictured on Overview at most; the sheet goes through all of them
    toCutsMs: 1200,
    // after the last new card, a deck over 100 moves on to its cut flow after this pause
    dropShare: 0.15,
    // a price drop is at least this share of the highest price seen...
    dropMin: 0.5,
    // ...and at least this much money (in your currency)
    dropWindowDays: 60,
    // the highest price is looked for this far back
    dropsMax: 8,
    // price drops listed per deck at most
    checkHours: 12,
    // a deck is checked again after this long (searches are cached for a day anyway)
    homeDecks: 6,
    // Home checks this many most recently changed decks, one after another, in the background
    minCards: 50
    // decks with fewer main cards than this aren't checked or shown: their swipe feed is where new cards come up (Matt 2026-12-15: a 11-card deck said 12 new)
  },
  // Finish My Deck offered when picks dry up (Matt 2026-12-25, again since 2026-12-29, engine/finishOffer.ts): a sheet after a swipe.
  // After a long run of no's the feed goes back to the deck's strongest theme cards (Matt 2026-12-29, engine/dryRun.ts).
  // Skips push away from what you skipped, so a run of them used to drift toward cards with nothing to do with the deck.
  dryRun: {
    after: 10,
    // no's in a row (0 = off)
    cards: 5,
    // this many cards from your themes, taking turns, then...
    every: 10,
    // ...the usual feed again, until this many no's after the start; any yes or maybe ends the run
    minQuality: 6,
    minFit: 7.5
    // what counts as a strong theme card (grades out of 10)
  },
  // Signature cards: what this commander's decks play far more than other decks do, whether or not the text says the goal's
  // words (Matt 2027-01-01, engine/signature.ts). By synergy and Quality, never by play rate.
  signature: {
    everyBySpice: { 1: 4, 2: 5, 3: 6, 4: 10, 5: 0 },
    // one feed card in this many, and that share of Finish's spells (0 = none)
    minSynergy: 0.15,
    // EDHREC synergy from here up
    minQuality: 5,
    // and a decent card
    drawFrom: 5
    // the feed draws among this many of the best, so decks for one commander don't all open alike
  },
  finishOffer: {
    on: !0,
    max: 3,
    // offers per deck
    again: 60,
    // swipes between offers
    from: 25,
    // cards in the deck (commanders included), same as the Finish button (finish.swipeFrom): people run dry well before 50
    lastSwipes: 25,
    // looks at this many of your latest swipes...
    maxAdds: 2
    // ...and offers when no more than this many were adds
  },
  halfway: {
    on: !0,
    at: 0.5,
    // share of the spell slots (100 - commanders - land target) filled when it shows
    skipPast: 0.75,
    // a deck already past this share when the feed opens (an import) never gets it
    themes: 5,
    // deck themes shown at most
    thinBelow: 3
    // a theme you chose with fewer cards than this is called out as still light
  },
  // Learning notes (Matt 2026-12-25, engine/learnNotes.ts): the swipe screen says now and then how your swipes changed the feed.
  learnNotes: {
    on: !0,
    firstAfter: 6,
    // swipes on a deck before the first one
    every: 15,
    // at most one in this many swipes, and quiet this long after a "You keep picking X" prompt
    perDeck: 4,
    // notes per deck, ever
    seconds: 4,
    // how long one stays up
    pickierAt: 1.2,
    // a theme's learned Quality bar worth mentioning (two skips on weak cards)
    lookAhead: 10,
    // "More X" needs...
    minComing: 3,
    // ...this many X cards among the next lookAhead
    maxChars: 40
    // longer than this and the note drops the card's name (it's in the reason)
  },
  // Finished-deck reveal (Matt 2026-12-14, engine/reveal.ts): once, when a build deck reaches 100 cards.
  reveal: {
    on: !0,
    themes: 4,
    // theme chips shown
    stars: 5,
    // strongest cards shown
    combos: 3,
    // infinite combos listed
    // The game plan (engine/gamePlan.ts): a few "Engine" lines, then how it wins.
    plan: {
      minCards: 3,
      // a theme needs this many cards to be part of the plan
      winCards: 5,
      // ...and this many to be called the win when the goal doesn't name one
      minEngine: 2,
      maxEngine: 3,
      // engine lines
      sameCards: 0.7,
      // a theme sharing this much of its cards with a line above adds nothing new
      examples: 2,
      // cards named per line
      combatCreatures: 10,
      // creatures it takes to say it wins through combat when nothing else does
      noNote: ["attack", "big-creatures", "lands", "landfall"]
      // goal themes never flagged as light: decks do these without theme cards
    },
    // Strongest cards: Quality + Fit (both must be good), plus EDHREC synergy, combo pieces and top-theme cards.
    synergyWeight: 3,
    comboBonus: 2,
    themeBonus: 1,
    signatureSynergy: 0.35,
    // EDHREC synergy at which a card reads "Signature card for X"
    fastBelow: 2.6,
    // avg MV under this = a fast deck
    interaction: { plentyAt: 1.1, lightBelow: 0.7 },
    // interaction vs its typical count
    regularAt: 0.3,
    // in this share of the commander's EDHREC decks = a regular
    ownBelow: 0.05,
    // under this share (or not listed) = your own pick
    compareRoles: ["ramp", "draw", "removal", "wipe"],
    compare: { nearCount: 1, nearShare: 0.15, nearLands: 1, nearMv: 0.25 }
    // within these = On Par
  },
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
    strongYes: 2,
    // swipe up / long-press Add ("definitely yes"): pulls like a 🎯
    strongNo: -1.8,
    // long-press Skip ("definitely not"): pushes away three times as hard as a skip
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
    // Goal turns: swipes pull toward one part of a goal, so the others could vanish before you ever saw them. A part of the
    // goal unseen for `after` swipes (`leadAfter` for the first thing asked for) gets one of every `every` cards. Each no it
    // has had beyond its yeses makes it wait longer.
    goalTurn: { every: 2, after: 6, leadAfter: 3 },
    sideEvery: 4,
    // every Nth card comes from your strongest off-goal theme (0 = off)...
    // ...but less often while you keep turning those down: every `per` off-goal no's in a row stretch the gap by another
    // sideEvery, up to `max` times it. The next off-goal yes brings it back (Matt 2026-12-29).
    sideBackoff: { per: 4, max: 3 },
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
    // Creature types steer when your picks keep sharing one (four Advisors), even if no card's text names the type.
    // A type the goal names always does. Before this only cards that care about a type ("other Elves") steered.
    tribe: {
      minPicks: 2,
      // recent picks of the type before it steers...
      minShare: 0.3,
      // ...and this share of recent picks
      commonShare: 0.5
      // types that are everywhere (tuning.direction.tribe.common: Human, Wizard...) need this share
    },
    // Side themes are only ever taxonomy themes (config/themes.ts), never roles or raw tags.
    // Which part of your picks you want (engine/contrast.ts). Hydras have an {X} cost; skip a few {X} cards that
    // aren't Hydras and the feed learns it's the Hydra you're after, not the {X}. Works for any trait: creature
    // types, mechanics, themes, an {X} cost. Steers only, never hides.
    contrast: {
      on: !0,
      window: 30,
      // swipes looked back at
      minSkips: 2,
      // skips that share the same part of a pick before it's learned (a "definitely not" counts alone)
      blameAt: 0.5,
      // once the lesson is this strong, a no on a card with only the not-enough part is blamed on fit, not quality
      pickHalfLife: 12,
      // a pick this many swipes ago counts half (picks fade slowly: you're still after them)
      fullAt: 0.9,
      // skip weight for full strength: one fresh skip that matches part of a pick nearly does it, two do
      counter: 0.6,
      // a pick with the not-enough trait but none of the wanted ones weakens the lesson by this much of its weight
      pull: 1.2,
      // cards with the trait you want get this much extra steering (before tanh, like scale)
      push: 1.2,
      // cards with only the not-enough trait get pushed this much
      damp: 0.8,
      // that trait's pull from your picks fades by this share
      relaxFloor: 0.35,
      // goal/vision boosts on only that trait back off down to this share
      // After you pick a card with two or more themes, the feed shows each theme in turn (evenly at first), then
      // leans toward the one you keep taking. Matt: "show equal amounts of either portion, then weight toward one".
      probe: {
        on: !1,
        // off (Matt 2026-12-08 chose fix 1, faster learning from skips, over this split)
        length: 14,
        // swipes after the pick that the split lasts
        maxThemes: 3,
        // themes of the pick that take turns (its strongest ones)
        newThemeUnder: 3,
        // a normal pick starts a split when one of its themes has this many deck cards or fewer (swipe up / 🎯 always do)
        settledAt: 0.72,
        // once one theme has this share of the split, it's settled: steering takes over
        reach: 60
        // how far down the ranked feed a probe card can come from
      }
    },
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
    strongYes: 3,
    // swipe up / long-press Add: adds the card and stars its mechanics like a 🎯 perfect fit
    strongNo: -1.2,
    // long-press Skip: blacklists the card for this deck right away and pushes its mechanics down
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
    on: !0,
    // false = old additive scoring (the eval harness compares both)
    // Absolute popularity from Scryfall's EDHREC rank: a logistic curve on log10(rank).
    rankMid: 6e3,
    // rank that reads as 50% (a decent, playable card)...
    rankSlope: 3,
    // ...how sharply it falls off around there (rank 1,000 ≈ 0.9, 20,000 ≈ 0.17)
    noRank: 0.4,
    // no EDHREC rank at all (brand-new card): unknown, a bit below middling
    inclusionFull: 0.35,
    // in this share of this commander's decks = full marks (square-root curve below that)
    themeInclusionFull: 0.3,
    // same for the matching EDHREC theme page
    favoriteFull: 0.5,
    // same for your favorite decks
    // Compared with peers: cards in the pool that share a job (a defining theme, a role, a tribe it cares
    // about) within mvWindow mana. Percentile of merit among them, best job counts.
    relativeShare: 0.35,
    // Quality = 10 × ((1 - relativeShare) × merit + relativeShare × percentile)
    mvWindow: 1,
    minPeers: 6,
    // fewer peers than this: no comparison (percentile = its own popularity)
    gameChangerMin: 8,
    // a Game Changer is at least this good
    // The bar Quality must clear before the "want" signals count in full. Lower spice = pickier.
    barBySpice: { 1: 5, 2: 4.25, 3: 3.75, 4: 3.25, 5: 3 },
    gateWidth: 0.9,
    // softness of the bar (Quality points); about ±2 widths from full to floor
    gateFloor: 0.08,
    // a card far below the bar keeps this share of its want signals
    // Fit gate on popularity: an off-theme popular card keeps this share of its popularity score.
    fit: {
      payoff: 1,
      // the theme is one of the card's defining themes, from a Scryfall tag or keyword, or 2+ text rules
      leans: 0.8,
      // defining theme from one text rule
      touches: 0.45,
      // has the theme, but it's not what the card is about
      once: 0.25,
      // a one-shot mention of a repeating mechanic
      tribeCares: 1,
      // its text cares about your tribe (a lord, a tribal payoff)
      tribeBody: 0.55,
      // just is one of your tribe
      tag: 0.8,
      // a Scryfall tag or keyword in your vision that isn't a taxonomy theme
      enabler: 0.75,
      // makes one of your themes happen (themeBalance enablers: an extra land drop for landfall)
      secondHit: 0.2,
      // each further theme of yours it hits adds this (up to 1)
      themePage: 0.5,
      // on the matching EDHREC theme page: at least this (plus its inclusion there)
      synergyFrom: 0.2,
      // EDHREC synergy with your commander at or above this counts as fit...
      synergyBase: 0.4,
      // ...at least this plus the synergy
      affinityActiveAt: 1,
      // a theme you've picked enough (deck taste this high) counts as one of your themes
      bar: 3.5,
      // Fit the popularity gate centers on
      gateWidth: 1.2,
      gateFloor: 0.35,
      // What your recent picks pull toward (signals in score.ts TASTE_SIGNALS) counts by Fit too (Matt 2026-12-29: cards on
      // none of the deck's themes were 39% of spells shown and got 89% no's). An off-theme card keeps `early` of that pull in
      // a new deck, so a side theme can start, down to `late` once the deck has `by` cards. A theme you keep picking becomes
      // one of the deck's themes (affinityActiveAt), and off-goal slots (steering.sideEvery) are untouched.
      taste: { early: 0.7, late: 0.3, by: 40 }
    },
    // Swipe learning blames the weaker grade.
    learning: {
      goodQuality: 6,
      // a no on a card at least this good that's on theme is a mild "not this theme right now"
      onTheme: 5,
      // Fit at or above this = on one of your themes
      qualityNoThemeShare: 0.1,
      // a no blamed on quality pushes the card's themes down only this much (of a normal no)
      softNoThemeShare: 0.5,
      // a no on a good, on-theme card: half a push (a few in a row and the theme does drop)
      raise: 0.6,
      // a no blamed on quality raises the Quality bar for the card's themes by this...
      strongRaise: 1.2,
      // ...or this for "definitely not"
      lower: 0.35,
      // accepting a card under its bar lowers the bar for its themes by this
      maxRaise: 3,
      // learned bar change per theme stays within [-maxLower, +maxRaise]
      maxLower: 1.5
    },
    signpostWeight: 1.5
    // signpost rounds: (merit - 0.5) × this, so a theme's flag-bearer is a good card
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
    minCards: 4,
    // theme cards in the deck before the balance is judged
    slack: 0.25,
    // a side within this share of its target isn't short
    manualNeed: 1,
    // boost (0-1) for the side you asked for
    // Themes the deck's own cards show, even when you never picked them as a direction (an imported list, Finish,
    // search adds): a theme that's defining for at least `min` of your spells, and `share` of them, counts as one of
    // your themes, so its cards fit and its short side (sac outlets for a pile of death triggers) gets surfaced.
    // At most `max` such themes, most cards first. Broad themes (Creature Spells) never count; themes you turned off stay off.
    fromDeck: { min: 5, share: 0.12, max: 3 },
    themes: {
      landfall: {
        ratio: 1,
        lands: !0,
        // fetch lands and bounce lands are landfall enablers too (Lands feed)
        payoff: { otags: ["landfall"], text: ["\\blandfall\\b", "whenever (?:a|one or more) lands? (?:you control )?enters?", "for each land you control", "number of lands you control", "lands? entering the battlefield causes"] },
        enabler: { otags: ["extra-land", "land-ramp", "fetchland", "land-recursion"], text: ["play (?:an|two|\\w+) additional lands?", "play (?:lands|land cards) from (?:your graveyard|the top)", "search your library for [^.]*\\blands?\\b[^.]*onto the battlefield", "search your library for an? (?:basic )?(?:plains|island|swamp|mountain|forest)[^.]*onto the battlefield", "put (?:up to )?(?:a|an|one|two|three|x|that) [^.]*land cards? [^.]*onto the battlefield", "return (?:up to \\w+ )?(?:target )?land cards? from your graveyard to the battlefield", "sacrifice an?(?: \\w+)? land", "return a land you control to its owner", "return (?:a|an untapped) land you control to its owner's hand", "you may put a land card from your hand onto the battlefield"] }
      },
      tokens: {
        ratio: 2,
        payoff: { otags: ["token-doubler"], text: ["creature tokens? you control (?:get|have)", "tokens? you control get", "whenever (?:you create|one or more) [^.]*tokens?", "for each (?:creature )?token you control", "creates? twice that many", "that many [^.]*tokens are created instead", "tokens? that's a copy of (?:each|that creature)", "creatures you control get \\+"] },
        enabler: { otags: [], text: ["create (?:a|an|one|two|three|four|five|x|that many|\\d+|a number of)[^.]*creature tokens?", "\\bpopulate\\b"] }
      },
      // Death triggers (Blood Artist, Zulaport Cutthroat) need things to die: sac outlets and fodder (creature tokens).
      // A lone Scryfall death-trigger tag only counts when the card really is Aristocrats ("when this dies" isn't).
      aristocrats: {
        ratio: 1.5,
        payoff: { otags: ["death-trigger"], text: ["whenever (?:a|another|one or more) (?:other )?(?:nontoken )?creatures? (?:you control )?(?:dies|die)", "whenever a creature dies", "whenever [^.]*another creature (?:you control )?dies", "whenever [^.]* or another creature (?:you control )?dies", "whenever [^.]*\\banother creature\\b[^.]*\\b(?:dies|die)\\b", "whenever (?:you sacrifice|a player sacrifices) (?:a|another) creature"] },
        enabler: { otags: ["sacrifice-outlet", "free-sacrifice-outlet"], text: ["sacrifice (?:another|a|an|x|two) (?:other )?(?:nontoken )?(?:creature|artifact|permanent)s?(?:[^.]*)?:", "as an additional cost to cast this spell, sacrifice a creature", "create (?:a|an|one|two|three|four|five|x|that many|\\d+|a number of)[^.]*creature tokens?", "\\bexploit\\b", "\\bcasualty\\b"] }
      },
      sacrifice: {
        ratio: 1.5,
        payoff: { otags: ["death-trigger", "aristocrats"], text: ["whenever (?:another |a )?(?:nontoken )?creature (?:you control )?dies", "whenever (?:you sacrifice|a player sacrifices)", "whenever one or more (?:other )?creatures (?:you control )?die"] },
        enabler: { otags: ["sacrifice-outlet", "free-sacrifice-outlet"], text: ["sacrifice (?:another|a|an|x|two) (?:creature|artifact|permanent)s?(?:[^.]*)?:", "as an additional cost to cast this spell, sacrifice a creature"] }
      },
      spells: {
        ratio: 3,
        payoff: { otags: ["synergy-instant", "synergy-sorcery"], text: ["whenever you cast (?:or copy )?an instant or sorcery", "whenever you cast an? (?:instant|sorcery)", "\\bmagecraft\\b", "whenever you cast a noncreature spell", "for each instant (?:and|or) sorcery"] },
        enabler: { types: "\\b(?:Instant|Sorcery)\\b", otags: [], text: [] }
      },
      enchantments: {
        ratio: 2.5,
        payoff: { otags: ["enchantress"], text: ["whenever you cast an? (?:aura|enchantment)", "whenever an? (?:other )?enchantment (?:you control )?enters", "\\bconstellation\\b", "for each enchantment you control"] },
        enabler: { types: "\\bEnchantment\\b", otags: [], text: [] }
      },
      artifacts: {
        ratio: 2.5,
        payoff: { otags: ["synergy-artifact"], text: ["whenever (?:an|another|one or more) (?:nontoken )?artifacts? (?:you control )?enters?", "for each artifact you control", "artifacts? you control (?:get|have)", "whenever you cast an artifact"] },
        enabler: { types: "\\bArtifact\\b", otags: [], text: ["create (?:a|an|one|two|three|x)[^.]*(?:treasure|clue|food|blood|map|powerstone|thopter|servo)"] }
      },
      lifegain: {
        ratio: 1.5,
        payoff: { otags: ["lifegain-matters"], text: ["whenever you gain life", "if you would gain life", "for each 1 life you gained", "life you gained this turn", "if you gained (?:\\d+ or more )?life this turn"] },
        enabler: { otags: ["lifegain", "lifelink-granter"], text: ["you gain \\d+ life", "you gain life equal", "gain \\d+ life", "have lifelink"] }
      },
      counters: {
        ratio: 1.5,
        payoff: { otags: ["counter-doubler"], text: ["for each \\+1/\\+1 counter", "with (?:a|one or more) \\+1/\\+1 counters? on (?:it|them)", "\\+1/\\+1 counters? would be put", "double the number of [^.]*counters", "whenever (?:you put )?one or more \\+1/\\+1 counters"] },
        enabler: { otags: [], text: ["put (?:a|an|one|two|three|x|that many|\\d+) \\+1/\\+1 counters? on (?:target|each|another|up to)", "\\bproliferate\\b", "enters? with (?:an? )?(?:additional )?\\+1/\\+1 counter[^.]*(?:on (?:each|target)|for each)"] }
      },
      graveyard: {
        ratio: 1,
        payoff: { otags: ["reanimate", "recursion"], text: ["from your graveyard to (?:the battlefield|your hand)", "cards? in your graveyard", "cast [^.]*from your graveyard", "play [^.]*from your graveyard"] },
        enabler: { otags: ["self-mill"], text: ["mill (?:a|one|two|three|four|five|x|\\d+) cards?", "put the top [^.]* cards? of your library into your graveyard", "discard (?:a|two|three|x|that many|any number of) cards?(?:[^.]*then draw| ,|\\.)", "\\bsurveil\\b", "\\bdredge\\b"] }
      }
    }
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
    roles: ["ramp", "removal", "draw"],
    conditional: 0.5,
    fixedFrom: 5
    // fixed damage or -N/-N below this (Lightning Bolt) is conditional removal; Dismember's -5 is reliable
  },
  /* ---------- Deck page ---------- */
  deckPage: {
    priceBands: [1, 5, 20]
    // price groups and filters: under 1, 1 to 5, 5 to 20, 20 and up (in the chosen currency)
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
    noteFrom: 60,
    // deck size before the Overview note shows
    note: "No board wipe that clears every creature yet"
  },
  roles: [
    {
      key: "ramp",
      label: "Ramp",
      otags: ["ramp"],
      target: 10,
      patterns: [
        "add \\{[wubrgc]",
        "search your library for (a|up to \\w+) (basic )?lands?",
        "add (one|two|three) mana",
        "put (a|that) land card onto the battlefield",
        "twice as much (?:of that )?mana",
        "tapped for mana, [^.]*adds? (?:an )?additional",
        "adds? (?:one )?additional (?:mana|\\{)"
      ]
    },
    // mana doublers (Mana Reflection, Mirari's Wake)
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
      patterns: ["draw (a|two|three|\\w+) cards?", "draws? \\w+ additional cards?", "draws? cards? equal", "exile the top .* you may play"]
    },
    {
      key: "removal",
      label: "Removal",
      otags: ["spot-removal", "removal"],
      excludeOtags: ["board-wipe", "sweeper"],
      target: 8,
      patterns: ["destroy target", "exile target (creature|artifact|enchantment|permanent|nonland)", "deals? \\d+ damage to (any )?target", "return target .* to its owner's hand"]
    },
    // Mass Interaction (Matt 2026-12-12: one role, not two): board wipes (creature sweepers) plus everything else
    // that answers the whole table at once: fogs, Propaganda-style attack taxes, edicts for each opponent, and
    // sweepers that only hit artifacts or enchantments (Fade from History, Vandalblast's overload).
    // Key stays 'wipe' so saved decks, goal words (role:wipe) and the full-wipe rule (tuning.wipes) keep working.
    {
      key: "wipe",
      label: "Mass Interaction",
      otags: ["board-wipe", "sweeper", "fog"],
      target: 4,
      patterns: [
        "destroy all",
        "exile all (creatures|nonland|permanents)",
        "all creatures get [-−](\\d|x)",
        "creatures your opponents control get [-−]",
        "damage to each creature",
        "return all (creatures|nonland permanents)",
        "each creature deals? .* damage",
        "prevent all combat damage",
        "creatures can't attack you",
        "can't attack you or (?:a )?planeswalkers? you control unless",
        "(?:destroy|exile) all (?:artifacts|enchantments|noncreature)",
        "each opponent sacrifices (?:a|an|one) (?:creature|nonland)"
      ]
    },
    // Graveyard hate (Matt 2026-11-29): every deck should have 1, separate from mass interaction.
    {
      key: "gyhate",
      label: "Graveyard Hate",
      otags: ["graveyard-hate"],
      target: 1,
      patterns: ["exile (?:all cards from )?(?:all|each opponent's|target player's|each player's) graveyards?", "exile all graveyards", "exile (?:up to \\w+ )?target cards? from (?:a|an opponent's|any) graveyard", "cards in graveyards can't", "if a card would be put into an opponent's graveyard"]
    },
    {
      key: "tutor",
      label: "Tutors",
      otags: ["tutor"],
      excludeOtags: ["tutor-land"],
      target: 2,
      patterns: ["search your library for an? (card|creature|artifact|enchantment|instant|sorcery|aura|equipment|planeswalker|legendary)"]
    },
    // `colors`: the role only has a target when the deck has one of these colors. Outside them the
    // role is hidden on Stats and never chased (no target in Finish, staple rounds or feed scoring).
    {
      key: "counter",
      label: "Counterspells",
      otags: ["counterspell"],
      target: 2,
      colors: ["U"],
      patterns: ["counter target"]
    },
    // Protection (Matt 2026-11-29): Finish aims for 1; pick as many more as you like.
    {
      key: "protection",
      label: "Protection",
      otags: ["protects-permanent", "hexproof-granter", "indestructible-granter"],
      target: 1,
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
    lands: 38,
    // see lands.target, which is what the targets use
    // Target count of nonland cards at each mana value. Index = MV (6 means 6+).
    curve: [1, 11, 14, 13, 9, 6, 7]
  },
  /* ---------- Lands ---------- */
  lands: {
    mdfcLandValue: 1,
    // a spell // land double-faced card counts as this much of a land (Matt 2026-12-12: a full land, was 0.5)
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
    varietyBySpice: { 1: 0, 2: 0.1, 3: 0.2, 4: 0.3, 5: 0.4 },
    varietyDepth: 30,
    // Lands tab: this share of cards is a spell // land card (best-ranked first), when one is around.
    mdfcTabShare: 0.25,
    // Auto-cut a basic (Matt 2026-12-07): adding a nonbasic land or MDFC to a deck already at its land target
    // takes one basic out (Lands tab, main feed, search adds). Pip weighted: the basic whose color has the most
    // sources over its pip-share target goes; colors you cast keep finish.basics.minEach. Undo puts it back.
    autoCutBasics: { on: !0, noteMs: 2600 },
    // Untapped lands (Matt 2026-12-08): once the deck has a bunch of lands that enter tapped, lands that come in
    // untapped rank higher and always-tapped ones lower (Lands tab, main-feed land slots, Finish). Tapped lands are
    // counted from engine/tapped.ts: always tapped (triomes, gain lands, bounce lands) = 1, sometimes tapped
    // (check, fast, slow, shock "pay 2 life" lands) = maybeCounts, so they read as mostly untapped. The lean grows
    // from 0 at startAt tapped lands to full at fullAt; weight is its size in a land's score (landQuality is 4),
    // pickWeight its size when Finish and land slots pick among the top lands (positions score 1..0).
    untapped: { on: !0, startAt: 3, fullAt: 8, maybeCounts: 0.25, weight: 1.5, pickWeight: 0.5 }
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
    maxNonbasic: { mono: 0.45, multi: 0.75 },
    themedMaxNonbasic: 0.9,
    themedFeatures: ["otag:landfall", "otag:lands-matter", "otag:extra-land", "theme:landfall", "kw:landfall"],
    mdfcShare: 0.35,
    mdfcDepth: 120,
    mdfcMinFit: 4,
    // a spell // land card needs at least this Fit (0-10) to take a land slot (no themes yet = always fits)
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
    autoSwitch: !0,
    // Nudge on the swipe screen once your spells fill every slot that isn't for lands (Matt: around 62-63 nonland cards):
    // the open slots left are no more than the lands still needed. Off = false.
    alert: !0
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
    rest: 20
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
    roles: ["ramp", "draw", "removal", "wipe"],
    // the counts shown there; Stats has the rest
    notes: 3,
    // Worth a Look lines before Show More
    cards: 6
    // the deck's key cards shown under The Plan
  },
  analytics: {
    stackLabelFrom: 0.13,
    // curve split by type: a color block at least this share of the chart height shows its count
    // Roles that count as interaction (a card in several counts once).
    interaction: ["removal", "wipe", "counter"],
    roleLight: 0.7,
    // count / target below this shows as "Light" (target pro-rated while the deck is unfinished)
    neverLight: ["tutor"],
    // roles never marked Light (roles outside the deck's colors are hidden entirely)
    flagsFrom: 30,
    // deck size before Stats shows Light / Missing flags, so a new deck doesn't look broken (Matt 2026-12-12)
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
  /* ---------- Your Style: what your finished decks have in common (engine/style.ts) ----------
   * Typical counts are starting guesses, to calibrate on real decks. */
  style: {
    decks: 3,
    // finished decks it takes to unlock (Matt 2026-12-25)
    minDecks: 2,
    // a habit, theme or card has to show in at least this many decks
    agree: 0.6,
    // ...and this share of them has to lean the same way
    share: 0.3,
    minDiff: 1.5,
    // a count stands out this far from typical (whichever is more)
    lands: 2,
    mv: 0.45,
    bracket: 0.75,
    spice: 1,
    // the same for lands, average mana value, bracket and spice
    typicalMv: 3.05,
    mdfcs: 2,
    // Roles whose target is only a floor for Finish: most decks run more.
    typicalRoles: { protection: 3, gyhate: 2 },
    types: { Creature: 28, Instant: 10, Sorcery: 8, Artifact: 10, Enchantment: 7, Planeswalker: 1 },
    bigFrom: 5,
    cheapTo: 2,
    // mana values that count as the cards behind expensive or cheap spells
    behind: 6,
    // cards shown behind a habit
    odd: { far: 2, lead: 1.25 },
    // the odd deck out: one count this many stand-out steps off the others, and this much further off overall than the next
    traits: 6,
    // habits listed
    headline: 3,
    // ...and named in the headline
    themesPerDeck: 3,
    // a deck's top themes that count
    themes: 5,
    regulars: 8,
    // shown
    missingOk: 3,
    // cards of a deck that may fail to load before that deck is left out for now
    tagWaitMs: 5e3,
    // show the page after this even if card tags are still loading; the counts settle when they land
    stapleRank: 100
    // cards in EDHREC's top this many are in everyone's decks, so never "yours"
  },
  /* ---------- Opening hand odds on Stats (engine/openingHand.ts) ---------- */
  openingHand: {
    from: 90,
    // deck size (with commanders) before the odds show; a half-built deck's odds mean nothing
    goodLands: [2, 4],
    // lands in the opening seven that count as a comfortable hand
    turns: [2, 3, 4, 5],
    // turns shown under On Curve (few decks want a one-drop every game)
    maxTurn: 10,
    // commanders costing more than this get no "on turn N" row
    deals: 5e3,
    // hands dealt; more is smoother but slower (5,000 is good to about 1 point)
    seed: 20261224
    // fixed, so the same deck always shows the same odds
  },
  /* ---------- Guided mode checks (settings.guided, on by default; Matt 2026-11-29) ----------
   * With Guided mode on, Stats shows these checks, the Overview shows deck notes, and once the deck has
   * `fromSpells` spells the feed and Finish give cards that fix a failed check `weights.checkGap`.
   * Off: no checks, no notes, no nudges. Nothing is ever blocked either way. Patterns are matched on spell text.
   */
  checks: {
    fromSpells: 30,
    list: [
      {
        key: "winCon",
        label: "Win Conditions",
        want: 3,
        hint: "Cards that can end the game from a typical board",
        patterns: [
          "you win the game",
          "each opponent loses (?:\\d+|x|that much|half)",
          "loses life equal to",
          "damage equal to [^.]* to each opponent",
          "creatures you control get \\+\\w+/\\+\\w+ and gain trample",
          "additional combat phase",
          "double (?:the )?damage",
          "deals? double",
          "infect",
          "each opponent mills",
          "poison counters?"
        ]
      },
      {
        key: "exileAnswer",
        label: "Answers to Indestructible",
        want: 1,
        hint: "Exile, edicts, -X/-X or tuck effects",
        patterns: [
          "exile (?:another )?target (?:creature|permanent|nonland|artifact|enchantment|planeswalker)",
          "(?:each opponent|target player|target opponent) sacrifices",
          "exile all (?:creatures|nonland|permanents)",
          "gets? [-−](?:\\d|x)/[-−](?:\\d|x)",
          "into (?:its|their) owner's library",
          "shuffles? (?:it|that permanent) into (?:its|their) (?:owner's )?library",
          "on (?:the )?(?:top|bottom) of (?:its|their) owner's library"
        ]
      },
      {
        key: "landAnswer",
        label: "Answers to Lands",
        want: 1,
        hint: "Something that can hit a problem land",
        patterns: ["(?:destroy|exile) target (?:nonbasic )?land", "(?:destroy|exile) target permanent", "target (?:artifact|creature|enchantment)?(?:, )?(?:or )?land", "target nonbasic land", "destroy target (?:artifact, )?(?:enchantment, )?or land"]
      },
      { key: "gyhate", label: "Graveyard Hate", want: 1, hint: "Every deck should have at least one", role: "gyhate", patterns: [] }
    ]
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
  /* ---------- Prices and budget caps (engine/budget.ts) ---------- */
  budget: {
    eurPerUsd: 0.92,
    // only for cards missing a price in your currency (shown with ≈)
    // Deck cap (Matt 2026-11-27). Basics count as free.
    reservePerSlot: 0.75,
    // kept back per open nonland slot when there's plenty...
    reserveTightShare: 0.8,
    // ...on small budgets, this share of an even split of what's left...
    reserveFloor: 0.1,
    // ...but at least this (bulk commons), and never more than the even split itself
    landBuyShare: 0.45,
    // share of the lands still missing expected to be nonbasics you pay for (same as finish.nonbasicShareMulti): a land's price is weighed against what's left split over those too
    ceilingShare: 0.15,
    // Matt: no single card over this share of the deck budget in feeds/Finish/Upgrade ($15 on $100; commanders exempt); your own per-card cap wins; search adds still allowed
    paceFreeShares: 2,
    // pacing: cards up to this many even per-slot shares are never pushed down
    paceFullAhead: 0.25,
    // pacing is at full strength when spend share runs this far ahead of fill share...
    paceFullShares: 8,
    // ...for cards this many even shares or pricier
    priceyEvenShares: 4,
    // swipe price tag turns orange above this many even shares (same bar as nearBudget), or when pacing pushes it down
    trackAheadBy: 0.1,
    // budget tracker says "running ahead" when spend share leads deck-built share by this much
    trackRoomBy: 0.2,
    // ...and "plenty of room" when it trails by this much
    priceMaxAgeDays: 7,
    // cached cards are fetched again after this, so prices stay current
    lowPriceBatch: 20
    // names per cheapest-printing lookup (Scryfall search, prefer:usd-low)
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
  /* ---------- "How did it play?": games you log (engine/games.ts) ---------- */
  games: {
    step: 0.34,
    // how much one game pushes a lean (weights.gameLean); three games in a row reach the full weight
    noteLength: 200,
    notesShown: 3,
    // Stats > Game Nights: latest notes
    findCards: 24,
    // Find Cards: how many come up
    leanGames: 10,
    // only the latest games steer suggestions
    slowFrom: 5,
    // "Too Slow" says something about other cards only from this mana value; below it, just about that card
    deadKeep: 0.12,
    // Cut mode: each game a card felt dead takes this off its keep score; each game it carried adds it (up to maxMarks)
    maxMarks: 3,
    keep: 50,
    // games kept per deck
    statRows: 4,
    // Stats > Game Nights: cards per list
    pips: 8
    // ...and the latest games drawn as marks
  },
  /* ---------- Cards you keep saying no to, across decks (engine/rejected.ts) ---------- */
  rejected: {
    on: !0,
    minDecks: 2,
    // skipped in this many different decks before it counts (one deck's no is about that deck)
    maxSteps: 4,
    // each extra deck adds a step of weights.rejected, up to this many (-1.5 at 2 decks ... -6 at 5+)
    pickForgives: 2,
    // each later pick (yes swipe or add) takes this many decks off its count
    maxCards: 3e3
    // cards remembered; the least recently touched drop off first
  },
  /* ---------- Card pictures ---------- */
  // Scryfall's image host sometimes stalls (Matt 2026-12-12). A picture still not in after slowMs shows the card's
  // text instead, then is re-checked every probeEveryMs (up to probeTries times) and swaps back in once it loads.
  images: {
    slowMs: 6e3,
    probeEveryMs: 15e3,
    probeTries: 20
  },
  /** Tokens a deck makes (data/tokens.ts): how long a card's token list is kept before asking Scryfall again. */
  tokens: { maxAgeDays: 30 },
  /* ---------- Version history (engine/versions.ts) ---------- */
  versions: {
    foldMs: 18e5,
    // card changes within 30 minutes of the last one fold into the same version (a swipe session = one entry)
    keep: 80
    // oldest versions drop off past this many
  },
  /* ---------- Feed ---------- */
  feed: {
    howMany: { picks: [1, 5, 10, 15, 20] },
    // many-copies card (Relentless Rats) on top of a swipe feed: count strip under it; Add puts in that many
    longPressMs: 450,
    // hold Add or Skip this long for "definitely yes" / "definitely not" (swipe up is also definitely yes)
    cardHold: { ringMs: 200, openMs: 685, slack: 10, stay: 16 },
    // hold the swipe card to save it to a list: ring shows, lists bubble out (ms; 5% slower since Matt 2026-12-25); px of movement that makes it a swipe; px within which lifting keeps the menu open
    resurfaceAfter: 100,
    // a card you skipped can come back once after this many swipes; skip it again and it's gone for this deck
    resurfaceEvery: 10,
    // cards coming back (skipped or passed signposts) are spread out: at most 1 in any run of this many cards (Matt 2026-12-08)
    lookahead: 3,
    // images to preload
    fastStartCards: 75,
    // a new deck's first cards: this many of the commander page's best go in the pool ahead of the other searches, so swiping starts while the rest loads (engine/fastStart.ts; 75 = one Scryfall lookup)
    buffer: 1,
    // cards locked in behind the one on screen, picked and image-decoded ahead so the next card shows instantly (1-2; more = steering is felt later)
    rerankDelayMs: 60,
    // after a swipe, wait this long (so the next card paints first) before re-ranking the pool in the background
    rerankSliceMs: 6,
    // ...in slices this long, handing the screen back in between so a drag never stutters
    rerankPatienceMs: 1500,
    // out of date this long (prices and tags still arriving after a deck opens), a newer change no longer restarts the re-rank: it finishes first (ui/rerank.ts)
    reasonsTop: 80,
    // the top N of a ranked feed get their "why" text (the rest are scored without it, for speed)
    narrowFillBelow: 20,
    // a card-type or role feed (opened from Stats) with fewer cards left than this searches Scryfall for more of that kind
    narrowFillPages: 4,
    // ...looking through at most this many result pages at a time (the first ones are often all in the pool already)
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
   * Wizards' update of 2026-12-14 (config/gameChangers.ts has the source). A card is flagged if
   * adding it would push the deck past these limits. Infinity = no limit. Tutors have no limit of
   * their own any more (the strong ones are Game Changers). "No intent to take multiple extra
   * turns" at 1-3 reads as one extra-turn card at most. `turns` = about how many turns a game
   * goes before you'd expect to lose (shown as a guide).
   */
  brackets: {
    1: { label: "Exhibition", turns: 9, gameChangers: 0, fastManaGameChangers: 0, massLandDenial: !1, extraTurns: 1, twoCardCombos: !1, tutors: 1 / 0 },
    2: { label: "Battlecruiser", turns: 8, gameChangers: 0, fastManaGameChangers: 0, massLandDenial: !1, extraTurns: 1, twoCardCombos: !1, tutors: 1 / 0 },
    3: { label: "Clash", turns: 7, gameChangers: 3, fastManaGameChangers: 0, massLandDenial: !1, extraTurns: 1, twoCardCombos: !1, tutors: 1 / 0 },
    4: { label: "High-Power", turns: 5, gameChangers: 6, fastManaGameChangers: 3, massLandDenial: !1, extraTurns: 1 / 0, twoCardCombos: !0, tutors: 1 / 0 },
    5: { label: "Unlimited", gameChangers: 1 / 0, fastManaGameChangers: 1 / 0, massLandDenial: !0, extraTurns: 1 / 0, twoCardCombos: !0, tutors: 1 / 0 }
  },
  /* ---------- Bracket 1 concept ----------
   * At bracket 1 the goal box becomes "What's the idea behind this deck?": a flavor, story or art
   * style, plus optional self-imposed rules (no rares, one set...). The idea steers scoring
   * (weights.concept); rules limit the pool, since you chose them. See engine/concept.ts.
   */
  concept: {
    wordsForFull: 1,
    // a card matching this many words of the idea counts as a full fit
    maxWords: 4,
    // Scryfall searches per idea (one per word)
    searchPages: 2,
    cheapUsd: 1,
    // "Under $1" rule (in your currency: Under €1 when prices are in euros)
    roundBoost: 4,
    // signpost rounds: boost for cards that fit the idea
    // Finish at bracket 1: fill roles with on-concept cards even if they're a bit weaker.
    finish: { stapleCap: 0.15, swapSpice: 5, roundsThemeFit: 2.5 }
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
      5: { tags: { gameChanger: 3.5, fastMana: 4.5, tutor: 4, freeSpell: 3.5, cheapInteraction: 2, clunky: -1.75 } }
    },
    maxBoost: 5,
    // total boost cap per card (a free, fast Game Changer tutor doesn't run away)
    fastManaMv: 1,
    // fast mana: nonland mana source at or under this mana value (plus 2-mana sources that make 2+ mana)
    tutorMv: 2,
    // full tutor credit at or under this mana value; tutorMv+1 gets 60%, more gets 30%
    cheapMv: 2,
    // cheap interaction: removal or counterspell at or under this mana value
    clunkyMv: 6,
    // clunky: nonland at or over this mana value
    // From this bracket, power cards (any positive tag) don't count toward the spice staple cap and
    // aren't swapped out for on-theme alternatives: an optimized deck wants its Sol Ring and Demonic Tutor.
    capExemptFrom: 4,
    onThemeTutorsUpTo: 2,
    // at brackets up to this, a tutor that fetches the deck's theme isn't pushed down
    // From this bracket, power cards phase in sooner: their early "vegetable" hold-back is multiplied by this.
    // Theme cards still lead the first picks at every bracket.
    phaseRelief: { 4: 0.6, 5: 0.35 },
    // Tutor limits by bracket (phasing): early/late penalties and how many tutors before more are pushed down.
    tutors: {
      4: { early: -8, late: 0, cap: 6 },
      5: { early: -5, late: 0, cap: 99 }
    },
    // Finish pick rounds: score per point of bracket power (popularity counts 2).
    roundsWeight: 0.5,
    // Sourcing: extra Scryfall searches (most-played first) so the pool holds what the bracket wants.
    // Listed searches run at and above their bracket. Pages of 175 cards.
    searches: [
      { from: 3, query: "is:gamechanger", pages: 1 },
      { from: 4, query: "mv<=1 o:/add \\{/ -t:land", pages: 1 },
      { from: 4, query: 'mv=2 (o:"add {C}{C}" OR o:"add two mana" OR o:"add three mana") -t:land', pages: 1 },
      { from: 4, query: "otag:tutor -otag:tutor-land mv<=3", pages: 1 },
      { from: 4, query: `(o:"rather than pay this spell's mana cost" OR o:"cast this spell without paying its mana cost")`, pages: 1 },
      { from: 5, query: "(otag:counterspell OR otag:spot-removal) mv<=2", pages: 1 }
    ]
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
  upgrade: {
    cutOptions: 4,
    // other cards offered as the cut for each suggested add
    minGain: 1,
    // Power up: the add must score at least this much higher than the cut
    budgetMaxShare: 0.8
    // Cut cost: the add must cost at most this share of the cut (and have a known price)
  },
  /**
   * Upgrade Focus (Matt 2026-12-17): an imported deck starts on Best Swaps, no goal asked up front.
   * The Focus pill on the Upgrade tab switches it; `blurb` is its line in the popover.
   */
  upgradeGoals: {
    // Default: first fix roles Stats calls light (an add for that role, cutting from a heavy role or the weakest card),
    // then clear upgrades that fit the deck's own themes (read from the list on import).
    best: { label: "Best Swaps", blurb: "Fixes what Stats flags, then better cards for your themes", weights: { cardQuality: 4, "edhrec.inclusion": 1, "edhrec.synergy": 2.5, vision: 3, visionPerfect: 6, theme: 3, affinity: 1 }, cutBias: "weakest" },
    powerUp: { label: "Stronger", blurb: "More played, stronger cards", weights: { cardQuality: 6, "edhrec.inclusion": 1.5, "scryfall.popularity": 0.5, curveFit: 1.5, bracketPower: 1.5 }, cutBias: "weakest" },
    powerDown: { label: "Lower Power", blurb: "Swaps the strongest cards for gentler ones", weights: { cardQuality: -2, "edhrec.inclusion": -0.5, "scryfall.popularity": -0.5, "edhrec.synergy": 2.5, bracketPower: 0 }, cutBias: "strongest" },
    budget: { label: "Cheaper", blurb: "Same jobs for less money", weights: { nearBudget: -4 }, cutBias: "priciest" },
    theme: { label: "More On Theme", blurb: "Swaps off-theme cards for on-theme ones", weights: { theme: 5, "edhrec.theme": 4, affinity: 0.5 }, cutBias: "offTheme" },
    // Free text ("more removal", "lean into sacrifice"...): parsed like the deck goal, steers via vision features.
    custom: { label: "Something Else", blurb: "Type what should change", weights: { vision: 5, visionPerfect: 6, theme: 3, mechanicOverlap: 1.5, "edhrec.synergy": 1.5 }, cutBias: "offGoal" }
  },
  /* ---------- Network ---------- */
  /** New Deck's commander picker (src/data/popular.ts). */
  picker: {
    popular: 6,
    // popular commanders shown before you type, from EDHREC's most built this week
    // Used when EDHREC can't be reached (and to top up its list): long-time favorites across the colors.
    fallback: [
      "Atraxa, Praetors' Voice",
      "Edgar Markov",
      "The Ur-Dragon",
      "Krenko, Mob Boss",
      "Meren of Clan Nel Toth",
      "Yuriko, the Tiger's Shadow",
      "Talrand, Sky Summoner",
      "Lathril, Blade of the Elves",
      "Miirym, Sentinel Wyrm"
    ]
  },
  network: {
    scryfallDelayMs: 100,
    // Scryfall asks for 50-100ms between requests (start to start)
    scryfallLimitedGapMs: 550,
    // card searches and collection lookups: Scryfall allows 2 a second (500ms); a little slack. Going over blocks everything for 30s
    scryfallConcurrency: 3,
    // Scryfall requests open at once (starts are still paced above); replies take 1-2s, so overlapping them is most of the speed
    searchStaleDays: 30,
    // a saved Scryfall search answers at once for up to this long (fresh for a day; older than that, it's asked again in the background)
    retryAfterCapMs: 1e4,
    // longest wait honored from a 429's Retry-After before trying again
    retries: 3,
    // retries for a Scryfall request that comes back busy (429) or broken (5xx)
    retryBaseMs: 800,
    // first retry waits this long, then doubles (or Scryfall's Retry-After)
    timeoutMs: 15e3,
    // a request that hasn't answered by then is dropped and retried (stalled phone connections otherwise hang for minutes)
    cacheTimeoutMs: 4e3,
    // the on-device card cache (IndexedDB) counts as a miss if it hasn't answered by then
    loadTimeoutMs: 45e3,
    // opening a deck stops showing the loader after this long and offers Retry (the load keeps going)
    stuckAfterMs: 2e4,
    // any other loader (screens, signposts, profiles) offers Retry after this long (ui/Loader.tsx)
    bootStuckMs: 1e4,
    // the app's first "Loading…" offers Reload after this long (saved decks are never touched)
    // Our own copy of EDHREC pages and Scryfall searches (supabase/functions/card-cache): used only when the
    // site itself fails, so a slow or down source never leaves the feed empty. '' turns it off.
    serverCache: "https://dedbpjqrmpbtzoggmtdp.supabase.co/functions/v1/card-cache",
    serverCacheTimeoutMs: 12e3,
    // Moxfield blocks browser requests. Put a CORS proxy prefix here to
    // enable Moxfield link import (see proxy/worker.js), e.g.
    // 'https://your-worker.workers.dev/?url='. Pasting text always works.
    corsProxy: "https://jolly-wave-86e5.mcstead11.workers.dev/?url="
    // your Cloudflare worker (proxy/worker.js); overridable in Profile > Advanced
  },
  /** In-app bug reports and ideas (Profile > Send Feedback). They become GitHub issues via the worker's /feedback route. engine/feedback.ts */
  feedback: {
    url: "https://jolly-wave-86e5.mcstead11.workers.dev/feedback",
    // proxy/worker.js handleFeedback; GET says whether it's set up
    maxLength: 4e3,
    // characters (the worker checks the same)
    maxPictures: 3,
    pictureMaxSide: 1600,
    // px: pictures are shrunk to this long edge and re-saved as JPEG before sending
    pictureQuality: 0.82,
    pictureMaxBytes: 11e5,
    // after shrinking; the worker allows up to 1.5 MB each
    trail: 4,
    // recent screens sent along ("deck/swipe > home > profile")
    errors: 3
    // recent error messages sent along
  },
  /** Error reporting to Supabase (engine/errorLog.ts): admin-only insights.errors views. */
  errorLog: {
    perSession: 25,
    // most problems sent from one page load (each distinct one once)
    maxMessage: 300,
    // characters (the table checks the same)
    batchMs: 5e3
    // wait to send a few together
  },
  /** Collection links (Profile > Collection). engine/collectionImport.ts */
  collectionImport: {
    moxfieldPageSize: 100,
    // rows per Moxfield page (what Moxfield's own page asks for)
    archidektPageSize: 100,
    // Archidekt may ignore this and send its own page size; we follow its "next" links
    maxPages: 400,
    // safety stop: ~40k distinct cards on Moxfield
    pageDelayMs: 250
    // pause between pages so big collections don't get rate-limited
  },
  /** Whole-profile import (Upgrade or Finish > Import a Whole Profile). engine/profileImport.ts */
  profileImport: {
    pageSize: 100,
    // decks per list page
    maxPages: 10,
    // safety stop: the newest 1,000 decks
    pageDelayMs: 300,
    // pause between list pages
    deckDelayMs: 600
    // pause between deck imports so neither site gets hammered
  },
  /** Your own rules for every deck (Profile > My Rules, engine/rules.ts and state/rules.ts). */
  rules: {
    refreshDays: 7,
    // how old a rule's saved card list gets before it's fetched again (new sets)
    maxCards: 8e3,
    // widest card list a rule may keep on the device
    nameRun: 4,
    // pieces between commas and "and" tried together as one card name
    maxNames: 60,
    // card names looked up while reading one rule
    preview: 10,
    // cards shown before a rule is saved
    deckNames: 3,
    // your decks named under a rule for some decks
    roundLean: 2,
    // Show More / Less in the direction rounds
    commanderRolls: 5
    // Challenge rolls again up to this often when a rule rules the commander out
  },
  /** Admin-only steering log on the swipe screen (engine/steerLog.ts); off for everyone, per device. */
  steerLog: {
    keep: 300,
    // entries kept on this device (all decks)
    signals: 6,
    // signals / taste changes / pulls listed per entry
    top: 5,
    // cards listed in "Top of the feed now"
    fewLeft: 80,
    // under this many cards left to show, the log says so
    minChange: 0.02,
    // smallest taste change worth listing (each swipe fades every taste a little)
    unlockTaps: 7
    // taps on Profile's version line to turn admin tools on or off
  }
};
let _t = 0;
const Ra = (e) => new Promise((t) => setTimeout(t, e));
async function Bt(e, t, n = p.network.timeoutMs) {
  if (typeof AbortController > "u" || !(n > 0)) return fetch(e, t);
  const a = new AbortController(), r = setTimeout(() => a.abort(), n), o = t == null ? void 0 : t.signal;
  o && (o.aborted ? a.abort() : o.addEventListener("abort", () => a.abort(), { once: !0 }));
  try {
    return await fetch(e, { ...t, signal: a.signal });
  } finally {
    clearTimeout(r);
  }
}
const Ve = { now: [], fg: [], bg: [] };
let ia = 0, la;
function $a() {
  for (; ; ) {
    if (ia >= Math.max(1, p.network.scryfallConcurrency)) return;
    const e = Ve.now.length ? Ve.now : Ve.fg.length ? Ve.fg : Ve.bg, t = e[0];
    if (!t) return;
    const n = Ta(t.url);
    if (n > 0) {
      la || (la = setTimeout(() => {
        la = void 0, $a();
      }, n));
      return;
    }
    e.shift(), Ks(t.url), ia++, t.run().finally(() => {
      ia--, $a();
    });
  }
}
const Yc = /\/cards\/(search|collection|named|random)\b/, pn = { limited: -1 / 0, other: -1 / 0 };
let La = 0;
const Hs = (e) => Yc.test(e) ? "limited" : "other";
function Ta(e) {
  const t = p.network, n = Hs(e), a = n === "limited" ? t.scryfallLimitedGapMs : t.scryfallDelayMs;
  return Math.max(pn[n] + a, pn.limited + t.scryfallDelayMs, pn.other + t.scryfallDelayMs, La) - Date.now();
}
const Ks = (e) => {
  pn[Hs(e)] = Date.now();
};
async function Hc(e) {
  for (let t = Ta(e); t > 0; t = Ta(e)) await Ra(t);
  Ks(e);
}
function Qs(e, t, n = {}) {
  const a = p.network;
  return new Promise((r, o) => {
    const s = async () => {
      let i, l;
      for (let u = 0; u <= a.retries; u++)
        try {
          if (u > 0 && await Hc(e), i = await Bt(e, { ...t, headers: { Accept: "application/json", ...(t == null ? void 0 : t.headers) || {} } }), l = void 0, i.status !== 429 && i.status < 500) break;
          const f = Number(i.headers.get("Retry-After")), d = f > 0 ? Math.min(f * 1e3, a.retryAfterCapMs) : a.retryBaseMs * 2 ** u;
          i.status === 429 && (La = Math.max(La, Date.now() + d)), await Ra(d);
        } catch (f) {
          if (l = f, typeof navigator < "u" && navigator.onLine === !1) break;
          await Ra(a.retryBaseMs * 2 ** u);
        }
      (l || !i || i.status === 429 || i.status >= 500) && _t++, l ? o(l) : r(i);
    };
    (n.urgent ? Ve.now : n.background ? Ve.bg : Ve.fg).push({ url: e, run: s }), $a();
  });
}
async function so(e, t) {
  try {
    const n = await Bt(e, t);
    return n.ok ? await n.json() : null;
  } catch {
    return null;
  }
}
function Xs(e, t = p.network.corsProxy) {
  const n = t.trim();
  return n ? n.includes("{url}") ? n.replace("{url}", encodeURIComponent(e)) : n + encodeURIComponent(e) : e;
}
function kt(e) {
  return new Promise((t, n) => {
    e.oncomplete = e.onsuccess = () => t(e.result), e.onabort = e.onerror = () => n(e.error);
  });
}
function mn(e, t) {
  const n = indexedDB.open(e);
  n.onupgradeneeded = () => n.result.createObjectStore(t);
  const a = kt(n);
  return (r, o) => a.then((s) => o(s.transaction(t, r).objectStore(t)));
}
let ca;
function jt() {
  return ca || (ca = mn("keyval-store", "keyval")), ca;
}
function Kc(e, t = jt()) {
  return t("readonly", (n) => kt(n.get(e)));
}
function Qc(e, t, n = jt()) {
  return n("readwrite", (a) => (a.put(t, e), kt(a.transaction)));
}
function Xc(e, t = jt()) {
  return t("readwrite", (n) => (e.forEach((a) => n.put(a[1], a[0])), kt(n.transaction)));
}
function Jc(e, t = jt()) {
  return t("readonly", (n) => Promise.all(e.map((a) => kt(n.get(a)))));
}
function Zc(e = jt()) {
  return e("readwrite", (t) => (t.clear(), kt(t.transaction)));
}
const On = /* @__PURE__ */ new Map(), gn = typeof indexedDB < "u", $t = gn ? { cards: mn("sc-cards", "kv"), meta: mn("sc-meta", "kv"), app: mn("sc-app", "kv") } : null, io = { cards: gn, meta: gn, app: gn }, eu = /* @__PURE__ */ new Set(), ua = (e, t) => {
  e === "app" && eu.forEach((n) => n(t));
}, Js = Symbol("timeout");
function tu(e, t) {
  const n = p.network.cacheTimeoutMs;
  if (e === "app" || !(n > 0)) return t;
  let a;
  return Promise.race([t, new Promise((r) => {
    a = setTimeout(() => r(Js), n);
  })]).finally(() => clearTimeout(a));
}
async function An(e, t, n, a = !1) {
  if ($t && io[e])
    try {
      const r = await tu(e, t($t[e]));
      return r === Js ? n() : (a && ua(e, !0), r);
    } catch (r) {
      if (e !== "app" && (r == null ? void 0 : r.name) === "QuotaExceededError")
        try {
          return await Zc($t[e]), await t($t[e]);
        } catch {
        }
      if (e === "app")
        return a && ua(e, !1), n();
      io[e] = !1;
    }
  return a && $t && ua(e, !1), n();
}
function _n(e, t) {
  return An(e, (n) => Kc(t, n), () => On.get(e + ":" + t));
}
function qn(e, t, n) {
  return An(e, (a) => Qc(t, n, a), () => {
    On.set(e + ":" + t, n);
  }, !0);
}
function nu(e, t) {
  return An(e, (n) => Jc(t, n), () => t.map((n) => On.get(e + ":" + n)));
}
function Ka(e, t) {
  return An(e, (n) => Xc(t, n), () => {
    for (const [n, a] of t) On.set(e + ":" + n, a);
  }, !0);
}
async function Zs(e) {
  const t = p.network.serverCache;
  if (!t || typeof navigator < "u" && navigator.onLine === !1) return null;
  try {
    const n = await Bt(`${t}?url=${encodeURIComponent(e)}`, void 0, p.network.serverCacheTimeoutMs);
    return n.ok ? await n.json() : null;
  } catch {
    return null;
  }
}
let au;
const lo = (e) => e.split(" // ")[0], yn = (e, t) => e === t || !!e && lo(e) === lo(t), ru = (e, t) => e.commanders.some((n) => yn(n, t)) || yn(e.companion, t) || e.cards.some((n) => yn(n.name, t));
function ei(e, t) {
  var a;
  if (!(e != null && e.printings)) return null;
  const n = e.printings[t] ?? ((a = Object.entries(e.printings).find(([r]) => yn(r, t))) == null ? void 0 : a[1]);
  return n && ru(e, t) ? n : null;
}
const ou = (e) => ei(au, e);
let It = "usd";
const su = () => It, iu = (e = It) => e === "eur" ? "€" : "$", ti = /* @__PURE__ */ new Map();
function lu(e) {
  ti.set(e.name, { usd: e.priceUsd ?? null, eur: e.priceEur ?? null });
}
function cu(e, t = It, n = ou(e.name)) {
  const a = n ?? (vu() ? ku(B(e.name) || e) : null), r = a ? { usd: a.priceUsd, eur: a.priceEur ?? null } : ti.get(e.name), o = r ? r.usd : e.priceUsd ?? null, s = r ? r.eur : e.priceEur ?? null, i = p.budget.eurPerUsd;
  return t === "eur" ? s != null ? { value: s, approx: !1 } : o != null ? { value: co(o * i), approx: !0 } : { value: null, approx: !1 } : o != null ? { value: o, approx: !1 } : s != null ? { value: co(s / i), approx: !0 } : { value: null, approx: !1 };
}
const xt = (e, t = It, n) => cu(e, t, n).value, uu = (e, t, n = It) => xt(t, n, ei(e, t.name)), co = (e) => Math.round(e * 100) / 100, ni = (e) => Math.max(0, 100 - e.size - Math.max(0, (e.pickedLands ?? p.lands.target) - e.lands)), fu = (e) => Math.round(Math.max(0, (e.pickedLands ?? p.lands.target) - e.lands) * p.budget.landBuyShare), ai = (e, t, n) => e.budgetDeck ? Math.max(0, e.budgetDeck - t.price) / Math.max(1, ni(t) + (n != null && n.isLand || n != null && n.isMdfcLand ? fu(t) : 0)) : 1 / 0;
function du(e, t, n = {}) {
  if (!e.budgetDeck) return 1 / 0;
  const a = p.budget, r = e.budgetDeck - t.price + (n.credit ?? 0), o = Math.max(0, ni(t) - (n.swap || n.isLand ? 0 : 1)), s = Math.max(0, r / (o + 1)), i = Math.min(s, a.reservePerSlot, Math.max(a.reserveFloor, s * a.reserveTightShare)), l = r - o * i;
  return e.budgetCard ? l : Math.min(l, a.ceilingShare * e.budgetDeck);
}
function ri(e, t, n, a = 0, r = !1) {
  const o = xt(e);
  return o == null || oi(e) ? null : t.budgetCard && o > t.budgetCard + 1e-9 ? "over card budget" : t.budgetDeck && o > a && o > du(t, n, { credit: a, swap: r, isLand: e.isLand }) + 1e-9 ? "over deck budget" : null;
}
function hu(e, t, n) {
  const a = xt(e);
  if (!t.budgetDeck || !a) return 0;
  const r = p.budget, o = n.price / t.budgetDeck - n.size / 100, s = ai(t, n, e);
  return o <= 0 || a <= s * r.paceFreeShares ? 0 : Math.min(1, o / r.paceFullAhead) * Math.min(1, a / (s * r.paceFullShares));
}
const oi = (e) => /^Basic\b/.test(e.typeLine) || /^(Snow-Covered )?(Plains|Island|Swamp|Mountain|Forest|Wastes)$/.test(e.name), si = {
  disruption: [
    "Aura Shards",
    "Braids, Cabal Minion",
    "Cyclonic Rift",
    "Drannith Magistrate",
    "Farewell",
    "Fierce Guardianship",
    "Force of Will",
    "Glacial Chasm",
    "Grand Arbiter Augustin IV",
    "Humility",
    "Narset, Parter of Veils",
    "Notion Thief",
    "Opposition Agent",
    "Orcish Bowmasters",
    "Teferi's Protection",
    "Tergrid, God of Fright",
    "The Tabernacle at Pendrell Vale"
  ],
  tutors: [
    "Crop Rotation",
    "Demonic Consultation",
    "Demonic Tutor",
    "Enlightened Tutor",
    "Entomb",
    "Gamble",
    "Gifts Ungiven",
    "Imperial Seal",
    "Intuition",
    "Mystical Tutor",
    "Natural Order",
    "Survival of the Fittest",
    "Tainted Pact",
    "Vampiric Tutor",
    "Worldly Tutor"
  ],
  resourceAdvantage: [
    "Bolas's Citadel",
    "Field of the Dead",
    "Griselbrand",
    "Jeska's Will",
    "Mana Drain",
    "Necropotence",
    "Rhystic Study",
    "Seedborn Muse",
    "Smothering Tithe",
    "Sylvan Primordial",
    "The One Ring"
  ],
  /** Permanent Fast Mana: at most 3 at bracket 4, none at 3. */
  fastMana: [
    "Ancient Tomb",
    "Chrome Mox",
    "Gaea's Cradle",
    "Gemstone Caverns",
    "Grim Monolith",
    "Lion's Eye Diamond",
    "Mana Vault",
    "Mishra's Workshop",
    "Mox Amber",
    "Mox Diamond",
    "Mox Opal",
    "Serra's Sanctum"
  ],
  comboPieces: ["Ad Nauseam", "Displacer Kitten", "Thassa's Oracle", "Underworld Breach"]
}, pu = ["Biorhythm", "Coalition Victory", "Consecrated Sphinx", "Panoptic Mirror"], ht = (e) => e.split(" // ")[0].trim().toLowerCase(), mu = new Set(Object.values(si).flat().map(ht)), gu = new Set(pu.map(ht)), yu = new Set(si.fastMana.map(ht)), ii = (e, t) => mu.has(ht(e)) ? !0 : gu.has(ht(e)) ? !1 : t, Dn = (e) => yu.has(ht(e)), Qa = "https://api.scryfall.com", tt = /* @__PURE__ */ new Map(), te = (e) => e.trim().toLowerCase().replace(/\s+/g, " "), qe = (e) => e.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), Pa = (e) => e.split(" // ")[0], dt = (e) => {
  if (e == null || e === "") return null;
  const t = Number(e);
  return Number.isFinite(t) && t >= 0 ? t : null;
}, bu = (e, t = Date.now()) => !e.rarity || !e.fetchedAt || t - e.fetchedAt > p.budget.priceMaxAgeDays * 864e5;
let li = !1, wu = /* @__PURE__ */ new Set();
const vu = () => li;
function ku(e, t = wu.has(te(e.name))) {
  return t ? e.pdhCmdrPrint : e.pdhPrint;
}
function xu(e) {
  var d, m, h, y, w, x, b, C;
  const t = e.card_faces || [], n = t[0] || e, a = e.type_line || t.map(($) => $.type_line).join(" // "), r = n.type_line || a, o = ((d = t[1]) == null ? void 0 : d.type_line) || "", s = e.image_uris ? [e.image_uris.normal] : t.map(($) => {
    var S;
    return (S = $.image_uris) == null ? void 0 : S.normal;
  }).filter(Boolean), i = e.oracle_text ?? t.map(($) => $.oracle_text || "").join(`
//
`), l = /\bLand\b/.test(r), u = dt((m = e.prices) == null ? void 0 : m.usd) ?? dt((h = e.prices) == null ? void 0 : h.usd_foil) ?? dt((y = e.prices) == null ? void 0 : y.usd_etched), f = dt((w = e.prices) == null ? void 0 : w.eur) ?? dt((x = e.prices) == null ? void 0 : x.eur_foil) ?? dt((b = e.prices) == null ? void 0 : b.eur_etched);
  return {
    name: e.name,
    id: e.id,
    oracleId: e.oracle_id || n.oracle_id || e.id,
    manaCost: e.mana_cost ?? n.mana_cost ?? "",
    mv: e.cmc ?? 0,
    typeLine: a,
    oracle: i,
    colors: e.colors || n.colors || [],
    identity: e.color_identity || [],
    images: s,
    priceUsd: u,
    priceEur: f,
    fetchedAt: Date.now(),
    edhrecRank: e.edhrec_rank ?? null,
    gameChanger: ii(e.name, !!e.game_changer),
    keywords: e.keywords || [],
    isLand: l,
    isMdfcLand: e.layout === "modal_dfc" && !l && /\bLand\b/.test(o),
    producedMana: e.produced_mana || [],
    legalCommander: ((C = e.legalities) == null ? void 0 : C.commander) === "legal",
    legalPauper: e.legalities ? e.legalities.paupercommander === "legal" : void 0,
    layout: e.layout || void 0,
    scryfallUri: e.scryfall_uri || "",
    rarity: e.rarity || void 0,
    set: e.set || void 0,
    setName: e.set_name || void 0,
    flavorText: e.flavor_text ?? (t.map(($) => $.flavor_text || "").join(" ").trim() || void 0),
    artist: e.artist ?? n.artist ?? void 0,
    power: e.power ?? n.power ?? void 0,
    toughness: e.toughness ?? n.toughness ?? void 0,
    released: e.reprint === !1 && e.released_at || void 0
  };
}
const Su = /* @__PURE__ */ new Set(["token", "double_faced_token", "emblem", "art_series", "vanguard", "planar", "scheme", "augment", "host"]), Mu = /\b(Stickers?|Attraction|Contraption|Token|Emblem|Dungeon|Plane|Phenomenon|Scheme|Vanguard|Conspiracy)\b|^Card\b/;
function Cu(e) {
  return (e.manaCost ?? e.mana_cost) || /\bLand\b/.test(e.typeLine ?? e.type_line ?? "") ? !1 : e.layout ? e.layout === "meld" : e.manaCost === "" && (e.mv ?? 0) > 0;
}
function Wn(e) {
  return !!(Cu(e) || e.layout && Su.has(e.layout) || Mu.test(e.typeLine ?? e.type_line ?? "") || e.set_type === "token" || e.set_type === "minigame" || e.security_stamp === "acorn" || e.oversized || e.border_color === "silver");
}
function Eu(e) {
  return !Wn(e) && e.legalCommander;
}
const Xa = /* @__PURE__ */ new Set();
function Ja(e) {
  const t = [];
  for (const n of e) {
    if (Wn(n)) {
      Xa.add(te(n.name || ""));
      continue;
    }
    t.push(xu(n));
  }
  return t;
}
function Bn(e) {
  for (const t of e) {
    if (Wn(t)) {
      Xa.add(te(t.name));
      continue;
    }
    const n = tt.get(te(t.name));
    if (n && t.pdhPrintAt === void 0 && n.pdhPrintAt !== void 0 && (t.pdhPrint = n.pdhPrint, t.pdhPrintAt = n.pdhPrintAt), n && t.pdhCmdrPrintAt === void 0 && n.pdhCmdrPrintAt !== void 0 && (t.pdhCmdrPrint = n.pdhCmdrPrint, t.pdhCmdrPrintAt = n.pdhCmdrPrintAt), n != null && n.lowPriceAt && t.lowPriceAt === void 0) {
      const a = n.lowPriceCur === "eur" ? "priceEur" : "priceUsd", r = n[a];
      r != null && (t[a] == null || r < t[a]) && (t[a] = r), t.lowPriceAt = n.lowPriceAt, t.lowPriceCur = n.lowPriceCur;
    }
    t.gameChanger = ii(t.name, !!t.gameChanger), tt.set(te(t.name), t), tt.set(te(Pa(t.name)), t), t.lowPriceAt && lu(t);
  }
}
function B(e) {
  return tt.get(te(e));
}
async function Sn(e, t = {}) {
  const n = /* @__PURE__ */ new Map(), a = [...new Set(e.map(te))];
  let r = a.filter((o) => !tt.has(o));
  if (r.length) {
    const o = (await nu("cards", r)).filter(Boolean);
    Bn(o);
    const s = new Set(o.filter((l) => !l.rarity || li).map((l) => te(l.name))), i = o.filter((l) => !s.has(te(l.name)) && bu(l)).map((l) => te(l.name));
    i.length && Ru(i), r = r.filter((l) => !tt.has(l) && !Xa.has(l) || s.has(l));
  }
  await ci(r, t);
  for (const o of a) {
    const s = tt.get(o);
    s && n.set(o, s);
  }
  return n;
}
const an = /* @__PURE__ */ new Set(), uo = /* @__PURE__ */ new Set();
let fa;
function Ru(e) {
  for (const t of e) uo.has(t) || (uo.add(t), an.add(t));
  !an.size || fa || (fa = setTimeout(() => {
    fa = void 0;
    const t = [...an];
    an.clear(), ci(t, { background: !0 }).catch(() => {
    });
  }, 50));
}
async function ci(e, t) {
  const n = [...new Set(e.map(Pa))], a = [];
  for (let r = 0; r < n.length; r += 75) a.push(n.slice(r, r + 75));
  await Promise.all(a.map(async (r) => {
    try {
      const o = await Qs(Qa + "/cards/collection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifiers: r.map((l) => ({ name: l })) })
      }, t);
      if (!o.ok) return;
      const s = await o.json(), i = Ja(s.data || []);
      Bn(i), await Ka("cards", i.flatMap((l) => [[te(l.name), l], [te(Pa(l.name)), l]]));
    } catch {
    }
  }));
}
async function Se(e, t = 1, n = "edhrec", a = {}) {
  return (await $u(e, t, n, a)).cards;
}
async function $u(e, t = 1, n = "edhrec", a = {}) {
  const r = `search:${n}:${t}:${e}`, o = await _n("meta", r), s = o ? Date.now() - o.at : 1 / 0;
  if (o && s < p.network.searchStaleDays * 864e5) {
    s >= 864e5 && Lu(r, () => ho(r, e, t, n, { background: !0 }));
    const i = await Sn(o.names, a);
    return { cards: o.names.map((l) => i.get(te(l))).filter(Boolean), ok: !0 };
  }
  return ho(r, e, t, n, a, o == null ? void 0 : o.names);
}
const fo = /* @__PURE__ */ new Set();
function Lu(e, t) {
  fo.has(e) || (fo.add(e), t().catch(() => {
  }).finally(() => {
  }));
}
async function ho(e, t, n, a, r, o) {
  const s = [];
  let i = `${Qa}/cards/search?order=${a}&q=${encodeURIComponent(t)}`, l = !0;
  for (let u = 0; u < n && i; u++)
    try {
      const f = await Qs(i, void 0, r);
      if (!f.ok) {
        f.status !== 404 && (l = !1);
        break;
      }
      const d = await f.json();
      if ((d.warnings || []).some((m) => /too complex/i.test(m))) return { cards: [], ok: !0, dropped: !0 };
      s.push(...Ja(d.data || [])), i = d.has_more ? d.next_page : null;
    } catch {
      l = !1;
      break;
    }
  if (!l && !s.length && !r.background) {
    const u = await Tu(t, n, a, o, r);
    if (u.length) return { cards: u, ok: !1 };
  }
  return Bn(s), s.length && await Ka("cards", s.map((u) => [te(u.name), u])), l && await qn("meta", e, { at: Date.now(), names: s.map((u) => u.name) }), { cards: s, ok: l };
}
async function Tu(e, t, n, a, r) {
  if (a != null && a.length) {
    const i = await Sn(a, r), l = a.map((u) => i.get(te(u))).filter(Boolean);
    if (l.length) return l;
  }
  const o = [];
  let s = `${Qa}/cards/search?order=${n}&q=${encodeURIComponent(e)}`;
  for (let i = 0; i < t && s; i++) {
    const l = await Zs(s);
    if (!(l != null && l.data)) break;
    o.push(...Ja(l.data)), s = l.has_more && typeof l.next_page == "string" ? l.next_page : null;
  }
  return Bn(o), o.length && await Ka("cards", o.map((i) => [te(i.name), i])), o;
}
const Mn = (e) => e.length ? e.join("").toLowerCase() : "c";
function po(e, t) {
  return e.identity.every((n) => t.includes(n));
}
function Qe(e) {
  return /^(Snow-Covered )?(Plains|Island|Swamp|Mountain|Forest|Wastes)$/.test(e);
}
const jn = (e) => (e == null ? void 0 : e.format) === "pauper", Le = (e) => jn(e) ? "f:paupercommander" : "f:commander";
function Pu(e) {
  return Wn(e) ? !1 : Qe(e.name) ? !0 : e.legalPauper !== void 0 ? e.legalPauper : e.rarity === "common" && e.legalCommander;
}
const mo = "https://json.edhrec.com/pages/commanders/";
function Fu(e) {
  const t = (n) => n.split(" // ")[0].toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-");
  return e.map(t).sort().join("-");
}
function Ou(e) {
  var r, o, s, i;
  if (!e || typeof e.land != "number") return;
  const t = {};
  for (const l of ["creature", "instant", "sorcery", "artifact", "enchantment", "planeswalker", "battle"]) typeof e[l] == "number" && (t[l] = e[l]);
  const n = ((r = e.panels) == null ? void 0 : r.mana_curve) || {}, a = Array.from({ length: 8 }, (l, u) => Number(n[u] ?? n[String(u)] ?? 0) || 0);
  return { decks: Number((i = (s = (o = e.container) == null ? void 0 : o.json_dict) == null ? void 0 : s.card) == null ? void 0 : i.num_decks) || 0, lands: e.land, types: t, curve: a };
}
async function go(e) {
  try {
    const n = await Bt(e);
    if (n.status === 404 || n.status === 403) return "missing";
    if (n.ok) return await n.json();
  } catch {
  }
  const t = await Zs(e);
  if (t) return t;
  throw new Error("EDHREC unreachable");
}
async function da(e) {
  var u, f, d;
  const t = "edhrec:" + e, n = await _n("meta", t);
  if (n && n.page.cards.length && Date.now() - n.at < 3 * 864e5 && (n.page.avg !== void 0 || e.includes("/"))) return n.page;
  let a;
  try {
    a = await go(mo + e + ".json");
    const m = typeof (a == null ? void 0 : a.redirect) == "string" ? a.redirect.replace(/^\/?commanders\//, "").replace(/^\//, "") : "";
    m && m !== e && (a = await go(mo + m + ".json"));
  } catch (m) {
    if (n != null && n.page.cards.length) return n.page;
    throw m;
  }
  if (a === "missing" || !a) return null;
  const r = ((f = (u = a.container) == null ? void 0 : u.json_dict) == null ? void 0 : f.cardlists) || [], o = /* @__PURE__ */ new Set(), s = [];
  for (const m of r)
    for (const h of m.cardviews || []) {
      if (o.has(h.name)) continue;
      o.add(h.name);
      const y = h.potential_decks ? (h.num_decks ?? h.inclusion ?? 0) / h.potential_decks : 0;
      s.push({ name: h.name, synergy: h.synergy ?? 0, inclusion: y });
    }
  const i = (((d = a.panels) == null ? void 0 : d.taglinks) || []).map((m) => ({ label: m.value, slug: m.slug })), l = { cards: s, themes: i, avg: e.includes("/") ? void 0 : Ou(a) ?? null };
  return await qn("meta", t, { at: Date.now(), page: l }), l;
}
function Au(e) {
  var o, s, i;
  const t = Number(((o = e.match(/In (\d+) decks/)) == null ? void 0 : o[1]) || 0), n = [], a = /* @__PURE__ */ new Set(), r = /<a\s+class="gallery-item"([^>]*)>\s*<img[^>]*alt="([^"]+)"/g;
  for (let l = r.exec(e); l; l = r.exec(e)) {
    const u = l[1], f = l[2].replace(/&amp;/g, "&").replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').trim();
    if (!f || a.has(f)) continue;
    a.add(f);
    const d = Number(((s = u.match(/synergy="([-\d.e]+)"/)) == null ? void 0 : s[1]) || 0), m = Number(((i = u.match(/popularity="(\d+)"/)) == null ? void 0 : i[1]) || 0);
    n.push({ name: f, synergy: Number.isFinite(d) ? d : 0, inclusion: t ? Math.min(1, m / t) : 0 });
  }
  return n.length ? { cards: n, themes: [] } : null;
}
async function _u(e, t) {
  const n = "pdhrec:" + e, a = await _n("meta", n);
  if (a && Date.now() - a.at < 3 * 864e5) return a.page;
  if (!t.trim()) return null;
  try {
    const r = await Bt(Xs(`https://www.pdhrec.com/commander/${e}/`, t));
    if (!r.ok) return null;
    const o = Au(await r.text());
    return o && await qn("meta", n, { at: Date.now(), page: o }), o;
  } catch {
    return null;
  }
}
const qu = /* @__PURE__ */ new Set(["want", "deck", "cards", "card", "that", "this", "with", "into", "more", "less", "lots", "play", "make", "have", "like", "some", "them", "they", "their", "from", "lean", "just", "game", "games", "good", "really", "should", "would", "every", "turn", "turns"]);
function Du(e, t) {
  const n = e.toLowerCase().split(/[^a-z0-9+]+/).filter((a) => a.length > 3 && !qu.has(a));
  return t.filter((a) => n.some((r) => a.label.toLowerCase().includes(r) || a.slug.includes(r))).slice(0, 2);
}
const Wu = {
  id: "edhrec",
  label: "EDHREC",
  async gather(e) {
    var i, l;
    const t = Fu(e.deck.commanders), n = jn(e.deck) ? await _u(t, e.settings.corsProxy || p.network.corsProxy) : null, a = n || await da(t);
    if (!a) return [];
    const r = n ? "PDHREC" : "EDHREC", o = /* @__PURE__ */ new Map();
    for (const u of a.cards)
      o.set(u.name, {
        name: u.name,
        signals: { "edhrec.synergy": u.synergy, "edhrec.inclusion": u.inclusion },
        reasons: [`In ${Math.round(u.inclusion * 100)}% of ${r} decks${u.synergy > 0.1 ? `, +${Math.round(u.synergy * 100)}% synergy` : ""}`]
      });
    if (n) return [...o.values()];
    const s = [e.deck.theme, (i = e.deck.vision) == null ? void 0 : i.goal].filter(Boolean).join(" ");
    if (s)
      for (const u of Du(s, a.themes)) {
        const f = await da(`${t}/${u.slug}`).catch(() => null);
        for (const d of (f == null ? void 0 : f.cards) || []) {
          const m = o.get(d.name) || { name: d.name, signals: {}, reasons: [] };
          m.signals["edhrec.theme"] = Math.max(m.signals["edhrec.theme"] || 0, d.inclusion), (l = m.signals)["edhrec.synergy"] ?? (l["edhrec.synergy"] = d.synergy), m.reasons.push(`Popular in ${u.label} builds`), o.set(d.name, m);
        }
      }
    if (e.deck.budgetCard || e.deck.budgetDeck) {
      const u = await da(`${t}/budget`).catch(() => null);
      for (const f of (u == null ? void 0 : u.cards) || []) {
        const d = o.get(f.name) || { name: f.name, signals: { "edhrec.inclusion": f.inclusion }, reasons: [] };
        d.signals["edhrec.budget"] = 1, d.reasons.push("On the EDHREC budget list"), o.set(f.name, d);
      }
    }
    return [...o.values()];
  }
}, pt = ["W", "U", "B", "R", "G"], yo = (e) => e.replace(/\bcards?\b|\bany\b/gi, " ").split(/,|\band\b|\bor\b/i).map((t) => t.trim().toLowerCase().split(/\s+/).filter(Boolean)).filter((t) => t.length);
function Bu(e) {
  var s, i;
  const t = e.split(`
`).filter((l) => /^\s*Rulebreaker\b/i.test(l)).join(" ");
  if (!t) return null;
  const n = [], a = (s = /can have (.+?) of any color identity/i.exec(t)) == null ? void 0 : s[1];
  if (a) {
    const l = /\s*with mana value (\d+)(?: or (greater|more|less))?/i.exec(a), u = l ? Number(l[1]) : void 0;
    n.push({
      types: yo(l ? a.replace(l[0], "") : a),
      mvMin: l && !/less/i.test(l[2] || "") ? u : void 0,
      mvMax: l && !/greater|more/i.test(l[2] || "") ? u : void 0
    });
  }
  const r = (i = /color identity of (.+?) cards? in your deck can include one color of your choice/i.exec(t)) == null ? void 0 : i[1];
  r && n.push({ types: yo(r), oneColor: !0 });
  const o = /\bany land cards?\b/i.test(t);
  return { clauses: n, anyLands: o, anyBasics: o || /\bany basic land cards?\b/i.test(t), noMaxSize: /no maximum deck size/i.test(t) };
}
const ha = /* @__PURE__ */ new Map();
function Xe(e) {
  var n;
  let t = null;
  for (const a of (e == null ? void 0 : e.commanders) || []) {
    const r = (n = B(a)) == null ? void 0 : n.oracle;
    if (!r) continue;
    ha.has(r) || ha.set(r, Bu(r));
    const o = ha.get(r);
    o && (t = t ? {
      clauses: [...t.clauses, ...o.clauses],
      anyBasics: t.anyBasics || o.anyBasics,
      anyLands: t.anyLands || o.anyLands,
      noMaxSize: t.noMaxSize || o.noMaxSize
    } : o);
  }
  return t;
}
const st = (e) => {
  const t = new Set((e.commanders || []).flatMap((n) => {
    var a;
    return ((a = B(n)) == null ? void 0 : a.identity) || [];
  }));
  return pt.filter((n) => t.has(n));
}, ui = /* @__PURE__ */ new Set([
  "artifact",
  "battle",
  "creature",
  "enchantment",
  "instant",
  "kindred",
  "land",
  "planeswalker",
  "sorcery",
  "legendary",
  "basic",
  "snow",
  "aura",
  "equipment",
  "vehicle",
  "saga",
  "curse",
  "shrine",
  "room",
  "class",
  "case",
  "background",
  "cartouche",
  "rune",
  "lesson",
  "adventure",
  "arcane",
  "trap",
  "omen",
  "fortification",
  "food",
  "treasure",
  "clue",
  "gate",
  "cave",
  "desert",
  "spacecraft"
]);
function fi(e, t) {
  return (e.layout === "split" ? e.typeLine : e.typeLine.split(" // ")[0]).toLowerCase().split(/[^a-z'-]+/).includes(t) ? !0 : !ui.has(t) && (e.keywords.includes("Changeling") || e.oracle.startsWith(`${e.name} is every creature type`));
}
const di = (e, t) => t.types.some((n) => n.every((a) => fi(e, a))) && e.mv >= (t.mvMin ?? 0) && e.mv <= (t.mvMax ?? 1 / 0), bo = /* @__PURE__ */ new WeakMap();
function hi(e) {
  var u, f;
  if (e.ruleColor) return e.ruleColor;
  const t = e.cards;
  if (!(t != null && t.length)) return;
  const n = `${(e.commanders || []).join("|")}#${t.length}`, a = bo.get(t);
  if ((a == null ? void 0 : a.key) === n) return a.color;
  const r = st(e), o = ((u = Xe(e)) == null ? void 0 : u.clauses.filter((d) => d.oneColor)) || [], s = /* @__PURE__ */ new Map();
  let i = !0;
  for (const d of t) {
    if (d.board === "maybe") continue;
    const m = B(d.name);
    if (!m) {
      i = !1;
      continue;
    }
    const h = m.identity.filter((y) => !r.includes(y));
    h.length === 1 && o.some((y) => di(m, y)) && s.set(h[0], (s.get(h[0]) || 0) + 1);
  }
  const l = (f = [...s].sort((d, m) => m[1] - d[1])[0]) == null ? void 0 : f[0];
  return i && bo.set(t, { key: n, color: l }), l;
}
function Za(e, t, n) {
  const a = Xe(t);
  if (!a || !t) return po(e, n);
  const r = st(t);
  return po(e, r) || a.anyBasics && (Qe(e.name) || /^Basic\b.*\bLand\b/.test(e.typeLine)) || a.anyLands && fi(e, "land") ? !0 : a.clauses.some((o) => {
    if (!di(e, o)) return !1;
    if (!o.oneColor) return !0;
    const s = e.identity.filter((l) => !r.includes(l)), i = hi(t);
    return s.length === 1 && (!i || s[0] === i);
  });
}
function ju(e, t) {
  const n = (o) => ui.has(o) ? `t:${o}` : `(t:${o} or keyword:changeling)`, a = e.types.map((o) => o.length > 1 ? `(${o.map(n).join(" ")})` : n(o[0])), r = [a.length > 1 ? `(${a.join(" or ")})` : a[0]];
  if (e.mvMin !== void 0 && r.push(`mv>=${e.mvMin}`), e.mvMax !== void 0 && r.push(`mv<=${e.mvMax}`), e.oneColor) {
    const o = st(t), s = hi(t), i = (s ? [s] : pt.filter((l) => !o.includes(l))).map((l) => `id<=${Mn([...o, l])}`);
    r.push(i.length > 1 ? `(${i.join(" or ")})` : i[0]);
  }
  return r.length > 1 ? `(${r.join(" ")})` : r[0];
}
function pi(e) {
  var n;
  const t = (((n = Xe(e)) == null ? void 0 : n.clauses) || []).filter((a) => a.types.length).map((a) => ju(a, e));
  return t.length > 1 ? `(${t.join(" or ")})` : t[0] || "";
}
function Fe(e, t) {
  const n = Xe(t);
  if (!n || !t) return `id<=${Mn(e)}`;
  const a = `id<=${Mn(st(t))}`, r = [pi(t), n.anyLands ? "t:land" : n.anyBasics ? "t:basic" : ""].filter(Boolean);
  return r.length ? `(${[a, ...r].join(" or ")})` : a;
}
function Iu(e, t) {
  const n = Xe(e);
  if (!(n != null && n.anyBasics)) return [...t];
  const a = st(e), r = /* @__PURE__ */ new Set();
  for (const o of e.cards || []) {
    if (o.board !== "main") continue;
    const s = B(o.name);
    if (s) {
      if (s.isLand) {
        Qe(s.name) && s.identity.forEach((i) => r.add(i));
        continue;
      }
      for (const i of s.manaCost.match(/\{[^}]+\}/g) || []) {
        const l = pt.filter((u) => i.includes(u));
        !/\d|P/.test(i) && !l.some((u) => a.includes(u)) && l.forEach((u) => r.add(u));
      }
    }
  }
  return [...a, ...pt.filter((o) => r.has(o) && !a.includes(o))];
}
const mi = (e, t) => {
  var a;
  if (!((a = Xe(e)) != null && a.anyLands)) return Iu(e, t);
  const n = st(e);
  return [...n, ...pt.filter((r) => !n.includes(r))];
};
function bn(e, t) {
  if (!t || !/commander's color identity/i.test(e.oracle) || !Xe(t)) return e.producedMana;
  const n = st(t);
  return e.producedMana.filter((a) => !pt.includes(a) || n.includes(a));
}
const Nu = (e) => {
  var t;
  return !!((t = Xe(e)) != null && t.noMaxSize);
}, Cn = (e) => e.typeLine.split(" // ")[0], wo = (e) => /Creature|Artifact|Enchantment|Planeswalker|Battle|Land/.test(Cn(e)), gi = ["Creature", "Artifact", "Enchantment", "Planeswalker", "Instant", "Sorcery", "Battle", "Kindred", "Tribal"], zu = /^(Equip|Crew|Cycling|Ninjutsu|Level up|Reconfigure|Outlast|Scavenge|Unearth|Embalm|Eternalize|Channel|Transmute|Forecast|Boast|Exhaust)\b/, vo = (e) => gi.filter((t) => Cn(e).includes(t)), Gu = {
  "Lurrus of the Dream-Den": {
    name: "Lurrus of the Dream-Den",
    rule: "Every permanent has mana value 2 or less",
    check: (e) => wo(e) && e.mv > 2 ? `permanent with mana value ${e.mv}` : null
  },
  "Keruga, the Macrosage": {
    name: "Keruga, the Macrosage",
    rule: "Every nonland card has mana value 3 or more",
    check: (e) => e.mv < 3 ? `mana value ${e.mv}` : null
  },
  "Gyruda, Doom of Depths": {
    name: "Gyruda, Doom of Depths",
    rule: "Every nonland card has an even mana value",
    check: (e) => e.mv % 2 ? `odd mana value (${e.mv})` : null
  },
  "Obosh, the Preypiercer": {
    name: "Obosh, the Preypiercer",
    rule: "Every nonland card has an odd mana value",
    check: (e) => e.mv % 2 ? null : `even mana value (${e.mv})`
  },
  "Jegantha, the Wellspring": {
    name: "Jegantha, the Wellspring",
    rule: "No card has the same mana symbol twice in its cost",
    check: (e) => {
      const t = (e.manaCost.split(" // ")[0].match(/\{[^}]+\}/g) || []).filter((a) => !/^\{\d+\}$/.test(a)), n = t.find((a, r) => t.indexOf(a) !== r);
      return n ? `two ${n} in its cost` : null;
    }
  },
  "Kaheera, the Orphanguard": {
    name: "Kaheera, the Orphanguard",
    rule: "Every creature is a Cat, Elemental, Nightmare, Dinosaur or Beast",
    check: (e) => /Creature/.test(Cn(e)) && !/\b(Cat|Elemental|Nightmare|Dinosaur|Beast)\b/.test(Cn(e)) ? "creature of another type" : null
  },
  "Zirda, the Dawnwaker": {
    name: "Zirda, the Dawnwaker",
    rule: "Every permanent has an activated ability",
    check: (e) => wo(e) ? e.oracle.replace(/\([^)]*\)/g, "").replace(/"[^"]*"/g, "").split(`
`).some((n) => /^[^:]{1,80}:/.test(n) || zu.test(n)) ? null : "no activated ability" : null
  },
  "Umori, the Collector": {
    name: "Umori, the Collector",
    rule: "Every nonland card shares a card type",
    check: (e, t) => {
      const n = gi.map((r) => [r, t.filter((o) => vo(o).includes(r)).length]).sort((r, o) => o[1] - r[1]);
      if (!n[0][1]) return null;
      const a = n[0][0];
      return vo(e).includes(a) ? null : `not a ${a.toLowerCase()}`;
    }
  },
  "Lutri, the Spellchaser": { name: "Lutri, the Spellchaser", rule: "No duplicate nonland cards (always true in Commander)", check: () => null },
  "Yorion, Sky Nomad": { name: "Yorion, Sky Nomad", rule: "Needs 20 extra cards, which Commander does not allow", check: () => null }
}, Uu = (e) => e && Gu[e] || null;
function Vu(e, t, n = []) {
  const a = Uu(t);
  return !a || e.isLand || e.name === t ? null : a.check(e, n.filter((r) => !r.isLand && r.name !== e.name));
}
const ko = {
  "Lurrus of the Dream-Den": "-(t:permanent mv>2)",
  "Keruga, the Macrosage": "mv>=3",
  "Gyruda, Doom of Depths": "mv:even",
  "Obosh, the Preypiercer": "mv:odd",
  "Kaheera, the Orphanguard": "-(t:creature -t:cat -t:elemental -t:nightmare -t:dinosaur -t:beast)"
}, Be = (e) => e && ko[e] ? " " + ko[e] : "", xo = "(?:a|an|one|two|three|four|five|x|that many|\\d+)", mt = [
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
    text: ["gain control of (?:target|all|each|up to|another)(?![^.]*(?<!as long as )\\byou control\\b)", "spells? you don't own", "cards? you don't own", "cast [^.]*(?:from among|exiled with)[^.]*(?:opponent|they don't|you don't own)", "(?:an|target) opponent's library[^.]*(?:you may (?:cast|play)|face down|onto the battlefield under your control)", "exile the top card of each (?:player|opponent)'s library", "(?:from|in) (?:an opponent's|each opponent's|their) graveyards?[^.]*(?:under your control|you may cast)", "onto the battlefield under your control from (?:their|an opponent's|its owner's) graveyard"],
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
    keywords: ["Council's dilemma", "Will of the council"],
    text: ["\\bvotes?\\b", "each opponent may", "any player may pay"],
    query: '(o:vote or o:"each opponent may")'
  },
  {
    key: "monarch",
    label: "Monarch & Initiative",
    keywords: ["Monarch", "The initiative", "Initiative"],
    text: ["become the monarch", "the monarch", "take the initiative", "have the initiative"],
    query: "(o:monarch or o:initiative)"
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
    otags: ["landfall"],
    keywords: ["Landfall"],
    text: ["\\blandfall\\b", "whenever (?:a|one or more) lands? (?:you control )?enters?", "lands? enters? (?:the battlefield )?under your control"],
    query: '(otag:landfall or keyword:landfall or o:"land you control enters")'
  },
  // Land count and extra land drops, kept apart from landfall triggers.
  {
    key: "lands",
    label: "Lands Matter",
    otags: ["extra-land"],
    weakOtags: ["lands-matter"],
    text: ["play (?:an|two|three|any number of) additional lands?", "play (?:lands|land cards|any number of lands) from", "land cards? from your graveyard", "for each land you control", "number of lands you control", "sacrifice a land:", "(?:seven|eight|ten|\\d+) or more lands", "lands you control have"],
    query: '(otag:extra-land or otag:lands-matter or o:"additional land" or o:"lands you control")'
  },
  {
    key: "reanimator",
    label: "Reanimator",
    otags: ["mass-reanimation"],
    weakOtags: ["reanimate"],
    text: ["return (?:target|up to \\w+ target|all|each|any number of target)? ?(?:\\w+ )?(?:creature|permanent) cards? (?:with [^.]+ )?from (?:your|a|any|all) graveyards? (?:to|onto) the battlefield", "put (?:target|a|any number of|all)? ?(?:\\w+ )?creature cards? from (?:a|your|any|all) graveyards? onto the battlefield", "(?:creature|permanent|nonland|artifact|enchantment) cards? [^.]*from your graveyard (?:to|onto) the battlefield", "returns? all creature cards[^.]*to the battlefield", "creature cards? (?:exiled this way|put into [^.]*graveyards?)[^.]*(?:to|onto) the battlefield", "enchant creature card in a graveyard", "puts? all (?:creature )?cards (?:they|you) exiled this way onto the battlefield", "return enchanted creature card to the battlefield", "exiles all creature cards from their graveyard[^.]*then[^.]*onto the battlefield", "search your library for (?:a|up to \\w+) (?:creature )?cards?, put (?:it|that card|them|those cards) into your graveyard"],
    query: '(otag:reanimate or o:"from your graveyard to the battlefield" or o:"from a graveyard onto the battlefield")'
  },
  {
    key: "graveyard",
    label: "Graveyard",
    weakOtags: ["self-mill", "recursion"],
    keywords: ["Dredge", "Threshold", "Delirium"],
    // recasting itself (Flashback, Escape, Delve) isn't caring about the graveyard
    text: ["for each [^.]*cards? in your graveyard", "(?:seven|\\w+|\\d+) or more cards in your graveyard", "number of [^.]*cards? in your graveyard", "(?:cast|play) [^.]*from your graveyard", "exile [^.]*cards? from your graveyard:", "your graveyard (?:has|contains)", "(?<!\\b(?:player|opponent|opponents|they|who|controller) )\\bmills? " + xo + " cards?", "put the top [^.]* cards? of your library into your graveyard", "whenever [^.]*cards? (?:are|is) put into your graveyard", "leaves? your graveyard"],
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
    weakOtags: ["sacrifice-outlet"],
    text: ["sacrifice (?:a|another|one or more|x|an?) (?:other )?(?:nontoken )?(?:creatures?|artifacts?|permanents?)[^.]*:", "whenever you sacrifice", "you may sacrifice (?:a|another) (?:other )?(?:nontoken )?creature", "sacrifices? another creature", "as an additional cost to cast this spell, sacrifice an? (?:creature|artifact|permanent)", "\\bexploit\\b", "\\bcasualty\\b"],
    query: '(otag:sacrifice-outlet or o:"whenever you sacrifice")'
  },
  // Paid off when creatures die (Blood Artist, Grave Pact); Sacrifice is the outlets.
  {
    key: "aristocrats",
    label: "Aristocrats",
    weakOtags: ["death-trigger"],
    text: [
      "whenever (?:a|another|one or more) (?:other )?(?:nontoken )?creatures? (?:you control )?(?:dies|die)",
      "whenever a creature dies",
      "whenever [^.]*another creature (?:you control )?dies",
      "creature dying causes a triggered ability",
      "creatures? (?:you control )?(?:dies|die) this turn",
      "whenever [^.]* or another creature (?:you control )?dies",
      "whenever (?:a|another|one or more) (?:nontoken )?creatures? (?:an opponent controls|your opponents control|you don't control) (?:dies|die)"
    ],
    query: '(otag:death-trigger or o:"whenever another creature you control dies" or o:"whenever a creature you control dies" or o:"creature an opponent controls dies")'
  },
  {
    key: "tokens",
    label: "Tokens",
    otags: ["synergy-token", "token-doubler"],
    keywords: ["Populate", "Amass", "Myriad", "Fabricate", "Squad", "Incubate"],
    text: ["create (?:" + xo + "|a number of|that many|x)? ?[^.]*creature tokens?", "create [^.]*\\b(?:\\d+|x)/(?:\\d+|x)\\b[^.]*tokens?", "creature tokens? you control", "tokens? you control", "whenever (?:you create|one or more) [^.]*tokens?", "\\bpopulate\\b", "twice that many [^.]*tokens", "for each token", "tokens? would be created", "those tokens plus"],
    not: ["opponent creates"],
    query: '(otag:synergy-token or o:"create" o:"creature token")'
  },
  {
    key: "food",
    label: "Food",
    otags: ["synergy-food"],
    text: ["create[^.]*\\bfood\\b[^.]*tokens?", "\\bfoods? you control", "sacrifice an? food", "whenever you sacrifice (?:a|an)? ?food"],
    not: ["its controller creates", "opponent creates"],
    query: "(o:food)"
  },
  {
    key: "artifact-tokens",
    label: "Treasure & Clues",
    otags: ["synergy-treasure", "synergy-clue"],
    text: ["create[^.]*\\b(?:treasure|clue|blood|map|powerstone|gold|junk|incubator)\\b[^.]*tokens?", "\\b(?:treasures?|clues?) you control", "sacrifice an? (?:treasure|clue)", "whenever you sacrifice (?:a|an)? ?(?:treasure|clue|artifact)", "\\binvestigate\\b"],
    keywords: ["Investigate"],
    not: ["its controller creates", "opponent creates"],
    query: '(o:"create" (o:treasure or o:clue or o:food or o:blood or o:powerstone))'
  },
  {
    key: "counters",
    label: "+1/+1 Counters",
    otags: ["counter-doubler"],
    weakOtags: ["counters-matter"],
    keywords: ["Adapt", "Evolve", "Outlast", "Training", "Backup", "Bolster", "Support", "Modular", "Graft", "Riot"],
    repeat: ["\\+1/\\+1 counters?"],
    text: ["\\+1/\\+1 counters? would be put", "(?:one or more )?counters would be put on (?:a|each|that)", "(?:creatures?|permanents?) (?:you control )?with (?:a |one or more )?\\+1/\\+1 counters? on (?:it|them)", "enters? with (?:\\w+ )?(?:additional )?\\+1/\\+1 counters?", "for each \\+1/\\+1 counter", "\\+1/\\+1 counters? on (?:each|all)", "double the number of [^.]*counters?", "twice that many [^.]*counters", "counters? on each (?:other )?creature you control", "with (?:one or more |a )?counters on (?:it|them)", "would put one or more counters on"],
    not: ["loyalty counter", "lore counter"],
    query: '(otag:counters-matter or o:"+1/+1 counter")'
  },
  {
    key: "minus-counters",
    label: "-1/-1 Counters",
    keywords: ["Wither", "Persist"],
    text: ["-1/-1 counters?", "\\bwither\\b", "\\bpersist\\b"],
    query: '(o:"-1/-1 counter" or keyword:wither or keyword:persist)'
  },
  // Every kind of counter at once (Atraxa): +1/+1, loyalty, poison, charge.
  {
    key: "proliferate",
    label: "Proliferate",
    otags: ["synergy-proliferate"],
    keywords: ["Proliferate"],
    text: ["\\bproliferate\\b", "each kind of counter", "counters? of each kind", "double the number of each kind", "whenever you proliferate"],
    query: '(keyword:proliferate or o:proliferate or o:"each kind of counter")'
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
  // Pingers and small sweepers: keep killing little creatures and tokens (Tim pingers, Pestilence, -1/-1 to their whole board).
  {
    key: "pingers",
    label: "Pingers",
    otags: ["pinger"],
    repeat: ["deals? 1 damage to (?:any target|target creature|target (?:creature or )?player|another target)"],
    text: [
      "deals? 1 damage to each (?:other )?creature",
      "damage to each creature (?:your opponents control|you don't control|target (?:player|opponent) controls)",
      "creatures? (?:your opponents control|you don't control|target (?:player|opponent) controls) gets? -\\d/-\\d",
      "(?:each|all) (?:other )?creatures? gets? -1/-1",
      "-1/-1 counter on each creature (?:your opponents control|you don't control)"
    ],
    query: `(otag:pinger or o:"1 damage to each creature" or o:"opponents control get -1/-1" or o:"don't control get -1/-1")`
  },
  {
    key: "spells",
    label: "Spellslinger",
    weakOtags: ["synergy-instant", "synergy-sorcery"],
    keywords: ["Magecraft", "Prowess"],
    text: ["whenever you cast (?:or copy )?an instant or sorcery", "whenever you cast an? (?:instant|sorcery)", "instant (?:or|and) sorcery spells? (?:you cast )?costs?", "instant (?:and|or) sorcery cards? (?:in|from) your", "whenever you cast a noncreature spell", "noncreature spells? you cast", "\\bmagecraft\\b", "for each instant (?:and|or) sorcery", "(?:instant (?:or|and) sorcery|instant or sorcery) (?:cards? )?from your graveyard", "card that's an instant or sorcery"],
    query: '(otag:synergy-spellslinger or o:"whenever you cast an instant or sorcery" or keyword:magecraft)'
  },
  {
    key: "storm",
    label: "Storm",
    keywords: ["Storm"],
    text: ["\\bstorm\\b", "for each (?:other )?spell (?:you've )?cast (?:before it )?this turn", "number of (?:other )?spells (?:you've )?cast this turn", "copy it for each other", "spells? you've cast this turn", "(?:second|third|fourth|fifth) spell (?:you cast )?(?:each|this) turn"],
    query: `(keyword:storm or o:"spells cast this turn" or o:"spell you've cast this turn")`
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
    text: ["exile (?:up to (?:one|two|x) |any number of )?(?:another )?(?:target )?(?:non-?\\w+ )?(?:creatures?|permanents?|nonland permanents?|artifacts?) you (?:control|own)[^.]*,? then return (?:it|them|that card|those cards)", "exile [^.]* you control[^.]*\\. return (?:it|that card|those cards|them) to the battlefield"],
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
    key: "creature-spells",
    label: "Creature Spells",
    broad: !0,
    // most creature decks would trip it
    // Engines that pay off for casting creatures (Beast Whisperer, Guardian Project, Rhythm of the Wild), not one creature's own ETB.
    text: ["whenever you cast a (?:creature|nontoken creature) spell", "creature spells you (?:cast|control) (?:cost|can't be countered|have)", "whenever a (?:nontoken )?creature you control enters, if it wasn't cast", "creature spells? (?:you cast )?(?:have|gain) (?:flash|cascade|convoke)", "you may cast creature spells as though", "cast creature spells from", "whenever you cast your first creature spell"],
    repeat: ["\\bcreature spells?"],
    query: '(o:"whenever you cast a creature spell" or o:"creature spells you cast cost")'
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
    needsCost: !0,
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
  // Hurts everyone, you included or not (Nekusar, Sheoldred): punishing what opponents do.
  {
    key: "group-slug",
    label: "Group Slug",
    weakOtags: ["punisher"],
    text: ["whenever (?:an opponent|a player) draws a card, [^.]*(?:damage|loses? \\d+ life|loses? life)", "each player (?:loses|is dealt|takes) ", "deals? \\d+ damage to each player", "whenever (?:an opponent|a player) casts [^.]*(?:deals? \\d+ damage to that player|loses? \\d+ life)", "at the beginning of each player's upkeep, [^.]*(?:deals?|loses?)"],
    query: '(o:"each player loses" or o:"damage to each player" or (o:"opponent draws" o:damage))'
  },
  {
    key: "adventure",
    label: "Adventure & Foretell",
    text: ["\\badventure\\b", "adventure spells?", "adventurer cards?", "foretold", "(?:has|have|gains?) foretell", "whenever you foretell"],
    query: "(o:adventure or o:foretold)"
  },
  {
    key: "time-counters",
    label: "Time Counters",
    text: ["time counters?", "\\bvanishing\\b", "cards? with suspend", "suspended (?:card|spell)s?", "(?:has|have|gains?) suspend"],
    query: '(o:"time counter" or o:"with suspend" or keyword:vanishing)'
  },
  {
    key: "mana-value",
    label: "Odd & Even",
    text: ["\\b(?:odd|even) mana values?", "mana values? (?:is |are )?(?:odd|even)", "whenever you cast a spell with (?:mana value|an? (?:odd|even))", "spells? you cast with mana value [0-9x]+ or (?:greater|less)", "mana value equal to (?:the number|its|that)", "has (?:an )?(?:odd|even) mana value"],
    query: '(o:"odd mana value" or o:"even mana value" or o:"with mana value")'
  },
  {
    key: "fight",
    label: "Fight",
    text: ["\\bfights? (?:target|up to one target|another target|any number of)", "fights? (?:it|that creature|each other)", "whenever (?:a creature you control|it) fights", "fights? up to one"],
    query: '(o:fights or o:"fight")'
  },
  {
    key: "mutate",
    label: "Mutate",
    keywords: ["Mutate"],
    text: ["\\bmutates?\\b", "mutated creature", "whenever this creature mutates"],
    query: "(keyword:mutate or o:mutate)"
  },
  {
    key: "energy",
    label: "Energy",
    text: ["\\{e\\}", "energy counters?"],
    query: '(o:"{E}" or o:"energy counter")'
  },
  {
    key: "dungeon",
    label: "Dungeons",
    keywords: ["Venture into the dungeon"],
    text: ["venture into the dungeon", "completed? a dungeon", "the undercity", "room abilit"],
    query: "(o:venture or o:dungeon)"
  },
  {
    key: "party",
    label: "Party",
    keywords: ["Party"],
    text: ["\\bparty\\b", "cleric, rogue, warrior,? (?:and|or) wizard"],
    query: "(o:party)"
  },
  {
    key: "devotion",
    label: "Devotion",
    keywords: ["Devotion"],
    text: ["devotion to", "\\bdevotion\\b"],
    query: "(o:devotion)"
  },
  {
    key: "domain",
    label: "Domain",
    keywords: ["Domain"],
    text: ["\\bdomain\\b", "basic land types? among lands you control"],
    query: '(o:"basic land types among lands you control")'
  },
  {
    key: "snow",
    label: "Snow",
    types: "\\bSnow\\b",
    typeIf: "snow|\\{s\\}",
    text: ["\\bsnow (?:permanents?|lands?|creatures?|mana|sources?|artifacts?)", "\\{s\\}", "snow you control"],
    query: '(o:snow or o:"{S}")'
  },
  // A kicker card on its own isn't a kicker deck; payoffs for kicking are.
  {
    key: "kicker",
    label: "Kicker",
    text: ["kicked spells?", "whenever you cast a kicked", "kicker costs?", "multikicked", "spells? you cast (?:that )?(?:have|has) kicker"],
    query: '(o:"kicked spell" or o:"kicker cost")'
  },
  {
    key: "werewolves",
    label: "Day & Night",
    keywords: ["Daybound", "Nightbound"],
    text: ["\\b(?:day|night)bound\\b", "it becomes (?:day|night)", "if it's (?:day|night)", "werewolf", "transform (?:all|each|target|up to one target) (?:humans?|werewolf|werewolves)"],
    query: '(o:daybound or o:"becomes night" or t:werewolf)'
  },
  // Casting from the graveyard as a plan (giving flashback, payoffs), not a card's own flashback.
  {
    key: "flashback",
    label: "Flashback",
    text: ["(?:has|have|gains?|gain) flashback", "flashback costs?", "whenever you cast a spell from your graveyard", "(?:cast|play) (?:instant and sorcery|instant or sorcery) (?:spells|cards) from your graveyard", "cast (?:spells|cards) from your graveyard", "flashback cost equal"],
    query: '(o:"have flashback" or o:"gains flashback" or o:"cast a spell from your graveyard")'
  },
  {
    key: "untap",
    label: "Tap & Untap",
    keywords: ["Inspired"],
    text: ["untap (?:target|another target|all|each|up to (?:one|two|x) target) (?:creature|permanent|artifact|nonland permanent)s?", "whenever [^.]* becomes untapped", "\\binspired\\b", "whenever (?:a|another|one or more) (?:other )?creatures? you control becomes? tapped", "tap an untapped creature you control:", "untap (?:it|them) during each other player's untap step"],
    query: '(o:"untap target" or o:"becomes untapped" or o:"untap all")'
  },
  {
    key: "flash",
    label: "Flash",
    text: ["(?:spells|creature spells|cards|nonland cards|permanent spells) (?:as though they had|have) flash", "cast (?:spells|creature spells) as though they had flash", "whenever you cast a spell during an opponent's turn", "during (?:each|an) opponent's turn", "if it's not your turn"],
    query: `(o:"as though they had flash" or o:"during an opponent's turn")`
  },
  {
    key: "big-hand",
    label: "Big Hand",
    text: ["no maximum hand size", "for each card in your hand", "number of cards in your hand", "(?:seven|eight|five) or more cards in (?:your )?hand", "maximum hand size"],
    not: ["opponent's maximum hand size"],
    query: '(o:"no maximum hand size" or o:"cards in your hand")'
  },
  {
    key: "topdeck",
    label: "Top of Library",
    text: ["(?:play|cast) (?:[a-z]+ ){0,5}(?:spells?|lands?|cards?) (?:from|off) the top of your library", "look at the top card of your library (?:any time|at any time)", "play with the top card of your library revealed", "top card of your library revealed", "whenever you (?:cast|play) (?:[a-z]+ ){0,4}(?:spells?|lands?|cards?) from the top of your library"],
    query: '(o:"from the top of your library" or o:"top card of your library any time")'
  },
  {
    key: "exile-matters",
    label: "Exile Matters",
    text: ["whenever one or more (?:other )?cards are put into exile", "cards? you own in exile", "for each [^.]*card[^.]* (?:you own )?in exile", "number of cards (?:you own )?in exile", "cards? in exile with"],
    query: '(o:"put into exile" or o:"cards you own in exile")'
  },
  {
    key: "multicolor",
    label: "Multicolor",
    text: ["multicolored (?:spells?|creatures?|permanents?|cards?)", "whenever you cast a multicolored", "two or more colors", "for each color among", "each color of mana spent"],
    query: '(o:multicolored or o:"for each color")'
  },
  {
    key: "colorless",
    label: "Colorless",
    text: ["colorless (?:spells?|creatures?|permanents?|nonland|cards?)", "whenever you cast a colorless", "spend only colorless mana", "colorless mana (?:to|for)"],
    query: '(o:"colorless spell" or o:"colorless creature" or t:eldrazi)'
  },
  {
    key: "lone-attacker",
    label: "Lone Attacker",
    keywords: ["Exalted"],
    text: ["\\bexalted\\b", "attacks alone", "whenever a creature you control attacks alone"],
    query: '(keyword:exalted or o:"attacks alone")'
  },
  {
    key: "experience",
    label: "Experience Counters",
    text: ["experience counters?"],
    query: '(o:"experience counter")'
  },
  {
    key: "tribal",
    label: "Tribal",
    text: ["creature type of your choice", "the chosen (?:creature )?type", "chosen creature type", "share a creature type", "every creature type", "shares? (?:at least one|a) creature type", "creatures? of the chosen type", "each creature type"],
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
], yi = [
  "advisor",
  "ally",
  "angel",
  "ape",
  "assassin",
  "avatar",
  "bat",
  "bear",
  "beast",
  "bird",
  "cat",
  "cleric",
  "construct",
  "demon",
  "devil",
  "dinosaur",
  "djinn",
  "dog",
  "dragon",
  "drake",
  "dwarf",
  "eldrazi",
  "elemental",
  "elephant",
  "elf",
  "faerie",
  "fish",
  "fox",
  "frog",
  "fungus",
  "giant",
  "gnome",
  "goat",
  "goblin",
  "golem",
  "gorgon",
  "griffin",
  "horror",
  "human",
  "hydra",
  "illusion",
  "insect",
  "kavu",
  "kithkin",
  "knight",
  "kor",
  "kraken",
  "leviathan",
  "lizard",
  "merfolk",
  "minotaur",
  "monk",
  "mouse",
  "mutant",
  "myr",
  "naga",
  "ninja",
  "octopus",
  "ogre",
  "ooze",
  "orc",
  "otter",
  "pegasus",
  "phoenix",
  "phyrexian",
  "pilot",
  "pirate",
  "plant",
  "rabbit",
  "rat",
  "rebel",
  "rogue",
  "samurai",
  "saproling",
  "satyr",
  "scarecrow",
  "serpent",
  "shade",
  "shaman",
  "shapeshifter",
  "skeleton",
  "sliver",
  "snake",
  "soldier",
  "sphinx",
  "spider",
  "spirit",
  "squirrel",
  "thopter",
  "treefolk",
  "troll",
  "turtle",
  "unicorn",
  "vampire",
  "vedalken",
  "warlock",
  "warrior",
  "wall",
  "werewolf",
  "wizard",
  "wolf",
  "wurm",
  "zombie"
], er = [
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
], Pe = {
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
}, tr = mt.map((e) => ({
  def: e,
  text: (e.text || []).map((t) => new RegExp(t, "im")),
  not: (e.not || []).map((t) => new RegExp(t, "im")),
  repeat: (e.repeat || []).map((t) => new RegExp(t, "i")),
  types: e.types ? new RegExp(e.types, "i") : void 0,
  cost: e.cost ? new RegExp(e.cost, "i") : void 0,
  typeIf: e.typeIf ? new RegExp(e.typeIf, "im") : void 0,
  otags: new Set(e.otags || []),
  weak: new Set(e.weakOtags || []),
  kws: new Set((e.keywords || []).map((t) => t.toLowerCase()))
})), Nt = new Map(mt.map((e) => [e.key, e])), qt = /* @__PURE__ */ new Map(), Fa = /* @__PURE__ */ new Map(), bi = /* @__PURE__ */ new Set();
for (const e of tr) for (const t of e.otags) bi.add(t);
for (const e of tr) {
  for (const t of [...e.otags, ...e.weak]) qt.has(t) || qt.set(t, e.def.key);
  for (const t of e.kws) Fa.has(t) || Fa.set(t, e.def.key);
}
const nr = (e) => e.toLowerCase().trim().replace(/s matter$/, "").replace(/ matters?$/, "").replace(/s$/, ""), Oa = /* @__PURE__ */ new Map();
for (const e of mt) for (const t of [e.key, e.label]) {
  const n = nr(t);
  Oa.has(n) || Oa.set(n, e.key);
}
const wi = (e) => Oa.get(nr(e)), Yu = (e) => Nt.get(e), ar = (e) => Nt.has(e), In = (e) => {
  var t;
  return !!((t = Nt.get(e)) != null && t.broad);
}, nt = (e) => {
  var t;
  return ((t = Nt.get(e)) == null ? void 0 : t.label) ?? e;
}, rr = (e) => qt.has(e) && !bi.has(e), vi = () => [...qt.keys()];
function be(e) {
  const t = e.indexOf(":"), n = e.slice(0, t), a = e.slice(t + 1);
  if (n === "theme") return Nt.has(a) ? a : void 0;
  if (e === "body:big") return "big-creatures";
  if (n === "otag") return qt.get(a);
  if (n === "kw") return Fa.get(a);
}
const Hu = (e) => Cf(Ku(Ge(e))), Ku = (e) => e.split(`
`).filter((t) => {
  const n = /^[−-](\d+):/.exec(t.trim());
  return !(n && Number(n[1]) >= p.bracketMld.ignoreUltimatesFrom);
}).join(`
`), Qu = /\bwhenever\b|\bat the beginning of\b|^[^"]*:/i, So = /* @__PURE__ */ new WeakMap();
function ki(e) {
  const t = Je(e), n = So.get(e);
  if (n && n.v === t) return n;
  const a = Ju(e), r = { v: t, all: a, s: a.filter((o) => o.raw >= Pe.min) };
  return So.set(e, r), r;
}
const Xu = (e) => ki(e).all, zt = (e) => ki(e).s;
function Ju(e, t = !1) {
  if (e.isLand && !t) return [];
  const n = Hu(e), a = new Set(Ee(e)), r = new Set(e.keywords.map((i) => i.toLowerCase())), o = e.isMdfcLand ? e.typeLine.split(" // ")[0] : e.typeLine, s = [];
  return tr.forEach((i, l) => {
    const u = !!i.cost && i.cost.test(e.manaCost.split(" // ")[0]);
    if (i.def.needsCost && !u) return;
    let f = 0;
    const d = [], m = [...i.otags].find((y) => a.has(y));
    if (m)
      f += Pe.otag, d.push("otag:" + m);
    else {
      const y = [...i.weak].find((w) => a.has(w));
      y && (f += Pe.weakOtag, d.push("otag:" + y));
    }
    const h = [...i.kws].find((y) => r.has(y));
    if (h && (f += Pe.keyword, d.push("kw:" + h)), !i.not.some((y) => y.test(n))) {
      const y = i.text.filter((C) => C.test(n)).length, w = n.split(`
`), x = i.repeat.filter((C) => w.some(($) => C.test($) && Qu.test($))).length, b = !y && !x && i.repeat.some((C) => C.test(n));
      y + x ? (f += Pe.text + (y + x > 1 ? Pe.textMore : 0), d.push("text")) : b && (f += Pe.weakText, d.push("once"));
    }
    i.types && i.types.test(o) && (!i.typeIf || i.typeIf.test(n)) && (f += Pe.type, d.push("type")), u && (f += Pe.cost, d.push("cost")), f > 0 && s.push({ key: i.def.key, score: f - l * 1e-4, raw: f, why: d });
  }), s.sort((i, l) => l.score - i.score);
}
const Zu = (e) => Xu(e), ze = (e) => zt(e).map((t) => t.key);
function at(e, t = Pe.shown) {
  var r;
  const n = zt(e), a = ((r = n[0]) == null ? void 0 : r.score) || 0;
  return n.filter((o, s) => s < 2 || o.score >= a * Pe.thirdAt).slice(0, t).map((o) => o.key);
}
function gt(e, t) {
  return !t.startsWith("otag:") || !rr(t.slice(5)) ? !0 : ze(e).includes(be(t));
}
const Ft = /* @__PURE__ */ new Map(), xi = /* @__PURE__ */ new Map(), wn = /* @__PURE__ */ new Map();
function Dt(e, t) {
  const n = te(e);
  Pi(n), wn.has(n) || wn.set(n, /* @__PURE__ */ new Set());
  for (const a of t) wn.get(n).add(a);
}
const ef = /search (?:your|their|his or her) library for ([^.]*?)(?:,|\band\b|\bput\b|\breveal\b|\bthen\b|\.|$)/gim, tf = /\b(?:lands?|forests?|plains|islands?|swamps?|mountains?|deserts?|gates?|caves?)\b/i, nf = /\b(?:nonland|creature|artifact|enchantment|instant|sorcery|planeswalker|battle|permanent|equipment|aura|legendary|spell)s?\b|^(?:a|an|any|one|up to \w+) cards?\b/i;
function or(e) {
  const t = [...e.oracle.replace(/\([^)]*\)/g, "").matchAll(ef)].map((n) => n[1].trim());
  return t.length > 0 && t.every((n) => tf.test(n) && !nf.test(n.replace(/\b(?:land|basic land) cards?\b/gi, "land")));
}
const Mo = /* @__PURE__ */ new WeakMap();
function Ee(e) {
  const t = Mo.get(e), n = Je(e);
  if (t && t.v === n) return t.t;
  let a = [...wn.get(te(e.name)) || []];
  return a.includes("tutor") && or(e) && (a = [...new Set(a.map((r) => r === "tutor" ? "tutor-land" : r))]), Mo.set(e, { v: n, t: a }), a;
}
const af = p.roles.map((e) => ({ key: e.key, res: e.patterns.map((t) => new RegExp(t, "i")) }));
function Ge(e) {
  const t = e.oracle.split(`
//
`), n = e.typeLine.split(" // ");
  return t.length < 2 || e.isLand ? e.oracle : t.filter((a, r) => !/\bLand\b/.test(n[r] || "")).join(`
`) || t[0];
}
const Si = /\bwhenever\b|\bat the beginning of\b|^[^"]*:/i;
function rf(e, t) {
  return e.split(`
`).some((n) => t.some((a) => {
    const r = a.exec(n);
    return r ? !(/^draws? a card/i.test(r[0]) && !/draws? a card for each/i.test(n.slice(r.index))) || Si.test(n) : !1;
  }));
}
function Mi(e) {
  if (e.isLand) return [];
  const t = Ge(e).replace(/\([^)]*\)/g, "");
  return af.filter((n) => n.key === "draw" ? rf(t, n.res) : n.res.some((a) => a.test(t))).map((n) => n.key);
}
const Co = /* @__PURE__ */ new WeakMap(), Eo = /exile (?:up to \w+ )?(?:another )?(?:target )?(?:[\w-]+ )*?(?:creatures?|permanents?|artifacts?)[^.]*? you (?:control|own)[^.]*?(?:then return|return (?:it|them|that card|those cards) to the battlefield)|exile [^.]* you control\. (?:at the beginning of the next end step, )?return (?:it|that card|them|those cards) to the battlefield/i, of = /(?:destroy|exile|return) (?:target|each|all|up to \w+ target)? ?(?:\w+ )*?(?:creatures?|permanents?|artifacts?|enchantments?|planeswalkers?)(?! you control)(?! you own)[^.]*?(?:an opponent controls|you don't control|your opponents control|(?:to|in)to (?:its|their) owner's (?:hand|library))|destroy target|deals? \d+ damage to (?:any )?target/i, sf = /\bland cards?\b[^.]*\bgraveyard|play (?:lands?|land cards?) from your graveyard|graveyard[^.]*\bland cards?\b/i, lf = new RegExp("(?<!\\bland )\\b(?:(?:creature|artifact|enchantment|instant|sorcery|permanent|nonland|historic|legendary|planeswalker|target) )?cards?\\b(?! named)[^.]*?\\bfrom (?:your|a|any|their) graveyards?|(?:cast|play) (?!lands?\\b)[^.]*from your graveyard|return (?:it|this card) from your graveyard", "i"), cf = [
  /\b(?:destroy|exile|return)s?\s+(?:all|each)\b[^.]*?\b(?:creatures?|permanents?)\b(?!\s+cards?)/i,
  /\b(?:all|each)\b[^.]*?\bcreatures?\b[^.]*?\bgets?\s+[-−]/i,
  /\bcreatures (?:your opponents control|you don't control)\b[^.]*?\bgets?\s+[-−]/i,
  /\bdamage to each (?:other )?(?:[\w-]+ )?creature|\beach (?:other )?creature deals\b/i,
  /\bsacrifices? all\b[^.]*?\bcreatures?\b/i,
  /[-−]1\/[-−]1 counters? on each (?:other )?(?:[\w-]+ )?creature/i
  // Black Sun's Zenith
];
function uf(e) {
  const t = Ge(e).replace(/\([^)]*\)/g, "");
  return cf.some((n) => n.test(t)) ? !0 : /\boverload\b/i.test(e.oracle) && /\b(?:destroy|exile|return|damage to)\b[^.]*?\btarget (?:[\w-]+ )*?(?:creature|permanent)\b(?!\s+cards?)/i.test(t);
}
const ff = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }, Ro = /^(?:[\w-]+ )*?(?:[\w-]*cycling)\b(?! abilit)[^.:]*$/i, df = /\bdraws? (?:up to )?(?:(that many|an?|one|two|three|four|five|six|seven|eight|nine|ten|\d+|x|half(?: that many)?) )?(?:additional )?cards?\b([^.]*)/gi, hf = /\bexile the top (?:(two|three|four|five|six|seven|x|\d+) )?cards? of (?:your|their|each player's) librar(?:y|ies)[^.]*\.?[^.]*\byou may (?:play|cast)/gi, $o = /\bdiscards? (a|an|one|two|three|four|\d+) cards?/gi, En = (e) => ff[e.toLowerCase()] ?? (Number(e) || 1);
function pf(e) {
  let t = 0, n = !1;
  for (const a of e.matchAll(df)) {
    const r = (a[1] || "").toLowerCase();
    !r || r === "x" || r.startsWith("that many") || r.startsWith("half") || /^\s*(?:for each|equal to)/i.test(a[2] || "") || /^ equal/.test(a[2] || "") ? n = !0 : t += En(r);
  }
  for (const a of e.matchAll(hf))
    (a[1] || "").toLowerCase() === "x" ? n = !0 : t += a[1] ? En(a[1]) : 1;
  return { n: t, variable: n };
}
function mf(e) {
  const n = Ge(e).replace(/\([^)]*\)/g, "").split(`
`).map((i) => i.trim()).filter(Boolean), a = n.some((i) => Ro.test(i)), r = n.filter((i) => !Ro.test(i));
  let o = !1;
  const s = r.filter((i) => /additional cost/i.test(i)).reduce((i, l) => i + [...l.matchAll($o)].reduce((u, f) => u + En(f[1]), 0), 0);
  for (const i of r) {
    const { n: l, variable: u } = pf(i);
    if (!l && !u) continue;
    o = !0;
    let f = /additional cost/i.test(i) ? 0 : s;
    for (const m of i.matchAll($o)) f += En(m[1]);
    if (u) return !0;
    const d = l - f;
    if (d >= 2 || d >= 1 && Si.test(i)) return !0;
  }
  return o || a ? !1 : void 0;
}
const Lo = "(?:(?:artifacts?|enchantments?|planeswalkers?|battles?|lands?|tokens?),? (?:and |or )?)*", gf = [
  new RegExp(`\\b(?:destroy|exile)s? (?:all|each) (?:other )?${Lo}(?:creatures?|nonland permanents?|permanents?)(?:,? (?:and |or )?${Lo.slice(0, -1)})?(?: (?:your opponents control|you don't control|on the battlefield|target (?:player|opponent) controls))?(?=\\s*(?:[.,;]|and\\b|then\\b|$))`, "i"),
  /\b(?:all|each) (?:other )?creatures?(?: your opponents control| you don't control)? gets? [-−]x\/[-−]x\b/i,
  /\bput (?:x|that many) [-−]1\/[-−]1 counters on each (?:other )?creature\b(?! (?:with|that|without))/i,
  /\b(?:each player|each opponent|all players|your opponents) sacrifices? all (?:other )?(?:creatures|nonland permanents|permanents)(?: (?:they|you) control)?(?=\s*[.,;])/i
];
function Ci(e) {
  return uf(e) ? Ge(e).replace(/\([^)]*\)/g, "").split(`
`).some((n) => gf.some((a) => a.test(n))) : !1;
}
function yf(e, t) {
  const n = Ge(e).replace(/\([^)]*\)/g, "");
  return t.filter((r) => r === "tutor" ? !or(e) : r === "draw" ? mf(e) !== !1 : r === "removal" ? !(Eo.test(n) && !of.test(n.replace(Eo, ""))) : r === "recursion" ? !(sf.test(n) && !lf.test(n)) : !0);
}
function xe(e) {
  const t = Co.get(e), n = Je(e);
  if (t && t.v === n) return t.r;
  const a = Ft.get(te(e.name)), r = yf(e, a && a.size ? [...a] : Mi(e));
  return Co.set(e, { v: n, r }), r;
}
function Ei(e) {
  return e.split(`
`).filter((t) => {
    const n = /^[−-](\d+):/.exec(t.trim());
    return !(n && Number(n[1]) >= p.bracketMld.ignoreUltimatesFrom);
  }).join(`
`);
}
function bf(e) {
  const t = Ei(e.oracle);
  return p.bracketMld.confirm.some((n) => new RegExp(n, "i").test(t));
}
function Ri(e) {
  const t = new Set(xi.get(te(e.name)) || []), n = e.oracle;
  for (const [a, r] of Object.entries(p.bracketPatterns))
    r.some((o) => new RegExp(o, "i").test(a === "massLandDenial" ? Ei(n) : n)) && t.add(a);
  return t.has("massLandDenial") && !bf(e) && t.delete("massLandDenial"), [...t];
}
function Rn(e, t, n) {
  var r;
  const a = te(t);
  (r = e.get(a)) != null && r.has(n) || (Pi(a), e.has(a) || e.set(a, /* @__PURE__ */ new Set()), e.get(a).add(n));
}
function $i(e) {
  const t = p.roles.find((a) => a.key === e);
  if (!(t != null && t.otags.length)) return;
  const n = (t.excludeOtags || []).map((a) => ` -otag:${a}`).join("");
  return `(${t.otags.map((a) => `otag:${a}`).join(" or ")})${n}`;
}
function wf(e, t) {
  for (const n of e) {
    const a = Ft.get(te(n.name));
    if (!(a != null && a.has(t))) {
      if (!(a != null && a.size)) for (const r of Mi(n)) Rn(Ft, n.name, r);
      Rn(Ft, n.name, t);
    }
  }
}
async function vf(e, t = "f:commander", n) {
  const a = e === "all" ? "" : ` ${n ?? `id<=${Mn(e)}`}`, r = [], o = await Promise.all(p.roles.map((i) => Se(`${$i(i.key)}${a} ${t} -t:land`, p.roleIndexPages))), s = await Promise.all(Object.values(p.bracketOtags).map((i) => Se(`(${i.map((l) => `otag:${l}`).join(" or ")})${a} ${t}`, 1)));
  return p.roles.forEach((i, l) => {
    for (const u of o[l]) Rn(Ft, u.name, i.key);
    r.push(...o[l]);
  }), Object.keys(p.bracketOtags).forEach((i, l) => {
    for (const u of s[l]) Rn(xi, u.name, i);
  }), r;
}
function St(e, t) {
  const a = t.replace(/^sub:/, "").replace(/[^a-z-]/g, ""), r = new RegExp(`\\b(?:${a}(s|es)?${/f$/.test(a) ? `|${a.slice(0, -1)}ves` : ""})\\b`, "i"), o = e.name.split(" // ")[0];
  return r.test(e.oracle.split(o).join(""));
}
function Mt(e) {
  const t = ke(e), n = _a.get(e);
  return n.s || (n.s = t.filter((a) => !a.startsWith("mv:") && !kf.has(a) && (!a.startsWith("sub:") || St(e, a)))), n.s;
}
const kf = new Set(er.map((e) => "kw:" + e));
let Aa = 0;
const Li = () => Aa, Ti = /* @__PURE__ */ new Map();
let xf = 0;
function Pi(e) {
  Aa++, Ti.set(e, Aa);
}
const To = /* @__PURE__ */ new WeakMap();
function Je(e) {
  let t = To.get(e);
  return t === void 0 && (t = te(e.name), To.set(e, t)), Math.max(xf, Ti.get(t) ?? 0);
}
const _a = /* @__PURE__ */ new WeakMap();
function ke(e) {
  const t = _a.get(e), n = Je(e);
  if (t && t.v === n) return t.f;
  const a = Sf(e);
  return _a.set(e, { v: n, f: a }), a;
}
function Sf(e) {
  const t = [];
  for (const a of xe(e)) t.push("role:" + a);
  e.typeLine.split(" // ").forEach((a, r) => {
    const o = a.split(/\s+—\s+|\s+-\s+/);
    for (const s of (o[0] || "").split(" ")) s && s !== "Legendary" && s !== "Basic" && (r === 0 || s !== "Land") && t.push("type:" + s.toLowerCase());
    for (const s of (o[1] || "").split(" ")) s && t.push("sub:" + s.toLowerCase());
  }), t.push("mv:" + Math.min(6, Math.round(e.mv)));
  for (const a of e.keywords.slice(0, 6)) t.push("kw:" + a.toLowerCase());
  for (const a of ze(e)) t.push("theme:" + a);
  for (const a of Ee(e)) t.push("otag:" + a);
  return t;
}
const pa = "(?:player|opponent|creature|battle|permanent)s?", Mf = [
  [/\([^)]*\)/g, ""],
  // The card's own evergreen keywords ("Flying, vigilance") say nothing about what the deck does.
  [/^(?:(?:flying|haste|vigilance|trample|reach|defender|deathtouch|lifelink|menace|first strike|double strike|hexproof|indestructible|flash|ward(?: ?\{[^}]*\})*|protection from [a-z ]+)(?:, |$))+$/gim, ""],
  [/\bexcept by creatures with flying( (and|or) reach)?/gi, ""],
  // "you or a planeswalker you control" (attack restrictions, pillowfort)
  [/\byou(?:,| or|, or) (?:an? |one or more )?planeswalkers? you control\b/gi, "you"],
  // "player or planeswalker", "creature, player, or planeswalker", "planeswalker or player"
  [new RegExp(`\\b${pa}(?:,? (?:or|and) |, )(?:${pa}(?:,? (?:or|and) |, ))*planeswalkers?\\b`, "gi"), "player"],
  [new RegExp(`\\bplaneswalkers?(?:,? (?:or|and) |, )${pa}\\b`, "gi"), "player"],
  // Removal / counter clauses that don't target your own stuff
  [/\b(?:destroy|exile|counter)s? (?:up to (?:one|two|three|x|\d+) )?(?:another )?(?:target|all|each|any number of target)\b(?![^.;\n]*\b(?:you (?:control|own)|onto the battlefield)\b)[^.;\n]*/gi, "remove"]
];
function Cf(e) {
  let t = e;
  for (const [n, a] of Mf) t = t.replace(n, a);
  return t;
}
const Po = 175;
function ma(e) {
  const t = e.edhrecRank ? Math.max(0, 1 - Math.log10(e.edhrecRank) / 4.5) : 0;
  return { name: e.name, signals: { "scryfall.popularity": t }, reasons: [] };
}
const Ef = {
  id: "scryfall",
  label: "Scryfall",
  async gather(e) {
    return (await vf(e.identity, Le(e.deck), Fe(e.identity, e.deck))).filter((n) => !n.isLand).map(ma);
  },
  async more(e, t) {
    const n = `${Fe(e.identity, e.deck)} ${Le(e.deck)} -t:land${Be(e.deck.companion)}`;
    return (await Se(n, t + 1)).slice(t * Po).map(ma);
  },
  async moreOf(e, t, n) {
    const a = t.kind === "type" ? `t:${t.type.toLowerCase()}` : $i(t.role);
    if (!a) return [];
    const r = `${a} ${Fe(e.identity, e.deck)} ${Le(e.deck)} -t:land${Be(e.deck.companion)}`, o = await Se(r, n + 1);
    return t.kind === "role" && wf(o, t.role), o.slice(n * Po).map(ma);
  }
};
function sr(e) {
  return e.filter((t) => t.legal !== !1 && !t.templates && t.cards.length >= 2 && t.cards.length <= p.combos.maxCards && (!p.combos.infiniteOnly || t.produces.some((n) => /infinite/i.test(n))));
}
const ir = (e) => e.comboMode ?? p.combos.default;
function lr(e, t) {
  const n = /* @__PURE__ */ new Set([...t.commanders, ...t.cards.filter((r) => r.board === "main").map((r) => r.name)]), a = /* @__PURE__ */ new Map();
  for (const r of sr(e)) {
    const o = r.cards.filter((s) => !n.has(s));
    o.length === 1 && a.set(o[0], [...a.get(o[0]) || [], r]);
  }
  return a;
}
const ga = "https://backend.commanderspellbook.com/find-my-combos", ya = (e) => typeof e == "string" ? e.split(/\n+/).map((t) => t.trim()).filter(Boolean) : [];
let Fo = "", Oo = { included: [], almost: [] };
async function Rf(e, t, n) {
  var f, d;
  const a = e.join("|") + "#" + [...t].sort().join("|");
  if (a === Fo) return Oo;
  const r = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ commanders: e.map((m) => ({ card: m })), main: t.map((m) => ({ card: m })) })
  }, o = Xs(ga, n);
  let s = o !== ga ? await so(o, r) : null;
  s || (s = await so(ga, r));
  const i = (m) => {
    var h;
    return {
      cards: (m.uses || []).map((y) => {
        var w;
        return (w = y.card) == null ? void 0 : w.name;
      }).filter(Boolean),
      images: (m.uses || []).filter((y) => {
        var w;
        return (w = y.card) == null ? void 0 : w.name;
      }).map((y) => y.card.imageUriFrontNormal || y.card.imageUriFrontSmall || void 0),
      id: m.id != null ? String(m.id) : void 0,
      prereqs: [...ya(m.easyPrerequisites), ...ya(m.notablePrerequisites)],
      steps: ya(m.description),
      mana: typeof m.manaNeeded == "string" && m.manaNeeded.trim() ? m.manaNeeded.trim() : void 0,
      produces: (m.produces || []).map((y) => {
        var w;
        return ((w = y.feature) == null ? void 0 : w.name) || y.name;
      }).filter(Boolean),
      templates: (m.requires || []).reduce((y, w) => y + (w.quantity || 1), 0),
      popularity: typeof m.popularity == "number" ? m.popularity : void 0,
      legal: ((h = m.legalities) == null ? void 0 : h.commander) !== !1
    };
  }, l = (m, h) => (h.popularity ?? 0) - (m.popularity ?? 0), u = {
    included: (((f = s == null ? void 0 : s.results) == null ? void 0 : f.included) || []).map(i).sort(l),
    almost: (((d = s == null ? void 0 : s.results) == null ? void 0 : d.almostIncluded) || []).map(i).sort(l),
    available: !!(s != null && s.results)
  };
  return u.available && (Fo = a, Oo = u), u;
}
async function Ao(e) {
  if (ir(e.deck) !== "seek") return [];
  const t = e.deck.cards.filter((a) => a.board === "main").map((a) => a.name);
  if (!t.length) return [];
  const { almost: n } = await Rf(e.deck.commanders, t, e.settings.corsProxy);
  return [...lr(n, e.deck).keys()].map((a) => ({ name: a, signals: { "spellbook.combo": 1 }, reasons: [] }));
}
const $f = {
  id: "spellbook",
  label: "Commander Spellbook",
  gather: Ao,
  refresh: Ao
}, Lf = {
  id: "userDecks",
  label: "Your decks",
  async gather(e) {
    const t = /* @__PURE__ */ new Map();
    for (const [n, a] of Object.entries(e.baseline.cardFrequency))
      t.set(n, {
        name: n,
        signals: { "userDecks.frequency": a },
        reasons: [`In ${Math.round(a * e.baseline.deckCount)} of your ${e.baseline.deckCount} favorite decks`]
      });
    for (const [n, a] of Object.entries(e.settings.pickCounts)) {
      const r = t.get(n) || { name: n, signals: {}, reasons: [] };
      r.signals["history.picked"] = Math.min(1, a / 3), r.reasons.push(`You picked it in ${a} other deck${a > 1 ? "s" : ""}`), t.set(n, r);
    }
    return [...t.values()];
  }
}, He = (e) => e.kind === "swipe" && !!e.branch && e.dir === "left";
function Tf(e, t) {
  const n = e.lean;
  return !n || !n.names.includes(t) ? 0 : Math.max(0, 1 - ((e.swipeCount ?? 0) - n.at) / p.branch.leanSwipes);
}
const _o = /* @__PURE__ */ new Map();
function Gt(e) {
  if (!e.isLand && !e.isMdfcLand) return;
  const t = e.name + "|" + e.oracle;
  let n = _o.get(t);
  return n || _o.set(t, n = Pf(e)), n;
}
function Pf(e) {
  const t = e.oracle.split(/\n\/\/\n/);
  let n = e.isMdfcLand ? t[t.length - 1] : t[0];
  for (const s of e.name.split(" // ")) s && (n = n.split(s).join("~"));
  const a = n.split(new RegExp("(?<=\\.)\\s+|\\n"));
  let r = !1, o = !1;
  for (const s of a)
    /(?:^|\s)(?:~|this land|it) enters(?: the battlefield)? tapped\b/i.test(s) && (/\bunless\b/i.test(s) || /^\s*if\b/i.test(s) ? o = !0 : r = !0);
  return r && /\byou may (?:pay|reveal)\b[^.]*\.\s*if you don't/i.test(n) && (r = !1, o = !0), r ? "tapped" : o ? "maybe" : "untapped";
}
function Ff(e) {
  const t = p.lands.untapped;
  let n = 0;
  for (const a of e.cards) {
    if (a.board !== "main") continue;
    const r = B(a.name), o = r && Gt(r);
    !o || o === "untapped" || (n += a.qty * (o === "tapped" ? 1 : t.maybeCounts) * (r.isMdfcLand ? p.lands.mdfcLandValue : 1));
  }
  return n;
}
function qa(e) {
  const t = p.lands.untapped;
  return t.on ? Math.max(0, Math.min(1, (e - t.startAt) / Math.max(1e-9, t.fullAt - t.startAt))) : 0;
}
function Fi(e) {
  const t = Gt(e);
  return t ? t === "untapped" ? 1 : t === "tapped" ? -1 : 1 - 2 * p.lands.untapped.maybeCounts : 0;
}
const Da = /* @__PURE__ */ new Set(["a", "an", "the", "of", "to", "and", "or", "you", "your", "it", "its", "that", "this", "is", "are", "on", "in", "for", "with", "from", "at", "as", "be", "if", "may", "each", "until", "end", "turn", "card", "cards", "control", "target", "~", "#"]);
function Oi(e) {
  let t = e.oracle.replace(/\([^)]*\)/g, " ");
  for (const n of e.name.split(" // ")) t = t.split(n).join("~");
  return t.replace(/\b(this (creature|artifact|enchantment|card|saga))\b/gi, "~");
}
function Ai(e) {
  return e.replace(/\{[^}]+\}/g, " ").replace(/[+-]?\d+\/[+-]?\d+|\b\d+\b|\bx\b/gi, "#").toLowerCase().replace(/[^a-z#~'\s/-]/g, " ").replace(/\s+/g, " ").trim();
}
function Of(e) {
  return Ai(Oi(e));
}
function Af(e, t = 3) {
  const n = e.split(" ").filter(Boolean), a = /* @__PURE__ */ new Set();
  for (let r = 0; r + t <= n.length; r++) {
    const o = n.slice(r, r + t);
    o.filter((s) => !Da.has(s)).length >= 1 && a.add(o.join(" "));
  }
  return a;
}
const qo = /* @__PURE__ */ new Map();
function Do(e) {
  const t = e.name + "#" + Ee(e).length, n = qo.get(t);
  if (n) return n;
  const a = {
    name: e.name,
    features: new Set(Mt(e)),
    phrases: Af(Of(e))
  };
  return qo.set(t, a), a;
}
function _f(e, t) {
  if (!e.size || !t.size) return 0;
  let n = 0;
  for (const a of e) t.has(a) && n++;
  return n / (e.size + t.size - n);
}
function qf(e, t) {
  const n = Do(e), a = Do(t), r = _f(n.features, a.features);
  let o = 0;
  for (const y of n.phrases) a.phrases.has(y) && o++;
  const s = n.phrases.size && a.phrases.size ? Math.min(1, o / Math.min(n.phrases.size, a.phrases.size) * 1.5) : 0, i = p.lookingFor, l = Math.min(1, i.featureShare * r + i.phraseShare * s), u = Ee(t);
  if (!u.length) return l;
  const f = new Set(Ee(e)), d = (y) => rr(y) ? i.weakOtagWeight : 1, h = u.filter((y) => f.has(y)).reduce((y, w) => y + d(w), 0) / Math.max(i.otagMinWeight, u.reduce((y, w) => y + d(w), 0));
  return Math.min(1, i.otagShare * Math.min(1, h * 2) + (1 - i.otagShare) * l);
}
const Wo = /* @__PURE__ */ new WeakMap();
function Df(e, t) {
  const n = Li();
  let a = Wo.get(e);
  (!a || a.v !== n) && Wo.set(e, a = { v: n, m: /* @__PURE__ */ new Map() });
  const r = a.m;
  let o = r.get(t);
  return o === void 0 && r.set(t, o = qf(e, t)), o;
}
function Wf(e, t) {
  let n = 0, a;
  for (const r of t) {
    if (r.name === e.name) continue;
    const o = Df(e, r);
    o > n && (n = o, a = r);
  }
  return { value: n, target: a };
}
function Bf(e, t = 3) {
  const n = Oi(e).split(/[.;:\n•—]|\/\/|, then |\bwhenever\b|\bwhen\b|\bif you do\b/i).map(Ai).map((a) => a.replace(/^(~ )?(enters|attacks)( the battlefield)?\s*,?\s*/, "").replace(/^[\s,]+|[\s,]+$/g, "")).filter((a) => a.split(" ").length >= 3 && a.split(" ").length <= 16 && !/^(i|ii|iii|iv)( |$)/.test(a));
  return [...new Set(n)].slice(0, t);
}
function jf(e) {
  const t = e.split(" ").filter((r) => !["~", "#"].includes(r));
  let n = null, a = 0;
  for (let r = 3; r >= 2; r--)
    for (let o = 0; o + r <= t.length; o++) {
      const s = t.slice(o, o + r), i = s.filter((l) => !Da.has(l)).length + r * 0.1;
      i > a && s.filter((l) => !Da.has(l)).length >= 2 && (n = s, a = i);
    }
  return n ? `o:"${n.join(" ")}"` : null;
}
const If = { need: 0, top: 0, x: 0, extraRamp: 0 }, ba = (e) => /\{X\}/.test(e.manaCost.split(" // ")[0] || ""), Bo = (e) => Math.max(0, Math.min(1, e));
function Nf(e, t = []) {
  const n = p.bigMana, a = e.filter((f) => !xe(f).includes("ramp"));
  if (a.length < n.minSpells) return If;
  const r = a.reduce((f, d) => f + d.mv, 0) / a.length, o = a.filter((f) => f.mv >= n.topMv).length, s = a.filter((f) => ba(f) && f.mv < n.topMv).length, i = (o + n.xWeight * s) / a.length, l = Math.max((r - n.avgFrom) / (n.avgFull - n.avgFrom), (i - n.shareFrom) / (n.shareFull - n.shareFrom)), u = Bo(Bo(l) + (t.some(ba) ? n.commanderX : 0));
  return { need: u, top: o, x: a.filter(ba).length, extraRamp: Math.round(u * n.extraRamp) };
}
const zf = [
  /add (?:two|three|four|five|x|that much|an amount of)\b[^.]*mana/i,
  /add (?:\{[WUBRGC]\}){2,}/i,
  // Thran Dynamo, Sol Ring, Gilded Lotus-style symbols
  /add [^.]*\bfor each\b/i,
  // Gaea's Cradle, Cabal Coffers, Nykthos
  /(?:adds?|produces?) (?:an )?additional\b[^.]*mana/i,
  // Mana Reflection, Zendikar Resurgent, Heartbeat of Spring
  /tapped for mana, (?:its controller )?adds? (?:an )?additional/i,
  /twice as much (?:of that )?mana|double the amount of mana/i,
  /untap all lands you control/i,
  /search your library for (?:up to )?(?:two|three|x|that many)\b[^.]*lands?[^.]*put them onto the battlefield/i,
  // Explosive Vegetation, Skyshroud Claim (not Cultivate)
  /put (?:two|three|x|any number of) [^.]*land cards? [^.]*onto the battlefield/i
], Gf = [
  /search your library for [^.]*\blands?\b[^.]*onto the battlefield/i,
  /put (?:a|an|that|up to one) [^.]*land card[^.]*onto the battlefield/i,
  /play (?:an|two|\w+) additional lands?/i,
  /you may put a land card from your hand onto the battlefield/i
];
function Uf(e) {
  if (e.isLand || !xe(e).includes("ramp")) return "other";
  const t = e.oracle.replace(/\([^)]*\)/g, "").split(`
`).filter((r) => !/^\{\d+\}, \{T\}:/.test(r)).join(`
`), n = Ee(e);
  return /\b(?:Instant|Sorcery)\b/.test(e.typeLine) && !/search your library/i.test(t) ? "small" : zf.some((r) => r.test(t)) || n.some((r) => r === "mana-doubler" || r === "mana-doubling") ? "big" : Gf.some((r) => r.test(t)) || n.some((r) => r === "land-ramp" || r === "extra-land") ? "land" : "small";
}
function Vf(e, t) {
  if (t.need <= 0) return 0;
  const n = p.bigMana, a = Uf(e);
  return a === "big" ? t.need : a === "land" ? t.need * n.landShare : a === "small" ? t.need * n.smallPenalty : 0;
}
function Yf(e) {
  const t = [];
  return e.top && t.push(`${e.top} spell${e.top === 1 ? "" : "s"} at ${p.bigMana.topMv}+ mana`), e.x && t.push(`${e.x} X spell${e.x === 1 ? "" : "s"}`), t.join(" and ") || "a high curve";
}
const cr = () => p.reliability;
function ur(e) {
  return Ge(e).replace(/\([^)]*\)/g, "").split(`
`).map((t) => t.trim().replace(/^(?:[A-Z][\w',’ -]*|[IVX, ]+) — /, "").replace(/^• /, "")).filter(Boolean);
}
const Hf = (e) => /^(?:whenever|when|at)\b/i.test(e) ? e.split(",")[0] : "", Kf = /\blands?\b[^,]*\b(?:an opponent|opponents?)\b|\bopponents?\b[^,]*\blands?\b/i, Qf = /\bcontrols? more (?:lands|creatures|artifacts)\b[^.]*\bthan you\b|\bmore cards in (?:hand|their hand) than you\b/i;
function fr(e) {
  const t = Hf(e);
  return Qf.test(e) || !!t && Kf.test(t);
}
const Xf = /(?:^|")\s*([^:"]*\{T\}[^:"]*):\s*add\b/i, Jf = /^[+−-]?\d+:\s*add\b/i, Zf = /search your library for [^.]*onto the battlefield/i, ed = /tapped for mana, [^.]*adds? (?:an )?additional|twice as much (?:of that )?mana|double the amount of mana|adds? (?:one )?additional (?:mana|\{)/i, td = /^(?:whenever|at the beginning of)\b/i, wa = /\badd\b|\bcreate\b[^.]*\btreasure\b/i, nd = ["mana-rock", "mana-dork", "mana-doubler", "mana-doubling"];
function ad(e) {
  const t = /\b(?:Instant|Sorcery)\b/.test(e.typeLine), n = ur(e);
  let a = !1;
  for (const o of n) {
    const s = fr(o);
    if (Zf.test(o)) {
      if (a = !0, !s) return !0;
      continue;
    }
    if (t) {
      wa.test(o) && (a = !0);
      continue;
    }
    const i = Xf.exec(o);
    if (i) {
      if (a = !0, !/sacrifice/i.test(i[1]) && !s) return !0;
      continue;
    }
    if (Jf.test(o) || ed.test(o)) return !0;
    if (td.test(o) && wa.test(o)) {
      if (a = !0, !s) return !0;
      continue;
    }
    (wa.test(o) || /additional lands?|land card from your hand|costs? \{\d+\} less|cost \{\d+\} less/i.test(o)) && (a = !0);
  }
  if (a) return !1;
  const r = Ee(e);
  return nd.some((o) => r.includes(o)) || !r.some((o) => ["extra-land", "ritual", "cost-reducer"].includes(o));
}
const rd = /\b(?:destroy|exile|return)s? (?:up to (?:one|\w+) )?(?:other |another )?target\b|\bdeals? (?:\d+|x) damage to (?:any |up to \w+ )?(?:other |another )?target\b|\btarget (?:player|opponent) sacrifices\b|\btarget [^.]*\bgets? [-−](?:\d+|x)\/[-−]|\bfights?\b|\bdeals damage equal to its power to\b/i, od = /\btarget ([^.;:]*)/i, sd = /\b(?:attacking|blocking|tapped)\b|\bwith (?:flying|power|toughness|mana value|converted mana cost)\b|\b(?:power|toughness|mana value|converted mana cost) \d+ or (?:less|greater)\b|\bthat (?:dealt|attacked|blocked)\b/i, id = /^(?:artifact|enchantment|planeswalker|land|aura|equipment|vehicle|battle|token)s?\b(?!,? (?:or|and)\b|,)/i, ld = /\bif you (?:control|have|cast|attacked|gained)\b|\bonly if\b/i;
function cd(e) {
  var n;
  let t = !1;
  for (const a of ur(e)) {
    if (!rd.test(a) || (t = !0, fr(a) || ld.test(a)) || /\bfights?\b|\bdeals damage equal to its power to\b/i.test(a)) continue;
    const r = /\bdeals? (\d+) damage\b|\bgets? [-−](\d+)\/[-−]/i.exec(a);
    if (r && Number(r[1] || r[2]) < cr().fixedFrom) continue;
    const o = (((n = od.exec(a)) == null ? void 0 : n[1]) || "").replace(/^(?:non\w+ )+/i, "");
    if (!(sd.test(o) || id.test(o)))
      return !0;
  }
  return !t;
}
const ud = /\bdraws? (?:up to )?(?:\w+ )?(?:additional )?cards?\b|\bexile the top [^.]*\byou may (?:play|cast)/i;
function fd(e) {
  let t = !1;
  for (const n of ur(e))
    if (!(!ud.test(n) || /cycling\b/i.test(n)) && (t = !0, !fr(n)))
      return !0;
  return !t;
}
const jo = { ramp: ad, removal: cd, draw: fd }, Io = /* @__PURE__ */ new WeakMap();
function dr(e) {
  const t = xe(e), n = Io.get(e);
  if (n && n.roles === t) return n.out;
  const a = e.isLand ? [] : cr().roles.filter((r) => t.includes(r) && jo[r] && !jo[r](e));
  return Io.set(e, { roles: t, out: a }), a;
}
const _i = (e, t) => dr(e).includes(t), hr = (e, t) => _i(e, t) ? cr().conditional : 1;
function dd(e) {
  return e.cards.filter((t) => t.board === "main").map((t) => ({ card: B(t.name), qty: t.qty })).filter((t) => t.card);
}
function Ut(e) {
  const t = e.vision, n = [...(t == null ? void 0 : t.goalFeatures) || [], ...(t == null ? void 0 : t.features) || [], ...(t == null ? void 0 : t.starred) || []], a = new Set((t == null ? void 0 : t.goalAvoid) || []);
  return n.some((r) => p.balance.controlFeatures.includes(r) && !a.has(r));
}
function De(e) {
  var G;
  const t = dd(e), n = Object.fromEntries(p.roles.map((_) => [_.key, 0])), a = Array(7).fill(0), r = { W: 0, U: 0, B: 0, R: 0, G: 0 }, o = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  let s = 0, i = 0, l = 0, u = 0, f = 0;
  const d = [], m = {}, h = [], y = [], w = [], x = [], b = [], C = [], $ = [...t, ...e.commanders.map((_) => ({ card: B(_), qty: 1 })).filter((_) => _.card)], S = e.budgetSkipCommander ? new Set(e.commanders) : null;
  for (const { card: _, qty: I } of $) {
    S != null && S.has(_.name) || (l += (oi(_) ? 0 : uu(e, _) || 0) * I), _.gameChanger && y.push(_.name), _.gameChanger && Dn(_.name) && h.push(_.name);
    const H = Ri(_);
    if (H.includes("massLandDenial") && w.push(_.name), H.includes("extraTurn") && x.push(_.name), xe(_).includes("tutor") && b.push(_.name), _.isLand) {
      s += I;
      for (const q of bn(_, e)) q in o && (o[q] += I);
      continue;
    }
    if (_.isMdfcLand) {
      i += I;
      for (const q of bn(_, e)) q in o && (o[q] += I * p.lands.mdfcLandValue);
    } else if (_.producedMana.length && xe(_).includes("ramp"))
      for (const q of bn(_, e)) q in o && (o[q] += I * p.analytics.rockSourceValue);
    if (!e.commanders.includes(_.name)) {
      d.push(_), f += I, u += _.mv * I, a[Math.min(6, Math.round(_.mv))] += I;
      for (const q of xe(_)) q in n && (n[q] += I * hr(_, q));
      for (const q of dr(_)) (m[q] || (m[q] = [])).push(_.name);
      Ci(_) && C.push(_.name);
      for (const q of _.manaCost.match(/\{[^}]+\}/g) || [])
        for (const pe of "WUBRG") q.includes(pe) && (r[pe] += I);
    }
  }
  const R = Ut(e) && e.commanders.some((_) => {
    var I;
    return (I = B(_)) == null ? void 0 : I.identity.includes("U");
  }), F = p.balance.counterAsRemoval, O = ((G = p.roles.find((_) => _.key === "counter")) == null ? void 0 : G.target) ?? 2, D = R ? Math.min(F.cap, Math.max(0, n.counter - O) * F.each) : 0;
  return n.removal += D, {
    size: t.reduce((_, I) => _ + I.qty, 0) + e.commanders.length,
    noMaxSize: Nu(e) || void 0,
    nonland: d,
    roles: n,
    removalFromCounters: D,
    curve: a,
    realLands: s,
    mdfcs: i,
    tappedLands: Ff(e),
    lands: s + i * p.lands.mdfcLandValue,
    pickedLands: e.landTarget,
    pips: r,
    sources: o,
    price: l,
    avgMv: f ? u / f : 0,
    gameChangers: y,
    fastManaGameChangers: h,
    massLandDenial: w,
    extraTurns: x,
    tutors: b,
    cleanWipes: C,
    conditional: m,
    bigMana: Nf(d, e.commanders.map((_) => B(_)).filter((_) => !!_))
  };
}
function pr(e) {
  return (e == null ? void 0 : e.pickedLands) ?? hd(e);
}
function hd(e) {
  const t = p.lands;
  return !e || e.nonland.length < t.lowCurveMinSpells || e.avgMv >= t.lowCurveBelow ? t.target : Math.max(t.minTarget, t.target - Math.ceil((t.lowCurveBelow - e.avgMv) / t.lowCurveStep - 1e-9));
}
function pd(e, t) {
  var a;
  if (!t) return !0;
  const n = (a = p.roles.find((r) => r.key === e)) == null ? void 0 : a.colors;
  return !n || n.some((r) => t.includes(r));
}
function Nn(e, t, n) {
  var r;
  const a = {};
  for (const o of p.roles) a[o.key] = pd(o.key, n) ? e.deckCount ? e.roles[o.key] ?? o.target : o.target : 0;
  return a.ramp && ((r = t == null ? void 0 : t.bigMana) != null && r.extraRamp) && (a.ramp += t.bigMana.extraRamp), {
    roles: a,
    curve: e.deckCount ? e.curve : p.defaults.curve,
    lands: pr(t)
  };
}
function qi(e, t) {
  return !!e.cleanWipes && t > 0 && e.cleanWipes.length < p.wipes.unconditionalMin;
}
function Di(e, t, n) {
  if (e.format === "pauper") return { within: !0, problems: [] };
  const a = p.brackets[e.bracket], r = [];
  t.gameChangers.length > a.gameChangers && r.push(`${t.gameChangers.length} Game Changers (limit ${a.gameChangers})`), t.fastManaGameChangers.length > a.fastManaGameChangers && r.push(`${t.fastManaGameChangers.length} fast-mana Game Changers (limit ${a.fastManaGameChangers})`), !a.massLandDenial && t.massLandDenial.length && r.push(`Mass land denial: ${t.massLandDenial.join(", ")}`), t.extraTurns.length > a.extraTurns && r.push(`${t.extraTurns.length} extra-turn cards`), t.tutors.length > a.tutors && r.push(`${t.tutors.length} tutors (limit ${a.tutors})`);
  const o = sr(n).filter((s) => s.cards.length === 2);
  return !a.twoCardCombos && o.length && r.push(`Two-card combo: ${o[0].cards.join(" + ")}`), { within: r.length === 0, problems: r };
}
function Wi(e, t, n, a, r) {
  if (!a.within || t.format === "pauper") return [];
  const o = p.brackets[t.bracket], s = [];
  e.gameChanger && n.gameChangers.length + 1 > o.gameChangers ? s.push("Game Changer") : e.gameChanger && Dn(e.name) && n.fastManaGameChangers.length + 1 > o.fastManaGameChangers && s.push("Fast-mana Game Changer");
  const i = Ri(e);
  return i.includes("massLandDenial") && !o.massLandDenial && s.push("Mass land denial"), i.includes("extraTurn") && n.extraTurns.length + 1 > o.extraTurns && s.push("Extra turns"), xe(e).includes("tutor") && n.tutors.length + 1 > o.tutors && s.push("Tutor limit"), !o.twoCardCombos && sr(r).some((l) => l.cards.length === 2 && l.cards.includes(e.name)) && s.push("Two-card combo"), s;
}
const md = /\bthis spell costs [^.\n]*less to cast|rather than pay this spell's mana cost|\bwithout paying this spell's mana cost/i, Bi = ["cycling", "channel", "bloodrush", "reinforce"], mr = "cheaper-than-mv", gd = ["evoke", "affinity", "convoke", "emerge", "delve", "improvise", "dash", "blitz", "undaunted", "surge", "prowl", "spectacle", "offering", "prototype"], ji = (e) => e.typeLine.split(" // ")[0], No = (e) => /\bCreature\b/.test(ji(e)) && e.mv <= p.goal.bodies.smallMv && (Number(e.power) || 0) <= p.goal.bodies.smallPower, zo = ["flying", "shadow", "horsemanship", "fear", "intimidate", "skulk", "menace"], Lt = (e) => e.oracle.replace(/\([^)]*\)/g, ""), Ii = (e) => Lt(e).split(e.name.split(" // ")[0]).join("~").split(e.name.split(",")[0]).join("~"), Go = /whenever (?:an opponent|a player|each player|that player)[^.,]*\bdraws?\b[^.]*\./gi, yd = /(?:^|\n|\. )(?:[^.\n]*, )?(?:this creature|~)[^.\n]* can't be blocked/i, Ke = {
  "body:small": { label: "small creatures", test: No, query: () => `(t:creature mv<=${p.goal.bodies.smallMv} pow<=${p.goal.bodies.smallPower})` },
  "body:sneaky": {
    label: "small evasive creatures",
    test: (e) => No(e) && (e.keywords.some((t) => zo.includes(t.toLowerCase())) || yd.test(Ii(e))),
    query: () => `(t:creature mv<=${p.goal.bodies.smallMv} pow<=${p.goal.bodies.smallPower} (${zo.map((e) => `keyword:${e}`).join(" or ")} or o:"can't be blocked"))`
  },
  // Spells that go on one creature to help it, not ones that shrink or kill it.
  "body:one-target": {
    label: "one-creature spells",
    test: (e) => /\b(?:Instant|Sorcery)\b/.test(ji(e)) && /target creature(?: you control)? (?:gets? \+|gains|can't be blocked|has )|counters? on target creature/i.test(Lt(e)) && !/-1\/-1 counters? on target/i.test(e.oracle),
    query: () => `((t:instant or t:sorcery) (o:"target creature gets +" or o:"target creature gains" or o:"target creature you control gains" or o:"target creature you control gets +" or o:"+1/+1 counter on target creature" or o:"target creature can't be blocked"))`
  },
  "body:table-draw": {
    label: "everyone draws",
    test: (e) => /\b(?:each|every|that) (?:other )?(?:player|opponent)(?:(?! you )[^.])*\bdraws?\b(?! step)/i.test(Lt(e).replace(Go, "")),
    query: () => '(o:"each player draws" or o:"each opponent draws" or o:"that player draws" or (o:"each player" o:"then draws") or otag:wheel)'
  },
  "body:draw-punish": {
    label: "punish drawing",
    test: (e) => (Lt(e).match(Go) ?? []).some((t) => /damage|loses?\b|sacrifice|discard/i.test(t)) || /(?:damage|loses? life)[^.]*(?:equal to|for each)[^.]*cards? in (?:that player's|their) hand/i.test(Lt(e)),
    query: () => `(o:"whenever an opponent draws" or o:"whenever a player draws" or o:"cards in that player's hand" or o:"cards in their hand")`
  }
}, Wa = "body:gives-", bd = ["haste", "trample", "flying", "deathtouch", "lifelink", "vigilance", "menace", "first strike", "double strike", "hexproof", "indestructible"];
for (const e of bd) {
  const t = new RegExp(`\\b(?:creatures?|permanents?|commanders?)\\b[^.\\n~]*\\b(?:have|has|gains?)\\b[^.\\n]*\\b${e}\\b`, "i");
  Ke[`body:gives-${e.replace(" ", "-")}`] = {
    label: `${e} enablers`,
    test: (n) => t.test(Ii(n).replace(/this creature/gi, "~").replace(/creatures? your opponents control/gi, "")),
    query: () => `(o:"${e}" (o:"creatures you control" or o:"creature you control" or o:"target creature" or o:"equipped creature" or o:"enchanted creature" or o:"creatures have" or o:"creatures gain"))`
  };
}
function Ni(e) {
  if (e.isLand) return [];
  let t = Uo.get(e);
  return t || Uo.set(e, t = Object.keys(Ke).filter((n) => !n.startsWith(Wa) && Ke[n].test(e))), [...wd(e), ...t];
}
const Uo = /* @__PURE__ */ new WeakMap();
function wd(e) {
  const t = p.goal.bodies;
  if (e.isLand || !/\bCreature\b/.test(e.typeLine.split(" // ")[0])) return [];
  const n = [];
  e.mv >= t.bigMv && n.push("body:big");
  const a = () => Ee(e).includes(mr) && !e.keywords.some((r) => Bi.some((o) => r.toLowerCase().endsWith(o)));
  return e.mv >= t.discountMv && (md.test(e.oracle) || e.keywords.some((r) => gd.some((o) => r.toLowerCase().startsWith(o))) || a()) && n.push("body:discount"), n;
}
function zi(e) {
  const t = p.goal.bodies;
  return Ke[e] ? Ke[e].query() : e === "body:big" ? `(t:creature mv>=${t.bigMv})` : e === "body:discount" ? `(t:creature mv>=${t.discountMv} otag:${mr} ${[...Bi, "typecycling", "landcycling"].map((n) => `-keyword:${n}`).join(" ")})` : null;
}
const Vo = /* @__PURE__ */ new Map();
function vd(e, t) {
  let n = Vo.get(t);
  return n || Vo.set(t, n = new RegExp("\\b" + t.slice(5).replace(/[^a-z0-9]+/gi, "[^a-z0-9]+"), "i")), n.test(e.oracle.replace(/\([^)]*\)/g, ""));
}
const kd = (e) => `o:"${e.slice(5)}"`;
function Ne(e, t) {
  const n = t.filter((r) => {
    var o;
    return r.startsWith("text:") && vd(e, r) || r.startsWith(Wa) && !e.isLand && !!((o = Ke[r]) != null && o.test(e));
  }), a = t.some((r) => r.startsWith("body:") && !r.startsWith(Wa));
  return n.length || a ? [.../* @__PURE__ */ new Set([...ke(e), ...a ? Ni(e) : [], ...n])] : ke(e);
}
function rt(e) {
  if (e.isLand || or(e)) return !1;
  const t = e.oracle;
  return /search your library for (a|an|up to \w+|any number of|two|three)? ?(\w+ )?(card|creature|artifact|enchantment|instant|sorcery|planeswalker|legendary|equipment|aura|permanent)s?\b/i.test(t) ? !0 : xe(e).includes("tutor");
}
function gr(e, t) {
  if (e.isLand) return !1;
  const n = p.phasing, a = (t == null ? void 0 : t.signals) || {};
  return (a["edhrec.synergy"] ?? 0) >= n.synergyCutoff || a["spellbook.combo"] ? !1 : e.edhrecRank != null && e.edhrecRank <= n.ubiquitousRank ? !0 : (a["edhrec.inclusion"] ?? 0) >= n.ubiquitousInclusion && (a["edhrec.synergy"] ?? 0) < 0.05;
}
function zn(e, t, n = !1) {
  if (e.isLand) return !1;
  const a = p.phasing;
  if (gr(e, t) || rt(e)) return !0;
  if (!xe(e).some((s) => a.stapleRoles.includes(s))) return !1;
  const o = (t == null ? void 0 : t.signals) || {};
  return !((o["edhrec.synergy"] ?? 0) >= a.synergyCutoff || o["spellbook.combo"] || o["edhrec.theme"] || n);
}
function Gi(e, t) {
  const n = t.vision, a = new Set(n == null ? void 0 : n.goalLight), r = ((n == null ? void 0 : n.goalFeatures) || []).filter((o, s) => !a.has(o) && (!o.startsWith("role:") || s === 0));
  return r.length > 0 && Ne(e, r).some((o) => r.includes(o));
}
function Ui(e, t) {
  const n = p.phasing;
  let a = 0;
  for (const r of e.cards) {
    if (r.board !== "main") continue;
    const o = B(r.name);
    !o || o.isLand || zn(o, t.get(o.name), Gi(o, e)) || (a += r.qty);
  }
  return a <= n.coreUntil ? 0 : Math.min(1, (a - n.coreUntil) / Math.max(1, n.rampUp));
}
const xd = (e, t) => {
  var n, a;
  return e.skipped.includes(t) || !!((a = (n = e.vision) == null ? void 0 : n.passed) != null && a.includes(t));
};
function Vi(e) {
  return e.bracket === 1 ? 0 : p.signature.everyBySpice[e.spice ?? p.spice.unsetDefault] ?? 0;
}
function Yi(e) {
  var n;
  const t = p.signature;
  return !e.card.isLand && (e.signals["edhrec.synergy"] ?? 0) >= t.minSynergy && (((n = e.grades) == null ? void 0 : n.quality) ?? 0) >= t.minQuality;
}
const $n = (e) => {
  var t;
  return (e.signals["edhrec.synergy"] ?? 0) * (((t = e.grades) == null ? void 0 : t.quality) ?? 0);
};
function Ba(e, t) {
  let n;
  const a = () => {
    var r;
    return n ?? (n = t.cards.filter((o) => {
      const s = o.board === "main" ? B(o.name) : void 0;
      return !!s && rt(s);
    }).length >= (((r = p.bracketPower.tutors[t.bracket]) == null ? void 0 : r.cap) ?? p.phasing.tutorCap));
  };
  return e.filter((r) => Yi(r) && !r.signals.goalAvoid && !r.signals.comboOff && !r.signals.rejected && !xd(t, r.card.name) && !(rt(r.card) && a())).sort((r, o) => $n(o) - $n(r));
}
function Sd(e) {
  const t = Vi(e);
  return t > 0 && (e.swipeCount ?? 0) % t === 2;
}
function Md(e, t, n) {
  const a = Ba(e, t).slice(0, p.signature.drawFrom);
  let r = n() * a.reduce((o, s) => o + $n(s), 0);
  for (const o of a) if ((r -= $n(o)) <= 0) return o;
  return a[0];
}
const ja = (e) => Math.max(0, Math.min(1, e));
function yr(e, t) {
  const n = p.finish.rounds.staple, a = ja((t["edhrec.inclusion"] ?? 0) / n.inclusionFull), r = e.edhrecRank;
  return Math.max(a, r ? ja(1 - Math.log10(r) / Math.log10(n.rankFloor)) : 0);
}
function Gn(e) {
  const t = e;
  return ja(Math.max(t.visionPerfect ?? 0, t.vision ?? 0, t.goal ? 1 : 0, t.theme ?? 0, t.lookingFor ?? 0, t.concept ?? 0, (t["edhrec.theme"] ?? 0) * 2));
}
function Hi(e, t) {
  const n = p.finish.staples;
  return t.powerStaple ? !1 : !e.isLand && yr(e, t) >= n.stapleAt && Gn(t) < n.onThemeAt;
}
function Ki(e) {
  return { ...p.finish.staples.freeByRole };
}
const br = (e) => e.some((t) => p.finish.staples.uncappedRoles.includes(t)), Cd = /search your library for (?:up to )?(?:two|2) basic land cards?[^.]*into your hand/i;
function Qi(e, t) {
  return Math.max(0, ...e.map((n) => {
    var a;
    return ((a = t(n)) == null ? void 0 : a.mv) ?? 0;
  }));
}
function Xi(e, t, n, a, r = 0) {
  const o = p.finish.staples.rampFit;
  return !(!(r >= p.bigMana.relaxFitAt) && t > 0 && t < o.anyMvFrom && e.mv >= t || Cd.test(e.oracle) && n < o.fixingColors && a < o.fixingTopEnd);
}
const Ia = p.checks.list.map((e) => ({ ...e, res: e.patterns.map((t) => new RegExp(t, "i")) })), Ed = (e) => (e == null ? void 0 : e.guided) !== !1;
function Ji(e) {
  if (e.isLand && !/\/\//.test(e.oracle)) return Ia.filter((a) => a.key === "landAnswer" && a.res.some((r) => r.test(e.oracle))).map((a) => a.key);
  const t = Ge(e).replace(/\([^)]*\)/g, ""), n = xe(e);
  return Ia.filter((a) => a.role ? n.includes(a.role) : a.res.some((r) => r.test(t))).map((a) => a.key);
}
function Rd(e) {
  return Ia.map((t) => {
    const n = e.filter((a) => Ji(a).includes(t.key));
    return { key: t.key, label: t.label, hint: t.hint, want: t.want, count: n.length, ok: n.length >= t.want, cards: n };
  });
}
const Yo = /* @__PURE__ */ new WeakMap();
function $d(e, t, n) {
  if (!Ed(t) || e.nonland.length < p.checks.fromSpells) return /* @__PURE__ */ new Set();
  let a = Yo.get(e);
  return a || (a = new Set(Rd(n()).filter((r) => !r.ok).map((r) => r.key)), Yo.set(e, a)), a;
}
const Ld = {
  gameChanger: "Game Changer",
  fastMana: "fast mana",
  tutor: "efficient tutor",
  freeSpell: "free spell",
  cheapInteraction: "cheap interaction",
  clunky: "expensive"
}, Td = /\badd (\{[WUBRGC]\}|one mana|mana|two mana|three mana|x mana|an amount)/i, Pd = /\badd (\{[WUBRGC]\}\{[WUBRGC]\}|two mana|three mana|\{C\}\{C\})/i, Fd = /rather than pay this spell's mana cost|cast this spell without paying its mana cost/i, rn = /* @__PURE__ */ new Map();
function Od(e) {
  const t = rn.get(e.name);
  if (t) return t;
  const n = p.bracketPower, a = [];
  if (!e.isLand) {
    const r = xe(e);
    e.gameChanger && a.push({ tag: "gameChanger", share: 1 }), (r.includes("ramp") || Td.test(e.oracle)) && !/search your library/i.test(e.oracle) && (e.mv <= n.fastManaMv || e.mv === 2 && Pd.test(e.oracle)) && a.push({ tag: "fastMana", share: 1 }), rt(e) && a.push({ tag: "tutor", share: e.mv <= n.tutorMv ? 1 : e.mv <= n.tutorMv + 1 ? 0.6 : 0.3 }), Fd.test(e.oracle) && a.push({ tag: "freeSpell", share: 1 }), (r.includes("removal") || r.includes("counter")) && e.mv <= n.cheapMv && a.push({ tag: "cheapInteraction", share: 1 }), e.mv >= n.clunkyMv && a.push({ tag: "clunky", share: 1 });
  }
  return rn.size > 5e3 && rn.clear(), rn.set(e.name, a), a;
}
const je = (e) => Math.min(5, Math.max(1, Math.round(e.bracket || 3))), Zi = (e, t) => t.format !== "pauper" && p.brackets[je(t)].fastManaGameChangers === 0 && Dn(e.name);
function el(e, t, n = { gameChangers: !0, tutors: !0 }, a = !1) {
  var f;
  const r = p.bracketPower, o = ((f = r.levels[je(t)]) == null ? void 0 : f.tags) || {}, s = e.gameChanger && Dn(e.name) && n.fastManaGameChangers === !1;
  let i = 0, l = 0, u;
  for (const { tag: d, share: m } of Od(e)) {
    let h = (o[d] ?? 0) * m;
    h > 0 && (d === "gameChanger" && !n.gameChangers || d === "tutor" && !n.tutors || s) && (h = 0), h < 0 && d === "tutor" && a && je(t) <= r.onThemeTutorsUpTo && (h = 0), i += h, Math.abs(h) > Math.abs(l) && (l = h, u = d);
  }
  return { value: Math.min(r.maxBoost, i), top: u };
}
const Ad = /* @__PURE__ */ new Set([
  "the",
  "and",
  "with",
  "deck",
  "for",
  "that",
  "cards",
  "card",
  "all",
  "only",
  "lots",
  "more",
  "want",
  "like",
  "about",
  "from",
  "this",
  "are",
  "its",
  "have",
  "has",
  "our",
  "their",
  "them",
  "they",
  "theme",
  "themed",
  "flavor",
  "story",
  "art",
  "style",
  "things",
  "stuff",
  "some",
  "any",
  "every",
  "everything"
]), _d = (e) => e.length > 4 && e.endsWith("ies") ? e.slice(0, -3) + "y" : e.length > 3 && /[^s]s$/.test(e) ? e.slice(0, -1) : e;
function wr(e) {
  return e != null && e.text ? [...new Set(qe(e.text).split(" ").filter((t) => t.length > 2 && !Ad.has(t)).map(_d))] : [];
}
function tl(e, t) {
  const n = wr(t);
  if (!n.length) return { value: 0, hits: [] };
  const a = " " + qe([e.name, e.typeLine, e.oracle, e.flavorText || "", e.artist || ""].join(" ")) + " ", r = n.filter((o) => qd(o).test(a));
  return { value: Math.min(1, r.length / Math.min(p.concept.wordsForFull, n.length)), hits: r };
}
const qd = (e) => new RegExp(`\\b(?:${e}|${e}s|${e}es${e.endsWith("y") ? `|${e.slice(0, -1)}ies` : ""})\\b`), Dd = /* @__PURE__ */ new Set(["rare", "mythic", "special", "bonus"]), We = (e, t) => e == null ? void 0 : e.rules.find((n) => n.key === t);
function nl(e, t) {
  var r, o, s, i;
  if (!(t != null && t.rules.length) || /^Basic/.test(e.typeLine)) return null;
  if (We(t, "commonsOnly") && e.rarity && e.rarity !== "common") return "Commons only";
  if (We(t, "noRares") && e.rarity && Dd.has(e.rarity)) return "No rares";
  if (We(t, "cheap") && (xt(e) ?? 0) > p.concept.cheapUsd) return `Over ${iu()}${p.concept.cheapUsd}`;
  const n = (o = (r = We(t, "oneSet")) == null ? void 0 : r.value) == null ? void 0 : o.trim();
  if (n && e.set && qe(e.set) !== qe(n) && qe(e.setName || "") !== qe(n)) return `Not from ${n}`;
  const a = (i = (s = We(t, "oneType")) == null ? void 0 : s.value) == null ? void 0 : i.trim();
  return a && /\bCreature\b/.test(e.typeLine) && !e.keywords.includes("Changeling") && !new RegExp(`\\b${qe(a).replace(/s$/, "")}`).test(qe(e.typeLine)) ? `Not a ${a}` : null;
}
function Wd(e) {
  var r, o, s, i;
  const t = [];
  We(e, "commonsOnly") ? t.push("r:c") : We(e, "noRares") && t.push("r<=u"), We(e, "cheap") && t.push(`${su()}<=${p.concept.cheapUsd}`);
  const n = (o = (r = We(e, "oneSet")) == null ? void 0 : r.value) == null ? void 0 : o.trim();
  n && t.push(/^[a-z0-9]{2,5}$/i.test(n) ? `e:${n}` : `set:"${n}"`);
  const a = (i = (s = We(e, "oneType")) == null ? void 0 : s.value) == null ? void 0 : i.trim();
  return a && t.push(`(-t:creature OR t:${qe(a).replace(/\s+/g, "")})`), t.join(" ");
}
function Bd(e) {
  const t = wr(e).slice(0, p.concept.maxWords), n = Wd(e), a = t.map((r) => `(name:${r} OR t:${r} OR o:${r} OR ft:${r} OR a:${r})${n ? " " + n : ""}`);
  return !a.length && n && a.push(n), a;
}
function jd(e) {
  var r;
  const t = /search your library for (?:a|an|up to \w+) ([a-z]+)(?: or [a-z]+)? (?:card|creature|permanent|spell)/i.exec(e.oracle), n = (r = t == null ? void 0 : t[1]) == null ? void 0 : r.toLowerCase();
  return n && !["creature", "artifact", "enchantment", "instant", "sorcery", "planeswalker", "legendary", "basic", "land", "nonland", "noncreature", "permanent", "card", "historic"].includes(n) ? n : void 0;
}
const Id = {
  gifts: { does: "Hand opponents things they don't want" },
  theft: { does: "Take their best cards and use them yourself" },
  "group-hug": { does: "Give the whole table extra cards and mana" },
  goad: { does: "Force opponents to attack each other", wins: "Make them fight each other, then clean up" },
  politics: { does: "Strike deals and make the table vote" },
  monarch: { does: "Take the crown and keep it for extra cards" },
  pillowfort: { does: "Make attacking you cost too much" },
  stax: { does: "Slow everyone down with taxes and locks" },
  "extra-turns": { does: "Take extra turns to pull ahead" },
  "extra-combat": { does: "Add extra attack steps", wins: "Attack again and again in one turn" },
  poison: { does: "Build up poison counters", wins: "Get each player to 10 poison counters" },
  superfriends: { does: "Land planeswalkers and protect them" },
  landfall: { does: "Play extra lands and trigger landfall" },
  lands: { does: "Get lots of lands out and put them to work" },
  reanimator: { does: "Bring big creatures back from the graveyard" },
  graveyard: { does: "Fill your graveyard and use it like a second hand" },
  mill: { does: "Put their libraries into the graveyard", wins: "Empty their libraries" },
  discard: { does: "Discard and refill hands for value" },
  sacrifice: { does: "Sacrifice your own stuff for value" },
  aristocrats: { does: "Get paid every time a creature dies" },
  tokens: { does: "Keep making creature tokens", wins: "Go wide and swing with the whole board", both: !0 },
  food: { does: "Make Food and cash it in" },
  "artifact-tokens": { does: "Stockpile Treasures, Clues and other tokens" },
  counters: { does: "Pile up +1/+1 counters", wins: "Swing with creatures grown out of reach", both: !0 },
  "minus-counters": { does: "Shrink their creatures with -1/-1 counters" },
  proliferate: { does: "Proliferate to grow every counter you have" },
  lifegain: { does: "Gain life over and over and get rewarded for it" },
  drain: { does: "Chip away at everyone's life", wins: "Drain the table out" },
  burn: { does: "Deal steady damage to each opponent", wins: "Burn the table out" },
  pingers: { does: "Pick off small creatures, one damage at a time" },
  spells: { does: "Chain instants and sorceries for value" },
  storm: { does: "Cast lots of spells in one turn", wins: "Cast a pile of spells in one big turn" },
  copy: { does: "Copy your best spells" },
  clones: { does: "Copy the best creatures in play" },
  blink: { does: "Blink creatures to reuse their enter abilities" },
  bounce: { does: "Return your own cards to hand and replay them" },
  "creature-etb": { does: "Keep creatures entering and collect the triggers" },
  "creature-spells": { does: "Cast creature after creature and get rewarded" },
  artifacts: { does: "Fill the board with artifacts that power each other up" },
  enchantments: { does: "Play enchantments and draw off them" },
  equipment: { does: "Get Equipment out and attach it cheaply" },
  auras: { does: "Stack Auras on your best creature" },
  voltron: { does: "Power up {who}", wins: "Suit up {who} and knock players out one by one" },
  vehicles: { does: "Crew Vehicles and keep them rolling", wins: "Run them over with Vehicles", both: !0 },
  historic: { does: "Play legends and get rewarded for each one" },
  sagas: { does: "Tell Sagas and reuse their chapters" },
  cheat: { does: "Put big cards into play without paying full price" },
  big: { does: "Save up mana for big X spells", wins: "Pour all your mana into one huge X spell" },
  "big-creatures": { does: "Land creatures bigger than anyone else's", wins: "Stomp in with the biggest creatures at the table", both: !0 },
  toughness: { does: "Hold the ground with high-toughness creatures" },
  attack: { does: "Attack every turn and collect the triggers", wins: "Keep attacking until nobody's left" },
  ninjutsu: { does: "Slip in unblocked and swap in Ninjas" },
  flying: { does: "Build an air force", wins: "Finish it in the air", both: !0 },
  animate: { does: "Turn noncreature cards into creatures" },
  "exile-cast": { does: "Cast extra cards from exile" },
  "group-slug": { does: "Make everything your opponents do hurt", wins: "Let the whole table bleed out" },
  adventure: { does: "Get two uses out of each Adventure and Foretell card" },
  "time-counters": { does: "Suspend cards and speed up the clock" },
  "mana-value": { does: "Play to odd or even mana values" },
  fight: { does: "Have your creatures fight theirs" },
  mutate: { does: "Mutate one creature again and again" },
  energy: { does: "Bank energy and spend it" },
  dungeon: { does: "Venture through dungeons for value" },
  party: { does: "Assemble a full party" },
  devotion: { does: "Build up devotion with colored permanents" },
  domain: { does: "Collect every basic land type" },
  snow: { does: "Go all in on snow" },
  kicker: { does: "Pay for kicker and get more from each spell" },
  werewolves: { does: "Turn day to night and flip your Werewolves" },
  flashback: { does: "Cast your spells a second time from the graveyard" },
  untap: { does: "Tap and untap for repeat value" },
  flash: { does: "Play on everyone else's turn" },
  "big-hand": { does: "Keep a full hand and get rewarded for it" },
  topdeck: { does: "Play cards off the top of your library" },
  "exile-matters": { does: "Exile cards and get rewarded for it" },
  multicolor: { does: "Cast multicolor cards for extra value" },
  colorless: { does: "Ramp out colorless cards" },
  "lone-attacker": { does: "Send one attacker at a time", wins: "Win with one huge attacker at a time" },
  experience: { does: "Collect experience counters nobody can remove" },
  tribal: { does: "Fill the board with one creature type" },
  cascade: { does: "Cascade into free spells" },
  chaos: { does: "Flip coins, roll dice and embrace the chaos" },
  "face-down": { does: "Play cards face down and flip them at the right time" },
  cycling: { does: "Cycle through your deck and get rewarded" }
}, Nd = (e) => {
  var t;
  return !!e && !!((t = Id[e]) != null && t.wins);
}, zd = new Set("abort accelerant accelerating addition agitated aline aloha along alter animal animals answer atone attach attached attaches attaching barrow basil basin basis beard beauties beavers became beefs betters blacked blank bleep blend blind blond bloom bluffs boast boobs boots boring bouncy breakdown breed briny brood bugger burrow burrowing burrows carbs cares carts chanting chaps chats chatting cheap check checking cheering chest chick chunk clean cleaning close closes clove cloves clubs cluck clusters coasters coats colts command commanded commandeer commanding commando commandos commands commend commended commoner cones copied copier cords counted countess counties countless couriers creaking creating creative creator creators crone defend defended defending defends defense defenses dental depend depended depending depends depth deviation devoting discord disrupting disruptive doable docks donut doris dorms doubt drips drown dukes dunes eater eaters emery endearing enduring energies ensuring enticing evermore evict excessive exiting experiencing explosive expressive extensive farce farewell fiend fiends filed finish finished finishes finishing fitch flask flesh fletch flies flight flights fling floor flush folder fonder foretold forge forged formed forte foyer friend fright fryer frying gases gates generating generator grace grade grand grant grape grate gravy graze greet grove hangs hanks harts hating hazing heaving historian histories horse hunts hurst infested infraction inject injected injecting insect insects instance instances instincts integration interacting interactive intersection kinda kings kinks lager laker lanes largo laser latex lather latter layer lease lends libraries limes lines liter lived liven liver livers loaves loved lover lovers lovey mainland males manic march mares markers master masters mater mates mikes milking mitch monastery monitors monster multiplied multiplying mutter mutters newer nicht nobodies otter pacifier pacifist panty parry parts pasty patch patty percussion phase phrases piece pieced pinch pining pinning pinot pivot plans poker powder prayer prayers prays process production project projected projecting projection projections projects prosecution protest protested protesters protesting protests publisher racks ramming ransom raping rapping recession recourse relay relive renounce repay replace replaced replaces replacing retaining retiring revise rooks rummaging saving saying scuff sells semen serves sever sewing shack shacking shall shell shells shingle shock sister skids skier skill skins skips slack slacking slash sleeper sleepers sling smack smacking smart smells smock snack snell snitch snitched snitches snitching snuff soccer spacing speak spies spills spirit spirited spiritus staff stalk stamp stank stare starr stars stash stead steam steel stems steppers steven stiff sting stoop store story stride strife stripe strive stroke stump stumpy sucking suing surgeries suspense swatches sweaters sweeter swell swells swill swink sword swung taking taming tapes taping theaters thine think thinks thong thongs thread threads three throat throats tides tiles tires tonic topic toughest toxin trace treasury treat trial tumor turds turks twine tying tyres ultimate ultimatum untie vague valve wails wales walker walks walla wells whatever wheezing whine whirling white whomever whose wiles wills wines wires witter wives world wound wreath".split(" ")), al = new Set("a an the and or but so if then than that this these those there here when whenever while until before after once again also just only even still really very super pretty quite too i me my mine we us our you your he him his she her it its they them their who whom whose what which where why how one ones two three four five six seven eight nine ten is are was were be been being am do does did done doing have has had having can could will would should may might must shall let lets get gets getting got give gives giving want wants wanted wanna need needs needed like likes liked love loves prefer try trying go goes going gonna come comes coming make makes making made put puts putting take takes taking use uses used using play plays played playing run runs running build builds building built keep keeps keeping turn turns turning set sets start starts end ends win wins winning lose look looks looking feel feels think know see say call called work works working help helps allow allows able around about based focus focused focusing focuses centered lean leans leaning to of in on at by for from with without into onto out over under up down off through across between against as per via plus every each all any some many much more most less least few lot lots ton tons bunch pile little bit touch splash light lightly minor slight small big large huge heavy heavily main mainly mostly maybe perhaps possibly probably both either neither other others another same different good great best better nice cool fun strong powerful solid decent bad worst new old fast slow quick early late mid long short high low full whole entire extra additional multiple single double deck decks card cards game games table player players opponent opponents people everyone everybody anybody someone nobody friend friends enemy enemies thing things stuff piece pieces way ways kind kinds sort type types theme themes strategy strategies plan style idea synergy synergies synergistic synergize payoff payoffs payoffs engine engines enabler enablers effect effects ability abilities trigger triggers triggered mechanic mechanics support value commander commanders general creature creatures spell spells permanent permanents board battlefield field hand library mana color colors cost costs free cheap cheaply effective efficient time times point part side top bottom back cast casting enter enters entering leave leaves activate activated return returns returning gain gains add adds adding have include includes including need finish finisher finishers close closing threat threats lead leads create creates please also etc ok okay yes no not dont doesnt wont cant isnt im id ive youre theyre lets versus vs instead rather because since though although however always never often usually sometimes ever first second third last next right left able hard easy enough else such own per amount number numbers level levels body bodies attackers blockers attacker blocker power interaction interactive generic target targets targeting day days night nights year years bracket casual competitive cedh edh magic mtg precon pod playgroup budget upgrade upgraded ish style vibe flavor possible drop drops matter matters anything everything something nothing chill dumb silly guy guys dude dudes hoard hoarding subtheme overall random approach plays overwhelm crush outvalue snowball explode explosive grow grows growing bigger biggest stay alive survive safe protect protects protecting protected pressure tempo midrange combo combos".split(" ")), Gd = /\b(?:a (?:little|tiny|small)(?: bit| amount)?(?: of)?|a bit(?: of)?|(?:a |the )?(?:touch|splash|dash|hint|sprinkle|pinch)(?: of)|slight|light|lightly|slightly|minor|sub-?theme|side theme|secondary|on the side)\b(?!-)/, Ud = /\b(?:(?:with|plus|having) )?(?:(?:maybe |also )?(?:a (?:little|tiny|small)(?: bit| amount)?(?: of)?|a bit of|(?:a |the )?(?:touch|splash|dash|hint|sprinkle|pinch) of|slight|minor))\b(?!-)/g, Vd = /^(?:(?:and|also|with|plus|needs?|wants?|have|has|add|maybe|include|run|i|we|it|then)\s+)*(?:some|a few)\b/, rl = "(?:abilit(?:y|ies)|triggers?|triggered|effects?|mechanics?|text|keywords?|themes?|strategy|game ?plan|thing|deal|gimmick)", Yd = [
  "haste",
  "trample",
  "vigilance",
  "deathtouch",
  "menace",
  "first strike",
  "double strike",
  "hexproof",
  "indestructible",
  "affinity",
  "annihilator",
  "amass",
  "bestow",
  "blitz",
  "casualty",
  "changeling",
  "connive",
  "convoke",
  "delve",
  "demonstrate",
  "dredge",
  "embalm",
  "emerge",
  "encore",
  "enrage",
  "eternalize",
  "evoke",
  "explore",
  "extort",
  "fabricate",
  "heroic",
  "hideaway",
  "improvise",
  "incubate",
  "investigate",
  "jump-start",
  "miracle",
  "offspring",
  "overload",
  "persist",
  "rebound",
  "retrace",
  "scry",
  "soulbond",
  "surveil",
  "sunburst",
  "transmute",
  "undying",
  "unearth"
], Hd = "(?:creatures?|artifacts?|permanents?|enchantments?|tokens?|commanders?|lands?|dragons?|legends?)", Kd = "(?:more|lots of|loads of|tons of|a ton of|a bunch of|a pile of|piles of|an army of|endless|infinite|so many|as many)", on = "(?:everyone|everybody|each player|every player|the (?:whole )?table|(?:my |all )?(?:opponents|players)|people|them)", Qd = [
  // Idioms whose words name a mechanic they don't mean.
  [/\bto death\b/g, ""],
  // "ping everyone to death" isn't about creatures dying
  [/\bburn(?:ing|s)? through\b/g, "cast"],
  [/\bnon-?basic lands?\b/g, "nonbasic"],
  // punishing them isn't Lands Matter
  // Making everyone draw, before "draw" is read as your own.
  [new RegExp(`\\b(?:make|makes|making|force|forces|forcing) ${on} (?:to )?draws?\\b(?: (?:(?:extra|more|some|lots of) )?cards?\\b)?`, "g"), "each player draw"],
  [new RegExp(`\\bhelp(?:s|ing)? ${on} (?:to )?draws?\\b(?: (?:(?:extra|more|some|lots of) )?cards?\\b)?`, "g"), "group hug each player draw"],
  // Drawing cards for yourself, however it's put.
  [new RegExp("(?<!\\b(?:whenever i|when i|each player|everyone|everybody|table|opponents|players) )\\bdraw(?:s|ing)?(?: me| us)? (?:a |an |some |more |extra |two |three |so many |lots of |loads of |tons of |a (?:ton|bunch|lot) of )*(?:cards?|tons?|bunch|lots?)\\b", "g"), "card draw"],
  // Exiling your own things and bringing them back is Blink. Otherwise "bring them back" is from the graveyard.
  [/\bexil(?:e|es|ing) (?:my|your|our)(?: [a-z]+){1,3}(?: and| then|,)+ (?:bring|return|put)(?:ing)? (?:them|it|those) (?:right )?back\b/g, "blink"],
  [/\b(bring|brings|bringing|get|gets|getting) (?:them|it|those|everything|stuff)(?: all)? back\b(?! to (?:my |the )?hand)/g, "bring back"],
  // Copying a thing, not a spell.
  [new RegExp(`\\b(?:copy|copies|copying|duplicate|duplicating)(?: of)?(?: (?!spells?\\b|instants?\\b|sorcer|and\\b|or\\b|then\\b|to\\b|with\\b)[a-z]+){0,3} (?=${Hd}\\b)`, "g"), "clone "],
  [/\b(?:into|as|become|becomes|a|are|just) cop(?:y|ies) of\b/g, "clone"],
  [/\bcopies\b/g, "copy"],
  // Making a lot of something is tokens, whatever they're called.
  [new RegExp(`\\b(mak(?:e|es|ing)|creat(?:e|es|ing)|churn(?:s|ing)? out|spit(?:s|ting)? out|pump(?:s|ing)? out) (?=${Kd} (?!mana\\b|cards?\\b|treasures?\\b|clues?\\b|foods?\\b|copy\\b|life\\b|damage\\b|counters?\\b))`, "g"), "$1 tokens "],
  // Taking things.
  [/\b(?:gain|gains|gaining|take|takes|taking|seize|get) control of\b/g, "steal"],
  // Making things cost more, slowing the table.
  [/\bcosts? (?:them |everyone |my opponents |opponents )?(?:way |a lot |much )?more\b/g, "stax"],
  [new RegExp(`\\bslow(?:s|ing)? (?:down ${on}|${on}(?: way)? down)`, "g"), "stax"],
  // Spells that go on one creature, and spells cast again from the graveyard. The words are how the cards say it.
  [/\b(?:pump spells?|(?:combat )?tricks?(?! (?:them|people|opponents|my)\b))\b/g, "onecreaturespell"],
  [/\btarget(?:s|ing)? (?=(?:qqcmdr[a-d]?|my [a-z]+|it|a creature|one creature|creatures?|them) with\b)/g, "onecreaturespell "],
  // Small creatures, unless they're tokens you make or the ones you kill.
  [new RegExp("(?<!\\b(?:tokens|a|kill|ping|their|opponents|destroy|against) (?:[a-z]+ ){0,4})\\b(?:small|little|tiny|cheap|weak|dinky|puny|low power) (?:(?!big|huge|large|bit)[a-z]+ )?(?:creatures|guys|dudes|critters|bodies|dorks)\\b|\\bween(?:ie|y|ies)\\b", "g"), "small creatures"],
  [/\b(?:cast|recast|casting|play|flash) (?:them|it|those|(?:my )?(?:instants?|sorcer(?:y|ies)|spells?)(?: and (?:instants?|sorcer(?:y|ies)))?) (?:all )?(?:again |back )?(?:out of|from) (?:my |the )?(?:graveyard|yard|bin)\b/g, "flashback"],
  // Combat.
  [/\b(?:hit|hits|strike|strikes|swing|swings) twice\b/g, "double strike"],
  [/\b(?:when|whenever|every time|each time) (?:they|it|one|my [a-z]+) (?:hits?|connects?)\b(?! (?:the (?:table|board|battlefield|graveyard)|play)\b)/g, "hitsaplayer"],
  [/\b(?:sneaky|(?:sneak|slip|squeeze|get|slide)(?:s|ing)? (?:through|past|by))\b/g, "evasion"],
  [/\b(?:(?:big|huge|fat|thick|giant) )?butts?\b/g, "toughness"],
  [/\b(?:gets?|getting|grows?|growing) (?:bigger|larger|huge)\b/g, "+1/+1 counter"],
  [/\b(?:big|huge|giant|massive) (?=(?:[a-z]+ ){0,2}(?:army|armies|board|team|swarm|turns?)\b)/g, ""],
  // the army is big, not its creatures
  // Hands.
  [/\b(?:hand (?:always )?full|full (?:hand|grip)|lots of cards in hand|(?:big|huge) hand)\b/g, "hand size"],
  [/\b(?:no|zero|without) cards in (?:my )?hand\b|\b(?:an )?empty hand(?:ed)?\b|\bhellbent\b/g, '"no cards in hand"'],
  [/\bface[- ]up\b/g, "face down"],
  // turned face up, so played face down
  [/\buntap(?:s|ping)? (?:all )?(?:of )?(?:my |the )?lands\b/g, "untap"]
], Xd = /* @__PURE__ */ new Set(["time", "lord", "mine", "tower", "plant", "power-plant", "case", "role", "town"]), Jd = /\bpower (?:of )?(\d) (?:or|and) (less|lower|under|smaller|more|greater|higher|up)\b/g, Zd = /\b(swing|win|kill (?:them|everyone|the table|people|opponents|my opponents)|finish|attack|beat|overrun|alpha|one[- ]shot|close (it|the game)|drain|burn (them|everyone)|lethal|take over)/, ot = (e) => e.replace(/['\u2018\u2019]/g, ""), vr = (e) => e.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"), eh = /* @__PURE__ */ new Set(), th = [
  ...mt.filter((e) => !e.broad).flatMap((e) => (e.keywords || []).map((t) => [t.toLowerCase() + "$", "theme:" + e.key])).filter(([e]) => !["support$", "training$", "sneak$"].includes(e)),
  ...Yd.map((e) => [e + "$", "kw:" + e])
], Ho = /* @__PURE__ */ new Map();
function nh(e) {
  let t = Ho.get(e);
  return t || Ho.set(e, t = new RegExp("(^|[^a-z])" + vr(ot(e.replace(/\$$/, ""))) + (e.endsWith("$") ? "(?![a-z])" : ""), "g")), t.lastIndex = 0, t;
}
let Ko = /* @__PURE__ */ new Set();
function ah(e, t) {
  if (!Ko.size) return [];
  const n = [...e.matchAll(/[a-z0-9]+/g)].filter((r) => !r[0].startsWith(Ie)).map((r) => ({ w: r[0], from: r.index, to: r.index + r[0].length })), a = [];
  for (let r = 0; r < n.length; r++)
    for (let o = Math.min(5, n.length - r); o > 0; o--) {
      const s = n.slice(r, r + o), i = s[0].from, l = s[o - 1].to;
      if (/[^a-z0-9 -]/.test(e.slice(i, l)) || s.every((d) => al.has(d.w)) || o === 1 && (s[0].w.length < 5 || Ln(s[0].w).some((d) => il.has(d)) || t.some(([d, m]) => d < l && m > i))) continue;
      const u = s.slice(0, -1).map((d) => d.w), f = Ln(s[o - 1].w).map((d) => [...u, d].join("-")).find((d) => Ko.has(d));
      if (f) {
        a.push({ tag: f, from: i, to: l }), r += o - 1;
        break;
      }
    }
  return a;
}
const rh = /"\s*([a-z][a-z0-9' -]{2,39})"/g;
function Ot(e, t = []) {
  const n = (o) => {
    const s = nh(o);
    let i = !1;
    for (let l = s.exec(e); l; l = s.exec(e))
      i = !0, t.push([l.index + l[1].length, l.index + l[0].length]);
    return i;
  }, a = /* @__PURE__ */ new Map(), r = (o, s) => a.set(o, Math.max(a.get(o) || 0, s));
  for (const [o, s] of Object.entries(p.goal.otags)) n(o) && s.forEach((i) => r("otag:" + i, o.length));
  for (const o of [...p.steering.otags, ...eh]) (n(o.replace(/-/g, " ")) || n(o)) && r("otag:" + o, o.length);
  for (const [o, s] of Object.entries(p.goal.keywords)) n(o) && s.forEach((i) => r(i, o.length));
  for (const [o, s] of th) n(o) && r(s, o.length - 1);
  for (const o of e.matchAll(rh))
    o[1].includes(Ie) || Ot(o[1]).length || (r("text:" + o[1].trim(), o[1].length), t.push([o.index, o.index + o[0].length]));
  for (const o of ah(e, t))
    r("otag:" + o.tag, o.to - o.from), t.push([o.from, o.to]), /^(?:tribal|typal)-/.test(o.tag) && a.delete("theme:tribal");
  if (a.has("body:small") && a.has("otag:gives-evasion") && (r("body:sneaky", 99), a.delete("body:small")), /\bpay\w* (?:my |own |some |all my )*life\b/.test(e) && !/gain|lifelink/.test(e) && a.delete("theme:lifegain"), /\bbig creature|\bhigh mana value creature/.test(e) && !/\bbig (?:x )?spell|\bx spell/.test(e) && a.delete("theme:big"), a.has("otag:graveyard-hate") && !/\b(my|mine|own)\b/.test(e)) for (const o of ["otag:self-mill", "otag:reanimate", "otag:recursion", "theme:graveyard", "otag:mill", "theme:mill"]) a.delete(o);
  return [...a].sort((o, s) => s[1] - o[1] || Number(s[0].startsWith("otag:")) - Number(o[0].startsWith("otag:"))).map(([o]) => o);
}
let sn = null;
function kr() {
  if (sn) return sn;
  const e = p.goal, t = [
    ...Object.keys(e.otags),
    ...Object.keys(e.keywords),
    ...Object.keys(e.synonyms),
    ...Object.values(e.synonyms).flat(),
    ...p.steering.otags.map((o) => o.replace(/-/g, " ")),
    ...e.chips.map((o) => o.toLowerCase())
  ], n = new Set(t.flatMap((o) => ot(o).split(/[^a-z]+/)).filter((o) => o.length >= 3));
  for (const o of oh) n.add(o);
  const a = /* @__PURE__ */ new Map();
  for (const [o, s] of Object.entries(e.synonyms)) for (const i of s) a.set(ot(i), o);
  const r = [...a.keys()].sort((o, s) => s.length - o.length).map(vr);
  return sn = {
    words: n,
    synMap: a,
    stems: [...n].filter((o) => o.length >= 4),
    long: [...n].filter((o) => o.length >= 5),
    syn: new RegExp(`(^|[^a-z0-9+/])(${r.join("|")})(?![a-z])`, "g")
  }, sn;
}
const oh = [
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
function Na(e, t, n) {
  if (Math.abs(e.length - t.length) > n) return n + 1;
  const a = Array.from({ length: e.length + 1 }, (r, o) => [o, ...Array(t.length).fill(0)]);
  for (let r = 0; r <= t.length; r++) a[0][r] = r;
  for (let r = 1; r <= e.length; r++) {
    let o = 1 / 0;
    for (let s = 1; s <= t.length; s++) {
      const i = e[r - 1] === t[s - 1] ? 0 : 1;
      a[r][s] = Math.min(a[r - 1][s] + 1, a[r][s - 1] + 1, a[r - 1][s - 1] + i), r > 1 && s > 1 && e[r - 1] === t[s - 2] && e[r - 2] === t[s - 1] && (a[r][s] = Math.min(a[r][s], a[r - 2][s - 2] + 1)), o = Math.min(o, a[r][s]);
    }
    if (o > n) return n + 1;
  }
  return a[e.length][t.length];
}
const ln = (e) => e.replace(/(?:ings?|ers?|ed|es|e|s)$/, "");
function sh(e, t = zd) {
  const n = kr();
  if (e.length < 5 || t.has(e) || e.startsWith(Ie) || n.words.has(e) || n.stems.some((i) => e.startsWith(i)) || /ly$/.test(e)) return e;
  let a = "", r = 3, o = !1;
  const s = ln(e);
  for (const i of n.long) {
    if (i[0] !== e[0]) continue;
    const l = ln(i), u = Math.min(e.length, i.length) >= 8 ? 2 : 1, f = Math.min(Na(e, i, u), s.length >= 6 && l.length >= 6 && Na(s, l, 1) <= 1 ? 1 : u + 1);
    f > u || (f < r ? (a = i, r = f, o = !1) : f === r && ln(i) !== ln(a) && (o = !0));
  }
  return a && !o ? a : e;
}
const Ie = "qqcmdr";
function ih(e, t) {
  const n = kr(), a = t.map((r, o) => ot(r.toLowerCase()).split(" // ")[0].split(",")[0].split(/[^a-z]+/).filter((s) => s.length >= 4 && !n.words.has(s) && !n.stems.some((i) => s.startsWith(i))).map((s) => [s, o])).flat();
  return a.length ? e.replace(/[a-z]+/g, (r) => {
    const o = a.find(([s]) => r === s || r.length >= 4 && r[0] === s[0] && Na(r, s, 2) <= (s.length >= 5 ? 2 : 1));
    return o ? " " + Ie + "abcd"[o[1]] + " " : r;
  }).replace(/(qqcmdr[a-d])(?: qqcmdr[a-d])+/g, "$1").replace(/\s+/g, " ") : e;
}
const Qo = /* @__PURE__ */ new Map();
function ol(e) {
  const t = Qo.get(e.name), n = Je(e);
  if (t && t.c === e && t.v === n) return t.f;
  const a = e.oracle.split(`
`).map((s) => er.some((i) => s.toLowerCase().startsWith(i)) ? s : s.replace(/[()]/g, " ")).join(`
`), o = [.../* @__PURE__ */ new Set([...ze(e), ...ze({ ...e, oracle: a })])].filter((s) => !In(s)).map((s) => "theme:" + s);
  return /mana value of (?:the|that) (?:[\w-]+ )?(?:creature|permanent)|(?:that|the) creatures? mana value|greatest mana value among creatures/.test(ot(e.oracle.toLowerCase())) && o.push("body:big"), Qo.set(e.name, { c: e, v: n, f: o }), o;
}
function lh(e, t) {
  const n = [];
  for (const a of e.matchAll(/qqcmdr([a-d])/g)) {
    const r = B(t["abcd".indexOf(a[1])] || "");
    if (r)
      for (const o of ol(r)) n.includes(o) || n.push(o);
  }
  return n;
}
const yt = "(?:my|the|our|his|her|its|their|this)", bt = "(?:commanders?|generals?)", ch = new RegExp(`\\b${yt} ${bt}(?: (?!and\\b|or\\b|with\\b|to\\b|then\\b)[a-z-]+){0,3}? ${rl}\\b|\\b(?:what|whatever|how) ${yt} ${bt} (?:does|do|wants?|cares? about|works)\\b`, "g"), uh = new RegExp(`\\b((?:build |built )?around|synerg\\w+ (?:with|for)|works? with|combos? with|triggers?|triggering|abuse|exploit|fuel|feed|enable|maximi[sz]e|take advantage of) ${yt} ${bt}\\b`, "g"), Xo = new RegExp(`\\b(?:pump|buff|boost|grow|strengthen|enhance|beef up|power up|juice up|bulk up|enlarge)(?:ing|s)? (?:up )?${yt} ${bt}\\b|\\bmake ${yt} ${bt} (?:big|bigger|huge|massive|strong|stronger|giant|lethal|a threat)\\b`, "g");
function Jo(e, t) {
  if (!t.length) return e.replace(Xo, " voltron ");
  const n = t.slice(0, 4).map((a, r) => Ie + "abcd"[r]).join(" ");
  return t.slice(0, 4).forEach((a, r) => {
    var o;
    for (const s of ((o = B(a)) == null ? void 0 : o.keywords) ?? []) {
      const i = ot(s.toLowerCase());
      if (er.includes(i) || be("kw:" + i) || i.length < 5) continue;
      const l = i.split(/[^a-z]+/).filter(Boolean), u = l.pop(), f = u.replace(/(?:ing|ers?|ed|s)$/, "");
      e = e.replace(new RegExp(`\\b${[...l, f.length >= 3 ? f : u].map(vr).join("[^a-z]*")}(?:ing|er|ed|s)*\\b(?: ${rl}\\b)?`, "g"), ` ${Ie}${"abcd"[r]} `);
    }
  }), e = e.replace(/\s+/g, " ").replace(new RegExp(`\\b${yt} ${bt} (${Ie}[a-d])`, "g"), "$1").replace(ch, ` ${n} `).replace(uh, `$1 ${n}`).replace(new RegExp(`\\b(?:pump|buff|boost|grow|strengthen|enhance|power up|beef up)(?:ing|s)? (?:up )?(?=${Ie})`, "g"), ""), e.replace(Xo, " voltron ");
}
const fh = "(?:highe?r?|highest|big|bigger|biggest|large|huge|heavy|expensive|massive|top[- ]end)", va = "(?:mv|cmc|mana values?|converted mana costs?|mana costs?|casting costs?|costed|costs?)", ka = "(?: (creatures?|spells?|instants?|sorcer(?:y|ies)|cards?|stuff|things?|permanents?))?", dh = [
  new RegExp(`\\b${fh}[- ]${va}\\b${ka}`, "g"),
  new RegExp(`\\b(?:[6-9]|1[0-9]|six|seven|eight|nine|ten)(?:\\+|[- ]plus)?[- ](?:drops?|mana|${va})\\b${ka}`, "g"),
  new RegExp(`\\b${va} (?:of )?(?:[6-9]|1[0-9])(?:\\+| or (?:more|greater|higher|above))?${ka}`, "g"),
  /\b(?:expensive|costly|pricey|overcosted) (creatures?)\b/g
], hh = /^(?:spell|instant|sorcer)/, ph = /\b(?:for (?:cheap|less|free|nothing)|at a discount|on the cheap|cheaper|cheaply|discount(?:s|ed|ing)?|costs? (?:me )?(?:much |way |a lot )?less|cost reduc\w*|reduc\w+ (?:(?:the|their|its|my|creature|spell|casting|mana) )*costs?|(?:lower|cut|cutting|lowering) (?:(?:the|their|its|my|casting|mana) )*costs?|under ?cost(?:ed)?|without paying)\b/, mh = /\bhigh mana value creature|\bbig creature|\bbig (?:stuff|things?)\b/, gh = /\b(?:play|cast|creatures?|spells?|artifacts?|enchantments?|permanents?|things?|stuff|cards?|everything)\b/, yh = [["counters", "+1/+1 counter"], ["minus-counters", "-1/-1 counter"], ["proliferate", "proliferate"], ["time-counters", "time counter"], ["experience", "experience counter"], ["energy", "energy"], ["poison", "poison counter"]], bh = new RegExp("(^|[^a-z0-9/+-])(?<!\\b(?:\\d|time|poison|energy|charge|loyalty|lore|oil|shield|stun|rad|quest|verse|age|experience|level|finality|void|infect|toxic|minus|kinds of) )(counters?)(?= *(?:$|[^a-z ])| +(?!(?:their|theirs|everything|anything|every|all|each|target|it|them|that|those|what|whatever|whoever|opponents?|spells?|magic|war|wars|abilit\\w+|enemy|anyone|everyone|people|of all|the) ?))", "g");
function wh(e) {
  const t = e.map((a) => B(a)).filter((a) => !!a), n = yh.find(([a]) => t.some((r) => ol(r).includes("theme:" + a)));
  return n ? { word: n[1], sure: !0 } : { word: "+1/+1 counter", sure: !t.some((a) => a.identity.includes("U")) };
}
function sl(e, t = []) {
  let n = ot(e.toLowerCase()).replace(/[\u201c\u201d]/g, '"').replace(/&/g, " and ").replace(/\s+/g, " ");
  n = ih(n, t), n = Jo(n, t), n = n.replace(/"[^"]*"|[a-z]+/g, (r) => r[0] === '"' ? r : sh(r)), n = Jo(n, t);
  for (const [r, o] of Qd) n = n.replace(r, o);
  n = n.replace(Jd, (r, o, s) => `"power ${o} or ${/^(?:less|lower|under|smaller)$/.test(s) ? "less" : "greater"}"`);
  for (const r of dh) n = n.replace(r, (o, s) => /^[^a-z]*(?:[6-9]|1\d|six|seven|eight|nine|ten)\S* mana$/.test(o) ? o : hh.test(s || "") ? "big spell" : "high mana value creatures");
  const a = kr();
  return n = n.split(/("[^"]*")/).map((r) => r[0] === '"' ? r : r.replace(a.syn, (o, s, i) => s + (a.synMap.get(i) ?? i))).join(""), n = n.replace(/\b(?:big|huge|giant|massive|enormous|gigantic) (?:(?!x\b|and\b|or\b|spells?\b)[a-z]+ )?(creatures?)\b/g, "big $1"), /\bcounters?\b/.test(n) && (n = n.replace(bh, (r, o) => o + wh(t).word)), n.replace(/\s+/g, " ").trim();
}
const xa = /\b(?:no|not|without|dont|do not|doesnt|does not|never|avoid|stop|hate|hating|anti|against|shut down|instead of)\b/, vh = /\b(?:stop|hate|hating|anti|against|shut down)\b/, kh = /* @__PURE__ */ new Set(["otag:graveyard-hate", "otag:counterspell", "role:counter", "otag:tax", "theme:stax", "otag:symmetrical", "role:removal", "otag:spot-removal", "role:wipe", "otag:board-wipe", "otag:pillowfort", "otag:hand-disruption", "otag:fog"]), xh = [[/^(?:otag:(?:self-mill|reanimate|recursion)|theme:graveyard)$/, "otag:graveyard-hate"], [/^(?:theme:spells|otag:cast-trigger)$/, "otag:counterspell"]], Sh = /\b(i want to|id like to|i wanna|my deck should|the deck should|want to)\b/g, Mh = /(?:[,;.!]|\b(?:and then|then|before|after|so that|so|until|while|to|and|by|into)\b)(?=(?:[^"]*"[^"]*")*[^"]*$)/, Ch = /\b(?:give|gift|donate|hand out)\b/, Eh = /\b(?:opponents?|each player|every player|everyone|everybody|the table|other players|the other players)\b/, Rh = /\b(?:cards?|draws?|mana|lands?|life|ramp)\b/, $h = /\b(?:kill|destroy|wipe|sweep|clear|ping|shoot|snipe|pick off|murder|take out|get rid of|deal with)\w*\b/, Lh = /\b(?:tokens?|small|little|tiny|weenies?|x\/1s?|1\/1s?|chump blockers?)\b/, Th = ["theme:gifts", "otag:donate"], Ph = ["theme:group-hug", "otag:group-hug"], Fh = ["theme:pingers", "otag:pinger"], Oh = /\b(?:and then|then|before|after|so that|so|until|while|and|by|into|for|so i can|to (?!(?:my |the |all |each |every |other )*(?:opponents?|players?|everyone|everybody|table)\b))\b/;
function Ah(e) {
  const t = (r) => {
    const o = e.slice(r), s = Oh.exec(o.replace(/^\S+/, (i) => " ".repeat(i.length)));
    return s ? r + s.index : e.length;
  }, n = Ch.exec(e);
  if (n) {
    const r = t(n.index), o = e.slice(n.index, r);
    if (Eh.test(o)) return [{ text: o.trim(), features: Rh.test(o) && !/\btokens?\b/.test(o) ? Ph : Th, role: "engine" }, e.slice(0, n.index) + " , " + e.slice(r)];
  }
  const a = $h.exec(e);
  if (a) {
    const r = t(a.index), o = e.slice(a.index, r);
    if (Lh.test(o) && !/\b(?:my|our|own)\b/.test(o)) return [{ text: o.trim(), features: Fh, role: "engine" }, e.slice(0, a.index) + " , " + e.slice(r)];
  }
  return null;
}
function _h(e, t) {
  const n = ph.exec(e);
  if (!n || !gh.test(e.replace(n[0], " "))) return [];
  const a = mh.test(e);
  if (!a && /^(?:cheaply|for (?:free|nothing)|without paying)$/.test(n[0])) return [];
  t.push([n.index, n.index + n[0].length]);
  const r = /reduc|cut|lower|discount|costs? .*less/.test(n[0]);
  return a ? ["body:discount", "body:big", ...r ? ["otag:cost-reducer"] : [], "theme:cheat"] : ["otag:cost-reducer"];
}
const il = new Set(yi);
function qh(e, t) {
  const n = [];
  let a = [];
  const r = () => {
    a.length && n.push(a.join(" ")), a = [];
  };
  let o = -1;
  for (const s of e.matchAll(/[a-z]+(?:-[a-z]+)*/g)) {
    const i = s.index, l = i + s[0].length, u = t.some(([f, d]) => f < l && d > i) || s[0].length < 3 || s[0].startsWith(Ie) || /ly$/.test(s[0]) || s[0].split("-").every((f) => al.has(f)) || Ln(s[0]).some((f) => il.has(f));
    (u || a.length && i !== o + 1) && r(), u || (a.push(s[0]), o = l);
  }
  return r(), n;
}
const Zo = (e) => e.split(/[,;.!:]|\bbut\b|\bjust\b|\binstead\b|\b(?:and|or)\b(?= (?:no|not|without|dont|never|avoid)\b)/);
function Dh(e, t = []) {
  const n = /* @__PURE__ */ new Set(), a = [], r = sl(e, t);
  let o = r;
  const s = [], i = /* @__PURE__ */ new Set(), l = /* @__PURE__ */ new Set(), u = new Set(Zo(r).flatMap((h) => {
    const y = xa.exec(h), w = Ot(y ? h.slice(0, y.index) : h)[0];
    return w ? [be(w) ?? w] : [];
  }));
  for (let h of Zo(r)) {
    const y = xa.test(h) ? null : Ah(h);
    y && (a.push(y[0]), o = o.replace(h, y[1]), h = y[1]);
    const w = xa.exec(h), x = w ? h.slice(w.index).search(/\band\b/) : -1, b = w ? x < 0 ? h.length : w.index + x : 0, C = (w ? h.slice(0, w.index) + " , " + h.slice(b) : h).replace(Sh, " ");
    if (w) {
      const $ = h.slice(w.index, b), S = vh.test(w[0]), R = Ot($), F = S ? R.filter((O) => kh.has(O)) : [];
      for (const O of R) {
        const D = S && xh.find(([N]) => N.test(O));
        D ? (F.includes(D[1]) || F.push(D[1]), n.add(O)) : !F.includes(O) && (S || !u.has(be(O) ?? O) || be(O) === be(R[0])) && n.add(O), S && O === "otag:graveyard-hate" && ["otag:self-mill", "otag:reanimate", "otag:recursion", "theme:graveyard"].forEach((N) => n.add(N));
      }
      F.length && a.push({ text: $.trim(), features: F, role: "engine" });
    }
    for (const $ of C.replace(Ud, " , $&").split(Mh).map((S) => S == null ? void 0 : S.trim()).filter((S) => !!S && S.length > 1)) {
      const S = [], R = Ot($, S), F = lh($, t), O = _h($, S), D = [.../* @__PURE__ */ new Set([...O, ...R.slice(0, 1), ...F, ...R.slice(1)])].filter((G) => !n.has(G)), N = Gd.test($) || Vd.test($);
      D.forEach((G) => (N ? i : l).add(G)), s.push(...qh($, S)), D.length && a.push({ text: $.replace(/qqcmdr[a-d]/g, "your commander"), features: D, role: "engine" });
    }
  }
  const f = [], d = a.find((h) => h.features.includes("body:table-draw") || h.features.includes("otag:wheel")), m = a.find((h) => h.features.includes("otag:punisher"));
  if (d && m && (m.features = ["body:draw-punish", ...m.features], !/\b(?:help|hug|friend|gift)/.test(r))) {
    f.push("otag:group-hug", "theme:group-hug");
    for (const h of a) h.features = h.features.filter((y) => !f.includes(y));
  }
  for (const h of a) Zd.test(h.text) && (h.role = "finisher");
  if (a.length > 1 && !a.some((h) => h.role === "finisher")) {
    const h = (w) => !/^(?:role:|otag:land-ramp$)/.test(w.features[0]) && Nd(be(w.features.find((x) => x.startsWith("theme:")) ?? w.features[0])), y = a.filter(h).pop();
    y && (y.role = "finisher");
  }
  return {
    steps: a.map((h) => ({ ...h, features: h.features.filter((y) => !n.has(y)) })).filter((h) => h.features.length),
    avoid: [...n],
    tribes: [],
    rest: o,
    light: l.size ? [...i].filter((h) => !l.has(h)) : [],
    unread: [...new Set(s)],
    drop: f
  };
}
function ll(e, t = []) {
  return Dh(e, t);
}
function Wh(e, t = [], n, a = []) {
  const r = e.toLowerCase();
  if (!r.trim()) return [];
  const o = [], s = (h) => {
    o.includes(h) || o.push(h);
  }, i = n || ll(e, a), l = new Set(i.avoid), u = new Set(i.light), f = i.steps.map((h) => h.features), d = f.map((h) => h.filter((y, w) => !u.has(y) || w === 0));
  for (let h = 0; d.some((y) => y[h]); h++) for (const y of d) y[h] && s(y[h]);
  Ot(i.rest ?? sl(e, a)).filter((h) => {
    var y;
    return !l.has(h) && !u.has(h) && !((y = i.drop) != null && y.includes(h));
  }).forEach(s), i.light.forEach(s);
  const m = new Set(t.flatMap((h) => h.typeLine.split(" // ").flatMap((y) => (y.split(" — ")[1] || "").toLowerCase().split(/\s+/)).filter(Boolean)));
  for (const h of i.tribes) (!t.length || m.has(h)) && s("sub:" + h);
  for (const h of r.split(/[^a-z-]+/))
    for (const y of Ln(h)) y.length > 2 && m.has(y) && !Xd.has(y) && s("sub:" + y);
  return o;
}
function Ln(e) {
  const t = [e];
  return e.endsWith("ves") && t.push(e.slice(0, -3) + "f"), e.endsWith("ies") && t.push(e.slice(0, -3) + "y"), e.endsWith("es") && t.push(e.slice(0, -2)), e.endsWith("s") && t.push(e.slice(0, -1)), e === "men" && t.push("man"), t;
}
function es(e, t = [], n = []) {
  const a = ll(e, n), r = e.trim() ? a.avoid : [];
  return { goal: e.trim() || void 0, goalFeatures: Wh(e, t, a), goalAvoid: r.length ? r : void 0, goalLight: a.light.length ? a.light : void 0 };
}
const ts = {
  elf: "Elves",
  dwarf: "Dwarves",
  wolf: "Wolves",
  werewolf: "Werewolves",
  fungus: "Fungi",
  homunculus: "Homunculi",
  merfolk: "Merfolk",
  kithkin: "Kithkin",
  moonfolk: "Moonfolk",
  sheep: "Sheep",
  ox: "Oxen",
  mouse: "Mice",
  octopus: "Octopuses",
  fish: "Fish",
  djinn: "Djinn",
  efreet: "Efreet",
  samurai: "Samurai",
  ninja: "Ninjas",
  azra: "Azra",
  aetherborn: "Aetherborn",
  phyrexian: "Phyrexians",
  faerie: "Faeries",
  zombie: "Zombies",
  lich: "Liches",
  dryad: "Dryads",
  man: "Men",
  hero: "Heroes"
};
function cl(e) {
  const t = e.toLowerCase().replace(/^sub:/, "");
  if (ts[t]) return ts[t];
  const n = t.charAt(0).toUpperCase() + t.slice(1);
  return /(?:s|x|z|ch|sh)$/.test(t) ? n + "es" : /[^aeiou]y$/.test(t) ? n.slice(0, -1) + "ies" : n + "s";
}
function it(e) {
  return /\b(?:Creature|Kindred|Tribal)\b/.test(e.typeLine) ? [...new Set(ke(e).filter((t) => t.startsWith("sub:")))] : [];
}
function xr(e) {
  const t = new Set(Vt(e)), n = e.typeLine.split(" // ");
  for (const a of n) {
    const [r, o] = a.split(/\s+—\s+|\s+-\s+/);
    if (/\bCreature\b/.test(r || ""))
      for (const s of (o || "").split(" ")) s && t.add("sub:" + s.toLowerCase());
  }
  return /\{X\}/.test(e.manaCost || "") && t.add("cost:x"), [...t];
}
function Bh(e) {
  const t = p.steering, n = t.contrast, a = [], r = [];
  let o = 0;
  for (let s = e.history.length - 1; s >= 0 && o < n.window; s--) {
    const i = e.history[s];
    if (He(i)) continue;
    let l, u = 1;
    if (i.kind === "swipe")
      i.dir === "right" ? (l = "pick", i.strong && (u = 1.5)) : i.dir === "left" && (l = "skip", u = i.strong ? 2 : i.learnScale ?? 1);
    else if (i.kind === "add" && !i.quiet || i.kind === "superLike") l = "pick";
    else continue;
    const f = l ? B(i.name) : void 0;
    f && l && (l === "pick" ? a : r).push({ traits: new Set(xr(f)), w: u * Math.pow(0.5, o / (l === "pick" ? n.pickHalfLife : t.halfLife)), id: s }), o++;
  }
  return { picks: a, skips: r };
}
function jh(e, t) {
  const n = /* @__PURE__ */ new Set();
  for (const a of e.traits) (!a.startsWith("sub:") || t.some((r) => r !== e && r.traits.has(a))) && n.add(a);
  return n;
}
function Ih(e, t) {
  const n = [], a = [];
  for (const r of e) (t.has(r) ? n : a).push(r);
  return { shared: n, missing: a };
}
const cn = /* @__PURE__ */ new WeakMap();
function ul(e) {
  const t = p.steering.contrast;
  if (!t.on) return;
  const n = cn.get(e.history);
  if (n !== void 0) return n ?? void 0;
  const { picks: a, skips: r } = Bh(e), o = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map(), l = a.map((m) => jh(m, a));
  for (const m of r) {
    let h;
    if (a.forEach((w, x) => {
      const { shared: b, missing: C } = Ih(l[x], m.traits);
      !b.length || !C.length || (!h || b.length * w.w > h.shared.length * h.w) && (h = { shared: b, missing: C, w: w.w });
    }), !h) continue;
    const y = m.w * Math.min(1, h.w);
    for (const w of h.missing) o.set(w, (o.get(w) || 0) + y);
    for (const w of h.shared)
      s.set(w, (s.get(w) || 0) + y), i.set(w, (i.get(w) || /* @__PURE__ */ new Set()).add(m.id));
  }
  if (!r.some((m) => m.w >= 1.5) && ![...i.values()].some((m) => m.size >= t.minSkips)) {
    cn.set(e.history, null);
    return;
  }
  if (!o.size) {
    cn.set(e.history, null);
    return;
  }
  for (const m of a) {
    if ([...o.keys()].some((y) => m.traits.has(y))) continue;
    const h = [...s.keys()].filter((y) => m.traits.has(y));
    if (h.length) {
      for (const y of h) s.set(y, (s.get(y) || 0) - t.counter * m.w);
      for (const y of o.keys()) o.set(y, (o.get(y) || 0) - t.counter * m.w);
    }
  }
  const f = { want: /* @__PURE__ */ new Map(), decoy: /* @__PURE__ */ new Map() };
  for (const m of /* @__PURE__ */ new Set([...o.keys(), ...s.keys()])) {
    const h = ((o.get(m) || 0) - (s.get(m) || 0)) / t.fullAt;
    h > 0 ? f.want.set(m, Math.min(1, h)) : h < 0 && f.decoy.set(m, Math.min(1, -h));
  }
  const d = f.want.size ? f : void 0;
  return cn.set(e.history, d ?? null), d;
}
function Nh(e, t) {
  const n = p.steering.contrast, a = xr(e);
  let r = 0, o, s = 0;
  for (const i of a) {
    const l = t.want.get(i);
    l && l > r && (r = l, o = i), s = Math.max(s, t.decoy.get(i) || 0);
  }
  return r ? { value: n.pull * r, trait: o } : s ? { value: -n.push * s * Math.max(...t.want.values()) } : { value: 0 };
}
function ns(e, t) {
  if (!t || !e.length) return 1;
  const n = p.steering.contrast;
  let a = 1;
  for (const r of e) a = Math.min(a, t.decoy.get(r) || 0);
  return a > 0 ? Math.max(n.relaxFloor, 1 - a) : 1;
}
function zh(e, t) {
  const n = ul(e);
  if (!n) return !1;
  const a = xr(t), r = p.steering.contrast.blameAt;
  return a.some((o) => (n.decoy.get(o) || 0) >= r) && !a.some((o) => n.want.has(o)) && Math.max(...n.want.values()) >= r;
}
function Gh(e, t) {
  let n = 0;
  for (const a of e.cards) {
    if (a.board !== "main") continue;
    const r = B(a.name);
    r && ze(r).includes(t) && (n += a.qty);
  }
  return n;
}
const as = /* @__PURE__ */ new WeakMap();
function Uh(e) {
  var o, s;
  const t = p.steering.contrast.probe;
  if (!p.steering.contrast.on || !t.on) return;
  const n = as.get(e.history);
  if (n !== void 0) return n ?? void 0;
  let a;
  const r = e.history;
  for (let i = r.length - 1, l = 0; i >= 0 && l < t.length && !a; i--) {
    const u = r[i];
    if (u.kind !== "swipe" && u.kind !== "add" && u.kind !== "superLike" || u.kind === "add" && u.quiet || He(u) || (l++, !(u.kind === "superLike" || u.kind === "add" || u.dir === "right"))) continue;
    const d = B(u.name);
    if (!d) continue;
    const m = ze(d).filter((S) => ml("theme:" + S)).slice(0, t.maxThemes);
    if (m.length < 2 || !(u.kind === "superLike" || u.kind === "swipe" && !!u.strong || !!((s = (o = e.vision) == null ? void 0 : o.perfect) != null && s.includes(u.name))) && !m.some((S) => Gh(e, S) <= t.newThemeUnder)) continue;
    const y = m.map(() => 0), w = m.map(() => 0), x = m.map(() => 0);
    let b = 0;
    for (let S = i + 1; S < r.length; S++) {
      const R = r[S];
      if (R.kind !== "swipe" || He(R)) continue;
      b++;
      const F = B(R.name);
      if (!F) continue;
      const O = ze(F);
      m.forEach((D, N) => {
        O.includes(D) && (y[N]++, R.dir === "right" ? w[N] += R.strong ? 2 : 1 : R.dir === "left" && (x[N] += R.strong ? 2 : R.learnScale ?? 1));
      });
    }
    const C = m.map((S, R) => (1 + w[R]) / (2 + w[R] + x[R])), $ = C.reduce((S, R) => S + R, 0);
    a = { pick: d.name, themes: m, shown: y, share: C.map((S) => S / $), since: b };
  }
  return as.set(e.history, a ?? null), a;
}
function Vh(e, t = 0) {
  const n = p.steering.contrast.probe;
  if (Math.max(...e.share) >= n.settledAt || e.since + t >= n.length) return;
  const a = e.shown.slice();
  let r;
  for (let o = 0; o <= t; o++) {
    const s = a.reduce((u, f) => u + f, 0) + 1;
    let i = -1 / 0, l = 0;
    e.themes.forEach((u, f) => {
      const d = e.share[f] * s - a[f];
      d > i && (i = d, r = u, l = f);
    }), a[l]++;
  }
  return r;
}
const Yh = (e, t) => ke(e).includes("theme:" + t);
function Vt(e) {
  return Mt(e).filter((t) => !t.startsWith("role:") && !t.startsWith("type:") && t !== "theme:transform" && gt(e, t));
}
const rs = /* @__PURE__ */ new WeakMap();
let za = 0;
function Hh() {
  za++;
}
function fl(e) {
  const t = rs.get(e);
  if (t && t.otagKey === za) return t;
  const n = /* @__PURE__ */ new Map();
  for (const r of e) for (const o of /* @__PURE__ */ new Set([...Vt(r), ...it(r)])) n.set(o, (n.get(o) || 0) + 1);
  const a = { n: e.length, df: n, otagKey: za };
  return rs.set(e, a), a;
}
function dl(e, t, n) {
  const { n: a, df: r } = fl(e);
  return (o) => {
    const s = Math.max(1, r.get(o) || 0) / Math.max(1, a);
    return Math.max(n, Math.min(1, Math.log(1 / s) / Math.log(1 / t)));
  };
}
function Kh(e, t) {
  var o, s;
  const n = p.steering.tribe, a = new Set((((o = e.vision) == null ? void 0 : o.goalFeatures) || []).filter((i) => i.startsWith("sub:"))), r = /* @__PURE__ */ new Map();
  for (const i of t) for (const l of it(i)) r.set(l, (r.get(l) || 0) + 1);
  for (const [i, l] of r) {
    const u = p.direction.tribe.common.includes(i.slice(4)) ? n.commonShare : n.minShare;
    l >= n.minPicks && l / Math.max(1, t.length) >= u && a.add(i);
  }
  for (const i of ((s = e.vision) == null ? void 0 : s.offThemes) || []) a.delete(i);
  return a;
}
const hl = (e, t, n) => n != null && n.size ? [.../* @__PURE__ */ new Set([...t, ...it(e).filter((a) => n.has(a))])] : t;
function pl(e, t) {
  const n = p.steering, { n: a, df: r } = fl(t), o = (m) => {
    const h = Math.max(1, r.get(m) || 0) / Math.max(1, a);
    return Math.max(n.commonFloor, Math.min(1, Math.log(1 / h) / Math.log(1 / n.rareShare)));
  }, s = /* @__PURE__ */ new Map(), i = [], l = [];
  for (let m = e.history.length - 1, h = 0; m >= 0 && h < n.window; m--) {
    const y = e.history[m];
    if (He(y) || y.kind !== "swipe" && y.kind !== "add" && y.kind !== "superLike" || y.kind === "add" && y.quiet) continue;
    h++;
    const w = y.kind !== "swipe" || y.dir === "right" ? B(y.name) : void 0;
    w && l.push(w);
  }
  const u = Kh(e, l);
  let f = 0;
  for (let m = e.history.length - 1; m >= 0 && f < n.window; m--) {
    const h = e.history[m];
    if (He(h)) continue;
    let y = 0;
    if (h.kind === "swipe") y = (h.dir === "right" ? h.strong ? n.strongYes : n.accept : h.dir === "up" ? n.maybe : h.strong ? n.strongNo : n.skip) * (h.learnScale ?? 1);
    else if (h.kind === "add") {
      if (h.quiet) continue;
      y = n.add;
    } else if (h.kind === "superLike") y = n.superLike;
    else continue;
    const w = h.kind === "swipe" || h.kind === "add" || h.kind === "superLike" ? h.name : "", x = B(w);
    if (!x) {
      f++;
      continue;
    }
    const b = y * Math.pow(0.5, f / n.halfLife), C = new Set(hl(x, Vt(x), u));
    for (const S of C) s.set(S, (s.get(S) || 0) + b);
    const $ = h.kind === "swipe" && h.dir === "up";
    y > 0 && !$ && i.push({ name: x.name, w: b, feats: C }), f++;
  }
  if (!s.size) return;
  const d = ul(e);
  if (d) for (const [m, h] of d.decoy) {
    const y = s.get(m);
    y && y > 0 && s.set(m, y * (1 - n.contrast.damp * h));
  }
  return { pull: s, accepts: i, idf: o, ...d ? { contrast: d } : {}, ...u.size ? { tribes: u } : {} };
}
function Qh(e, t) {
  const n = p.steering, a = hl(e, Vt(e), t.tribes), r = t.contrast ? Nh(e, t.contrast) : { value: 0 };
  if (!a.length && !r.value) return { value: 0 };
  let o = 0;
  for (const f of a) {
    const d = t.pull.get(f);
    d && (o += d * t.idf(f));
  }
  const s = Math.tanh(o / n.scale + r.value);
  if (r.trait && r.value > 0 && s > 0) return { value: s, wanted: r.trait };
  let i, l, u = 0;
  for (const f of t.accepts) {
    let d = 0, m = 0, h = "";
    for (const y of a) if (f.feats.has(y)) {
      const w = f.w * t.idf(y);
      d += w, (w > m || w === m && y.startsWith("otag:")) && (m = w, h = y);
    }
    d > u && (u = d, i = f.name, l = h);
  }
  return u >= n.reasonMin && s > 0 ? { value: s, because: i, via: l } : { value: s };
}
function ml(e, t) {
  var n;
  return e.startsWith("sub:") ? !!((n = t == null ? void 0 : t.tribes) != null && n.has(e)) : e.startsWith("theme:") && ar(e.slice(6)) && !In(e.slice(6));
}
function Xh(e, t, n, a = !1) {
  var u, f;
  if (!t) return;
  const r = p.steering, o = /* @__PURE__ */ new Set([...((u = e.vision) == null ? void 0 : u.goalFeatures) || [], ...((f = e.vision) == null ? void 0 : f.features) || [], ...a ? [] : e.dismissedThemes || []]), s = /* @__PURE__ */ new Map();
  for (const d of t.accepts) for (const m of d.feats)
    o.has(m) || !ml(m, t) || t.idf(m) < r.sideMinIdf || s.set(m, (s.get(m) || 0) + 1);
  let i, l = 0;
  for (const [d, m] of s) {
    if (m < n) continue;
    const h = (t.pull.get(d) || 0) * t.idf(d);
    h > l && (l = h, i = { feature: d, count: m });
  }
  return i;
}
const os = /* @__PURE__ */ new Map();
function Jh(e) {
  let t = os.get(e);
  if (t) return t;
  const n = p.themeBalance.themes[e];
  if (!n) return;
  const a = (r) => ({ re: r.text.map((o) => new RegExp(o, "im")), types: r.types ? new RegExp(r.types, "i") : void 0, otags: new Set(r.otags) });
  return t = { payoff: a(n.payoff), enabler: a(n.enabler) }, os.set(e, t), t;
}
const Tn = (e) => !!p.themeBalance.themes[e], ss = /* @__PURE__ */ new WeakMap();
function wt(e, t) {
  var i;
  if (e.isLand && !((i = p.themeBalance.themes[t]) != null && i.lands)) return [];
  const n = Je(e);
  let a = ss.get(e);
  (!a || a.v !== n) && ss.set(e, a = { v: n, m: /* @__PURE__ */ new Map() });
  const r = a.m.get(t);
  if (r) return r;
  const o = Jh(t), s = [];
  if (o) {
    const l = e.oracle.replace(/\([^)]*\)/g, ""), u = Ee(e), f = e.isMdfcLand ? e.typeLine.split(" // ")[0] : e.typeLine;
    for (const d of ["payoff", "enabler"]) {
      const m = o[d];
      e.isLand && d === "payoff" && !m.re.some((h) => h.test(l)) || (u.some((h) => m.otags.has(h) && gt(e, "otag:" + h)) || m.re.some((h) => h.test(l)) || m.types && m.types.test(f)) && s.push(d);
    }
  }
  return a.m.set(t, s), s;
}
const is = /* @__PURE__ */ new WeakMap();
function Zh(e, t = B) {
  const n = is.get(e);
  if (n) return n;
  const a = p.themeBalance, r = [...Sr(e).keys.keys()].filter(Tn);
  for (const i of Object.keys(e.themeSteer || {})) Tn(i) && !r.includes(i) && r.push(i);
  const o = e.cards.filter((i) => i.board === "main").map((i) => t(i.name)).filter((i) => !!i), s = r.map((i) => {
    var y;
    const l = [], u = [];
    for (const w of o) {
      const x = wt(w, i);
      x.includes("payoff") && l.push(w), x.includes("enabler") && u.push(w);
    }
    const f = a.themes[i].ratio, d = (y = e.themeSteer) == null ? void 0 : y[i];
    let m, h = 0;
    if (d)
      m = d, h = a.manualNeed;
    else if (l.length + u.length >= a.minCards) {
      const w = l.length, x = u.length, b = f * w, C = x / f;
      x < b * (1 - a.slack) ? (m = "enabler", h = Math.min(1, (b - x) / Math.max(2, b))) : w < C * (1 - a.slack) && (m = "payoff", h = Math.min(1, (C - w) / Math.max(2, C)));
    }
    return { key: i, label: nt(i), payoffs: l, enablers: u, ratio: f, short: m, need: h, asked: d };
  });
  return is.set(e, s), s;
}
function ep(e, t) {
  let n;
  for (const o of Zh(t))
    !o.short || o.need <= 0 || wt(e, o.key).includes(o.short) && (!n || o.need > n.need) && (n = o);
  if (!n) return;
  const a = n.short === "enabler" ? "enablers" : "payoffs", r = n.asked ? `You asked for more ${n.label} ${a}` : `Your ${n.label} deck needs more ${a} (${n.payoffs.length} payoff${n.payoffs.length === 1 ? "" : "s"}, ${n.enablers.length} enabler${n.enablers.length === 1 ? "" : "s"})`;
  return { value: n.need, reason: r };
}
const ee = {
  // Quality = this much play data (EDHREC and your favorites) and the rest what the card does. Matt 2026-12-23:
  // "I want there to be more behind best or worst cards than just what is on EDHREC".
  playShare: 0.4,
  noPlayShare: 0.05,
  // no play data at all
  newDays: 365,
  // cards first printed under this long ago haven't had time to be played: play data counts less...
  newPlayFloor: 0.25,
  // ...down to this share of playShare on release day
  sureFloor: 0.35,
  // text the reader mostly can't make sense of still counts this much (play data fills in)
  baseCost: 1,
  // a card in hand is worth this...
  perMana: 0.85,
  // ...and each mana this: what a card has to do to be a fair deal
  xMana: 3,
  // how sharply over- and under-paying shows (on a log scale)
  center: 0.04,
  // log ratio that reads as 5/10
  body: 0.2,
  // per point of power + toughness
  starBody: 9,
  // power + toughness when it's * (grows with your board)
  unread: 1.1,
  // a line no rule matched
  scaling: 3.5,
  // what X, "for each" and "that many" usually come to
  landScaling: 6,
  // ...when it counts your lands
  scalingMax: 6,
  // a counted effect never counts for more than this many
  often: {
    cast: 4,
    // whenever you cast / something enters / an opponent does
    dies: 3.2,
    upkeep: 3,
    // once each turn cycle
    eachTurn: 4,
    // every player's turn
    entersOrAttacks: 2.4,
    attack: 1.7,
    // whenever it attacks
    combatDamage: 1.5,
    pump: 1.5,
    // a one-creature boost until end of turn, however often it triggers: at most this
    blocked: 0.3,
    targeted: 1,
    tapped: 1.3,
    enters: 1.2,
    // a body comes with it, and it can be blinked or brought back
    leaves: 0.7,
    activated: 3,
    // free ability; less for each mana it costs
    activatedMana: 0.6,
    sacrificeSelf: 0.85,
    plus: 2.5,
    minus: 1,
    ultimate: 0.35,
    // planeswalkers
    chapter: 0.8
  },
  condition: 0.75,
  // "if you control six or more lands", "as long as"
  rareCondition: 0.55,
  // "if this is the second time"
  upgrade: 0.15,
  // "If you have 5 or less life, create five instead": the better version of a line already counted
  oncePerTurn: 0.75,
  mayPay: 0.55,
  // "you may pay {4}{R}{R}. If you do"
  modal: 0.25,
  // each choice past the best adds this share of its worth
  equipCost: 0.12,
  // off an Equipment for each mana of its equip cost
  /** Cards this deck needs to have for the text to matter ("whenever you cast an enchantment spell", "Other Elves"). */
  support: {
    minSpells: 20,
    // judged once the deck has this many spells
    share: 0.12,
    // of its spells: enough
    floor: 0.25,
    // worth left with none of them
    bonus: 0.2
    // extra at twice enough
  },
  keywords: {
    flying: 0.5,
    trample: 0.3,
    haste: 0.5,
    vigilance: 0.2,
    deathtouch: 0.5,
    lifelink: 0.5,
    reach: 0.15,
    menace: 0.25,
    "first strike": 0.25,
    "double strike": 1,
    hexproof: 0.7,
    shroud: 0.6,
    indestructible: 0.9,
    ward: 0.5,
    flash: 0.6,
    prowess: 0.3,
    infect: 0.8,
    cascade: 2.5,
    annihilator: 3,
    storm: 1.5,
    affinity: 1.2,
    convoke: 1,
    buyback: 2,
    flashback: 1,
    backup: 0.8,
    toxic: 0.3,
    defender: -0.6,
    cycling: 0.5,
    unblockable: 0.6,
    delve: 1,
    improvise: 1,
    changeling: 0.2
  },
  drawbacks: [
    { re: /you lose the game|cumulative upkeep|skip your/i, v: -2 },
    { re: /attacks each (?:combat|turn) if able|can't (?:attack|block)(?: or block)?(?: unless|\.|$)/i, v: -0.4 },
    { re: /as an additional cost to cast this spell, (?:sacrifice|discard|tap|exile|return)/i, v: -0.9 },
    { re: /~ enters tapped|doesn't untap during your/i, v: -0.4 },
    { re: /sacrifice ~ unless|sacrifice (?:it|~) at the beginning/i, v: -1.2 }
  ],
  /**
   * Effects, best first within a kind. `per`: worth of each one counted ("draw two cards"); the count is capture group 1.
   * A line can match several kinds; within `label`, only the first match counts.
   */
  effects: [
    // Rules changers
    { re: /take an extra turn/i, v: 5, label: "an extra turn" },
    { re: /additional combat phase/i, v: 3, label: "extra combats" },
    { re: /twice that many|tokens? (?:with flying )?are created instead/i, v: 6, label: "doubling" },
    { re: /triggers? an additional time/i, v: 6, label: "doubling" },
    { re: /double the (?:number|power)/i, v: 2, label: "doubling" },
    { re: /can't attack you unless/i, v: 4.5, label: "keeping attackers off you" },
    { re: /(?:opponents?|each player|players?)[^.]* (?:can't|cost \{?\d+\}? more|enter tapped)/i, v: 3.5, label: "slowing opponents down" },
    { re: /gain control of (?:target|all|that)/i, v: 3.5, label: "stealing" },
    { re: /put that card onto the battlefield under your control/i, v: 2.5, label: "stealing" },
    { re: /(?:permanents|creatures|enchantments) you control (?:gain|have) [^.]*(?:hexproof|indestructible|shroud)/i, v: 3.4, label: "protection" },
    // Removal
    { re: /(?:destroy|exile) (?:all|each)|return all [^.]* to (?:their|its) owner/i, v: 6, label: "a board wipe" },
    { re: /creatures your opponents control get -/i, v: 6, label: "a board wipe" },
    { re: /(?:all|each) creatures? gets? -|damage to each creature/i, v: 4, label: "a board wipe" },
    { re: /(?:exile|destroy) (?:up to \w+ )?(?:other )?target (?:nonland )?permanent/i, v: 3.9, label: "removal" },
    { re: /exile (?:up to \w+ )?(?:other )?target (?!card|player)(?![^.]*you (?:control|own))/i, v: 3.4, label: "removal" },
    { re: /destroy (?:up to \w+ )?(?:other )?target/i, v: 2.9, label: "removal" },
    { re: /damage (?:equal [^.]* )?(?:divided [^.]* )?(?:to|among) (?:any (?:target|number of targets|other target)|[^.]*targets|(?:up to \w+ )?target (?:creature|attacking))/i, v: 1, label: "removal" },
    // sized by its damage (engine)
    { re: /target permanent shuffles/i, v: 3.3, label: "removal" },
    { re: /counter target/i, v: 3.2, label: "a counterspell" },
    { re: /(?:each opponent|target (?:player|opponent)|each player) sacrifices/i, v: 2, label: "removal" },
    { re: /return (?:up to \w+ )?target [^.]*to (?:its|their) owner's hand/i, v: 1.5, label: "bounce" },
    { re: /\bfights?\b/i, v: 1.5, label: "removal" },
    { re: /\bgoad\b/i, v: 1, label: "goading" },
    { re: /doesn't untap|tap (?:up to \w+ )?target/i, v: 0.4, label: "tapping things down" },
    // Cards
    { re: /(?:each player|target opponent each|each) draws? (\w+) cards?/i, v: 0, per: 0.4, label: "cards for everyone" },
    { re: /\bdraws? (a card for each|cards equal|x cards|that many)/i, v: 4.2, label: "card draw" },
    { re: /\bdraws? (an?|one|two|three|four|five|six|seven|\d+) (?:additional )?cards?/i, v: 0, per: 1.3, label: "card draw" },
    { re: /cast (?:any number of )?spells? [^.]*without paying|without paying (?:its|their) mana cost/i, v: 3, label: "free spells" },
    { re: /exile the top [^.]*\. (?:until[^.]*, )?you may (?:play|cast)/i, v: 1.25, label: "extra cards" },
    { re: /(?:play|cast) [^."]*from (?:the top of your library|your graveyard)/i, v: 3.2, label: "extra cards" },
    { re: /return (?:this card|~) from your graveyard/i, v: 0.8, label: "coming back" },
    { re: /cards? [^.]*from your graveyard to the battlefield/i, v: 2.6, label: "bringing cards back" },
    { re: /return (?:up to \w+ )?target card from your graveyard to your hand/i, v: 2.2, label: "bringing cards back" },
    { re: /return [^.]*from your graveyard to your hand/i, v: 1.2, label: "bringing cards back" },
    { re: /reveal|look at the top/i, v: 0.8, label: "digging for cards" },
    // Mana
    { re: /search your library for (?:up to )?(?:x|two|three|that many)[^.]*lands?[^.]*battlefield/i, v: 3.4, label: "ramp" },
    { re: /search your library for[^.]*(?:lands?|forest|plains|island|swamp|mountain)[^.]*battlefield/i, v: 1.9, label: "ramp" },
    { re: /search your library for (?:up to )?[^.]*\blands?\b/i, v: 1, label: "fixing" },
    { re: /search your library for a card\b/i, v: 4, label: "a tutor" },
    { re: /search your library for/i, v: 2.6, label: "a tutor" },
    { re: /play (?:an|two|\w+) additional lands? on each/i, v: 3.2, label: "extra land drops" },
    { re: /play an additional land this turn/i, v: 0.9, label: "extra land drops" },
    { re: /put (?:all|up to two|two|any number of) [^.]*lands?[^.]*onto the battlefield/i, v: 3, label: "ramp" },
    { re: /put (?:a|an|one|up to one) land card[^.]*onto the battlefield/i, v: 1.4, label: "ramp" },
    { re: /untap all lands/i, v: 3, label: "ramp" },
    { re: /\badd [^."]*for each|add x mana/i, v: 2.2, label: "mana" },
    { re: /\badd (?:\{[^}]+\}){2,}|add (?:two|three) mana/i, v: 1.5, label: "mana" },
    { re: /add one mana of any/i, v: 1, label: "mana" },
    { re: /\badd \{|add one mana/i, v: 0.85, label: "mana" },
    { re: /spells? [^.]*costs? (?:\{\w\}|up to)[^.]* less to cast/i, v: 3, label: "cheaper spells" },
    // Boards
    { re: /creates? [^.]*tokens? for each|creates? (?:x|that many)|for each (?:creature |land |\w+ )*(?:token )?you control, create/i, v: 1, label: "tokens" },
    // sized by the token (engine)
    { re: /creates? [^.]*tokens?|\bpopulate\b/i, v: 1, label: "tokens" },
    // sized by the token (engine)
    { re: /\bamass\b|\binvestigate\b/i, v: 0.8, label: "tokens" },
    { re: /creatures you control (?:gain [^.]*)?(?:get|gets) \+x/i, v: 7, label: "a team pump" },
    { re: /(?:creatures|elves|elf creatures|[a-z]+s|[a-z]+ creatures|tokens) you control (?:have|gain|get)[^.]*until end of turn/i, v: 2, label: "a team pump" },
    { re: /(?:creatures?|tokens?|other [^.]*) you control (?:gets?|have|has) \+(\d)/i, v: 0.6, per: 1.9, label: "a team pump" },
    { re: /\+1\/\+1 counters? on each/i, v: 1.8, label: "growing your team" },
    { re: /equipped creature has [^.]*(?:hexproof|shroud|indestructible|protection from)/i, v: 3, label: "protection" },
    { re: /(?:gains?|have|has) [^.]*(?:hexproof|indestructible|protection from)/i, v: 1.2, label: "protection" },
    { re: /can't be (?:countered)/i, v: 0.7, label: "protection" },
    { re: /can't be blocked/i, v: 0.6, label: "evasion" },
    { re: /enters with (?:x|a number of) \+1\/\+1 counters/i, v: 2.6, label: "a body as big as you pay for" },
    { re: /\+1\/\+1 counters? on/i, v: 0.55, label: "a small pump" },
    { re: /(?:equipped|enchanted) creature (?:gets|has)[^.]*lands? you control/i, v: 4.5, label: "a big pump" },
    { re: /(?:equipped|enchanted) creature (?:gets|has)[^.]*(?:for each|equal to)/i, v: 2.6, label: "a big pump" },
    { re: /(?:equipped|enchanted) creature gets \+(\d+)/i, v: 0.4, per: 0.45, label: "a pump" },
    { re: /gets? \+(?:\d+|x)\/\+(?:\d+|x)[^.]*until end of turn|double target creature's power|\bgets? \+\d+\/\+\d+/i, v: 0.35, label: "a small pump" },
    { re: /\bproliferate\b/i, v: 1.1, label: "proliferate" },
    { re: /\bexile\b[^.]*you (?:control|own)[^.]*(?:return|\. return)/i, v: 1.3, label: "blinking" },
    { re: /\bcopy (?:it|that|target)|copy of/i, v: 2, label: "copying" },
    // Players
    { re: /(?:each opponent|opponents) (?:loses?|discards?) (\w+)/i, v: 0.1, per: 0.35, label: "draining opponents" },
    { re: /(\w+) damage to each opponent/i, v: 0.1, per: 0.3, label: "burning opponents" },
    { re: /loses? life equal|damage equal to [^.]* to (?:target|each) (?:player|opponent)/i, v: 1.8, label: "draining opponents" },
    { re: /that player loses|target (?:opponent|player) loses|damage to target (?:player|opponent)/i, v: 0.7, label: "draining opponents" },
    { re: /\bdiscards?\b/i, v: 0.3, label: "discard" },
    { re: /gains? (\w+) life/i, v: 0.05, per: 0.12, label: "life" },
    { re: /\bmills?\b|\bscry\b|\bsurveil\b/i, v: 0.4, label: "card selection" },
    { re: /prevent [^.]*damage/i, v: 0.4, label: "damage prevention" }
  ]
}, tp = (e) => Math.max(0, Math.min(1, e)), np = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }, vn = (e) => {
  if (!e) return 1;
  const t = np[e.toLowerCase()] ?? (/^\d+$/.test(e) ? Number(e) : ee.scaling);
  return Math.min(t, ee.scalingMax);
}, gl = (e) => (e.match(/\{([^}]+)\}/g) || []).reduce((t, n) => {
  const a = n.slice(1, -1);
  return t + (/^\d+$/.test(a) ? Number(a) : a === "T" || a === "Q" ? 0 : a === "X" ? 2 : 1);
}, 0);
function ap(e) {
  let t = Ge(e).replace(/\([^)]*\)/g, "");
  const n = e.name.split(" // ")[0], a = [n, ...n.includes(",") ? [n.split(",")[0]] : []];
  for (const r of a) t = t.split(r).join("~");
  return t.replace(/\bthis (?:creature|artifact|enchantment|equipment|aura|permanent|vehicle|land|saga|class)\b/gi, "~");
}
function ls(e, t) {
  const n = ee.often;
  let a = e, r = 1, o = !1;
  const s = /^([+\u2212-]?\d+|[\u2212-]X):/.exec(e), i = /^([^."\u2022]*?):\s*(.*)$/s.exec(e);
  if (s) {
    const l = Number(s[1].replace("−", "-"));
    r = l >= 0 ? n.plus : l <= -6 ? n.ultimate : n.minus, a = e.slice(s[0].length), o = l >= 0;
  } else if (i && /\{|sacrifice|discard|tap |pay |exile|remove/i.test(i[1])) {
    const l = i[1], u = gl(l);
    a = i[2], /sacrifice ~|exile ~/i.test(l) ? r = n.sacrificeSelf / (1 + 0.15 * u) : (r = n.activated / (1 + n.activatedMana * u), o = u <= 3, /sacrifice|discard|tap (?:an|two|\w+) untapped/i.test(l) && (r *= 0.7));
  } else if (/\bat the beginning of\b/i.test(e))
    r = /at the beginning of (?:each|every)/i.test(e) ? n.eachTurn : n.upkeep, o = !0;
  else if (/\bwhenever\b/i.test(e)) {
    const l = /\bwhenever ([^,]*),?/i.exec(e)[1];
    r = /becomes? blocked|\bblocks?\b|dealt damage/i.test(l) ? n.blocked : /combat damage/i.test(l) ? n.combatDamage : /targets? ~|becomes? the target/i.test(l) ? n.targeted : /becomes? tapped/i.test(l) ? n.tapped : /\bdies?\b|leaves? the/i.test(l) ? n.dies : /~ enters or attacks/i.test(l) ? n.entersOrAttacks : /(?:~|creature|you) attacks?/i.test(l) ? n.attack : n.cast, a = e.slice(e.toLowerCase().indexOf("whenever") + 9 + l.length), o = !0;
  } else if (/\bwhen\b/i.test(e)) {
    const l = /\bwhen ([^,]*),?/i.exec(e)[1];
    r = /dies|leaves/i.test(l) ? n.leaves : n.enters, a = e.slice(e.toLowerCase().indexOf("when") + 5 + l.length);
  } else /^\s*[IV]+(?:, [IV]+)*\s*\u2014/.test(e) && (r = n.chapter);
  return !t && /only once each turn|only one of these|first time each turn/i.test(e) && (r *= ee.oncePerTurn), /you may pay \{/i.test(a) && (r *= ee.mayPay), /\bif (?:you (?:control|have)|an opponent|that player|there are|this is|~)|\bas long as\b|only if/i.test(e) && (r *= ee.condition), /\bif this is the (?:second|third)/i.test(e) && (r *= ee.rareCondition), /^if (?!an effect|one or more)[^.]*\binstead\b/i.test(e) && !/\bwould\b/i.test(e) && (r *= ee.upgrade), { n: r, effect: a, repeats: o };
}
function rp(e) {
  const t = /creates? (?:up to )?(\w+)?/i.exec(e), n = /(\d+|x)\/(\d+|x)/i.exec(e), r = /for each|equal to|x tokens/i.test(e) || /creates? (?:x|that many)/i.test(e) ? /lands? you control/i.test(e) ? ee.landScaling : ee.scaling : vn(t == null ? void 0 : t[1]), o = n ? /x/i.test(n[0]) ? 6 : Number(n[1]) + Number(n[2]) : 0, s = /copy of/i.test(e) ? 2 : n ? 0.3 + 0.25 * o + (/flying/i.test(e) ? 0.3 : 0) : /treasure/i.test(e) ? 1 : /clue|map|lander/i.test(e) ? 0.8 : 0.5;
  return Math.min(r, ee.scalingMax) * s;
}
function op(e, t, n) {
  if (e.label === "tokens" && /create/i.test(n)) return rp(n.slice(t.index));
  if (e.label === "removal" && /damage/i.test(t[0])) {
    const a = /deals? (\w+)(?: damage)|damage equal/i.exec(n);
    return Math.min(3, 0.55 * (a != null && a[1] ? vn(a[1]) : ee.scaling));
  }
  if (e.label === "a small pump") {
    const a = /\+(\d+|x)\/\+(\d+|x)/i.exec(n), r = e.v * (a ? Math.max(1, Math.min(4, vn(a[1]))) : 2);
    return /double|x\/\+x/i.test(n) ? r * 0.8 : r;
  }
  return e.v + (e.per ? e.per * vn(t[1]) : 0);
}
const sp = new Set("Forest Island Swamp Mountain Plains Treasure Food Clue Map Blood Lander Then If When Whenever You Your Each Target Until The That It Its They Those This At As Equip Ward Landfall Constellation Create Search Return Exile Destroy Draw Add Put Other Another Choose Phyrexian Commander Role Ring Class Level".split(" ")), ip = /(?:whenever (?:you cast|~ or another|another|an?|one or more)|for each|number of|other|another|with an?|search your library for an?) (?:\w+ ){0,3}?(artifact|enchantment|instant|sorcery|equipment|aura|planeswalker|vehicle)s?\b[^.,]*/i, lp = (e) => e.replace(/lves$/, "lf").replace(/rves$/, "rf").replace(/ies$/, "y").replace(/(ch|sh|x|ss)es$/, "$1").replace(/([^s])s$/, "$1").toLowerCase(), cp = /\bbecomes? (?:an? |\d|x\/)[^."]*|(?:\bis|\bare|'s|'re) [^.,"]*\bin addition to (?:its|their) other[^.,"]*|\bexcept (?:it's|it is|they're|its|the token)\b[^."]*|\bamass \w+/gi;
function cs(e, t) {
  var s;
  const n = e.replace(cp, "").replace(/creates? [^.]*?tokens?[^.]*/gi, "").replace(/[^.]*(?:destroy|exile|counter) (?:up to \w+ )?(?:other )?target[^.]*/gi, "").replace(/[^.]*opponent[^.]*/gi, ""), a = [...n.matchAll(new RegExp("(?<=[a-z,~}] )([A-Z][a-z]{2,})\\b", "g"))].map((i) => i[1]).filter((i) => !sp.has(i));
  if (a.length) {
    const i = [...new Set(a.map(lp))], l = i.filter((u) => t.includes(u) || yl.has(u));
    if (l.length) return { keys: l, label: ((s = a[i.indexOf(l[0])]) == null ? void 0 : s.replace(/s$/, "")) ?? l[0] };
  }
  const r = ip.exec(n);
  if (!r) return;
  const o = [...new Set([...r[0].matchAll(/\b(artifact|enchantment|instant|sorcery|equipment|aura|planeswalker|vehicle)/gi)].map((i) => i[1].toLowerCase()))];
  return { keys: o, label: o[0] };
}
const yl = /* @__PURE__ */ new Set(), up = (e) => e.split(" // ").flatMap((t) => (t.split(" — ")[1] || "").split(" ")).filter(Boolean).map((t) => t.toLowerCase()), us = /* @__PURE__ */ new WeakMap();
function bl(e) {
  const t = us.get(e);
  if (t) return t;
  for (const w of up(e.typeLine)) yl.add(w);
  const n = e.typeLine.split(" // ")[0], a = /\b(?:Instant|Sorcery)\b/.test(n), r = e.typeLine.toLowerCase();
  let o = 0, s = 0, i = 0;
  if (/\bCreature\b/.test(n)) {
    const w = Number(e.power), x = Number(e.toughness), b = e.power === void 0 ? e.mv * 1.8 : Number.isFinite(w) && Number.isFinite(x) ? w + x : ee.starBody;
    o += ee.body * b;
  }
  const l = [];
  let u = [], f;
  const d = () => {
    f && (u.sort((w, x) => x - w), f.worth = u.reduce((w, x, b) => w + (b ? x * ee.modal : x), 0), l.push(f)), u = [], f = void 0;
  };
  let m = 1, h = !1;
  for (const w of ap(e).split(`
`)) {
    let x = w.trim().replace(/^(?!I|V)[A-Z][\w' ]{2,30} \u2014 (?=[A-Z{])/, "");
    if (!x || /^\/\/$/.test(x)) continue;
    const b = /^(?:\u2022|\+ (?:\{[^}]+\})+ \u2014)/.test(x);
    if (b || d(), !b && x.length < 60 && !/[.:]/.test(x.replace(/\{[^}]*\}/g, ""))) {
      if (/^equip\b(?! legendary)/i.test(x)) {
        o -= ee.equipCost * Math.max(0, gl(x) - 1);
        continue;
      }
      const H = Object.keys(ee.keywords).filter((q) => new RegExp(`\\b${q}\\b`, "i").test(x));
      if (H.length || /^(?:enchant|equip) /i.test(x)) {
        for (const q of H) o += ee.keywords[q];
        continue;
      }
    }
    if (/choose (?:one|two|any|up to)[^.]*$|choose one or/i.test(x)) {
      const I = ls(x, a);
      m = I.n, h = I.repeats;
      continue;
    }
    x = x.replace(/^\u2022 /, "");
    const { n: C, effect: $, repeats: S } = ls(x, a), R = b ? C * m : C;
    for (const I of ee.drawbacks) I.re.test(x) && (o += I.v);
    if (/^as an additional cost/i.test(x)) continue;
    let F = 0, O = 0, D;
    const N = /* @__PURE__ */ new Set();
    let G = $;
    for (const I of ee.effects) {
      if (N.has(I.label)) continue;
      const H = I.re.exec(G);
      if (!H) continue;
      N.add(I.label);
      let q = op(I, H, G);
      I.label === "a small pump" && /until end of turn/i.test(G) && (q *= Math.min(1, ee.often.pump / R)), F += q, q > O && (O = q, D = I.label), G = G.slice(0, H.index) + " ; " + G.slice(H.index + H[0].length);
    }
    const _ = Math.min(1, x.length / 40);
    i += _, N.size ? s += _ : F = ee.unread / Math.max(1, R / 1.5), F *= R, b ? (u.push(F), (!f || F >= Math.max(...u)) && (f = { worth: F, label: D, repeats: h || S, needs: cs(x, r) })) : l.push({ worth: F, label: D, repeats: (S || !a && C === 1 && !/\bwhen\b/i.test(x)) && !/until end of turn/i.test(a ? x : ""), needs: cs(x, r) });
  }
  d();
  const y = { lines: l, flat: o, sure: i ? s / i : 1 };
  return us.set(e, y), y;
}
const fs = /* @__PURE__ */ new WeakMap();
function fp(e) {
  const t = fs.get(e);
  if (t) return t;
  const n = /* @__PURE__ */ new Map(), a = /* @__PURE__ */ new Set();
  let r = 0, o = !1;
  const s = e.cards.filter((l) => l.board === "main");
  for (const [l, u] of [...e.commanders.map((f) => [f, 1]), ...s.map((f) => [f.name, f.qty])]) {
    const f = B(l);
    if (!f) {
      o = !0;
      continue;
    }
    if (!f.isLand) {
      a.add(f.name), r += u;
      for (const d of wl(f)) n.set(d, (n.get(d) || 0) + u);
    }
  }
  const i = { spells: r, n, names: a };
  return o || fs.set(e, i), i;
}
const ds = /* @__PURE__ */ new WeakMap();
function wl(e) {
  let t = ds.get(e);
  if (t) return t;
  t = new Set(e.typeLine.toLowerCase().split(/[^a-z'-]+/).filter(Boolean));
  for (const n of e.oracle.matchAll(/creates? [^.]*?([A-Z][a-z]+(?: [A-Z][a-z]+)*) (?:artifact |enchantment )*creature tokens?/g)) for (const a of n[1].split(" ")) t.add(a.toLowerCase());
  return ds.set(e, t), t;
}
const vl = (e) => {
  var t;
  return e.mv + ee.xMana * (((t = e.manaCost.split(" // ")[0].match(/\{X\}/g)) == null ? void 0 : t.length) ?? 0);
}, kl = (e, t) => {
  const n = ee.baseCost + ee.perMana * t;
  return 1 / (1 + Math.exp(-2.3 * (Math.log(Math.max(0.15, e) / n) - ee.center)));
}, dp = (e) => e.reduce((t, n) => n.label && (!t || n.worth > t.worth) ? n : t, void 0), hs = /* @__PURE__ */ new WeakMap();
function xl(e) {
  let t = hs.get(e);
  if (t) return t;
  const n = bl(e), a = dp(n.lines);
  return t = { v: kl(n.flat + n.lines.reduce((r, o) => r + o.worth, 0), vl(e)), sure: n.sure, label: a == null ? void 0 : a.label, repeats: a == null ? void 0 : a.repeats }, hs.set(e, t), t;
}
function hp(e, t) {
  const n = xl(e), a = bl(e), r = ee.support;
  if (!a.lines.some((f) => f.needs)) return n;
  const o = fp(t);
  if (o.spells < r.minSpells) return n;
  const s = Math.max(3, r.share * o.spells);
  let i = a.flat, l, u = 0;
  for (const f of a.lines) {
    if (!f.needs) {
      i += f.worth;
      continue;
    }
    const d = f.needs.keys.reduce((y, w) => y + (o.n.get(w) || 0) - (o.names.has(e.name) && wl(e).has(w) ? 1 : 0), 0), m = Math.max(0, d) / s, h = f.worth * (m < 1 ? r.floor + (1 - r.floor) * m : 1 + r.bonus * Math.min(1, m - 1));
    i += h, m < 0.6 && f.worth - h > u && (u = f.worth - h, l = { label: f.needs.label, have: Math.max(0, d) });
  }
  return { ...n, v: kl(i, vl(e)), missing: l };
}
function pp(e, t, n = Date.now()) {
  if (!t) return ee.noPlayShare;
  const a = e.released ? Date.parse(e.released) : NaN;
  return Number.isFinite(a) ? ee.playShare * (ee.newPlayFloor + (1 - ee.newPlayFloor) * tp((n - a) / (ee.newDays * 864e5))) : ee.playShare;
}
function Sl(e, t, n, a) {
  const r = pp(e, n), o = (1 - r) * Math.max(ee.sureFloor, a.sure);
  return (r * t + o * a.v) / (r + o);
}
const mp = (e) => Math.max(0, Math.min(1, e)), Sa = (e) => 1 / (1 + Math.exp(-e)), Re = () => p.quality;
function Ml(e, t = {}) {
  const n = Re(), a = e.edhrecRank;
  let r = a ? 1 / (1 + Math.exp(n.rankSlope * (Math.log10(a) - Math.log10(n.rankMid)))) : n.noRank, o = a ? "rank" : "none", s;
  const i = t["edhrec.inclusion"], l = t["edhrec.theme"], u = t["userDecks.frequency"], f = (d, m, h) => {
    if (!d || d <= 0) return;
    const y = Math.sqrt(Math.min(1, d / m));
    y > r + 1e-9 && (r = y, o = h, s = d);
  };
  return f(i, n.inclusionFull, "commander"), f(l, n.themeInclusionFull, "theme"), f(u, n.favoriteFull, "favorites"), { v: r, why: o, inclusion: s };
}
function Cl(e, t = {}, n) {
  const a = Ml(e, t);
  return Sl(e, a.v, a.why !== "none", xl(e));
}
const ps = /* @__PURE__ */ new WeakMap();
function Ga(e) {
  const t = Je(e), n = ps.get(e);
  if (n && n.v === t) return n.jobs;
  const a = at(e).map((r) => "theme:" + r);
  for (const r of xe(e)) a.push("role:" + r);
  for (const r of Mt(e)) r.startsWith("sub:") && St(e, r) && a.push(r);
  return ps.set(e, { v: t, jobs: a }), a;
}
const El = (e) => Math.min(8, Math.max(0, Math.round(e))), ms = /* @__PURE__ */ new WeakMap();
let Tt;
function Rl(e, t) {
  const n = $l(e, t);
  for (; ; ) {
    const a = n.next();
    if (a.done) return a.value;
  }
}
function* $l(e, t, n = 1 / 0) {
  var l;
  const a = Li(), r = ms.get(e);
  if (r && r.pool === t && r.stamp === a) return r.idx;
  const o = /* @__PURE__ */ new Map();
  let s = n < 1 / 0 ? performance.now() : 0;
  for (let u = 0; u < e.length; u++) {
    n < 1 / 0 && (u & 15) === 15 && performance.now() - s > n && (yield, s = performance.now());
    const f = e[u];
    if (f.isLand) continue;
    const d = Cl(f, (l = t == null ? void 0 : t.get(f.name)) == null ? void 0 : l.signals), m = El(f.mv);
    for (const h of /* @__PURE__ */ new Set([...Ga(f), ...it(f)])) {
      let y = o.get(h);
      y || o.set(h, y = Array.from({ length: 9 }, () => [])), y[m].push(d);
    }
  }
  for (const u of o.values()) for (const f of u) f.sort((d, m) => d - m);
  const i = { byJob: o };
  return ms.set(e, { pool: t, stamp: a, idx: i }), Tt = { cards: e, idx: i }, i;
}
function gp(e, t) {
  return Tt && e.length && Tt.cards[0] === e[0] && Tt.cards.length <= e.length ? Tt.idx : Rl(e, t);
}
function yp(e, t) {
  let n = 0, a = e.length;
  for (; n < a; ) {
    const o = n + a >> 1;
    e[o] < t - 1e-9 ? n = o + 1 : a = o;
  }
  let r = n;
  for (; r < e.length && e[r] <= t + 1e-9; ) r++;
  return [n, r - n];
}
function bp(e, t, n, a) {
  const r = e.byJob.get(t);
  if (!r) return;
  const o = El(n), s = Re().mvWindow;
  let i = 0, l = 0, u = 0;
  for (let f = Math.max(0, o - s); f <= Math.min(8, o + s); f++) {
    const [d, m] = yp(r[f], a);
    i += d, l += m, u += r[f].length;
  }
  if (!(u < Re().minPeers))
    return (i + 0.5 * Math.max(0, l - 1)) / Math.max(1, u - 1);
}
const Ua = (e) => be(e) ?? e, wp = (e) => /^(theme|otag|kw|sub|body):/.test(e), gs = /* @__PURE__ */ new WeakMap(), un = /* @__PURE__ */ new Map();
function Sr(e) {
  const t = gs.get(e);
  if (t) return t;
  const n = /* @__PURE__ */ new Map(), a = (u) => {
    if (!wp(u)) return;
    const f = Ua(u), d = n.get(f) || [];
    d.includes(u) || d.push(u), n.set(f, d);
  }, r = e.vision, o = new Set(((r == null ? void 0 : r.offThemes) || []).map(Ua));
  for (const u of [...(r == null ? void 0 : r.goalFeatures) || [], ...(r == null ? void 0 : r.features) || [], ...(r == null ? void 0 : r.starred) || []]) a(u);
  for (const u of e.commanders) {
    const f = B(u);
    if (!f) continue;
    for (const m of at(f)) a("theme:" + m);
    const d = { ...f, oracle: f.oracle.replace(/create[^.]*tokens?/gi, "") };
    for (const m of Mt(f)) m.startsWith("sub:") && St(d, m) && a(m);
  }
  const s = Re().fit.affinityActiveAt;
  for (const [u, f] of Object.entries(e.affinity || {})) f >= s && (u.startsWith("theme:") || u.startsWith("otag:") && !rr(u.slice(5))) && be(u) && a(u);
  for (const u of vp(e)) a("theme:" + u);
  for (const u of o) n.delete(u);
  const i = [...n.entries()].map(([u, f]) => u + "=" + f.join(",")).sort().join("|");
  let l = un.get(i);
  return l || (un.size > 20 && un.clear(), un.set(i, l = { keys: n })), gs.set(e, l), l;
}
function vp(e, t = B) {
  const n = p.themeBalance.fromDeck, a = /* @__PURE__ */ new Map();
  let r = 0;
  for (const o of e.cards) {
    if (o.board !== "main") continue;
    const s = t(o.name);
    if (!(!s || s.isLand)) {
      r += o.qty;
      for (const i of at(s)) In(i) || a.set(i, (a.get(i) || 0) + o.qty);
    }
  }
  return [...a.entries()].filter(([, o]) => o >= n.min && o >= n.share * r).sort((o, s) => s[1] - o[1]).slice(0, n.max).map(([o]) => o);
}
function kp(e, t, n) {
  const a = Re().fit;
  if (ar(t)) {
    const o = zt(e).find((s) => s.key === t);
    return !o && n.some((s) => s.startsWith("body:")) && Ni(e).some((s) => n.includes(s)) ? { v: a.leans, level: "leans" } : o ? o.why.length === 1 && o.why[0] === "once" ? { v: a.once, level: "once" } : at(e).includes(t) ? o.score >= 2.5 ? { v: a.payoff, level: "payoff" } : { v: a.leans, level: "leans" } : { v: a.touches, level: "touches" } : { v: 0, level: "none" };
  }
  if (t.startsWith("sub:"))
    return St(e, t) ? { v: a.tribeCares, level: "tribe" } : ke(e).includes(t) ? { v: a.tribeBody, level: "body" } : { v: 0, level: "none" };
  const r = Ne(e, n);
  return n.some((o) => r.includes(o)) ? { v: a.tag, level: "tag" } : { v: 0, level: "none" };
}
function xp(e, t) {
  return Tn(t) && wt(e, t).includes("enabler") ? { v: Re().fit.enabler, level: "enabler" } : { v: 0, level: "none" };
}
const ys = /* @__PURE__ */ new WeakMap();
function Sp(e, t) {
  let n = ys.get(t);
  n || ys.set(t, n = /* @__PURE__ */ new WeakMap());
  const a = Je(e), r = n.get(e);
  if (r && r.v === a) return r.hits;
  const o = [];
  for (const [s, i] of t.keys) {
    let l = kp(e, s, i);
    const u = l.v < Re().fit.enabler ? xp(e, s) : void 0;
    u && u.v > l.v && (l = u), l.v > 0 && o.push({ k: s, ...l });
  }
  return o.sort((s, i) => i.v - s.v), n.set(e, { v: a, hits: o }), o;
}
function Ll(e, t, n = {}) {
  var d, m, h, y;
  const a = Re().fit, r = Sr(t), o = Sp(e, r);
  let s = o.length ? Math.min(1, o[0].v + a.secondHit * (o.length - 1)) : 0, i = ((d = o[0]) == null ? void 0 : d.level) ?? "none", l = (m = o[0]) == null ? void 0 : m.k;
  const u = [
    [(n.lookingFor ?? 0) >= p.lookingFor.minToShow ? n.lookingFor : 0, "similar"],
    [n.concept ?? 0, "concept"],
    [(n["edhrec.theme"] ?? 0) > 0 ? a.themePage + (n["edhrec.theme"] ?? 0) : 0, "page"],
    [(n["edhrec.synergy"] ?? 0) >= a.synergyFrom ? a.synergyBase + (n["edhrec.synergy"] ?? 0) : 0, "synergy"]
  ];
  for (const [w, x] of u) w > s + 1e-9 && (s = mp(w), i = x, l = void 0);
  return { v: r.keys.size > 0 || u.some(([w]) => w > 0) ? s : void 0, key: l, level: i, matched: o.map((w) => w.k), themeKey: (h = o[0]) == null ? void 0 : h.k, themeLevel: (y = o[0]) == null ? void 0 : y.level };
}
const Mp = (e) => Re().barBySpice[Math.min(5, Math.max(1, e.spice ?? p.spice.unsetDefault))] ?? 4;
function Cp(e, t) {
  const n = e.qualityBars;
  if (!n) return 0;
  const a = t.map((r) => n[r]).filter((r) => typeof r == "number");
  return a.length ? Math.max(...a) : 0;
}
const bs = /* @__PURE__ */ new WeakMap();
function Ep(e) {
  let t = bs.get(e);
  return t === void 0 && bs.set(e, t = e.cards.reduce((n, a) => n + (a.board === "main" ? 1 : 0), 0)), t;
}
function Mr(e, t, n, a = (t == null ? void 0 : t.signals) || {}, r) {
  const o = Re(), s = a === (t == null ? void 0 : t.signals) || !t ? a : { ...t.signals, ...a };
  if (e.isLand) return { quality: 5, bar: 0, qGate: 1, fGate: 1, pop: 0.5, popWhy: "none", fitLevel: "none", themeKeys: [] };
  const i = Ml(e, s), l = hp(e, n), u = Sl(e, i.v, i.why !== "none", l), f = Ll(e, n, s);
  let d, m;
  if (r) {
    const O = [.../* @__PURE__ */ new Set([...Ga(e), ...it(e).filter((N) => f.matched.includes(N))])], D = O.filter((N) => f.matched.includes(Ua(N)));
    for (const N of D.length ? D : O) {
      const G = bp(r, N, e.mv, u);
      G !== void 0 && (d === void 0 || G > d) && (d = G, m = N);
    }
  }
  let h = 10 * ((1 - o.relativeShare) * u + o.relativeShare * (d ?? u));
  e.gameChanger && (h = Math.max(h, o.gameChangerMin));
  const y = f.matched.slice();
  for (const O of Ga(e)) O.startsWith("theme:") && !y.includes(O.slice(6)) && y.push(O.slice(6));
  const w = Mp(n) + Cp(n, y), x = o.gateFloor + (1 - o.gateFloor) * Sa((h - w) / o.gateWidth), b = o.fit, C = f.v === void 0 ? void 0 : 10 * f.v, $ = C === void 0 ? 1 : b.gateFloor + (1 - b.gateFloor) * Sa((C - b.bar) / b.gateWidth), S = b.taste, R = S.early + (S.late - S.early) * Math.min(1, Ep(n) / S.by), F = C === void 0 ? 1 : R + (1 - R) * Sa((C - b.bar) / b.gateWidth);
  return { quality: h, fit: C, bar: w, qGate: x, fGate: $, tGate: F, pop: i.v, popWhy: i.why, strength: l, inclusion: i.inclusion, rel: d, peerJob: m, fitKey: f.key, fitLevel: f.level, themeFitKey: f.themeKey, themeFitLevel: f.themeLevel, themeKeys: y };
}
function Rp(e) {
  const t = Re().learning, n = e.fit;
  return e.quality >= t.goodQuality && (n === void 0 || n >= t.onTheme) ? "soft" : n === void 0 ? e.quality < t.goodQuality ? "quality" : "fit" : e.quality < n ? "quality" : "fit";
}
const $p = (e) => e === "quality" ? Re().learning.qualityNoThemeShare : e === "soft" ? Re().learning.softNoThemeShare : 1;
function Lp(e, t, n, a, r) {
  const o = Re().learning;
  if (!t.themeKeys.length) return;
  let s = 0;
  if (n === "left" && r === "quality" ? s = a ? o.strongRaise : o.raise : n === "right" && t.quality < t.bar && (s = -o.lower), !s) return;
  const i = { ...e.qualityBars || {} };
  for (const l of t.themeKeys) i[l] = Math.max(-o.maxLower, Math.min(o.maxRaise, (i[l] || 0) + s));
  return i;
}
function Tl(e) {
  var n;
  const t = [];
  for (let a = e.history.length - 1; a >= 0; a--) {
    const r = e.history[a];
    if (!He(r)) {
      if (r.kind === "add" || r.kind === "swipe" && r.dir !== "left") break;
      r.kind === "swipe" && !((n = B(r.name)) != null && n.isLand) && t.push(r.name);
    }
  }
  return t;
}
const Tp = (e) => Tl(e).length;
function Pp(e, t = 0) {
  const n = p.dryRun, a = Tp(e);
  return n.after > 0 && a >= n.after && (a + t - n.after) % n.every < n.cards;
}
function Fp(e, t, n = 0) {
  if (!Pp(t, n)) return;
  const a = p.dryRun;
  let r = e.filter((d) => {
    var m;
    return !d.card.isLand && !d.signals.goalAvoid && ((m = d.grades) == null ? void 0 : m.fitKey) && d.grades.quality >= a.minQuality && (d.grades.fit ?? 0) >= a.minFit;
  });
  if (!r.length) return;
  const o = t.vision, s = new Set([...(o == null ? void 0 : o.goalFeatures) || [], ...(o == null ? void 0 : o.features) || [], ...(o == null ? void 0 : o.starred) || []].map((d) => be(d) ?? d)), i = r.filter((d) => s.has(d.grades.fitKey));
  i.length && (r = i);
  const l = /* @__PURE__ */ new Map();
  if (Sr(t).keys.size > 1)
    for (const d of Tl(t)) {
      const m = B(d), h = m ? Ll(m, t).key : void 0;
      h && l.set(h, (l.get(h) || 0) + 1);
    }
  const u = (d) => l.get(d.grades.fitKey) || 0, f = (d) => d.score + Math.max(0, -(d.signals.steer ?? 0)) * p.weights.steer;
  return r.reduce((d, m) => (u(m) - u(d) || f(d) - f(m)) < 0 ? m : d);
}
function Cr(e) {
  return e ? Math.max(0, e.decks.length - (e.picks || 0) * p.rejected.pickForgives) : 0;
}
function Op(e, t) {
  var r;
  const n = p.rejected;
  if (!n.on) return 0;
  const a = Cr((r = e.rejected) == null ? void 0 : r[t]);
  return a < n.minDecks ? 0 : Math.min(n.maxSteps, a - n.minDecks + 1);
}
function Ap(e) {
  const t = Object.keys(e);
  if (t.length <= p.rejected.maxCards) return e;
  const n = t.sort((a, r) => e[r].at - e[a].at).slice(0, p.rejected.maxCards);
  return Object.fromEntries(n.map((a) => [a, e[a]]));
}
function _p(e, t, n, a = Date.now()) {
  const r = e == null ? void 0 : e[t];
  return r != null && r.decks.includes(n) ? { ...e, [t]: { ...r, at: a } } : Ap({ ...e, [t]: { decks: [...(r == null ? void 0 : r.decks) || [], n].slice(-20), ...r != null && r.picks ? { picks: r.picks } : {}, at: a } });
}
function qp(e, t, n = Date.now()) {
  const a = e == null ? void 0 : e[t];
  return !a || Cr(a) === 0 ? e : { ...e, [t]: { ...a, picks: (a.picks || 0) + 1, at: n } };
}
const Pn = {
  white: "w",
  blue: "u",
  black: "b",
  red: "r",
  green: "g",
  colorless: "c",
  azorius: "wu",
  dimir: "ub",
  rakdos: "br",
  gruul: "rg",
  selesnya: "gw",
  orzhov: "wb",
  izzet: "ur",
  golgari: "bg",
  boros: "rw",
  simic: "gu",
  esper: "wub",
  grixis: "ubr",
  jund: "brg",
  naya: "rgw",
  bant: "gwu",
  abzan: "wbg",
  jeskai: "urw",
  sultai: "bgu",
  mardu: "rwb",
  temur: "gur"
}, Dp = new Set("a an the and or of for to in on with that which who i im my me want wanting looking look find show some any good best great cards card deck decks fit fits fitting into color colors colour identity mono only just like similar stuff things ones type types spells spell mana commander edh".split(" ")), Wp = /* @__PURE__ */ new Set(["big", "cheat", "attack", "copy", "chaos", "lands", "spells", "flash", "untap", "party"]);
(() => {
  var n;
  const e = /* @__PURE__ */ new Map(), t = (a, r) => {
    const o = a.toLowerCase().replace(/[^a-z0-9+/ -]+/g, " ").replace(/-/g, " ").replace(/\s+/g, " ").trim();
    o && !Wp.has(o) && !Dp.has(o) && !e.has(o) && e.set(o, r);
  };
  for (const a of mt) {
    t(a.key, a.query);
    for (const r of a.label.split("&")) t(r, a.query);
  }
  return t("life gain", ((n = mt.find((a) => a.key === "lifegain")) == null ? void 0 : n.query) || ""), [...e.entries()].filter(([, a]) => a).sort((a, r) => r[0].length - a[0].length);
})();
Object.keys(Pn).filter((e) => Pn[e].length === 1 && e !== "colorless").join("|");
Object.keys(Pn).filter((e) => Pn[e].length > 1).join("|");
new Set("a an the my any all every each our of that thats which who is are has have having run runs running play plays playing color colors colour colours colored coloured deck decks commander commanders im in it its at with level theme themed based some other".split(" "));
function Bp(e, t) {
  switch (t.k) {
    case "bracket": {
      const o = je(e);
      return o >= t.lo && o <= t.hi;
    }
    case "pauper":
      return jn(e);
    case "budget":
      return !!(e.budgetCard || e.budgetDeck);
    case "deck":
      return t.v.includes(e.id);
    case "commander":
      return e.commanders.some((o) => t.v.some((s) => qe(s) === qe(o)));
  }
  const n = e.commanders.map((o) => B(o));
  if (!n.length || n.some((o) => !o)) return;
  if (t.k === "theme") {
    const o = e.vision, s = new Set((o == null ? void 0 : o.offThemes) || []), i = [...(o == null ? void 0 : o.features) || [], ...(o == null ? void 0 : o.goalFeatures) || [], ...(o == null ? void 0 : o.starred) || []].filter((l) => !s.has(l));
    return t.v.startsWith("sub:") ? i.some((l) => t.v === "sub:" ? l.startsWith("sub:") : l === t.v) || t.v !== "sub:" && n.some((l) => St(l, t.v)) : i.some((l) => `theme:${be(l)}` === t.v);
  }
  const a = new Set(n.flatMap((o) => o.identity));
  if (t.k === "colors") return a.size >= t.lo && a.size <= t.hi;
  const r = [...t.v.toUpperCase()];
  return r.every((o) => a.has(o)) && (!t.exact || a.size === r.length);
}
const fn = /* @__PURE__ */ new WeakMap();
function Er(e, t) {
  var o;
  if (!(t != null && t.length)) return !0;
  if (!e) return !1;
  const n = (o = fn.get(e)) == null ? void 0 : o.get(t);
  if (n !== void 0) return n;
  let a = !0;
  const r = t.every((s) => {
    const i = s.any.map((l) => l.map((u) => {
      const f = Bp(e, u);
      return f === void 0 && (a = !1), f === void 0 ? void 0 : f !== !!u.not;
    }));
    return i.some((l) => l.every((u) => u === !0)) ? !s.not : !i.some((l) => !l.includes(!1)) && !!s.not;
  });
  return a && (fn.has(e) || fn.set(e, /* @__PURE__ */ new WeakMap()), fn.get(e).set(t, r)), r;
}
new Set("a an the and or of for to in on with that which who i im me my mine please any all every ever card cards spell spells one ones thing things stuff type types kind kinds effect effects based is are be it its they them their have has having give gives giving let lets make makes making do does get gets anything something from as cost costs costing worth priced at all by take takes taking".split(" "));
const jp = ["legendary", "artifact", "creature", "enchantment", "instant", "planeswalker", "land", "equipment", "aura", "vehicle", "saga", "battle", "snow", "background", "shrine", "sorcery"], ws = (e) => /^[\w-]+$/.test(e) ? e : `"${e.replace(/"/g, "")}"`;
function Pl(e) {
  switch (e.k) {
    case "name":
      return e.v.length > 1 ? `(${e.v.map((t) => `!"${t}"`).join(" or ")})` : `!"${e.v[0]}"`;
    case "q":
      return e.q;
    case "color":
      return e.v === "c" ? "(c=c -t:land)" : `c:${e.v}`;
    case "type":
      return `${e.not ? "-" : ""}t:${ws(e.v)}`;
    case "kw":
      return `kw:${ws(e.v)}`;
    case "rarity":
      return `r:${e.v}`;
    case "mv":
      return `(mv${e.op}${e.n} -t:land)`;
    case "price":
      return `${e.cur}${e.op}${e.n}`;
    case "text":
      return `o:"${e.v.replace(/"/g, "")}"`;
    case "gc":
      return "is:gamechanger";
    case "tapped":
      return '(t:land o:"enters tapped" -o:unless)';
    case "owned":
      return "";
  }
}
function Fl(e) {
  let t = vs.get(e);
  return t === void 0 && vs.set(e, t = Ip(e)), t;
}
const vs = /* @__PURE__ */ new WeakMap();
function Ip(e) {
  return e.conds.some((t) => t.k === "q") ? e.conds.filter((t) => t.k !== "price" && t.k !== "owned").map(Pl).join(" ") : null;
}
const ks = (e) => {
  const t = e.map((n) => n.conds.map(Pl).filter(Boolean).join(" ")).filter(Boolean);
  return t.length > 1 ? t.map((n) => `(${n})`).join(" or ") : t[0] || "";
};
function Np(e) {
  const t = ks(e.any), n = ks(e.except || []), a = [...e.any, ...e.except || []].some((r) => r.conds.some((o) => o.k === "price" || o.k === "owned"));
  return { q: t && `(${t})${n && !a ? ` -(${n})` : ""}`, exact: !a };
}
const Ol = /* @__PURE__ */ new Map();
let Al = [], zp = /* @__PURE__ */ new Set();
const xs = (e, t, n) => t === ">" ? e > n + 1e-9 : t === ">=" ? e >= n - 1e-9 : t === "<" ? e < n - 1e-9 : t === "<=" ? e <= n + 1e-9 : e === n;
function Ss(e, t) {
  const n = e.typeLine.split(" // ")[0];
  switch (t.k) {
    case "name":
      return t.v.some((a) => te(a) === te(e.name) || te(a) === te(e.name.split(" // ")[0]));
    case "color":
      return e.isLand ? !1 : t.v === "c" ? !e.colors.length : t.v === "m" ? e.colors.length > 1 : e.colors.includes(t.v.toUpperCase());
    case "type": {
      const a = new RegExp(`(?:^|[\\s—])${t.v.replace(/[^\w' -]/g, "")}(?=$|\\s)`, "i").test(n) || /\bCreature\b/.test(n) && !jp.includes(t.v) && e.keywords.includes("Changeling");
      return t.not ? !a : a;
    }
    case "kw":
      return e.keywords.some((a) => a.toLowerCase() === t.v || a.toLowerCase().startsWith(t.v + " "));
    case "rarity":
      return e.rarity ? e.rarity === t.v : void 0;
    case "mv":
      return e.isLand ? void 0 : xs(e.mv, t.op, t.n);
    case "price": {
      const a = xt(e, t.cur, null);
      return a == null ? void 0 : xs(a, t.op, t.n);
    }
    case "text":
      return e.oracle.toLowerCase().includes(t.v.toLowerCase());
    case "gc":
      return e.gameChanger;
    case "owned":
      return zp.has(te(e.name)) !== !!t.not;
    case "tapped":
      return Gt(e) === "tapped" && e.isLand;
    case "q":
      return;
  }
}
function Ms(e, t, n) {
  const a = Fl(t);
  if (a) {
    const r = Ol.get(a);
    return !r.has(te(e.name)) && !r.has(te(e.name.split(" // ")[0])) ? !1 : t.conds.every((o) => o.k === "price" || o.k === "owned" ? Ss(e, o) ?? n : !0);
  }
  return t.conds.every((r) => Ss(e, r) ?? n);
}
function _l(e, t) {
  var s;
  if (Qe(e.name) || (t.except ? [...t.any, ...t.except] : t.any).some((i) => {
    const l = Fl(i);
    return l !== null && !Ol.has(l);
  })) return !1;
  const a = t.mode === "only", r = t.any.some((i) => Ms(e, i, a)), o = !!((s = t.except) != null && s.some((i) => Ms(e, i, !1)));
  return a ? !r && !o : r && !o;
}
const ql = (e, t) => Al.some((n) => (n.mode === "hide" || n.mode === "only") && Er(t, n.decks) && _l(e, n));
function Dl(e, t) {
  let n = 0;
  for (const a of Al) (a.mode === "more" || a.mode === "less") && Er(t, a.decks) && _l(e, a) && (n += a.mode === "more" ? 1 : -1);
  return Math.max(-1, Math.min(1, n));
}
function Gp(e, t = B) {
  const n = /* @__PURE__ */ new Map(), a = (o) => {
    n.has(o.key) || n.set(o.key, o);
  };
  for (const o of e.good) {
    const s = t(o), [i] = s && !s.isLand ? at(s, 1) : [];
    i && a({ key: "theme:" + i, up: !0, label: nt(i), from: o });
  }
  for (const o of e.dead) {
    const s = t(o.name), i = o.why === "help" && s ? at(s, 3).find((l) => Tn(l) && wt(s, l).includes("payoff") && !wt(s, l).includes("enabler")) : void 0;
    i && a({ key: "side:" + i, up: !0, label: `${nt(i)} enablers`, from: o.name });
  }
  const r = e.dead.map((o) => o.why === "slow" ? t(o.name) : void 0).filter((o) => !!o && !o.isLand && o.mv >= p.games.slowFrom);
  if (r.length) {
    const o = r.reduce((s, i) => i.mv < s.mv ? i : s);
    a({ key: "slow:" + o.mv, up: !1, label: `Cards at ${o.mv}+ mana`, from: o.name });
  }
  return [...n.values()];
}
const Cs = /* @__PURE__ */ new WeakMap();
function Up(e, t = B) {
  const n = e.games;
  if (!(n != null && n.length)) return [];
  const a = Cs.get(n);
  if (a) return a;
  const r = n.slice(-p.games.leanGames), o = r.flatMap((s) => Gp(s, t).filter((i) => {
    var l;
    return !((l = s.off) != null && l.includes(i.key));
  }));
  return t === B && r.every((s) => [...s.good, ...s.dead.map((i) => i.name)].every((i) => t(i))) && Cs.set(n, o), o;
}
function Vp(e, t) {
  const [n, a] = [t.slice(0, t.indexOf(":")), t.slice(t.indexOf(":") + 1)];
  return n === "theme" ? ze(e).includes(a) : n === "side" ? wt(e, a).includes("enabler") : e.mv >= +a;
}
function Yp(e, t, n = B) {
  if (e.isLand) return { value: 0 };
  const a = p.games, r = /* @__PURE__ */ new Map();
  for (const u of Up(t, n)) {
    if (!Vp(e, u.key)) continue;
    const f = r.get(u.key);
    f ? f.n++ : r.set(u.key, { n: 1, l: u });
  }
  let o = 0, s = 0, i;
  for (const { n: u, l: f } of r.values())
    f.up ? u * a.step > o && (o = u * a.step, i = f.from) : s += u * a.step;
  const l = Math.min(1, o) - Math.min(1, s);
  return { value: l, from: l > 0 ? i : void 0 };
}
const Hp = (e, t) => (e.games || []).reduce((n, a) => n + (a.dead.some((r) => r.name === t) ? 1 : 0), 0), Kp = (e) => `${e} game${e === 1 ? "" : "s"}`, Qp = /* @__PURE__ */ new Set([
  "vision",
  "visionPerfect",
  "goal",
  "tribe",
  "steer",
  "mechanicOverlap",
  "affinity",
  "theme",
  "lookingFor",
  "lookingFor.otag",
  "lookingFor.found",
  "edhrec.theme",
  "edhrec.synergy",
  "themeBalance",
  "roleGap",
  "cleanWipe",
  "curveFit",
  "comboSeek",
  "spellbook.combo",
  "spice.deepcut",
  "gameLean",
  "lean"
]), Wl = /* @__PURE__ */ new Set(["edhrec.inclusion", "scryfall.popularity"]), Xp = /* @__PURE__ */ new Set(["steer", "affinity", "mechanicOverlap"]);
function Bl(e, t, n, a) {
  return !n || t <= 0 ? t : e === "spice.deepcut" ? t * n.qGate * n.fGate : Xp.has(e) ? t * n.qGate * (n.tGate ?? 1) : Qp.has(e) ? t * n.qGate : Wl.has(e) ? t * a : t;
}
function Jp(e, t) {
  const n = new Set(e.filter((o) => !o.startsWith("role:"))), a = new Set(t.filter((o) => !o.startsWith("role:")));
  if (!n.size || !a.size) return 0;
  let r = 0;
  for (const o of n) a.has(o) && r++;
  return r / (n.size + a.size - r);
}
const Ye = (e) => Math.min(5, Math.max(1, e.spice ?? p.spice.unsetDefault)), Un = (e) => p.spice.levels[Ye(e)];
function Vn(e, t) {
  var r, o, s, i, l;
  const n = /* @__PURE__ */ new Map();
  for (const u of e.cards) {
    if (u.board !== "main") continue;
    const f = t(u.name);
    if (!(!f || f.isLand))
      for (const d of ke(f)) Wt(d) && gt(f, d) && n.set(d, (n.get(d) || 0) + u.qty);
  }
  for (const u of e.commanders) {
    const f = t(u);
    if (f)
      for (const d of ke(f)) Wt(d) && gt(f, d) && n.set(d, (n.get(d) || 0) + 3);
  }
  const a = new Set(((r = e.vision) == null ? void 0 : r.starred) || []);
  for (const u of [...((o = e.vision) == null ? void 0 : o.features) || [], ...((s = e.vision) == null ? void 0 : s.goalFeatures) || []]) {
    const f = p.direction.seedCount * ((l = (i = e.vision) == null ? void 0 : i.goalLight) != null && l.includes(u) ? p.goal.feed.lightShare : 1) * (a.has(u) ? p.direction.perfectMultiplier : 1);
    n.set(u, (n.get(u) || 0) + f);
  }
  return n;
}
const Wt = (e) => e.startsWith("sub:") || e.startsWith("kw:") || e.startsWith("theme:") || e.startsWith("otag:");
function Zp(e) {
  let t = 2166136261;
  for (let n = 0; n < e.length; n++) t = Math.imul(t ^ e.charCodeAt(n), 16777619);
  return (t >>> 0) % 1e4 / 1e4;
}
const dn = /* @__PURE__ */ new Map();
function em(e) {
  const t = dn.get(e);
  if (t) return t;
  const n = tm(e);
  return dn.size > 50 && dn.clear(), dn.set(e, n), n;
}
function tm(e) {
  const t = /* @__PURE__ */ new Set(["the", "and", "with", "deck", "for", "that", "cards", "card", "lots", "more", "want", "like"]);
  return e.toLowerCase().split(/[^a-z0-9+/-]+/).filter((n) => n.length > 2 && !t.has(n));
}
function nm(e, t, n) {
  if (!e.length) return { value: 0, top: "" };
  let a = 0, r = 0, o = "";
  for (const s of e) {
    const i = (t.affinity[s] || 0) + p.learning.globalShare * (n.globalAffinity[s] || 0);
    a += i, i > r && (r = i, o = s);
  }
  return { value: Math.max(-1, Math.min(1, a / Math.sqrt(e.length) / p.learning.clamp)), top: o };
}
const am = (e) => e.charAt(0).toUpperCase() + e.slice(1), Es = /* @__PURE__ */ new WeakMap();
function rm(e) {
  let t = Es.get(e);
  return t === void 0 && (t = e.cards.filter((n) => n.board === "main" && (() => {
    const a = B(n.name);
    return !!a && rt(a);
  })()).length, Es.set(e, t)), t;
}
function om(e, t, n) {
  var o;
  if (!rt(e)) return !1;
  if (Gn(n) >= p.finish.staples.onThemeAt) return !0;
  const a = jd(e);
  if (!a) return !1;
  const r = a.replace(/s$/, "");
  return (((o = t.deckFeatures) == null ? void 0 : o.get(`sub:${r}`)) ?? 0) >= 2 || wr(t.deck.concept).includes(r) || t.deck.commanders.some((s) => {
    var i;
    return (((i = B(s)) == null ? void 0 : i.typeLine) || "").toLowerCase().includes(r);
  });
}
const Rs = /* @__PURE__ */ new WeakMap();
function sm(e, t) {
  const n = Rs.get(e);
  if (n !== void 0) return n;
  let a = 0;
  for (const r of e.cards) {
    if (r.board !== "main") continue;
    const o = B(r.name);
    o && it(o).some((s) => t.includes(s)) && (a += r.qty);
  }
  return Rs.set(e, a), a;
}
const $s = /* @__PURE__ */ new WeakMap();
function im(e, t) {
  const n = $s.get(e);
  if (n !== void 0) return n;
  let a = 0;
  for (const r of e.cards) {
    if (r.board !== "main") continue;
    const o = B(r.name);
    o && !o.isLand && Ne(o, t).some((s) => t.includes(s)) && (a += r.qty);
  }
  return $s.set(e, a), a;
}
const lm = (e) => e.startsWith("sub:") ? cl(e) : am(jl(e)), cm = (e) => {
  if (e.startsWith("text:")) return `Says "${e.slice(5)}"`;
  const t = be(e) ?? wi(Va(e));
  return t ? nt(t) : Va(e);
}, Va = (e) => jl(e).replace(/ cards$/, "").replace(/(^|[\s/(-])([a-z])/g, (t, n, a) => n + a.toUpperCase()).replace(/\b(Etb|Ltb|Mv)\b/g, (t) => t.toUpperCase()), um = {
  "flicker creature": "blink",
  flicker: "blink",
  "flicker permanent": "blink",
  "sacrifice outlet": "sacrifice",
  "free sacrifice outlet": "sacrifice",
  "life gain": "lifegain",
  "lifegain matter": "lifegain",
  "lifegains matter": "lifegain",
  reanimation: "reanimate"
}, Ya = (e) => {
  const t = be(e);
  if (t) return t;
  const n = nr(Va(e)), a = um[n] ?? n;
  return wi(a) ?? a;
};
function Ue(e, t, n = 3, a = !1) {
  const r = /* @__PURE__ */ new Set(), o = [];
  for (const s of e) {
    if (t && !a && !gt(t, s)) continue;
    const i = s.slice(0, s.indexOf(":"));
    if (!(!!be(s) || i === "otag" || i === "sub" && (a || !!t && St(t, s)))) continue;
    const u = Ya(s);
    if (!r.has(u) && (r.add(u), o.push(cm(s)), o.length >= n))
      break;
  }
  return o;
}
const Ls = [
  [/^(On your goal: )(.+)$/, (e, t) => t + e],
  [/^((?:Fits|Perfect fit for) your vision: )(.+)$/, (e, t) => t + e],
  [/^(Because you added .+?) \((.+)\)$/, (e, t) => e ? `${t} (${e})` : t],
  [/^(You've been picking )(.+)$/, (e, t) => t + e],
  [/^(Same themes as your picks: )(.+)$/, (e, t) => t + e]
];
function fm(e) {
  const t = /* @__PURE__ */ new Set(), n = [...e];
  for (const [a, r] of Ls)
    n.forEach((o, s) => {
      const i = o && a.exec(o);
      if (!i) return;
      const [, l, u] = i, f = u.split(", ").filter((m) => !t.has(m.replace(/^★ /, "")));
      f.forEach((m) => t.add(m.replace(/^★ /, "")));
      const d = a === Ls[2][0];
      n[s] = f.length || d ? r(f.join(", "), l) : null;
    });
  return n.filter((a) => !!a);
}
const jl = (e) => {
  var a;
  const [t, n] = e.split(":");
  return t === "role" ? ((a = p.roles.find((r) => r.key === n)) == null ? void 0 : a.label.toLowerCase()) || n : t === "mv" ? `${n}-drops` : t === "otag" && be(e) ? nt(be(e)) : t === "otag" ? n.startsWith("synergy-") ? `${n.slice(8)}s matter` : n.replace(/-/g, " ") : t === "text" ? `says "${n}"` : Ke[e] ? Ke[e].label : t === "body" ? n === "discount" ? "cheaper than MV" : nt(be(e)) : t === "theme" ? ar(n) ? nt(n) : `${n} cards` : t === "sub" || t === "kw" ? `${n} cards` : n + (t === "type" ? "s" : "");
};
function dm(e, t) {
  var a;
  if (!e.skipped.includes(t)) return null;
  const n = ((a = e.skips) == null ? void 0 : a[t]) ?? { n: 1, at: 0 };
  return n.n >= 2 ? "blacklisted" : (e.swipeCount ?? 0) - n.at < p.feed.resurfaceAfter ? "skipped" : null;
}
function hm(e, t) {
  var a;
  const n = e.vision;
  return (a = n == null ? void 0 : n.passed) != null && a.includes(t) ? (e.swipeCount ?? 0) - (n.passedAt ?? 0) < p.feed.resurfaceAfter : !1;
}
function Rr(e, t, n, a, r = 0) {
  if (t.cards.some((s) => s.name === e.name) && !/^Basic/.test(e.typeLine)) return "in deck";
  const o = dm(t, e.name);
  if (o) return o;
  if (hm(t, e.name)) return "passed signpost";
  if (t.commanders.includes(e.name) || t.companion === e.name) return "commander";
  if (!Za(e, t, a)) return "colors";
  if (jn(t) ? !Pu(e) : !Eu(e)) return "not legal";
  if (t.companion) {
    const s = t.companion.startsWith("Umori") ? t.cards.filter((l) => l.board === "main").map((l) => B(l.name)).filter((l) => !!l) : [];
    if (Vu(e, t.companion, s)) return "companion";
  }
  return ql(e, t) ? "your rule" : Zi(e, t) ? "bracket" : nl(e, t.concept) ? "concept rule" : ri(e, t, n, r, r > 0);
}
function vt(e, t, n, a = !0) {
  var L, Y, V, X, oe, re, ne, A, J, le, Ae, ce, $e, lt, _e, Ze, Yt, Ct;
  const r = { ...p.weights, ...Un(n.deck).weights, ...n.weights || {} }, o = { ...(t == null ? void 0 : t.signals) || {} }, s = [], i = Nn(n.baseline, n.stats, n.identity), l = xe(e);
  if (e.isLand) {
    for (const T of Wl) r[T] = 0;
    r["spice.deepcut"] = 0, r.jitter = p.weights.jitter, o.landQuality = yr(e, o), r.landQuality = p.lands.qualityWeight;
    const E = qa(n.stats.tappedLands ?? 0);
    E > 0 && (o.untapped = E * Fi(e), r.untapped = p.lands.untapped.weight, a && o.untapped > 0 && s.push(Gt(e) === "untapped" ? "Enters untapped" : "Can enter untapped"));
  }
  e.isMdfcLand && (o.mdfcLand = 1, r.mdfcLand = p.landFeed.mdfcBonus, a && s.push("Doubles as a land"));
  let u = 0, f = "";
  for (const E of l) {
    const T = i.roles[E] || 0;
    if (!T) continue;
    const K = Math.max(0, T - (n.stats.roles[E] || 0)) / T * hr(e, E);
    K > u && (u = K, f = E);
  }
  if (u > 0) {
    o.roleGap = u;
    const E = p.roles.find((T) => T.key === f).label;
    a && s.push(`Fills ${E.toLowerCase()} (${+n.stats.roles[f].toFixed(1)} of ${i.roles[f]})`);
  }
  l.includes("wipe") && qi(n.stats, i.roles.wipe || 0) && Ci(e) && (o.cleanWipe = 1, a && s.push("Wipes every creature, and the deck has no wipe like that yet")), !l.length && !e.isLand && (o.noRole = 1);
  const d = dr(e);
  if (d.length && d.length === l.filter((E) => p.reliability.roles.includes(E)).length && (o.conditional = 1, a && s.push(`Conditional ${((L = p.roles.find((E) => E.key === d[0])) == null ? void 0 : L.label.toLowerCase()) || d[0]}, counts as half`)), l.includes("counter") && !l.includes("removal") && (n.stats.roles.counter || 0) >= (i.roles.counter || 0) && !Ut(n.deck) && (o.extraCounter = 1), !e.isLand) {
    const E = Math.min(6, Math.round(e.mv)), T = i.curve.reduce((me, ge) => me + ge, 0) || 1, K = n.stats.curve.reduce((me, ge) => me + ge, 0), ae = K / T, de = i.curve[E] || 0, se = de ? n.stats.curve[E] / de : 1;
    n.stats.curve[E] >= de && de >= 0 && K > 10 ? o.curveOver = Math.min(1, (n.stats.curve[E] - de + 1) / 3) : se < ae && (o.curveFit = Math.min(1, ae - se));
  }
  const m = nm(ke(e), n.deck, n.settings);
  if (m.value && (o.affinity = m.value), a && m.value > 0.15 && m.top) {
    const [E] = Ue([m.top], e);
    E && s.push(`You've been picking ${E}`);
  }
  if (n.momentum && r.steer && !e.isLand) {
    const E = Qh(e, n.momentum);
    if (E.value && (o.steer = E.value), E.wanted && a) {
      const [T] = Ue([E.wanted], e, 1, !0);
      T && s.unshift(`What your picks have in common: ${T}`);
    } else if (E.because && a) {
      const [T] = E.via ? Ue([E.via], e) : [];
      s.unshift(`Because you added ${E.because}${T ? ` (${T})` : ""}`);
    }
  }
  const h = Tf(n.deck, e.name);
  if (h && (o.lean = h, a && s.unshift(`More from your ${n.deck.lean.from.split(",")[0]} branch: ${n.deck.lean.label}`)), n.deckFeatures && n.deckFeatures.size) {
    const E = ke(e).filter((ae) => Wt(ae) && gt(e, ae));
    let T = 0;
    const K = [];
    for (const ae of E) {
      const de = n.deckFeatures.get(ae) || 0;
      if (de >= 2) {
        const se = p.learning.saturateAt, me = de <= se ? Math.min(1, de / 6) : Math.max(0.2, 1 - (de - se) / se);
        T += me, K.push(ae);
      }
    }
    if (T > 0) {
      o.mechanicOverlap = Math.min(1, T / Math.sqrt(Math.max(1, E.length)));
      const ae = a ? Ue(K, e) : [];
      ae.length && s.push(`Same themes as your picks: ${ae.join(", ")}`);
    }
  }
  const y = new Set(((Y = n.deck.vision) == null ? void 0 : Y.goalLight) || []), w = (((V = n.deck.vision) == null ? void 0 : V.goalFeatures) || []).filter((E) => !E.startsWith("role:"));
  if (w.length && !e.isLand) {
    const E = Ne(e, w).filter((T) => w.includes(T));
    if (E.length) {
      const T = p.goal.feed, K = im(n.deck, w);
      let ae = K <= T.fadeFrom ? 1 : Math.max(T.fadeFloor, 1 - (1 - T.fadeFloor) * (K - T.fadeFrom) / Math.max(1, T.fadeTo - T.fadeFrom));
      if (n.momentum) {
        const me = p.steering, ge = Math.min(0, ...E.map((Kn) => n.momentum.pull.get(Kn) || 0));
        ge < 0 && (ae *= Math.max(me.goalRelaxFloor, 1 / (1 - ge / me.goalRelaxAt))), ae *= ns(E, n.momentum.contrast);
      }
      const de = Math.max(...E.map((me) => {
        var ge;
        return (((ge = n.goalRarity) == null ? void 0 : ge.call(n, me)) ?? 1) * (y.has(me) ? T.lightShare : 1);
      }));
      o.goal = ae * de;
      const se = a ? Ue(E, e, 2, !0) : [];
      se.length && s.unshift(`On your goal: ${se.join(", ")}`);
    }
  }
  const x = (((X = n.deck.vision) == null ? void 0 : X.goalFeatures) || []).filter((E) => {
    var T;
    return E.startsWith("sub:") && !(((T = n.deck.vision) == null ? void 0 : T.offThemes) || []).includes(E);
  });
  if (x.length && !e.isLand) {
    const E = it(e).filter((T) => x.includes(T));
    if (E.length) {
      const T = p.goal.tribe, K = sm(n.deck, x);
      o.tribe = K <= T.fadeFrom ? 1 : Math.max(T.fadeFloor, 1 - (1 - T.fadeFloor) * (K - T.fadeFrom) / Math.max(1, T.fadeTo - T.fadeFrom)), a && s.unshift(`Your tribe: ${E.map(cl).join(", ")}`);
    }
  }
  const b = ((oe = n.deck.vision) == null ? void 0 : oe.goalAvoid) || [];
  if (b.length && !e.isLand) {
    const E = Ne(e, b).filter((T) => b.includes(T));
    E.length && (o.goalAvoid = 1, a && s.push(`Your goal says no to ${Ue(E, e, 1)[0] ?? lm(E[0])}`));
  }
  const C = Dl(e, n.deck);
  C && (o.rule = C, a && s.push(C > 0 ? "You asked for more of these" : "You asked for fewer of these"));
  const $ = Op(n.settings, e.name);
  if ($ && (o.rejected = $, a && s.push(`You've passed on it in ${Cr((re = n.settings.rejected) == null ? void 0 : re[e.name])} decks`)), (ne = n.deck.games) != null && ne.length) {
    const E = Yp(e, n.deck);
    E.value && (o.gameLean = E.value), a && E.from && s.push(`Like ${E.from}, which carried a game`);
    const T = Hp(n.deck, e.name);
    T && (o.playedDead = Math.min(p.games.maxMarks, T), a && s.push(`Felt dead in ${Kp(T)}`));
  }
  const S = [...((A = n.deck.vision) == null ? void 0 : A.features) || [], ...((J = n.deck.vision) == null ? void 0 : J.goalFeatures) || []];
  if (S.length) {
    const E = Ne(e, S).filter((se) => S.includes(se)), T = new Set(((le = n.deck.vision) == null ? void 0 : le.starred) || []), K = E.filter((se) => T.has(se)), ae = E.filter((se) => !T.has(se)), de = new Set(((Ae = n.deck.vision) == null ? void 0 : Ae.features) || []);
    if (ae.length && (o.vision = Math.min(1, ae.reduce((se, me) => se + (y.has(me) && !de.has(me) ? p.goal.feed.lightShare : 1), 0) / 2) * ns(ae, ((ce = n.momentum) == null ? void 0 : ce.contrast) ?? void 0)), K.length && (o.visionPerfect = Math.min(1, K.length / 2)), E.length && a) {
      const se = Ue(K, e, 3, !0), me = [...se.map((ge) => "★ " + ge), ...Ue(ae, e, 3, !0).filter((ge) => !se.includes(ge))].slice(0, 3).join(", ");
      me && s.unshift(`${K.length ? "Perfect fit for" : "Fits"} your vision: ${me}`);
    }
  }
  const R = ep(e, n.deck);
  R && (o.themeBalance = R.value, a && s.unshift(R.reason));
  let F;
  if (!e.isLand && ((lt = ($e = n.deck.vision) == null ? void 0 : $e.perfect) != null && lt.length)) {
    const E = n.deck.vision.perfect.map((K) => B(K)).filter(Boolean), T = Wf(e, E);
    T.value > 0 && (o.lookingFor = T.value), T.target && T.value >= p.lookingFor.minToShow && (F = T.target.name), T.target && T.value >= p.lookingFor.minToShow && a && s.unshift(`Like your 🎯 ${T.target.name}`);
  }
  (!e.edhrecRank || e.edhrecRank > p.spice.deepCutRank) && (o["spice.deepcut"] = 1, Ye(n.deck) >= 3 && !e.isLand && a && s.push("Deep cut: rarely played"));
  const O = em(n.deck.theme);
  if (O.length) {
    const E = (e.oracle + " " + e.typeLine + " " + e.name).toLowerCase(), T = O.filter((K) => E.includes(K.replace(/s$/, "")));
    T.length && (o.theme = Math.min(1, T.length / Math.min(2, O.length)), a && s.push(`Matches your theme: ${T.join(", ")}`));
  }
  n.settings.collectionOn && n.settings.collection.some((E) => te(E) === te(e.name)) && (o.owned = 1, a && s.push("You own it"));
  const D = xt(e);
  if (n.deck.budgetDeck && D) {
    const E = Math.max(0.01, ai(n.deck, n.stats, e));
    D > E * p.budget.priceyEvenShares && (o.nearBudget = Math.min(1, D / (E * p.budget.paceFullShares)));
    const T = hu(e, n.deck, n.stats);
    T && (o.budgetPace = T);
  }
  if ((_e = n.deck.concept) != null && _e.text && !e.isLand) {
    const E = tl(e, n.deck.concept);
    E.value && (o.concept = E.value, a && s.unshift(`Fits your concept: ${E.hits.slice(0, 3).join(", ")}`));
  }
  const N = p.brackets[je(n.deck)], G = e.isLand ? { value: 0 } : el(e, n.deck, {
    gameChangers: n.stats.gameChangers.length < N.gameChangers,
    tutors: n.stats.tutors.length < N.tutors,
    fastManaGameChangers: (((Ze = n.stats.fastManaGameChangers) == null ? void 0 : Ze.length) ?? 0) < N.fastManaGameChangers
  }, om(e, n, o));
  if (G.value && (o.bracketPower = G.value, G.value > 0 && je(n.deck) >= p.bracketPower.capExemptFrom && (o.powerStaple = 1), a && G.top && G.value >= 1 && s.push(`Strong pick for bracket ${je(n.deck)}: ${Ld[G.top]}`)), n.phase !== void 0 && zn(e, t, !!o.theme || Gi(e, n.deck))) {
    const E = p.phasing;
    o.staplePhase = 1;
    const T = rt(e), K = p.bracketPower, ae = je(n.deck), de = K.tutors[ae] ?? { early: E.tutorPenalty, late: E.tutorLatePenalty, cap: E.tutorCap };
    let se = T ? de.early : gr(e, t) ? E.ubiquitousPenalty : E.earlyPenalty;
    const me = T ? rm(n.deck) >= de.cap ? E.tutorPenalty : de.late : E.latePenalty;
    !T && G.value > 0 && K.phaseRelief[ae] !== void 0 && (se *= K.phaseRelief[ae]), r.staplePhase = se * (1 - n.phase) + me * n.phase, o.cleanWipe && (o.cleanWipe *= n.phase, o.cleanWipe || s.splice(s.findIndex((ge) => ge.startsWith("Wipes every")), 1)), o.roleGap && (o.roleGap *= n.phase, o.roleGap || s.splice(s.findIndex((ge) => ge.startsWith("Fills")), 1));
  }
  const _ = ir(n.deck);
  _ !== "seek" && delete o["spellbook.combo"];
  const I = (Yt = n.comboMap) == null ? void 0 : Yt.get(e.name);
  if (I != null && I.length) {
    const E = I[0].cards.filter((T) => T !== e.name).join(" + ");
    _ === "off" && (o.comboOff = 1), _ === "seek" && (o.comboSeek = 1), a && s.unshift(`Completes an infinite combo with ${E}${I[0].produces[0] ? ` (${I[0].produces[0]})` : ""}`);
  }
  if ((Ct = n.recent) != null && Ct.length) {
    const E = ke(e), T = Math.max(...n.recent.map((K) => Jp(E, K)));
    T > p.feed.recentSimilarity && (o.recentSimilar = T);
  }
  if (!e.isLand && !w.length) {
    const E = p.feed.noGoal;
    r["edhrec.synergy"] = (r["edhrec.synergy"] ?? 0) * E.synergyBoost;
    const T = Object.entries((t == null ? void 0 : t.signals) || {}).some(([ae, de]) => de > 0 && /^(edhrec|userDecks|history|spellbook)\./.test(ae)), K = o.vision || o.visionPerfect || o.lookingFor || (o.steer ?? 0) > 0 || o.theme || o.owned;
    !T && !K && Ye(n.deck) <= E.unbackedUpToSpice && (o.unbacked = 1);
  }
  if (n.stapleCapped && !br(l) && Hi(e, o) && (o.stapleCap = 1), !e.isLand || /\/\//.test(e.oracle)) {
    const E = $d(n.stats, n.settings, () => bm(n.deck));
    if (E.size) {
      const T = Ji(e).filter((K) => E.has(K));
      T.length && (o.checkGap = 1, a && s.push(`Adds ${p.checks.list.find((K) => K.key === T[0]).label.toLowerCase()}`));
    }
  }
  const H = n.stats.bigMana;
  if (l.includes("ramp") && Gn(o) < p.finish.staples.onThemeAt && !Xi(e, Qi(n.deck.commanders, B), (n.identity ?? []).length, n.stats.curve[6] || 0, H == null ? void 0 : H.need) && (o.rampMisfit = 1), H && l.includes("ramp")) {
    const E = Vf(e, H);
    E && (o.bigRamp = E, a && E > 0 && s.push(`Big ramp for your ${Yf(H)}`));
  }
  o.jitter = Zp(e.name + n.deck.id + Math.floor(n.deck.history.length / p.feed.jitterReshuffleEvery));
  const q = e.isLand ? void 0 : Mr(e, t, n.deck, o, n.peers);
  q && r.cardQuality && (o.cardQuality = q.quality / 10), q && F && q.fitLevel === "similar" && (q.similarTo = F);
  const pe = p.quality.on && !!q, we = l.some((E) => p.phasing.stapleRoles.includes(E)), j = pe && !we ? q.fGate : 1;
  let Me = 0;
  for (const [E, T] of Object.entries(o)) Me += Bl(E, T * (r[E] ?? 0), pe ? q : void 0, j);
  if (!a) return { card: e, score: Me, signals: o, reasons: s, roles: l, grades: q };
  const Oe = (t == null ? void 0 : t.reasons) || [], Te = [...Oe, ...fm(s).filter((E) => !(E.startsWith("Like your 🎯 ") && Oe.some((T) => T.includes(E.slice(5)))))], v = Ye(n.deck) >= 3 ? [...Te.filter((E) => !/EDHREC decks|budget list/.test(E)), ...Te.filter((E) => /EDHREC decks|budget list/.test(E))] : Te;
  return { card: e, score: Me, signals: o, reasons: v, roles: l, grades: q };
}
function kn(e, t, n, a) {
  return $r(xn(e, t, n, a));
}
function $r(e) {
  for (; ; ) {
    const t = e.next();
    if (t.done) return t.value;
  }
}
function* xn(e, t, n, a, r = 1 / 0) {
  var l, u;
  n.momentum === void 0 && (n = { ...n, momentum: pl(n.deck, e) ?? null }), n.peers || (n = { ...n, peers: yield* $l(e, t, r) }), n.identity || (n = { ...n, identity: a }), !n.goalRarity && ((u = (l = n.deck.vision) == null ? void 0 : l.goalFeatures) != null && u.length) && (n = { ...n, goalRarity: dl(e, p.goal.feed.rareShare, p.goal.feed.commonFloor) });
  const o = [];
  let s = r < 1 / 0 ? performance.now() : 0;
  for (let f = 0; f < e.length; f++) {
    const d = e[f];
    Rr(d, n.deck, n.stats, a) || o.push(vt(d, t.get(d.name), n, !1)), r < 1 / 0 && (f & 31) === 31 && performance.now() - s > r && (yield, s = performance.now());
  }
  o.sort((f, d) => d.score - f.score);
  const i = Math.min(o.length, p.feed.reasonsTop);
  for (let f = 0; f < i; f++) o[f] = vt(o[f].card, t.get(o[f].card.name), n);
  return o;
}
function Ma(e, t = Math.random, n = p.feed.explore, a = p.feed.exploreDepth, r = p.feed.sampleTopN, o = p.feed.temperature, s) {
  if (!e.length) return;
  if (t() < n)
    return e[Math.floor(t() * Math.min(a, e.length))];
  if (o <= 0 || r <= 1) return e[0];
  const i = e.slice(0, r), l = i.map((f) => Math.exp((f.score - i[0].score) / o));
  let u = t() * l.reduce((f, d) => f + d, 0);
  for (let f = 0; f < i.length; f++) if ((u -= l[f]) <= 0) return i[f];
  return i[0];
}
function Il(e) {
  var s;
  const t = e.vision;
  if (!((s = t == null ? void 0 : t.goalFeatures) != null && s.length)) return [];
  const n = new Set([...t.goalLight ?? [], ...t.offThemes ?? [], ...t.goalAvoid ?? []].map(Ya)), a = /* @__PURE__ */ new Map();
  for (const i of t.goalFeatures) {
    const l = Ya(i), u = a.get(l);
    u ? u.features.push(i) : n.has(l) || a.set(l, { features: [i], ago: 1 / 0, net: 0 });
  }
  const r = [...a.values()];
  let o = 0;
  for (let i = e.history.length - 1; i >= 0; i--) {
    const l = e.history[i];
    if (l.kind !== "swipe" || He(l)) continue;
    const u = B(l.name);
    if (u)
      for (const f of r)
        Fn(u, f) && (f.ago = Math.min(f.ago, o), f.net += l.dir === "left" ? 1 : l.dir === "right" ? -1 : 0);
    o++;
  }
  for (const i of r) i.ago = Math.min(i.ago, o);
  return r;
}
const Fn = (e, t) => Ne(e, t.features).some((n) => t.features.includes(n));
function pm(e) {
  const t = Il(e), n = p.steering.goalTurn;
  return t.length < 2 ? [] : t.map((a, r) => ({ p: a, late: a.ago / ((r ? n.after : n.leadAfter) * (1 + Math.max(0, a.net))) })).filter((a) => a.late >= 1).sort((a, r) => r.late - a.late).map((a) => a.p);
}
function mm(e) {
  var r;
  const t = p.steering, n = ((r = e.vision) == null ? void 0 : r.goalFeatures) || [];
  if (!(t.sideEvery > 0) || !n.length) return 0;
  let a = 0;
  for (let o = e.history.length - 1; o >= 0; o--) {
    const s = e.history[o];
    if (s.kind !== "swipe" && s.kind !== "add" || He(s)) continue;
    const i = B(s.name);
    if (!(!i || i.isLand || Ne(i, n).some((l) => n.includes(l)))) {
      if (s.kind === "add" || s.dir !== "left") break;
      a++;
    }
  }
  return t.sideEvery * Math.min(t.sideBackoff.max, 1 + Math.floor(a / t.sideBackoff.per));
}
function gm(e, t, n, a = Math.random, r, o, s, i = 0, l) {
  const u = p.steering, f = t.swipeCount ?? 0, d = Fp(e, t, i);
  if (d)
    return d;
  const m = mm(t), h = m > 0 && f % m === m - 1;
  if (!h && Sd(t)) {
    const C = Md(e, t, a);
    if (C)
      return C;
  }
  const y = p.balance;
  if (s && y.every > 0 && f % y.every === y.every - 1 && !h) {
    const C = e.find(($) => $.roles.includes(s));
    if (C)
      return C;
  }
  if (h) {
    const C = Xh(t, n, u.sideMinAccepts);
    if (C) {
      const $ = e.find((S) => ke(S.card).includes(C.feature) && !S.signals.goal);
      if ($)
        return $;
    } else {
      const $ = e.filter((R) => !R.signals.goal), S = Ma($, a, 0, 1, p.feed.sampleTopN * 2);
      if (S)
        return S;
    }
  }
  const w = u.goalTurn;
  if (w.every > 0 && f % w.every === 0)
    for (const C of pm(t)) {
      const $ = e.find((S) => !S.card.isLand && S.signals.goal && Fn(S.card, C));
      if ($)
        return $;
    }
  const x = Uh(t), b = x && Vh(x, i);
  if (b) {
    const C = e.slice(0, p.steering.contrast.probe.reach).filter((S) => !S.card.isLand && Yh(S.card, b)), $ = Ma(C, a, 0, 1);
    if ($)
      return $;
  }
  return Ma(e, a, r, o, void 0, void 0);
}
function ym(e, t, n, a) {
  const r = p.learning, o = {}, s = { ...t };
  for (const [l, u] of Object.entries(e)) Math.abs(u * r.decay) > 0.01 && (o[l] = u * r.decay);
  const i = (l) => Math.max(-r.clamp, Math.min(r.clamp, l));
  for (const l of n)
    o[l] = i((o[l] || 0) + a * r.deckRate), s[l] = i((s[l] || 0) + a * r.globalRate);
  return { deck: o, global: s };
}
function bm(e) {
  return e.cards.filter((t) => t.board === "main").map((t) => B(t.name)).filter((t) => !!t);
}
function Lr(e) {
  const [t, n] = e.split(":");
  if (t === "sub") return `t:${n}`;
  if (t === "kw") return `keyword:"${n}"`;
  const a = be(e);
  return a ? Yu(a).query : null;
}
async function Ts(e) {
  const t = Un(e.deck).deepPages;
  if (!t) return [];
  const a = [...Vn(e.deck, B).entries()].sort((o, s) => s[1] - o[1]).slice(0, p.spice.topMechanics), r = [];
  for (const [o] of a) {
    const s = Lr(o);
    if (!s) continue;
    const i = await Se(`${s} ${Fe(e.identity, e.deck)} ${Le(e.deck)} -t:land${Be(e.deck.companion)}`, t, "random");
    for (const l of i) r.push({ name: l.name, signals: {}, reasons: [] });
  }
  return r;
}
const wm = { id: "spice", label: "Deep cuts", gather: Ts, refresh: Ts }, Ca = /* @__PURE__ */ new Map();
function vm(e) {
  const t = "otags:" + e.oracleId;
  return Ca.has(t) || Ca.set(t, km(e, t)), Ca.get(t);
}
async function km(e, t) {
  const n = await _n("meta", t);
  if (n && Date.now() - n.at < 30 * 864e5)
    return Dt(e.name, n.tags), n.tags;
  const a = `oracleid:${e.oracleId}`, r = [.../* @__PURE__ */ new Set([...p.lookingFor.otags, ...vi()])], o = p.lookingFor.otagGroupSize, s = [];
  let i = !1;
  for (let l = 0; l < r.length; l += o) {
    const u = r.slice(l, l + o), f = (await Se(`${a} (${u.map((d) => `otag:${d}`).join(" or ")})`, 1)).length > 0;
    if (i = !0, !!f) {
      if (u.length === 1) {
        s.push(u[0]);
        continue;
      }
      for (const d of u) (await Se(`${a} otag:${d}`, 1)).length && s.push(d);
    }
  }
  return Dt(e.name, s), i && (s.length || typeof navigator < "u" && navigator.onLine) && await qn("meta", t, { at: Date.now(), tags: s }), s.length ? s : Ee(e);
}
const Ea = /* @__PURE__ */ new Set(), Nl = /* @__PURE__ */ new Map(), xm = (e) => Nl.get(e) || [];
async function Sm(e, t = "f:commander") {
  const n = e + " " + t;
  if (Ea.has(n)) return !1;
  Ea.add(n);
  const a = _t, r = p.steering;
  for (const o of /* @__PURE__ */ new Set([...r.otags, ...vi()]))
    try {
      const s = await Se(`otag:${o} ${e} ${t} -t:land`, r.tagPages, "edhrec", { background: !0 });
      for (const i of s) Dt(i.name, [o]);
      Nl.set(o, s.map((i) => i.name));
    } catch {
    }
  return _t > a && Ea.delete(n), !0;
}
const Mm = /* @__PURE__ */ new Set(["flying", "haste", "vigilance", "trample", "reach", "defender", "deathtouch", "lifelink", "menace", "first strike", "hexproof", "indestructible", "flash", "transform"]), Cm = /* @__PURE__ */ new Set(["theme:attack", "theme:graveyard", "theme:tokens", "theme:artifacts", "theme:enchantments", "theme:flying"]);
function Em(e) {
  const t = Mt(e), n = t.filter((l) => l.startsWith("theme:") && !Cm.has(l)), a = t.filter((l) => l.startsWith("kw:") && !Mm.has(l.slice(3))), r = t.filter((l) => l.startsWith("sub:")), o = Bf(e, 4).map(jf).filter(Boolean), s = [...n, ...a, ...r].map(Lr).filter(Boolean), i = [];
  for (let l = 0; i.length < p.lookingFor.searchesPerCard && (l < o.length || l < s.length); l++)
    o[l] && i.push(o[l]), s[l] && i.length < p.lookingFor.searchesPerCard && i.push(s[l]);
  return [...new Set(i)];
}
const Ps = /* @__PURE__ */ new Set(["removal", "draw", "card-advantage", "ramp", "tutor", "board-wipe", "counterspell", "protection", "cantrip", "lifegain", "evasion", "pump"]);
async function Fs(e) {
  var r;
  const t = (((r = e.deck.vision) == null ? void 0 : r.perfect) || []).map((o) => B(o)).filter(Boolean), n = [], a = `${Fe(e.identity, e.deck)} ${Le(e.deck)} -t:land${Be(e.deck.companion)}`;
  for (const o of t) {
    await vm(o);
    const s = [...Ee(o)].sort((i, l) => Number(Ps.has(i)) - Number(Ps.has(l))).slice(0, p.lookingFor.maxOtagSearches);
    for (const i of s) {
      const l = await Se(`otag:${i}${i === "tutor" ? " -otag:tutor-land" : ""} ${a}`, 1);
      for (const u of l)
        Dt(u.name, [i]), Ee(u).includes(i) && u.name !== o.name && n.push({ name: u.name, signals: { "lookingFor.otag": 1 }, reasons: [`Tagged “${i.replace(/-/g, " ")}” on Scryfall, like your 🎯 ${o.name.split(" // ")[0]}`] });
    }
    for (const i of Em(o)) {
      const l = await Se(`${i} ${Fe(e.identity, e.deck)} ${Le(e.deck)} -t:land${Be(e.deck.companion)}`, 1);
      for (const u of l) u.name !== o.name && n.push({ name: u.name, signals: { "lookingFor.found": 1 }, reasons: [] });
    }
  }
  return n;
}
const Rm = { id: "lookingFor", label: "More like your 🎯 cards", gather: Fs, refresh: Fs };
function $m(e) {
  return e.filter((t) => !t.startsWith("role:")).map((t) => t.startsWith("otag:") ? `otag:${t.slice(5)}` : t.startsWith("body:") ? zi(t) : t.startsWith("text:") ? kd(t) : Lr(t)).filter((t) => !!t).slice(0, p.goal.feed.maxMechanics);
}
async function Os(e, t, n = {}) {
  var s;
  const a = $m(((s = e.deck.vision) == null ? void 0 : s.goalFeatures) || []), r = /* @__PURE__ */ new Map(), o = await Promise.all(a.map(async (i) => await Se(`${i} ${Fe(e.identity, e.deck)} ${Le(e.deck)} -t:land${Be(e.deck.companion)}`, p.goal.feed.searchPages, "edhrec", n)));
  return a.forEach((i, l) => {
    var f;
    const u = ((f = /^otag:([a-z0-9-]+)$/.exec(i)) == null ? void 0 : f[1]) ?? (i === zi("body:discount") ? mr : void 0);
    for (const d of o[l])
      u && Dt(d.name, [u]), r.has(d.name) || r.set(d.name, { name: d.name, signals: {}, reasons: [] });
  }), [...r.values()];
}
const Lm = { id: "goal", label: "Your goal", gather: (e) => Os(e), refresh: (e) => Os(e) };
async function As(e) {
  const t = /* @__PURE__ */ new Map();
  for (const n of p.bracketPower.searches) {
    if (je(e.deck) < n.from) continue;
    const a = await Se(`${n.query} ${Fe(e.identity, e.deck)} ${Le(e.deck)}${Be(e.deck.companion)}`, n.pages).catch(() => []);
    for (const r of a) t.has(r.name) || t.set(r.name, { name: r.name, signals: {}, reasons: [] });
  }
  return [...t.values()];
}
const Tm = { id: "bracket", label: "Bracket staples", gather: As, refresh: As };
async function _s(e) {
  const t = /* @__PURE__ */ new Map();
  for (const n of Bd(e.deck.concept)) {
    const a = await Se(`${n} ${Fe(e.identity, e.deck)} ${Le(e.deck)} -t:basic${Be(e.deck.companion)}`, p.concept.searchPages).catch(() => []);
    for (const r of a) t.has(r.name) || t.set(r.name, { name: r.name, signals: {}, reasons: [] });
  }
  return [...t.values()];
}
const Pm = { id: "concept", label: "Your concept", gather: _s, refresh: _s };
async function Fm(e) {
  const t = /* @__PURE__ */ new Map();
  for (const n of e.settings.rules || []) {
    const a = n.mode === "more" && !n.off && Er(e.deck, n.decks) ? Np(n).q : "";
    if (a)
      for (const r of await Se(`${a} ${Fe(e.identity, e.deck)} ${Le(e.deck)} -t:basic${Be(e.deck.companion)}`, 1).catch(() => []))
        t.has(r.name) || t.set(r.name, { name: r.name, signals: {}, reasons: [] });
  }
  return [...t.values()];
}
const Om = { id: "rules", label: "Your rules", gather: Fm };
async function Am(e) {
  const t = pi(e.deck);
  return t ? (await Se(`${t} ${Le(e.deck)} -t:land${Be(e.deck.companion)}`, p.rulebreaker.searchPages)).map((a) => ({ name: a.name, signals: { "scryfall.popularity": a.edhrecRank ? Math.max(0, 1 - Math.log10(a.edhrecRank) / 4.5) : 0 }, reasons: [] })) : [];
}
const _m = { id: "rulebreaker", label: "Rulebreaker", gather: Am }, qm = [Wu, Ef, $f, Lf, wm, Rm, Lm, Tm, Pm, Om, _m];
var Q = {};
/**
 * @license React
 * react.production.min.js
 *
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var qs;
function Dm() {
  if (qs) return Q;
  qs = 1;
  var e = Symbol.for("react.element"), t = Symbol.for("react.portal"), n = Symbol.for("react.fragment"), a = Symbol.for("react.strict_mode"), r = Symbol.for("react.profiler"), o = Symbol.for("react.provider"), s = Symbol.for("react.context"), i = Symbol.for("react.forward_ref"), l = Symbol.for("react.suspense"), u = Symbol.for("react.memo"), f = Symbol.for("react.lazy"), d = Symbol.iterator;
  function m(v) {
    return v === null || typeof v != "object" ? null : (v = d && v[d] || v["@@iterator"], typeof v == "function" ? v : null);
  }
  var h = { isMounted: function() {
    return !1;
  }, enqueueForceUpdate: function() {
  }, enqueueReplaceState: function() {
  }, enqueueSetState: function() {
  } }, y = Object.assign, w = {};
  function x(v, L, Y) {
    this.props = v, this.context = L, this.refs = w, this.updater = Y || h;
  }
  x.prototype.isReactComponent = {}, x.prototype.setState = function(v, L) {
    if (typeof v != "object" && typeof v != "function" && v != null) throw Error("setState(...): takes an object of state variables to update or a function which returns an object of state variables.");
    this.updater.enqueueSetState(this, v, L, "setState");
  }, x.prototype.forceUpdate = function(v) {
    this.updater.enqueueForceUpdate(this, v, "forceUpdate");
  };
  function b() {
  }
  b.prototype = x.prototype;
  function C(v, L, Y) {
    this.props = v, this.context = L, this.refs = w, this.updater = Y || h;
  }
  var $ = C.prototype = new b();
  $.constructor = C, y($, x.prototype), $.isPureReactComponent = !0;
  var S = Array.isArray, R = Object.prototype.hasOwnProperty, F = { current: null }, O = { key: !0, ref: !0, __self: !0, __source: !0 };
  function D(v, L, Y) {
    var V, X = {}, oe = null, re = null;
    if (L != null) for (V in L.ref !== void 0 && (re = L.ref), L.key !== void 0 && (oe = "" + L.key), L) R.call(L, V) && !O.hasOwnProperty(V) && (X[V] = L[V]);
    var ne = arguments.length - 2;
    if (ne === 1) X.children = Y;
    else if (1 < ne) {
      for (var A = Array(ne), J = 0; J < ne; J++) A[J] = arguments[J + 2];
      X.children = A;
    }
    if (v && v.defaultProps) for (V in ne = v.defaultProps, ne) X[V] === void 0 && (X[V] = ne[V]);
    return { $$typeof: e, type: v, key: oe, ref: re, props: X, _owner: F.current };
  }
  function N(v, L) {
    return { $$typeof: e, type: v.type, key: L, ref: v.ref, props: v.props, _owner: v._owner };
  }
  function G(v) {
    return typeof v == "object" && v !== null && v.$$typeof === e;
  }
  function _(v) {
    var L = { "=": "=0", ":": "=2" };
    return "$" + v.replace(/[=:]/g, function(Y) {
      return L[Y];
    });
  }
  var I = /\/+/g;
  function H(v, L) {
    return typeof v == "object" && v !== null && v.key != null ? _("" + v.key) : L.toString(36);
  }
  function q(v, L, Y, V, X) {
    var oe = typeof v;
    (oe === "undefined" || oe === "boolean") && (v = null);
    var re = !1;
    if (v === null) re = !0;
    else switch (oe) {
      case "string":
      case "number":
        re = !0;
        break;
      case "object":
        switch (v.$$typeof) {
          case e:
          case t:
            re = !0;
        }
    }
    if (re) return re = v, X = X(re), v = V === "" ? "." + H(re, 0) : V, S(X) ? (Y = "", v != null && (Y = v.replace(I, "$&/") + "/"), q(X, L, Y, "", function(J) {
      return J;
    })) : X != null && (G(X) && (X = N(X, Y + (!X.key || re && re.key === X.key ? "" : ("" + X.key).replace(I, "$&/") + "/") + v)), L.push(X)), 1;
    if (re = 0, V = V === "" ? "." : V + ":", S(v)) for (var ne = 0; ne < v.length; ne++) {
      oe = v[ne];
      var A = V + H(oe, ne);
      re += q(oe, L, Y, A, X);
    }
    else if (A = m(v), typeof A == "function") for (v = A.call(v), ne = 0; !(oe = v.next()).done; ) oe = oe.value, A = V + H(oe, ne++), re += q(oe, L, Y, A, X);
    else if (oe === "object") throw L = String(v), Error("Objects are not valid as a React child (found: " + (L === "[object Object]" ? "object with keys {" + Object.keys(v).join(", ") + "}" : L) + "). If you meant to render a collection of children, use an array instead.");
    return re;
  }
  function pe(v, L, Y) {
    if (v == null) return v;
    var V = [], X = 0;
    return q(v, V, "", "", function(oe) {
      return L.call(Y, oe, X++);
    }), V;
  }
  function we(v) {
    if (v._status === -1) {
      var L = v._result;
      L = L(), L.then(function(Y) {
        (v._status === 0 || v._status === -1) && (v._status = 1, v._result = Y);
      }, function(Y) {
        (v._status === 0 || v._status === -1) && (v._status = 2, v._result = Y);
      }), v._status === -1 && (v._status = 0, v._result = L);
    }
    if (v._status === 1) return v._result.default;
    throw v._result;
  }
  var j = { current: null }, Me = { transition: null }, Oe = { ReactCurrentDispatcher: j, ReactCurrentBatchConfig: Me, ReactCurrentOwner: F };
  function Te() {
    throw Error("act(...) is not supported in production builds of React.");
  }
  return Q.Children = { map: pe, forEach: function(v, L, Y) {
    pe(v, function() {
      L.apply(this, arguments);
    }, Y);
  }, count: function(v) {
    var L = 0;
    return pe(v, function() {
      L++;
    }), L;
  }, toArray: function(v) {
    return pe(v, function(L) {
      return L;
    }) || [];
  }, only: function(v) {
    if (!G(v)) throw Error("React.Children.only expected to receive a single React element child.");
    return v;
  } }, Q.Component = x, Q.Fragment = n, Q.Profiler = r, Q.PureComponent = C, Q.StrictMode = a, Q.Suspense = l, Q.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED = Oe, Q.act = Te, Q.cloneElement = function(v, L, Y) {
    if (v == null) throw Error("React.cloneElement(...): The argument must be a React element, but you passed " + v + ".");
    var V = y({}, v.props), X = v.key, oe = v.ref, re = v._owner;
    if (L != null) {
      if (L.ref !== void 0 && (oe = L.ref, re = F.current), L.key !== void 0 && (X = "" + L.key), v.type && v.type.defaultProps) var ne = v.type.defaultProps;
      for (A in L) R.call(L, A) && !O.hasOwnProperty(A) && (V[A] = L[A] === void 0 && ne !== void 0 ? ne[A] : L[A]);
    }
    var A = arguments.length - 2;
    if (A === 1) V.children = Y;
    else if (1 < A) {
      ne = Array(A);
      for (var J = 0; J < A; J++) ne[J] = arguments[J + 2];
      V.children = ne;
    }
    return { $$typeof: e, type: v.type, key: X, ref: oe, props: V, _owner: re };
  }, Q.createContext = function(v) {
    return v = { $$typeof: s, _currentValue: v, _currentValue2: v, _threadCount: 0, Provider: null, Consumer: null, _defaultValue: null, _globalName: null }, v.Provider = { $$typeof: o, _context: v }, v.Consumer = v;
  }, Q.createElement = D, Q.createFactory = function(v) {
    var L = D.bind(null, v);
    return L.type = v, L;
  }, Q.createRef = function() {
    return { current: null };
  }, Q.forwardRef = function(v) {
    return { $$typeof: i, render: v };
  }, Q.isValidElement = G, Q.lazy = function(v) {
    return { $$typeof: f, _payload: { _status: -1, _result: v }, _init: we };
  }, Q.memo = function(v, L) {
    return { $$typeof: u, type: v, compare: L === void 0 ? null : L };
  }, Q.startTransition = function(v) {
    var L = Me.transition;
    Me.transition = {};
    try {
      v();
    } finally {
      Me.transition = L;
    }
  }, Q.unstable_act = Te, Q.useCallback = function(v, L) {
    return j.current.useCallback(v, L);
  }, Q.useContext = function(v) {
    return j.current.useContext(v);
  }, Q.useDebugValue = function() {
  }, Q.useDeferredValue = function(v) {
    return j.current.useDeferredValue(v);
  }, Q.useEffect = function(v, L) {
    return j.current.useEffect(v, L);
  }, Q.useId = function() {
    return j.current.useId();
  }, Q.useImperativeHandle = function(v, L, Y) {
    return j.current.useImperativeHandle(v, L, Y);
  }, Q.useInsertionEffect = function(v, L) {
    return j.current.useInsertionEffect(v, L);
  }, Q.useLayoutEffect = function(v, L) {
    return j.current.useLayoutEffect(v, L);
  }, Q.useMemo = function(v, L) {
    return j.current.useMemo(v, L);
  }, Q.useReducer = function(v, L, Y) {
    return j.current.useReducer(v, L, Y);
  }, Q.useRef = function(v) {
    return j.current.useRef(v);
  }, Q.useState = function(v) {
    return j.current.useState(v);
  }, Q.useSyncExternalStore = function(v, L, Y) {
    return j.current.useSyncExternalStore(v, L, Y);
  }, Q.useTransition = function() {
    return j.current.useTransition();
  }, Q.version = "18.3.1", Q;
}
var Pt = { exports: {} };
/**
 * @license React
 * react.development.js
 *
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
Pt.exports;
var Ds;
function Wm() {
  return Ds || (Ds = 1, function(e, t) {
    process.env.NODE_ENV !== "production" && function() {
      typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ < "u" && typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.registerInternalModuleStart == "function" && __REACT_DEVTOOLS_GLOBAL_HOOK__.registerInternalModuleStart(new Error());
      var n = "18.3.1", a = Symbol.for("react.element"), r = Symbol.for("react.portal"), o = Symbol.for("react.fragment"), s = Symbol.for("react.strict_mode"), i = Symbol.for("react.profiler"), l = Symbol.for("react.provider"), u = Symbol.for("react.context"), f = Symbol.for("react.forward_ref"), d = Symbol.for("react.suspense"), m = Symbol.for("react.suspense_list"), h = Symbol.for("react.memo"), y = Symbol.for("react.lazy"), w = Symbol.for("react.offscreen"), x = Symbol.iterator, b = "@@iterator";
      function C(c) {
        if (c === null || typeof c != "object")
          return null;
        var g = x && c[x] || c[b];
        return typeof g == "function" ? g : null;
      }
      var $ = {
        /**
         * @internal
         * @type {ReactComponent}
         */
        current: null
      }, S = {
        transition: null
      }, R = {
        current: null,
        // Used to reproduce behavior of `batchedUpdates` in legacy mode.
        isBatchingLegacy: !1,
        didScheduleLegacyUpdate: !1
      }, F = {
        /**
         * @internal
         * @type {ReactComponent}
         */
        current: null
      }, O = {}, D = null;
      function N(c) {
        D = c;
      }
      O.setExtraStackFrame = function(c) {
        D = c;
      }, O.getCurrentStack = null, O.getStackAddendum = function() {
        var c = "";
        D && (c += D);
        var g = O.getCurrentStack;
        return g && (c += g() || ""), c;
      };
      var G = !1, _ = !1, I = !1, H = !1, q = !1, pe = {
        ReactCurrentDispatcher: $,
        ReactCurrentBatchConfig: S,
        ReactCurrentOwner: F
      };
      pe.ReactDebugCurrentFrame = O, pe.ReactCurrentActQueue = R;
      function we(c) {
        {
          for (var g = arguments.length, k = new Array(g > 1 ? g - 1 : 0), M = 1; M < g; M++)
            k[M - 1] = arguments[M];
          Me("warn", c, k);
        }
      }
      function j(c) {
        {
          for (var g = arguments.length, k = new Array(g > 1 ? g - 1 : 0), M = 1; M < g; M++)
            k[M - 1] = arguments[M];
          Me("error", c, k);
        }
      }
      function Me(c, g, k) {
        {
          var M = pe.ReactDebugCurrentFrame, P = M.getStackAddendum();
          P !== "" && (g += "%s", k = k.concat([P]));
          var z = k.map(function(W) {
            return String(W);
          });
          z.unshift("Warning: " + g), Function.prototype.apply.call(console[c], console, z);
        }
      }
      var Oe = {};
      function Te(c, g) {
        {
          var k = c.constructor, M = k && (k.displayName || k.name) || "ReactClass", P = M + "." + g;
          if (Oe[P])
            return;
          j("Can't call %s on a component that is not yet mounted. This is a no-op, but it might indicate a bug in your application. Instead, assign to `this.state` directly or define a `state = {};` class property with the desired state in the %s component.", g, M), Oe[P] = !0;
        }
      }
      var v = {
        /**
         * Checks whether or not this composite component is mounted.
         * @param {ReactClass} publicInstance The instance we want to test.
         * @return {boolean} True if mounted, false otherwise.
         * @protected
         * @final
         */
        isMounted: function(c) {
          return !1;
        },
        /**
         * Forces an update. This should only be invoked when it is known with
         * certainty that we are **not** in a DOM transaction.
         *
         * You may want to call this when you know that some deeper aspect of the
         * component's state has changed but `setState` was not called.
         *
         * This will not invoke `shouldComponentUpdate`, but it will invoke
         * `componentWillUpdate` and `componentDidUpdate`.
         *
         * @param {ReactClass} publicInstance The instance that should rerender.
         * @param {?function} callback Called after component is updated.
         * @param {?string} callerName name of the calling function in the public API.
         * @internal
         */
        enqueueForceUpdate: function(c, g, k) {
          Te(c, "forceUpdate");
        },
        /**
         * Replaces all of the state. Always use this or `setState` to mutate state.
         * You should treat `this.state` as immutable.
         *
         * There is no guarantee that `this.state` will be immediately updated, so
         * accessing `this.state` after calling this method may return the old value.
         *
         * @param {ReactClass} publicInstance The instance that should rerender.
         * @param {object} completeState Next state.
         * @param {?function} callback Called after component is updated.
         * @param {?string} callerName name of the calling function in the public API.
         * @internal
         */
        enqueueReplaceState: function(c, g, k, M) {
          Te(c, "replaceState");
        },
        /**
         * Sets a subset of the state. This only exists because _pendingState is
         * internal. This provides a merging strategy that is not available to deep
         * properties which is confusing. TODO: Expose pendingState or don't use it
         * during the merge.
         *
         * @param {ReactClass} publicInstance The instance that should rerender.
         * @param {object} partialState Next partial state to be merged with state.
         * @param {?function} callback Called after component is updated.
         * @param {?string} Name of the calling function in the public API.
         * @internal
         */
        enqueueSetState: function(c, g, k, M) {
          Te(c, "setState");
        }
      }, L = Object.assign, Y = {};
      Object.freeze(Y);
      function V(c, g, k) {
        this.props = c, this.context = g, this.refs = Y, this.updater = k || v;
      }
      V.prototype.isReactComponent = {}, V.prototype.setState = function(c, g) {
        if (typeof c != "object" && typeof c != "function" && c != null)
          throw new Error("setState(...): takes an object of state variables to update or a function which returns an object of state variables.");
        this.updater.enqueueSetState(this, c, g, "setState");
      }, V.prototype.forceUpdate = function(c) {
        this.updater.enqueueForceUpdate(this, c, "forceUpdate");
      };
      {
        var X = {
          isMounted: ["isMounted", "Instead, make sure to clean up subscriptions and pending requests in componentWillUnmount to prevent memory leaks."],
          replaceState: ["replaceState", "Refactor your code to use setState instead (see https://github.com/facebook/react/issues/3236)."]
        }, oe = function(c, g) {
          Object.defineProperty(V.prototype, c, {
            get: function() {
              we("%s(...) is deprecated in plain JavaScript React classes. %s", g[0], g[1]);
            }
          });
        };
        for (var re in X)
          X.hasOwnProperty(re) && oe(re, X[re]);
      }
      function ne() {
      }
      ne.prototype = V.prototype;
      function A(c, g, k) {
        this.props = c, this.context = g, this.refs = Y, this.updater = k || v;
      }
      var J = A.prototype = new ne();
      J.constructor = A, L(J, V.prototype), J.isPureReactComponent = !0;
      function le() {
        var c = {
          current: null
        };
        return Object.seal(c), c;
      }
      var Ae = Array.isArray;
      function ce(c) {
        return Ae(c);
      }
      function $e(c) {
        {
          var g = typeof Symbol == "function" && Symbol.toStringTag, k = g && c[Symbol.toStringTag] || c.constructor.name || "Object";
          return k;
        }
      }
      function lt(c) {
        try {
          return _e(c), !1;
        } catch {
          return !0;
        }
      }
      function _e(c) {
        return "" + c;
      }
      function Ze(c) {
        if (lt(c))
          return j("The provided key is an unsupported type %s. This value must be coerced to a string before before using it here.", $e(c)), _e(c);
      }
      function Yt(c, g, k) {
        var M = c.displayName;
        if (M)
          return M;
        var P = g.displayName || g.name || "";
        return P !== "" ? k + "(" + P + ")" : k;
      }
      function Ct(c) {
        return c.displayName || "Context";
      }
      function E(c) {
        if (c == null)
          return null;
        if (typeof c.tag == "number" && j("Received an unexpected object in getComponentNameFromType(). This is likely a bug in React. Please file an issue."), typeof c == "function")
          return c.displayName || c.name || null;
        if (typeof c == "string")
          return c;
        switch (c) {
          case o:
            return "Fragment";
          case r:
            return "Portal";
          case i:
            return "Profiler";
          case s:
            return "StrictMode";
          case d:
            return "Suspense";
          case m:
            return "SuspenseList";
        }
        if (typeof c == "object")
          switch (c.$$typeof) {
            case u:
              var g = c;
              return Ct(g) + ".Consumer";
            case l:
              var k = c;
              return Ct(k._context) + ".Provider";
            case f:
              return Yt(c, c.render, "ForwardRef");
            case h:
              var M = c.displayName || null;
              return M !== null ? M : E(c.type) || "Memo";
            case y: {
              var P = c, z = P._payload, W = P._init;
              try {
                return E(W(z));
              } catch {
                return null;
              }
            }
          }
        return null;
      }
      var T = Object.prototype.hasOwnProperty, K = {
        key: !0,
        ref: !0,
        __self: !0,
        __source: !0
      }, ae, de, se;
      se = {};
      function me(c) {
        if (T.call(c, "ref")) {
          var g = Object.getOwnPropertyDescriptor(c, "ref").get;
          if (g && g.isReactWarning)
            return !1;
        }
        return c.ref !== void 0;
      }
      function ge(c) {
        if (T.call(c, "key")) {
          var g = Object.getOwnPropertyDescriptor(c, "key").get;
          if (g && g.isReactWarning)
            return !1;
        }
        return c.key !== void 0;
      }
      function Kn(c, g) {
        var k = function() {
          ae || (ae = !0, j("%s: `key` is not a prop. Trying to access it will result in `undefined` being returned. If you need to access the same value within the child component, you should pass it as a different prop. (https://reactjs.org/link/special-props)", g));
        };
        k.isReactWarning = !0, Object.defineProperty(c, "key", {
          get: k,
          configurable: !0
        });
      }
      function Yl(c, g) {
        var k = function() {
          de || (de = !0, j("%s: `ref` is not a prop. Trying to access it will result in `undefined` being returned. If you need to access the same value within the child component, you should pass it as a different prop. (https://reactjs.org/link/special-props)", g));
        };
        k.isReactWarning = !0, Object.defineProperty(c, "ref", {
          get: k,
          configurable: !0
        });
      }
      function Hl(c) {
        if (typeof c.ref == "string" && F.current && c.__self && F.current.stateNode !== c.__self) {
          var g = E(F.current.type);
          se[g] || (j('Component "%s" contains the string ref "%s". Support for string refs will be removed in a future major release. This case cannot be automatically converted to an arrow function. We ask you to manually fix this case by using useRef() or createRef() instead. Learn more about using refs safely here: https://reactjs.org/link/strict-mode-string-ref', g, c.ref), se[g] = !0);
        }
      }
      var Qn = function(c, g, k, M, P, z, W) {
        var U = {
          // This tag allows us to uniquely identify this as a React Element
          $$typeof: a,
          // Built-in properties that belong on the element
          type: c,
          key: g,
          ref: k,
          props: W,
          // Record the component responsible for creating this element.
          _owner: z
        };
        return U._store = {}, Object.defineProperty(U._store, "validated", {
          configurable: !1,
          enumerable: !1,
          writable: !0,
          value: !1
        }), Object.defineProperty(U, "_self", {
          configurable: !1,
          enumerable: !1,
          writable: !1,
          value: M
        }), Object.defineProperty(U, "_source", {
          configurable: !1,
          enumerable: !1,
          writable: !1,
          value: P
        }), Object.freeze && (Object.freeze(U.props), Object.freeze(U)), U;
      };
      function Kl(c, g, k) {
        var M, P = {}, z = null, W = null, U = null, Z = null;
        if (g != null) {
          me(g) && (W = g.ref, Hl(g)), ge(g) && (Ze(g.key), z = "" + g.key), U = g.__self === void 0 ? null : g.__self, Z = g.__source === void 0 ? null : g.__source;
          for (M in g)
            T.call(g, M) && !K.hasOwnProperty(M) && (P[M] = g[M]);
        }
        var ie = arguments.length - 2;
        if (ie === 1)
          P.children = k;
        else if (ie > 1) {
          for (var ue = Array(ie), fe = 0; fe < ie; fe++)
            ue[fe] = arguments[fe + 2];
          Object.freeze && Object.freeze(ue), P.children = ue;
        }
        if (c && c.defaultProps) {
          var he = c.defaultProps;
          for (M in he)
            P[M] === void 0 && (P[M] = he[M]);
        }
        if (z || W) {
          var ye = typeof c == "function" ? c.displayName || c.name || "Unknown" : c;
          z && Kn(P, ye), W && Yl(P, ye);
        }
        return Qn(c, z, W, U, Z, F.current, P);
      }
      function Ql(c, g) {
        var k = Qn(c.type, g, c.ref, c._self, c._source, c._owner, c.props);
        return k;
      }
      function Xl(c, g, k) {
        if (c == null)
          throw new Error("React.cloneElement(...): The argument must be a React element, but you passed " + c + ".");
        var M, P = L({}, c.props), z = c.key, W = c.ref, U = c._self, Z = c._source, ie = c._owner;
        if (g != null) {
          me(g) && (W = g.ref, ie = F.current), ge(g) && (Ze(g.key), z = "" + g.key);
          var ue;
          c.type && c.type.defaultProps && (ue = c.type.defaultProps);
          for (M in g)
            T.call(g, M) && !K.hasOwnProperty(M) && (g[M] === void 0 && ue !== void 0 ? P[M] = ue[M] : P[M] = g[M]);
        }
        var fe = arguments.length - 2;
        if (fe === 1)
          P.children = k;
        else if (fe > 1) {
          for (var he = Array(fe), ye = 0; ye < fe; ye++)
            he[ye] = arguments[ye + 2];
          P.children = he;
        }
        return Qn(c.type, z, W, U, Z, ie, P);
      }
      function ct(c) {
        return typeof c == "object" && c !== null && c.$$typeof === a;
      }
      var Tr = ".", Jl = ":";
      function Zl(c) {
        var g = /[=:]/g, k = {
          "=": "=0",
          ":": "=2"
        }, M = c.replace(g, function(P) {
          return k[P];
        });
        return "$" + M;
      }
      var Pr = !1, ec = /\/+/g;
      function Fr(c) {
        return c.replace(ec, "$&/");
      }
      function Xn(c, g) {
        return typeof c == "object" && c !== null && c.key != null ? (Ze(c.key), Zl("" + c.key)) : g.toString(36);
      }
      function Ht(c, g, k, M, P) {
        var z = typeof c;
        (z === "undefined" || z === "boolean") && (c = null);
        var W = !1;
        if (c === null)
          W = !0;
        else
          switch (z) {
            case "string":
            case "number":
              W = !0;
              break;
            case "object":
              switch (c.$$typeof) {
                case a:
                case r:
                  W = !0;
              }
          }
        if (W) {
          var U = c, Z = P(U), ie = M === "" ? Tr + Xn(U, 0) : M;
          if (ce(Z)) {
            var ue = "";
            ie != null && (ue = Fr(ie) + "/"), Ht(Z, g, ue, "", function(Vc) {
              return Vc;
            });
          } else Z != null && (ct(Z) && (Z.key && (!U || U.key !== Z.key) && Ze(Z.key), Z = Ql(
            Z,
            // Keep both the (mapped) and old keys if they differ, just as
            // traverseAllChildren used to do for objects as children
            k + // $FlowFixMe Flow incorrectly thinks React.Portal doesn't have a key
            (Z.key && (!U || U.key !== Z.key) ? (
              // $FlowFixMe Flow incorrectly thinks existing element's key can be a number
              // eslint-disable-next-line react-internal/safe-string-coercion
              Fr("" + Z.key) + "/"
            ) : "") + ie
          )), g.push(Z));
          return 1;
        }
        var fe, he, ye = 0, ve = M === "" ? Tr : M + Jl;
        if (ce(c))
          for (var nn = 0; nn < c.length; nn++)
            fe = c[nn], he = ve + Xn(fe, nn), ye += Ht(fe, g, k, he, P);
        else {
          var sa = C(c);
          if (typeof sa == "function") {
            var ao = c;
            sa === ao.entries && (Pr || we("Using Maps as children is not supported. Use an array of keyed ReactElements instead."), Pr = !0);
            for (var Gc = sa.call(ao), ro, Uc = 0; !(ro = Gc.next()).done; )
              fe = ro.value, he = ve + Xn(fe, Uc++), ye += Ht(fe, g, k, he, P);
          } else if (z === "object") {
            var oo = String(c);
            throw new Error("Objects are not valid as a React child (found: " + (oo === "[object Object]" ? "object with keys {" + Object.keys(c).join(", ") + "}" : oo) + "). If you meant to render a collection of children, use an array instead.");
          }
        }
        return ye;
      }
      function Kt(c, g, k) {
        if (c == null)
          return c;
        var M = [], P = 0;
        return Ht(c, M, "", "", function(z) {
          return g.call(k, z, P++);
        }), M;
      }
      function tc(c) {
        var g = 0;
        return Kt(c, function() {
          g++;
        }), g;
      }
      function nc(c, g, k) {
        Kt(c, function() {
          g.apply(this, arguments);
        }, k);
      }
      function ac(c) {
        return Kt(c, function(g) {
          return g;
        }) || [];
      }
      function rc(c) {
        if (!ct(c))
          throw new Error("React.Children.only expected to receive a single React element child.");
        return c;
      }
      function oc(c) {
        var g = {
          $$typeof: u,
          // As a workaround to support multiple concurrent renderers, we categorize
          // some renderers as primary and others as secondary. We only expect
          // there to be two concurrent renderers at most: React Native (primary) and
          // Fabric (secondary); React DOM (primary) and React ART (secondary).
          // Secondary renderers store their context values on separate fields.
          _currentValue: c,
          _currentValue2: c,
          // Used to track how many concurrent renderers this context currently
          // supports within in a single renderer. Such as parallel server rendering.
          _threadCount: 0,
          // These are circular
          Provider: null,
          Consumer: null,
          // Add these to use same hidden class in VM as ServerContext
          _defaultValue: null,
          _globalName: null
        };
        g.Provider = {
          $$typeof: l,
          _context: g
        };
        var k = !1, M = !1, P = !1;
        {
          var z = {
            $$typeof: u,
            _context: g
          };
          Object.defineProperties(z, {
            Provider: {
              get: function() {
                return M || (M = !0, j("Rendering <Context.Consumer.Provider> is not supported and will be removed in a future major release. Did you mean to render <Context.Provider> instead?")), g.Provider;
              },
              set: function(W) {
                g.Provider = W;
              }
            },
            _currentValue: {
              get: function() {
                return g._currentValue;
              },
              set: function(W) {
                g._currentValue = W;
              }
            },
            _currentValue2: {
              get: function() {
                return g._currentValue2;
              },
              set: function(W) {
                g._currentValue2 = W;
              }
            },
            _threadCount: {
              get: function() {
                return g._threadCount;
              },
              set: function(W) {
                g._threadCount = W;
              }
            },
            Consumer: {
              get: function() {
                return k || (k = !0, j("Rendering <Context.Consumer.Consumer> is not supported and will be removed in a future major release. Did you mean to render <Context.Consumer> instead?")), g.Consumer;
              }
            },
            displayName: {
              get: function() {
                return g.displayName;
              },
              set: function(W) {
                P || (we("Setting `displayName` on Context.Consumer has no effect. You should set it directly on the context with Context.displayName = '%s'.", W), P = !0);
              }
            }
          }), g.Consumer = z;
        }
        return g._currentRenderer = null, g._currentRenderer2 = null, g;
      }
      var Et = -1, Jn = 0, Or = 1, sc = 2;
      function ic(c) {
        if (c._status === Et) {
          var g = c._result, k = g();
          if (k.then(function(z) {
            if (c._status === Jn || c._status === Et) {
              var W = c;
              W._status = Or, W._result = z;
            }
          }, function(z) {
            if (c._status === Jn || c._status === Et) {
              var W = c;
              W._status = sc, W._result = z;
            }
          }), c._status === Et) {
            var M = c;
            M._status = Jn, M._result = k;
          }
        }
        if (c._status === Or) {
          var P = c._result;
          return P === void 0 && j(`lazy: Expected the result of a dynamic import() call. Instead received: %s

Your code should look like: 
  const MyComponent = lazy(() => import('./MyComponent'))

Did you accidentally put curly braces around the import?`, P), "default" in P || j(`lazy: Expected the result of a dynamic import() call. Instead received: %s

Your code should look like: 
  const MyComponent = lazy(() => import('./MyComponent'))`, P), P.default;
        } else
          throw c._result;
      }
      function lc(c) {
        var g = {
          // We use these fields to store the result.
          _status: Et,
          _result: c
        }, k = {
          $$typeof: y,
          _payload: g,
          _init: ic
        };
        {
          var M, P;
          Object.defineProperties(k, {
            defaultProps: {
              configurable: !0,
              get: function() {
                return M;
              },
              set: function(z) {
                j("React.lazy(...): It is not supported to assign `defaultProps` to a lazy component import. Either specify them where the component is defined, or create a wrapping component around it."), M = z, Object.defineProperty(k, "defaultProps", {
                  enumerable: !0
                });
              }
            },
            propTypes: {
              configurable: !0,
              get: function() {
                return P;
              },
              set: function(z) {
                j("React.lazy(...): It is not supported to assign `propTypes` to a lazy component import. Either specify them where the component is defined, or create a wrapping component around it."), P = z, Object.defineProperty(k, "propTypes", {
                  enumerable: !0
                });
              }
            }
          });
        }
        return k;
      }
      function cc(c) {
        c != null && c.$$typeof === h ? j("forwardRef requires a render function but received a `memo` component. Instead of forwardRef(memo(...)), use memo(forwardRef(...)).") : typeof c != "function" ? j("forwardRef requires a render function but was given %s.", c === null ? "null" : typeof c) : c.length !== 0 && c.length !== 2 && j("forwardRef render functions accept exactly two parameters: props and ref. %s", c.length === 1 ? "Did you forget to use the ref parameter?" : "Any additional parameter will be undefined."), c != null && (c.defaultProps != null || c.propTypes != null) && j("forwardRef render functions do not support propTypes or defaultProps. Did you accidentally pass a React component?");
        var g = {
          $$typeof: f,
          render: c
        };
        {
          var k;
          Object.defineProperty(g, "displayName", {
            enumerable: !1,
            configurable: !0,
            get: function() {
              return k;
            },
            set: function(M) {
              k = M, !c.name && !c.displayName && (c.displayName = M);
            }
          });
        }
        return g;
      }
      var Ar;
      Ar = Symbol.for("react.module.reference");
      function _r(c) {
        return !!(typeof c == "string" || typeof c == "function" || c === o || c === i || q || c === s || c === d || c === m || H || c === w || G || _ || I || typeof c == "object" && c !== null && (c.$$typeof === y || c.$$typeof === h || c.$$typeof === l || c.$$typeof === u || c.$$typeof === f || // This needs to include all possible module reference object
        // types supported by any Flight configuration anywhere since
        // we don't know which Flight build this will end up being used
        // with.
        c.$$typeof === Ar || c.getModuleId !== void 0));
      }
      function uc(c, g) {
        _r(c) || j("memo: The first argument must be a component. Instead received: %s", c === null ? "null" : typeof c);
        var k = {
          $$typeof: h,
          type: c,
          compare: g === void 0 ? null : g
        };
        {
          var M;
          Object.defineProperty(k, "displayName", {
            enumerable: !1,
            configurable: !0,
            get: function() {
              return M;
            },
            set: function(P) {
              M = P, !c.name && !c.displayName && (c.displayName = P);
            }
          });
        }
        return k;
      }
      function Ce() {
        var c = $.current;
        return c === null && j(`Invalid hook call. Hooks can only be called inside of the body of a function component. This could happen for one of the following reasons:
1. You might have mismatching versions of React and the renderer (such as React DOM)
2. You might be breaking the Rules of Hooks
3. You might have more than one copy of React in the same app
See https://reactjs.org/link/invalid-hook-call for tips about how to debug and fix this problem.`), c;
      }
      function fc(c) {
        var g = Ce();
        if (c._context !== void 0) {
          var k = c._context;
          k.Consumer === c ? j("Calling useContext(Context.Consumer) is not supported, may cause bugs, and will be removed in a future major release. Did you mean to call useContext(Context) instead?") : k.Provider === c && j("Calling useContext(Context.Provider) is not supported. Did you mean to call useContext(Context) instead?");
        }
        return g.useContext(c);
      }
      function dc(c) {
        var g = Ce();
        return g.useState(c);
      }
      function hc(c, g, k) {
        var M = Ce();
        return M.useReducer(c, g, k);
      }
      function pc(c) {
        var g = Ce();
        return g.useRef(c);
      }
      function mc(c, g) {
        var k = Ce();
        return k.useEffect(c, g);
      }
      function gc(c, g) {
        var k = Ce();
        return k.useInsertionEffect(c, g);
      }
      function yc(c, g) {
        var k = Ce();
        return k.useLayoutEffect(c, g);
      }
      function bc(c, g) {
        var k = Ce();
        return k.useCallback(c, g);
      }
      function wc(c, g) {
        var k = Ce();
        return k.useMemo(c, g);
      }
      function vc(c, g, k) {
        var M = Ce();
        return M.useImperativeHandle(c, g, k);
      }
      function kc(c, g) {
        {
          var k = Ce();
          return k.useDebugValue(c, g);
        }
      }
      function xc() {
        var c = Ce();
        return c.useTransition();
      }
      function Sc(c) {
        var g = Ce();
        return g.useDeferredValue(c);
      }
      function Mc() {
        var c = Ce();
        return c.useId();
      }
      function Cc(c, g, k) {
        var M = Ce();
        return M.useSyncExternalStore(c, g, k);
      }
      var Rt = 0, qr, Dr, Wr, Br, jr, Ir, Nr;
      function zr() {
      }
      zr.__reactDisabledLog = !0;
      function Ec() {
        {
          if (Rt === 0) {
            qr = console.log, Dr = console.info, Wr = console.warn, Br = console.error, jr = console.group, Ir = console.groupCollapsed, Nr = console.groupEnd;
            var c = {
              configurable: !0,
              enumerable: !0,
              value: zr,
              writable: !0
            };
            Object.defineProperties(console, {
              info: c,
              log: c,
              warn: c,
              error: c,
              group: c,
              groupCollapsed: c,
              groupEnd: c
            });
          }
          Rt++;
        }
      }
      function Rc() {
        {
          if (Rt--, Rt === 0) {
            var c = {
              configurable: !0,
              enumerable: !0,
              writable: !0
            };
            Object.defineProperties(console, {
              log: L({}, c, {
                value: qr
              }),
              info: L({}, c, {
                value: Dr
              }),
              warn: L({}, c, {
                value: Wr
              }),
              error: L({}, c, {
                value: Br
              }),
              group: L({}, c, {
                value: jr
              }),
              groupCollapsed: L({}, c, {
                value: Ir
              }),
              groupEnd: L({}, c, {
                value: Nr
              })
            });
          }
          Rt < 0 && j("disabledDepth fell below zero. This is a bug in React. Please file an issue.");
        }
      }
      var Zn = pe.ReactCurrentDispatcher, ea;
      function Qt(c, g, k) {
        {
          if (ea === void 0)
            try {
              throw Error();
            } catch (P) {
              var M = P.stack.trim().match(/\n( *(at )?)/);
              ea = M && M[1] || "";
            }
          return `
` + ea + c;
        }
      }
      var ta = !1, Xt;
      {
        var $c = typeof WeakMap == "function" ? WeakMap : Map;
        Xt = new $c();
      }
      function Gr(c, g) {
        if (!c || ta)
          return "";
        {
          var k = Xt.get(c);
          if (k !== void 0)
            return k;
        }
        var M;
        ta = !0;
        var P = Error.prepareStackTrace;
        Error.prepareStackTrace = void 0;
        var z;
        z = Zn.current, Zn.current = null, Ec();
        try {
          if (g) {
            var W = function() {
              throw Error();
            };
            if (Object.defineProperty(W.prototype, "props", {
              set: function() {
                throw Error();
              }
            }), typeof Reflect == "object" && Reflect.construct) {
              try {
                Reflect.construct(W, []);
              } catch (ve) {
                M = ve;
              }
              Reflect.construct(c, [], W);
            } else {
              try {
                W.call();
              } catch (ve) {
                M = ve;
              }
              c.call(W.prototype);
            }
          } else {
            try {
              throw Error();
            } catch (ve) {
              M = ve;
            }
            c();
          }
        } catch (ve) {
          if (ve && M && typeof ve.stack == "string") {
            for (var U = ve.stack.split(`
`), Z = M.stack.split(`
`), ie = U.length - 1, ue = Z.length - 1; ie >= 1 && ue >= 0 && U[ie] !== Z[ue]; )
              ue--;
            for (; ie >= 1 && ue >= 0; ie--, ue--)
              if (U[ie] !== Z[ue]) {
                if (ie !== 1 || ue !== 1)
                  do
                    if (ie--, ue--, ue < 0 || U[ie] !== Z[ue]) {
                      var fe = `
` + U[ie].replace(" at new ", " at ");
                      return c.displayName && fe.includes("<anonymous>") && (fe = fe.replace("<anonymous>", c.displayName)), typeof c == "function" && Xt.set(c, fe), fe;
                    }
                  while (ie >= 1 && ue >= 0);
                break;
              }
          }
        } finally {
          ta = !1, Zn.current = z, Rc(), Error.prepareStackTrace = P;
        }
        var he = c ? c.displayName || c.name : "", ye = he ? Qt(he) : "";
        return typeof c == "function" && Xt.set(c, ye), ye;
      }
      function Lc(c, g, k) {
        return Gr(c, !1);
      }
      function Tc(c) {
        var g = c.prototype;
        return !!(g && g.isReactComponent);
      }
      function Jt(c, g, k) {
        if (c == null)
          return "";
        if (typeof c == "function")
          return Gr(c, Tc(c));
        if (typeof c == "string")
          return Qt(c);
        switch (c) {
          case d:
            return Qt("Suspense");
          case m:
            return Qt("SuspenseList");
        }
        if (typeof c == "object")
          switch (c.$$typeof) {
            case f:
              return Lc(c.render);
            case h:
              return Jt(c.type, g, k);
            case y: {
              var M = c, P = M._payload, z = M._init;
              try {
                return Jt(z(P), g, k);
              } catch {
              }
            }
          }
        return "";
      }
      var Ur = {}, Vr = pe.ReactDebugCurrentFrame;
      function Zt(c) {
        if (c) {
          var g = c._owner, k = Jt(c.type, c._source, g ? g.type : null);
          Vr.setExtraStackFrame(k);
        } else
          Vr.setExtraStackFrame(null);
      }
      function Pc(c, g, k, M, P) {
        {
          var z = Function.call.bind(T);
          for (var W in c)
            if (z(c, W)) {
              var U = void 0;
              try {
                if (typeof c[W] != "function") {
                  var Z = Error((M || "React class") + ": " + k + " type `" + W + "` is invalid; it must be a function, usually from the `prop-types` package, but received `" + typeof c[W] + "`.This often happens because of typos such as `PropTypes.function` instead of `PropTypes.func`.");
                  throw Z.name = "Invariant Violation", Z;
                }
                U = c[W](g, W, M, k, null, "SECRET_DO_NOT_PASS_THIS_OR_YOU_WILL_BE_FIRED");
              } catch (ie) {
                U = ie;
              }
              U && !(U instanceof Error) && (Zt(P), j("%s: type specification of %s `%s` is invalid; the type checker function must return `null` or an `Error` but returned a %s. You may have forgotten to pass an argument to the type checker creator (arrayOf, instanceOf, objectOf, oneOf, oneOfType, and shape all require an argument).", M || "React class", k, W, typeof U), Zt(null)), U instanceof Error && !(U.message in Ur) && (Ur[U.message] = !0, Zt(P), j("Failed %s type: %s", k, U.message), Zt(null));
            }
        }
      }
      function ut(c) {
        if (c) {
          var g = c._owner, k = Jt(c.type, c._source, g ? g.type : null);
          N(k);
        } else
          N(null);
      }
      var na;
      na = !1;
      function Yr() {
        if (F.current) {
          var c = E(F.current.type);
          if (c)
            return `

Check the render method of \`` + c + "`.";
        }
        return "";
      }
      function Fc(c) {
        if (c !== void 0) {
          var g = c.fileName.replace(/^.*[\\\/]/, ""), k = c.lineNumber;
          return `

Check your code at ` + g + ":" + k + ".";
        }
        return "";
      }
      function Oc(c) {
        return c != null ? Fc(c.__source) : "";
      }
      var Hr = {};
      function Ac(c) {
        var g = Yr();
        if (!g) {
          var k = typeof c == "string" ? c : c.displayName || c.name;
          k && (g = `

Check the top-level render call using <` + k + ">.");
        }
        return g;
      }
      function Kr(c, g) {
        if (!(!c._store || c._store.validated || c.key != null)) {
          c._store.validated = !0;
          var k = Ac(g);
          if (!Hr[k]) {
            Hr[k] = !0;
            var M = "";
            c && c._owner && c._owner !== F.current && (M = " It was passed a child from " + E(c._owner.type) + "."), ut(c), j('Each child in a list should have a unique "key" prop.%s%s See https://reactjs.org/link/warning-keys for more information.', k, M), ut(null);
          }
        }
      }
      function Qr(c, g) {
        if (typeof c == "object") {
          if (ce(c))
            for (var k = 0; k < c.length; k++) {
              var M = c[k];
              ct(M) && Kr(M, g);
            }
          else if (ct(c))
            c._store && (c._store.validated = !0);
          else if (c) {
            var P = C(c);
            if (typeof P == "function" && P !== c.entries)
              for (var z = P.call(c), W; !(W = z.next()).done; )
                ct(W.value) && Kr(W.value, g);
          }
        }
      }
      function Xr(c) {
        {
          var g = c.type;
          if (g == null || typeof g == "string")
            return;
          var k;
          if (typeof g == "function")
            k = g.propTypes;
          else if (typeof g == "object" && (g.$$typeof === f || // Note: Memo only checks outer props here.
          // Inner props are checked in the reconciler.
          g.$$typeof === h))
            k = g.propTypes;
          else
            return;
          if (k) {
            var M = E(g);
            Pc(k, c.props, "prop", M, c);
          } else if (g.PropTypes !== void 0 && !na) {
            na = !0;
            var P = E(g);
            j("Component %s declared `PropTypes` instead of `propTypes`. Did you misspell the property assignment?", P || "Unknown");
          }
          typeof g.getDefaultProps == "function" && !g.getDefaultProps.isReactClassApproved && j("getDefaultProps is only used on classic React.createClass definitions. Use a static property named `defaultProps` instead.");
        }
      }
      function _c(c) {
        {
          for (var g = Object.keys(c.props), k = 0; k < g.length; k++) {
            var M = g[k];
            if (M !== "children" && M !== "key") {
              ut(c), j("Invalid prop `%s` supplied to `React.Fragment`. React.Fragment can only have `key` and `children` props.", M), ut(null);
              break;
            }
          }
          c.ref !== null && (ut(c), j("Invalid attribute `ref` supplied to `React.Fragment`."), ut(null));
        }
      }
      function Jr(c, g, k) {
        var M = _r(c);
        if (!M) {
          var P = "";
          (c === void 0 || typeof c == "object" && c !== null && Object.keys(c).length === 0) && (P += " You likely forgot to export your component from the file it's defined in, or you might have mixed up default and named imports.");
          var z = Oc(g);
          z ? P += z : P += Yr();
          var W;
          c === null ? W = "null" : ce(c) ? W = "array" : c !== void 0 && c.$$typeof === a ? (W = "<" + (E(c.type) || "Unknown") + " />", P = " Did you accidentally export a JSX literal instead of a component?") : W = typeof c, j("React.createElement: type is invalid -- expected a string (for built-in components) or a class/function (for composite components) but got: %s.%s", W, P);
        }
        var U = Kl.apply(this, arguments);
        if (U == null)
          return U;
        if (M)
          for (var Z = 2; Z < arguments.length; Z++)
            Qr(arguments[Z], c);
        return c === o ? _c(U) : Xr(U), U;
      }
      var Zr = !1;
      function qc(c) {
        var g = Jr.bind(null, c);
        return g.type = c, Zr || (Zr = !0, we("React.createFactory() is deprecated and will be removed in a future major release. Consider using JSX or use React.createElement() directly instead.")), Object.defineProperty(g, "type", {
          enumerable: !1,
          get: function() {
            return we("Factory.type is deprecated. Access the class directly before passing it to createFactory."), Object.defineProperty(this, "type", {
              value: c
            }), c;
          }
        }), g;
      }
      function Dc(c, g, k) {
        for (var M = Xl.apply(this, arguments), P = 2; P < arguments.length; P++)
          Qr(arguments[P], M.type);
        return Xr(M), M;
      }
      function Wc(c, g) {
        var k = S.transition;
        S.transition = {};
        var M = S.transition;
        S.transition._updatedFibers = /* @__PURE__ */ new Set();
        try {
          c();
        } finally {
          if (S.transition = k, k === null && M._updatedFibers) {
            var P = M._updatedFibers.size;
            P > 10 && we("Detected a large number of updates inside startTransition. If this is due to a subscription please re-write it to use React provided hooks. Otherwise concurrent mode guarantees are off the table."), M._updatedFibers.clear();
          }
        }
      }
      var eo = !1, en = null;
      function Bc(c) {
        if (en === null)
          try {
            var g = ("require" + Math.random()).slice(0, 7), k = e && e[g];
            en = k.call(e, "timers").setImmediate;
          } catch {
            en = function(P) {
              eo === !1 && (eo = !0, typeof MessageChannel > "u" && j("This browser does not have a MessageChannel implementation, so enqueuing tasks via await act(async () => ...) will fail. Please file an issue at https://github.com/facebook/react/issues if you encounter this warning."));
              var z = new MessageChannel();
              z.port1.onmessage = P, z.port2.postMessage(void 0);
            };
          }
        return en(c);
      }
      var ft = 0, to = !1;
      function no(c) {
        {
          var g = ft;
          ft++, R.current === null && (R.current = []);
          var k = R.isBatchingLegacy, M;
          try {
            if (R.isBatchingLegacy = !0, M = c(), !k && R.didScheduleLegacyUpdate) {
              var P = R.current;
              P !== null && (R.didScheduleLegacyUpdate = !1, oa(P));
            }
          } catch (he) {
            throw tn(g), he;
          } finally {
            R.isBatchingLegacy = k;
          }
          if (M !== null && typeof M == "object" && typeof M.then == "function") {
            var z = M, W = !1, U = {
              then: function(he, ye) {
                W = !0, z.then(function(ve) {
                  tn(g), ft === 0 ? aa(ve, he, ye) : he(ve);
                }, function(ve) {
                  tn(g), ye(ve);
                });
              }
            };
            return !to && typeof Promise < "u" && Promise.resolve().then(function() {
            }).then(function() {
              W || (to = !0, j("You called act(async () => ...) without await. This could lead to unexpected testing behaviour, interleaving multiple act calls and mixing their scopes. You should - await act(async () => ...);"));
            }), U;
          } else {
            var Z = M;
            if (tn(g), ft === 0) {
              var ie = R.current;
              ie !== null && (oa(ie), R.current = null);
              var ue = {
                then: function(he, ye) {
                  R.current === null ? (R.current = [], aa(Z, he, ye)) : he(Z);
                }
              };
              return ue;
            } else {
              var fe = {
                then: function(he, ye) {
                  he(Z);
                }
              };
              return fe;
            }
          }
        }
      }
      function tn(c) {
        c !== ft - 1 && j("You seem to have overlapping act() calls, this is not supported. Be sure to await previous act() calls before making a new one. "), ft = c;
      }
      function aa(c, g, k) {
        {
          var M = R.current;
          if (M !== null)
            try {
              oa(M), Bc(function() {
                M.length === 0 ? (R.current = null, g(c)) : aa(c, g, k);
              });
            } catch (P) {
              k(P);
            }
          else
            g(c);
        }
      }
      var ra = !1;
      function oa(c) {
        if (!ra) {
          ra = !0;
          var g = 0;
          try {
            for (; g < c.length; g++) {
              var k = c[g];
              do
                k = k(!0);
              while (k !== null);
            }
            c.length = 0;
          } catch (M) {
            throw c = c.slice(g + 1), M;
          } finally {
            ra = !1;
          }
        }
      }
      var jc = Jr, Ic = Dc, Nc = qc, zc = {
        map: Kt,
        forEach: nc,
        count: tc,
        toArray: ac,
        only: rc
      };
      t.Children = zc, t.Component = V, t.Fragment = o, t.Profiler = i, t.PureComponent = A, t.StrictMode = s, t.Suspense = d, t.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED = pe, t.act = no, t.cloneElement = Ic, t.createContext = oc, t.createElement = jc, t.createFactory = Nc, t.createRef = le, t.forwardRef = cc, t.isValidElement = ct, t.lazy = lc, t.memo = uc, t.startTransition = Wc, t.unstable_act = no, t.useCallback = bc, t.useContext = fc, t.useDebugValue = kc, t.useDeferredValue = Sc, t.useEffect = mc, t.useId = Mc, t.useImperativeHandle = vc, t.useInsertionEffect = gc, t.useLayoutEffect = yc, t.useMemo = wc, t.useReducer = hc, t.useRef = pc, t.useState = dc, t.useSyncExternalStore = Cc, t.useTransition = xc, t.version = n, typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ < "u" && typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.registerInternalModuleStop == "function" && __REACT_DEVTOOLS_GLOBAL_HOOK__.registerInternalModuleStop(new Error());
    }();
  }(Pt, Pt.exports)), Pt.exports;
}
process.env.NODE_ENV === "production" ? Dm() : Wm();
const et = (e) => new Set(ke(e).filter(Wt));
function Ws(e, t) {
  if (!e.size || !t.size) return 0;
  let n = 0;
  for (const a of e) t.has(a) && n++;
  return n / (e.size + t.size - n);
}
function Bm(e, t, n = !1) {
  const a = (t == null ? void 0 : t.signals) || {};
  let r = (a["edhrec.synergy"] ?? 0) * 3 + (a["edhrec.inclusion"] ?? 0) + (a["spellbook.combo"] ?? 0) + (a["edhrec.theme"] ?? 0);
  return r += Math.min(1, et(e).size / 4) * 0.5, zn(e, t, n) && (r -= 3), p.quality.on && (r += (Cl(e, a) - 0.5) * p.quality.signpostWeight), r;
}
const jm = (e, t) => !t.startsWith("sub:") || new RegExp("\\b" + t.slice(4).replace(/[^a-z]/g, ".").replace(/f$/, "") + "(f|fs|ves|s|es)?\\b", "i").test(e.oracle.replace(/\bnon-\w+/gi, "").replace(new RegExp(e.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), ""));
function Im(e, t, n = 3) {
  const a = (t ? Nm(e, t, n) : at(e, n)).map((o) => "theme:" + o);
  for (const o of Gm(e)) a.length < n && a.length < 2 && a.push(o);
  if (a.length) return a;
  const r = Zu(e)[0];
  return r && a.length < 2 && a.push("theme:" + r.key), a;
}
function Nm(e, t, n) {
  var i;
  const a = zm(t), r = p.direction.labelPoolBonus, o = zt(e).map((l) => ({ key: l.key, v: l.score + r * Math.min(1, (a.get(l.key) || 0) / p.direction.labelPoolShare) }));
  o.sort((l, u) => u.v - l.v);
  const s = ((i = o[0]) == null ? void 0 : i.v) || 0;
  return o.filter((l, u) => u < 2 || l.v >= s * Pe.thirdAt).slice(0, n).map((l) => l.key);
}
const Bs = /* @__PURE__ */ new WeakMap();
function zm(e) {
  let t = Bs.get(e);
  if (!t) {
    t = /* @__PURE__ */ new Map();
    const n = e.filter((a) => !a.isLand);
    for (const a of n) for (const r of ze(a)) t.set(r, (t.get(r) || 0) + 1);
    for (const [a, r] of t) t.set(a, r / Math.max(1, n.length));
    Bs.set(e, t);
  }
  return t;
}
const Gm = (e) => {
  const t = ke(e).filter((n) => n.startsWith("sub:") && jm(e, n));
  return [.../* @__PURE__ */ new Set([...t, ...Ym(e)])];
}, Um = new RegExp("\\b(" + yi.join("|") + ")(?:s|es)?\\b", "gi"), Vm = { elves: "elf", dwarves: "dwarf", wolves: "wolf", fungi: "fungus" }, js = /* @__PURE__ */ new WeakMap();
function Ym(e) {
  let t = js.get(e);
  if (t) return t;
  const n = e.name.split(" // ")[0], a = e.oracle.split(n).join("").replace(/\([^)]*\)/g, "").replace(/\bcreate[^.]*?tokens?\b/gi, "").replace(/\bnon-?\w+/gi, ""), r = /* @__PURE__ */ new Set();
  for (const o of a.matchAll(Um)) r.add("sub:" + o[1].toLowerCase());
  for (const o of a.matchAll(/\b(elves|dwarves|wolves|fungi)\b/gi)) r.add("sub:" + Vm[o[1].toLowerCase()]);
  return t = [...r], js.set(e, t), t;
}
const Is = (e) => Hm(e) && !e.startsWith("role:") && !Jm(e), Hm = (e) => e.startsWith("sub:") || e.startsWith("text:") || e.startsWith("body:") || !!be(e), Km = /* @__PURE__ */ new Set(["kw:flying", "kw:haste", "kw:vigilance", "kw:trample", "kw:reach", "kw:defender", "kw:deathtouch", "kw:lifelink", "kw:menace", "kw:first strike", "kw:double strike", "kw:hexproof", "kw:indestructible", "kw:flash", "kw:ward", "kw:enchant", "kw:equip", "theme:etb", "theme:draw", "theme:transform"]), Qm = new Set(p.direction.keywordThemes.map((e) => "kw:" + e)), Xm = (e) => !e.startsWith("kw:") || Qm.has(e), Ns = (e) => Vt(e).filter((t) => !Km.has(t) && Xm(t)), Jm = (e) => e.startsWith("theme:") && In(e.slice(6));
function Zm(e) {
  const t = /* @__PURE__ */ new Map();
  for (const a of e) for (const r of new Set(Ns(a))) t.set(r, (t.get(r) || 0) + 1);
  const n = p.direction.minClusterSize;
  return (a) => {
    let r, o = 1 / 0;
    for (const s of Ns(a)) {
      const i = t.get(s) || 0;
      i >= n && (i < o || i === o && s.startsWith("otag:")) && (o = i, r = s);
    }
    return r;
  };
}
function eg(e) {
  const t = p.direction, n = /* @__PURE__ */ new Map(), a = new Set(e.flatMap((r) => r.picks.flatMap((o) => [...et(o)])));
  for (const r of e) {
    const o = r.picks.length ? t.passedWeight : t.skipWeight;
    for (const s of r.shown)
      if (!r.picks.some((i) => i.name === s.name))
        for (const i of et(s)) a.has(i) || n.set(i, (n.get(i) || 0) + o);
  }
  return n;
}
function tg(e, t, n, a, r, o = /* @__PURE__ */ new Set(), s = Math.random, i = [], l = /* @__PURE__ */ new Map()) {
  const u = p.direction, f = e.filter((b) => !b.isLand && !a.has(b.name) && !r.commanders.includes(b.name) && !nl(b, r.concept) && !Zi(b, r) && !ql(b, r)).map((b) => {
    const C = /* @__PURE__ */ new Set([...et(b), ...Ne(b, i).filter((D) => D.startsWith("body:") || D.startsWith("text:"))]), $ = i.filter((D) => C.has(D)).length;
    let S = 0;
    for (const D of C) S += l.get(D) || 0;
    const R = C.size ? u.rejectPenalty * S / C.size : 0, F = tl(b, r.concept).value * p.concept.roundBoost, O = r.bracket <= 2 ? Math.min(0, el(b, r).value) * 0.5 : 0;
    return { c: b, base: Bm(b, t.get(b.name), $ > 0) + s() * u.roundNoise + $ * p.goal.roundBoost - R + F + O + Dl(b, r) * p.rules.roundLean, f: C };
  }).filter((b) => b.f.size > 0).sort((b, C) => C.base - b.base).slice(0, u.poolSize);
  if (!f.length) return [];
  const d = [], m = (b, C, $ = u.diversity) => {
    for (let S = 0; S < C && b.length; S++) {
      let R = -1 / 0, F = 0;
      b.forEach((O, D) => {
        if (d.includes(O)) return;
        const N = Math.max(0, ...d.map((_) => Ws(_.f, O.f))), G = O.base - $ * N;
        G > R && (R = G, F = D);
      }), R > -1 / 0 && d.push(b[F]);
    }
  }, h = Zm(f.map((b) => b.c)), y = new Set([...a].map((b) => e.find((C) => C.name === b)).filter((b) => !!b).map(h).filter(Boolean)), w = (b) => {
    const C = /* @__PURE__ */ new Map();
    for (const S of f) {
      if (d.includes(S)) continue;
      const R = h(S.c);
      !R || y.has(R) || d.some((F) => h(F.c) === R) || C.has(R) || C.set(R, S);
    }
    const $ = [...C.values()];
    m($, b, u.diversity);
  }, x = Math.floor(a.size / u.cardsPerRound);
  if (i.length) {
    const b = [...a].map((S) => e.find((R) => R.name === S)).filter((S) => !!S), C = new Set(b.flatMap((S) => [...et(S)])), $ = x === 0 ? u.cardsPerRound - 1 : 1;
    for (const S of i) {
      if (d.length >= $) break;
      if (C.has(S)) continue;
      const R = f.find((F) => F.f.has(S) && !d.includes(F) && !d.some((O) => O.f.has(S) || h(O.c) === h(F.c)));
      R && (d.push(R), R.f.forEach((F) => C.add(F)));
    }
    d.forEach((S) => {
      const R = h(S.c);
      R && y.add(R);
    });
  }
  if (!n.length || x < u.openRounds)
    w(u.cardsPerRound - d.length), d.length < u.cardsPerRound && m(f, u.cardsPerRound - d.length);
  else {
    const b = new Set(n.flatMap((O) => [...et(O)])), C = new Set(n.filter((O) => o.has(O.name)).flatMap((O) => [...et(O)])), $ = f.map((O) => ({
      ...O,
      fit: Ws(O.f, b) + [...O.f].filter((D) => b.has(D)).length * 0.15 + [...O.f].filter((D) => C.has(D)).length * 0.15 * (u.perfectMultiplier - 1)
    })), S = [...$].sort((O, D) => D.fit * 2 + D.base - (O.fit * 2 + O.base)), R = Math.max(0, u.cardsPerRound - u.contrastPerRound - d.length);
    m(S.slice(0, 40).map((O) => ({ ...O, base: O.base + O.fit * 2 })), R, u.buildDiversity);
    const F = d.length;
    if (w(u.cardsPerRound - d.length), d.length === F) {
      const O = $.filter((D) => D.fit < 0.1 && !d.some((N) => N.c === D.c)).sort((D, N) => N.base - D.base);
      d.push(...O.slice(0, u.cardsPerRound - d.length));
    }
    d.length < u.cardsPerRound && m(f, u.cardsPerRound - d.length);
  }
  return d.map((b) => b.c);
}
const ng = (e, t) => e.typeLine.split(" // ")[0].includes(t), zs = { W: "Plains", U: "Island", B: "Swamp", R: "Mountain", G: "Forest" }, ag = (e) => e.reasons.find((t) => /% of .+ decks/.test(t));
function rg(e) {
  const t = e.reasons.find((a) => a.startsWith("Fills "));
  if (t) {
    const a = p.roles.find((r) => t.toLowerCase().startsWith("fills " + r.label.toLowerCase()));
    if (a) return a.label;
  }
  const n = p.roles.find((a) => e.roles.includes(a.key));
  return n && !e.signals.vision && !e.signals.mechanicOverlap ? n.label : "Synergy";
}
function Ha(e, t, n) {
  const a = Di(e, n, t.combos.included), r = ir(e) === "off" ? lr(t.combos.almost, e) : /* @__PURE__ */ new Map();
  return (o) => Wi(o, e, n, a, t.combos.almost).length > 0 || r.has(o.name);
}
const hn = (e, t) => ({ ...e, cards: t });
function og(e) {
  var ne;
  const { baseline: t, settings: n, pool: a, identity: r } = e;
  let o = e.deck, s = De(o);
  const i = Nn(t, s, r), l = Math.max(0, Math.ceil(i.lands - s.lands)), u = Math.max(0, 100 - s.size), f = Math.max(0, u - Math.min(u, l)), d = [];
  for (const A of e.picked || []) {
    if (d.length >= f || o.cards.some((le) => le.name === A.name)) continue;
    const J = ((ne = p.roles.find((le) => le.key === A.role)) == null ? void 0 : ne.label) || "Synergy";
    d.push({ name: A.name, qty: 1, group: J, reason: "Your pick", kind: "spell", picked: !0 }), o = hn(o, [...o.cards, { name: A.name, qty: 1, board: "main", addedBy: "finish" }]);
  }
  s = De(o);
  const m = new Set(e.passed || []), h = (A) => ({ deck: A, stats: De(A), baseline: t, settings: n, deckFeatures: Vn(A, B) }), y = lg(o), w = Math.round(Math.max(0, f - d.length) * zl(o));
  let x = 0, b = 0;
  const C = Ki(), $ = Qi(o.commanders, B), S = (A) => br(A.roles) ? "draw" : A.roles.find((J) => {
    var le;
    return (C[J] ?? 0) > 0 && (J !== "ramp" || Xi(A.card, $, r.length, s.curve[6] || 0, (le = s.bigMana) == null ? void 0 : le.need));
  }), R = kn(e.poolCards.filter((A) => !A.isLand && !m.has(A.name)), a, h(o), r), F = Vi(o), O = new Set(F ? Ba(R, o).slice(0, Math.ceil(f / F) * 2) : []);
  let D = R.filter((A, J) => J < p.finish.poolDepth || O.has(A)).map((A) => A.card), N = 0, G = [];
  const _ = p.finish.goalParts, I = Il(o), H = I.length > 1 ? Math.min(_.minShare, _.maxTotal / I.length) : 0, q = I.filter((A) => A.net < _.skippedAt), pe = (A) => {
    if (!H) return;
    const J = o.cards.filter((le) => le.board === "main").map((le) => B(le.name)).filter((le) => !!le && !le.isLand);
    for (const le of q) {
      if (J.filter((ce) => Fn(ce, le)).length >= Math.floor(H * (J.length + 1))) continue;
      const Ae = A.filter((ce) => Fn(ce.card, le) && ce.score > 0);
      if (Ae.length) return Ae;
    }
  };
  for (let A = d.length; A < f; A++) {
    const J = Ha(o, e, s), le = kn(D, a, h(o), r).filter((_e) => !J(_e.card)), Ae = F && N < Math.round((A + 1) / F) ? Ba(le, o)[0] : void 0, ce = Ae ? { s: Ae, staple: !1, free: void 0, instead: void 0 } : fg(pe(le) ?? le, { spice: y, capped: x >= w, short: cg(e, o, s), free: S });
    if (!ce) break;
    const $e = ce.s.reasons.length ? ce.s : vt(ce.s.card, a.get(ce.s.card.name), { ...h(o), identity: r });
    Yi($e) && N++, ce.free ? (b++, ce.free in C && C[ce.free]--) : ce.staple && x++;
    const lt = ce.instead ? `More on theme than ${ce.instead}` : Ae && !$e.signals.goal && ag($e) || $e.reasons[0] || "";
    d.push({ name: $e.card.name, qty: 1, group: rg($e), reason: lt, kind: "spell" }), o = hn(o, [...o.cards, { name: $e.card.name, qty: 1, board: "main", addedBy: "finish" }]), s = De(o), D = D.filter((_e) => _e !== $e.card), G = le.filter((_e) => _e !== ce.s);
  }
  const we = d.length < f, j = () => Math.max(0, we ? Math.min(100 - s.size, Math.ceil(i.lands - s.lands)) : 100 - s.size);
  let Me = j();
  const Oe = mi(o, r), Te = Oe.length <= 1 ? p.finish.nonbasicShareMono : p.finish.nonbasicShareMulti, v = Math.round(Me * Te), L = Ha(o, e, s), Y = kn(e.landCards.filter((A) => !Qe(A.name)), a, h(o), r).filter((A) => !L(A.card));
  let V = o;
  const X = pg(Y, v, Oe, s, o).filter(({ s: A }) => {
    if (!o.budgetDeck) return !0;
    const J = De(V);
    return ri(A.card, V, J) ? !1 : (V = hn(V, [...V.cards, { name: A.card.name, qty: 1, board: "main", addedBy: "finish" }]), !0);
  });
  for (const { s: A, why: J } of X)
    d.push({ name: A.card.name, qty: 1, group: "Lands", reason: J || A.reasons[0] || "", kind: "land" }), o = hn(o, [...o.cards, { name: A.card.name, qty: 1, board: "main", addedBy: "finish" }]);
  const oe = new Set(X.map((A) => A.s.card.name));
  s = De(o), Me = j();
  for (const A of gg(Me, Oe, s, o.commanders)) d.push({ ...A, group: "Basic lands", kind: "basic" });
  const re = bg(o, e, d, i.roles);
  return { adds: d, swaps: re, spellsWanted: f, landsWanted: l, alternates: G, landAlternates: Y.filter((A) => !oe.has(A.card.name)), staples: { added: x, cap: w, free: b } };
}
const sg = (e) => yr(e.card, e.signals), Gs = (e) => Gn(e.signals), At = (e) => Hi(e.card, e.signals);
function ig(e, t) {
  let n = 0, a = 0;
  const r = Ki(Ye(e.deck));
  for (const o of e.deck.cards) {
    if (o.board !== "main") continue;
    const s = B(o.name);
    if (!s || s.isLand) continue;
    n += o.qty;
    const i = vt(s, t.get(s.name), { ...e, stapleCapped: !1 }, !1);
    if (!At(i) || br(i.roles)) continue;
    const l = i.roles.find((u) => (r[u] ?? 0) > 0);
    l ? r[l]-- : a += o.qty;
  }
  return a >= Math.max(1, Math.round(n * zl(e.deck)));
}
function zl(e) {
  const t = p.finish.staples.capBySpice[Ye(e)] ?? 0.45;
  return e.bracket === 1 ? Math.min(t, p.concept.finish.stapleCap) : t;
}
const lg = (e) => e.bracket === 1 ? Math.max(Ye(e), p.concept.finish.swapSpice) : Ye(e);
function Gl(e, t, n) {
  const a = p.finish.rounds.staple, r = a.mvFrom[t ?? "default"] ?? a.mvFrom.default;
  return sg(e) >= (a.minPopularityBySpice[n] ?? 0.35) && e.card.mv <= r + a.mvOverMax;
}
function cg(e, t, n) {
  const a = Nn(e.baseline, n, e.identity);
  return p.balance.roles.filter((r) => (r !== "counter" || e.identity.includes("U") && Ut(e.deck)) && ((a.roles[r] || 0) > (n.roles[r] || 0) || r === "wipe" && qi(n, a.roles.wipe || 0)));
}
function ug(e, t, n) {
  const a = p.finish.staples, r = a.themeWeightBySpice[n] ?? 0, o = Gs(e);
  let s, i = -1 / 0;
  for (const l of t) {
    if (l === e || At(l)) continue;
    const u = e.roles.length ? l.roles.find((h) => e.roles.includes(h)) : l.roles[0];
    if (e.roles.length && !u || l.card.mv > e.card.mv + a.mvOverStaple || !Gl(l, u, n)) continue;
    const f = Gs(l) - o, d = f >= a.themeGainMin, m = l.score + (d ? r * f : 0);
    (d || l.score >= e.score) && m >= e.score && m > i && (s = l, i = m);
  }
  return s;
}
function fg(e, t) {
  var r;
  const n = e.slice(0, p.finish.staples.considerTop);
  for (const o of n) {
    if (!At(o)) return { s: o, staple: !1 };
    const s = ug(o, n, t.spice);
    if (s) return { s, staple: !1, instead: o.card.name };
    const i = (r = t.free) == null ? void 0 : r.call(t, o);
    if (i) return { s: o, staple: !0, free: i };
    if (!t.capped) return { s: o, staple: !0 };
    const l = o.roles.find((f) => t.short.includes(f));
    if (!l) continue;
    const u = n.find((f) => f !== o && !At(f) && f.roles.includes(l) && Gl(f, l, t.spice));
    return u ? { s: u, staple: !1 } : { s: o, staple: !0 };
  }
  const a = e.find((o) => !At(o));
  return a ? { s: a, staple: !1 } : e[0] && { s: e[0], staple: !0 };
}
const dg = { Plains: "W", Island: "U", Swamp: "B", Mountain: "R", Forest: "G" };
function Us(e, t, n) {
  const a = bn(e, n).filter((s) => t.includes(s));
  if (a.length) return [...new Set(a)];
  const r = e.oracle;
  if (!/search your library for/i.test(r)) return [];
  const o = Object.entries(dg).filter(([s]) => new RegExp(`\\b${s}\\b`).test(r)).map(([, s]) => s).filter((s) => t.includes(s));
  return o.length ? o : /basic land card/i.test(r) ? [...t] : [];
}
function hg(e, t, n) {
  const a = e.reduce((o, s) => o + (t[s] || 0), 0), r = e.reduce((o, s) => o + (n[s] || 0), 0);
  return Object.fromEntries(e.map((o) => [o, Math.max(0, (a ? (t[o] || 0) / a : 1 / e.length) - (r ? (n[o] || 0) / r : 0))]));
}
function pg(e, t, n, a, r) {
  if (t <= 0) return [];
  const o = p.finish.fixing, s = p.lands.untapped, i = n.length <= 1;
  let l = a.tappedLands ?? 0;
  if (i && qa(l + t) <= 0) return e.slice(0, t).map((h) => ({ s: h }));
  const u = e.slice(0, Math.max(o.considerTop, i ? t : 0)), f = { ...a.sources }, d = [], m = /* @__PURE__ */ new Set();
  for (let h = 0; h < t && m.size < u.length; h++) {
    const y = hg(n, a.pips, f), w = qa(l);
    let x = -1, b = -1 / 0;
    u.forEach((R, F) => {
      if (m.has(F)) return;
      const O = Us(R.card, n, r), D = i ? 0 : Math.min(1, O.reduce((G, _) => G + y[_], 0) * o.needScale) * o.needWeight + Math.min(1, Math.max(0, O.length - 1) / 2) * o.multiWeight - (O.length === 0 ? o.colorlessPenalty : 0), N = 1 - F / u.length + D + w * Fi(R.card) * s.pickWeight;
      N > b && (b = N, x = F);
    }), m.add(x);
    const C = u[x], $ = Gt(C.card);
    if ($ === "tapped" ? l += 1 : $ === "maybe" && (l += s.maybeCounts), i) {
      d.push({ s: C });
      continue;
    }
    const S = Us(C.card, n, r);
    for (const R of S) f[R] = (f[R] || 0) + 1;
    d.push({ s: C, why: S.length >= 2 ? `Fixes ${S.join("")}` : void 0 });
  }
  return d;
}
function mg(e, t) {
  var r;
  const n = { ...e.pips }, a = p.finish.basics.commanderPipWeight;
  for (const o of t)
    for (const s of ((r = B(o)) == null ? void 0 : r.manaCost.match(/\{[^}]+\}/g)) || []) for (const i of "WUBRG") s.includes(i) && (n[i] = (n[i] || 0) + a);
  return n;
}
function Vs(e, t) {
  const n = t.reduce((s, i) => s + i, 0);
  if (e <= 0 || n <= 0) return t.map(() => 0);
  const a = t.map((s) => s / n * e), r = a.map(Math.floor);
  let o = e - r.reduce((s, i) => s + i, 0);
  return a.map((s, i) => [s - Math.floor(s), i]).sort((s, i) => i[0] - s[0]).forEach(([, s]) => {
    o > 0 && (r[s]++, o--);
  }), r;
}
function gg(e, t, n, a = [], r = []) {
  if (e <= 0) return [];
  if (!t.length) return r.includes("Wastes") ? [] : [{ name: "Wastes", qty: e, reason: "" }];
  const o = t.filter((x) => !r.includes(zs[x]));
  if (!o.length) return [];
  const s = p.finish.basics, i = mg(n, a), l = t.reduce((x, b) => x + (i[b] || 0), 0), u = (x) => l ? (i[x] || 0) / l : 1 / t.length, f = n.lands + e, d = (x) => (i[x] || 0) > 0 || !l ? Math.max(s.minSources, u(x) * f) : s.minSourcesNoPips, m = o.map((x) => Math.max(0, d(x) - (n.sources[x] || 0))), h = m.reduce((x, b) => x + b, 0);
  let y;
  if (h >= e) y = Vs(e, m);
  else {
    const x = m.map(Math.floor), b = Vs(e - x.reduce((C, $) => C + $, 0), o.map((C) => u(C)));
    y = x.map((C, $) => C + b[$]);
  }
  const w = Math.min(s.minEach, Math.floor(e / o.length));
  return o.forEach((x, b) => {
    if (!((i[x] || 0) <= 0 && l))
      for (; y[b] < w; ) {
        const C = y.indexOf(Math.max(...y));
        if (C === b || y[C] <= w) break;
        y[C]--, y[b]++;
      }
  }), o.map((x, b) => ({ name: zs[x], qty: y[b], reason: `For your ${yg(x)} spells` })).filter((x) => x.qty > 0);
}
const yg = (e) => ({ W: "white", U: "blue", B: "black", R: "red", G: "green" })[e];
function bg(e, t, n, a) {
  var w, x;
  const r = p.finish, o = De(e), s = p.balance.roles.filter((b) => (b !== "counter" || t.identity.includes("U") && Ut(t.deck)) && (a[b] || 0) > 0 && (o.roles[b] || 0) < a[b] * r.balanceBelow);
  if (!s.length) return [];
  const i = { deck: e, stats: o, baseline: t.baseline, settings: t.settings, deckFeatures: Vn(e, B) }, l = Ha(e, t, o), u = /* @__PURE__ */ new Set([...e.commanders, ...((w = e.vision) == null ? void 0 : w.picks) || [], ...((x = e.vision) == null ? void 0 : x.perfect) || []]), f = new Set(n.map((b) => b.name)), d = e.cards.filter((b) => b.board === "main" && !u.has(b.name)).map((b) => B(b.name)).filter((b) => !!b && !b.isLand && !Qe(b.name)).map((b) => vt(b, t.pool.get(b.name), i)).filter((b) => !b.roles.some((C) => s.includes(C))).sort((b, C) => Number(f.has(C.card.name)) - Number(f.has(b.card.name)) || b.score - C.score), m = kn(t.poolCards.filter((b) => !b.isLand), t.pool, i, t.identity).filter((b) => !l(b.card)), h = [], y = /* @__PURE__ */ new Set();
  for (const b of s) {
    const C = p.roles.find((S) => S.key === b).label.toLowerCase();
    let $ = Math.ceil(a[b] * r.balanceBelow) - (o.roles[b] || 0);
    for (const S of m) {
      if ($ <= 0 || h.length >= r.maxSwaps) break;
      if (!S.roles.includes(b) || y.has(S.card.name) || _i(S.card, b)) continue;
      const R = d.find((F) => !y.has(F.card.name));
      if (!R) break;
      y.add(S.card.name), y.add(R.card.name), h.push({ cut: R.card.name, add: S.card.name, role: p.roles.find((F) => F.key === b).label, reason: `${+(o.roles[b] || 0).toFixed(1)} ${C} of ${a[b]}` }), $ -= hr(S.card, b);
    }
  }
  return h;
}
function wg(e, t, n, a) {
  const r = p.balance, o = Nn(t, e, n), s = Math.min(1, e.nonland.length / r.fullAt);
  let i, l = 0;
  for (const u of r.roles) {
    if (u === "counter" && (!n.includes("U") || !Ut(a))) continue;
    const f = o.roles[u] || 0, d = f * s;
    if (d < 1) continue;
    const m = e.roles[u] || 0, h = (d - m) / f;
    h > l && (l = h, i = { role: u, have: m, want: f });
  }
  return l >= r.minGap ? i : void 0;
}
function vg(e) {
  var n;
  let t = 0;
  for (const a of e.cards)
    a.board !== "main" || Qe(a.name) || (n = B(a.name)) != null && n.isLand && (t += a.qty);
  return t;
}
function kg(e) {
  const t = p.landFeed.themedFeatures, n = e.vision;
  return [...(n == null ? void 0 : n.goalFeatures) || [], ...(n == null ? void 0 : n.features) || [], ...(n == null ? void 0 : n.starred) || []].some((r) => t.includes(r)) ? !0 : e.commanders.some((r) => {
    const o = B(r);
    return !!o && ke(o).some((s) => t.includes(s));
  });
}
function xg(e, t, n) {
  const a = p.landFeed, r = !Sg(t);
  if (t.size < a.startAt) return { share: 0, nonbasicRoom: !1, onThemeOnly: r };
  const o = pr(t), s = o - t.lands, i = 100 - t.size;
  if (s <= 0 || i <= 0) return { share: 0, nonbasicRoom: !1, onThemeOnly: r };
  const l = Math.min(1, (t.size - a.startAt) / Math.max(1, a.fullAt - a.startAt));
  let u = Math.min(a.startShare + (a.endShare - a.startShare) * l, s / i);
  r && (u = Math.min(u, a.onThemeShare));
  const f = kg(e) ? a.themedMaxNonbasic : mi(e, n).length <= 1 ? a.maxNonbasic.mono : a.maxNonbasic.multi;
  return { share: u, nonbasicRoom: vg(e) < Math.round(o * f), onThemeOnly: r };
}
function Sg(e) {
  const t = Math.ceil(pr(e) - e.lands - 1e-9);
  return t > 0 && 100 - e.size <= t;
}
function Mg(e) {
  const t = [];
  for (let n = e.history.length - 1; n >= 0 && t.length < p.feed.recentWindow; n--) {
    const a = e.history[n];
    (a.kind === "swipe" || a.kind === "add" && !a.quiet) && t.push(a.features);
  }
  return t;
}
function* Ul({ filter: e, deck: t, stats: n, pool: a, poolCards: r, landCards: o, baseline: s, settings: i, identity: l, combos: u }, f = 1 / 0) {
  var G, _, I, H;
  if (f < 1 / 0) {
    let q = performance.now();
    const pe = e.kind === "lands" ? o : r;
    for (let we = 0; we < pe.length; we++)
      ke(pe[we]), (we & 15) === 15 && performance.now() - q > f && (yield, q = performance.now());
  }
  const d = e.kind === "main" || e.kind === "type", m = d || e.kind === "role" && p.phasing.applyInRoleFeeds, h = { deck: t, stats: n, baseline: s, settings: i, phase: m ? Ui(t, a) : void 0, deckFeatures: Vn(t, B), recent: Mg(t), comboMap: lr(u.almost, t) };
  let y = e.kind === "lands" ? o : r;
  e.kind === "role" && (y = y.filter((q) => xe(q).includes(e.role))), e.kind === "type" && (y = y.filter((q) => ng(q, e.type)));
  const w = d && ig(h, a), x = e.kind === "type" ? {
    peers: Rl(r, a),
    goalRarity: (_ = (G = t.vision) == null ? void 0 : G.goalFeatures) != null && _.length ? dl(r, p.goal.feed.rareShare, p.goal.feed.commonFloor) : void 0
  } : {}, b = { ...h, ...x, stapleCapped: w, momentum: pl(t, e.kind === "type" ? r : y) ?? null };
  let C = yield* xn(y, a, b, l, f);
  const $ = (I = t.pinned) == null ? void 0 : I[Cg(e)], S = $ ? B($) : void 0;
  S && !C.some((q) => q.card.name === $) && !Rr(S, t, n, l) && (C = [vt(S, a.get($), b), ...C]);
  const R = d && (h.phase ?? 0) > 0 ? (H = wg(n, s, l, t)) == null ? void 0 : H.role : void 0, F = e.kind === "main" ? xg(t, n, l) : { share: 0, nonbasicRoom: !1, onThemeOnly: !0 }, O = F.share > 0 && F.nonbasicRoom ? yield* xn(o.filter((q) => !Qe(q.name)), a, { ...b, momentum: null }, l, f) : [], D = e.kind === "lands" && p.lands.mdfcTabShare > 0 ? yield* xn(r.filter((q) => q.isMdfcLand), a, b, l, f) : [], N = new Map(C.map((q) => [q.card.name, q]));
  for (const q of [...O, ...D]) N.has(q.card.name) || N.set(q.card.name, q);
  return { ranked: C, ctxM: b, gapRole: R, land: F, lands: O, mdfcs: D, byName: N };
}
const Cg = (e) => e.kind + ":" + (e.kind === "role" ? e.role : e.kind === "type" ? e.type : ""), Ys = ["otag", "theme", "sub", "kw"];
function Eg(e) {
  const t = Im(e).filter(Is), n = Mt(e).filter((a) => Wt(a) && Is(a)).sort((a, r) => Ys.indexOf(a.split(":")[0]) - Ys.indexOf(r.split(":")[0]));
  return [.../* @__PURE__ */ new Set([...t, ...n])].slice(0, p.direction.superLikeFeatures);
}
function Rg(e, t) {
  var r;
  const n = e || { picks: [], features: [] }, a = Eg(t);
  return {
    ...n,
    picks: n.picks.includes(t.name) ? n.picks : [...n.picks, t.name],
    perfect: [.../* @__PURE__ */ new Set([...n.perfect || [], t.name])],
    features: [.../* @__PURE__ */ new Set([...n.features, ...a])],
    starred: [.../* @__PURE__ */ new Set([...n.starred || [], ...a])],
    offThemes: (r = n.offThemes) == null ? void 0 : r.filter((o) => !a.includes(o))
  };
}
function $g(e, t = !1) {
  const n = p.learning;
  return t && e === "right" ? n.strongYes : t && e === "left" ? n.strongNo : { right: n.right, left: n.left, up: n.maybe }[e];
}
function Lg(e, t, n, a, r = !1, o, s = !1) {
  var _, I;
  const i = B(n);
  r = r && a !== "up";
  const l = i ? ke(i) : [], u = s && a === "left", f = !u && i && !i.isLand && p.quality.on ? o ?? Mr(i, void 0, e) : void 0, d = f && a === "left" ? i && zh(e, i) ? "fit" : Rp(f) : void 0, m = u ? 0 : d ? $p(d) : 1, h = u ? { deck: e.affinity, global: t.globalAffinity } : ym(e.affinity, t.globalAffinity, l, $g(a, r) * m), y = f ? Lp(e, f, a, r, d) : void 0, w = ((_ = e.skips) == null ? void 0 : _[n]) ?? (e.skipped.includes(n) ? { n: 1, at: 0 } : void 0), x = {
    kind: "swipe",
    name: n,
    dir: a,
    features: l,
    prevSkip: w,
    ...r ? { strong: r } : {},
    ...s ? { branch: s } : {},
    ...d ? { blame: d } : {},
    ...m !== 1 ? { learnScale: m } : {},
    ...y ? { prevBars: e.qualityBars || {} } : {}
  }, b = { ...t, globalAffinity: h.global };
  a === "right" && (b.pickCounts = { ...t.pickCounts, [n]: (t.pickCounts[n] || 0) + 1 });
  const C = u ? t.rejected : a === "left" ? _p(t.rejected, n, e.id) : a === "right" ? qp(t.rejected, n) : t.rejected;
  C !== t.rejected && (x.prevReject = ((I = t.rejected) == null ? void 0 : I[n]) ?? null, b.rejected = C);
  const $ = [...e.cards], R = $.some((H) => H.name === n && H.board === "main") ? -1 : $.findIndex((H) => H.name === n && H.board === "maybe");
  R >= 0 && x.kind === "swipe" && (x.fromMaybe = !0, x.maybeBefore = $[R], a === "left" && ($[R] = { ...$[R], passed: !0 }));
  const F = (e.swipeCount ?? 0) + 1, O = r ? Math.max(2, ((w == null ? void 0 : w.n) ?? 0) + 1) : ((w == null ? void 0 : w.n) ?? 0) + 1, D = a === "left" ? { ...e.skips || {}, [n]: { n: O, at: F } } : e.skips;
  if (a !== "left") {
    const H = $.findIndex((q) => q.name === n);
    H >= 0 && $.splice(H, 1), $.push({ name: n, qty: 1, board: a === "right" ? "main" : "maybe", addedBy: "swipe" });
  }
  let N = e.vision;
  r && a === "right" && i && (x.kind === "swipe" && (x.prevVision = e.vision), N = Rg(e.vision, i));
  const G = a === "left" && !e.skipped.includes(n) ? [...e.skipped, n] : e.skipped;
  return { deck: { ...e, cards: $, vision: N, affinity: h.deck, skipped: G, skips: D, swipeCount: F, ...y ? { qualityBars: y } : {}, history: [...e.history, x].slice(-200) }, settings: b };
}
const Yn = { deckCount: 0, roles: {}, curve: [...p.defaults.curve], lands: p.defaults.lands, cardFrequency: {} }, Hn = { collectionOn: !1, collection: [], globalAffinity: {}, pickCounts: {} }, Vl = (e) => {
  let t = e || 1;
  return () => ((t = Math.imul(t ^ t >>> 15, 2246822507) + 2654435769) >>> 0) / 4294967296;
};
async function Fg(e, t, n = 2, a = 1) {
  const r = _t, o = await Sn(e), s = e.map((y) => o.get(te(y))).filter(Boolean), i = [...new Set(s.flatMap((y) => y.identity))], l = {
    id: "trace-" + e.join("+"),
    name: "trace",
    commanders: s.map((y) => y.name),
    bracket: n,
    spice: a,
    theme: "",
    cards: [],
    skipped: [],
    history: [],
    affinity: {},
    mode: "build",
    createdAt: 0,
    updatedAt: 0,
    vision: { picks: [], features: [], ...es(t, [], e) }
  }, u = { deck: l, pool: /* @__PURE__ */ new Map(), poolCards: [], landCards: [], identity: i, bySource: {}, errors: [], failures: 0 }, f = async (y) => {
    const w = await Sn(y.map((b) => b.name));
    for (const b of y) {
      const C = u.pool.get(b.name);
      if (!C) {
        u.pool.set(b.name, { ...b, signals: { ...b.signals }, reasons: [...b.reasons] });
        continue;
      }
      for (const [$, S] of Object.entries(b.signals)) C.signals[$] = Math.max(C.signals[$] ?? -1 / 0, S);
    }
    const x = new Set([...u.poolCards, ...u.landCards].map((b) => b.name));
    for (const b of w.values()) !x.has(b.name) && Za(b, l, i) && (x.add(b.name), (b.isLand ? u.landCards : u.poolCards).push(b));
  }, d = { deck: l, commanders: s, identity: i, baseline: Yn, settings: Hn, favorites: [] }, m = await Promise.all(qm.map(async (y) => {
    try {
      const w = await y.gather(d);
      return u.bySource[y.id] = w.map((x) => x.name), w;
    } catch (w) {
      return u.errors.push(y.id + ": " + w), [];
    }
  }));
  await f(m.flat());
  const h = await Se(`t:land -t:basic ${Fe(i, l)} ${Le(l)}`, 2).catch(() => []);
  return await f(h.map((y) => ({ name: y.name, signals: {}, reasons: [] }))), u.deck = { ...l, vision: { picks: [], features: [], ...es(t, u.poolCards, e) } }, await Sm(Fe(i, l), Le(l)), Hh(), u.failures = _t - r, u;
}
const Tg = (e, t) => $r(Ul({ filter: { kind: "main" }, deck: t, stats: De(t), pool: e.pool, poolCards: e.poolCards, landCards: e.landCards, baseline: Yn, settings: Hn, identity: e.identity, combos: { almost: [] } })), Og = (e, t, n = {}) => ({ ...e.deck, spice: t, ...n });
function Pg(e, t, n, a) {
  var f;
  const r = { ...p.weights, ...Un(t).weights, ...a || {} }, o = e.grades, s = e.roles.some((d) => p.phasing.stapleRoles.includes(d)) ? 1 : o.fGate, i = {};
  let l = 0;
  for (const [d, m] of Object.entries(e.signals)) {
    if (d === "staplePhase") continue;
    let h = r[d] ?? 0;
    d === "edhrec.synergy" && !(((f = t.vision) == null ? void 0 : f.goalFeatures) || []).some((w) => !w.startsWith("role:")) && (h *= p.feed.noGoal.synergyBoost), d === "mdfcLand" && (h = p.landFeed.mdfcBonus);
    const y = Bl(d, m * h, o, s);
    Math.abs(y) >= 5e-3 && (i[d] = +y.toFixed(2)), l += y;
  }
  const u = e.score - l;
  return Math.abs(u) >= 0.01 && (i[e.signals.staplePhase ? "staplePhase" : "UNEXPLAINED"] = +u.toFixed(2)), i;
}
function Ag(e, t, n, a = Tg(e, n)) {
  const r = B(t), o = e.pool.get((r == null ? void 0 : r.name) ?? t), s = { name: t, sources: Object.entries(e.bySource).filter(([, f]) => f.includes((r == null ? void 0 : r.name) ?? t)).map(([f]) => f), inPool: !!o, isPoolCard: e.poolCards.some((f) => f.name === (r == null ? void 0 : r.name)) };
  if (!r) return { ...s, card: !1 };
  const i = a.ranked.findIndex((f) => f.card.name === r.name), l = Rr(r, n, De(n), e.identity), u = a.ranked[i];
  return {
    ...s,
    card: { mv: r.mv, rank: r.edhrecRank, type: r.typeLine, legal: r.legalCommander, kw: r.keywords, oracle: r.oracle, gc: r.gameChanger },
    source: o == null ? void 0 : o.signals,
    excluded: l,
    place: i + 1,
    of: a.ranked.length,
    roles: xe(r),
    otags: Ee(r),
    themes: zt(r).map((f) => `${f.key} ${f.raw} (${f.why.join(",")})`),
    staple: zn(r, o),
    ubiquitous: gr(r, o),
    score: u && +u.score.toFixed(2),
    grades: (u == null ? void 0 : u.grades) && { quality: +u.grades.quality.toFixed(1), fit: u.grades.fit === void 0 ? void 0 : +u.grades.fit.toFixed(1), fitLevel: u.grades.fitLevel, bar: u.grades.bar, qGate: +u.grades.qGate.toFixed(2), fGate: +u.grades.fGate.toFixed(2), pop: +u.grades.pop.toFixed(2), popWhy: u.grades.popWhy, strength: u.grades.strength && { v: +u.grades.strength.v.toFixed(2), sure: +u.grades.strength.sure.toFixed(2), label: u.grades.strength.label }, rel: u.grades.rel === void 0 ? void 0 : +u.grades.rel.toFixed(2), peerJob: u.grades.peerJob },
    signals: u && Object.fromEntries(Object.entries(u.signals).map(([f, d]) => [f, +d.toFixed(3)])),
    parts: u && Pg(u, n, Ui(n, e.pool))
  };
}
function _g(e, t, n, a, r) {
  let o = t, s = Hn;
  const i = Vl(a), l = [];
  let u = e.poolCards, f = e.pool;
  const d = /* @__PURE__ */ new Set();
  for (let m = 0; m < n; m++) {
    const h = $r(Ul({ filter: { kind: "main" }, deck: o, stats: De(o), pool: f, poolCards: u, landCards: e.landCards, baseline: Yn, settings: s, identity: e.identity, combos: { almost: [] } })), y = Un(o), w = gm(h.ranked, o, h.ctxM.momentum, i, y.explore, y.exploreDepth, h.gapRole);
    if (!w) break;
    const x = r(w, i);
    l.push({ name: w.card.name, yes: x, score: +w.score.toFixed(2), place: h.ranked.indexOf(w) + 1 });
    const b = w.card.isLand ? void 0 : Mr(w.card, f.get(w.card.name), o, void 0, gp(u, f)), C = Lg(o, s, w.card.name, x ? "right" : "left", !1, b);
    if (o = C.deck, s = C.settings, x) {
      const $ = Ee(w.card).filter((S) => !d.has(S) && (d.add(S), !0)).flatMap(xm).filter((S) => !f.has(S));
      if ($.length) {
        f = new Map(f), u = [...u];
        const S = new Set(u.map((R) => R.name));
        for (const R of $) {
          f.set(R, { name: R, signals: {}, reasons: [] });
          const F = B(R);
          F && !F.isLand && !S.has(F.name) && Za(F, o, e.identity) && (S.add(F.name), u.push(F));
        }
      }
    }
  }
  return { shown: l, deck: o };
}
function qg(e, t = 20) {
  return (e.bySource.edhrec || []).map((n) => {
    var a, r;
    return { name: n, inc: ((a = e.pool.get(n)) == null ? void 0 : a.signals["edhrec.inclusion"]) ?? 0, syn: ((r = e.pool.get(n)) == null ? void 0 : r.signals["edhrec.synergy"]) ?? 0 };
  }).filter((n) => {
    const a = B(n.name);
    return !a || !/\bLand\b/.test(a.typeLine.split(" // ")[0]);
  }).sort((n, a) => a.inc - n.inc).slice(0, t);
}
function Dg(e, t) {
  return og({ deck: t, baseline: Yn, settings: Hn, pool: e.pool, poolCards: e.poolCards, landCards: e.landCards, identity: e.identity, combos: { included: [], almost: [] } });
}
function Wg(e, t, n) {
  const a = B(n), r = De(t);
  return a ? Wi(a, t, r, Di(t, r, []), []) : [];
}
function Bg(e, t, n, a = p.direction.rounds) {
  var l;
  const r = Vl(t), o = /* @__PURE__ */ new Set(), s = [], i = [];
  for (let u = 0; u < a; u++) {
    const f = tg(e.poolCards, e.pool, s, o, e.deck, /* @__PURE__ */ new Set(), r, ((l = e.deck.vision) == null ? void 0 : l.goalFeatures) || [], eg(i));
    f.forEach((m) => o.add(m.name));
    const d = f.filter(n);
    s.push(...d), i.push({ shown: f, picks: d });
  }
  return { shown: [...o], passed: [...o].filter((u) => !s.some((f) => f.name === u)) };
}
export {
  Wl as POPULAR_SIGNALS,
  Qp as WANT_SIGNALS,
  Og as at,
  Yn as baseline,
  B as cached,
  De as deckStats,
  qg as edhrecTop,
  Rr as excluded,
  ke as featuresOf,
  _g as feed,
  Dg as finishDeck,
  Sn as getCards,
  Mr as gradeCard,
  zn as isGenericStaple,
  gr as isUbiquitous,
  Ag as lookAt,
  xm as membersOf,
  Ee as otagsOf,
  Pg as parts,
  Tg as ranking,
  xe as rolesOf,
  vt as scoreCard,
  Se as search,
  Hn as settings,
  Bg as signpostsShown,
  Ui as staplePhase,
  zt as themeScores,
  p as tuning,
  Fg as world,
  Wg as wouldFlag
};
