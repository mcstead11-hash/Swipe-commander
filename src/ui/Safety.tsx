import { useCallback, useEffect, useState } from 'react';
import { accounts } from '../config/accounts';
import { useAccount } from '../state/account';
import {
  readModReports, readNames, reasonsFor, reportSummary, REPORT_NOTE_MAX, safetyError,
  type ModReports, type Reason, type Report,
} from '../engine/safety';
import { readModComments, type ModComments } from '../engine/social';
import { MutedBuilders, ReportedComments } from './Social';
import { Icon } from './Icons';
import { Loader } from './Loader';
import { Sheet } from './Sheets';
import { SignInSheet } from './Account';

/**
 * Report and Block on published decks and builders, and the Reports list moderators work through
 * (Matt 2026-12-25; server: 20261225b_report_block.sql). The ⋯ button shows only when the server supports it.
 */

const acct = () => import('../state/account');

/** ⋯ on a shared deck or a builder's page: Report, Block, and Take Down for moderators. */
export function SafetyMenu({ deckId, by, blocked, onBlocked, mod }: {
  /** The shared deck this is about; without one, it's about the builder. */
  deckId?: string;
  by?: string;
  blocked: boolean;
  onBlocked: (on: boolean) => void;
  /** Moderators, on a deck: whether it's down, and what to do once that changes. */
  mod?: { down: boolean; onDown: (down: boolean) => void };
}) {
  const member = useAccount((s) => s.status === 'signedIn');
  const what = deckId ? 'deck' : 'builder';
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<'menu' | 'report' | 'sent'>('menu');
  const [reason, setReason] = useState<Reason>();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [say, setSay] = useState('');
  const [signIn, setSignIn] = useState(false);
  const closeSignIn = useCallback(() => setSignIn(false), []);
  const close = useCallback(() => setOpen(false), []);
  const show = () => { setStep('menu'); setReason(undefined); setNote(''); setSay(''); setOpen(true); };
  const run = async (go: (m: Awaited<ReturnType<typeof acct>>) => Promise<unknown>, done: () => void) => {
    setBusy(true); setSay('');
    try { await go(await acct()); done(); } catch (e) { setSay(safetyError(e)); } finally { setBusy(false); }
  };
  const send = () => reason && void run((m) => (deckId ? m.reportDeck(deckId, reason, note) : m.reportBuilder(by!, reason, note)), () => setStep('sent'));
  const block = () => {
    if (!member) { setOpen(false); setSignIn(true); return; }
    void run((m) => m.blockBuilder(by!, !blocked), () => { onBlocked(!blocked); setSay(blocked ? `Unblocked @${by}.` : `Blocked @${by}. Their decks won’t show in Browse.`); });
  };
  const blockRow = by && (
    <button className="menu-item" disabled={busy} onClick={block}><span><b>{blocked ? 'Unblock' : 'Block'} @{by}</b>{!blocked && <span className="muted small">You stop seeing their decks</span>}</span></button>
  );
  return (
    <>
      <button className="safety-more" onClick={show} aria-haspopup="dialog" aria-label={deckId ? 'Deck options' : 'Builder options'}><Icon name="more" size={20} /></button>
      {open && (
        <Sheet onClose={close} title={step === 'report' ? `Report ${deckId ? 'Deck' : `@${by}`}` : step === 'sent' ? 'Report Sent' : undefined}>
          {step === 'menu' && (
            <>
              <button className="menu-item" onClick={() => { setSay(''); setStep('report'); }}><span><b>Report {deckId ? 'Deck' : `@${by}`}</b></span></button>
              {blockRow}
              {mod && deckId && (
                <button className="menu-item" disabled={busy} onClick={() => void run((m) => m.modDeck(deckId, !mod.down), () => { mod.onDown(!mod.down); setSay(mod.down ? 'Back up.' : 'Taken down.'); })}>
                  <span><b>{mod.down ? 'Put Back Up' : 'Take Down'}</b><span className="muted small">Moderator</span></span>
                </button>
              )}
            </>
          )}
          {step === 'report' && (
            <form className="report-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
              <div role="radiogroup" aria-label="What’s wrong?">
                {reasonsFor(what).map(([k, label]) => (
                  <label key={k} className="toggle"><input type="radio" name="reason" checked={reason === k} onChange={() => setReason(k)} /><span>{label}</span></label>
                ))}
              </div>
              <textarea className="input" rows={2} maxLength={REPORT_NOTE_MAX} value={note} placeholder="Anything to add? (optional)" aria-label="Anything to add?" onChange={(e) => setNote(e.target.value)} />
              <button className="btn wide" disabled={!reason || busy}>Send Report</button>
            </form>
          )}
          {step === 'sent' && <><p className="muted">Thanks. SwipeForge will take a look.</p>{!blocked && blockRow}</>}
          {say && <p className="muted small" role="status">{say}</p>}
        </Sheet>
      )}
      {signIn && <SignInSheet onClose={closeSignIn} />}
    </>
  );
}

