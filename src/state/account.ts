import { create } from 'zustand';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { accounts, accountsOn, type ProviderId } from '../config/accounts';
import { setTier, type Tier } from '../engine/monetization';
import { changedDeckRows, cloudSettings, latestStamp, rowsToSnapshot, type DeckRow, type StateBlob } from '../engine/cloudSync';
import { useStore } from './store';
import { mergeSnapshot, type Snap } from './sync';
import { flushEvents, setEventSender, type AppEvent } from '../engine/events';
import { flushErrors, setErrorSender, type ErrorReport } from '../engine/errorLog';
import { cleanUsername, usernameProblem } from '../engine/username';
import { fetchWithTimeout, outlivesPage } from '../data/http';
import { captchaToken } from '../engine/captcha';
import { shareRefOf } from '../engine/share';

/**
 * Sign-in accounts. The app works fully signed out; signing in keeps decks and settings
 * in step across devices. The Supabase library only loads for people who sign in.
 *
 * Sync: pull rows changed since the last pull, merge (newer deck edit wins, deletes win
 * over older copies), then push decks edited since the last push. The first sign-in on a
 * device pulls everything and pushes every local deck, so nothing made signed out is lost.
 */

export interface AccountUser { id: string; name?: string; avatar?: string; email?: string; provider?: string; username?: string }

interface AccountState {
  /** guest = the automatic background account every visitor gets (anonymous); the UI treats it as signed out. */
  status: 'off' | 'checking' | 'signedOut' | 'guest' | 'signedIn';
  user?: AccountUser;
  tier: Tier;
  syncing: boolean;
  syncedAt?: number;
  error?: string;
}

export const useAccount = create<AccountState>(() => ({ status: accountsOn() ? 'checking' : 'off', tier: 'free', syncing: false }));

const AUTH_KEY = `sb-${new URL(accounts.url || 'https://x.invalid').hostname.split('.')[0]}-auth-token`;
const bookKey = (uid: string) => `sf-cloud:${uid}`;
interface Book { pulledAt?: string; pushedAt: number; statePushedAt: number; name?: string }
/** Every account that has synced on this browser, other than this one. */
export const otherAccounts = (keys: string[], uid: string): string[] =>
  keys.flatMap((k) => /^sf-cloud:([0-9a-f-]{36})$/.exec(k)?.[1] ?? []).filter((id) => id !== uid).slice(0, 20);
const readBook = (uid: string): Book => { try { return { pushedAt: 0, statePushedAt: 0, ...JSON.parse(localStorage.getItem(bookKey(uid)) || '{}') }; } catch { return { pushedAt: 0, statePushedAt: 0 }; } };
const writeBook = (uid: string, b: Book) => { try { localStorage.setItem(bookKey(uid), JSON.stringify(b)); } catch { /* storage full: next sync just sends more */ } };

let clientP: Promise<SupabaseClient> | undefined;
function client(): Promise<SupabaseClient> {
  clientP ??= import('@supabase/supabase-js').then(({ createClient }) => {
    // Every request gives up after accounts.requestTimeoutMs, so Browse, profiles and sync can't hang on a stalled connection.
    const timed: typeof fetch = (input, init) => (typeof input === 'string' || input instanceof URL ? fetchWithTimeout(String(input), outlivesPage(String(input), init), accounts.requestTimeoutMs) : fetch(input, init));
    const sb = createClient(accounts.url, accounts.key, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }, global: { fetch: timed } });
    sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || !session) { if (synced()) onSignedOut(); return; }
      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') void onSignedIn(session.user);
    });
    return sb;
  });
  return clientP;
}

function toUser(u: User): AccountUser {
  const m = u.user_metadata || {};
  return { id: u.id, name: m.full_name || m.name || m.custom_claims?.global_name, avatar: m.avatar_url || m.picture, email: u.email, provider: u.app_metadata?.provider };
}

const set = (p: Partial<AccountState>) => useAccount.setState(p);
/** Has a server account right now (real or guest), so sync runs. */
const synced = () => { const st = useAccount.getState().status; return st === 'signedIn' || st === 'guest'; };

