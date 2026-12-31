import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { cached, getCards } from '../data/cards';
import type { Deck } from '../data/types';
import { tuning } from '../config/tuning';
import { buildStyle, loadedDecks, loadStyleTags, styleDecks, styleNum, styleProgress, type Style, type Trait } from '../engine/style';
import { reportError } from '../engine/errorLog';
import { typePlural } from '../engine/analytics';
import { homeLists } from './Home';
import { CardArt } from './CardArt';
import { CardImage } from './SwipeStack';
import { CardDetails, Sheet } from './Sheets';
import { ManaSymbol } from './Mana';
import { Icon } from './Icons';
import { Loader } from './Loader';
import { PageBar } from './PageBar';

/** Your Style (engine/style.ts): progress until enough decks are finished, then what they have in common. */
export function StyleScreen({ onHome, onNew, onOpen }: { onHome: () => void; onNew: () => void; onOpen: (id: string, finished: boolean) => void }) {
  const decks = useStore((s) => s.decks);
  const settings = useStore((s) => s.settings);
  const { open, have, need, left } = styleProgress(decks, settings);
  const mine = useMemo(() => styleDecks(decks), [decks]);
  return (
    <div className="pad profile style-page">
      <PageBar title="Your Style" onBack={onHome} />
      {open ? <Unlocked decks={mine} onOpen={onOpen} /> : <Locked decks={mine} all={decks} have={have} need={need} left={left} onNew={onNew} onOpen={onOpen} />}
    </div>
  );
}

