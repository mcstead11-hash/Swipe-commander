import { useMemo, useRef, useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { getCards, norm } from '../data/cards';
import type { Card } from '../data/types';
import { inferBracket } from '../engine/power';
import { importVision } from '../engine/importThemes';
import { importUrl, isUnfinishedImport, SITE_INFO } from '../engine/importExport';
import { archidektCollectionUrl, listProfileDecks, parseProfileInput, runSequential, type ProfileDeck, type ProfileSite } from '../engine/profileImport';
import { importCollectionUrl } from '../engine/collectionImport';
import { Icon } from './Icons';

type Listed = { site: ProfileSite; user: string; decks: ProfileDeck[]; ownerId?: number; truncated?: boolean };
type Outcome = { done: number; building: number; failed: { name: string; why: string }[]; collection?: string };

/**
 * Import a whole profile (Matt 2026-12-12): a Moxfield or Archidekt username lists their public
 * Commander decks with art and checkboxes (all ticked), then imports the picked ones one at a time.
 * 100-card decks land finished; shorter ones land still building, with their themes read.
 */
export function ProfileImport({ initial = '', onBack, onDone }: { initial?: string; onBack: () => void; onDone: () => void }) {
  const proxy = useStore((s) => s.settings.corsProxy || tuning.network.corsProxy);
  const deckSite = useStore((s) => s.settings.deckSite ?? 'moxfield');
  const decks = useStore((s) => s.decks);
  const [site, setSite] = useState<ProfileSite>(parseProfileInput(initial, deckSite)?.site ?? deckSite);
  const [input, setInput] = useState(initial);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [listed, setListed] = useState<Listed>();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [withCollection, setWithCollection] = useState(false);
  const [run, setRun] = useState<{ i: number; n: number; name: string }>();
  const [outcome, setOutcome] = useState<Outcome>();
  const stop = useRef(false);
  const here = useMemo(() => new Set(decks.map((d) => d.importedFrom).filter(Boolean) as string[]), [decks]);

  const find = async () => {
    setErr('');
    const ref = parseProfileInput(input, site);
    if (!ref) return setErr(`Type a ${SITE_INFO[site].label} username or paste their profile link.`);
    setSite(ref.site);
    setBusy(true);
    const res = await listProfileDecks(ref, proxy, { onProgress: setMsg });
    setBusy(false);
    setMsg('');
    if ('error' in res) return setErr(res.error);
    setListed(res);
    setPicked(new Set(res.decks.filter((d) => !here.has(d.key)).map((d) => d.key)));
  };

  const toggle = (k: string) => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const importPicked = async () => {
    if (!listed) return;
    const list = listed.decks.filter((d) => picked.has(d.key));
    const st = useStore.getState();
    const before = st.currentDeckId;
    const out: Outcome = { done: 0, building: 0, failed: [] };
    stop.current = false;
    await runSequential(list, async (pd, i) => {
      setRun({ i: i + 1, n: list.length, name: pd.name });
      const why = await importOne(pd, proxy);
      if (typeof why === 'string') out.failed.push({ name: pd.name, why });
      else if (why.finished) out.done++; else out.building++;
    }, { stopped: () => stop.current });
    // Importing switches the open deck as it goes; put back whatever was open before.
    useStore.setState({ currentDeckId: before });
    if (withCollection && listed.ownerId != null && !stop.current) {
      setRun({ i: list.length, n: list.length, name: 'Collection' });
      const res = await importCollectionUrl(archidektCollectionUrl(listed.ownerId), proxy, { onProgress: setMsg });
      if ('error' in res) out.collection = "Couldn't read their collection (it may be private).";
      else {
        const s = useStore.getState().settings;
        const names = [...new Set([...s.collection, ...res.cards.map((c) => c.name)])];
        const added = names.length - s.collection.length;
        useStore.getState().updateSettings({ collection: names });
        out.collection = `Collection: ${added.toLocaleString()} new card${added === 1 ? '' : 's'}.`;
      }
    }
    setMsg('');
    setRun(undefined);
    setOutcome(out);
  };

  const head = (title: string, back = onBack) => (
    <div className="subhead"><button className="link home-btn" onClick={back} aria-label="Back"><Icon name="back" size={18} /> Back</button><span>{title}</span></div>
  );

  if (outcome) {
    const n = outcome.done + outcome.building;
    return (
      <div className="pi">
        {head('Profile Import', onDone)}
        <p className="pi-summary"><b>Imported {n} deck{n === 1 ? '' : 's'}.</b>{n > 0 && ` ${outcome.done} finished, ${outcome.building} still building.`}</p>
        {outcome.collection && <p className="muted small">{outcome.collection}</p>}
        {outcome.failed.length > 0 && (
          <>
            <p className="muted small">Skipped {outcome.failed.length}:</p>
            <ul className="pi-failed">{outcome.failed.map((f) => <li key={f.name} className="small"><b>{f.name}</b> <span className="muted">{f.why}</span></li>)}</ul>
          </>
        )}
        <button className="btn wide" onClick={onDone}>See My Decks</button>
      </div>
    );
  }

  if (run) {
    return (
      <div className="pi">
        {head('Importing…', () => { stop.current = true; })}
        <p className="small">Deck {run.i} of {run.n}: <b>{run.name}</b></p>
        <span className="deck-progress pi-progress"><span style={{ width: `${Math.round((run.i / run.n) * 100)}%` }} /></span>
        {msg && <p className="muted small">{msg}</p>}
        <button className="btn ghost wide" onClick={() => { stop.current = true; }}>Stop</button>
      </div>
    );
  }

  if (listed) {
    const all = listed.decks.length;
    const n = picked.size;
    return (
      <div className="pi">
        {head(`${listed.user}'s Decks`, () => setListed(undefined))}
        <div className="pi-bar">
          <span className="muted small">{all} public Commander deck{all === 1 ? '' : 's'}{listed.truncated ? ' (newest shown)' : ''}</span>
          <button className="link small" onClick={() => setPicked(n === all ? new Set() : new Set(listed.decks.map((d) => d.key)))}>{n === all ? 'Select None' : 'Select All'}</button>
        </div>
        <ul className="hm-rows pi-rows">
          {listed.decks.map((d) => {
            const on = picked.has(d.key);
            return (
              <li key={d.key} onClick={() => toggle(d.key)} className={on ? 'on' : ''}>
                <span className="hm-thumb pi-thumb">{d.art && <img src={d.art} alt="" loading="lazy" />}</span>
                <div className="hm-row-body">
                  <b>{d.name}</b>
                  <span className="deck-meta">
                    {d.size != null && <span className="deck-count">{d.size} cards</span>}
                    {d.pauper && <span className="deck-pill pauper">Pauper</span>}
                    {here.has(d.key) && <span className="deck-pill">Already Here</span>}
                  </span>
                </div>
                <input type="checkbox" className="pi-check" checked={on} readOnly aria-label={`Import ${d.name}`} />
              </li>
            );
          })}
        </ul>
        {listed.ownerId != null && (
          <label className="toggle small"><input type="checkbox" checked={withCollection} onChange={(e) => setWithCollection(e.target.checked)} />Also import their collection</label>
        )}
        <button className="btn wide pi-go" disabled={!n && !withCollection} onClick={importPicked}>{n ? `Import ${n} Deck${n === 1 ? '' : 's'}` : 'Import Collection'}</button>
      </div>
    );
  }

  return (
    <div className="pi">
      {head('Import a Whole Profile')}
      <div className="chips">
        {(['moxfield', 'archidekt'] as const).map((s) => (
          <button key={s} className={'chip' + (site === s ? ' on' : '')} onClick={() => setSite(s)}>{SITE_INFO[s].label}</button>
        ))}
      </div>
      <div className="field">
        <span className="small">Username or profile link</span>
        <div className="link-import">
          <input className="input" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder={site === 'moxfield' ? 'moxfield.com/users/…' : 'archidekt.com/u/…'}
            value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && find()} />
          <button className="btn" disabled={busy || !input.trim()} onClick={find}>{busy ? '…' : 'Find Decks'}</button>
        </div>
        {msg && <span className="muted small">{msg}</span>}
        {err && <div className="error">{err}</div>}
        <span className="muted small">Public decks only.</span>
      </div>
    </div>
  );
}

