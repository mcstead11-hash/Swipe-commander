import { useState, useSyncExternalStore } from 'react';
import { clearLog, logEntries, logText, subscribeLog, type LogEntry, type LogRow } from '../engine/steerLog';
import { Sheet } from './Sheets';

/** Admin-only: the steering log for this deck, newest first, with Copy so it can be pasted into a bug report. */
export function SteerLogSheet({ deckId, onClose }: { deckId: string; onClose: () => void }) {
  const all = useSyncExternalStore(subscribeLog, logEntries, logEntries);
  const list = all.filter((e) => e.deck === deckId && Array.isArray(e.rows) && typeof e.title === 'string');
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(logText(list)); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard */ }
  };
  const newest = [...list].reverse();
  return (
    <Sheet onClose={onClose} title="Steering Log">
      <div className="steer-log">
        <div className="row">
          <button className="btn ghost" onClick={copy} disabled={!list.length}>{copied ? 'Copied' : 'Copy Log'}</button>
          <button className="btn ghost" onClick={() => clearLog(deckId)} disabled={!list.length}>Clear</button>
        </div>
        {!list.length && <p className="muted small">Swipe a card to start the log.</p>}
        <ol className="steer-log-list">
          {newest.map((e, i) => <Entry key={e.at + ':' + i} e={e} open={i === 0} />)}
        </ol>
      </div>
    </Sheet>
  );
}

const icon = (e: LogEntry) => (e.kind === 'show' ? '👁' : e.kind === 'undo' ? '↺' : e.title.startsWith('You added') ? '✓' : e.title.startsWith('You loved') ? '★'
  : e.title.startsWith('You skipped') ? '✕' : e.title.startsWith('You said never') ? '⛔' : '?');

function Entry({ e, open }: { e: LogEntry; open: boolean }) {
  const [more, setMore] = useState(open);
  const i = icon(e);
  const tone = i === '✓' || i === '★' ? ' yes' : i === '✕' || i === '⛔' ? ' no' : '';
  return (
    <li className={'steer-log-entry ' + e.kind + tone}>
      <div className="sl-head">
        <span className="sl-icon" aria-hidden>{i}</span>
        <span className="sl-title">{e.title}</span>
        <span className="muted tiny">{new Date(e.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</span>
      </div>
      {e.summary && <div className="sl-summary">{e.summary}</div>}
      {e.rows.map((r, i) => <Row key={i} r={r} />)}
      {!!e.more?.length && (more
        ? e.more.map((r, i) => <Row key={'m' + i} r={r} />)
        : <button className="link muted small" onClick={() => setMore(true)}>More details</button>)}
    </li>
  );
}

function Row({ r }: { r: LogRow }) {
  return (
    <div className="sl-row">
      <span className="sl-label">{r.label}</span>
      {r.text ? <span className="sl-text">{r.text}</span> : (
        <span className="sl-items">
          {(r.items || []).map((x, i) => (
            <span key={i} className={'sl-chip' + (x.tone ? ' ' + x.tone : '')}>
              {x.name}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}
