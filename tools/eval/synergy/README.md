# Synergy pressure test (2026-12-24)

Experiment only: nothing in the app uses this. Run `npx vite-node tools/eval/synergy/run.ts -- --fresh` (`-v` for every card).

**Real:** EDHREC inclusion and synergy per commander (SwipeForge's own cache). **Approximated:** card text and overall ranks written from memory, roles read from text (no Scryfall tags), each deck is that commander's most-played spells and not one person's list, "average deck" is the other five test decks, combos are a hand-written list.
**Labels:** cards to cut are planted traps, chosen before scoring. Cards to keep are the 15 highest real EDHREC synergies, plus a few combo pieces. That cutoff replaced a fixed 45+ one after scoring, because it left Shalai with almost none.

Share of (keep, cut) pairs in the right order:

| | five decks | Kadena (unseen) |
|---|---|---|
| Today | 85% | 90% |
| A: count connected cards | 90% | 57% |
| B: more than in an average deck | 91% | 79% |
| C: B plus the proposed guardrails | 86% | 77% |
| F: B, with shared words when the reader can't read the commander | 91% | 92% (written after seeing Kadena fail, so not a fair test) |

Today's number is flattered: it uses play data, and the traps have none on these pages. A-F use no play data for that reason. Small sample: A and B are a tie on the first five decks.
