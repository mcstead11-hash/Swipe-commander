import { useCallback, useEffect, useRef, useState } from 'react';
import type { Card, Deck } from '../data/types';
import { cached, getCards, shown } from '../data/cards';
import { useAccount } from '../state/account';
import { tuning } from '../config/tuning';
import { accounts } from '../config/accounts';
import {
  PRIMER_MAX, primerParagraphs, readMeta, readMyShare, readProfile, readTiles, shortCount,
  type BrowseTab, type DeckMeta, type DeckTile, type MyShare, type PublicProfile,
} from '../engine/publicDecks';
import { setWaiting } from '../engine/autoPublish';
import { Icon } from './Icons';
import { Reports, SafetyMenu, useOpenReports } from './Safety';
import { SignInSheet, UsernameEditor } from './Account';
import { useStore } from '../state/store';
import { readFollowing } from '../engine/social';
import { FollowButton, markSeen, MyComments, PubAvatar, useBuilder, useSocialNews } from './Social';
import { CardPicker, regularCommander } from './Setup';

/**
 * Public decks (Matt 2026-12-13): Publish in the Share sheet, likes/views/primer on a shared deck's page,
 * Browse (by commander, Top / New / Liked) and @username profiles. Everything fails quietly to nothing
 * when the server can't be reached, so share links keep working on their own.
 */

const acct = () => import('../state/account');
const artOf = (c?: Card) => (c && shown(c))?.images[0]?.replace('/normal/', '/art_crop/');
const joinedText = (t: number) => (t ? new Date(t).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : '');

/** ♥ 12 · 👁 340 · forks 5 */
function Counts({ likes, views, forks }: { likes: number; views: number; forks: number }) {
  return (
    <span className="pub-counts">
      <span title="Likes"><Icon name="heart" size={14} />{shortCount(likes)}</span>
      <span title="Views"><Icon name="eye" size={14} />{shortCount(views)}</span>
      {forks > 0 && <span title="Forks"><Icon name="fork" size={14} />{shortCount(forks)}</span>}
    </span>
  );
}

/* ---------- Share sheet: Publish ---------- */

/** Under the share link: put the deck in Browse and on your profile, with a primer. */
export function PublishPanel({ deck }: { deck: Deck }) {
  const { status, user } = useAccount();
  const [mine, setMine] = useState<MyShare | null>();
  const [primer, setPrimer] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [signIn, setSignIn] = useState(false);
  const closeSignIn = useCallback(() => setSignIn(false), []);
  const updateDeck = useStore((s) => s.updateDeck);

  useEffect(() => {
    if (!accounts.publicDecks) return;
    let live = true;
    acct().then((m) => m.myShare(deck.id)).then((raw) => {
      if (!live) return;
      const s = readMyShare(raw) ?? null;
      setMine(s);
      setPrimer(s?.primer ?? '');
      if (s && !!deck.published !== s.listed) updateDeck({ published: s.listed });
    }).catch(() => { if (live) setMine(null); });
    return () => { live = false; };
  }, [deck.id, deck.shareId]);

  if (!mine) return null; // not shared yet, or the server doesn't do publishing
  const flash = (t: string) => { setNote(t); setTimeout(() => setNote(''), 2500); };
  const save = async (listed: boolean, text = primer) => {
    setBusy(true);
    try {
      const s = readMyShare(await (await acct()).publishDeck(deck.id, listed, text));
      if (s) {
        setMine(s); setPrimer(s.primer ?? '');
        // Your choice here is also the deck's Private setting.
        if (s.listed !== mine.listed) { setWaiting(deck.id, undefined); updateDeck({ published: s.listed, private: s.listed ? undefined : true }); }
      }
      flash(listed !== mine.listed ? (listed ? 'Published' : 'Unpublished') : 'Saved');
    } catch (e) {
      flash(/username/.test(String(e)) ? 'Pick a username in Profile first.' : 'Couldn’t reach the server. Try again.');
    } finally { setBusy(false); }
  };

  const member = status === 'signedIn';
  const username = user?.username;
  return (
    <section className="publish">
      <h5>Publish</h5>
      {!member ? (
        <p className="muted small">Sign in to publish this deck in Browse. <button className="link small" onClick={() => setSignIn(true)}>Sign In</button></p>
      ) : !username ? (
        <>
          <p className="muted small">Pick a username to publish this deck. It shows as the builder in Browse.</p>
          <UsernameEditor startOpen />
        </>
      ) : (
        <>
          {mine.down ? <p className="muted small">SwipeForge took this deck out of Browse. Think that’s a mistake? Send Feedback from Profile.</p> : <label className="toggle">
            <input type="checkbox" checked={mine.listed} disabled={busy} onChange={(e) => void save(e.target.checked)} />
            Show in Browse and on @{username}
          </label>}
          {mine.listed && <div className="muted small publish-counts"><Counts likes={mine.likes} views={mine.views} forks={mine.forks} /></div>}
          <label className="field">Primer
            <textarea className="input primer-input" rows={5} maxLength={PRIMER_MAX} value={primer} placeholder="How it plays, how it wins, cards to watch for"
              onChange={(e) => setPrimer(e.target.value)} />
          </label>
          {primer.trim() !== (mine.primer ?? '') && <button className="btn ghost" disabled={busy} onClick={() => void save(mine.listed)}>Save Primer</button>}
        </>
      )}
      {note && <p className="muted small" role="status">{note}</p>}
      {signIn && <SignInSheet onClose={closeSignIn} />}
    </section>
  );
}