/** Everyone gets their data saved (Matt 2026-12-12): no session yet = quietly start a guest account. */
async function startGuest() {
  if (!accounts.guests) { set({ status: 'signedOut' }); return; }
  try {
    const sb = await client();
    const { error } = await sb.auth.signInAnonymously({ options: { captchaToken: await captchaToken(true) } });
    if (error) set({ status: 'signedOut' });
  } catch { set({ status: 'signedOut' }); }
}

/** Called once after the local store has loaded. Cheap when signed out: no library, no network. */
export async function initAccount() {
  if (!accountsOn()) return;
  const returning = /[?&#](code|error_description)=/.test(location.search + location.hash);
  let hasSession = false;
  try { hasSession = !!localStorage.getItem(AUTH_KEY); } catch { /* private mode */ }
  if (!returning && !hasSession) {
    // Don't slow the first screen: start the guest account a moment later. A shared deck's page starts it
    // at once, because many people only glance at the deck and their visit can't be saved without an account.
    set({ status: 'signedOut' });
    setTimeout(() => void startGuest(), shareRefOf(location) ? 0 : 2500);
    return;
  }
  try {
    const sb = await client();
    const { data, error } = await sb.auth.getSession();
    if (returning) cleanUrl();
    if (error) set({ error: 'Sign-in didn’t finish. Try again.' });
    if (!data.session) await startGuest();
  } catch {
    set({ status: 'signedOut', error: 'Couldn’t reach the account server.' });
  }
}

function cleanUrl() {
  const u = new URL(location.href);
  for (const k of ['code', 'error', 'error_code', 'error_description', 'state']) u.searchParams.delete(k);
  history.replaceState(history.state, '', u.pathname + u.search + (u.hash.includes('access_token') || u.hash.includes('error') ? '' : u.hash));
}

let started = '';
async function onSignedIn(u: User) {
  const user = toUser(u);
  set({ status: u.is_anonymous ? 'guest' : 'signedIn', user, error: undefined });
  if (started === u.id) return;
  started = u.id;
  if (!u.is_anonymous) { void loadProfile(u.id); void sendMyBrowsers(u.id); }
  setEventSender(sendEvents);
  setErrorSender(sendErrors);
  flushOnLeave();
  await syncAccount();
  watchChanges();
}

function onSignedOut() {
  started = '';
  setEventSender(undefined);
  setErrorSender(undefined);
  setTier('free');
  set({ status: 'signedOut', user: undefined, tier: 'free', syncedAt: undefined });
}

/** The guest accounts this browser had before signing in, so App Stats doesn't count Matt's own as visitors.
 * Sent only when there are new ones; the server ignores it from anyone who can't see App Stats. */
async function sendMyBrowsers(uid: string) {
  const sentKey = `sf-browsers:${uid}`;
  try {
    const ids = otherAccounts(Object.keys(localStorage), uid);
    if (!ids.length || localStorage.getItem(sentKey) === String(ids.length)) return;
    await rpc('my_browsers', { p_guests: ids });
    localStorage.setItem(sentKey, String(ids.length));
  } catch { /* offline, or the server doesn't have it yet: next visit */ }
}

async function loadProfile(uid: string) {
  const sb = await client();
  const { data } = await sb.from('profiles').select('display_name, avatar_url, tier, username').eq('id', uid).maybeSingle();
  if (!data) return;
  const tier: Tier = data.tier === 'supporter' ? 'supporter' : 'free';
  setTier(tier);
  const cur = useAccount.getState().user;
  set({ tier, user: cur && { ...cur, name: data.display_name || cur.name, avatar: data.avatar_url || cur.avatar, username: data.username || undefined } });
}

export async function signIn(provider: ProviderId) {
  set({ error: undefined });
  const sb = await client();
  const redirectTo = location.origin + location.pathname;
  const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo } });
  if (error) set({ error: error.message });
}

/* SwipeForge accounts: email + password (Matt 2026-12-12). The confirm and reset emails carry a
 * code typed into the app, so they work on any device and inside the iPhone home-screen app. */
export type CodeKind = 'signup' | 'recovery';

/** What passwordSignIn says when the account never typed its emailed code; the form then opens the code step. */
export const UNCONFIRMED = 'Confirm your email first.';

