import { tuning } from '../config/tuning';
import type { Card, Deck, DeckAction, DeckVision, Settings, SwipeDir } from '../data/types';
import { cached } from '../data/cards';
import { featuresOf, steeringFeatures } from './roles';
import { isMechanic, learn } from './score';
import { gradeCard, blameFor, themeShare, nextBars, type Grades } from './quality';
import { cardThemes, isVisionTheme } from './direction';
import { missesShared } from './contrast';
import { noteReject, notePick } from './rejected';

const ORDER = ['otag', 'theme', 'sub', 'kw'];

/**
 * A card's lead themes for starring in the deck vision: its defining themes first, then
 * theme-mapped tags. Only real themes: a mana rock you love doesn't make "Mana Rock" a theme.
 */
export function starFeatures(card: Card): string[] {
  const lead = cardThemes(card).filter(isVisionTheme);
  const rest = steeringFeatures(card)
    .filter((f) => isMechanic(f) && isVisionTheme(f))
    .sort((a, b) => ORDER.indexOf(a.split(':')[0]) - ORDER.indexOf(b.split(':')[0]));
  return [...new Set([...lead, ...rest])].slice(0, tuning.direction.superLikeFeatures);
}

/** The vision after marking a card a perfect fit: its mechanics become starred themes. */
export function starVision(v: DeckVision | undefined, card: Card): DeckVision {
  const base = v || { picks: [], features: [] };
  const mech = starFeatures(card);
  return {
    ...base,
    picks: base.picks.includes(card.name) ? base.picks : [...base.picks, card.name],
    perfect: [...new Set([...(base.perfect || []), card.name])],
    features: [...new Set([...base.features, ...mech])],
    starred: [...new Set([...(base.starred || []), ...mech])],
    offThemes: base.offThemes?.filter((f) => !mech.includes(f)),
  };
}

/** Is this card one of your star picks (definitely yes, ★ perfect fit, 🎯)? */
export const isStarPick = (deck: Deck, name: string) => !!deck.vision?.perfect?.includes(name);

/**
 * Takes the star off a card: it stops being a perfect fit, and the themes only it was starring lose their extra weight.
 * It stays a vision pick (its themes still count normally).
 */
export function unstarVision(v: DeckVision | undefined, name: string): DeckVision | undefined {
  if (!v?.perfect?.includes(name)) return v;
  const perfect = v.perfect.filter((n) => n !== name);
  const card = cached(name);
  const still = new Set(perfect.flatMap((n) => { const c = cached(n); return c ? starFeatures(c) : []; }));
  const drop = new Set((card ? starFeatures(card) : []).filter((f) => !still.has(f)));
  return { ...v, perfect, starred: (v.starred || []).filter((f) => !drop.has(f)) };
}

/** Learning signal for a swipe ("strong" = definitely yes / definitely not). */
export function swipeSignal(dir: SwipeDir, strong = false): number {
  const L = tuning.learning;
  if (strong && dir === 'right') return L.strongYes;
  if (strong && dir === 'left') return L.strongNo;
  return { right: L.right, left: L.left, up: L.maybe }[dir];
}

/**
 * A swipe's effect on the deck and your cross-deck taste (pure; the store and the eval harness share it).
 * `strong` right = definitely yes: adds it and stars its mechanics like a 🎯 perfect fit.
 * `strong` left = definitely not: blacklisted for this deck at once, and its mechanics pushed down hard.
 */
export function swipeDeck(d: Deck, settings: Settings, name: string, dir: SwipeDir, strong = false, grades?: Grades, branch = false): { deck: Deck; settings: Settings } {
  const card = cached(name);
  strong = strong && dir !== 'up';
  const features = card ? featuresOf(card) : [];
  // A no is blamed on the card's weaker grade: a weak card on your theme makes the app pickier about that
  // theme (its Quality bar goes up) instead of teaching it you like the theme less (tuning.quality.learning).
  // A no while branching off is about that ask only: it rests the card and teaches nothing.
  const quiet = branch && dir === 'left';
  const g = !quiet && card && !card.isLand && tuning.quality.on ? grades ?? gradeCard(card, undefined, d) : undefined;
  // Unless it matched part of what your recent picks share but missed another part (an {X} card that isn't a Hydra):
  // then it's about what the card is, not how good it is.
  const blame = g && dir === 'left' ? (card && missesShared(d, card) ? 'fit' : blameFor(g)) : undefined;
  const learnScale = quiet ? 0 : blame ? themeShare(blame) : 1;
  const r = quiet ? { deck: d.affinity, global: settings.globalAffinity } : learn(d.affinity, settings.globalAffinity, features, swipeSignal(dir, strong) * learnScale);
  const bars = g ? nextBars(d, g, dir, strong, blame) : undefined;
  const prevSkip = d.skips?.[name] ?? (d.skipped.includes(name) ? { n: 1, at: 0 } : undefined);
  const action: DeckAction = { kind: 'swipe', name, dir, features, prevSkip, ...(strong ? { strong } : {}), ...(branch ? { branch } : {}),
    ...(blame ? { blame } : {}), ...(learnScale !== 1 ? { learnScale } : {}), ...(bars ? { prevBars: d.qualityBars || {} } : {}) };
  const nextSettings = { ...settings, globalAffinity: r.global };
  if (dir === 'right') nextSettings.pickCounts = { ...settings.pickCounts, [name]: (settings.pickCounts[name] || 0) + 1 };
  // Cross-deck record of cards you keep saying no to (engine/rejected.ts); a later pick wins some of it back.
  const rejected = quiet ? settings.rejected : dir === 'left' ? noteReject(settings.rejected, name, d.id) : dir === 'right' ? notePick(settings.rejected, name) : settings.rejected;
  if (rejected !== settings.rejected) { action.prevReject = settings.rejected?.[name] ?? null; nextSettings.rejected = rejected; }
  const cards = [...d.cards];
  // A Maybe card brought back near the end: right adds it, Maybe and left keep it in the pile
  // (Matt 2026-12-24: the pile is a record of what you considered; only the Deck tab removes from it).
  const onMain = cards.some((c) => c.name === name && c.board === 'main');
  const mi = onMain ? -1 : cards.findIndex((c) => c.name === name && c.board === 'maybe');
  if (mi >= 0 && action.kind === 'swipe') {
    action.fromMaybe = true;
    action.maybeBefore = cards[mi];
    if (dir === 'left') cards[mi] = { ...cards[mi], passed: true };
  }
  const swipeCount = (d.swipeCount ?? 0) + 1;
  // A second skip blacklists; "definitely not" goes straight there.
  const skipN = strong ? Math.max(2, (prevSkip?.n ?? 0) + 1) : (prevSkip?.n ?? 0) + 1;
  const skips = dir === 'left' ? { ...(d.skips || {}), [name]: { n: skipN, at: swipeCount } } : d.skips;
  if (dir !== 'left') {
    const existing = cards.findIndex((c) => c.name === name);
    if (existing >= 0) cards.splice(existing, 1);
    cards.push({ name, qty: 1, board: dir === 'right' ? 'main' : 'maybe', addedBy: 'swipe' });
  }
  let vision = d.vision;
  if (strong && dir === 'right' && card) {
    if (action.kind === 'swipe') action.prevVision = d.vision;
    vision = starVision(d.vision, card);
  }
  const skipped = dir === 'left' && !d.skipped.includes(name) ? [...d.skipped, name] : d.skipped;
  return { deck: { ...d, cards, vision, affinity: r.deck, skipped, skips, swipeCount, ...(bars ? { qualityBars: bars } : {}), history: [...d.history, action].slice(-200) }, settings: nextSettings };
}
