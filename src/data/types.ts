export type Color = 'W' | 'U' | 'B' | 'R' | 'G';

/** Trimmed Scryfall card, the shape the app stores and caches. */
export interface Card {
  name: string;
  id: string;
  oracleId: string;
  manaCost: string;
  mv: number;
  typeLine: string;
  oracle: string;
  colors: Color[];
  identity: Color[];
  images: string[]; // one per face (normal size)
  priceUsd: number | null; // Scryfall usd (TCGplayer), foil/etched when there's no nonfoil price
  priceEur?: number | null; // Scryfall eur (Cardmarket), same fallbacks
  fetchedAt?: number; // when this was fetched from Scryfall (prices go stale)
  lowPriceAt?: number; // when the cheapest-printing price was last looked up
  lowPriceCur?: Currency;
  edhrecRank: number | null;
  gameChanger: boolean;
  keywords: string[];
  isLand: boolean; // front face is a land
  isMdfcLand: boolean; // spell front, land back
  producedMana: string[];
  legalCommander: boolean;
  /** Legal in a Pauper Commander 99 (printed at common, not PDH-banned; Scryfall legalities.paupercommander). Left out on cards cached before it existed. */
  legalPauper?: boolean;
  /** Pauper Commander decks show a common printing (the cheapest paper one) of 99 cards and an uncommon one of commanders (data/cards.ts refreshPdhPrints). */
  pdhPrint?: Printing | null;
  pdhCmdrPrint?: Printing | null;
  pdhPrintAt?: number;
  pdhCmdrPrintAt?: number;
  /** Scryfall layout (normal, transform, token, art_series...); left out on cards cached before it existed. */
  layout?: string;
  /** This printing is only on Arena or Magic Online, so it isn't shown if there's a paper one (data/cards.ts paperQuery). Left out on cards cached before it existed. */
  digital?: boolean;
  scryfallUri: string;
  // Printing details for bracket 1 concept rules (left out on cards cached before they existed).
  rarity?: string; // common | uncommon | rare | mythic | special | bonus
  set?: string; // set code, lowercase (e.g. dmu)
  setName?: string;
  flavorText?: string;
  artist?: string;
  /** Front face power ("3", "*"); Left out on older cached cards and noncreatures. */
  power?: string;
  toughness?: string;
  /** First printed (YYYY-MM-DD), known when this printing isn't a reprint. Newer cards have less play data to go on. */
  released?: string;
}

/** One printing of a card: one you chose (deck.printings), or what a Pauper Commander deck shows instead of Scryfall's default. */
export interface Printing {
  id: string;
  images: string[];
  set: string;
  setName?: string;
  number?: string; // collector number, for exports like "1 Opt (DMU) 60"
  rarity: string;
  artist?: string;
  flavorText?: string;
  scryfallUri: string;
  priceUsd: number | null;
  priceEur?: number | null;
  at?: number; // chosen printings: when the price was looked up
}

/** main = the 100; maybe = the Maybe Deck (a deck site's Considering / Maybeboard); side = Sideboard (swap-ins, not in the 100). */
export type Board = 'main' | 'maybe' | 'side';
export type AddSource = 'swipe' | 'search' | 'import' | 'swap' | 'lands' | 'package' | 'finish' | 'restore';

export interface DeckCard {
  name: string;
  qty: number;
  board: Board;
  addedBy: AddSource;
  /** Your own tags / categories ("Ramp", "Win Con"); the first one is the card's category when grouping by tag. */
  tags?: string[];
  /** A Maybe card you later said no to: it stays in the pile as one you considered, but isn't offered again. */
  passed?: boolean;
}

export type SwipeDir = 'right' | 'left' | 'up';

