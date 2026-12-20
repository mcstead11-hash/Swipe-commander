import { useState, useSyncExternalStore } from 'react';
import { clearLog, logEntries, logText, subscribeLog, type LogEntry } from '../engine/steerLog';
import { Sheet } from './Sheets';

/** Admin-only: the steering log for this deck, newest first, with Copy so it can be pasted into a bug report. */
export function SteerLogSheet({ deckId, onClose }: { deckId: string; onClose: () => void }) {
  const all = useSyncExternalStore(subscribeLog, logEntries, logEntries);
  const list = all.filter((e) => e.deck === deckId);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(logText(list)); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard */ }
  };
  return (
    <Sheet onClose={onClose} title="Steering Log">
      <div className="steer-log">
        <p className="muted small">Admin only, this device. Newest first.</p>
        <div className="row">
          <button className="btn ghost" onClick={copy} disabled={!list.length}>{copied ? 'Copied' : 'Copy Log'}</button>
          <button className="btn ghost" onClick={() => clearLog(deckId)} disabled={!list.length}>Clear</button>
        </div>
        {!list.length && <p className="muted small">Swipe a card to start the log.</p>}
        <ol className="steer-log-list">
          {[...list].reverse().map((e, i) => <Entry key={e.at + ':' + i} e={e} />)}
        </ol>
      </div>
    </Sheet>
  );
}

function Entry({ e }: { e: LogEntry }) {
  return (
    <li className={'steer-log-entry ' + e.kind}>
      <b>{e.title}</b> <span className="muted tiny">{new Date(e.at).toLocaleTimeString()}</span>
      {e.lines.map((l, i) => <div key={i} className="small">{l}</div>)}
    </li>
  );
}
