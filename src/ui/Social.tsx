import { useCallback, useEffect, useRef, useState } from 'react';
import { accounts } from '../config/accounts';
import { useAccount } from '../state/account';
import { useStore } from '../state/store';
import {
  ago, COMMENT_MAX, COMMENT_PAGE, readBuilder, readComment, readComments, readModQueue, readMyComments, readNames, readNews, socialError,
  type BuilderState, type CommentOnDeck, type CommentPage, type DeckComment, type ModQueue, type SocialNews,
} from '../engine/social';
import { Icon } from './Icons';
import { Loader } from './Loader';
import { SignInSheet, UsernameEditor } from './Account';

/**
 * Comments on published decks, following and blocking (Matt 2026-12-24). In-app only: no email or push.
 * Every comment has a ⋯ menu: remove (your comment or your deck), report, block. Reports reach moderators
 * in Browse > Reports.
 */

const acct = () => import('../state/account');

export function PubAvatar({ name, src, size = 28 }: { name: string; src?: string; size?: number }) {
  return src
    ? <img className="pub-avatar" src={src} alt="" width={size} height={size} />
    : <span className="pub-avatar pub-avatar-letter" style={{ width: size, height: size, fontSize: size * 0.45 }} aria-hidden>{name[0]?.toUpperCase()}</span>;
}

/** Sign In sheet on demand: call ask() when something needs an account. */
function useSignIn() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return { ask: () => setOpen(true), sheet: open ? <SignInSheet onClose={close} /> : null };
}

function LoadFailed({ what, retry }: { what: string; retry: () => void }) {
  return <><p className="muted">Couldn’t load {what}. Check your connection.</p><button className="btn small" onClick={retry}>Try Again</button></>;
}

/* ---------- one comment ---------- */