export type DeckAction =
  | { kind: 'swipe'; name: string; dir: SwipeDir; features: string[]; prevSkip?: { n: number; at: number }; strong?: boolean; prevVision?: DeckVision;
      /** Why a no was probably said (engine/quality.ts blameFor): quality = not good enough, soft = good and on theme, fit = off theme. */
      blame?: 'quality' | 'soft' | 'fit';
      /** Share of the normal learning signal applied (undo reverses the same amount). */
      learnScale?: number;
      /** deck.qualityBars before this swipe, when it changed them. */
      prevBars?: Record<string, number>;
      /** settings.rejected[name] before this swipe, when it changed (null = had none). */
      prevReject?: RejectEntry | null;
      /** A basic auto-cut to keep the land count when this added a nonbasic land (engine/basicCut.ts); undo puts it back. */
      basicCut?: DeckCard;
      /** Swiped while in the Maybe pile (brought back near the end, engine/maybeFeed.ts). `maybeBefore` = its pile entry, for undo. */
      fromMaybe?: boolean; maybeBefore?: DeckCard;
      /** Swiped while branching off a card (engine/branch.ts): a no there teaches the main feed nothing. */
      branch?: boolean }
  | { kind: 'add'; name: string; features: string[]; basicCut?: DeckCard; board?: Board; maybeBefore?: DeckCard; quiet?: boolean } // quiet: added as just the card (Deck Vision with its themes turned off), never steers or teaches
  | { kind: 'remove'; name: string; card: DeckCard }
  | { kind: 'count'; name: string; before: DeckCard }
  | { kind: 'swap'; out: DeckCard; inName: string; features: string[]; outFeatures: string[] }
  | { kind: 'upgradePair'; cut: string; add: string; accepted: boolean }
  | { kind: 'package'; name: string; added: string[] }
  | { kind: 'finish'; before: DeckCard[]; added: number }
  | { kind: 'superLike'; name: string; prevVision?: DeckVision; added: boolean; features: string[] }
  /** Moved between the deck and the Maybe Deck (moving to Maybe also takes off a ★). */
  | { kind: 'board'; name: string; from: Board; to?: Board; prevVision?: DeckVision }
  /** Cut mode: a card cut (to the Maybe Deck, or one copy of a basic) or kept. `before` is the deck entry as it was. */
  | { kind: 'cut'; name: string; before: DeckCard; toMaybe: boolean; /** It was flagged, so undo flags it again. */ flagged?: boolean; prevVision?: DeckVision }
  | { kind: 'keep'; name: string; /** Kept while refining (deck.refineKept), not in Cut mode. */ refine?: boolean; flagged?: boolean }
  /** Several cards edited at once on the Deck tab (engine/bulk.ts). `before` = every entry it touched, `after` = where they ended up. */
  | { kind: 'bulk'; what: 'move' | 'remove' | 'tag' | 'untag'; to?: Board; tag?: string; count: number; /** Basics taken out by a move with dropBasics. */ basics?: number; before: DeckCard[]; after: Pick<DeckCard, 'name' | 'board'>[]; prevVision?: DeckVision };

/** A reusable bundle of cards (e.g. "Mana rocks"). Only cards in a deck's colors get added. */
export interface CardPackage {
  id: string;
  name: string;
  cards: string[];
  updatedAt: number;
  list?: boolean; // a loose list (engine/lists.ts) rather than a package
}

/** The idea behind a deck: cards picked in the direction rounds plus the mechanics inferred from them. */
export interface DeckVision {
  picks: string[];
  features: string[]; // e.g. 'sub:elf', 'theme:tokens' (editable as chips)
  perfect?: string[]; // picks marked "perfect fit"
  starred?: string[]; // features that carry perfect-fit weight
  offThemes?: string[]; // theme chips offered but left off: shown greyed, never steer (and never hide cards)
  goal?: string; // "what do you want this deck to do?"
  goalFeatures?: string[]; // mechanics parsed from the goal
  passed?: string[]; // signpost cards shown but not picked: kept out of the feed for a while
  passedAt?: number; // deck.swipeCount when they were passed
  goalAvoid?: string[]; // mechanics the goal says no to
  goalLight?: string[]; // goal mechanics asked for only "a little" ("some light blink"): a gentler push
}

