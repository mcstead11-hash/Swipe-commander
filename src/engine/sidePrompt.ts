import type { Deck } from '../data/types';
import { chipKey } from './score';
import { declinePrompt } from './steer';

/**
 * Your answer to "You keep picking X": the deck fields it changes. Only Add to Goal ('yes') touches the vision
 * (adds X to the goal, turns its chip back on). ✕ ('no') and letting it time out ('timeout') leave every theme as
 * it was: they only count as a decline, and ✕ also stops X getting the every-4th side slot.
 */
export function answerPrompt(deck: Deck, f: string, answer: 'yes' | 'no' | 'timeout'): Partial<Deck> {
  const others = (deck.dismissedThemes || []).filter((x) => x !== f);
  if (answer === 'yes') {
    const v = deck.vision || { picks: [], features: [] };
    return { vision: { ...v, goalFeatures: [...new Set([...(v.goalFeatures || []), f])], offThemes: v.offThemes?.filter((x) => chipKey(x) !== chipKey(f)) }, dismissedThemes: others };
  }
  return { themePrompts: declinePrompt(deck, f), ...(answer === 'no' ? { dismissedThemes: [...others, f] } : {}) };
}