/** What the page is, said wherever it can't show itself yet. */
const WHAT = ['What you run more or less of than most', 'The themes and colors you return to', 'The cards you keep picking'];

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
        {WHAT.map((w) => <li key={w}>{w}</li>)}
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
  const [ready, setReady] = useState<Deck[]>([]); // the decks whose cards loaded
  const [tagged, setTagged] = useState(0); // counts again once late card tags are in
  const [card, setCard] = useState<string>();
  const load = useCallback(async () => {
    setState('loading');
    const names = [...new Set(decks.flatMap((d) => [...d.commanders, ...d.cards.filter((c) => c.board === 'main').map((c) => c.name)]))];
    await getCards(names).catch(() => undefined);
    const got = loadedDecks(decks);
    setReady(got);
    if (got.length < decks.length) reportError('source', 'Your Style: cards missing', { data: { decks: decks.length, loaded: got.length, cards: names.length, missing: names.filter((n) => !cached(n)).length } });
    if (got.length < Math.min(decks.length, tuning.style.decks)) return setState('failed');
    const tags = loadStyleTags(got).then(() => setTagged((n) => n + 1));
    await Promise.race([tags, new Promise((r) => setTimeout(r, tuning.style.tagWaitMs))]);
    setState('ready');
  }, [decks]);
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (state === 'ready') updateSettings({ styleSeen: Date.now() }); }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = useMemo(() => (state === 'ready' ? buildStyle(ready) : undefined), [state, ready, tagged]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === 'failed') return (
    <>
      <p className="reveal-headline">How you build, from your {decks.length} finished deck{decks.length === 1 ? '' : 's'}.</p>
      <ul className="reveal-lines">{WHAT.map((w) => <li key={w}>{w}</li>)}</ul>
      <div className="panel">
        <span>{navigator.onLine === false ? 'You\'re offline, so your cards can\'t load yet.' : 'Your cards didn\'t load. Your decks are fine.'}</span>
        <button className="btn" onClick={() => void load()}>Retry</button>
      </div>
    </>
  );
  if (!s) return <Loader what="your style" onRetry={() => void load()} />;
  const of = (n: number) => `${n} of ${s.decks}`;
  const opened = card ? cached(card) : undefined;
  return (
    <>
      <div className="style-hero">
        <div className="style-hero-art" aria-hidden>{ready.slice(0, 5).map((d) => <CardArt key={d.id} name={d.commanders[0]} />)}</div>
        <p className="muted small">From your {s.decks} finished deck{s.decks === 1 ? '' : 's'}</p>
        {ready.length < decks.length && <button className="link small" onClick={() => void load()}>{decks.length - ready.length} more didn't load. Retry</button>}
        <p className="reveal-headline">{s.headline}</p>
      </div>

      {s.traits.length > 0 && (
        <section>
          <h5>Your Habits</h5>
          {s.traits.map((t) => <TraitRow key={t.key} t={t} curve={t.key === 'mv' ? s.curve : undefined} decks={s.decks} onOpen={onOpen} onCard={setCard} />)}
        </section>
      )}

      {(s.most || s.odd) && (
        <section className="style-pair">
          {s.most && <button onClick={() => onOpen(s.most!.id, true)}><CardArt name={s.most.commander} /><span className="style-pair-what">Most Like You</span><b>{s.most.name}</b><span className="muted small">Closest to your average deck.</span></button>}
          {s.odd && <button onClick={() => onOpen(s.odd!.id, true)}><CardArt name={s.odd.commander} /><span className="style-pair-what">Odd One Out</span><b>{s.odd.name}</b><span className="muted small">{s.odd.why}</span></button>}
        </section>
      )}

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

      <section>
        <h5>Colors</h5>
        <div className="style-colors">
          {s.colors.map((c) => <span key={c.color} className={c.decks ? '' : 'none'}><ManaSymbol s={c.color} /><b>{c.decks}</b></span>)}
        </div>
      </section>

      <section>
        <h5>Your Average Deck</h5>
        <div className="style-mix" aria-hidden>{s.types.map((t) => <span key={t.label} style={{ flexGrow: t.n, background: `var(--type-${t.label.toLowerCase()})` }} />)}</div>
        <div className="style-key">{s.types.map((t) => <span key={t.label}><i style={{ background: `var(--type-${t.label.toLowerCase()})` }} />{Math.round(t.n)} {Math.round(t.n) === 1 ? t.label : typePlural(t.label)}</span>)}</div>
        {!s.traits.some((t) => t.key === 'mv') && (
          <><p className="small style-curve-say">Your average spell costs {s.curve.avg.toFixed(1)} mana.</p><MiniCurve curve={s.curve} /></>
        )}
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

/** Spells at each mana value in your average deck, a typical curve outlined on top. */
function MiniCurve({ curve }: { curve: Style['curve'] }) {
  const max = Math.max(...curve.mine, ...curve.typical, 1);
  return (
    <span className="style-curve" role="img" aria-label={`Spells by mana value: ${curve.mine.map((n, i) => `${i === 6 ? '6 or more' : i}: ${Math.round(n)}`).join(', ')}`}>
      {curve.mine.map((n, i) => (
        <span key={i}>
          <span className="style-curve-col"><i style={{ height: `${(n / max) * 100}%` }} /><i className="typ" style={{ height: `${((curve.typical[i] || 0) / max) * 100}%` }} /></span>
          <small>{i === 6 ? '6+' : i}</small>
        </span>
      ))}
      <small className="style-curve-key">Mana value. Outline is typical.</small>
    </span>
  );
}

/** One habit in words, with yours and typical side by side. Tap for each deck and the cards behind it. */
function TraitRow({ t, curve, decks, onOpen, onCard }: { t: Trait; curve?: Style['curve']; decks: number; onOpen: (id: string, finished: boolean) => void; onCard: (name: string) => void }) {
  const max = t.scale ?? Math.max(t.mine, t.typical);
  const num = (n: number) => (t.scale || t.key === 'mv' ? styleNum(n, t.key) : String(Math.round(n)));
  const most = t.scale ?? Math.max(...t.per.map((p) => p.n), 1);
  const bar = (label: string, n: number, cls = '') => (
    <span className={'style-bar ' + cls}><small>{label}</small><span><i style={{ width: `${(n / max) * 100}%` }} /></span><b>{num(n)}</b></span>
  );
  return (
    <details className="style-trait">
      <summary>
        <span className="style-trait-head"><b>{t.label}</b><Icon name="down" size={18} /></span>
        <span className="style-say">{t.say}</span>
        {curve ? <MiniCurve curve={curve} /> : <span aria-hidden>{bar('You', t.mine)}{bar('Typical', t.typical, 'typ')}</span>}
      </summary>
      <ul>{t.per.map((p) => (
        <li key={p.id}><button className="link" onClick={() => onOpen(p.id, true)}>{p.name}</button><span className="style-per" aria-hidden><i style={{ width: `${(p.n / most) * 100}%` }} /></span><b>{styleNum(p.n, t.key)}</b></li>
      ))}</ul>
      {t.cards.length > 0 && (
        <div className="style-behind">
          {t.cards.map((c) => <button key={c.card.name} onClick={() => onCard(c.card.name)} aria-label={c.card.name}><CardArt name={c.card.name} /><span className="small">{c.card.name.split(' // ')[0]}</span>{c.decks > 1 && <span className="muted small">{c.decks} of {decks} decks</span>}</button>)}
        </div>
      )}
    </details>
  );
}
