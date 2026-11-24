import type { CardSource, Candidate, SourceContext } from './types';

/** Your own favorite decks and your picks in other decks. */
export const userDecksSource: CardSource = {
  id: 'userDecks',
  label: 'Your decks',
  async gather(ctx: SourceContext) {
    const out = new Map<string, Candidate>();
    for (const [name, share] of Object.entries(ctx.baseline.cardFrequency)) {
      out.set(name, {
        name,
        signals: { 'userDecks.frequency': share },
        reasons: [`In ${Math.round(share * ctx.baseline.deckCount)} of your ${ctx.baseline.deckCount} favorite decks`],
      });
    }
    for (const [name, n] of Object.entries(ctx.settings.pickCounts)) {
      const cand = out.get(name) || { name, signals: {}, reasons: [] };
      cand.signals['history.picked'] = Math.min(1, n / 3);
      cand.reasons.push(`You picked it in ${n} other deck${n > 1 ? 's' : ''}`);
      out.set(name, cand);
    }
    return [...out.values()];
  },
};