const friendly = (m: string) =>
  /captcha/i.test(m) ? 'We couldn’t check that you’re a person. Try again, or turn off your ad blocker.'
  : /invalid login/i.test(m) ? 'Wrong email or password.'
  : /not confirmed/i.test(m) ? UNCONFIRMED
  : /already registered|already exists/i.test(m) ? 'That email already has an account. Sign in instead.'
  : /expired|invalid.*(otp|token)|token.*(expired|invalid)/i.test(m) ? 'That code didn’t work. Check it or send a new one.'
  : /rate limit|too many|security purposes/i.test(m) ? 'Too many tries. Wait a minute and try again.'
  : /password/i.test(m) ? m
  : 'Something went wrong. Try again.';

async function run<R extends { error: { message: string } | null }>(fn: (sb: SupabaseClient) => Promise<R>): Promise<R> {
  const res = await fn(await client());
  if (res.error) throw new Error(friendly(res.error.message));
  return res;
}

export const passwordSignIn = (email: string, password: string) =>
  run(async (sb) => sb.auth.signInWithPassword({ email: email.trim(), password, options: { captchaToken: await captchaToken() } }));

/** Returns true when the account still needs its email code. */
export async function signUp(email: string, password: string, username?: string): Promise<boolean> {
  const name = username ? cleanUsername(username) : undefined;
  const { data } = await run(async (sb) => sb.auth.signUp({ email: email.trim(), password, options: { ...(name && { data: { username: name } }), captchaToken: await captchaToken() } }));
  // Supabase hides whether an email is taken: a known address comes back with no identities.
  if (data.user && !data.user.identities?.length) throw new Error(friendly('already registered'));
  return !data.session;
}

/** Email a fresh confirm code ('signup') or a password reset code ('recovery'). */
export async function sendCode(email: string, kind: CodeKind) {
  const e = email.trim();
  if (kind === 'recovery') await run(async (sb) => sb.auth.resetPasswordForEmail(e, { captchaToken: await captchaToken() }));
  else await run(async (sb) => sb.auth.resend({ type: 'signup', email: e, options: { captchaToken: await captchaToken() } }));
}

/** Check a code; signs you in. */
export const verifyCode = (email: string, code: string, kind: CodeKind) =>
  run((sb) => sb.auth.verifyOtp({ email: email.trim(), token: code.replace(/\s/g, ''), type: kind }));

export const setPassword = (password: string) => run((sb) => sb.auth.updateUser({ password }));

/** Is this @handle free? Taken, reserved or badly formed names come back false. Your own counts as free. */
export async function usernameAvailable(name: string): Promise<boolean> {
  const u = cleanUsername(name);
  if (usernameProblem(u)) return false;
  const sb = await client();
  const { data, error } = await sb.rpc('username_available', { name: u });
  if (error) throw new Error('Couldn’t check that name. Try again.');
  return data === true;
}

/** Change your own username (RLS lets each user update only their own row). */
export async function setUsername(name: string) {
  const uid = useAccount.getState().user?.id;
  if (!uid) return;
  const u = cleanUsername(name);
  const bad = usernameProblem(u);
  if (bad) throw new Error(bad);
  if (!(await usernameAvailable(u))) throw new Error('That username is taken.');
  const sb = await client();
  const { error } = await sb.from('profiles').update({ username: u }).eq('id', uid);
  if (error) throw new Error(error.code === '23505' ? 'That username is taken.' : 'Couldn’t save the username.');
  const cur = useAccount.getState().user;
  if (cur) set({ user: { ...cur, username: u } });
}

/** Profile photo: stored at avatars/<uid>/avatar.webp (public read, owner-only write). */
export async function uploadAvatar(blob: Blob) {
  const uid = useAccount.getState().user?.id;
  if (!uid) return;
  const sb = await client();
  const path = `${uid}/avatar.webp`;
  const { error } = await sb.storage.from('avatars').upload(path, blob, { upsert: true, contentType: blob.type || 'image/webp', cacheControl: '3600' });
  if (error) throw new Error('Couldn’t upload the photo.');
  const url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl + `?v=${Date.now()}`;
  await sb.from('profiles').update({ avatar_url: url }).eq('id', uid);
  const cur = useAccount.getState().user;
  if (cur) set({ user: { ...cur, avatar: url } });
}

