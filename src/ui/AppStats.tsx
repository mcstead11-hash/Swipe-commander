import { useEffect, useState } from 'react';
import { count, dayLabel, FEW_PEOPLE, RANGES, readAppStats, share, type AppStatsData, type CardRow } from '../engine/appStats';
import { Loader } from './Loader';
import { NewVisitors } from './NewVisitors';

/** Profile > App Stats: totals across everyone, for Matt only (Matt 2026-12-25). The server refuses anyone else. */

const people = (n: number) => count(n, 'person', 'people');

export function AppStats() {
  const [days, setDays] = useState<number>(30);
  const [withoutMe, setWithoutMe] = useState(false);
  const [tries, setTries] = useState(0);
  const [data, setData] = useState<AppStatsData>();
  const [state, setState] = useState<'loading' | 'ok' | 'refused' | 'failed'>('loading');
  useEffect(() => {
    let live = true;
    setState('loading');
    import('../state/account').then((m) => m.appStats(days, withoutMe)).then((raw) => {
      if (!live) return;
      const got = readAppStats(raw);
      setData(got);
      setState(got ? 'ok' : 'refused');
    }).catch(() => { if (live) setState('failed'); });
    return () => { live = false; };
  }, [days, withoutMe, tries]);
  const retry = () => setTries((n) => n + 1);

  return (
    <>
      <div className="chips">
        {RANGES.map((n) => <button key={n} className={'chip' + (days === n ? ' on' : '')} aria-pressed={days === n} onClick={() => setDays(n)}>{n} Days</button>)}
      </div>
      <NewVisitors days={days} onMarked={() => { if (withoutMe) retry(); }} />
      <label className="toggle"><input type="checkbox" checked={withoutMe} onChange={(e) => setWithoutMe(e.target.checked)} /><span>Leave out my own activity</span></label>
      {state === 'failed' && <><p className="muted">Couldn’t load the stats. Check your connection.</p><button className="btn small" onClick={retry}>Try Again</button></>}
      {state === 'refused' && <p className="muted">This account can’t see these stats.</p>}
      {state === 'loading' && !data && <Loader what="app stats" onRetry={retry} />}
      {data && (state === 'ok' || state === 'loading') && <div aria-busy={state === 'loading'} style={state === 'loading' ? { opacity: 0.5 } : undefined}><Totals d={data} /></div>}
    </>
  );
}

function Totals({ d }: { d: AppStatsData }) {
  const swipes = d.yes + d.no + d.maybe;
  if (!d.people) return <p className="muted">Nothing in these days yet.</p>;
  return (
    <>
      {d.swipers < FEW_PEOPLE && <p className="muted small">Only {people(d.swipers)} swiping, so this is mostly their taste.</p>}
      <div className="panel as-tiles">
        {([['Swipes', swipes], ['People', d.swipers], ['Decks', d.decks], ['Finished', d.finished]] as const).map(([k, n]) => (
          <div key={k}><b>{n.toLocaleString()}</b><span className="muted small">{k}</span></div>
        ))}
      </div>
      {swipes > 0 && <><Mix d={d} total={swipes} /><Days d={d} /><Cards d={d} /></>}
      <Stops d={d} />
    </>
  );
}

function Mix({ d, total }: { d: AppStatsData; total: number }) {
  const parts = [['yes', 'Yes', d.yes], ['no', 'No', d.no], ['maybe', 'Maybe', d.maybe]] as const;
  return (
    <>
      <h5>Yes or No</h5>
      <div className="panel">
        <div className="as-mix" aria-hidden>{parts.filter(([, , n]) => n).map(([k, , n]) => <span key={k} className={'as-' + k} style={{ flex: `${n} 1 0` }} />)}</div>
        <div className="as-key">{parts.map(([k, label, n]) => <span key={k}><i className={'as-' + k} />{label} {share(n, total)} <span className="muted">{n.toLocaleString()}</span></span>)}</div>
        <span className="muted small">{d.love.toLocaleString()} Love It · {d.never.toLocaleString()} Not For This Deck. Undone swipes don’t count.</span>
      </div>
    </>
  );
}

function Days({ d }: { d: AppStatsData }) {
  const [picked, setPicked] = useState<string>();
  const { days } = d;
  if (!days.length) return null;
  const top = Math.max(...days.map((x) => x.swipes), 1);
  const on = days.find((x) => x.day === picked) ?? days[days.length - 1];
  return (
    <>
      <h5>Swipes per Day</h5>
      <div className="panel">
        <div role="status"><b>{dayLabel(on.day)}</b> <span className="muted">{count(on.swipes, 'swipe')} · {people(on.people)}</span></div>
        <div className="as-days">
          {days.map((x) => (
            <button key={x.day} className={x === on ? 'on' : ''} aria-label={`${dayLabel(x.day)}: ${count(x.swipes, 'swipe')}, ${people(x.people)}`} onClick={() => setPicked(x.day)} onMouseEnter={() => setPicked(x.day)}>
              <span style={{ height: x.swipes ? `max(2px, ${(100 * x.swipes) / top}%)` : 0 }} />
            </button>
          ))}
        </div>
        {days.length > 1 && <div className="as-ends muted small"><span>{dayLabel(days[0].day)}</span><span>{dayLabel(days[days.length - 1].day)}</span></div>}
      </div>
    </>
  );
}

function Stops({ d }: { d: AppStatsData }) {
  const top = Math.max(...d.stops.map((s) => s.decks), 1);
  const stopped = d.stops.reduce((n, s) => n + s.decks, 0);
  return (
    <>
      <h5>Where People Give Up</h5>
      <div className="panel">
        {d.decks ? (
          <>
            <div>{count(d.decks, 'deck')} by {people(d.builders)}: {d.finished} finished, {d.going} still going, {stopped} given up on.</div>
            {stopped > 0 && d.stops.map((s) => (
              <div key={s.key} className="bar-row">
                <div className="bar-label"><span>{s.label}</span><span className="muted">{s.decks ? `${count(s.decks, 'deck')} · ${people(s.people)}` : '0'}</span></div>
                <div className="bar"><div className="bar-fill" style={{ width: `${(100 * s.decks) / top}%` }} /></div>
              </div>
            ))}
            <span className="muted small">Given up on means deleted, or untouched for a week. Imported decks aren’t counted.</span>
          </>
        ) : <span className="muted">No decks started in these days.</span>}
      </div>
    </>
  );
}

function Cards({ d }: { d: AppStatsData }) {
  const [lands, setLands] = useState(false);
  const list = (title: string, all: CardRow[]) => {
    const cards = all.filter((c) => c.land === lands);
    return (
      <>
        <h5>{title}</h5>
        <div className="panel">
          {!cards.length && <span className="muted">None yet.</span>}
          {cards.map((c) => (
            <div key={c.card} className="as-card">
              <span>{c.card}</span>
              <span className="muted small">{c.yes} yes, {c.no} no{c.maybe ? `, ${c.maybe} maybe` : ''} · {people(c.people)}</span>
            </div>
          ))}
        </div>
      </>
    );
  };
  return (
    <>
      <div className="chips" style={{ marginTop: 20 }}>
        {([[false, 'Spells'], [true, 'Lands']] as const).map(([k, label]) => <button key={label} className={'chip' + (lands === k ? ' on' : '')} aria-pressed={lands === k} onClick={() => setLands(k)}>{label}</button>)}
      </div>
      {list('Most Loved', d.loved)}
      {list('Most Skipped', d.skipped)}
      <p className="muted small">Cards more people agree on rank higher.</p>
    </>
  );
}