/* ---------- Shared deck page: author, likes, primer ---------- */

/** Loads the public side of a shared deck and counts the view. undefined while loading or when unpublished/offline. */
export function useDeckMeta(id: string | undefined) {
  const [meta, setMeta] = useState<DeckMeta>();
  useEffect(() => {
    if (!id || !accounts.publicDecks) return;
    let live = true;
    acct().then(async (m) => {
      const got = readMeta(await m.deckPage(id));
      if (!live || !got) return;
      setMeta(got);
      if (got.listed && !got.mine) void m.countDeck(id, 'view').catch(() => undefined);
    }).catch(() => undefined);
    return () => { live = false; };
  }, [id]);
  return [meta, setMeta] as const;
}

/** Byline + like button under a published deck's header. */
export function DeckByline({ id, meta, setMeta, onProfile, comments, onComments }: { comments?: number; onComments?: () => void; id: string; meta: DeckMeta; setMeta: (m: DeckMeta) => void; onProfile: (u: string) => void }) {
  const status = useAccount((s) => s.status);
  const [signIn, setSignIn] = useState(false);
  const closeSignIn = useCallback(() => setSignIn(false), []);
  const like = async () => {
    if (status !== 'signedIn') { setSignIn(true); return; }
    const on = !meta.liked;
    setMeta({ ...meta, liked: on, likes: Math.max(0, meta.likes + (on ? 1 : -1)) });
    try {
      const n = await (await acct()).likeDeck(id, on);
      if (typeof n === 'number') setMeta({ ...meta, liked: on, likes: n });
    } catch { setMeta(meta); }
  };
  return (
    <div className="pub-byline">
      {meta.by
        ? <button className="pub-by" onClick={() => onProfile(meta.by!)}><PubAvatar name={meta.by} src={meta.avatar} /><span>@{meta.by}</span></button>
        : <span />}
      <Counts likes={meta.likes} views={meta.views} forks={meta.forks} />
      {comments !== undefined && <button className="pub-to-comments" onClick={onComments} aria-label="Go to comments"><Icon name="comment" size={15} />{shortCount(comments)}</button>}
      {!meta.mine && (
        <button className={'pub-like' + (meta.liked ? ' on' : '')} onClick={like} aria-pressed={meta.liked} aria-label={meta.liked ? 'Unlike' : 'Like'}>
          <Icon name="heart" size={18} />{meta.liked ? 'Liked' : 'Like'}
        </button>
      )}
      {signIn && <SignInSheet onClose={closeSignIn} />}
    </div>
  );
}