export async function removeAvatar() {
  const uid = useAccount.getState().user?.id;
  if (!uid) return;
  const sb = await client();
  await sb.storage.from('avatars').remove([`${uid}/avatar.webp`]);
  await sb.from('profiles').update({ avatar_url: null }).eq('id', uid);
}

/* ---------- shared deck links (engine/share.ts) ---------- */

/** One call at a time per deck. Two first shares of the same deck at once would trip over each other on the server. */
const turns = new Map<string, Promise<unknown>>();
function inTurn<T>(deckId: string, work: () => Promise<T>): Promise<T> {
  const next = (turns.get(deckId) ?? Promise.resolve()).then(work, work);
  turns.set(deckId, next.catch(() => undefined));
  return next;
}

/** Some server account to act as: a visitor without one gets a guest account first. */
async function needSession() {
  const sb = await client();
  const { data } = await sb.auth.getSession();
  if (data.session) return;
  if (!accounts.guests) throw new Error('signed out');
  const { error } = await sb.auth.signInAnonymously({ options: { captchaToken: await captchaToken() } });
  if (error) throw new Error(error.message);
}

/** Publish (or refresh) a deck's share; returns its short id. Needs a server account, so a visitor without one gets a guest account first. */
export const publishShare = (deckId: string, data: object): Promise<string> => inTurn(deckId, async () => {
  await needSession();
  const sb = await client();
  const { data: id, error } = await sb.rpc('share_deck', { p_deck_id: deckId, p_data: data });
  if (error || typeof id !== 'string') throw new Error(error?.message || 'no id');
  return id;
});

/** Read a share by id; anyone can, signed in or not. undefined = no such share; throws when the server can't be reached. */
export async function fetchShare(id: string): Promise<unknown> {
  const sb = await client();
  const { data, error } = await sb.rpc('shared_deck', { p_id: id });
  if (error) throw new Error(error.message);
  return data ?? undefined;
}

/** Stop sharing a deck: its link stops working. */
export const unpublishShare = (deckId: string): Promise<void> => inTurn(deckId, async () => {
  const sb = await client();
  const { error } = await sb.rpc('unshare_deck', { p_deck_id: deckId });
  if (error) throw new Error(error.message);
});

/* ---------- public decks, Browse and profiles (engine/publicDecks.ts) ---------- */

async function rpc(fn: string, args?: Record<string, unknown>): Promise<unknown> {
  const sb = await client();
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
}

/** Publish (listed) or unpublish one of my shared decks, and set its primer. */
export const publishDeck = (deckId: string, listed: boolean, primer?: string) => rpc('publish_deck', { p_deck_id: deckId, p_listed: listed, p_primer: primer ?? null });
export const myShare = (deckId: string) => rpc('my_share', { p_deck_id: deckId });
export const deckPage = (id: string) => rpc('deck_page', { p_id: id });
export const likeDeck = (id: string, on: boolean) => rpc('like_deck', { p_id: id, p_on: on });
/** Views and forks need some server account; every visitor has a guest one, so this quietly skips when there's none. */
export async function countDeck(id: string, what: 'view' | 'fork') {
  const sb = await client();
  const { data } = await sb.auth.getSession();
  if (!data.session) return;
  await sb.rpc(what === 'view' ? 'view_deck' : 'fork_deck', { p_id: id });
}
export const browseDecks = (commander: string, sort: 'top' | 'new', offset = 0) => rpc('browse_decks', { p_commander: commander || null, p_sort: sort, p_limit: 24, p_offset: offset });
export const browseCommanders = () => rpc('browse_commanders', { p_limit: 24 });
export const publicProfile = (username: string) => rpc('public_profile', { p_username: username });
export const myLikedDecks = () => rpc('my_liked_decks');

/* ---------- reporting, blocking, moderation (engine/safety.ts) ---------- */

export const reportDeck = async (id: string, reason: string, note: string) => { await needSession(); return rpc('report_deck', { p_id: id, p_reason: reason, p_note: note }); };
export const reportBuilder = async (username: string, reason: string, note: string) => { await needSession(); return rpc('report_builder', { p_username: username, p_reason: reason, p_note: note }); };
export const blockBuilder = (username: string, on: boolean) => rpc('block_builder', { p_username: username, p_on: on });
export const myBlocks = () => rpc('my_blocks');
/** Moderators only; null for everyone else. */
export const modOpen = () => rpc('mod_open');
export const modReports = () => rpc('mod_reports');
/** Take a deck down, or keep it (which also puts it back up). */
export const modDeck = (id: string, down: boolean) => rpc('mod_deck', { p_id: id, p_down: down });
export const modBuilder = (who: string, suspend: boolean) => rpc('mod_builder', { p_who: who, p_suspend: suspend });

