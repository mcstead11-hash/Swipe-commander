import { sizeLabel } from '../engine/rulebreaker';
import { useEffect, useRef, useState } from 'react';
import { useStore, useDeck } from '../state/store';
import { useStats, useOnline } from './hooks';
import { setPrintDeck } from '../data/printings';
import { notePoint } from '../engine/collection';
import { currency } from '../engine/budget';
import { loadWarningText } from '../engine/outage';
import { useSaveCardBracket } from './BracketWhy';
import { Home } from './Home';
import { NewDeck } from './Setup';
import { SwipeView } from './SwipeView';
import { SpiceControl } from './Spice';
import { FinishPill, showsFinishPill } from './FinishButton';
import { LearnNoteLine, LearnNoteWhy, useNote } from './LearnNote';
import { BudgetFigure } from './Budget';
import { LandsView } from './LandsView';
import { BranchView, startBranch, useBranch } from './Branch';
import { DeckView } from './DeckView';
import { OverviewView, type StatsStart } from './OverviewView';
import { DeckSettings } from './DeckSettings';
import { CommanderSheet } from './Sheets';
import { SearchSheet, useAddKey } from './AddCard';
import { fmt } from '../engine/stats';
import { DirectionScreen } from './Direction';
import { FeedbackButton, FeedbackScreen } from './Feedback';
import { deckCount, logStep } from '../engine/events';
import { notePlace } from '../engine/feedback';
import { setErrorPlace } from '../engine/errorLog';
import { Icon } from './Icons';
import { LEVEL, listen, ownAddress, putAddress, setAddress, useBack } from './back';
import { ErrorBoundary } from './ErrorBoundary';
import { onSave } from '../data/cache';
import { spellsFull } from '../engine/landFeed';
import { tuning } from '../config/tuning';
import { useStuck } from './Loader';
import { cutMode, listOver } from '../engine/cut';
import { revealDue } from '../engine/reveal';
import { shouldShowIntro } from '../engine/intro';
import { lazyNamed, Lazy, warmScreens } from './lazy';
import { addressShare, shareRefOf, withoutShare, siteRoot, shortLink, type ShareRef } from '../engine/share';
import { publicRefOf, withoutPublic, profileLink, type BrowseTab, type PublicRef } from '../engine/publicDecks';
import { useDeckLink } from './reshare';
import { useAutoPublish, useMember } from './autoPublish';
import { publishesOnFinish, setWaiting } from '../engine/autoPublish';
import { accounts } from '../config/accounts';
import type { NewDeckPreset } from './Setup';

// Screens you don't need on first open load on demand (and warm up in the background once the app is idle).
const loadStats = () => import('./StatsView');
const loadUpgrade = () => import('./UpgradeView');
const loadChallenge = () => import('./Challenge');
const loadProfile = () => import('./Profile');
const loadCut = () => import('./CutView');
const loadIntro = () => import('./Intro');
const loadFinish = () => import('./Finish');
const FinishSheet = lazyNamed(() => import('./Finish'), 'FinishSheet');
const StatsView = lazyNamed(loadStats, 'StatsView');
const UpgradeView = lazyNamed(loadUpgrade, 'UpgradeView');
const ChallengeScreen = lazyNamed(loadChallenge, 'ChallengeScreen');
const ProfileScreen = lazyNamed(loadProfile, 'ProfileScreen');
const CutView = lazyNamed(loadCut, 'CutView');
const Intro = lazyNamed(loadIntro, 'Intro');
const loadReveal = () => import('./Reveal');
const RevealScreen = lazyNamed(loadReveal, 'RevealScreen');
const loadShare = () => import('./Share');
const SharedDeckScreen = lazyNamed(loadShare, 'SharedDeckScreen');
const loadPublic = () => import('./Public');
const BrowseScreen = lazyNamed(loadPublic, 'BrowseScreen');
const UserScreen = lazyNamed(loadPublic, 'UserScreen');
const loadFree = () => import('./FreeSwipe');
const FreeSwipeScreen = lazyNamed(loadFree, 'FreeSwipeScreen');
const loadLists = () => import('./Lists');
const ListsScreen = lazyNamed(loadLists, 'ListsScreen');

const loadStyle = () => import('./Style');
const StyleScreen = lazyNamed(loadStyle, 'StyleScreen');

type Screen = 'home' | 'style' | 'lists' | 'new' | 'upgrade' | 'deck' | 'direction' | 'challenge' | 'profile' | 'feedback' | 'shared' | 'browse' | 'user' | 'free';
type Tab = 'swipe' | 'stats' | 'lands' | 'deck' | 'overview';

