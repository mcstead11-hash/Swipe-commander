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