function CommentRow({ c, myDeck, member, onProfile, onGone, onBlocked, onSignIn }: {
  c: DeckComment; myDeck: boolean; member: boolean;
  onProfile: (u: string) => void; onGone: (note: string) => void; onBlocked: () => void; onSignIn: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const act = async (go: () => Promise<unknown>, done: () => void) => {
    if (!member) { onSignIn(); return; }
    setBusy(true); setErr('');
    try { await go(); done(); } catch (e) { setErr(socialError(e)); setBusy(false); }
  };
  const remove = () => { if (confirm('Delete this comment?')) void act(async () => (await acct()).deleteComment(c.id), () => onGone('Comment deleted.')); };
  const report = () => void act(async () => (await acct()).reportComment(c.id), () => onGone('Reported. You won’t see it again.'));
  const block = () => { if (!member || confirm(`Block @${c.by}? They can’t comment on your decks or follow you.`)) void act(async () => (await acct()).blockBuilder(c.by, true), onBlocked); };
  return (
    <li className="cm">
      <button className="cm-face" onClick={() => onProfile(c.by)} aria-label={`@${c.by}`}><PubAvatar name={c.by} src={c.avatar} size={30} /></button>
      <div className="cm-body">
        <div className="cm-head">
          <button className="cm-by" onClick={() => onProfile(c.by)}>@{c.by}</button>
          {c.owner && <span className="deck-pill">Builder</span>}
          <span className="muted small">{ago(c.at)}</span>
          <button className="cm-more" aria-label="Comment options" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="more" size={18} /></button>
        </div>
        <p className="cm-text">{c.body}</p>
        {menu && (
          <div className="cm-menu">
            {(c.mine || myDeck) && <button className="btn ghost small" disabled={busy} onClick={remove}>Delete</button>}
            {!c.mine && <button className="btn ghost small" disabled={busy} onClick={report}>Report</button>}
            {!c.mine && <button className="btn ghost small" disabled={busy} onClick={block}>Block @{c.by}</button>}
          </div>
        )}
        {err && <p className="muted small" role="status">{err}</p>}
      </div>
    </li>
  );
}

/* ---------- the Comments section on a published deck's page ---------- */

type Load = { state: 'loading' } | { state: 'offline' } | { state: 'none' } | ({ state: 'ok'; more: boolean } & CommentPage);

export function Comments({ id, myDeck, focus, onProfile, onTotal }: {
  id: string; myDeck: boolean;
  /** Opened from a comment: scroll here once loaded. */
  focus?: boolean;
  onProfile: (u: string) => void; onTotal: (n: number | undefined) => void;
}) {
  const member = useAccount((s) => s.status === 'signedIn');
  const named = useAccount((s) => !!s.user?.username);
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [tries, setTries] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const signIn = useSignIn();
  const box = useRef<HTMLElement>(null);
  const jumped = useRef(false);

  // Loads again after signing in: your own comments and blocks change what shows.
  useEffect(() => {
    let live = true;
    setLoad({ state: 'loading' });
    acct().then((m) => m.commentsPage(id)).then((raw) => {
      if (!live) return;
      const p = readComments(raw);
      setLoad(p ? { state: 'ok', ...p, more: p.comments.length >= COMMENT_PAGE } : { state: 'none' });
    }).catch(() => { if (live) setLoad({ state: 'offline' }); });
    return () => { live = false; };
  }, [id, member, tries]);

  const total = load.state === 'ok' && !load.off ? load.total : undefined;
  useEffect(() => { onTotal(total); }, [total]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!focus || jumped.current || load.state !== 'ok') return;
    jumped.current = true;
    box.current?.scrollIntoView({ block: 'start' });
  }, [focus, load.state]);

  if (load.state === 'none') return null;
  if (load.state !== 'ok') return (
    <section className="cms" ref={box}><h5>Comments</h5>
      {load.state === 'loading' ? <Loader what="comments" onRetry={() => setTries((n) => n + 1)} /> : <LoadFailed what="comments" retry={() => setTries((n) => n + 1)} />}
    </section>
  );
  if (load.off && !myDeck) return null;

  const post = async () => {
    if (!member) { signIn.ask(); return; }
    setBusy(true); setNote('');
    try {
      const c = readComment(await (await acct()).addComment(id, text));
      if (c) setLoad((l) => (l.state === 'ok' ? { ...l, comments: [c, ...l.comments], total: l.total + 1 } : l));
      setText('');
    } catch (e) { setNote(socialError(e)); } finally { setBusy(false); }
  };
  const older = async () => {
    setBusy(true); setNote('');
    try {
      const p = readComments(await (await acct()).commentsPage(id, load.comments[load.comments.length - 1]?.id));
      if (p) setLoad((l) => (l.state === 'ok' ? { ...l, total: p.total, more: p.comments.length >= COMMENT_PAGE, comments: [...l.comments, ...p.comments.filter((c) => !l.comments.some((x) => x.id === c.id))] } : l));
    } catch (e) { setNote(socialError(e)); } finally { setBusy(false); }
  };
  const toggle = async () => {
    setBusy(true); setNote('');
    try { await (await acct()).setCommentsOff(id, !load.off); setTries((n) => n + 1); } catch (e) { setNote(socialError(e)); } finally { setBusy(false); }
  };
  const drop = (gone: (c: DeckComment) => boolean, say: string) => {
    setLoad((l) => { if (l.state !== 'ok') return l; const left = l.comments.filter((c) => !gone(c)); return { ...l, comments: left, total: Math.max(0, l.total - (l.comments.length - left.length)) }; });
    setNote(say);
  };

  return (
    <section className="cms" ref={box}>
      <div className="cms-head">
        <h5>Comments{total ? ` (${total})` : ''}</h5>
        {myDeck && <button className="link small" disabled={busy} onClick={() => void toggle()}>{load.off ? 'Turn On' : 'Turn Off'}</button>}
      </div>
      {load.off ? <p className="muted small">Comments are off for this deck.</p> : (
        <>
          {member && !named ? (
            <><p className="muted small">Pick a username to comment.</p><UsernameEditor startOpen /></>
          ) : (
            <form className="cm-form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void post(); }}>
              <textarea className="input" rows={2} maxLength={COMMENT_MAX} value={text} placeholder="Add a comment" aria-label="Add a comment" onChange={(e) => setText(e.target.value)} />
              {text.trim() && (
                <div className="cm-send">
                  <span className="muted small">{text.length > COMMENT_MAX - 100 ? `${COMMENT_MAX - text.length} left` : ''}</span>
                  <button className="btn small" disabled={busy}>{member ? 'Post' : 'Sign In to Post'}</button>
                </div>
              )}
            </form>
          )}
          {note && <p className="muted small" role="status">{note}</p>}
          <ul className="cm-list">
            {load.comments.map((c) => (
              <CommentRow key={c.id} c={c} myDeck={myDeck} member={member} onProfile={onProfile} onSignIn={signIn.ask}
                onGone={(say) => drop((x) => x.id === c.id, say)} onBlocked={() => drop((x) => x.by === c.by, `Blocked @${c.by}.`)} />
            ))}
          </ul>
          {load.more && <button className="btn ghost wide" disabled={busy} onClick={() => void older()}>Older Comments</button>}
        </>
      )}
      {load.off && note && <p className="muted small" role="status">{note}</p>}
      {signIn.sheet}
    </section>
  );
}

