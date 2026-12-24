/**
 * Goldfish playtester (Deck tab > More > Playtest): a pure game state with zones, London mulligan,
 * turns, tapping, life, commander tax, tokens and counters. The UI (ui/Playtest.tsx) only calls these functions.
 */

export type Zone = 'library' | 'hand' | 'battlefield' | 'graveyard' | 'exile' | 'command';
export const ZONE_LABEL: Record<Zone, string> = {
  library: 'Library', hand: 'Hand', battlefield: 'Battlefield', graveyard: 'Graveyard', exile: 'Exile', command: 'Command Zone',
};

export interface PtCard {
  uid: number;
  name: string;
  zone: Zone;
  tapped?: boolean;
  commander?: boolean;
  /** Newly drawn this turn (highlighted in hand). */
  fresh?: boolean;
  /** Played as its back face (a spell // land card played as the land). */
  back?: boolean;
  /** A token: it stops existing when it leaves the battlefield. */
  token?: boolean;
  /** Which token it is (data/tokens.ts). Left out on a copy of a card, which looks like that card. */
  tokenId?: string;
  /** +1/+1 counters; below zero they're -1/-1 counters (the two cancel out, rule 704.5q). */
  plus?: number;
  /** Loyalty, charge, lore and any other kind. */
  counters?: number;
}

export interface PtState {
  /** Library order: first = top. */
  cards: PtCard[];
  turn: number; // 0 = still choosing a hand
  life: number;
  mulligans: number;
  /** Cards still to put on the bottom after a mulligan (London: one per mulligan). */
  toBottom: number;
  /** Times each commander went back to the command zone: +2 mana each cast. */
  tax: Record<string, number>;
  log: string[];
}

export const START_LIFE = 40;

export function shuffle<T>(a: T[], rand: () => number = Math.random): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

export const inZone = (s: PtState, z: Zone) => s.cards.filter((c) => c.zone === z);

/** A fresh game: commanders in the command zone, the rest shuffled, seven drawn. */
export function newGame(pool: string[], commanders: string[], rand: () => number = Math.random): PtState {
  let uid = 0;
  const cmd: PtCard[] = commanders.map((name) => ({ uid: uid++, name, zone: 'command', commander: true }));
  const lib: PtCard[] = shuffle(pool, rand).map((name) => ({ uid: uid++, name, zone: 'library' }));
  const s: PtState = { cards: [...cmd, ...lib], turn: 0, life: START_LIFE, mulligans: 0, toBottom: 0, tax: {}, log: [] };
  return draw(s, 7, false);
}

/** Draw n from the top. `mark` highlights them as new in hand. */
export function draw(s: PtState, n = 1, mark = true): PtState {
  const lib = inZone(s, 'library').slice(0, n);
  if (!lib.length) return s;
  const ids = new Set(lib.map((c) => c.uid));
  // Drawn cards go to the end of the list so the hand reads in draw order.
  const rest = s.cards.filter((c) => !ids.has(c.uid));
  const drawn = lib.map((c) => ({ ...c, zone: 'hand' as const, fresh: mark }));
  return { ...s, cards: [...rest, ...drawn] };
}

/** London mulligan: shuffle the hand back, draw seven, then bottom one card per mulligan, the first one free (multiplayer rule 103.5c). */
export function mulligan(s: PtState, rand: () => number = Math.random): PtState {
  if (s.turn > 0) return s;
  const back = s.cards.map((c) => (c.zone === 'hand' ? { ...c, zone: 'library' as const, fresh: false } : c));
  const lib = shuffle(back.filter((c) => c.zone === 'library'), rand);
  const others = back.filter((c) => c.zone !== 'library');
  const m = Math.min(6, s.mulligans + 1);
  return { ...draw({ ...s, cards: [...others, ...lib] }, 7, false), mulligans: m, toBottom: Math.max(0, m - 1) };
}

/** Keep the hand: the picked cards go to the bottom (as many as mulligans taken), and turn 1 starts with its draw
 *  (in multiplayer nobody skips the first draw, rule 103.8c). */
export function keep(s: PtState, bottom: number[] = []): PtState {
  if (s.turn > 0 || bottom.length !== s.toBottom) return s;
  let out = s;
  for (const uid of bottom) out = move(out, uid, 'library', 'bottom');
  return draw({ ...out, turn: 1, toBottom: 0, log: [`Kept ${7 - s.toBottom}`] });
}

/** Move a card. Library moves go to the top unless `bottom`. A commander sent home raises its tax. */
export function move(s: PtState, uid: number, to: Zone, where: 'top' | 'bottom' = 'top'): PtState {
  const c = s.cards.find((x) => x.uid === uid);
  if (!c) return s;
  const rest = s.cards.filter((x) => x.uid !== uid);
  if (c.token && to !== 'battlefield') return { ...s, cards: rest };
  const moved: PtCard = { ...c, zone: to, tapped: false, fresh: false, back: false, plus: 0, counters: 0 };
  let cards: PtCard[];
  if (to === 'library') {
    const firstLib = rest.findIndex((x) => x.zone === 'library');
    if (where === 'top' && firstLib >= 0) cards = [...rest.slice(0, firstLib), moved, ...rest.slice(firstLib)];
    else cards = [...rest, moved];
    if (where === 'top' && firstLib < 0) cards = [...rest, moved];
  } else cards = [...rest, moved];
  const tax = c.commander && to === 'command' && c.zone !== 'command' ? { ...s.tax, [c.name]: (s.tax[c.name] || 0) + 1 } : s.tax;
  return { ...s, cards, tax };
}