/** Profile > Advanced: people you blocked, with a way back. Nothing when there are none. */
export function BlockedBuilders() {
  const [names, setNames] = useState<string[]>([]);
  const [say, setSay] = useState('');
  useEffect(() => {
    if (!accounts.publicDecks) return;
    let live = true;
    acct().then((m) => m.myBlocks()).then((raw) => { if (live) setNames(readNames(raw)); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  if (!names.length) return null;
  const unblock = async (n: string) => {
    setSay('');
    try { await (await acct()).blockBuilder(n, false); setNames((l) => l.filter((x) => x !== n)); } catch (e) { setSay(safetyError(e)); }
  };
  return (
    <>
      <b>Blocked Builders</b>
      {names.map((n) => <div key={n} className="fav"><span>@{n}</span><button className="link" onClick={() => void unblock(n)}>Unblock</button></div>)}
      {say && <p className="muted small" role="status">{say}</p>}
      <hr className="rule" />
    </>
  );
}

/* ---------- moderators ---------- */

let notMod: string | undefined; // the account the server already said isn't one, so Home asks once per visit
/** Open reports, for moderators, and a way to update the count. undefined for everyone else. */
export function useOpenReports() {
  const uid = useAccount((s) => (s.status === 'signedIn' ? s.user?.id : undefined));
  const [open, setOpen] = useState<number>();
  useEffect(() => {
    setOpen(undefined);
    if (!uid || uid === notMod || !accounts.publicDecks) return;
    let live = true;
    acct().then((m) => m.modOpen()).then((n) => {
      if (typeof n !== 'number') { notMod = uid; return; }
      if (live) setOpen(n);
    }).catch(() => undefined);
    return () => { live = false; };
  }, [uid]);
  return [open, setOpen] as const;
}

function Notes({ reports }: { reports: Report[] }) {
  const notes = reports.filter((r) => r.note).slice(0, 10);
  return (
    <>
      <p className="muted small">{reportSummary(reports)}</p>
      {notes.map((r, i) => <p key={i} className="small rep-text">“{r.note}”</p>)}
    </>
  );
}

/** Browse > Reports: what people reported, newest first, with what's been taken down below. Every action can be undone. */
export function Reports({ onOpen, onUser, onCount }: { onOpen: (id: string, comments?: boolean) => void; onUser: (username: string) => void; onCount: (open: number) => void }) {
  const [data, setData] = useState<ModReports>();
  const [talk, setTalk] = useState<ModComments>({ reports: [], muted: [] });
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [say, setSay] = useState('');
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const m = await acct();
      const [reports, comments] = await Promise.all([m.modReports(), accounts.social ? m.modComments() : undefined]);
      const said = readModComments(comments) ?? { reports: [], muted: [] };
      setTalk(said);
      const got = readModReports(reports) ?? { decks: [], builders: [], removed: [], suspended: [] };
      setData(got);
      onCount(got.decks.length + got.builders.length + said.reports.length);
    } catch { setFailed(true); }
  }, [onCount]);
  useEffect(() => { void load(); }, [load]);
  if (failed && !data) return <><p className="muted">Couldn’t load reports. Check your connection.</p><button className="btn small" onClick={() => void load()}>Try Again</button></>;
  if (!data) return <Loader what="reports" onRetry={() => void load()} />;

  const act = async (go: (m: Awaited<ReturnType<typeof acct>>) => Promise<unknown>, done: string) => {
    setBusy(true); setSay('');
    try { await go(await acct()); setSay(done); await load(); } catch (e) { setSay(safetyError(e)); } finally { setBusy(false); }
  };
  const btn = (label: string, go: (m: Awaited<ReturnType<typeof acct>>) => Promise<unknown>, done: string) => (
    <button className="btn ghost small" disabled={busy} onClick={() => void act(go, done)}>{label}</button>
  );
  const at = (by?: string) => (by ? `@${by}` : 'a builder with no username');
  return (
    <div className="reports">
      {say && <p className="muted small" role="status">{say}</p>}
      {!data.decks.length && !data.builders.length && !talk.reports.length && <p className="muted">No reports to look at.</p>}
      {data.decks.map((d) => (
        <section key={d.id} className="panel">
          <button className="rep-open" onClick={() => onOpen(d.id)}><b>{d.name}</b><span className="muted small">Deck by {at(d.by)}{d.down ? ' · Out of Browse' : ''}</span></button>
          <Notes reports={d.reports} />
          {d.primer && <details><summary className="small">Primer</summary><p className="small rep-text">{d.primer}</p></details>}
          <div className="rep-acts">
            {btn('Keep', (m) => m.modDeck(d.id, false), `Kept ${d.name}.`)}
            {btn('Take Down', (m) => m.modDeck(d.id, true), `Took down ${d.name}.`)}
            {btn('Suspend Builder', (m) => m.modBuilder(d.who, true), `Suspended ${at(d.by)}.`)}
          </div>
        </section>
      ))}
      {data.builders.map((b) => (
        <section key={b.who} className="panel">
          <button className="rep-open" disabled={!b.by} onClick={() => b.by && onUser(b.by)}><b>{at(b.by)}</b><span className="muted small">Builder</span></button>
          <Notes reports={b.reports} />
          <div className="rep-acts">
            {btn('Keep', (m) => m.modBuilder(b.who, false), `Kept ${at(b.by)}.`)}
            {btn('Suspend Builder', (m) => m.modBuilder(b.who, true), `Suspended ${at(b.by)}.`)}
          </div>
        </section>
      ))}
      <ReportedComments data={talk} busy={busy} act={act} onOpen={(id) => onOpen(id, true)} />
      {data.removed.length > 0 && (
        <><h5>Taken Down</h5><div className="panel">{data.removed.map((d) => (
          <div key={d.id} className="fav"><button className="link" onClick={() => onOpen(d.id)}>{d.name}</button>{btn('Put Back Up', (m) => m.modDeck(d.id, false), `${d.name} is back up.`)}</div>
        ))}</div></>
      )}
      {data.suspended.length > 0 && (
        <><h5>Suspended</h5><div className="panel">{data.suspended.map((b) => (
          <div key={b.who} className="fav"><span>{at(b.by)}</span>{btn('End Suspension', (m) => m.modBuilder(b.who, false), `${at(b.by)} is back.`)}</div>
        ))}</div></>
      )}
      <MutedBuilders data={talk} busy={busy} act={act} />
    </div>
  );
}