export interface Deck {
  id: string;
  name: string;
  commanders: string[]; // 1 or 2 (partner / background)
  companion?: string;
  bracket: number;
  /** Bracket the cards fit (engine/bracketWhy), saved when the deck is open so Home can tag it without combo data. */
  cardBracket?: number;
  /** Bracket rules the deck's pick was last checked against (engine/bracketWhy BRACKET_RULES). Left out = made before 2026-12-14. */
  bracketRules?: string;
  /** Pauper Commander (PDH): uncommon commander, 99 printed at common (engine/pauper.ts). Left out = regular Commander. */
  format?: 'pauper';
  spice?: number; // 1-5
  comboMode?: 'off' | 'flag' | 'seek'; // 2-3 card infinite combos
  vision?: DeckVision; // direction picked after choosing the commander
  budgetCard?: number; // in settings.currency
  budgetDeck?: number; // in settings.currency
  budgetSkipCommander?: boolean; // commander(s) don't count toward the deck budget (many budget challenges)
  /** Tolabow's extra color for instants and sorceries (engine/rulebreaker.ts). Left out = the one the deck already uses, else any. */
  ruleColor?: Color;
  landTarget?: number; // lands you want in this deck; left out = the suggested number (engine/stats.ts landTarget)
  theme: string;
  cards: DeckCard[];
  /** Printings you chose, by card name (data/printings.ts): that card's picture, price and export line in this deck. */
  printings?: Record<string, Printing>;
  skipped: string[]; // swiped left at least once
  /** Per skipped card: times swiped left and the swipe number of the last skip. */
  skips?: Record<string, { n: number; at: number }>;
  /** Card on screen per feed (main/role/lands) that hasn't been decided on yet, so reopening resumes there. */
  pinned?: Record<string, string>;
  /** Half-finished signpost (direction) rounds, so reopening the deck resumes them. */
  directionDraft?: DirectionDraft;
  dismissedThemes?: string[]; // off-goal themes you said no to adding to the goal
  themePrompts?: Record<string, { n: number; at: number }>; // "You keep picking X" declined (✕ or timed out) n times, with at = deck cards in that theme then
  /** Cut mode: cards you chose to keep while cutting down to 100 (cleared once the deck is back to 100). */
  cutKept?: string[];
  /** Refine: cards kept so far in a pass you haven't finished, so it picks up where you left off. */
  refineKept?: string[];
  /** Cards you flagged while playtesting: first in Refine, until you keep or cut them there. */
  flagged?: string[];
  /** Where an imported deck came from (`moxfield:<publicId>` / `archidekt:<id>`), so a profile import skips decks already here. */
  importedFrom?: string;
  /** Themes read from an imported list, shown once on the swipe screen ("Reading your deck: ..."); cleared when it closes. */
  importRead?: string[];
  /** Short id of this deck's public share link (?d=<id>), once shared (engine/share.ts). */
  shareId?: string;
  /** Stop Sharing was tapped: opening the deck doesn't make a new link (Share does). */
  linkOff?: boolean;
  /** Published in Browse and on the owner's @username (the server is the truth; this mirrors it for Home's Public pill). */
  published?: boolean;
  /** Set to Private by its owner: finishing it doesn't put it in Browse (engine/autoPublish.ts). Share links still work. */
  private?: boolean;
  revealSeen?: number; // when the finished-deck reveal was shown (engine/reveal.ts), so it shows once per deck
  finishOffer?: boolean; // Finish My Deck was offered when picks dried up (engine/finishOffer.ts)
  finishOffers?: { n: number; at: number }; // how many times, and deck.swipeCount at the last one (decks from before 2026-12-29 only have the flag)
  halfwayCheck?: boolean; // the halfway "Here's what your deck is about" check-in has been shown (once per deck)
  /** Deck value by day (engine/collection.ts notePoint), saved while the deck is open. */
  priceLog?: { d: string; v: number; c: Currency }[];
  /** Games you logged with "How did it play?", oldest first (engine/games.ts). */
  games?: PlayedGame[];
  /** Set after branching off a card (engine/lean.ts): these cards sit higher in the main feed, fading from swipe `at`. */
  lean?: { label: string; from: string; at: number; names: string[] };
  swipeCount?: number; // all swipes on this deck (history is capped, this isn't)
  history: DeckAction[];
  affinity: Record<string, number>;
  /** Learned change to the Quality bar per theme (engine/quality.ts): up when you pass on weak cards of a theme, down when you take them. */
  qualityBars?: Record<string, number>;
  /** Learning notes shown (engine/learnNotes.ts): which, and the swipe number of the last one or of the last "You keep picking X" prompt. */
  learnNotes?: { at?: number; shown: string[] };
  /** Per theme, a side you asked for more of ("More Enablers" / "More Payoffs"); left out = balanced automatically. */
  themeSteer?: Record<string, 'enabler' | 'payoff'>;
  mode: 'build' | 'upgrade';
  upgradeGoal?: string;
  /**
   * Upgrade decks start with cuts (Matt 2026-12-17): unset = the "know what to cut?" choice; 'cutSwipe' = swiping
   * through the deck's own cards; 'swaps' = one-at-a-time cut/add pairs. After cutting, the deck turns build mode to refill.
   */
  upgradeStep?: 'cutSwipe' | 'swaps';
  /** Made from the Challenge wheels; cheated = a wheel was dragged off its roll or spun alone (not one clean Both spin). Shown as a flair on the deck tile. */
  challenge?: { cheated?: boolean };
  /** Bracket 1 concept: the idea behind the deck (flavor, story, art) and self-imposed rules that limit the pool. */
  concept?: DeckConcept;
  /** Card changes over time, newest last (engine/versions.ts). */
  versions?: DeckVersion[];
  /** Id of the list its commander was picked from: that list's other cards come up in the feed (engine/listFeed.ts). */
  fromList?: string;
  /** Where this deck was forked from: a public deck's share id and its builder's @username. */
  forkedFrom?: { id: string; by?: string };
  createdAt: number;
  updatedAt: number;
}

