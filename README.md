# SwipeForge

Build and tune Commander decks one card at a time by swiping. Phone-first web app, single user, data stays on your device.

**Live app:** https://getswipeforge.com/ (add it to your home screen)

## How it works

- **Swipe tab:** card image only. Right adds, left skips, up sends it to the maybe pile, ↺ undoes. Tap the card for the drill-down: why it was suggested, role tags, price, stats and the score breakdown.
- **Roles tab:** fill bars for ramp, draw, removal, wipes, tutors, counters, protection and recursion against your targets. Tap one to swipe only that role.
- **Lands tab:** a swipe feed of nonbasic lands, with one bar above it for the land count and basics (tap for the land target, basics +/- and fill by pips).
- **Deck tab:** clean list. Tap a card for details. Long-press for a swap stack of replacements with the same role, similar mana value and price.
- **Overview tab:** the deck's front page: the plan and its key cards, main role counts vs. a typical deck, notes like "light on draw", mana curve, bracket, combos, share, playtest and export. Role counts, colors, types and themes in full are on Stats.
- **Upgrade mode:** import a deck, pick a goal (power up, power down, cut cost, theme shift), and swipe through cut/add pairs.
- **Home:** favorite decks (your baseline), collection toggle, desktop sync.

## Deck direction

Right after choosing a commander, the app asks "What do you want this deck to do?" Type anything or tap quick picks like "Go wide with tokens". Phrases and creature types in your answer become themes that steer the rounds and the feed (phrase map under `goal` in the tuning file; edit the answer later on the Overview tab). Then rounds of "pick 1 of 3" set the deck's vision. They keep coming until you've picked 5 cards (`direction.targetPicks`), up to 12 rounds (`direction.maxRounds`), and you can tap Done picking any time. Round 1 offers three different directions for the commander. Each later round shows two cards that build on your picks and one that goes somewhere else. You can search your own card, or tap "None of these": that counts against those cards' mechanics, so later rounds steer away from them (cards you pass over in a round you did pick from count a little too; anything you picked is forgiven). See `skipWeight`, `passedWeight` and `rejectPenalty`. Picks aren't added to the deck unless you tick them at the end. Their creature types, keywords and mechanics become theme chips that steer the feed and the deep-cut searches. Tap ★ Perfect fit instead of a plain pick (or star it on the summary) and that card's themes carry much more weight, in the later rounds and in the feed (`direction.perfectMultiplier` and the `visionPerfect` weight). Star or drop chips, toggle perfect fits, or redo the rounds from the Overview tab. Settings are under `direction` in the tuning file.

## What I'm looking for (super-likes)

The 🎯 button on the swipe screen. Search any card and tap "This is what I'm looking for": it becomes a starred (perfect-fit) vision pick and the feed steers toward cards that do the same things. Adding it to the deck is optional. From a feed card's details, "🎯 Add + more like this" does the same and adds it. Super-likes show starred in the Overview vision, where a tap unstars them. Undo reverses it.

How "the same things" is decided, mechanics first:

