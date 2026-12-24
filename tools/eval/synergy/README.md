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

## Second try (`-- --v2`)

`model2.ts` fixes the reader in general terms: how often a card copies or blinks and what it can copy, feeding the commander's own ability, wipes judged by how much of your own board they take, one-turn draws and give-it-back exiles not counted as a job, a power floor for effects `strength.ts` can't read, colorless and lands-from-hand.

F with these rules: five decks 91% (was 91%; Krenko 99 to 93, Meren 97 to 95, Omnath 92 to 94, Shalai 98 to 100, Errant 69 to 74), Kadena 92% to 99%. So they fix known misses without a clear overall gain.

On a landfall and colorless deck nothing was tuned on, agreement with EDHREC's lift (rank correlation, 40 cards) was 0.25 for the whole score (today 0.19, first rules 0.02) and 0.47 for the synergy part (first rules 0.33). Adding colorless afterwards dropped those to -0.02 and 0.16, possibly because EDHREC compares that commander with other colorless decks. Unresolved.