/** Card sources failed while opening a deck: say so and offer a retry, instead of a quietly thin feed. */
function LoadWarning({ on }: { on: boolean }) {
  const show = useStore((s) => s.loadWarning && !s.loading && !!s.currentDeckId);
  const failed = useStore((s) => s.failedSources);
  const openDeck = useStore((s) => s.openDeck);
  const online = useOnline();
  const [hidden, setHidden] = useState(false);
  // Offline has its own banner up top; this one comes back with Retry once the connection does.
  if (!on || !show || hidden || !online) return null;
  return (
    <div className="load-warning" role="status">
      <span>{loadWarningText(failed, online)}</span>
      <button className="link" onClick={() => void openDeck()}>Retry</button>
      <button className="link" aria-label="Dismiss" onClick={() => setHidden(true)}>✕</button>
    </div>
  );
}

/**
 * Offline: a slim note on every screen (decks keep saving on the device). Back online with a deck
 * whose feed never loaded, it reloads on its own.
 */
function OfflineNote() {
  const online = useOnline();
  const wasOffline = useRef(false);
  useEffect(() => {
    if (!online) { wasOffline.current = true; return; }
    if (!wasOffline.current) return;
    wasOffline.current = false;
    const s = useStore.getState();
    if (s.currentDeckId && s.loadWarning && !s.loading && !s.poolCards.length) void s.openDeck();
  }, [online]);
  if (online) return null;
  return <div className="offline-note" role="status">You're offline. Your decks are saved.</div>;
}

/** Quiet note after a basic was auto-cut for a new nonbasic land (engine/basicCut.ts). Fades on its own. */
function LandNote({ on }: { on: boolean }) {
  const note = useStore((s) => s.landNote);
  const [shown, setShown] = useState<number | undefined>();
  useEffect(() => {
    if (!note) return;
    setShown(note.at);
    const t = setTimeout(() => setShown(undefined), tuning.lands.autoCutBasics.noteMs);
    return () => clearTimeout(t);
  }, [note]);
  if (!on || !note || shown !== note.at) return null;
  return <div className="land-note" role="status">{note.text}</div>;
}

/**
 * iPhone Safari scrolls the whole page to make room for the keyboard and sometimes leaves it scrolled
 * after the keyboard closes, which hid the tab bar. On the deck screens (which never scroll the page
 * themselves) put the page back once the keyboard is gone or a field loses focus.
 */
function keepPagePinned() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reset = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const editing = document.activeElement?.matches('input, textarea, select, [contenteditable]');
      if (!editing && document.querySelector('.app') && (window.scrollY || window.scrollX)) window.scrollTo(0, 0);
    }, 120);
  };
  const vv = window.visualViewport;
  document.addEventListener('focusout', reset);
  vv?.addEventListener('resize', reset);
  return () => { clearTimeout(timer); document.removeEventListener('focusout', reset); vv?.removeEventListener('resize', reset); };
}