/** Reads one deck and saves it. Returns why it was skipped, or whether it landed finished. */
async function importOne(pd: ProfileDeck, proxy: string): Promise<string | { finished: boolean }> {
  const res = await importUrl(pd.url, proxy);
  if ('error' in res) return "couldn't be read.";
  if (!res.commanders.length) return 'has no commander set.';
  const db = await getCards([...res.commanders, ...(res.companion ? [res.companion] : []), ...res.cards.map((c) => c.name)]);
  const c1 = db.get(norm(res.commanders[0]));
  const c2 = res.commanders[1] ? db.get(norm(res.commanders[1])) : undefined;
  if (!c1 || (res.commanders[1] && !c2)) return "commander wasn't found.";
  const comp = res.companion ? db.get(norm(res.companion)) : undefined;
  const commanders = [c1.name, ...(c2 ? [c2.name] : [])];
  const skip = new Set([...commanders, comp?.name].filter(Boolean).map((n) => norm(n!)));
  const unfinished = isUnfinishedImport(res);
  const bracket = pd.bracket && pd.bracket >= 1 && pd.bracket <= 5 ? pd.bracket
    : inferBracket(res.cards.map((c) => db.get(norm(c.name))).filter((c): c is Card => !!c));
  const { createDeck, updateDeck } = useStore.getState();
  const created = createDeck({
    name: res.name, commanders, companion: comp?.name, bracket, format: pd.pauper ? 'pauper' : undefined,
    mode: 'build', comboMode: tuning.combos.default, importedFrom: pd.key,
    cards: [
      ...res.cards.filter((c) => !skip.has(norm(c.name))).map((c) => ({ name: c.name, qty: c.qty, board: 'main' as const, addedBy: 'import' as const })),
      ...res.maybe.map((c) => ({ name: c.name, qty: c.qty, board: 'maybe' as const, addedBy: 'import' as const })),
    ],
  });
  // A deck to finish: its own cards say what it's about, so they set the theme chips.
  if (unfinished) {
    const read = importVision(created);
    if (read) updateDeck({ vision: read.vision, importRead: read.on });
  }
  return { finished: !unfinished };
}