1. **Scryfall otags.** The app finds which of the tags in `lookingFor.otags` the card has (Scryfall's API doesn't list a card's tags, so it asks a group of tags at a time and narrows down; cached a month). Those tags lead the steering, and `otag:` searches pull in more cards with them (`lookingFor.otag` weight).
2. **Text.** Themes from one curated list (`src/config/themes.ts`, about 50 real deck directions like Donate, Theft, Sacrifice, Landfall, Spellslinger) and key phrases, used for similarity and for extra searches. A card earns a theme from a Scryfall otag, a text rule (reminder text and passing mentions like "player or planeswalker" don't count), a keyword that is the mechanic, or its own type, and shows its 2-3 strongest. Roles (ramp, draw, removal…) are never themes. `tools/audit` checks the rules against the top ~2,600 commander cards.
3. **Creature types** count only when the card's text cares about that tribe, so Akroan Horse means "donate", not "horses".

Every card is then scored by how much it resembles your 🎯 cards (`lookingFor` weight; shares under `lookingFor`).

## Skipped cards

A card you skip rests for `feed.resurfaceAfter` (100) swipes, then may come back once. Skip it again and it never shows in that deck's feeds again. Search can still add it.

## Feed order

The main feed opens with the cards that make the deck unique (EDHREC synergy, theme matches, combos). Generic staples like low-synergy ramp, draw and removal are held back until you've picked about 20 core cards, then phase in over the next 15, with synergistic ones first. A ramp card that synergizes, like Elvish Archdruid in elves, counts as core and can show up early. The thresholds are under `phasing` in the tuning file. The Roles tab feeds aren't phased.

### Steering: your swipes change what comes next

Every swipe re-ranks everything after the card on screen (the card you're looking at never changes under you). Your last ~20 swipes pull the feed toward their mechanics and skips push it away, with the newest swipes counting most (`tuning.steering.halfLife`). Mechanics come from Scryfall otags first: when a deck opens, the app tags its pool with ~65 mechanic otags in the background (`tuning.steering.otags`), so a card reads as "donate" or "sacrifice outlet" rather than "3-mana creature". Rare, specific mechanics steer harder than ones half the pool shares. Accepting a card also pulls the other cards with its otags into the pool. Tap a card: "Because you added X (mechanic)" says which recent pick pulled it up. Strength is `weights.steer`. If you keep picking a theme that isn't in your deck goal, the goal backs off as you skip its cards, every 4th card comes from that side theme (`steering.sideEvery`), and after 3 picks a quiet line offers to add it to your goal.

`tools/eval` measures this on live data: `collect.ts` snapshots a real pool (EDHREC + Scryfall) in a browser, `sim.ts` replays simulated players who accept one mechanic and skip the rest, and reports how fast the feed follows them.


## Infinite combos (2-3 cards)

Per deck (set at setup or in Overview → Deck settings), using Commander Spellbook. Spellbook doesn't accept requests from other websites, so combo checks go through the same link proxy as Moxfield links (`proxy/worker.js`, which allows Spellbook's combo finder). If it can't be reached, Overview says combos aren't being checked. Only combos of 2 or 3 cards that produce something infinite count. **Off** pushes cards that would complete one way down. **Flag** (default) shows an ∞ badge naming the partner cards. **Seek** boosts them. The bracket guard uses the same 2-card infinite list, and when both apply the card shows one "⚠ ∞" badge. Settings under `combos` and the `comboOff` / `comboSeek` weights.

## Quality and Fit

Every suggested card gets two grades, 0 to 10, shown at the top of its details:

- **Quality:** is it a good card? How widely it's played (EDHREC rank, share of this commander's decks, the matching theme page, your favorite decks), compared with cards that do the same job at about the same mana value.
- **Fit:** does it do what this deck is about? Its themes against your goal, vision, commander and the themes you keep picking. A real payoff or engine scores high, a passing mention low, an Elf that doesn't care about Elves in between.

The feed needs both. Theme signals (goal, vision, steering, role gaps) only count in full once a card clears the Quality bar, and popularity only counts in full for cards that fit (role cards like removal and ramp are exempt: they come in through role slots and the staple cap). Spice moves the bar: Plain asks for better cards, Flaming lets in more fringe ones but still not bad ones.

A no is blamed on the weaker grade. Pass on a weak landfall card and the app raises the Quality bar for landfall instead of liking landfall less. Pass on a strong card that's off theme and its themes go down as before. Pass on good landfall cards several times and landfall does drop. Taking a weaker card lowers the bar again. Undo reverses all of it. Settings: `tuning.quality`. `npx vite-node tools/eval/quality.ts` prints before/after top-20 lists for sample decks (`tools/eval/QUALITY.md`).

## Payoffs and enablers

Themes like landfall, tokens, aristocrats, spellslinger, enchantress, artifacts, lifegain, counters and graveyard need two kinds of cards: payoffs (landfall triggers) and enablers (extra land drops, fetches, land recursion). For your active themes the app counts both, and when one side runs short its cards get a boost with a line like "Your Landfall deck needs more enablers". Fetch lands count in the Lands feed. You can also ask for one side: "More Landfall Enablers" in a card's details, or Balanced / More Enablers / More Payoffs per theme on the Stats tab. Settings: `tuning.themeBalance`.

## Spice (1-5)

Tap the 🌶 button on the swipe screen (or use Overview → Deck settings) to set how adventurous the feed is, per deck. Plain sticks to tried-and-true picks; Flaming goes for deep cuts. Higher levels turn down, then flip, the EDHREC popularity weights, reward cards that share creature types, keywords and mechanics with your picks, pull in deep cuts from random-order Scryfall searches on your deck's main mechanics, and add more wildcards. From 3 up, the "why" drill-down leads with synergy reasons. Every level's weights are under `spice` in the tuning file. New decks start at 2.

## Base packages

Reusable bundles of cards, like a ramp core or a removal suite. Create them from Home → Packages (paste a list or start from a deck) or from the Deck tab. "Add a package" in the Deck tab previews what fits the deck's colors, what's already in, and anything over your per-card cap, then adds the rest in one tap. Undo takes the whole package back out. Packages sync with your decks.

## Finish my deck

On the Deck tab. Fills the open slots: spells first, picked one at a time and re-ranked after each pick so role gaps and the curve update (same scoring as the feed, so vision, spice, budget and taste all apply). Cards that would break your bracket, or complete an infinite when combos are Off, are skipped. Then lands up to your land target: some nonbasics (`tuning.finish`), the rest basics split by pips. It never pads with lands when it runs out of spells; those slots stay open. Review the list grouped by role, swap (⇄) or remove (✕) any card, then add. One undo removes the whole batch.

## Link proxy (Moxfield links)

Archidekt links are tried directly. Moxfield doesn't let other sites read its decks, so links go through a proxy you own. Free setup on Cloudflare:

1. Sign in at dash.cloudflare.com, then Workers & Pages > Create > Create Worker. Name it, Deploy.
2. Edit code, replace everything with `proxy/worker.js` from this repo, Deploy.
3. Copy the worker address and paste it with `?url=` on the end (e.g. `https://deck-proxy.yourname.workers.dev/?url=`) into Home > Collection & sync > Link proxy.

The worker only forwards to Moxfield and Archidekt. If Moxfield still refuses, export the deck as text there and paste it.

## Challenge

A Home tile, off the main flow. It rolls a random legal commander (Scryfall `/cards/random`; set `tuning.challenge.rollsPerPick` above 1 to keep the least played of several), then pairs it with a theme: sometimes one of the commander's own mechanics, otherwise from `tuning.challenge.themes`. Two prize wheels peek in from each side (commander left, theme right); each has a button that respins just that half, or spin both. Filter by colors (exact or within) and max price. Accepting creates a deck with the theme as its goal and goes straight to deck direction.

## Playtest hand

On the Deck tab. Draws 7 from the 99 (commanders excluded), New Hand for a fresh 7, Draw a Card to start turn 1 (no mulligan rules). Shows lands in hand.

## Tuning

Every weight, target and threshold is in [`src/config/tuning.ts`](src/config/tuning.ts): scoring weights per signal, how fast swipes teach it, role definitions (Scryfall otags + text patterns), default targets and curve, the half-land MDFC value, bracket rules, swap ranges and upgrade-goal weights.

## Card sources (plug-ins)

Each source is a module in [`src/sources/`](src/sources) that proposes candidates with named signals (`edhrec.synergy`, `userDecks.frequency`, ...). Weights for those signals live in the tuning file. To add a source, implement `CardSource` from `src/sources/types.ts` and add it to `src/sources/index.ts`.

| Source | What it adds |
| --- | --- |
| EDHREC | inclusion rate and synergy for your commander, theme pages matching your theme notes, budget page when a budget is set |
| Scryfall | role index from otags, popularity, endless paging by popularity in your colors |
| Commander Spellbook | cards that complete a combo with what's already in the deck; two-card combos for the bracket guard |
| Your decks | cards common across your favorite decks and your picks in other decks |

## Bracket guard

Never hides cards. While the deck is within its bracket, cards that would break it get a small flag (Game Changer, mass land denial, extra turns, tutor limit, two-card combo). Once the deck is over its bracket, flags turn off. Rules per bracket are in the tuning file.

## Import and export

- Paste any text list (Moxfield, Archidekt, MTGO/Arena style) or an Archidekt link.
- Moxfield links need a small CORS proxy because Moxfield blocks browser requests. See `proxy/worker.js`. Pasting the text export always works.
- Export copies the list in Moxfield, Archidekt or plain format and opens the site's import page.

## Sync

Local storage on each device. To sync phone and desktop, paste a GitHub token with only the `gist` scope into Home → Collection & sync on both, sync once on the first device, then paste the Gist ID on the second. Backup file download/restore also works.

## Development

```
npm install
npm run dev     # local dev server
npm test        # engine tests
npm run build   # production build in dist/
```

Pushing to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`.

## Companions

Pick a companion on setup and the feed, Finish my deck and Upgrade only offer cards that meet its deckbuilding rule (Lurrus, Keruga, Gyruda, Obosh, Jegantha, Kaheera, Zirda, Umori). Cards already in the deck that break the rule are flagged on the Deck tab. Rules live in `src/engine/companion.ts`.

## Upgrade: add now, cut later

In Upgrade, swipe up (or tap ＋) to add a card without cutting anything. Once the deck is over 100, a "Choose N cuts" banner opens a picker with suggested cuts for your goal; group the deck by role, mana value, color or type. Each swap also offers a few other cuts plus "Pick from deck…". "📋 Copy for Moxfield" (Deck tab, and in Upgrade after a swap) copies the list in Moxfield's import format with the commander marked.
