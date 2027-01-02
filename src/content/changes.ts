/**
 * What's New: newest first. Shown in the app (Profile > What's New, with a dot on the Profile button
 * until opened) and on the public whats-new.html page. Plain words, a short line each.
 * Add an entry with a new `id` (the date) when a release is worth telling people about.
 */
export type Release = { id: string; date: string; title: string; items: string[] };

export const CHANGES: Release[] = [
  {
    id: '2027-01-02', date: 'January 2, 2027', title: 'Copy the Address to Share',
    items: [
      'With a deck open, the address in your browser is now its link. Copy it and anyone can see the deck. Private decks only get a link if you make one.',
      'Share and Export are one button now, at the top of the Deck tab and on Overview: the link, the picture, and the list for another site in one place.',
      'Reloading the page brings you back to the deck you had open.',
    ],
  },
  {
    id: '2027-01-01', date: 'January 1, 2027', title: 'Key Cards for Your Commander',
    items: [
      'Keep track of your games. Tap How Did It Play? on a finished deck, then Won or Lost. The Deck tab shows your record, when you last played, and how the deck has done since you changed its cards.',
      'Deck over 100? Paste the link or list and you go straight to cutting it, with a count of how many to go. At 100, Export is right there to take it back.',
      'The cards your commander\'s decks lean on most now come up sooner, even when they don\'t match the words in your goal. Finish My Deck makes room for them too. There are more of them at Plain and none at Flaming.',
      'The Deck tab makes better use of a computer screen: more of your commander\'s art, a fourth column on wide windows, and your games and notes up beside Playtest.',
      'Fixed: some cards showed an Arena or Magic Online picture instead of a real paper printing.',
      'Fixed: a card could say "no price" and slip past your budget when its price was known.',
      'Cards that only burn players, like Lava Spike, no longer count as Removal.',
    ],
  },
  {
    id: '2026-12-31', date: 'December 31, 2026', title: 'Branch Off and Refine',
    items: [
      'Playtest, Refine, Lands, Stats, Free Swipe and Challenge each show a quick how-to the first time you open them. See them again with Profile > Replay the Intro.',
      'Decks change as you build them. Refine, in the ••• menu on the Deck tab, swipes you back through your own cards, oldest first, and remembers your spot. Turn off Lands at the top to skip those, or flag cards in Playtest to see them first. Cut or keep each one, then swipe for replacements.',
      'See a card and want more like it? Tap the fork beside Maybe, or Branch Off on any card in your deck, and you\'re swiping them right away. Chips on top narrow it, like Equipment with an Enters Trigger. After 4 adds, keep swiping, switch or go back.',
      'A shorter ••• menu on the Deck tab. Playtest and Share are now buttons at the top for every deck, and Select Cards is called Edit Several Cards.',
      'Cut a card right from Stats: tap a role, tap the card, then Cut.',
      'Fixed: two-sided cards could go missing on a new phone or browser, which also kept Your Style from opening.',
    ],
  },
  {
    id: '2026-12-30', date: 'December 30, 2026', title: 'New Overview, Stats and Deck Pages',
    items: [
      'Overview opens with your commander, the plan, the cards that carry it and how the deck is doing. Tap a line under Worth a Look to swipe for what\'s missing or see the cards behind it.',
      'Stats sums the deck up in one line, and each bar has a mark for a typical deck, so short, on target and extra look different.',
      'On a computer both pages use two columns.',
      'Changing your commander is now under Overview > Deck Settings, and copying the list is under Export.',
      'The Deck tab shows each card\'s price, with a total for every group. Tap Show to add mana value, role or rarity.',
      'New Table view: tap a column to sort by it. View, Group and Sort now sit in plain sight, with price, color, rarity and popularity to choose from.',
      'Filter your deck by role, mana value, price, color and rarity together. The filter box also finds words in a card\'s text, like "sacrifice".',
      'Every screen now has the same bar on top, and settings are simple switches.',
      'Lists, Free Swipe and Upgrade / Finish show real cards. Tap an idea to start swiping it.',
      'Swiped enough? Once a deck has 25 cards, tap Finish at the top of the swipe screen and the app fills in the rest from your picks. You review every card first.',
      'Add a Card lists only cards your deck can legally run.',
      'Deck Vision is simpler: every card you pick goes in your deck and steers what you see next. Mark one ★ Perfect Fit to steer harder.',
    ],
  },
  {
    id: '2026-12-29', date: 'December 29, 2026', title: 'Rulebreaker Commanders Work',
    items: [
      'Rulebreaker commanders now get the off-color cards their text allows. Valko Indorian shows Phyrexians of every color, The Unluckiest Planeswalker every Aura, and so on. Basics follow: the Lands tab offers all five and fills in the colors your cards need.',
      'The swipe feed sticks closer to your deck\'s themes as it fills up. Say no 10 times in a row and it goes back to your strongest theme cards.',
      'Tolabow, Loch Rascal lets you pick its extra color when you start the deck or in Deck Settings. Whtz decks can go past 100 cards without being asked to cut.',
    ],
  },
  {
    id: '2026-12-28', date: 'December 28, 2026', title: 'Deck Settings Get Their Own Page',
    items: [
      'Thought of a card? Tap the card with a + at the top right of any deck screen, even mid-swipe, type its name and tap + to add it. Add as many as you like in a row.',
      'Bracket, spice, land target, combos, budget, nickname and Private moved from Overview to Overview > Deck Settings.',
      'Home shows this week\'s popular commanders. Tap one to start a deck with it.',
      'On a computer, every screen sits in a tidy column instead of stretching edge to edge.',
      '"Light on ramp" and friends wait until your deck has 30 cards.',
      'Bigger cards when you pick a direction on your phone, with a spot for a card of your own.',
      'Finish My Deck is a proper button on Deck and Overview.',
      'One bracket everywhere: the finished-deck screen and shared decks now show the same number as the Deck tab.',
      'Free Swipe opens on a simple search box. The full form is under Advanced, and it opens there if you used it last.',
      'On a computer, card details open beside the card.',
    ],
  },
  {
    id: '2026-12-27', date: 'December 27, 2026', title: 'Cleaner Deck Copies',
    items: [
      'Building on a budget? The Lands tab now shows each land\'s price and what you\'ve spent, and leans cheaper when money is tight.',
      'How Did It Play? takes notes, like "needs haste enablers". They wait on the Deck tab until you want to find cards for them. The cards are now listed by type, A to Z.',
      'Copying a deck now copies only the deck. Your Maybe pile and Sideboard stay out, with their own copy buttons on Overview.',
      'Playing on Cockatrice? Copy for Cockatrice / Text (Deck tab > More) has no heading lines to show up as cards, and your commander lands in the sideboard.',
    ],
  },
  {
    id: '2026-12-26', date: 'December 26, 2026', title: 'A Smarter Goal Box',
    items: [
      'Bigger cards on the Lands tab too. Your land count and basics now sit in one bar: tap it to change them or auto-fill.',
      'Comment on published decks, and follow builders to see their new decks in Browse. Home shows when there\'s something new.',
      'See something nasty? Report a deck, builder or comment from its ⋯ menu, or block the person who posted it.',
      'Your deck goal now shows what it understood as you type. Tap off anything you didn\'t mean.',
      'It reads more of what you write: "high mv creatures for cheap", "my commander\'s abilities", "counter payoffs", and "a little blink" for a lighter touch. Unsure about a word? It asks "Did you mean?"',
      'Ask for several things and every one of them keeps coming up as you swipe, and gets a share when you tap Finish My Deck. Skip one a few times and it backs off.',
      'Free Swipe can shuffle: set Sort By to Random and you get a new order every time you come back.',
      'Start a deck from a commander on one of your lists and the list\'s other cards that fit come up as you swipe.',
    ],
  },
  {
    id: '2026-12-25', date: 'December 25, 2026', title: 'Lists and Your Own Rules',
    items: [
      'Quicker start: a shorter intro, one round of cards on your first deck (more if you want them), and all three cards in a round fit on a phone.',
      'Challenge no longer rolls the obvious pairing: a commander never lands with its most popular theme. You can still drag to it.',
      'Accept a Challenge and go straight to picking cards. The wheel already chose the theme.',
      'Skipping a lot late in a build? You\'re offered Finish My Deck, once.',
      'Your Style on Home: finish 3 decks and see what they have in common, like heavy on ramp or light on draw, the themes you return to, the cards you keep picking and which deck is the odd one out.',
      'See the feed learn: now and then a short note under the deck name says what your swipes changed. Tap it for the reason, or turn notes off in Profile.',
      'Bigger cards on the swipe screen. Spice is now the pepper at the top, and your budget sits beside the card count.',
      'Played a game with a finished deck? Tap How Did It Play? on its Deck tab, mark the cards that felt dead or carried, and swipe in replacements. Stats remembers every game.',
      'Set how many lands a deck should have: tap − or + beside the count on the Lands tab, or set it when you start a deck.',
      'Your phone\'s Back button now closes the open card or steps back a screen. It used to leave SwipeForge.',
      'Deleted the wrong deck? Tap Undo. Delete now lives under ••• on each deck on Home.',
      'Lists on Home: keep commanders to try or cards you like, no deck needed. Tap Save to a List on any card, or swipe to fill one.',
      'Found a card for another day? Hold it while swiping for a deck, then slide onto a list. It stays up so you can still add or skip it.',
      'Start a deck from a list: tap a commander and Build a Deck, or pick it on the New Deck screen. Send the other cards to any deck.',
      'Change the commander of a deck you\'ve started: tap Change at the top of Overview. Cards outside the new colors are flagged, and one tap moves them to Maybe.',
      'Cards you save in Free Swipe now go on a list called Saved, with your other lists. Everything you had saved is there.',
      'List ideas: tap Mana Rocks, Card Draw, Removal or another on Lists and swipe to fill it.',
      'Lists and packages work together: add either to a deck in one tap, save a list as a package, or save a package\'s cards to a list.',
      'Tell SwipeForge what you never want to see. In Profile > My Rules, type it in plain words, like never show original dual lands or no cards over $20. It covers every deck.',
      'A rule can be for some decks only: name a color, bracket, commander or theme, like no counterspells in my blue decks.',
      'Rules can also show more or less of something, like more Dragons or fewer counterspells. You see which cards a rule means before you add it.',
    ],
  },
  {
    id: '2026-12-24', date: 'December 24, 2026', title: 'Finished Decks Go in Browse',
    items: [
      'Feeds for one role, like Mass Interaction or Removal on Stats, no longer run out early: they load fully each time you open a deck and keep finding more.',
      'Signed in with a username? Decks you build here now go in Browse when they reach 100 cards. You\'re told first, and Keep Private is one tap.',
      'To keep a deck out from the start, turn on Private under Deck settings on Overview. Already finished some? Publish them all from the same spot.',
      'Pick the art you want: open a card on the Deck tab and tap Choose Printing. Its price, your share image and your export follow.',
      'Say no to a Maybe card later and it stays in the pile, so you can look back at what you considered.',
      'Take cards out of Maybe on the Deck tab: tap the ✕ beside one.',
      'The Deck tab shows every token your deck makes. Tap one to see which cards make it.',
      'Playtest has tokens and counters: tap Token to make some, or hold a card on the table to add counters.',
      'Playtest skips the mulligan rules: New Hand deals a fresh seven, Draw a Card starts the game.',
      'Edit several cards at once: on the Deck tab, open ••• > Select Cards, then tag, move or remove them together.',
      'Stats shows your opening hand odds: average lands, how often you play on curve, and how often your commander lands on time.',
    ],
  },
  {
    id: '2026-12-23', date: 'December 23, 2026', title: 'New Set Cards, Easier, and Swiping One Card Type',
    items: [
      'Tap the ✨ bar under a deck on Home and swipe through its new cards right there.',
      'Over 100 after adding some? You go straight to choosing cuts: suggestions come first, and you keep or cut each one.',
      'Cards are now judged by what they do for their mana and in your deck, not just by how many people play them.',
      'Suggested cuts tell you why, and say so when nothing in your deck is clearly weaker.',
      'Card type feeds keep finding more cards as you swipe.',
      'On Stats, tap a card type like Creatures or Artifacts, then swipe a feed of just those.',
      'The mana curve on Stats splits by card type: tap the types you want and the columns stack by color.',
      'The finished-deck reveal has a real game plan: what your deck does, how it wins, and the cards behind each part.',
      'Playtest is full screen now: see your whole hand, tap a card to read it, flick it up to play it, and undo anything.',
      'Lands shows how many cards need basics, and how many name each type, like Plains or Island. Tap the count for the list.',
    ],
  },
  {
    id: '2026-12-20', date: 'December 20, 2026', title: 'Tribal Decks Pick Their Type',
    items: [
      'Choose Tribal in your goal and pick the creature type you want, like Advisors or Elves. Those cards lead the feed.',
      'Keep picking one creature type and the feed leans into it, even when the cards never name their type.',
      'A picked creature type leads the feed, with the best-played cards of that type first.',
    ],
  },
  {
    id: '2026-12-17', date: 'December 17, 2026', title: 'The New Commander Brackets',
    items: [
      'Brackets follow Wizards\' December 14 update: Exhibition, Battlecruiser, Clash, the new High-Power, and Unlimited.',
      'The updated Game Changer list is in, including fast mana like Mox Opal and Ancient Tomb, which Clash decks leave out.',
      'Decks you made at bracket 4 move to 5 Unlimited if their cards go past the new High-Power limits. Others stay at 4.',
    ],
  },
  {
    id: '2026-12-16', date: 'December 16, 2026', title: 'Advanced Search in Free Swipe',
    items: [
      'Free Swipe has Advanced Search, laid out like Scryfall\'s: card name, text, type line, colors, commander, mana cost, stats, sets, rarity, criteria, prices, artist, flavor text, lore and sort order.',
      'Free Swipe can add straight to a deck: pick it under Swipe Right To and right swipes go into that deck or its Maybe pile.',
    ],
  },
  {
    id: '2026-12-15', date: 'December 15, 2026', title: 'Free Swipe',
    items: [
      'Free Swipe on Home: swipe through any search without a deck. Type plain words like blue mana rocks or cheap green removal, or Scryfall search.',
      'Swipe right to save a card. Send your saved cards to any deck or its Maybe pile when you\'re ready.',
    ],
  },
  {
    id: '2026-12-14', date: 'December 14, 2026', title: 'Deck Reveals, New Cards and a Faster Start',
    items: [
      'Hit 100 cards and your deck gets a reveal: its game plan in plain words, its strongest cards and combos, and how it stacks up against a typical list for your commander. Share, Playtest or Publish from there, or see it again from Overview.',
      'New set cards that fit a deck show up on its Home row and in Overview. Tap Swipe Them to go through them.',
      'Cheaper Now: cards in your Maybe pile or Sideboard that dropped in price, with a quick Add.',
      'New decks start much faster: the first cards show while the rest load.',
      'New Deck shows this week\'s popular commanders, so you can tap one instead of searching.',
      'Browse Decks on Home: see what others forged for any commander, sorted by Top or New.',
      'Publish a shared deck with a primer from Share Deck. It shows in Browse and on your @username profile.',
      'Like decks you love and find them again under Liked.',
      'Fork Deck copies someone\'s list into your decks so you can keep swiping on it.',
      'Fixed: opening a deck no longer sometimes shows "Nothing left in this feed" before its cards appear.',
      'If EDHREC or Scryfall is slow or down, your feed now falls back to SwipeForge\'s own saved copy instead of coming up empty.',
      'Anything that takes too long to load now offers Retry instead of spinning.',
      'When something breaks, SwipeForge quietly sends an error report so it can be fixed before you have to report it.',
    ],
  },
  {
    id: '2026-12-13', date: 'December 13, 2026', title: 'Share Your Decks',
    items: [
      'Share Deck makes a link and a picture to post (Deck > More, or Overview).',
      'Version History on Overview: see what changed and restore an older version.',
      'Tag your cards, group the deck by tag and keep a Sideboard.',
      'A full Playtest: mulligans, turns, tapping, life and commander tax.',
      'Search a Card understands Scryfall search, like t:creature mv<=2.',
      'Owned and Missing cards per deck, and deck value over time in Stats.',
      'Help & FAQ and this What\'s New page, both under Profile.',
      'A calmer note when you\'re offline or a card site is down, with a Retry.',
      'About and Terms pages, and the Fan Content notice in Profile.',
    ],
  },
  {
    id: '2026-12-12', date: 'December 12, 2026', title: 'Accounts and a New Home',
    items: [
      'Free accounts with Google, Discord or email keep your decks in step across devices.',
      'Pick a username and a profile photo.',
      'New Home: pick up where you left off, quick actions and a tidy deck list.',
      'Import a whole Moxfield or Archidekt profile at once.',
      'Tap the ∞ badge to see how a combo works; the bracket pill explains itself.',
      'Deck nicknames, and a How Many? strip for Relentless Rats style cards.',
      'SwipeForge moved to getswipeforge.com.',
    ],
  },
  {
    id: '2026-12-09', date: 'December 9, 2026', title: 'Faster and Fewer Words',
    items: [
      'Snappier swipes and faster screens.',
      'Shorter hints across the app.',
    ],
  },
  {
    id: '2026-12-08', date: 'December 8, 2026', title: 'Maybe, Love It and Pauper',
    items: [
      'Swipe down for Maybe; stamps say what each swipe did.',
      'Pauper Commander mode.',
      'Every card priced at its cheapest paper printing.',
      'Keyboard swiping on desktop.',
      'In-app Feedback for bugs and ideas.',
      'A short intro for first-time visitors.',
    ],
  },
  {
    id: '2026-12-06', date: 'December 6, 2026', title: 'Deck Page and Cut Mode',
    items: [
      'A deck page like the deck sites: art header, filter, list, grid and stacks.',
      'Over 100 cards? The Swipe tab helps you cut, easiest cuts first.',
      'Halfway There check-in shows what your deck is becoming.',
    ],
  },
  {
    id: '2026-11-30', date: 'November 30, 2026', title: 'Budgets and Smarter Learning',
    items: [
      'Budget tracker with spend, target and pace.',
      'Cards you skip in many decks drift lower everywhere.',
      'Dozens of new themes to steer toward.',
    ],
  },
  {
    id: '2026-11-27', date: 'November 27, 2026', title: 'Spice, Brackets and Finish',
    items: [
      'Spice from Plain to Flaming.',
      'Commander Brackets steer picks, with Game Changer flags.',
      'Finish My Deck fills to 100 with staples that fit.',
    ],
  },
];

export const LATEST_CHANGE = CHANGES[0].id;
