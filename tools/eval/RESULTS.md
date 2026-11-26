# Steering eval: live results (2026-11-25)

Live pools pulled from EDHREC + Scryfall (collect.ts), 12 simulated players per scenario, spice 2.
Numbers = share of cards shown that the player wanted. "Unsteered" = the top 40 of the feed before any swipe.

| Scenario | Before (swipes 1-10 / 11-20 / 21-40) | After |
|---|---|---|
| Tatyova, no goal, wants landfall (unsteered 38%) | 55% / 43% / 58% | 74% / 73% / 70% |
| Teysa, no goal, wants sacrifice (unsteered 78%) | 78% / 86% / 95% | 98% / 100% / 97% |
| Zedruu, no goal, wants donate (unsteered 35%) | 60% / 23% / 10% | 93% / 84% / 78% |
| Tatyova, goal "landfall", wants bounce | 0% / 0% / 3% | 0% / 1% / 17% |
| Teysa pivot: sacrifice x15, then lifegain. Lifegain share at 16-25 / 26-40 | 7% / 38% | 41% / 65% |
| Tatyova, skips every mana dork/rock: their share at 11-20 / 21-40 | 2% / 2% | 3% / 2% |

Before = main at 5dd13ef. After = weights.steer 6, steering.halfLife 3, pool otag tagging and pull-in on.

## Side themes vs. the deck goal (2026-11-26)

Before = main after #1. After = goal relaxes on skips, 1 in 4 cards from your off-goal theme (or a top off-goal card until one starts).

| Scenario | Before (1-10 / 11-20 / 21-40) | After |
|---|---|---|
| Tatyova, goal "landfall", wants only bounce | 0% / 5% / 17% | 26% / 53% / 55% |
| Teysa, goal "tokens", takes tokens + lifegain (lifegain share) | 41% / 49% / 36% | 42% / 55% / 60% |
| Tatyova, goal "landfall", takes landfall + bounce (bounce share) | 1% / 0% / 3% | 0% / 0% / 0% |

The last one is still open: if the player happily takes every landfall card, no bounce card reaches the top, so there's nothing to pick. Use 🎯 to seed it.
Earlier no-goal scenarios are unchanged (same numbers as above).

## Signpost round variety (2026-11-26)

20 runs per commander, first 3 rounds (9 cards). "Distinct mechanics" = different Scryfall otag directions among the 9 cards (role tags like ramp/removal don't count).
Before = current rounds. After = one option per distinct direction (`direction.minClusterSize`), never repeating a direction already shown, first 2 rounds all fresh (`direction.openRounds`), pool 300.

| Commander | Before: skip x3 / pick each | After, before otags load / once otags load |
|---|---|---|
| Tatyova | 3.6 / 3.3 | 5.3 / 4.2 → 6.4 / 4.1 |
| Teysa | 4.3 / 4.0 | 5.0 / 4.0 → 6.3 / 4.3 |
| Zedruu | 4.8 / 4.2 | 5.7 / 5.2 → 6.0 / 5.2 |
| Teysa, tokens goal | 4.8 / 3.9 | 5.2 / 3.8 → 6.0 / 3.9 |

Round 1 with three different directions: 80-90% before, 83-95% before otags load, 88-100% once they do. Staples shown: 0% before and after.
Otags load in the background ~15s after a deck opens, so round 1 usually runs without them and later rounds with them.

## Signposts: 3 rounds of 3, multi-select (2026-11-26)

Players with a hidden target theme (104 themes across Tatyova, Teysa, Zedruu; 1,040 runs) pick every option on target and tap "None of these" otherwise.

| | Shown in round 1 | Shown by round 3 | 2+ on-target picks | In top 3 theme chips |
|---|---|---|---|---|
| No goal typed | 9% | 20% (25% once otags load) | 10% (14%) | 0% (15%) |
| Goal typed (the theme's name) | 99% | 100% | 98% | 89% |

The goal is understood for natural phrasings too ("give my opponents bad stuff" → donate, "sacrifice creatures for value" → sacrifice outlet + death triggers); not yet for "make my opponents fight each other" (no goad otag on Scryfall).

## Theme taxonomy overhaul (2026-11-26)

Same live snapshots (Tatyova, Teysa, Zedruu; collected fresh), 8 seeds, spice 2. Before = main at 0c627e1. After = curated theme list (src/config/themes.ts), side themes only from that list, evergreen keywords no longer steer.

| Scenario | Before (1-10 / 11-20 / 21-40) | After |
|---|---|---|
| Tatyova, no goal, wants landfall (unsteered 45%) | 74% / 68% / 71% | 64% / 66% / 71% |
| Teysa, no goal, wants sacrifice (unsteered 80-85%) | 100% / 99% / 89% | 99% / 99% / 89% |
| Zedruu, no goal, wants donate (unsteered 33-35%) | 91% / 84% / 82% | 93% / 84% / 73% |
| Tatyova, goal "landfall", wants only bounce | 21% / 36% / 19% | 13% / 43% / 54% |
| Tatyova, goal "landfall", takes landfall + bounce (bounce share) | 0% / 0% / 1% | 0% / 0% / 1% |
| Teysa, goal "tokens", takes tokens + lifegain (lifegain share) | 13% / 43% / 48% | 3% / 23% / 38% |
| Teysa pivot: sacrifice x15, then lifegain. Lifegain share at 11-15 / 16-25 / 26-40 | 8% / 35% / 58% | 10% / 39% / 68% |
| Tatyova, skips every dork/rock: their share | 11% / 5% / 2% | 15% / 4% / 1% |

Bounce now has its own theme (Bounce & Replay), so a bounce side theme can form. The lifegain side share dropped because the simulated player likes Scryfall's broad lifegain tag (any "gain N life"), while the Lifegain theme now needs a lifegain payoff or repeated gain.
