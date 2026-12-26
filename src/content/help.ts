/**
 * Help & FAQ: one list shown in the app (Profile > Help & FAQ) and on the public help.html page.
 * Keep answers short and human (copy-style rules). Any change to a gesture or stamp also updates this.
 */
export type QA = { q: string; a: string };
export type HelpSection = { title: string; items: QA[] };

export const HELP: HelpSection[] = [
  {
    title: 'Swiping',
    items: [
      { q: 'How do I swipe?', a: 'Right adds the card, left skips it, down saves it to your Maybe pile. Swipe up (or hold Add) for Love It: it goes in and its themes get a boost. Hold Skip for Not For This Deck and it won\'t come back.' },
      { q: 'Can I take a swipe back?', a: 'Yes. Undo takes back the last swipe, as many times as you like.' },
      { q: 'How do I read a card?', a: 'Tap it (a quick tap: while building a deck, holding opens your lists). The details show its roles, themes, price and why it was suggested. Double-faced cards have a Flip button.' },
      { q: 'Can I use a keyboard?', a: 'On desktop: arrow keys swipe, Up is Love It, Down or M is Maybe, Z undoes.' },
      { q: 'Why do skipped cards come back?', a: 'A skip rests a card for about 100 swipes, then it gets one more chance. Skip it again and it\'s gone from that deck. You can still add it by searching.' },
    ],
  },
  {
    title: 'Suggestions',
    items: [
      { q: 'Where do the cards come from?', a: 'EDHREC play data, Scryfall card tags and Commander Spellbook combos, blended and re-ranked after every swipe.' },
      { q: 'How does it decide if a card is good?', a: 'Mostly from the card itself: what it does for its mana, how often, and whether your deck has the cards it needs. How much it\'s played on EDHREC is the smaller part. Open any card to see its Quality and Fit.' },
      { q: 'Why does the feed start with odd cards instead of staples?', a: 'It leads with cards that make your deck yours. Ramp, removal and draw phase in once the theme has a base.' },
      { q: 'What are the orange notes under the deck name?', a: 'They say what your swipes just changed in the feed, like more Sacrifice after you add Viscera Seer. Tap one for the reason, or to turn them off. The switch is also in Profile, under Preferences.' },
      { q: 'Can I swipe just one kind of card?', a: 'Yes. On Stats, tap a role like Ramp or a card type like Creatures, then the Swipe button.' },
      { q: 'Can I see the mana curve for just some card types?', a: 'Yes. On Stats, tap types like Creatures and Artifacts above the Mana Curve. Each gets its own color in the columns. Tap a column for its cards.' },
      { q: 'What are the opening hand odds?', a: 'Once a deck has 90 cards, Stats shows the average lands in your first seven and how often you play on curve: a land every turn, and a spell or commander that costs exactly that much in colors you can pay. Ramp and mulligans aren\'t counted, so real games usually go a little better.' },
      { q: 'What is spice?', a: 'How adventurous the picks are, from Plain (tried-and-true) to Flaming (deep cuts and wildcards). Tap the pepper at the top of the swipe screen to change it.' },
      { q: 'What do the Brackets do?', a: 'Pick a Commander Bracket from 1 to 5: Exhibition, Battlecruiser, Clash, High-Power or Unlimited, following Wizards\' December 2026 update. Cards that would push the deck past it, like a 4th Game Changer, are flagged. Fast-mana Game Changers like Mox Opal are never suggested at Clash or below (search can still add one). Higher brackets favor fast mana and tutors. Tap the Bracket pill on a deck to see why it sits where it does.' },
      { q: 'What does the ∞ badge mean?', a: 'The card finishes an infinite combo with your deck. Tap it to see how. Combos can be off, flagged or sought out in Advanced options when you start a deck, or on Overview.' },
      { q: 'Can I stop a card from ever showing up?', a: 'Yes. Profile > My Rules. Type it in plain words, like never show original dual lands, no cards over $20, fewer counterspells or more Dragons. You see which cards it means before you add it. Rules cover every deck, everywhere the app picks cards: feeds, lands, Finish My Deck, swaps, packages and new cards. To keep one to some decks, say which: no counterspells in my blue decks, no tutors at bracket 2 or lower, or never show Sol Ring except in my Krenko deck. Searching can still add any card, and basic lands always stay.' },
      { q: 'Can I steer toward a theme?', a: 'Yes. Set a goal when you start, pick a direction, star Perfect Fit cards, or tap Add to Goal when the app notices a pattern.' },
      { q: 'How should I write my goal?', a: 'In your own words. The goal box shows what it understood right underneath, and a tap turns off anything you didn\'t mean. Say "a little" or "some" for a side theme ("tokens with a little burn"), and "my commander\'s abilities" to lean into what your commander does. Put a word in quotes ("outlaw") to look for cards that say it.' },
      { q: 'How do I build a tribal deck?', a: 'Tap Tribal in the goal, then pick a creature type (or a few) under Which Creature Type?. You can change it on Overview. Picking cards of one type also steers the feed toward it.' },
    ],
  },
  {
    title: 'Decks',
    items: [
      { q: 'What\'s the fastest way to start a deck?', a: 'New Deck, tap a popular commander (or search one), Next, then Skip to Swiping. Cards show up while the rest load. Goal and direction are optional and you can set them later on Overview.' },
      { q: 'Can I upgrade a deck I already have?', a: 'Yes. Paste a Moxfield or Archidekt link or a text list. If you know what to cut, pick those cards from your list. If not, swipe through your deck with suggested cuts first. Cuts go to your Maybe Deck, then you swipe for replacements. You can also swap one card at a time.' },
      { q: 'Can I change a deck\'s commander?', a: 'Yes. Tap Change at the top of Overview and pick one: a search, a legend already in the deck or a commander on your lists. Partners work too. Your cards stay, and the old commander waits in Maybe if it fits. Cards outside the new colors are flagged on Overview and the Deck tab, where you can move them all to Maybe or remove them.' },
      { q: 'Can I change how many lands my deck should have?', a: 'Yes. Tap − or + beside the land count on the Lands tab, or set Land Target under Deck settings on Overview or Advanced options on a new deck. Suggestions, Auto-Fill Basics and Finish My Deck all follow it. Cards that are a spell on one side and a land on the other count as lands. Tap Use Suggested to go back.' },
      { q: 'How many basics should I run?', a: 'The Lands tab counts the cards that need basics, like Cultivate, and the ones that name a type, like Plains. Tap the count to see them. It turns orange when a group has more cards than lands they can use.' },
      { q: 'How do I finish a deck quickly?', a: 'Finish My Deck fills the rest to 100, then lets you review, swap or undo. It\'s on the Halfway There check-in, offered once if you skip a long run of cards after 50, and on the Deck and Overview tabs once a deck has 50 cards.' },
      { q: 'How do I get a deck out of SwipeForge?', a: 'Deck tab > More > Copy for Moxfield (or Archidekt). Paste it into the site\'s import box.' },
      { q: 'What happens when my deck hits 100?', a: 'You get a reveal: the game plan, strongest cards and combos, and how it compares to a typical deck for your commander on EDHREC. Close it to keep tweaking. Overview > See Your Deck Reveal brings it back.' },
      { q: 'What is Your Style?', a: 'What your own decks have in common: what you run more or less of than most, your themes, colors and the cards you keep picking. It unlocks on Home once you\'ve finished 3 decks. A deck counts at 100 cards when you picked most of them here, so pasted lists don\'t. Tap a habit to see each deck and the cards behind it. Most Like You and Odd One Out compare your decks with each other.' },
      { q: 'How do I share a deck?', a: 'Deck > More > Share Deck (or Overview) makes a link anyone can open, plus a picture to post. It stays up to date as you edit.' },
      { q: 'How do I publish a deck?', a: 'Decks you build here go in Browse on their own when they reach 100 cards, if you\'re signed in with a username. No username yet? They wait until you pick one. For any other deck, open Share Deck and turn on Show in Browse. You can add a primer there too. Published decks get a Public pill on Home.' },
      { q: 'How do I keep a deck private?', a: 'Turn on Private under Deck settings on Overview, any time. When a deck is finished you can also tap Keep Private before it goes in Browse. Imported and forked lists, and decks finished before December 24, 2026, stay out unless you publish them. On Overview, Publish All sends every finished deck that isn\'t Private.' },
      { q: 'Where can I see other people\'s decks?', a: 'Browse Decks on Home. Pick a commander, sort by Top or New, like decks, and Fork one to copy it into your decks and keep swiping.' },
      { q: 'How do I report a deck or a builder?', a: 'Open the deck or the builder\'s page and tap ⋯, then Report. Pick a reason and add a note if you like. You don\'t need an account, and the person isn\'t told who sent it. A deck you report stops showing in your Browse, and SwipeForge can take it down.' },
      { q: 'How do I block someone?', a: 'Tap ⋯ on their deck or page, then Block. Their decks stop showing in Browse and Liked, and they aren\'t told. You need to be signed in. To unblock, use the same menu or Profile > Advanced.' },
      { q: 'How do I delete a deck?', a: 'Tap ••• on the deck on Home, then Delete Deck. Deleted the wrong one? Tap Undo at the bottom of Home. It\'s offered until you hide it or close SwipeForge.' },
      { q: 'Can I undo a big change to a deck?', a: 'Overview > Version History shows what changed and when. Restore any older version.' },
      { q: 'How do I clear cards from my Maybe pile?', a: 'Tap the ✕ beside a card in the Maybe Deck, at the bottom of the Deck tab. Skipping a Maybe card while swiping leaves it in the pile.' },
      { q: 'Can I tag cards or keep a sideboard?', a: 'Tap a card on the Deck tab to add your own tags (the first is its category) or move it to the Sideboard or Maybe. View Options > Group By Tags sorts by them, and #tag in the filter finds them.' },
      { q: 'Can I edit several cards at once?', a: 'Yes. On the Deck tab, open the ••• menu and tap Select Cards. Pick cards or whole groups, then tag them, move them to Maybe or remove them. Undo reverses the whole step.' },
      { q: 'Can I swipe without a deck?', a: 'Yes. Free Swipe on Home: type what you\'re after, like blue mana rocks or cheap green removal (Scryfall search works too), pick colors if you like, and swipe. Tap one of the searches at the top to start right away and save to a list with its name, tap New List there to name your own (it\'s kept once you save a card to it), or use Scryfall\'s advanced search fields: name, text, types, colors, stats, sets, rarity, price, artist and sort. The search box and the fields work together. Seeing the same cards each time? Set Sort By to Random: every visit is shuffled until you pick another sort. Right saves a card, left skips it. Saved cards go on your Saved list, which works like any other list. Pick a deck or another list under Swipe Right To and they go there instead.' },
      { q: 'Can I save cards or commanders without a deck?', a: 'Yes. Lists on Home hold any cards you like, such as commanders to try. Tap an idea like Mana Rocks to make the list and start swiping cards for it. Add cards by name, swipe to fill one, or tap Save to a List on any card. While swiping for a deck, hold the card until the ring fills, slide onto a list\'s bubble and let go. That isn\'t a yes or no: the card stays up for you to swipe. Tap a commander on a list, then Build a Deck, or pick it under Commander on New Deck. The list\'s other cards that fit then come up as you swipe. Any list can also be sent to a deck or its Maybe pile.' },
      { q: 'What is a package?', a: 'Cards you want to use in many decks, like a ramp core. On a deck\'s Deck tab, tap Add > Add a Package or List, then Add: every card that fits its colors, budget and your rules goes in. Tap a name to see the cards first. Review shows up instead when some would change the deck\'s bracket, pass its budget or are commanders on a list. Lists go in the same way. To turn a list into a package, open it and tap Save to a Package. To put a package\'s cards on a list, open it under Profile > My Packages and tap Save to a List. Both keep the original.' },
      { q: 'Can I search with Scryfall words?', a: 'Yes. Add > Search a Card takes Scryfall search, like t:creature mv<=2 or otag:ramp usd<1. Results stay in your colors unless you turn that off. Search Tips has examples.' },
      { q: 'Can I playtest a deck?', a: 'Deck > More > Playtest. Tap New Hand until you like your seven, or Draw a Card to start playing. Flick a hand card up to play it, or tap it to read it. On the table, tap to tap and hold to move a card anywhere. Hold one to add counters or copy it too. Token makes any token your deck can: tap for one, hold for five. Tap Library to find a card. Undo takes back anything.' },
      { q: 'Can I tell it how a deck played?', a: 'Yes. Once a deck has 100 cards, tap How Did It Play? on its Deck tab. Tap the cards that felt dead or carried, then swipe through replacements for the dead ones. Say what was wrong and the replacements follow. Nothing leaves the deck unless you swipe a card in. Your suggestions lean a little after one game and more when it keeps happening, and you can turn off any lean. Stats keeps count under Game Nights.' },
      { q: 'Which tokens does my deck need?', a: 'They\'re all under Tokens on the Deck tab. Tap one to see which of your cards make it.' },
      { q: 'Can I set a budget?', a: 'Yes, per card or per deck, under Advanced options when you start, or on Overview any time. Prices are each card\'s cheapest paper printing, unless you chose a printing yourself.' },
      { q: 'Can I choose the art or printing of a card?', a: 'Yes. Open a card in your deck and tap Choose Printing to see every paper version with its price. The one you pick shows in that deck, on your share link and image, and in your export. Use Default goes back to the cheapest price.' },
      { q: 'Does it know which cards I own?', a: 'Import your collection in Profile > My Cards & Decks > Collection. Stats > Value then shows what you own and what you\'re missing (with a list to copy), and the Deck tab gets Owned and Missing filters. Turn on Favor cards I own to see more of them in the feed.' },
      { q: 'Can I see price history?', a: 'Stats > Value shows what the deck is worth over time, and a card\'s details show how its price moved. Both start from when you first opened them here.' },
      { q: 'Will it tell me about new cards for my decks?', a: 'Yes. When a new set has cards that fit a deck, a ✨ bar shows under it on Home. Tap it and swipe through them right there, best fit first. Nothing comes out of the deck on its own. If you end up over 100, you go to the Cut screen next, with suggested cuts first, and say keep or cut to each. Overview has them too.' },
      { q: 'Does it tell me when cards get cheaper?', a: 'Yes. When a card in your Maybe pile or Sideboard (or one you don\'t own, with a collection) drops in price, Overview lists it under Cheaper Now, and the deck\'s Home row shows a ↓ pill.' },
      { q: 'Does it support Pauper Commander?', a: 'Yes. Turn it on in Advanced options when you start a deck. Imported Pauper decks are spotted on their own.' },
    ],
  },
  {
    title: 'Account and Data',
    items: [
      { q: 'Is SwipeForge free?', a: 'Yes. Building, stats, import, export and sync are free and will stay free.' },
      { q: 'Do I need an account?', a: 'No. Your decks save automatically. A free account (Google, Discord or email) keeps them in step across devices.' },
      { q: 'Will I lose my decks if I clear my browser?', a: 'Not if you\'re signed in. Sign in again and they come back.' },
      { q: 'How do I delete my data?', a: 'Signed in: Profile > Advanced > Delete Account. As a guest, send a note through Feedback.' },
      { q: 'Can I install it like an app?', a: 'Yes. On iPhone tap Share > Add to Home Screen. On Android or desktop use the install option in the browser menu.' },
      { q: 'Cards won\'t load. What now?', a: 'Tap Retry. If EDHREC or Scryfall is down, SwipeForge uses its own saved copy where it has one, and errors are reported automatically.' },
      { q: 'Something broke or I have an idea.', a: 'Use Feedback in Profile or the bug icon on deck screens. Screenshots welcome.' },
    ],
  },
];