/* ---------- follow and block on a builder's page ---------- */

/** Follower count plus where you stand with this builder. undefined until loaded, or when the server can't say. */
export function useBuilder(name: string) {
  const member = useAccount((s) => s.status === 'signedIn');
  const [b, setB] = useState<BuilderState>();
  useEffect(() => {
    if (!accounts.social) return;
    let live = true;
    setB(undefined);
    acct().then((m) => m.builderState(name)).then((raw) => { if (live) setB(readBuilder(raw)); }).catch(() => undefined);
    return () => { live = false; };
  }, [name, member]);
  return [b, setB] as const;
}

export function BuilderActions({ name, state, onChange }: { name: string; state: BuilderState; onChange: (b: BuilderState) => void }) {
  const member = useAccount((s) => s.status === 'signedIn');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const signIn = useSignIn();
  const run = async (go: () => Promise<void>) => {
    if (!member) { signIn.ask(); return; }
    setBusy(true); setNote('');
    try { await go(); } catch (e) { setNote(socialError(e)); } finally { setBusy(false); }
  };
  const follow = () => run(async () => { const b = readBuilder(await (await acct()).followBuilder(name, !state.following)); if (b) onChange(b); });
  const block = () => {
    if (member && !state.blocked && !confirm(`Block @${name}? They can’t comment on your decks or follow you.`)) return;
    void run(async () => { const m = await acct(); await m.blockBuilder(name, !state.blocked); const b = readBuilder(await m.builderState(name)); if (b) onChange(b); });
  };
  return (
    <div className="pub-user-acts">
      {!state.blocked && <button className={'btn' + (state.following ? ' ghost' : '')} aria-pressed={state.following} disabled={busy} onClick={() => void follow()}>{state.following ? 'Following' : 'Follow'}</button>}
      <button className="btn ghost" disabled={busy} onClick={block}>{state.blocked ? 'Unblock' : 'Block'}</button>
      {note && <span className="muted small" role="status">{note}</span>}
      {signIn.sheet}
    </div>
  );
}