/* ---------- comments and following (engine/social.ts) ---------- */

export const commentsPage = (id: string, before?: number) => rpc('comments_page', { p_id: id, p_before: before ?? null });
export const addComment = (id: string, body: string) => rpc('add_comment', { p_id: id, p_body: body });
export const deleteComment = (comment: number) => rpc('delete_comment', { p_comment: comment });
export const reportComment = async (comment: number) => { await needSession(); return rpc('report_comment', { p_comment: comment }); };
export const setCommentsOff = (id: string, off: boolean) => rpc('set_comments_off', { p_id: id, p_off: off });
export const builderState = (username: string) => rpc('builder_state', { p_username: username });
export const followBuilder = (username: string, on: boolean) => rpc('follow_builder', { p_username: username, p_on: on });
export const followingDecks = (offset = 0) => rpc('following_decks', { p_limit: 24, p_offset: offset });
export const myComments = () => rpc('my_comments');
/** Counts since the given times (ms). */
export const socialNews = (comments: number, decks: number) => rpc('social_news', { p_comments: comments, p_decks: decks });
/** Moderators only; null for everyone else. */
export const modComments = () => rpc('mod_comments');
export const modComment = (comment: number, keep: boolean) => rpc('mod_comment', { p_comment: comment, p_keep: keep });
export const modMute = (username: string, on: boolean) => rpc('mod_mute', { p_username: username, p_on: on });

/* ---------- App Stats (engine/appStats.ts): totals only Matt can read; the server decides ---------- */

