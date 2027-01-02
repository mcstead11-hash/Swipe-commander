import { colorQuery, deckFits } from '../engine/rulebreaker';
import { setWaiting } from '../engine/autoPublish';
import { formatQuery, isPauper, legalInPauper } from '../engine/pauper';
import { cleanVision, isVisionTheme } from '../engine/direction';
import { create } from 'zustand';
import { tuning } from '../config/tuning';
import { BRACKET_RULES } from '../engine/bracketWhy';
import { recordVersion, cardsAt } from '../engine/versions';
import { lastLogged } from '../engine/gameLog';
import { refreshPicks } from '../data/printSearch';
import type { Printing } from '../data/types';
import type { Baseline, Card, CardPackage, Color, Deck, DeckAction, DeckCard, FavoriteDeck, Settings, SwipeDir, AddSource, DeckConcept, Board } from '../data/types';
import { carrySaved } from '../engine/lists';
import { startedFrom } from '../engine/listFeed';
import { getCards, cached, norm, search, refreshLowPrices, needPauperLegality, refreshPdhPrints } from '../data/cards';
import { setCurrency, currency, hasBudget, isBasicLand, priceOf } from '../engine/budget';
import { kvGet, kvSet, requestPersistence } from '../data/cache';
import { scryfallFailures, type FetchOpts } from '../data/http';
import { earlyCards } from '../engine/fastStart';
import { sources } from '../sources';
import type { Candidate, Narrow, SourceContext } from '../sources/types';
import { findCombos, type ComboResult } from '../sources/spellbook';
import { comboPieces } from '../engine/combos';
import { computeBaseline, BASELINE_VERSION } from '../engine/baseline';
import { featuresOf, otagsOf, quickRoles, rolesOf } from '../engine/roles';
import { excluded, learn } from '../engine/score';
import { deckStats } from '../engine/stats';
import { hasType } from '../engine/analytics';
import { swipeDeck, swipeSignal, starVision, unstarVision } from '../engine/swipe';
import { adminOn, addEntry, describeSwipe } from '../engine/steerLog';
import { gradeCard, peerIndexNow } from '../engine/quality';
import { applyAdds } from '../engine/finish';
import { lookupOtags, tagPool, membersOf } from '../engine/otags';
import { bumpOtagVersion, momentum } from '../engine/steer';
import { gather as gatherGoal } from '../sources/goal';
import { gather as gatherConcept } from '../sources/concept';
import { notePick, restoreReject } from '../engine/rejected';
import { cutFrom, listOver } from '../engine/cut';
import { identityOf, undoCommanders, withCommanders } from '../engine/commander';
import { applyBulk, undoBulk, type BulkOp, type CardRef } from '../engine/bulk';
import { autoCutBasic, restoreBasic, basicCutNote } from '../engine/basicCut';
import { logEvent, deckCount } from '../engine/events';
import { reportError, cleanMessage } from '../engine/errorLog';

import { maxCopies } from '../engine/copies';
import { placeCards, type Placed } from '../engine/freeSwipe';
const uid = () => Math.random().toString(36).slice(2, 10);

interface Persisted {
  decks: Deck[];
  favorites: FavoriteDeck[];
  packages: CardPackage[];
  baseline: Baseline;
  settings: Settings;
  currentDeckId?: string;
}

interface Session {
  pool: Map<string, Candidate>;
  poolCards: Card[];
  landCards: Card[];
  poolVersion: number;
  page: number;
  loading: string; // status text while loading, '' when idle
  loadProgress: number; // 0..1, how far the current load has really got (drives the loader's progress bar)
  /** The commander page's cards are in the pool: signpost round 1 can start while the rest still loads (Matt 2026-12-14). */
  signpostsReady: boolean;
  deckReady: boolean; // play data for the deck's own cards is in, so Cut mode can judge them (the pool may still be loading)
  signpostProgress: number; // 0..1, real progress toward signpostsReady (drives the Deck Direction loader)
  loadWarning: boolean; // some card sources failed while opening this deck (offer a retry)
  failedSources: string[]; // ids of the sources (or 'scryfall') that failed, for naming the site in the note (engine/outage.ts)
  /** Quiet note after a basic was auto-cut for a new nonbasic land ("Swapped out a Swamp…"); at = when. */
  landNote?: { text: string; at: number };
  combos: ComboResult;
  identity: Color[];
  upgradeDismissed: Set<string>;
}

interface Actions {
  hydrate(): Promise<void>;
  createDeck(d: Partial<Deck> & { commanders: string[] }): Deck;
  deleteDeck(id: string): void;
  /** Decks deleted since the app opened, newest last, so Home can offer Undo. Never saved. */
  deletedNow: { deck: Deck; index: number }[];
  /** Undo a delete: the deck comes back as it was, on every device, and to Browse if it was there. */
  undeleteDeck(id: string): void;
  /** Stop offering Undo. */
  forgetDeleted(): void;
  openDeck(id?: string): Promise<void>;
  updateDeck(patch: Partial<Deck>, deckId?: string): void; // deckId left out = the open deck
  /** Give the open deck new commander(s) and reload its suggestions (engine/commander.ts). Returns its undo. */
  changeCommanders(next: Card[]): () => void;
  /** Put the deck's cards back to how they were right after version `index` (engine/versions.ts). */
  restoreVersion(index: number): void;
  /** `strong`: definitely yes (right) / definitely not (left). */
  /** copies: how many to add on a right swipe (many-copies cards like Relentless Rats); one undo step takes them all back. */
  /** branch: swiped while branching off a card (engine/branch.ts). */
  swipe(name: string, dir: SwipeDir, strong?: boolean, copies?: number, branch?: boolean): void;
  /** Put these cards in the open deck's pool, so the main feed can show them. */
  keepCards(names: string[]): Promise<void>;
  /** Home and Overview's new-card sheet: a swipe on a card for any deck, open or not. It never takes a card out, even
   *  past 100 (you choose the cuts after). Returns its undo (call newest first). */
  decideNew(deckId: string, name: string, dir: SwipeDir, strong?: boolean): () => void;
  addCard(name: string, by: AddSource, board?: Board, opts?: { quiet?: boolean }): Promise<void>;
  /** Free Swipe's Send to Deck: put cards in any deck (open or not), main board or Maybe pile (engine/freeSwipe.ts placeCards). */
  sendCards(deckId: string, names: string[], board: Board): Promise<Placed>;
  /** Free Swipe undo: takes a card that sendCards just put in a deck back out (any deck, not just the open one). */
  takeBack(deckId: string, name: string, board: Board): void;
  /** Takes every copy off the given board (default: the deck, else the Maybe Deck). */
  removeCard(name: string, board?: Board): void;
  /** Adds or takes copies (basics, Relentless Rats, Seven Dwarves…), kept within the card's legal count; 0 removes it. */
  changeCount(name: string, delta: number, board?: Board): void;
  setQty(name: string, qty: number): void;
  moveBoard(name: string, board: Board, from?: Board): void;
  /** Sets a card's own tags (first = its category). Not on the undo list: tags are just labels. */
  setTags(name: string, board: Board, tags: string[]): void;
  /** The printing to show and price for a card in this deck (null = default picture, cheapest price). Not on the undo list. */
  setPrinting(name: string, printing: Printing | null): void;
  /** Tag, move or remove several cards as one undo step. */
  bulkEdit(cards: CardRef[], op: BulkOp): void;
  /** Cut mode: cut a card to the Maybe Deck (one copy of a basic is removed), or keep it for this round. Undo reverses both. */
  cutCard(name: string): void;
  keepCard(name: string, refine?: boolean): void;
  /** Playtest: flag a card to look at first in Refine, or take the flag off. */
  flagCard(name: string): void;
  /** Takes the ★ off a star pick (no longer a perfect fit). */
  unstar(name: string): void;
  swapCard(outName: string, inName: string): void;
  /** Takes back one swap, even when other changes came after it. */
  undoSwap(outName: string, inName: string): void;
  undo(): void;
  acceptUpgrade(cut: string, add: string): void;
  rejectUpgrade(cut: string, add: string): void;
  /** More candidates for the feed; with a card type, only cards of that type (Stats > Card Types).
   *  Resolves to how many new cards of that type the feed can show (0 = none left, or Scryfall didn't answer). */
  loadMore(narrow?: Narrow): Promise<number>;
  refreshCombos(): Promise<void>;
  addFavorite(f: Omit<FavoriteDeck, 'id'>): Promise<void>;
  removeFavorite(id: string): Promise<void>;
  updateSettings(patch: Partial<Settings>): void;
  replaceAll(p: Partial<Persisted>): void;
  /** `list`: a loose list (engine/lists.ts) instead of a package. The newest change goes first. */
  savePackage(p: { id?: string; name: string; cards: string[]; list?: boolean }): void;
  deletePackage(id: string): void;
  applyPackage(pkgName: string, names: string[]): Promise<void>;
  applyFinish(adds: { name: string; qty: number }[], cuts?: string[]): void;
  superLike(name: string, addToDeck: boolean): Promise<void>;
  /** Pull the deck goal's own cards (Scryfall searches per goal mechanic) into the pool now. */
  /** `onProgress` (0..1) moves forward as each goal search and the final card fetch finish. */
  loadGoalCards(features: string[], onProgress?: (p: number) => void): Promise<void>;
  /** Bracket 1: pull cards for the deck's concept (and its rules) into the pool now. */
  loadConceptCards(concept: DeckConcept): Promise<void>;
}