/** Profile > Advanced: people you blocked, with a way back. Nothing when there are none. */
export function BlockedBuilders() {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    if (!accounts.social) return;
    let live = true;
    acct().then((m) => m.myBlocks()).then((raw) => { if (live) setNames(readNames(raw)); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  if (!names.length) return null;
  const unblock = async (n: string) => { try { await (await acct()).blockBuilder(n, false); setNames((l) => l.filter((x) => x !== n)); } catch { /* still listed: try again */ } };
  return (
    <>
      <b>Blocked Builders</b>
      {names.map((n) => <div key={n} className="fav"><span>@{n}</span><button className="link" onClick={() => void unblock(n)}>Unblock</button></div>)}
      <hr className="rule" />
    </>
  );
}

/* ---------- Browse > Comments ---------- */

function useLoad<T>(get: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false); setData(undefined);
    get().then((d) => { if (live) setData(d); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [tries]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, setData, failed, retry: () => setTries((n) => n + 1) };
}

function OnDeck({ c, onOpen, children }: { c: CommentOnDeck; onOpen: (id: string) => void; children?: React.ReactNode }) {
  return (
    <li className="cm">
      <span className="cm-face"><PubAvatar name={c.by} src={c.avatar} size={30} /></span>
      <div className="cm-body">
        <button className="cm-open" onClick={() => onOpen(c.deck)}>
          <span className="cm-head"><b>@{c.by}</b><span className="muted small">on {c.deckName} · {ago(c.at)}</span></span>
          <span className="cm-text">{c.body}</span>
        </button>
        {children}
      </div>
    </li>
  );
}

/** Comments on your decks, and replies where you commented. Opening it clears the count on Home. */
export function MyComments({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, failed, retry } = useLoad(async () => {
    const got = readMyComments(await (await acct()).myComments());
    markSeen('comments');
    return got;
  });
  if (failed) return <LoadFailed what="comments" retry={retry} />;
  if (!data) return <Loader what="my comments" onRetry={retry} />;
  if (!data.length) return <p className="muted">Comments on your decks show up here.</p>;
  return <ul className="cm-list">{data.map((c) => <OnDeck key={c.id} c={c} onOpen={onOpen} />)}</ul>;
}

/* ---------- Browse > Reports (moderators) ---------- */

export function Reports({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, setData, failed, retry } = useLoad<ModQueue>(async () => readModQueue(await (await acct()).modQueue()) ?? { reports: [], muted: [] });
  const [err, setErr] = useState('');
  if (failed) return <LoadFailed what="reports" retry={retry} />;
  if (!data) return <Loader what="reports" onRetry={retry} />;
  const run = async (go: () => Promise<unknown>, next: ModQueue) => { setErr(''); try { await go(); setData(next); } catch (e) { setErr(socialError(e)); } };
  const without = (id: number) => data.reports.filter((r) => r.id !== id);
  return (
    <>
      {err && <p className="muted small" role="status">{err}</p>}
      {!data.reports.length && <p className="muted">No reports to look at.</p>}
      <ul className="cm-list">
        {data.reports.map((c) => (
          <OnDeck key={c.id} c={c} onOpen={onOpen}>
            <p className="muted small">{c.reports} {c.reports === 1 ? 'report' : 'reports'} · {c.hidden ? 'Hidden for now' : 'Still showing'}</p>
            <div className="cm-menu">
              <button className="btn ghost small" onClick={() => void run(async () => (await acct()).modComment(c.id, true), { ...data, reports: without(c.id) })}>Keep</button>
              <button className="btn ghost small" onClick={() => void run(async () => (await acct()).modComment(c.id, false), { ...data, reports: without(c.id) })}>Remove</button>
              {!c.mine && <button className="btn ghost small" onClick={() => {
                if (confirm(`Remove this and mute @${c.by}? All their comments disappear and they can’t post more.`))
                  void run(async () => { const m = await acct(); await m.modMute(c.by, true); await m.modComment(c.id, false); }, { reports: without(c.id), muted: [c.by, ...data.muted.filter((n) => n !== c.by)] });
              }}>Remove and Mute</button>}
            </div>
          </OnDeck>
        ))}
      </ul>
      {data.muted.length > 0 && (
        <><h5>Muted</h5>{data.muted.map((n) => (
          <div key={n} className="fav"><span>@{n}</span><button className="link" onClick={() => void run(async () => (await acct()).modMute(n, false), { ...data, muted: data.muted.filter((x) => x !== n) })}>Unmute</button></div>
        ))}</>
      )}
    </>
  );
}

/* ---------- what's new since you looked (Home's Browse row) ---------- */

export function markSeen(what: 'comments' | 'decks') {
  const { settings, updateSettings } = useStore.getState();
  updateSettings({ socialSeen: { ...settings.socialSeen, [what]: Date.now() } });
}

/** Asked once each time a screen using it opens; undefined while signed out or offline. */
export function useSocialNews(): SocialNews | undefined {
  const member = useAccount((s) => s.status === 'signedIn');
  const [news, setNews] = useState<SocialNews>();
  useEffect(() => {
    setNews(undefined);
    if (!member || !accounts.social) return;
    let live = true;
    const seen = useStore.getState().settings.socialSeen;
    acct().then((m) => m.socialNews(seen?.comments ?? 0, seen?.decks ?? 0)).then((raw) => { if (live) setNews(readNews(raw)); }).catch(() => undefined);
    return () => { live = false; };
  }, [member]);
  return news;
}
