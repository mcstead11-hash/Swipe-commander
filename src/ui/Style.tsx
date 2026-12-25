import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { cached, getCards } from '../data/cards';
import type { Deck } from '../data/types';
import { tuning } from '../config/tuning';
import { buildStyle, loadStyleTags, styleDecks, styleNum, styleProgress, type Trait } from '../engine/style';
import { homeLists } from './Home';
import { CardArt } from './CardArt';
import { CardImage } from './SwipeStack';
import { CardDetails, Sheet } from './Sheets';
import { ManaSymbol } from './Mana';
import { Icon } from './Icons';
import { Loader } from './Loader';

/** Your Style (engine/style.ts): progress until enough decks are finished, then what they have in common. */
export function StyleScreen({ onHome, onNew, onOpen }: { onHome: () => void; onNew: () => void; onOpen: (id: string, finished: boolean) => void }) {
  const decks = useStore((s) => s.decks);
  const settings = useStore((s) => s.settings);
  const { open, have, need, left } = styleProgress(decks, settings);
  const mine = useMemo(() => styleDecks(decks), [decks]);
  return (
    <div className="pad profile style-page">
      <div className="subhead" style={{ justifyContent: 'space-between' }}>
        <button className="link home-btn" onClick={onHome} aria-label="Home"><Icon name="home" size={18} /> Home</button>
        <span>Your Style</span>
        <span style={{ width: 64 }} aria-hidden />
      </div>
      {open ? <Unlocked decks={mine} onOpen={onOpen} /> : <Locked decks={mine} all={decks} have={have} need={need} left={left} onNew={onNew} onOpen={onOpen} />}
    </div>
  );
}

function Locked({ decks, all, have, need, left, onNew, onOpen }: { decks: Deck[]; all: Deck[]; have: number; need: number; left: number; onNew: () => void; onOpen: (id: string, finished: boolean) => void }) {
  const resume = homeLists(all).resume?.d;
  return (
    <>
      <p className="reveal-headline">{left === 1 ? 'One more deck' : `Finish ${left}${have ? ' more' : ''} decks`} to see how you build.</p>
      <div className="style-slots" role="img" aria-label={`${have} of ${need} decks finished`}>
        {Array.from({ length: need }, (_, i) => (decks[i]
          ? <div key={i} className="style-slot on"><CardArt name={decks[i].commanders[0]} /><span className="small">{decks[i].name}</span></div>
          : <div key={i} className="style-slot"><span className="style-empty">{i + 1}</span></div>))}
      </div>
      <h5>What You'll Get</h5>
      <ul className="reveal-lines">
        <li>What you run more or less of than most</li>
        <li>The themes and colors you return to</li>
        <li>The cards you keep picking</li>
      </ul>
      {resume
        ? <button className="btn wide" onClick={() => onOpen(resume.id, false)}>Keep Building {resume.name}</button>
        : <button className="btn wide" onClick={onNew}>New Deck</button>}
      <p className="muted small">Decks you built here count at 100 cards. Pasted lists don't.</p>
    </>
  );
}

function Unlocked({ decks, onOpen }: { decks: Deck[]; onOpen: (id: string, finished: boolean) => void }) {
  const updateSettings = useStore((s) => s.updateSettings);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [tagged, setTagged] = useState(0); // counts again once late card tags are in
  const [card, setCard] = useState<string>();
  const load = useCallback(async () => {
    setState('loading');
    const names = [...new Set(decks.flatMap((d) => [...d.commanders, ...d.cards.filter((c) => c.board === 'main').map((c) => c.name)]))];
    try { await getCards(names); } catch { return setState('failed'); }
    // Half-loaded decks would read as light on everything.
    if (names.filter((n) => cached(n)).length < names.length * 0.98) return setState('failed');
    const tags = loadStyleTags(decks).then(() => setTagged((n) => n + 1));
    await Promise.race([tags, new Promise((r) => setTimeout(r, tuning.style.tagWaitMs))]);
    setState('ready');
  }, [decks]);
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (state === 'ready') updateSettings({ styleSeen: Date.now() }); }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = useMemo(() => (state === 'ready' ? buildStyle(decks) : undefined), [state, decks, tagged]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === 'failed') return <div className="panel"><span>Couldn't load your cards.</span><button className="btn ghost" onClick={() => void load()}>Retry</button></div>;
  if (!s) return <Loader what="your style" onRetry={() => void load()} />;
  const of = (n: number) => `${n} of ${s.decks}`;
  const opened = card ? cached(card) : undefined;
  return (
    <>
      <p className="muted small style-from">From your {s.decks} finished deck{s.decks === 1 ? '' : 's'}</p>
      <p className="reveal-headline">{s.headline}</p>

      {s.traits.length > 0 && <section aria-label="Habits">{s.traits.map((t) => <TraitRow key={t.key} t={t} onOpen={onOpen} />)}</section>}

      {s.themes.length > 0 && (
        <section>
          <h5>Themes You Return To</h5>
          <div className="reveal-themes">{s.themes.map((t) => <span key={t.key} className="reveal-chip">{t.label} <span className="n">{of(t.decks)}</span></span>)}</div>
        </section>
      )}

      {s.regulars.length > 0 && (
        <section>
          <h5>Cards You Keep Picking</h5>
          <div className="reveal-stars">
            {s.regulars.map((r) => (
              <button key={r.card.name} className="reveal-star" onClick={() => setCard(r.card.name)} aria-label={r.card.name}>
                <CardImage card={r.card} /><span className="small">{of(r.decks)} decks</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {s.colors.length > 0 && (
        <section>
          <h5>Colors</h5>
          <div className="style-colors">
            {s.colors.map((c) => <span key={c.color}><ManaSymbol s={c.color} /><b>{c.decks}</b></span>)}
          </div>
        </section>
      )}

      <section>
        <h5>Your Average Deck</h5>
        <table className="reveal-compare">
          <thead><tr><th /><th>Yours</th><th>Typical</th></tr></thead>
          <tbody>{s.average.map((r) => (
            <tr key={r.key}><td>{r.label}</td><td><b className={r.out ? 'accent' : ''}>{styleNum(r.mine, r.key)}</b></td><td className="muted">{styleNum(r.typical, r.key)}</td></tr>
          ))}</tbody>
        </table>
      </section>
      {opened && <Sheet onClose={() => setCard(undefined)}><CardDetails card={opened} /></Sheet>}
    </>
  );
}

/** One habit: yours against typical on a shared scale. Tap for each deck. */
function TraitRow({ t, onOpen }: { t: Trait; onOpen: (id: string, finished: boolean) => void }) {
  const max = Math.max(t.mine, t.typical) * 1.15;
  return (
    <details className="style-trait">
      <summary>
        <span className="style-trait-head"><b>{t.label}</b><span className="muted small">{styleNum(t.mine, t.key)} vs {styleNum(t.typical, t.key)} typical</span></span>
        <span className="style-bar" aria-hidden><span style={{ width: `${(t.mine / max) * 100}%` }} /><i style={{ left: `${(t.typical / max) * 100}%` }} /></span>
      </summary>
      <ul>{t.per.map((p) => <li key={p.id}><button className="link" onClick={() => onOpen(p.id, true)}>{p.name}</button><span>{styleNum(p.n, t.key)}</span></li>)}</ul>
    </details>
  );
}