export function App() {
  // A shared deck link (?d=<id> or #deck=...) opens on the shared deck page.
  // A profile (?u=<username>) or Browse (?browse=<commander>) link opens there.
  const [share, setShare] = useState<ShareRef | undefined>(() => shareRefOf(location));
  // Your own deck's address, reloaded: the deck reopens once your decks are read, not the page others see.
  const [reopen] = useState(() => (share && 'id' in share && ownAddress() === share.id ? share.id : undefined));
  const [pub, setPub] = useState<PublicRef | undefined>(() => (share || !accounts.publicDecks ? undefined : publicRefOf(location)));
  const [screen, setScreenRaw] = useState<Screen>(reopen ? 'home' : share ? 'shared' : pub ? ('user' in pub ? 'user' : 'browse') : 'home');
  const setScreen = (s: Screen) => {
    // A deck's address is its own link, written by Screens below.
    if (s !== 'shared' && s !== 'deck' && shareRefOf(location)) putAddress({ to: withoutShare(location) });
    if (s !== 'user' && s !== 'browse' && publicRefOf(location)) putAddress({ to: withoutPublic(location) });
    setScreenRaw(s);
  };
  const nav = { reopen, share, setShare, pub, setPub };
  const updateDeck = useStore((s) => s.updateDeck);
  const goHome = () => setScreen('home');
  // A crash on one screen shows a way back instead of a blank page. On the signpost
  // screen, "start again" clears its saved draft so it reopens at the goal box.
  const [saveOk, setSaveOk] = useState(true);
  useEffect(() => onSave(setSaveOk), []);
  useEffect(() => warmScreens([loadShare, loadPublic, loadStats, loadUpgrade, loadChallenge, loadProfile, loadCut, loadFinish, loadIntro, loadReveal, loadFree, loadLists, loadStyle]), []);
  // Each screen starts at the top, so a deck opened from far down the Home list isn't left scrolled.
  useEffect(() => { window.scrollTo(0, 0); }, [screen]);
  useEffect(() => keepPagePinned(), []);
  useEffect(() => listen(), []);
  return (
    <>
    <OfflineNote />
    <LoadWarning on={screen === 'deck'} />
    <LandNote on={screen === 'deck'} />
    {!saveOk && <div className="save-warning" role="alert">Changes aren't saving on this device. Keep this tab open, and sign in so your decks are backed up.</div>}
    <ErrorBoundary resetKey={screen} onHome={goHome}
      onReset={screen === 'direction' ? () => updateDeck({ directionDraft: undefined }) : undefined}
      resetLabel="Restart Deck Direction">
      <Screens screen={screen} setScreen={setScreen} nav={nav} />
    </ErrorBoundary>
    </>
  );
}

interface Nav { /** Share id of your own deck to reopen after a reload. */ reopen?: string; share?: ShareRef; setShare: (s?: ShareRef) => void; pub?: PublicRef; setPub: (p?: PublicRef) => void }

/** Pages with an address of their own, open to anyone with the link. */
type PublicScreen = 'shared' | 'browse' | 'user';
const isPublic = (s: Screen): s is PublicScreen => s === 'shared' || s === 'browse' || s === 'user';
type Crumb = { screen: PublicScreen; share?: ShareRef; pub?: PublicRef };

/** A public page's address. undefined for a deck packed into its own link, which can't be rebuilt. */
function publicAddress(screen: PublicScreen, share?: ShareRef, pub?: PublicRef): string | undefined {
  const root = siteRoot(location);
  if (screen === 'shared') return share && 'id' in share ? shortLink(root, share.id) : undefined;
  if (screen === 'user') return pub && 'user' in pub ? profileLink(root, pub.user) : undefined;
  const q = pub && 'browse' in pub ? pub.browse : '';
  return root + '?browse' + (q ? '=' + encodeURIComponent(q) : '');
}

function Screens({ screen, setScreen, nav }: { screen: Screen; setScreen: (s: Screen) => void; nav: Nav }) {
  const { share } = nav;
  // The public pages (Browse, a profile, a shared deck) you came through to the one that's open.
  const [crumbs, setCrumbs] = useState<Crumb[]>([]);
  // Opened from a link: Back on that first page leaves for wherever the link was, until you've been Home.
  const [fromLink, setFromLink] = useState(isPublic(screen));
  const url = (path: string) => putAddress({ to: path });
  const here = (): Crumb[] => (isPublic(screen) ? [...crumbs, { screen, share, pub: nav.pub }] : []);
  const [toComments, setToComments] = useState(false);
  const openShared = (id: string, comments = false) => {
    setToComments(comments); setCrumbs(here()); nav.setShare({ id }); url(shortLink(siteRoot(location), id)); setScreen('shared');
  };
  const openUser = (user: string) => { setCrumbs(here()); nav.setPub({ user }); url(profileLink(siteRoot(location), user)); setScreen('user'); };
  const [browseTab, setBrowseTab] = useState<BrowseTab>('top');
  const openBrowse = () => { setCrumbs(here()); nav.setPub({ browse: '' }); url(siteRoot(location) + '?browse'); setScreen('browse'); };
  const showCrumb = (c: Crumb) => {
    nav.setShare(c.share); nav.setPub(c.pub);
    const to = publicAddress(c.screen, c.share, c.pub);
    if (to) url(to);
    setScreen(c.screen);
  };
  /** Off a public page: to the one before it, else Home. */
  const backPublic = () => {
    const last = crumbs[crumbs.length - 1];
    if (!last) return setScreen('home');
    setCrumbs(crumbs.slice(0, -1)); showCrumb(last);
  };
  const { hydrate, openDeck, loading } = useStore();
  const updateDeck = useStore((s) => s.updateDeck);
  const deck = useDeck();
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('swipe');
  const [baseTab, setBaseTab] = useState<Tab>('swipe'); // the one the deck opened on
  const enter = (t: Tab) => { setTab(t); setBaseTab(t); };
  const [statsAt, setStatsAt] = useState<StatsStart>(); // opened from Overview on one role
  useEffect(() => { if (tab !== 'stats') setStatsAt(undefined); }, [tab]);
  const [deckSettings, setDeckSettings] = useState(false); // Overview's Deck Settings page
  const [search, setSearch] = useState(false);
  const [finishing, setFinishing] = useState(false); // opened from the swipe screen's Finish button
  const [showCmdr, setShowCmdr] = useState(false);
  useAddKey(screen === 'deck' && !search, () => setSearch(true));
  const note = useNote((s) => s.note);
  const [feedbackFrom, setFeedbackFrom] = useState<Screen>('home');
  const [preset, setPreset] = useState<NewDeckPreset>();
  const [listId, setListId] = useState<string>(); // the list open on Lists
  const [freeStart, setFreeStart] = useState<{ q?: string; list: boolean }>(); // Free Swipe opened from a list
  const [redo, setRedo] = useState(false); // Direction opened from a deck that's already going, not a new one
  const openFeedback = () => { setFeedbackFrom(screen); setScreen('feedback'); };
  // Chosen printings show on the open deck's own screens only. Set while rendering, so every card below reads the right deck.
  setPrintDeck(screen === 'deck' || screen === 'direction' ? deck : undefined);
  const { stats } = useStats();
  useSaveCardBracket(deck, stats);
  useEffect(() => {
    if (screen === 'home') setCrumbs([]);
    if (!isPublic(screen) && screen !== 'new' && screen !== 'upgrade') setFromLink(false);
  }, [screen]);
  // The browser's Back does what this screen's own way out does (ui/back.ts holds the rules).
  const linkId = screen === 'deck' ? addressShare(deck) : undefined; // an open deck's address is its link, ready to copy
  setAddress(() => {
    const to = isPublic(screen) ? publicAddress(screen, share, nav.pub)
      : linkId ? shortLink(siteRoot(location), linkId)
      : shareRefOf(location) ? withoutShare(location) : publicRefOf(location) ? withoutPublic(location) : undefined;
    return to === undefined ? undefined : { to, own: linkId };
  });
  useEffect(() => {
    if (!ready || isPublic(screen)) return;
    if (linkId) putAddress({ to: shortLink(siteRoot(location), linkId), own: linkId });
    else if (shareRefOf(location)) putAddress({ to: withoutShare(location) });
  }, [ready, screen, linkId]);
  const newFrom = !preset || ('home' in preset && preset.home) ? undefined : 'imported' in preset ? 'shared' : preset.list ? 'lists' : 'shared';
  const publicSteps = crumbs.length + (fromLink ? 0 : 1);
  const listSteps = listId ? 2 : 1;
  const stepsIn = (s: Screen): number => {
    if (s === 'home') return 0;
    if (isPublic(s)) return publicSteps;
    if (s === 'new' || s === 'upgrade') return 1 + (newFrom === 'shared' ? publicSteps : newFrom === 'lists' ? listSteps : 0);
    if (s === 'lists') return listSteps;
    if (s === 'free') return freeStart?.list ? listSteps + 1 : 1;
    if (s === 'direction') return redo ? 2 : 1;
    if (s === 'feedback') return feedbackFrom === 'feedback' ? 1 : stepsIn(feedbackFrom) + 1;
    return 1;
  };
  const closeFeedback = () => setScreen(feedbackFrom === 'feedback' ? 'home' : feedbackFrom);
  const back = () => {
    if (isPublic(screen)) return backPublic();
    if (screen === 'new' || screen === 'upgrade') {
      setPreset(undefined);
      if (newFrom === 'shared') return showCrumb({ screen: 'shared', share, pub: nav.pub });
      return setScreen(newFrom === 'lists' ? 'lists' : 'home');
    }
    if (screen === 'lists' && listId) return setListId(undefined);
    if (screen === 'free') { setFreeStart(undefined); return setScreen(freeStart?.list ? 'lists' : 'home'); }
    if (screen === 'feedback') return closeFeedback();
    if (screen === 'direction' && redo) { updateDeck({ directionDraft: undefined }); return setScreen('deck'); } // the direction it had stays
    setScreen('home');
  };
  useBack(stepsIn(screen), back, LEVEL.screen);
  // On a deck, Back goes to the tab you came in on, then Home.
  useBack(screen === 'deck' && !!deck && tab !== baseTab, () => setTab(baseTab), LEVEL.tab);
  // Deck Settings sits on top of Overview: Back returns there, and leaving the tab or the deck closes it.
  const inSettings = deckSettings && screen === 'deck' && tab === 'overview' && !!deck;
  useBack(inSettings, () => setDeckSettings(false), LEVEL.step);
  useEffect(() => { setDeckSettings(false); }, [tab, screen, deck?.id]);
  // Refine (ui/CutView.tsx) opens over the Deck or Overview tab (`refine` = which), and closes the same ways.
  const [refine, setRefine] = useState<Tab>();
  const refining = refine === tab && screen === 'deck' && !!deck;
  useBack(refining, () => setRefine(undefined), LEVEL.step);
  useEffect(() => { setRefine(undefined); }, [screen, deck?.id]);
  useEffect(() => { if (refine && refine !== tab) setRefine(undefined); }, [refine, tab]);
  const openRefine = () => { const at = tab === 'overview' ? tab : 'deck'; setReveal(false); setTab(at); setRefine(at); };
  /** Cuts made: on to new cards. An Upgrade deck becomes one being built, as its own Find Cuts does. */
  const refill = () => {
    if (!deck || !stats) return;
    if (deck.mode === 'upgrade') updateDeck({ mode: 'build', upgradeStep: undefined, cutKept: undefined, halfwayCheck: true });
    setRefine(undefined); setTab(spellsFull(stats) ? 'lands' : 'swipe');
  };
  // Deck value over time (Stats > Value): today's value, once prices have had a moment to settle.
  useEffect(() => {
    if (!deck || !stats || screen !== 'deck') return;
    const t = setTimeout(() => {
      const d = useStore.getState().decks.find((x) => x.id === deck.id);
      const next = d && notePoint(d.priceLog, stats.price, currency());
      if (d && next !== d.priceLog) useStore.getState().updateDeck({ priceLog: next });
    }, 4000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck?.id, stats?.price, screen]);
  useDeckLink(screen === 'deck' ? deck : undefined);
  // A short trail of where people were, sent with bug reports (engine/feedback.ts).
  useEffect(() => { const place = screen === 'deck' ? (inSettings ? 'deck/settings' : refining ? 'deck/refine' : `deck/${tab}`) : screen; setErrorPlace(place); if (screen !== 'feedback') notePlace(place); }, [screen, tab, inSettings, refining]);
  // Branching off a card (ui/Branch.tsx) takes over the Swipe tab until you go back to where you started it.
  const branch = useBranch((s) => s.run);
  const branching = !!branch && !!deck && branch.deckId === deck.id && screen === 'deck';
  useEffect(() => { if (branch) setTab('swipe'); }, [branch?.id]);
  useEffect(() => { useBranch.setState({ run: undefined }); }, [deck?.id, screen]);
  useEffect(() => { if (!branching) useBranch.setState({ tab }); }, [branching, tab]);
  const endBranch = () => { const to = branch?.tab; useBranch.setState({ run: undefined }); if (to) setTab(to as Tab); };
  // Land time: the swipe that fills the last spell slot moves you to the Lands tab, once per deck per visit, with a
  // short note there. Swipe stays one tap away (the nudge on it still points back here). Not in Upgrade mode.
  const full = !!deck && !!stats && deck.mode !== 'upgrade' && spellsFull(stats);
  const [cutFor, setCutFor] = useState<string>(); // the deck being cut to 100, which ends on its list (see below)
  const wasFull = useRef<{ id: string; full: boolean }>();
  const moved = useRef(new Set<string>());
  const [landsNote, setLandsNote] = useState(false);
  useEffect(() => {
    const prev = wasFull.current;
    wasFull.current = deck ? { id: deck.id, full } : undefined;
    if (!tuning.landFeed.autoSwitch || !deck || !prev || prev.id !== deck.id || prev.full || !full) return;
    if (screen !== 'deck' || tab !== 'swipe' || branching || cutFor === deck.id || moved.current.has(deck.id)) return;
    moved.current.add(deck.id);
    setTab('lands');
    setLandsNote(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck?.id, full]);
  useEffect(() => { if (tab !== 'lands') setLandsNote(false); }, [tab]);
  // Over 100: the Swipe tab becomes cut mode. Once back to 100, forget what was kept so a later cut starts fresh.
  // Coming from the new cards or an import, a deck over 100 (an Upgrade one too) goes through the same cut flow, then on to its list.
  // Counted off the list, not the cards: on a fresh open those are still being looked up, and the deck would seem under 100.
  const over = deck ? listOver(deck) : 0;
  const afterNew = !!deck && cutFor === deck.id;
  const cutting = !!deck && !!stats && (cutMode(deck, stats) || (afterNew && over > 0));
  const goCut = (id: string) => {
    const s = useStore.getState();
    if (s.currentDeckId !== id || !(s.loading || s.poolCards.length)) void openDeck(id); // the new-card sheet usually started it already
    setCutFor(id); enter('swipe'); setScreen('deck');
  };
  useEffect(() => {
    if (!cutFor || !deck || screen !== 'deck') return;
    if (cutFor !== deck.id) setCutFor(undefined);
    else if (!over) { setCutFor(undefined); if (tab === 'swipe') setTab('deck'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cutFor, deck?.id, over, screen]);
  const updateSettingsFn = useStore((s) => s.updateSettings);
  useEffect(() => { if (screen === 'deck' && deck && stats && !over && deck.cutKept) updateDeck({ cutKept: undefined }); }, [over > 0, deck?.id, screen]);

  // Finished-deck reveal: the swipe (or Finish, or last cut) that brings a build deck to exactly 100 shows it, once per
  // deck. Opening a deck that's already done never does; Overview replays it.
  const [reveal, setReveal] = useState(false);
  const member = useMember();
  useAutoPublish(reveal, useOnline());
  const lastSize = useRef<{ id: string; size: number }>();
  useEffect(() => {
    if (!deck || !stats) return;
    const prev = lastSize.current;
    lastSize.current = { id: deck.id, size: stats.size };
    if (!prev || prev.id !== deck.id) { setReveal(false); return; }
    if (screen === 'deck' && revealDue(deck, stats, prev.size)) {
      // It goes into Browse once the reveal, which says so, is closed (and its owner has a username).
      if (member && publishesOnFinish(deck)) setWaiting(deck.id, { uid: member.id, what: 'publish' });
      setReveal(true);
      updateDeck({ revealSeen: Date.now() });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck?.id, stats?.size]);
  useEffect(() => { if (screen !== 'deck') setReveal(false); }, [screen]);

  // First-run intro tiles: once for brand-new users (no decks yet), replayable from Profile.
  const [intro, setIntro] = useState(false);
  useEffect(() => {
    hydrate().then(() => {
      const s = useStore.getState();
      const mine = nav.reopen && s.decks.find((d) => d.shareId === nav.reopen);
      if (mine) openFromHome(mine.id, deckCount(mine) >= 100);
      else if (nav.reopen) setScreen('shared'); // deleted since: what the link shows
      setIntro(!nav.reopen && screen !== 'shared' && screen !== 'browse' && screen !== 'user' && shouldShowIntro(s.settings, s.decks.length));
      setReady(true);
      void import('../state/account').then((m) => m.initAccount());
    });
  }, [hydrate]);
  const closeIntro = () => { setIntro(false); if (!useStore.getState().settings.introSeen) logStep('intro'); updateSettingsFn({ introSeen: Date.now() }); };
  // Background sparks run on every screen except the swipe stack, where they'd distract from the card.
  const quiet = (screen === 'deck' && !!deck && (tab === 'swipe' || refining)) || screen === 'free';
  useEffect(() => { document.body.dataset.embers = quiet ? 'off' : 'on'; }, [quiet]);

  const openFromHome = (id: string, finished: boolean, to?: Tab) => {
    enter(to ?? (finished ? 'deck' : 'swipe')); setRedo(false);
    const d = useStore.getState().decks.find((x) => x.id === id);
    openDeck(id); setScreen(d?.directionDraft ? 'direction' : 'deck');
  };

  if (!ready) return <BootLoading />;
  const fab = intro ? <Lazy quiet><Intro onDone={closeIntro} replay={screen === 'profile'} /></Lazy> : <FeedbackButton variant="float" onClick={openFeedback} />;

  const mineShared = screen === 'shared' && share && 'id' in share ? useStore.getState().decks.find((d) => d.shareId === share.id) : undefined;
  if (screen === 'shared' && share)
    return <Lazy><SharedDeckScreen onMine={mineShared && (() => openFromHome(mineShared.id, deckCount(mineShared) >= 100))} key={'id' in share ? share.id : 'packed'} share={share} toComments={toComments} backLabel={!crumbs.length ? 'Home' : crumbs[crumbs.length - 1].screen === 'browse' ? 'Browse' : 'Back'}
      onHome={backPublic}
      onProfile={openUser}
      onBuild={(commanders) => { setPreset({ commanders }); setScreen('new'); }}
      onCopy={(imported, fork) => { setPreset({ imported, fork }); setScreen('upgrade'); }} /></Lazy>;

  if (screen === 'browse')
    return <Lazy><BrowseScreen initial={nav.pub && 'browse' in nav.pub ? nav.pub.browse : ''} tab={browseTab} onTab={setBrowseTab} onHome={() => setScreen('home')} onOpen={openShared} onUser={openUser} /></Lazy>;

  if (screen === 'user' && nav.pub && 'user' in nav.pub)
    return <Lazy><UserScreen username={nav.pub.user} onHome={() => setScreen('home')} onOpen={openShared} /></Lazy>;

  if (screen === 'new' || screen === 'upgrade')
    return <NewDeck mode={screen === 'new' ? 'build' : 'upgrade'} preset={preset} onCancel={() => { setPreset(undefined); setScreen('home'); }}
      onDone={(id, over) => { setPreset(undefined); enter('swipe'); setRedo(false); if (over) setCutFor(id); setScreen(screen === 'new' ? 'direction' : 'deck'); }} />;

  // Free Swipe: a swipe screen, so no Feedback button (menu screens only).
  if (screen === 'free')
    return <Lazy><FreeSwipeScreen start={freeStart?.q} onHome={() => { setFreeStart(undefined); setScreen('home'); }} onList={freeStart?.list ? () => { setFreeStart(undefined); setScreen('lists'); } : undefined}
      onBuild={(commander, list) => { setFreeStart(undefined); setListId(list); setPreset({ commanders: [commander], list }); setScreen('new'); }} /></Lazy>;

  if (screen === 'lists')
    return <>{fab}<Lazy><ListsScreen open={listId} onOpen={setListId} onHome={() => { setListId(undefined); setScreen('home'); }}
      onBuild={(commander, list) => { setPreset({ commanders: [commander], list }); setScreen('new'); }}
      onSwipe={(list, q) => { updateSettingsFn({ freeTarget: { deckId: '', board: 'main', listId: list } }); setFreeStart({ q, list: true }); setScreen('free'); }} /></Lazy></>;

  if (screen === 'style')
    return <Lazy><StyleScreen onHome={() => setScreen('home')} onNew={() => setScreen('new')} onOpen={openFromHome} /></Lazy>;

  if (screen === 'challenge')
    return <Lazy><ChallengeScreen onBack={() => setScreen('home')} onAccept={() => { enter('swipe'); setRedo(false); setScreen('direction'); }} /></Lazy>;

  if (screen === 'profile')
    return <>{fab}<Lazy><ProfileScreen onBack={() => setScreen('home')} onFeedback={openFeedback} onIntro={() => { setIntro(true); updateSettingsFn({ guidesSeen: undefined }); }} /></Lazy></>;

  if (screen === 'feedback')
    return <FeedbackScreen withDeck={feedbackFrom === 'deck'} onBack={closeFeedback} />;

  if (screen === 'direction' && deck)
    return <div className="app"><main className="content"><DirectionScreen onHome={() => setScreen('home')} onDone={() => { enter('swipe'); setScreen('deck'); }} /></main></div>;

  if (screen === 'home' || !deck)
    return <>{fab}<Home onCommander={(name) => { setPreset({ commanders: [name], home: true }); setScreen('new'); }} onBrowse={accounts.publicDecks ? (tab) => { setBrowseTab(tab ?? 'top'); openBrowse(); } : undefined} onFree={() => setScreen('free')} onLists={() => { setListId(undefined); setScreen('lists'); }} onStyle={() => setScreen('style')} onProfile={() => setScreen('profile')} onNew={() => setScreen('new')} onUpgrade={() => setScreen('upgrade')} onChallenge={() => setScreen('challenge')} onCut={goCut} onOpen={openFromHome} /></>;

  const feedTab = tab === 'swipe' && !cutting && !branching && deck.mode !== 'upgrade'; // the main feed: its pepper and budget live in the top bar
  const swipes = (tab === 'swipe' && !cutting) || tab === 'lands' || tab === 'stats'; // everywhere cards are offered, role feeds from Stats included: the budget shows
  const finishPill = feedTab && !!stats && showsFinishPill(deck, stats.size);
  const tabs: [Tab, string][] = [['swipe', cutting ? 'Cut' : deck.mode === 'upgrade' ? 'Upgrade' : 'Swipe'], ['stats', 'Stats'], ['lands', 'Lands'], ['deck', 'Deck'], ['overview', 'Overview']];
  return (
    <div className="app">
      <header className={'topbar' + (feedTab || tab === 'lands' ? ' bare' : '') + (finishPill ? ' with-finish' : '') + (note ? ' noting' : '')}>
        <button className="link home-btn" onClick={() => setScreen('home')} aria-label="Home" title="Home"><Icon name="home" /></button>
        <button className="title title-btn" onClick={() => (note ? useNote.setState({ open: true }) : setShowCmdr(true))} aria-label={note ? `${note.text}. Tap to see why` : 'Show commander'} title={note ? 'See why' : 'Show commander'}>
          <span className="deck-name">{deck.name}</span>
          {note ? <LearnNoteLine /> : stats && <span className="muted small"><span key={stats.size} className="count-tick">{sizeLabel(deck, stats.size)}</span>{tab !== 'lands' && <span className={deck.budgetDeck ? 'land-count' : undefined}>{` · ${fmt(stats.lands)} ${stats.lands === 1 ? 'land' : 'lands'}`}</span>}{swipes && <BudgetFigure deck={deck} stats={stats} />}{loading ? ` · ${loading}` : ''}</span>}
        </button>
        {!refining && (tab === 'deck' || tab === 'stats' || tab === 'overview') && <FeedbackButton variant="bar" onClick={openFeedback} />}
        {finishPill && <FinishPill open={100 - stats.size} onClick={() => setFinishing(true)} />}
        {feedTab && <SpiceControl />}
        <button className="link" onClick={() => setSearch(true)} aria-label="Add a card" title="Add a card (/)"><Icon name="addCard" /></button>
      </header>
      <span className="sr-only" role="status">{note?.text}</span>
      <LearnNoteWhy />
      <main className="content">
        <Lazy>
        {tab === 'swipe' && (branching ? <BranchView key={branch!.id} onLeave={endBranch} /> : cutting ? <CutView onOpenDeck={() => setTab('deck')} /> : deck.mode === 'upgrade' ? <UpgradeView /> : <SwipeView filter={{ kind: 'main' }} onOpenLands={() => setTab('lands')} onEditVision={() => { setRedo(true); setScreen('direction'); }} />)}
        {tab === 'stats' && <StatsView start={statsAt} />}
        {tab === 'lands' && <LandsView note={landsNote} onBack={() => setTab('swipe')} onHideNote={() => setLandsNote(false)} />}
        {refining && <CutView onOpenDeck={() => { setRefine(undefined); setTab('deck'); }} onRefill={refill} />}
        {tab === 'deck' && !refining && <DeckView onRefine={openRefine} />}
        {tab === 'overview' && inSettings && <DeckSettings onBack={() => setDeckSettings(false)} />}
        {tab === 'overview' && !inSettings && !refining && <OverviewView onRefine={openRefine} onSettings={() => setDeckSettings(true)} onEditVision={() => { setRedo(true); setScreen('direction'); }} onOpenStats={(at) => { setStatsAt(at); setTab('stats'); }} onReveal={() => setReveal(true)} onCut={() => goCut(deck.id)} />}
        </Lazy>
      </main>
      <nav className="tabbar">
        {tabs.map(([k, label]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setDeckSettings(false); setRefine(undefined); }}><Icon name={k} size={20} /><span>{label}</span></button>
        ))}
      </nav>
      {search && <SearchSheet onClose={() => setSearch(false)} />}
      {finishing && <Lazy quiet><FinishSheet onClose={() => setFinishing(false)} /></Lazy>}
      {reveal && stats && <Lazy quiet><RevealScreen deck={deck} stats={stats} onClose={() => setReveal(false)} onRefine={openRefine} onStyle={() => setScreen('style')} /></Lazy>}
      {showCmdr && <CommanderSheet names={deck.commanders} companion={deck.companion} onClose={() => setShowCmdr(false)} onBranch={(name) => { setShowCmdr(false); startBranch(name); }} />}
    </div>
  );
}

/**
 * The first "Loading…" while saved decks are read from the device. iPhone storage can stall until the
 * page reloads, so after tuning.network.bootStuckMs it offers Reload (it never starts without your decks).
 */
function BootLoading() {
  const [stuck] = useStuck('app start', undefined, tuning.network.bootStuckMs);
  return (
    <div className="loading"><div className="boot-loading">
      <span>Loading…</span>
      {stuck && <><span className="muted small">This is taking longer than usual.</span><button className="btn small" onClick={() => location.reload()}>Reload</button></>}
    </div></div>
  );
}