export const canSeeStats = async () => (await rpc('can_see_stats')) === true;
export const appStats = (days: number, withoutMe: boolean) =>
  rpc('app_stats', { p_days: days, p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', p_without_me: withoutMe });
/** New people and how far each got. undefined until the server has it (20261229_app_visitors.sql). */
export const appVisitors = (days: number) =>
  rpc('app_visitors', { p_days: days, p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' })
    .catch((e) => { if (/could not find the function|does not exist/i.test(String(e))) return undefined; throw e; });

/** "This Is Me" / "Not Me" on one New Visitors row. */
export const markVisitor = (key: string, mine: boolean) => rpc('mark_visitor', { p_key: key, p_mine: mine });

export async function signOut() {
  const sb = await client();
  await syncAccount().catch(() => undefined); // last changes up first
  await sb.auth.signOut();
  onSignedOut();
  void startGuest();
}

/** Deletes the account and its cloud copy. Decks on this device stay. */
export async function deleteAccount() {
  const sb = await client();
  const uid = useAccount.getState().user?.id;
  const { error } = await sb.rpc('delete_my_account');
  if (error) throw new Error(error.message);
  if (uid) try { localStorage.removeItem(bookKey(uid)); } catch { /* ignore */ }
  await sb.auth.signOut({ scope: 'local' });
  onSignedOut();
  void startGuest();
}

let applying = false;
let running: Promise<void> | undefined;
let again = false;

/** Pull, merge, push. Overlapping calls fold into one follow-up run. */
export function syncAccount(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      do { again = false; await syncOnce(); } while (again);
    } finally { running = undefined; }
  })();
  return running;
}

async function syncOnce() {
  const uid = useAccount.getState().user?.id;
  if (!uid) return;
  set({ syncing: true });
  try {
    const sb = await client();
    const book = readBook(uid);
    const first = !book.pulledAt && book.pushedAt === 0; // this device's first sync with this account

    // Pull what changed elsewhere.
    let q = sb.from('decks').select('id, data, updated_at, deleted_at, synced_at');
    if (book.pulledAt) q = q.gt('synced_at', book.pulledAt);
    const [decksRes, stateRes] = await Promise.all([q, sb.from('user_state').select('data, saved_at, synced_at').maybeSingle()]);
    if (decksRes.error) throw decksRes.error;
    if (stateRes.error) throw stateRes.error;
    const rows = (decksRes.data || []) as DeckRow[];
    const state = stateRes.data as { data: StateBlob; saved_at: number; synced_at: string } | null;
    const remoteStateNewer = !!state && state.saved_at > book.statePushedAt;
    if (rows.length || remoteStateNewer) {
      applying = true;
      try {
        const ahead = mergeSnapshot(rowsToSnapshot(rows, remoteStateNewer ? state : null) as unknown as Snap, { settingsNewer: remoteStateNewer, stamp: false });
        if (remoteStateNewer && ahead) stateDirty = true;
      } finally { applying = false; }
    }
    book.pulledAt = latestStamp(rows, book.pulledAt);
    if (remoteStateNewer) book.statePushedAt = state!.saved_at;

    // Push what changed here.
    const s = useStore.getState();
    const pushAt = Date.now();
    const up = changedDeckRows(s.decks, s.settings.deletedDecks, book.pushedAt).map((r) => ({ ...r, user_id: uid }));
    for (let i = 0; i < up.length; i += 25) {
      const { error } = await sb.from('decks').upsert(up.slice(i, i + 25));
      if (error) throw error;
    }
    book.pushedAt = pushAt;
    if (stateDirty || first || !state) {
      const blob: StateBlob = { favorites: s.favorites, packages: s.packages, baseline: s.baseline, settings: cloudSettings(s.settings) };
      const { error } = await sb.from('user_state').upsert({ user_id: uid, data: blob, saved_at: pushAt });
      if (error) throw error;
      book.statePushedAt = pushAt;
      stateDirty = false;
    }
    // Our own writes come back on the next pull; that's harmless (same data) and keeps the clock server-side.
    const name = s.settings.profileName?.trim();
    if (name && name !== book.name) {
      await sb.from('profiles').update({ display_name: name.slice(0, 40) }).eq('id', uid);
      book.name = name;
    }
    writeBook(uid, book);
    set({ syncedAt: Date.now(), error: undefined });
  } catch (e) {
    set({ error: 'Sync didn’t go through. It’ll retry.' });
    console.warn('account sync', e);
  } finally {
    set({ syncing: false });
  }
}

/** Activity log rows (insert-only for users; only Matt reads them, via the insights schema). */
async function sendEvents(batch: AppEvent[]) {
  const sb = await client();
  const { error } = await sb.from('events').insert(batch.map((e) => ({ kind: e.kind, at: e.at, deck_id: e.deck_id, commander: e.commander, card: e.card, data: e.data })), { defaultToNull: false });
  if (error) throw error;
}

let leaving = false;
/** Send what's waiting when the app is left. Set up before the first sync, which a short visit doesn't wait for. */
function flushOnLeave() {
  if (leaving) return;
  leaving = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    void flushEvents();
    void flushErrors();
  });
}

async function sendErrors(batch: ErrorReport[]) {
  const sb = await client();
  const { error } = await sb.from('app_errors').insert(batch.map((e) => ({ kind: e.kind, at: e.at, message: e.message, place: e.place, version: e.version, device: e.device, browser: e.browser, online: e.online, data: e.data })), { defaultToNull: false });
  if (error) throw error;
}

let stateDirty = false;
let watching = false;
let pushTimer: ReturnType<typeof setTimeout> | undefined;
let lastPull = 0;

/** Push a few seconds after edits; pull when the app comes back to the front. */
function watchChanges() {
  if (watching) return;
  watching = true;
  useStore.subscribe((s, prev) => {
    if (applying || !synced()) return;
    const decks = s.decks !== prev.decks;
    const other = s.settings !== prev.settings || s.favorites !== prev.favorites || s.packages !== prev.packages || s.baseline !== prev.baseline;
    if (!decks && !other) return;
    if (other) stateDirty = true;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => void syncAccount(), accounts.pushDebounceMs);
  });
  const wake = () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastPull < accounts.pullEveryMs) return;
    lastPull = Date.now();
    void syncAccount();
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', () => void syncAccount());
  // Leaving the app: send pending edits now rather than in 4 seconds.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    if (pushTimer) { clearTimeout(pushTimer); pushTimer = undefined; void syncAccount(); }
  });
}
