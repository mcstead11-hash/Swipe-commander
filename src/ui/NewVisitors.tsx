import { useEffect, useState } from 'react';
import { isHere, readVisitors, since, sourceLabel, visitorLine, type Visitor, type VisitorData } from '../engine/appStats';

const SHOWN = 8;

/** App Stats, top: who's new and what each one has done (Matt 2026-12-29). Not shown until the server has it. */
export function NewVisitors({ days, onMarked }: { days: number; onMarked: () => void }) {
  const [data, setData] = useState<VisitorData>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tries, setTries] = useState(0);
  const [all, setAll] = useState(false);
  const [marking, setMarking] = useState('');
  const [markFailed, setMarkFailed] = useState(false);
  const [showMine, setShowMine] = useState(false);
  const again = () => setTries((n) => n + 1);
  useEffect(() => {
    let live = true;
    setBusy(true);
    import('../state/account').then((m) => m.appVisitors(days))
      .then((raw) => { if (live) { setData(readVisitors(raw)); setFailed(false); } })
      .catch(() => { if (live) setFailed(true); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [days, tries]);
  // Coming back to the app from another one: show what's happened since.
  useEffect(() => {
    const wake = () => { if (document.visibilityState === 'visible') again(); };
    document.addEventListener('visibilitychange', wake);
    return () => document.removeEventListener('visibilitychange', wake);
  }, []);
  if (!data && !failed) return null;
  const mark = async (v: Visitor, mine: boolean) => {
    setMarking(v.key);
    setMarkFailed(false);
    try {
      const m = await import('../state/account');
      if ((await m.markVisitor(v.key, mine)) !== true) throw new Error('not marked');
      const raw = readVisitors(await m.appVisitors(days));
      if (raw) setData(raw);
      onMarked();
    } catch { setMarkFailed(true); }
    setMarking('');
  };
  const row = (v: Visitor, now: number, mine: boolean) => (
    <div key={v.key || `${v.first}-${v.last}`} className="nv-row">
      <div>
        <span>{visitorLine(v)}</span>
        {isHere(v, now) ? <span className="nv-here small">Here now</span> : <span className="muted small nv-when">{since(v.last, now)}</span>}
      </div>
      <div>
        <span className="muted small">{[`First came ${since(v.first, now)}`, sourceLabel(v.src), v.member && 'Has an account'].filter(Boolean).join(' · ')}</span>
        {v.key && <button className="link" disabled={!!marking} onClick={() => void mark(v, !mine)}>{marking === v.key ? 'Saving…' : mine ? 'Not Me' : 'This Is Me'}</button>}
      </div>
    </div>
  );
  const list = data ? (all ? data.list : data.list.slice(0, SHOWN)) : [];
  return (
    <>
      <div className="nv-head"><h5>New Visitors</h5><button className="link" disabled={busy} onClick={again}>Refresh</button></div>
      {failed && <p className="muted small" role="status">Couldn’t load new visitors. Try Refresh.</p>}
      {data && (
        <div className="panel" aria-busy={busy}>
          <div className="as-tiles">
            {([['New', data.people], ['Today', data.today], ['Started', data.started], ['Finished', data.finished]] as const).map(([k, n]) => (
              <div key={k}><b>{n.toLocaleString()}</b><span className="muted small">{k}</span></div>
            ))}
          </div>
          {!list.length && <span className="muted">Nobody new in these days.</span>}
          {list.map((v) => row(v, data.now, false))}
          {data.list.length > SHOWN && <button className="link" onClick={() => setAll(!all)}>{all ? 'Show Fewer' : `Show All ${data.list.length}`}</button>}
          <span className="muted small">
            Each browser counts as one person.
            {data.idle > 0 && ` ${data.idle.toLocaleString()} more opened the site and did nothing, probably mostly bots.`}
          </span>
          {markFailed && <span className="small" role="status">That didn’t save. Try again.</span>}
          {data.mine.length > 0 && <button className="link" aria-expanded={showMine} onClick={() => setShowMine(!showMine)}>{showMine ? 'Hide My Browsers' : `My Browsers, Left Out (${data.mine.length})`}</button>}
          {showMine && data.mine.map((v) => row(v, data.now, true))}
        </div>
      )}
    </>
  );
}