export function Primer({ text }: { text: string }) {
  return (
    <section className="pub-primer">
      <h5>Primer</h5>
      {primerParagraphs(text).map((p, i) => <p key={i}>{p}</p>)}
    </section>
  );
}

/* ---------- deck tiles (Browse, profiles) ---------- */

function TileList({ tiles, onOpen, showBy = true }: { tiles: DeckTile[]; onOpen: (id: string) => void; showBy?: boolean }) {
  const [, redraw] = useState(0);
  useEffect(() => {
    let live = true;
    void getCards([...new Set(tiles.flatMap((t) => t.commanders))]).then(() => { if (live) redraw((n) => n + 1); });
    return () => { live = false; };
  }, [tiles]);
  return (
    <ul className="hm-rows pub-tiles">
      {tiles.map((t) => {
        const arts = t.commanders.map((n) => artOf(cached(n))).filter(Boolean) as string[];
        const cmdr = t.commanders.join(' + ');
        return (
          <li key={t.id} onClick={() => onOpen(t.id)}>
            <div className="hm-thumb" aria-hidden>{arts.map((a) => <span key={a} style={{ backgroundImage: `url("${a}")` }} />)}</div>
            <div className="hm-row-body">
              <b>{t.name}</b>
              {t.name !== cmdr && <span className="hm-cmdr">{cmdr}</span>}
              <span className="deck-meta">
                {showBy && t.by && <span className="pub-tile-by">@{t.by}</span>}
                <span className="deck-pill">{t.format === 'pauper' ? 'Pauper' : `Bracket ${t.bracket}`}</span>
                <Counts likes={t.likes} views={t.views} forks={t.forks} />
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- Browse ---------- */

type BrowseLoad = { state: 'loading' } | { state: 'offline' } | { state: 'ok'; tiles: DeckTile[]; more: boolean };

export function BrowseScreen({ initial = '', tab: sort, onTab: setSort, onHome, onOpen, onUser }: {
  initial?: string; tab: BrowseTab; onTab: (t: BrowseTab) => void; onHome: () => void; onUser: (username: string) => void;
  /** comments = open the deck at its comments. */
  onOpen: (id: string, comments?: boolean) => void;
}) {
  const [reports, setReports] = useOpenReports(); // moderators only
  const news = useSocialNews();
  const member = useAccount((s) => s.status === 'signedIn');
  const [commander, setCommander] = useState(initial);
  const [picked, setPicked] = useState<Card>();
  const [following, setFollowing] = useState(0);
  const [load, setLoad] = useState<BrowseLoad>({ state: 'loading' });
  const [tries, setTries] = useState(0);
  const [top, setTop] = useState<{ name: string; decks: number }[]>([]);
  const [signIn, setSignIn] = useState(false);
  const closeSignIn = useCallback(() => setSignIn(false), []);

  const own = sort !== 'top' && sort !== 'new'; // tabs about you: need an account
  const talk = sort === 'comments' || sort === 'reports';
  const pickable = !own || sort === 'liked'; // tabs the commander filter works on
  const [looked] = useState(() => new Set<BrowseTab>());
  looked.add(sort); // its count is old news
  const count = (n?: number) => (n ? ` ${n}` : '');
  const tabs = [['top', 'Top'], ['new', 'New'], ...(accounts.social ? [['following', 'Following']] : []), ['liked', 'Liked'],
    ...(accounts.social && member ? [['comments', 'Comments' + (looked.has('comments') ? '' : count(news?.comments))]] : []),
    ...(reports !== undefined ? [['reports', 'Reports' + count(reports)]] : [])] as [BrowseTab, string][];
  // On a phone the later tabs start off the edge: bring the chosen one in.
  const tabRow = useRef<HTMLDivElement>(null);
  useEffect(() => { tabRow.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [sort, reports !== undefined]);

  useEffect(() => {
    acct().then((m) => m.browseCommanders()).then((raw) => {
      if (Array.isArray(raw)) setTop(raw.filter((r) => r && typeof r.name === 'string').map((r) => ({ name: String(r.name).slice(0, 160), decks: Number(r.decks) || 0 })));
    }).catch(() => undefined);
  }, []);
  useEffect(() => { if (initial) void getCards([initial]).then((db) => setPicked([...db.values()][0])); }, [initial]);

  const fetchPage = useCallback(async (offset: number) => {
    if (talk) return []; // their own lists (ui/Social.tsx, ui/Safety.tsx)
    const m = await acct();
    if (sort === 'following') {
      const f = readFollowing(await m.followingDecks(offset));
      setFollowing(f.following);
      if (!offset) markSeen('decks');
      return f.decks;
    }
    const raw = sort === 'liked' ? await m.myLikedDecks() : await m.browseDecks(commander, sort, offset);
    return readTiles(raw);
  }, [commander, sort, talk]);

  useEffect(() => {
    if (own && !member) { setLoad({ state: 'ok', tiles: [], more: false }); return; }
    let live = true;
    setLoad({ state: 'loading' });
    fetchPage(0).then((tiles) => { if (live) setLoad({ state: 'ok', tiles, more: sort !== 'liked' && tiles.length >= 24 }); })
      .catch(() => { if (live) setLoad({ state: 'offline' }); });
    return () => { live = false; };
  }, [fetchPage, sort, member, tries]);

  const more = async () => {
    if (load.state !== 'ok') return;
    try {
      const next = await fetchPage(load.tiles.length);
      setLoad({ state: 'ok', tiles: [...load.tiles, ...next.filter((t) => !load.tiles.some((x) => x.id === t.id))], more: next.length >= 24 });
    } catch { /* keep what's shown */ }
  };
  const pickCommander = (name: string, card?: Card) => { setCommander(name); setPicked(card); if (own) setSort('top'); };
  const tiles = load.state === 'ok' ? (sort === 'liked' && commander ? load.tiles.filter((t) => t.commanders.some((c) => c.toLowerCase() === commander.toLowerCase())) : load.tiles) : [];

  return (
    <div className="pad browse">
      <div className="subhead"><button className="link home-btn" onClick={onHome} aria-label="Home"><Icon name="home" size={18} /> Home</button><span>Browse Decks</span></div>
      {pickable && <CardPicker label="Commander" value={picked} onPick={(c) => pickCommander(c?.name ?? '', c)} query="is:commander" keep={regularCommander} />}
      {pickable && !commander && top.length > 0 && (
        <div className="chips pub-top">{top.slice(0, 12).map((c) => (
          <button key={c.name} className="chip" onClick={() => { pickCommander(c.name); void getCards([c.name]).then((db) => setPicked([...db.values()][0])); }}>{c.name} <span className="muted">{c.decks}</span></button>
        ))}</div>
      )}
      <div className="hm-chips pub-sort" role="tablist" ref={tabRow}>
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={sort === k} className={'hm-chip' + (sort === k ? ' on' : '')} onClick={() => setSort(k)}>{label}</button>
        ))}
      </div>
      {sort === 'comments' && member && <MyComments onOpen={(id) => onOpen(id, true)} />}
      {sort === 'reports' && <Reports onOpen={onOpen} onUser={onUser} onCount={setReports} />}
      {!talk && load.state === 'loading' && <p className="muted">Loading decks…</p>}
      {load.state === 'offline' && <><p className="muted">Couldn’t load decks. Check your connection.</p><button className="btn small" onClick={() => setTries((n) => n + 1)}>Try Again</button></>}
      {load.state === 'ok' && !(talk && member) && !tiles.length && (
        own && !member
          ? <p className="muted">{sort === 'following' ? 'Sign in to follow builders and see their decks here.' : sort === 'liked' ? 'Sign in to like decks and find them here.' : 'Sign in to see this.'} <button className="link" onClick={() => setSignIn(true)}>Sign In</button></p>
          : <p className="muted">{sort === 'liked' ? 'Decks you like show up here.' : sort === 'following' ? (following ? 'No published decks from builders you follow yet.' : 'Tap a builder’s name on their deck to follow them. Their decks show up here.') : commander ? `No published ${commander} decks yet. Publish yours from Share Deck.` : 'No published decks yet. Publish yours from Share Deck.'}</p>
      )}
      <TileList tiles={tiles} onOpen={onOpen} />
      {load.state === 'ok' && load.more && <button className="btn ghost wide" onClick={more}>Show More</button>}
      {signIn && <SignInSheet onClose={closeSignIn} />}
    </div>
  );
}

/* ---------- @username profile ---------- */

type ProfileLoad = { state: 'loading' } | { state: 'missing' } | { state: 'offline' } | { state: 'ok'; p: PublicProfile };

export function UserScreen({ username, onHome, onOpen }: { username: string; onHome: () => void; onOpen: (id: string) => void }) {
  const [load, setLoad] = useState<ProfileLoad>({ state: 'loading' });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setLoad({ state: 'loading' });
    acct().then((m) => m.publicProfile(username)).then((raw) => {
      if (!live) return;
      const p = readProfile(raw);
      setLoad(p ? { state: 'ok', p } : { state: 'missing' });
    }).catch(() => { if (live) setLoad({ state: 'offline' }); });
    return () => { live = false; };
  }, [username, tries]);
  const p = load.state === 'ok' ? load.p : undefined;
  const [builder, setBuilder] = useBuilder(username, p?.blocked);
  return (
    <div className="pad pub-user">
      <div className="subhead"><button className="link home-btn" onClick={onHome} aria-label="Home"><Icon name="home" size={18} /> Home</button><span>Builder</span>
        {p?.safety && !p.mine && <SafetyMenu by={p.username} blocked={p.blocked} onBlocked={(blocked) => setLoad({ state: 'ok', p: { ...p, blocked } })} />}
      </div>
      {load.state === 'loading' && <p className="muted">Loading…</p>}
      {load.state === 'missing' && <p className="muted">No builder called @{username}.</p>}
      {load.state === 'offline' && <><p className="muted">Couldn’t load this profile. Check your connection.</p><button className="btn small" onClick={() => setTries((n) => n + 1)}>Try Again</button></>}
      {p && (
        <>
          <header className="pub-user-head">
            <PubAvatar name={p.username} src={p.avatar} size={64} />
            <div>
              <b className="pub-user-name">@{p.username}</b>
              <div className="muted small">{p.decks.length} {p.decks.length === 1 ? 'deck' : 'decks'} · {shortCount(p.likes)} likes{builder ? ` · ${shortCount(builder.followers)} ${builder.followers === 1 ? 'follower' : 'followers'}` : ''}{p.joined ? ` · Since ${joinedText(p.joined)}` : ''}</div>
            </div>
          </header>
          {builder && !p.mine && !p.blocked && <FollowButton name={p.username} state={builder} onChange={setBuilder} />}
          {p.blocked && <p className="muted">You blocked @{p.username}. Unblock from ⋯ to see their decks.</p>}
          {!p.blocked && !p.decks.length && <p className="muted">{p.mine ? 'Publish a deck from Share Deck and it shows up here.' : 'No published decks yet.'}</p>}
          {!p.blocked && <TileList tiles={p.decks} onOpen={onOpen} showBy={false} />}
        </>
      )}
    </div>
  );
}

export const bracketLabel = (b: number) => tuning.brackets[b]?.label ?? '';
