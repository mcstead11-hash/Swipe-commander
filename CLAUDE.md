# SwipeForge notes for Claude

## Monetization rules (framework built 2026-12-08, all OFF)
- The core app stays free (Wizards' Fan Content Policy). Never gate deckbuilding, feeds, stats, import/export or sync behind payment.
- All money features go through `src/engine/monetization.ts`, configured in `src/config/monetization.ts`:
  - Any link to buy cards (store links, "buy this card", price tags that link out) is built with `buyUrl`/`buyLinks`, never by hand.
  - Any supporter-only extra (cosmetics, cloud accounts, early features) is listed in `monetization.perks` and checked with `hasPerk()`.
  - Any new money feature gets its own flag in `monetization.flags`, default `false`, and renders nothing while off.
- No ads code.
- Turning a flag on is Matt's call only; never flip one as part of another change.