/** What was wrong with a card that felt dead in a game. */
export type DeadWhy = 'slow' | 'help' | 'weak';
export interface PlayedGame {
  at: number; // when it was logged; also its id
  dead: { name: string; why?: DeadWhy }[];
  good: string[]; // cards that carried
  won?: boolean; // left out = you didn't say
  day?: string; // the day it was played, in your time zone (YYYY-MM-DD); left out on a note by itself and on games from before 2027-01-01
  note?: string; // what you typed about it (engine/gameNote.ts reads it)
  off?: string[]; // leans from this game you said no to (engine/games.ts Lean keys)
}

/** One card line that changed: name, board, and copies added (+) or removed (-). */
export type VersionLine = [name: string, board: Board, qty: number];
export interface DeckVersion {
  at: number; // when this version started
  end: number; // when its last edit landed
  lines: VersionLine[];
  restoredTo?: number; // made by Restore: the time of the version that was put back
}

export type ConceptRuleKey = 'noRares' | 'commonsOnly' | 'cheap' | 'oneSet' | 'oneType';
export interface DeckConcept {
  text: string; // "pirates on the high seas", "cards with moons", "Rebecca Guay art"
  rules: { key: ConceptRuleKey; value?: string }[];
}

/** A deck you like, used to learn your baseline counts. */
export interface FavoriteDeck {
  id: string;
  name: string;
  source: string; // url or 'text'
  commanders: string[];
  cards: { name: string; qty: number }[];
}

export interface Baseline {
  deckCount: number;
  roles: Record<string, number>;
  curve: number[];
  lands: number;
  cardFrequency: Record<string, number>; // name -> share of favorite decks running it
  version?: number; // BASELINE_VERSION it was computed with; older ones are recomputed on load
}

export type DeckSite = 'moxfield' | 'archidekt';
export type Currency = 'usd' | 'eur';

/** A card you've said no to across decks (settings.rejected). */
export interface RejectEntry {
  decks: string[]; // deck ids it was skipped in
  picks?: number; // times picked since, each forgiving tuning.rejected.pickForgives decks
  at: number; // last touched (ms), so the oldest drop off first
}

/** hide = never suggest, only = suggest nothing else, less / more = lower or higher in every feed. */
export type RuleMode = 'hide' | 'only' | 'less' | 'more';
/** One test in a rule. `q` = a Scryfall search whose card names are saved on the device; the rest are read off the card. */
export type RuleCond = { label?: string } & (
  | { k: 'name'; v: string[] }
  | { k: 'q'; q: string }
  | { k: 'color'; v: string } // w u b r g, c = colorless, m = multicolor
  | { k: 'type'; v: string; not?: boolean }
  | { k: 'kw'; v: string }
  | { k: 'rarity'; v: string }
  | { k: 'mv'; op: '>' | '>=' | '<' | '<=' | '='; n: number }
  | { k: 'price'; op: '>' | '>=' | '<' | '<='; n: number; cur: Currency }
  | { k: 'text'; v: string }
  | { k: 'owned'; not?: boolean }
  | { k: 'gc' } | { k: 'tapped' });
