import { useEffect, useState } from 'react';
import { isHere, readVisitors, since, sourceLabel, visitorLine, type VisitorData } from '../engine/appStats';

const SHOWN = 8;

/** App Stats, top: who's new and what each one has done (Matt 2026-12-29). Not shown until the server has it. */
export function NewVisitors({ days }: { days: number }) {
  const [data, setData] = useState<VisitorData>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tries, setTries] = useState(0);
  const [all, setAll] = useState(false);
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
          {list.map((v, i) => (
            <div key={`${v.first}-${i}`} className="nv-row">
              <div>
                <span>{visitorLine(v)}</span>
                {isHere(v, data.now) ? <span className="nv-here small">Here now</span> : <span className="muted small nv-when">{since(v.last, data.now)}</span>}
              </div>
              <span className="muted small">{[`First came ${since(v.first, data.now)}`, sourceLabel(v.src), v.member && 'Has an account'].filter(Boolean).join(' · ')}</span>
            </div>
          ))}
          {data.list.length > SHOWN && <button className="link" onClick={() => setAll(!all)}>{all ? 'Show Fewer' : `Show All ${data.list.length}`}</button>}
          <span className="muted small">
            Each browser counts as one person, so your other devices can show up here.
            {data.idle > 0 && ` ${data.idle.toLocaleString()} more opened the site and did nothing, probably mostly bots.`}
          </span>
        </div>
      )}
    </>
  );
}