export type Store = Persisted & Session & Actions;

const emptyBaseline: Baseline = { deckCount: 0, roles: {}, curve: [...tuning.defaults.curve], lands: tuning.defaults.lands, cardFrequency: {} };
const defaultSettings: Settings = { collectionOn: false, collection: [], globalAffinity: {}, pickCounts: {} };

let saveTimer: ReturnType<typeof setTimeout> | undefined;
/** Write any pending save right away (before a reload, or when the app goes to the background). */
export let flushSave: () => Promise<void> = () => Promise.resolve();
let comboTimer: ReturnType<typeof setTimeout> | undefined;
/** Bumped by every openDeck: work started for an earlier open checks it and drops its results. */
let loadGen = 0;
/** How many pages each card-type feed has pulled, for the pool of load `gen`. */
let narrowPages = { gen: 0, pages: new Map<string, number>() };
let loadWatchdog: ReturnType<typeof setTimeout> | undefined;
const pulledTags = new Set<string>(); // otags whose cards were pulled into this deck's pool

export const useStore = create<Store>((set, get) => {
  const deck = () => get().decks.find((d) => d.id === get().currentDeckId);

  const saveNow = () => {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    const { decks, favorites, packages, baseline, settings, currentDeckId } = get();
    return kvSet('app', 'state', { decks, favorites, packages, baseline, settings, currentDeckId });
  };
  const persist = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 300);
  };
  flushSave = () => (saveTimer !== undefined ? saveNow() : Promise.resolve());

  /** touch=false keeps updatedAt (Home sorts by it), for bookkeeping that isn't a real edit. */
  const mutateDeck = (fn: (d: Deck) => Deck, touch = true, id?: string) => {
    const cur = id ? get().decks.find((d) => d.id === id) : deck();
    if (!cur) return;
    let changed = fn(cur);
    if (changed.cards !== cur.cards && changed.versions === cur.versions) { // fn didn't log it itself (restore does)
      const versions = recordVersion(cur.versions, cur.cards, changed.cards, undefined, undefined, undefined, lastLogged(cur.games));
      if (versions !== cur.versions) changed = { ...changed, versions };
    }
    const next = touch ? { ...changed, updatedAt: Date.now() } : changed;
    set({ decks: get().decks.map((d) => (d.id === cur.id ? next : d)) });
    persist();
    // Every way of filling a deck passes through here (basics and bulk edits too), so the moment it reaches 100 is logged once.
    if (deckCount(cur) < 100 && deckCount(next) >= 100) logEvent('deck_full', next);
    if (cur.id !== get().currentDeckId) return;
    clearTimeout(comboTimer);
    comboTimer = setTimeout(() => get().refreshCombos(), 1500);
  };

  /** Scryfall otags arrive a moment later; for a perfect-fit card they become the lead (starred) themes. */
  const starOtags = (card: Card) => {
    lookupOtags(card).then((tags) => {
      const cur = deck();
      if (!cur?.vision || !tags.length || !cur.vision.perfect?.includes(card.name)) return;
      const tf = tags.map((t) => 'otag:' + t).filter(isVisionTheme); // only tags that are a real theme (not Mana Rock)
      if (!tf.length) return;
      const v2 = cur.vision;
      set({ decks: get().decks.map((x) => (x.id === cur.id ? { ...x, vision: { ...v2, features: [...new Set([...tf, ...v2.features])], starred: [...new Set([...tf, ...(v2.starred || [])])] } } : x)) });
      persist();
      get().refreshCombos(); // re-runs sources, including the 🎯 otag searches
    }).catch(() => undefined);
  };

  const applyLearning = (features: string[], signal: number) => {
    const d = deck()!;
    const s = get().settings;
    const r = learn(d.affinity, s.globalAffinity, features, signal);
    return { affinity: r.deck, global: r.global };
  };

  const sourceCtx = (): SourceContext | null => {
    const d = deck();
    if (!d) return null;
    const commanders = d.commanders.map((n) => cached(n)).filter(Boolean) as Card[];
    return {
      deck: d, commanders, identity: get().identity, baseline: get().baseline, settings: get().settings,
      favorites: get().favorites,
    };
  };

  /** Price every card at its cheapest paper printing (in the background, deck first), then re-rank if any changed. */
  const lowPrices = (d: Deck, only?: string[]) => {
    const price = (names: string[], opts?: FetchOpts) => refreshLowPrices(names, currency(), Date.now(), opts).then((changed) => {
      if (changed && get().currentDeckId === d.id) set({ poolVersion: get().poolVersion + 1 });
    }).catch(() => undefined);
    if (only) { void price(only); return; }
    // The deck's own cards first, shown as soon as they're in: waiting for the whole pool left the deck's total too high for minutes.
    void price([...d.commanders, ...d.cards.map((c) => c.name)], {})
      .then(() => price([...get().poolCards.map((c) => c.name), ...get().landCards.map((c) => c.name)]));
  };

  /** Show a loading step, unless the open that asked has been replaced (or the watchdog already gave up on the loader). */
  const step = (gen: number, label: string) => { if (gen === loadGen && get().loading) set({ loading: label }); };
  /** Move the progress bar forward (never back) for the load that owns the loader. */
  const progress = (gen: number, p: number) => { if (gen === loadGen && get().loading && p > get().loadProgress) set({ loadProgress: Math.min(1, p) }); };
  /** Run tasks in parallel, nudging the bar from `from` to `to` as each one settles. */
  const tracked = <T,>(gen: number, tasks: Promise<T>[], from: number, to: number) => {
    let done = 0;
    return Promise.all(tasks.map((t) => t.finally(() => progress(gen, from + ((to - from) * ++done) / tasks.length))));
  };

  const mergeCandidates = async (cands: Candidate[], gen = loadGen, fetchOpts: FetchOpts = {}) => {
    if (gen !== loadGen) return;
    const names = cands.map((c) => c.name);
    const db = await getCards(names, fetchOpts);
    // The deck was reopened (or another opened) while these cards were fetched: they belong to the old pool.
    if (gen !== loadGen) return;
    const on = deck();
    // A card with no price passes every budget cap, so a budget deck looks for one before offering it.
    const blank = on && hasBudget(on) && !isPauper(on) ? [...db.values()].filter((c) => priceOf(c) == null && !isBasicLand(c)) : [];
    if (blank.length) {
      await Promise.race([
        refreshLowPrices(blank.map((c) => c.name), currency(), Date.now(), fetchOpts).catch(() => 0),
        new Promise((r) => setTimeout(r, tuning.budget.priceWaitMs)),
      ]);
      if (gen !== loadGen) return;
    }
    const pool = new Map(get().pool);
    for (const c of cands) {
      const prev = pool.get(c.name);
      if (!prev) { pool.set(c.name, { ...c, signals: { ...c.signals }, reasons: [...c.reasons] }); continue; }
      for (const [k, v] of Object.entries(c.signals)) prev.signals[k] = Math.max(prev.signals[k] ?? -Infinity, v);
      for (const r of c.reasons) if (!prev.reasons.includes(r)) prev.reasons.push(r);
    }
    const have = new Set(get().poolCards.map((c) => c.name));
    const haveLands = new Set(get().landCards.map((c) => c.name));
    const ci = get().identity;
    const pauper = isPauper(deck());
    // Pauper Commander decks keep only cards printed at common in the pool (signposts, feeds, Finish all read it).
    const fresh = [...db.values()].filter((c) => deckFits(c, deck(), ci) && (!pauper || legalInPauper(c)));
    const poolCards = [...get().poolCards, ...fresh.filter((c) => !c.isLand && !have.has(c.name) && (have.add(c.name), true))];
    const landCards = [...get().landCards, ...fresh.filter((c) => c.isLand && !haveLands.has(c.name) && (haveLands.add(c.name), true))];
    set({ pool, poolCards, landCards, poolVersion: get().poolVersion + 1 });
    // Opening a deck prices its whole pool at the end; cards found later need their cheapest price too.
    if (on && !get().loading && fresh.length && !pauper) lowPrices(on, fresh.map((c) => c.name));
  };

  return {
    deletedNow: [],
    decks: [], favorites: [], packages: [], baseline: emptyBaseline, settings: defaultSettings,
    pool: new Map(), poolCards: [], landCards: [], poolVersion: 0, page: 0, loading: '', loadProgress: 0, signpostsReady: false, deckReady: false, signpostProgress: 0, loadWarning: false, failedSources: [],
    combos: { included: [], almost: [] }, identity: [], upgradeDismissed: new Set(),

    async hydrate() {
      void requestPersistence();
      const saved = await kvGet<Persisted>('app', 'state');
      if (saved) set({ ...saved, decks: (saved.decks || []).map((d) => (d.vision ? { ...d, vision: cleanVision(d.vision) } : d)), packages: saved.packages ?? [], settings: { ...defaultSettings, ...saved.settings }, baseline: saved.baseline || emptyBaseline });
      // Anyone who already has decks has started (Get Started is only for people who never have).
      { const st = get(); if (!st.settings.startedAt && st.decks.length) set({ settings: { ...st.settings, startedAt: Date.now() } }); }
      // Free Swipe's Saved pile is a list now: carry over what was in it.
      { const st = get(); if (st.settings.freeSaved) { set({ packages: carrySaved(st.packages, st.settings.freeSaved), settings: { ...st.settings, freeSaved: undefined } }); persist(); } }
      // Role counting has changed since this baseline was learned: relearn it quietly.
      if (get().favorites.length && get().baseline.version !== BASELINE_VERSION) {
        computeBaseline(get().favorites).then((baseline) => { set({ baseline }); persist(); }).catch(() => {});
      }
      // Warm the card cache for deck tiles on the home screen.
      getCards(get().decks.flatMap((d) => d.commanders)).then(() => set({ poolVersion: get().poolVersion + 1 }));
    },

    createDeck(partial) {
      const d: Deck = {
        id: uid(), name: partial.name || partial.commanders.join(' + '), commanders: partial.commanders,
        companion: partial.companion, bracket: partial.format === 'pauper' ? 3 : partial.bracket ?? 3, format: partial.format, budgetCard: partial.budgetCard, budgetDeck: partial.budgetDeck, budgetSkipCommander: partial.budgetSkipCommander, landTarget: partial.landTarget, ruleColor: partial.ruleColor,
        theme: partial.theme || '', cards: partial.cards || [], skipped: [], history: [], affinity: {},
        mode: partial.mode || 'build', upgradeGoal: partial.upgradeGoal, createdAt: Date.now(), updatedAt: Date.now(), bracketRules: BRACKET_RULES,
        spice: partial.spice ?? tuning.spice.default, comboMode: partial.comboMode, vision: partial.vision, challenge: partial.challenge, importedFrom: partial.importedFrom, forkedFrom: partial.forkedFrom, fromList: partial.fromList,
      };
      if (d.cards.length) d.versions = recordVersion(undefined, [], d.cards);
      const settings = get().settings;
      set({ decks: [d, ...get().decks], currentDeckId: d.id, ...(settings.startedAt ? {} : { settings: { ...settings, startedAt: Date.now() } }) });
      persist();
      logEvent('deck_created', d, { data: { goal: d.vision?.goal?.slice(0, 200), themes: d.vision?.features.slice(0, 8).join(','), challenge: !!d.challenge, budget: !!d.budgetDeck, imported: (d.cards.length > 0) } });
      return d;
    },

    changeCommanders(next) {
      const before = deck();
      if (!before || !next.length) return () => undefined;
      const after = withCommanders(before, next, get().poolCards);
      mutateDeck(() => after);
      set({ identity: identityOf(next) });
      void get().openDeck();
      return () => {
        mutateDeck((d) => undoCommanders(d, before, after), true, before.id);
        if (get().currentDeckId === before.id) void get().openDeck();
      };
    },

    restoreVersion(index) {
      const cur = deck();
      const v = cur?.versions?.[index];
      if (!cur || !v) return;
      const cards = cardsAt(cur, index).filter((c) => !cur.commanders.includes(c.name) || cur.cards.some((x) => x.name === c.name)); // it may lead the deck now
      const versions = recordVersion(cur.versions, cur.cards, cards, Date.now(), v.at);
      mutateDeck((d) => ({ ...d, cards, versions, cutKept: undefined, refineKept: undefined }));
    },

    deleteDeck(id) {
      const index = get().decks.findIndex((d) => d.id === id);
      const gone = get().decks[index];
      if (gone) set({ deletedNow: [...get().deletedNow, { deck: gone, index }] });
      logEvent('deck_deleted', gone);
      // A deleted deck leaves Browse too (now, or once the account server can be reached).
      if (gone?.shareId || gone?.published) void import('./account').then(async ({ useAccount }) => {
        const uid = useAccount.getState().user?.id;
        if (!uid || get().decks.some((d) => d.id === id)) return; // undone already
        setWaiting(id, { uid, what: 'unlist' });
        await (await import('../ui/autoPublish')).runWaiting();
      }).catch(() => undefined);
      // Remember the delete so a sync from another device doesn't bring the deck back.
      const deletedDecks = { ...(get().settings.deletedDecks || {}), [id]: Date.now() };
      set({ decks: get().decks.filter((d) => d.id !== id), currentDeckId: get().currentDeckId === id ? undefined : get().currentDeckId, settings: { ...get().settings, deletedDecks } });
      persist();
    },

    undeleteDeck(id) {
      const was = get().deletedNow.find((x) => x.deck.id === id);
      if (!was) return;
      const deletedNow = get().deletedNow.filter((x) => x !== was);
      if (get().decks.some((d) => d.id === id)) return set({ deletedNow }); // a sync already brought it back
      const { [id]: deletedAt = 0, ...deletedDecks } = get().settings.deletedDecks || {};
      // Newer than the delete, so other devices take the deck over the delete they may already have.
      const back = { ...was.deck, updatedAt: Math.max(Date.now(), deletedAt + 1) };
      const decks = [...get().decks];
      decks.splice(was.index, 0, back);
      set({ decks, deletedNow, settings: { ...get().settings, deletedDecks } });
      persist();
      if (back.shareId || back.published) void import('../ui/autoPublish').then((m) => m.relist(id)).catch(() => undefined);
    },

    forgetDeleted() { set({ deletedNow: [] }); },

    async openDeck(id) {
      if (id) set({ currentDeckId: id });
      const d = deck();
      if (!d) return;
      // Each open gets a number; an older open (or loadMore) still finishing never writes over this one.
      const gen = ++loadGen;
      const current = () => gen === loadGen && get().currentDeckId === d.id;
      const signpostStep = (p: number) => { if (current() && !get().signpostsReady && p > get().signpostProgress) set({ signpostProgress: p }); };
      // Another deck took over without reopening (new deck, deleted deck): don't leave its loader spinning.
      const abandon = () => { if (gen === loadGen) { clearTimeout(loadWatchdog); set({ loading: '' }); } };
      pulledTags.clear();
      const failedBefore = scryfallFailures;
      let sourceFailed = false;
      const failed = new Set<string>();
      set({ loadWarning: false, failedSources: [], pool: new Map(), poolCards: [], landCards: [], page: 0, loading: 'Loading your commander…', loadProgress: 0.04, signpostsReady: false, deckReady: false, signpostProgress: 0.04, combos: { included: [], almost: [] }, upgradeDismissed: new Set() });
      persist();
      // Safety net: if the card sites are crawling, stop showing the loader and offer Retry.
      // Whatever arrives later still lands in the feed.
      needPauperLegality(isPauper(d), d.commanders);
      clearTimeout(loadWatchdog);
      loadWatchdog = setTimeout(() => {
        if (!current() || !get().loading) return;
        reportError('stuck', `Deck open still loading after ${Math.round(tuning.network.loadTimeoutMs / 1000)}s`, { place: 'openDeck', data: { step: get().loading, progress: Math.round(get().loadProgress * 100), failed: [...failed].join(','), commander: d.commanders.join(' + ').slice(0, 200) } });
        set({ loading: '', loadWarning: true, failedSources: [...failed] });
      }, tuning.network.loadTimeoutMs);
      try {
        const names = [...d.commanders, ...(d.companion ? [d.companion] : []), ...d.cards.map((c) => c.name), ...(d.vision?.picks || [])];
        const db = await getCards(names);
        if (!current()) return abandon();
        progress(gen, 0.15);
        signpostStep(0.15);
        // Cards on the list the commander came from come up in the feed; look up any not saved yet, without holding it up.
        const listed = (startedFrom(d, get().packages)?.cards || []).filter((n) => !cached(n));
        if (listed.length) void getCards(listed).then(() => { if (current()) set({ poolVersion: get().poolVersion + 1 }); }).catch(() => undefined);
        const identity = [...new Set(d.commanders.flatMap((n) => db.get(norm(n))?.identity || []))] as Color[];
        set({ identity });
        const cutting = listOver(d) > 0;
        const ctx = sourceCtx()!;
        // Over 100, the first thing on screen is the deck's own cards (Cut mode). Judging them takes the commander page and
        // a first page of each role search, so those go first, and cutting starts as soon as both are in.
        const rolesAhead = cutting ? quickRoles(colorQuery(identity, d), formatQuery(d)) : undefined;
        const judge = async (found: Candidate[]) => {
          const own = new Set(d.cards.map((c) => c.name));
          await rolesAhead;
          await mergeCandidates(found.filter((c) => own.has(c.name)), gen, { urgent: true });
          if (current()) set({ deckReady: true });
        };
        // Lands don't depend on the card sources, so their searches start now and overlap the EDHREC wait.
        const landsAhead = (async () => {
          const found: Card[] = await search(`t:land -t:basic ${colorQuery(identity, d)} ${formatQuery(d)}`, 2).catch(() => []);
          // Spell // land cards (Witch Enchanter and friends): the spell sources search -t:land, which leaves them out.
          found.push(...(await search(`is:mdfc t:land ${colorQuery(identity, d)} ${formatQuery(d)}`, 1).catch(() => [])).filter((c) => c.isMdfcLand));
          return found;
        })();
        step(gen, 'Gathering suggestions…');
        const results = await tracked(gen,
          sources.map(async (s) => {
            try {
              const found = await s.gather(ctx);
              if (cutting && s.id === 'edhrec') void judge(found).catch(() => undefined);
              // Fast start: the commander page's best cards go in the pool right away (ahead of the other
              // searches), so the feed can show its first card while the rest of the pool keeps loading.
              // Then the rest of that page, also ahead of the role searches: once it's in, Deck Direction's first
              // round can start (it draws on synergy and themes, which is what this page has), not after the whole pool.
              if (s.id === 'edhrec') {
                signpostStep(0.35);
                if (found.length) {
                  // Both asked at once (the best 75 first in the queue), so their slow replies overlap.
                  const early = earlyCards(found);
                  const first = new Set(early.map((c) => c.name));
                  void Promise.all([
                    mergeCandidates(early, gen, { urgent: !cutting }).then(() => signpostStep(0.6)),
                    mergeCandidates(found.filter((c) => !first.has(c.name)), gen, { urgent: !cutting }),
                  ])
                    .then(() => {
                      if (!current()) return;
                      if (get().poolCards.length >= tuning.direction.earlyMinPool) set({ signpostsReady: true, signpostProgress: 1 });
                    })
                    .catch(() => undefined);
                }
              }
              return found;
            } catch (e) { console.warn('source failed', s.id, e); sourceFailed = true; failed.add(s.id); reportError('source', `${s.id}: ${cleanMessage(e)}`, { place: 'openDeck' }); return []; }
          }),
          0.15, 0.65,
        );
        if (!current()) return abandon();
        await mergeCandidates(results.flat(), gen);
        progress(gen, 0.78);
        step(gen, 'Loading lands…');
        const lands = await landsAhead;
        if (!current()) return abandon();
        progress(gen, 0.9);
        await mergeCandidates(lands.map((c) => ({ name: c.name, signals: { 'scryfall.popularity': c.edhrecRank ? Math.max(0, 1 - Math.log10(c.edhrecRank) / 4.5) : 0 }, reasons: [] })), gen);
        // Basics are always available in the lands section.
        await getCards(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Wastes']);
      } catch (e) {
        console.warn('deck load failed', e);
        reportError('error', e, { place: 'openDeck' });
        sourceFailed = true;
      } finally {
        if (gen === loadGen) clearTimeout(loadWatchdog);
      }
      if (!current()) return abandon();
      if (scryfallFailures > failedBefore) failed.add('scryfall');
      // Nothing at all came back: something failed even if no site said so. Offer Retry, never a silent empty feed.
      const empty = !get().poolCards.length && !get().landCards.length;
      if (empty) reportError('stuck', 'Deck opened with no cards to suggest', { place: 'openDeck', data: { failed: [...failed].join(','), commander: d.commanders.join(' + ').slice(0, 200) } });
      set({ loading: '', loadProgress: 1, signpostsReady: true, deckReady: true, signpostProgress: 1, loadWarning: sourceFailed || scryfallFailures > failedBefore || empty, failedSources: [...failed] });
      get().refreshCombos();
      // Pauper Commander: show the common printing of each card (uncommon for commanders), cheapest paper one first.
      // Those printings carry their own prices, so the general cheapest-printing pass is skipped (it would only
      // queue ahead of them). Commanders go first; the swipe stack looks up the cards it is about to show itself.
      if (isPauper(d)) {
        const bump = () => { if (current()) set({ poolVersion: get().poolVersion + 1 }); };
        refreshPdhPrints([], d.commanders, currency(), Date.now(), bump, {}).catch(() => undefined);
        const names = [...d.cards.map((c) => c.name), ...get().poolCards.map((c) => c.name), ...get().landCards.map((c) => c.name)].filter((n) => !d.commanders.includes(n));
        refreshPdhPrints(names, [], currency(), Date.now(), bump).catch(() => undefined);
      } else lowPrices(d);
      // Printings you chose keep their own prices fresh (not an edit, so the deck doesn't move up on Home).
      refreshPicks(d.printings).then((fresh) => {
        if (!fresh) return;
        mutateDeck((x) => {
          const printings = { ...x.printings };
          for (const [n, p] of Object.entries(fresh)) if (printings[n]?.id === p.id) printings[n] = p; // not one changed meanwhile
          return { ...x, printings };
        }, false, d.id);
      }).catch(() => undefined);
      // In the background: learn the pool's mechanic otags so steering sees mechanics, then re-rank.
      tagPool(colorQuery(get().identity, d), formatQuery(d)).then((did) => {
        if (did && current()) { bumpOtagVersion(); set({ poolVersion: get().poolVersion + 1 }); }
        if (scryfallFailures > failedBefore && current()) set({ loadWarning: true, failedSources: [...new Set([...get().failedSources, 'scryfall'])] });
      }).catch(() => undefined);
    },

    async loadGoalCards(features, onProgress) {
      const ctx = sourceCtx();
      if (!ctx) return;
      const gen = loadGen;
      // Searches are most of the wait; fetching the found cards is the last step.
      const share = tuning.goal.feed.searchShare;
      onProgress?.(0.04);
      const cands = await gatherGoal({ ...ctx, deck: { ...ctx.deck, vision: { picks: [], features: [], ...ctx.deck.vision, goalFeatures: features } } },
        (done, total) => onProgress?.(0.04 + (share - 0.04) * (done / total)), { urgent: true });
      // Ahead of the deck's background searches: the goal step's Next button waits on these.
      await mergeCandidates(cands, gen, { urgent: true });
      onProgress?.(1);
      bumpOtagVersion();
    },

    async loadConceptCards(concept) {
      const ctx = sourceCtx();
      if (!ctx) return;
      const gen = loadGen;
      await mergeCandidates(await gatherConcept({ ...ctx, deck: { ...ctx.deck, concept } }), gen);
    },

    updateDeck(patch, deckId) {
      // Remembering which card is on screen isn't an edit, so opening a deck doesn't bump it to the top of Home.
      const bookkeeping = Object.keys(patch).every((k) => k === 'pinned' || k === 'cutKept' || k === 'cardBracket' || k === 'bracketRules' || k === 'priceLog' || k === 'published' || k === 'shareId');
      mutateDeck((d) => ({ ...d, ...patch }), !bookkeeping, deckId);
    },

    decideNew(deckId, name, dir, strong = false) {
      const before = get().decks.find((x) => x.id === deckId);
      const card = cached(name);
      if (!before || !card) return () => undefined;
      const settingsBefore = get().settings;
      const r = swipeDeck(before, settingsBefore, name, dir, strong);
      set({ settings: r.settings });
      // You just said yes to this one, so the cut flow doesn't ask about it again (Go Through Again does).
      mutateDeck(() => (dir === 'right' ? { ...r.deck, cutKept: [...new Set([...(before.cutKept || []), name])] } : r.deck), true, deckId);
      logEvent('swipe', before, { card: name, data: { dir, strong, land: card.isLand, from: 'new' } });
      return () => {
        // Only what this decision touched goes back; anything else changed since (settings, printings) stays.
        const { globalAffinity, pickCounts, rejected } = settingsBefore;
        set({ settings: { ...get().settings, globalAffinity, pickCounts, rejected } });
        const { cards, vision, affinity, skipped, skips, swipeCount, qualityBars, history, cutKept } = before;
        mutateDeck((d) => ({ ...d, cards, vision, affinity, skipped, skips, swipeCount, qualityBars, history, cutKept }), true, deckId);
      };
    },

    keepCards: (names) => mergeCandidates(names.map((name) => ({ name, signals: {}, reasons: [] }))),

    swipe(name, dir, strong = false, copies = 1, branch = false) {
      // Grade it the way the feed did (same pool and peers), so a no is blamed on the right thing.
      const sc = cached(name), { pool, poolCards } = get();
      const grades = sc && !sc.isLand ? gradeCard(sc, pool.get(name), deck()!, undefined, peerIndexNow(poolCards, pool)) : undefined;
      const settingsBefore = get().settings;
      const r = swipeDeck(deck()!, settingsBefore, name, dir, strong, grades, branch);
      if (adminOn()) addEntry(describeSwipe(sc, name, dir, strong, deck()!, r.deck, settingsBefore, r.settings, momentum(r.deck, poolCards)));
      set({ settings: r.settings });
      const n = dir === 'right' && sc ? Math.min(copies, maxCopies(sc)) : 1;
      const withCopies = n > 1 ? { ...r.deck, cards: r.deck.cards.map((c) => (c.name === name && c.board === 'main' ? { ...c, qty: n } : c)) } : r.deck;
      const ac = dir === 'right' && sc ? autoCutBasic(withCopies, sc, get().identity) : { deck: withCopies };
      const before = deck()!;
      const combo = comboPieces(get().combos.almost, before).has(name) || undefined; // completes a 2-3 card infinite
      mutateDeck(() => ac.deck);
      logEvent('swipe', deck(), { card: name, data: { dir, strong, land: sc?.isLand, quality: grades?.quality, fit: grades?.fit, combo, ...(branch ? { from: 'branch' } : {}) } });
      if (ac.cut) set({ landNote: { text: basicCutNote(ac.cut), at: Date.now() } });
      if (strong && dir === 'right') { const c = cached(name); if (c) starOtags(c); }
      // Steering pulls in more cards: accepting a card brings its mechanics' other cards into the pool.
      if (dir !== 'left') {
        const c = cached(name);
        const extra = c ? otagsOf(c).filter((t) => !pulledTags.has(t) && (pulledTags.add(t), true)).flatMap(membersOf) : [];
        if (extra.length) void mergeCandidates(extra.map((n) => ({ name: n, signals: {}, reasons: [] })));
      }
      const unseen = get().poolCards.length - (deck()?.cards.length || 0) - (deck()?.skipped.length || 0);
      if (unseen < tuning.feed.refillBelow) get().loadMore();
    },

    async sendCards(deckId, names, board) {
      const d = get().decks.find((x) => x.id === deckId);
      if (!d) return { cards: [], added: [], offColor: [], had: [] };
      const m = await getCards([...d.commanders, ...names]);
      const identity = [...new Set(d.commanders.flatMap((n) => m.get(norm(n))?.identity || []))] as Color[];
      const cards = names.map((n) => m.get(norm(n))).filter((c): c is Card => !!c);
      const fresh = get().decks.find((x) => x.id === deckId) || d;
      const placed = placeCards(fresh, cards, identity, board);
      if (placed.added.length) mutateDeck((x) => ({ ...x, cards: placeCards(x, cards, identity, board).cards }), true, deckId);
      return placed;
    },

    takeBack(deckId, name, board) {
      mutateDeck((x) => ({ ...x, cards: x.cards.filter((c) => !(c.name === name && c.board === board && c.addedBy === 'search')) }), true, deckId);
    },

    async addCard(name, by, board = 'main', opts = {}) {
      const card = await (async () => cached(name) || (await getCards([name])).get(norm(name)))();
      if (!card) return;
      const did = get().currentDeckId;
      // Searched-in cards weren't in the pool's price lookup: price them at their cheapest paper printing too.
      refreshLowPrices([card.name], currency()).then((n) => { if (n && get().currentDeckId === did) set({ poolVersion: get().poolVersion + 1 }); }).catch(() => undefined);
      if (isPauper(deck())) refreshPdhPrints([card.name], [], currency()).then((n) => { if (n && get().currentDeckId === did) set({ poolVersion: get().poolVersion + 1 }); }).catch(() => undefined);
      const have = deck()?.cards.find((c) => c.name === card.name && c.board === board)?.qty || 0;
      if (have >= maxCopies(card)) return; // Commander is singleton (Seven Dwarves 7, Nazgûl 9): already at the cap
      const features = featuresOf(card);
      const { affinity, global } = by === 'lands' || opts.quiet ? { affinity: deck()!.affinity, global: get().settings.globalAffinity } : applyLearning(features, tuning.learning.manualAdd);
      set({ settings: { ...get().settings, globalAffinity: global, ...(board === 'main' ? { rejected: notePick(get().settings.rejected, card.name) } : {}) } });
      let cut: string | undefined;
      mutateDeck((d) => {
        const cards = [...d.cards];
        let maybeBefore: DeckCard | undefined; // its Maybe entry, so undo can put it back
        if (board === 'main') { const m = cards.findIndex((c) => c.name === card.name && c.board === 'maybe'); if (m >= 0) [maybeBefore] = cards.splice(m, 1); }
        const j = cards.findIndex((c) => c.name === card.name && c.board === board);
        if (j >= 0) cards[j] = { ...cards[j], qty: cards[j].qty + 1 };
        else cards.push({ name: card.name, qty: 1, board, addedBy: by });
        const next = { ...d, cards, affinity, history: [...d.history, { kind: 'add', name: card.name, features, board, ...(maybeBefore ? { maybeBefore } : {}), ...(opts.quiet ? { quiet: true } : {}) } as DeckAction] };
        if (board !== 'main') return next;
        const ac = autoCutBasic(next, card, get().identity);
        if (ac.cut) cut = ac.cut;
        return ac.deck;
      });
      if (cut) set({ landNote: { text: basicCutNote(cut), at: Date.now() } });
      logEvent('add', deck(), { card: card.name, data: { by, board } });
    },

    removeCard(name, board) {
      logEvent('remove', deck(), { card: name });
      mutateDeck((d) => {
        const c = board ? d.cards.find((x) => x.name === name && x.board === board)
          : d.cards.find((x) => x.name === name && x.board === 'main') || d.cards.find((x) => x.name === name);
        if (!c) return d;
        return { ...d, cards: d.cards.filter((x) => x !== c), history: [...d.history, { kind: 'remove', name, card: c }] };
      });
    },

    changeCount(name, delta, board = 'main') {
      mutateDeck((d) => {
        const dc = d.cards.find((c) => c.name === name && c.board === board);
        if (!dc) return d;
        const card = cached(name);
        const max = card ? maxCopies(card) : dc.qty;
        const qty = Math.max(0, Math.min(Math.max(max, dc.qty), dc.qty + delta));
        if (qty === dc.qty) return d;
        const cards = qty ? d.cards.map((c) => (c === dc ? { ...c, qty } : c)) : d.cards.filter((c) => c !== dc);
        return { ...d, cards, history: [...d.history, { kind: 'count', name, before: dc }] };
      });
      logEvent(delta < 0 ? 'remove' : 'add', deck(), { card: name, data: { by: 'count', delta } });
    },

    setQty(name, qty) {
      mutateDeck((d) => {
        if (qty <= 0) return { ...d, cards: d.cards.filter((c) => !(c.name === name && c.board === 'main')) };
        const has = d.cards.some((c) => c.name === name && c.board === 'main');
        return {
          ...d,
          cards: has
            ? d.cards.map((c) => (c.name === name && c.board === 'main' ? { ...c, qty } : c))
            : [...d.cards, { name, qty, board: 'main', addedBy: 'lands' }],
        };
      });
    },

    moveBoard(name, board, from) {
      mutateDeck((d) => {
        const dc = d.cards.find((c) => c.name === name && (!from || c.board === from));
        if (!dc || dc.board === board) return d;
        // Already on the target board (e.g. a basic in both): fold the copies together.
        const there = d.cards.find((c) => c.name === name && c.board === board);
        if (there) {
          return { ...d, cards: d.cards.filter((c) => c !== dc).map((c) => (c === there ? { ...c, qty: c.qty + dc.qty, tags: c.tags ?? dc.tags } : c)) };
        }
        // A maybe isn't a perfect fit: moving a star pick to Maybe takes its ★ off (undo puts it back).
        const vision = board === 'maybe' ? unstarVision(d.vision, name) : d.vision;
        return {
          ...d, vision,
          cards: d.cards.map((c) => (c === dc ? { ...c, board, passed: undefined } : c)), // moving it by hand is a fresh decision
          history: [...d.history, { kind: 'board', name, from: dc.board, to: board, ...(vision !== d.vision ? { prevVision: d.vision } : {}) }],
        };
      });
    },

    setTags(name, board, tags) {
      const clean = [...new Map(tags.map((t) => t.trim().replace(/\s+/g, ' ').slice(0, 24)).filter(Boolean).map((t) => [t.toLowerCase(), t])).values()].slice(0, 6);
      mutateDeck((d) => ({
        ...d,
        cards: d.cards.map((c) => (c.name === name && c.board === board ? (clean.length ? { ...c, tags: clean } : (({ tags: _t, ...rest }) => rest)(c)) : c)),
      }));
    },

    setPrinting(name, printing) {
      mutateDeck((d) => {
        const { [name]: _old, ...rest } = d.printings || {};
        const next = printing ? { ...rest, [name]: printing } : rest;
        return { ...d, printings: Object.keys(next).length ? next : undefined };
      });
    },

    bulkEdit(refs, op) {
      const d = deck();
      if (!d) return;
      const next = applyBulk(d, refs, op);
      if (next === d) return;
      mutateDeck(() => next);
      if (op.what === 'remove') for (const c of refs) logEvent('remove', next, { card: c.name, data: { by: 'bulk' } });
    },

    cutCard(name) {
      logEvent('cut', deck(), { card: name });
      mutateDeck((d) => cutFrom(d, name));
    },

    keepCard(name, refine) {
      const list = refine ? 'refineKept' : 'cutKept';
      mutateDeck((d) => {
        const flagged = !!refine && !!d.flagged?.includes(name);
        return {
          ...d, [list]: [...new Set([...(d[list] || []), name])], ...(flagged ? { flagged: d.flagged!.filter((n) => n !== name) } : {}),
          history: [...d.history, { kind: 'keep', name, ...(refine ? { refine } : {}), ...(flagged ? { flagged } : {}) }],
        };
      }, !!refine); // a real edit in Refine, so your spot reaches your other devices
    },

    flagCard(name) {
      mutateDeck((d) => {
        if (d.flagged?.includes(name)) return { ...d, flagged: d.flagged.filter((n) => n !== name) };
        // Flags on cards that have since left the deck go, and one you already kept in Refine comes up again.
        const here = new Set(d.cards.filter((c) => c.board === 'main').map((c) => c.name));
        return { ...d, flagged: [...(d.flagged || []).filter((n) => here.has(n)), name], refineKept: d.refineKept?.filter((n) => n !== name) };
      });
    },

    unstar(name) {
      mutateDeck((d) => ({ ...d, vision: unstarVision(d.vision, name) }));
    },

    swapCard(outName, inName) {
      const outCard = cached(outName), inCard = cached(inName);
      const features = inCard ? featuresOf(inCard) : [];
      const outFeatures = outCard ? featuresOf(outCard) : [];
      let { affinity, global } = applyLearning(features, tuning.learning.swapIn);
      const r2 = learn(affinity, global, outFeatures, tuning.learning.swapOut);
      affinity = r2.deck; global = r2.global;
      set({ settings: { ...get().settings, globalAffinity: global, rejected: notePick(get().settings.rejected, inName) } });
      mutateDeck((d) => {
        const out = d.cards.find((c) => c.name === outName);
        if (!out) return d;
        const cards = d.cards.map((c) => (c === out ? { name: inName, qty: 1, board: out.board, addedBy: 'swap' as const } : c));
        return { ...d, cards, affinity, history: [...d.history, { kind: 'swap', out, inName, features, outFeatures }] };
      });
    },

    undoSwap(outName, inName) {
      const d = deck();
      const i = d ? d.history.map((h) => h.kind === 'swap' && h.out.name === outName && h.inName === inName).lastIndexOf(true) : -1;
      const h = d?.history[i];
      if (!d || h?.kind !== 'swap' || !d.cards.some((c) => c.name === inName && c.board === h.out.board)) return;
      const { affinity, global } = applyLearning(h.features, -tuning.learning.swapIn);
      set({ settings: { ...get().settings, globalAffinity: global } });
      mutateDeck((x) => ({ ...x, affinity, cards: x.cards.map((c) => (c.name === inName && c.board === h.out.board ? h.out : c)), history: x.history.filter((_, j) => j !== i) }));
    },

    undo() {
      const d = deck();
      const last = d?.history[d.history.length - 1];
      if (!d || !last) return;
      if (adminOn()) { const c = 'name' in last ? String((last as { name?: string }).name) : last.kind; addEntry({ deck: d.id, kind: 'undo', title: `You undid ${c}`, card: c, rows: [] }); }
      logEvent('undo', d, { card: 'name' in last ? (last as { name?: string }).name : undefined, data: { what: last.kind } });
      const L = tuning.learning;
      const reverse = (features: string[], signal: number) => applyLearning(features, -signal);
      let affinity = d.affinity;
      let global = get().settings.globalAffinity;
      let cards: DeckCard[] = d.cards;
      let skipped = d.skipped;
      let skips = d.skips || {};
      let swipeCount = d.swipeCount ?? 0;
      let vision = d.vision;
      let qualityBars = d.qualityBars;
      let cutKept = d.cutKept;
      let refineKept = d.refineKept;
      const flagged = (last.kind === 'cut' || last.kind === 'keep') && last.flagged ? [...new Set([...(d.flagged || []), last.name])] : d.flagged;
      const settings = { ...get().settings };
      if (last.kind === 'swipe') {
        ({ affinity, global } = reverse(last.features, swipeSignal(last.dir, last.strong) * (last.learnScale ?? 1)));
        if (last.prevBars) qualityBars = last.prevBars;
        if (last.strong && last.dir === 'right') vision = last.prevVision;
        swipeCount = Math.max(0, swipeCount - 1);
        if (last.dir === 'left') {
          const rest = { ...skips };
          if (last.prevSkip) rest[last.name] = last.prevSkip;
          else { delete rest[last.name]; skipped = skipped.filter((n) => n !== last.name); }
          skips = rest;
        }
        else cards = cards.filter((c) => c.name !== last.name);
        // A Maybe card brought back near the end goes back to the Maybe pile as it was.
        if (last.maybeBefore) {
          const was = last.maybeBefore;
          cards = cards.some((c) => c.name === was.name && c.board === 'maybe') // a no left it in the pile
            ? cards.map((c) => (c.name === was.name && c.board === 'maybe' ? was : c)) : [...cards, was];
        }
        if (last.prevReject !== undefined) settings.rejected = restoreReject(settings.rejected, last.name, last.prevReject);
        if (last.dir === 'right') settings.pickCounts = { ...settings.pickCounts, [last.name]: Math.max(0, (settings.pickCounts[last.name] || 1) - 1) };
      } else if (last.kind === 'add') {
        if (!last.quiet) ({ affinity, global } = reverse(last.features, L.manualAdd));
        const i = cards.findIndex((c) => c.name === last.name && (!last.board || c.board === last.board));
        if (i >= 0) cards = cards[i].qty > 1 ? cards.map((c, j) => (j === i ? { ...c, qty: c.qty - 1 } : c)) : cards.filter((_, j) => j !== i);
        const was = last.maybeBefore;
        if (was && !cards.some((c) => c.name === was.name && c.board === 'maybe')) cards = [...cards, was];
      } else if (last.kind === 'remove') {
        cards = [...cards, last.card];
      } else if (last.kind === 'count') {
        const b = last.before;
        cards = cards.some((c) => c.name === b.name && c.board === b.board) ? cards.map((c) => (c.name === b.name && c.board === b.board ? b : c)) : [...cards, b];
      } else if (last.kind === 'swap') {
        ({ affinity, global } = reverse(last.features, L.swapIn));
        cards = cards.map((c) => (c.name === last.inName ? last.out : c));
      } else if (last.kind === 'package') {
        const added = new Set(last.added);
        cards = cards.filter((c) => !(added.has(c.name) && c.addedBy === 'package'));
      } else if (last.kind === 'superLike') {
        ({ affinity, global } = reverse(last.features, L.superLike));
        if (last.added) cards = cards.filter((c) => !(c.name === last.name && c.board === 'main'));
        vision = last.prevVision;
      } else if (last.kind === 'finish') {
        cards = last.before;
      } else if (last.kind === 'board') {
        const to = last.to ?? (last.from === 'main' ? 'maybe' : 'main');
        cards = cards.map((c) => (c.name === last.name && c.board === to ? { ...c, board: last.from } : c));
        if (last.prevVision) vision = last.prevVision;
      } else if (last.kind === 'cut') {
        const i = cards.findIndex((c) => c.name === last.name && (c.board === 'main' || (last.toMaybe && c.board === 'maybe')));
        cards = i >= 0 ? cards.map((c, j) => (j === i ? last.before : c)).filter((c, j) => j === i || !(c.name === last.name && c.board === 'main')) : [...cards, last.before];
        if (last.prevVision) vision = last.prevVision;
      } else if (last.kind === 'bulk') {
        cards = undoBulk(cards, last);
        if (last.prevVision) vision = last.prevVision;
      } else if (last.kind === 'keep') {
        if (last.refine) refineKept = refineKept?.filter((n) => n !== last.name);
        else cutKept = (cutKept || []).filter((n) => n !== last.name);
      } else if (last.kind === 'upgradePair') {
        if (last.accepted) cards = cards.map((c) => (c.name === last.add ? { name: last.cut, qty: 1, board: 'main', addedBy: 'import' } : c));
        else { const s = new Set(get().upgradeDismissed); s.delete(last.cut + '>' + last.add); set({ upgradeDismissed: s }); }
      }
      if ((last.kind === 'swipe' || last.kind === 'add') && last.basicCut) cards = restoreBasic(cards, last.basicCut);
      // A card that has since become the commander doesn't come back into the 99.
      cards = cards.filter((c) => !d.commanders.includes(c.name) || d.cards.some((x) => x.name === c.name));
      set({ settings: { ...settings, globalAffinity: global } });
      mutateDeck(() => ({ ...d, cards, skipped, skips, swipeCount, vision, affinity, qualityBars, cutKept, refineKept, flagged, history: d.history.slice(0, -1) }));
    },

    acceptUpgrade(cut, add) {
      mutateDeck((d) => ({
        ...d,
        cards: d.cards.map((c) => (c.name === cut ? { name: add, qty: 1, board: 'main', addedBy: 'swap' } : c)),
        history: [...d.history, { kind: 'upgradePair', cut, add, accepted: true }],
      }));
    },

    rejectUpgrade(cut, add) {
      const s = new Set(get().upgradeDismissed);
      s.add(cut + '>' + add);
      set({ upgradeDismissed: s });
      mutateDeck((d) => ({ ...d, history: [...d.history, { kind: 'upgradePair', cut, add, accepted: false }] }));
    },

    async loadMore(narrow) {
      const ctx = sourceCtx();
      if (!ctx || get().loading) return 0;
      const gen = loadGen;
      if (narrow) {
        const what = narrow.kind + ':' + (narrow.kind === 'type' ? narrow.type : narrow.role);
        const fits = (c: Card) => (narrow.kind === 'type' ? hasType(c, narrow.type) : rolesOf(c).includes(narrow.role));
        if (narrowPages.gen !== gen) narrowPages = { gen, pages: new Map() };
        const pages = narrowPages.pages;
        let added = 0;
        set({ loading: 'Finding more cards…', loadProgress: 0.05 });
        try {
          // The most-played cards are often in the pool (and swiped) already, so keep turning pages until there's
          // a fair number of new ones to show.
          const max = tuning.feed.narrowFillPages;
          for (let i = 0; i < max && added < tuning.feed.narrowFillBelow; i++) {
            const page = pages.get(what) ?? 0;
            const found = (await tracked(gen, sources.filter((s) => s.moreOf).map((s) => s.moreOf!(ctx, narrow, page).catch(() => [])), 0.05 + (0.9 * i) / max, 0.05 + (0.9 * (i + 1)) / max)).flat();
            // Nothing back (the end, or Scryfall didn't answer): stay on this page so Find More can ask again.
            if (!found.length || gen !== loadGen) break;
            const have = new Set(get().poolCards.map((c) => c.name));
            await mergeCandidates(found, gen);
            const d = deck();
            if (gen !== loadGen || !d) break;
            pages.set(what, page + 1);
            const stats = deckStats(d);
            added += get().poolCards.filter((c) => !have.has(c.name) && fits(c) && !excluded(c, d, stats, get().identity)).length;
          }
        } finally {
          if (gen === loadGen) set({ loading: '', loadProgress: 1 });
        }
        return added;
      }
      const page = get().page + 1;
      set({ page, loading: 'Finding more cards…', loadProgress: 0.05 });
      try {
        const results = await tracked(gen, sources.filter((s) => s.more).map((s) => s.more!(ctx, page).catch(() => [])), 0.05, 0.85);
        await mergeCandidates(results.flat(), gen);
      } finally {
        // A deck opened meanwhile owns the loader now.
        if (gen === loadGen) set({ loading: '', loadProgress: 1 });
      }
      return 0;
    },

    async refreshCombos() {
      const d = deck();
      if (!d) return;
      const gen = loadGen;
      const main = d.cards.filter((c) => c.board === 'main').map((c) => c.name);
      const combos = await findCombos(d.commanders, main, get().settings.corsProxy).catch(() => ({ included: [], almost: [], available: false }));
      set({ combos });
      const ctx = sourceCtx();
      if (!ctx) return;
      for (const s of sources) {
        if (!s.refresh) continue;
        const c = await s.refresh(ctx).catch(() => []);
        if (c.length) await mergeCandidates(c, gen);
      }
    },

    async addFavorite(f) {
      const favorites = [...get().favorites, { ...f, id: uid() }];
      set({ favorites, loading: 'Learning from your decks…', loadProgress: 0.4 });
      const baseline = await computeBaseline(favorites);
      set({ baseline, loading: '', loadProgress: 1 });
      persist();
    },

    async removeFavorite(id) {
      const favorites = get().favorites.filter((f) => f.id !== id);
      set({ favorites });
      set({ baseline: await computeBaseline(favorites) });
      persist();
    },

    updateSettings(patch) {
      const curChanged = patch.currency && patch.currency !== (get().settings.currency ?? 'usd');
      set({ settings: { ...get().settings, ...patch } });
      persist();
      if (curChanged) {
        setCurrency(patch.currency);
        set({ poolVersion: get().poolVersion + 1 }); // re-price the deck and re-rank
        const d = deck();
        if (d) lowPrices(d);
      }
    },

    savePackage(p) {
      const pkg: CardPackage = { id: p.id || uid(), name: p.name.trim() || (p.list ? 'Untitled list' : 'Untitled package'), cards: [...new Set(p.cards)], updatedAt: Date.now(), ...(p.list ? { list: true } : {}) };
      const rest = get().packages.filter((x) => x.id !== pkg.id);
      set({ packages: [pkg, ...rest] });
      persist();
    },

    deletePackage(id) {
      set({ packages: get().packages.filter((p) => p.id !== id) });
      persist();
    },

    async applyPackage(pkgName, names) {
      if (!names.length) return;
      await getCards(names);
      mutateDeck((d) => {
        const have = new Set(d.cards.filter((c) => c.board === 'main').map((c) => c.name));
        const added = names.filter((n) => !have.has(n));
        const cards = [
          ...d.cards.filter((c) => !(c.board === 'maybe' && added.includes(c.name))),
          ...added.map((name) => ({ name, qty: 1, board: 'main' as const, addedBy: 'package' as const })),
        ];
        return { ...d, cards, history: [...d.history, { kind: 'package', name: pkgName, added }] };
      });
    },

    async superLike(name, addToDeck) {
      const card = cached(name) || (await getCards([name])).get(norm(name));
      const d = deck();
      if (!card || !d) return;
      const features = featuresOf(card);
      const { affinity, global } = applyLearning(features, tuning.learning.superLike);
      set({ settings: { ...get().settings, globalAffinity: global } });
      const vision = starVision(d.vision, card);
      mutateDeck((x) => {
        const inMain = x.cards.some((c) => c.name === card.name && c.board === 'main');
        const add = addToDeck && !inMain;
        const cards = add ? [...x.cards.filter((c) => c.name !== card.name), { name: card.name, qty: 1, board: 'main' as const, addedBy: 'search' as const }] : x.cards;
        return { ...x, cards, vision, affinity, history: [...x.history, { kind: 'superLike', name: card.name, prevVision: d.vision, added: add, features }] };
      });
      logEvent('love', deck(), { card: card.name, data: { added: addToDeck } });
      starOtags(card);
    },

    applyFinish(adds, cuts = []) {
      if (!adds.length) return;
      mutateDeck((d) => ({
        ...d,
        cards: applyAdds(d.cards, adds, cuts),
        history: [...d.history, { kind: 'finish', before: d.cards, added: adds.reduce((n, a) => n + a.qty, 0) }],
      }));
      logEvent('finish', deck(), { data: { added: adds.reduce((n, a) => n + a.qty, 0), cut: cuts.length } });
    },

    replaceAll(p) {
      set(p);
      persist();
    },
  };
});

export const useDeck = () => useStore((s) => s.decks.find((d) => d.id === s.currentDeckId));

// Prices follow the currency setting everywhere (engine code reads it from budget.ts).
useStore.subscribe((s) => setCurrency(s.settings.currency));
