import { tuning } from '../config/tuning';
import type { Deck, DeckAction, Settings, SwipeDir } from '../data/types';
import { cached } from '../data/cards';
import { featuresOf } from './roles';
import { learn } from './score';

/** A swipe's effect on the deck and your cross-deck taste (pure; the store and the eval harness share it). */
export function swipeDeck(d: Deck, settings: Settings, name: string, dir: SwipeDir): { deck: Deck; settings: Settings } {
  const card = cached(name);
  const features = card ? featuresOf(card) : [];
  const sig = { right: tuning.learning.right, left: tuning.learning.left, up: tuning.learning.maybe }[dir];
  const r = learn(d.affinity, settings.globalAffinity, features, sig);
  const prevSkip = d.skips?.[name] ?? (d.skipped.includes(name) ? { n: 1, at: 0 } : undefined);
  const action: DeckAction = { kind: 'swipe', name, dir, features, prevSkip };
  const nextSettings = { ...settings, globalAffinity: r.global };
  if (dir === 'right') nextSettings.pickCounts = { ...settings.pickCounts, [name]: (settings.pickCounts[name] || 0) + 1 };
  const cards = [...d.cards];
  const swipeCount = (d.swipeCount ?? 0) + 1;
  const skips = dir === 'left' ? { ...(d.skips || {}), [name]: { n: (prevSkip?.n ?? 0) + 1, at: swipeCount } } : d.skips;
  if (dir !== 'left') {
    const existing = cards.findIndex((c) => c.name === name);
    if (existing >= 0) cards.splice(existing, 1);
    cards.push({ name, qty: 1, board: dir === 'right' ? 'main' : 'maybe', addedBy: 'swipe' });
  }
  const skipped = dir === 'left' && !d.skipped.includes(name) ? [...d.skipped, name] : d.skipped;
  return { deck: { ...d, cards, affinity: r.deck, skipped, skips, swipeCount, history: [...d.history, action].slice(-200) }, settings: nextSettings };
}
