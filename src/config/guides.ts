/**
 * First-visit guides (Matt 2026-12-31): the first time someone opens one of these screens, a short sheet says how it
 * works (ui/Guide.tsx). Once each, for everyone. Only for screens that do something you wouldn't guess from looking.
 * KEEP IN SYNC: change how one of these screens works and its lines here change in the same PR. tests/guides.test.ts
 * checks the parts it can. One sentence of lead, three rows at most.
 */
export type GuideId = 'playtest' | 'refine' | 'cut' | 'lands' | 'stats' | 'free' | 'challenge';
export interface GuideRow { icon: string; text: string }
export interface GuideCopy { icon: string; title: string; lead: string; rows: GuideRow[] }

export const GUIDES: Record<GuideId, GuideCopy> = {
  playtest: {
    icon: 'stacks', title: 'Take It for a Spin', lead: 'Draw a hand and play your deck solo.',
    rows: [
      { icon: 'up', text: 'Flick a card up to play it. Tap it to read it.' },
      { icon: 'tap', text: 'On the table, tap a card to tap it. Hold it to move it or add counters.' },
      { icon: 'flag', text: 'Card feels off? Tap the flag in its corner and Refine shows it first.' },
    ],
  },
  refine: {
    icon: 'refine', title: 'Refine Your Deck', lead: 'Swipe back through your own cards, oldest first.',
    rows: [
      { icon: 'swipe', text: 'Right keeps a card. Left cuts it to your Maybe Deck.' },
      { icon: 'plus', text: 'Made some cuts? Swipe for Replacements finds new cards.' },
      { icon: 'history', text: 'Stop anytime. Your spot is saved.' },
    ],
  },
  cut: {
    icon: 'deck', title: 'Time to Cut', lead: 'Your deck is over 100, so now you\'re swiping your own cards.',
    rows: [
      { icon: 'swipe', text: 'Right keeps a card. Left cuts it to your Maybe Deck.' },
      { icon: 'list', text: 'Suggested cuts come first. The line under each card says why.' },
    ],
  },
  lands: {
    icon: 'lands', title: 'Pick Your Lands', lead: 'Same swipes, just lands.',
    rows: [
      { icon: 'down', text: 'Tap the bar on top to set your land count and basics, or let Auto-Fill Basics do it.' },
      { icon: 'sync', text: 'Already at your count? Adding a land swaps out a basic.' },
    ],
  },
  stats: {
    icon: 'stats', title: 'How Your Deck Stacks Up', lead: 'Your deck next to a typical one.',
    rows: [
      { icon: 'target', text: 'The mark on each bar is the typical count. Red is short, gold is extra.' },
      { icon: 'swipe', text: 'Tap a role or card type to see its cards and cut any, or to swipe for more.' },
    ],
  },
  free: {
    icon: 'search', title: 'Swipe Any Search', lead: 'No deck needed.',
    rows: [
      { icon: 'search', text: 'Search in plain words, like "blue mana rocks", or tap an idea.' },
      { icon: 'swipe', text: 'Right saves a card to a list. Left skips it.' },
      { icon: 'deck', text: 'To fill a deck instead, pick it under Swipe Right To.' },
    ],
  },
  challenge: {
    icon: 'dice', title: 'Take the Challenge', lead: 'Get a random commander and theme, then build the deck.',
    rows: [
      { icon: 'dice', text: 'Don\'t like the match? Tap the Both button to spin a new one.' },
      { icon: 'flag', text: 'You can respin one wheel or drag it to your pick, but you\'ll get a Cheater stamp.' },
    ],
  },
};