/** All of its tests must pass. */
export interface RulePart { conds: RuleCond[] }
/** One test on the deck a rule is for. Brackets and color counts are lo..hi; `exact` colors = those and no others. */
export type RuleDeckCond = { not?: boolean } & (
  | { k: 'color'; v: string; exact?: boolean } // "u", "wu"; exact "" = colorless
  | { k: 'colors'; lo: number; hi: number } | { k: 'bracket'; lo: number; hi: number }
  | { k: 'commander' | 'deck'; v: string[]; label: string } // commander names / deck ids
  | { k: 'theme'; v: string; label: string } // 'theme:tokens', 'sub:goblin', 'sub:' = any creature type
  | { k: 'pauper' } | { k: 'budget' });
/** The decks a rule is for: any group whose tests all pass (or, with `not`, every other deck). */
export interface RuleDecks { any: RuleDeckCond[][]; not?: boolean }
/** One of your own rules (Profile > My Rules, engine/rules.ts): covers a card any of `any` matches and none of `except` does. */
export interface CardRule { id: string; text: string; mode: RuleMode; any: RulePart[]; except?: RulePart[]; decks?: RuleDecks[]; // left out = every deck
  off?: boolean; at: number }

export interface Settings {
  rules?: CardRule[]; // your own rules, for every deck or the ones they name
  collectionOn: boolean;
  collection: string[]; // owned card names
  globalAffinity: Record<string, number>;
  pickCounts: Record<string, number>; // name -> times picked across decks
  rejected?: Record<string, RejectEntry>; // name -> decks you skipped it in (engine/rejected.ts): pushes it down every feed
  gistId?: string;
  profileName?: string; // display name (synced with the account when signed in)
  profilePic?: string; // small square photo as a data URL (ui/avatarImage.ts); also uploaded to the account when signed in
  deckSite?: DeckSite; // where decks get exported to (default moxfield)
  cheaterStamps?: boolean; // Challenge Cheater stamps and the red Cheater pill (default on); off = cheats still recorded, just never shown
  learnNotes?: boolean; // short notes on the swipe screen when your swipes change the feed (default on)
  guided?: boolean; // Guided mode (default on): deck checks, notes and nudges toward fixing gaps (engine/checks.ts)
  currency?: Currency; // prices and budget caps (default usd)
  corsProxy?: string; // link-import proxy, e.g. https://x.workers.dev/?url=
  gistToken?: string;
  lastSync?: number;
  deletedDecks?: Record<string, number>; // deck id -> when it was deleted, so sync doesn't bring it back
  startedAt?: number; // first time any deck was made; once set, Home never shows Get Started again (engine/intro.ts)
  newsSeen?: string; // id of the latest What's New entry opened (src/content/changes.ts); older = dot on the Profile button
  socialSeen?: { comments?: number; decks?: number }; // when Browse > Comments / Following were last opened (ui/Social.tsx), for the count on Home
  styleSeen?: number; // when Your Style was first opened after unlocking (engine/style.ts); keeps it open
  introSeen?: number; // when the first-run intro tiles were finished or skipped (engine/intro.ts)
  guidesSeen?: string[]; // screens whose first-visit guide was closed (config/guides.ts); Replay the Intro clears it
  freeSaved?: string[]; // old: Free Swipe's saved cards, now the Saved list (engine/lists.ts carrySaved moves them)
  freeTarget?: { deckId: string; board: Board; listId?: string }; // Free Swipe right swipes go straight into this deck (or its Maybe pile), or this list; unset = the Saved list
  refineNoLands?: boolean; // Refine leaves lands out (its Lands switch is off)
  freeForm?: boolean; // Free Swipe opens on the Advanced form, because you used it last
  freeTryHidden?: boolean; // Free Swipe's row of searches to tap is hidden
  freeLast?: { q: string; colors: Color[]; order?: string; dir?: string; list?: { name: string; id?: string } }; // Free Swipe's last search, to pick up where you left off; list = the list a tapped search saves to
}

export interface DirectionDraft {
  goal: string;
  goalOff?: string[]; // themes read from the goal that you tapped off (chip keys)
  goalDone: boolean;
  log: { shown: string[]; pick?: string | null; picks?: string[] }[]; // pick: drafts saved before multi-select
  options: string[];
  shown: string[];
  perfect: string[];
  done: boolean;
}