/** Where a card goes when played: instants and sorceries resolve to the graveyard, everything else stays. */
export const playZone = (typeLine = ''): Zone => (/\b(Instant|Sorcery)\b/.test(typeLine.split(' // ')[0]) ? 'graveyard' : 'battlefield');

/** Play a card from anywhere. `asLand` plays a spell // land card as its land side; `counters` is the loyalty or defense it enters with. */
export function play(s: PtState, uid: number, typeLine = '', asLand = false, counters = 0): PtState {
  const out = move(s, uid, asLand ? 'battlefield' : playZone(typeLine));
  if (!asLand && !counters) return out;
  return { ...out, cards: out.cards.map((c) => (c.uid === uid && c.zone === 'battlefield' ? { ...c, back: asLand, counters: asLand ? 0 : counters } : c)) };
}

/** Commander tax in mana for the next cast. */
export const taxOf = (s: PtState, name: string) => 2 * (s.tax[name] || 0);

export function toggleTap(s: PtState, uid: number): PtState {
  return { ...s, cards: s.cards.map((c) => (c.uid === uid && c.zone === 'battlefield' ? { ...c, tapped: !c.tapped } : c)) };
}

export const untapAll = (s: PtState): PtState => ({ ...s, cards: s.cards.map((c) => (c.tapped ? { ...c, tapped: false } : c)) });

/** Next turn: untap, then draw a card. */
export function nextTurn(s: PtState): PtState {
  if (s.turn < 1) return s;
  const cleared = { ...untapAll(s), cards: untapAll(s).cards.map((c) => (c.fresh ? { ...c, fresh: false } : c)), turn: s.turn + 1 };
  return draw(cleared, 1);
}

export function shuffleLibrary(s: PtState, rand: () => number = Math.random): PtState {
  const lib = shuffle(inZone(s, 'library'), rand);
  return { ...s, cards: [...s.cards.filter((c) => c.zone !== 'library'), ...lib] };
}

export const setLife = (s: PtState, life: number): PtState => ({ ...s, life: Math.max(-99, Math.min(999, life)) });

/* ---------- tokens and counters ---------- */

/** Put n tokens on the battlefield: one the deck makes (`tokenId`), or a copy of a card (just its name). */
export function addTokens(s: PtState, of: { name: string; tokenId?: string; back?: boolean }, n = 1, counters = 0): PtState {
  const from = Math.max(-1, ...s.cards.map((c) => c.uid)) + 1;
  const made: PtCard[] = Array.from({ length: n }, (_, i) => ({
    uid: from + i, name: of.name, tokenId: of.tokenId, back: of.back, zone: 'battlefield' as const, token: true, counters,
  }));
  return { ...s, cards: [...s.cards, ...made] };
}

/** Add or take counters on these permanents. Other counters stop at zero; +1/+1 goes on into -1/-1. */
export function addCounters(s: PtState, uids: number[], kind: 'plus' | 'counters', by: number): PtState {
  const ids = new Set(uids);
  let changed = false;
  const cards = s.cards.map((c) => {
    if (!ids.has(c.uid) || c.zone !== 'battlefield') return c;
    const was = c[kind] ?? 0;
    const next = kind === 'plus' ? was + by : Math.max(0, was + by);
    if (next === was) return c;
    changed = true;
    return { ...c, [kind]: next };
  });
  return changed ? { ...s, cards } : s;
}

/** Tap or untap several at once. */
export function tapAll(s: PtState, uids: number[], tapped: boolean): PtState {
  const ids = new Set(uids);
  return { ...s, cards: s.cards.map((c) => (ids.has(c.uid) && c.zone === 'battlefield' ? { ...c, tapped } : c)) };
}

/** Take tokens off the table (they died, or were spent). */
export const removeTokens = (s: PtState, uids: number[]): PtState => ({ ...s, cards: s.cards.filter((c) => !(c.token && uids.includes(c.uid))) });

/** Permanents as piles: tokens that are alike in every way (same token, tapped, counters) share one, everything else stands alone. */
export function stacks(cards: PtCard[]): PtCard[][] {
  const out = new Map<string, PtCard[]>();
  for (const c of cards) {
    const key = c.token ? [c.tokenId ?? c.name, !!c.back, !!c.tapped, c.plus ?? 0, c.counters ?? 0].join('|') : `#${c.uid}`;
    const had = out.get(key);
    if (had) had.push(c); else out.set(key, [c]);
  }
  return [...out.values()];
}
