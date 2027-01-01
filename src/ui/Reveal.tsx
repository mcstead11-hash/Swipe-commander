import { deckTag } from '../engine/bracketWhy';
import { useBack } from './back';
import { useEffect, useMemo, useState } from 'react';
import type { Card, Deck } from '../data/types';
import type { DeckStats } from '../engine/stats';
import { cached, shown } from '../data/cards';
import { useStore } from '../state/store';
import { useAccount } from '../state/account';
import { canRefine } from '../engine/cut';
import { buildReveal, diffWord, shortName } from '../engine/reveal';
import { gradeCard, peerIndex } from '../engine/quality';
import { commanderAverage, type CommanderAverage } from '../sources/edhrec';
import { isPauper } from '../engine/pauper';
import { tuning } from '../config/tuning';
import { accounts } from '../config/accounts';
import { ManaSymbol } from './Mana';
import { CardImage } from './SwipeStack';
import { Icon } from './Icons';
import { ComboSheet } from './ComboSheet';
import { lazyNamed, Lazy } from './lazy';
import { builtHere, setWaiting, waitingDecks, waitingToPublish } from '../engine/autoPublish';
import { styleProgress } from '../engine/style';
import { StylePips } from './StylePips';
import { setPrivate, useBuilder } from './autoPublish';

const ShareSheet = lazyNamed(() => import('./Share'), 'ShareSheet');
const ExportSheet = lazyNamed(() => import('./ExportSheet'), 'ExportSheet');
const PlaytestSheet = lazyNamed(() => import('./Playtest'), 'PlaytestSheet');

const artOf = (c?: Card) => (c && shown(c))?.images[0]?.replace('/normal/', '/art_crop/');

/** Says a finished deck is about to go into Browse, before it does, with the way out right there. */
function PublishNote({ deck, onPublish }: { deck: Deck; onPublish: () => void }) {
  const builder = useBuilder();
  const signedIn = useAccount((s) => s.status === 'signedIn');
  const [waiting] = useState(() => waitingToPublish(deck.id)); // for as long as this reveal is open
  useEffect(() => {
    const w = waitingDecks()[deck.id];
    if (w?.what === 'publish' && !w.shown) setWaiting(deck.id, { ...w, shown: true });
  }, [deck.id]);
  if (!accounts.publicDecks || !accounts.autoPublish) return null;
  if (deck.published) return <div className="reveal-publish"><span>In Browse{builder ? ` as @${builder.username}` : ''}.</span></div>;
  if (waiting && signedIn) {
    return deck.private
      ? <div className="reveal-publish" role="status"><span>Private.</span><button className="btn ghost small" onClick={() => void setPrivate(deck, false)}>Publish Instead</button></div>
      : !builder
      ? <div className="reveal-publish"><span>Goes in Browse once you pick a username.</span><span className="row"><button className="btn ghost small" onClick={onPublish}>Pick One</button><button className="btn ghost small" onClick={() => void setPrivate(deck, true).catch(() => undefined)}>Keep Private</button></span></div>
      : <div className="reveal-publish"><span>Goes in Browse as @{builder.username} when you close this.</span><button className="btn ghost small" onClick={() => void setPrivate(deck, true).catch(() => undefined)}>Keep Private</button></div>;
  }
  if (builder || deck.private || !builtHere(deck)) return null;
  return <div className="reveal-publish"><span>Want it in Browse?</span><button className="btn ghost small" onClick={onPublish}>{signedIn ? 'Pick a Username' : 'Sign In to Publish'}</button></div>;
}

/** How close this deck brings Your Style, and the way in once it unlocks. Quiet after it's been opened. */
function StyleNote({ onStyle }: { onStyle: () => void }) {
  const decks = useStore((s) => s.decks);
  const settings = useStore((s) => s.settings);
  const p = styleProgress(decks, settings);
  if (p.fresh) return <div className="reveal-publish"><span><b>Your Style unlocked.</b> See what your decks have in common.</span><button className="btn small" onClick={onStyle}>See It</button></div>;
  if (p.open || !p.have) return null;
  return <div className="reveal-publish"><span>{p.left === 1 ? 'One more finished deck unlocks' : `${p.left} more finished decks unlock`} <b>Your Style</b>.</span><StylePips have={p.have} need={p.need} /></div>;
}

/**
 * The finished-deck reveal (engine/reveal.ts): the payoff when a deck reaches 100. Full screen, one tap
 * (✕, Keep Tweaking or Escape) closes it. Next steps: Share Deck, Refine Deck, Playtest, Publish.
 */
export function RevealScreen({ deck, stats, onClose, onRefine, onStyle }: { deck: Deck; stats: DeckStats; onClose: () => void; onRefine: () => void; onStyle: () => void }) {
  useBack(true, onClose);
  const { baseline, identity, combos, pool, poolCards } = useStore();
  const [avg, setAvg] = useState<CommanderAverage | null>();
  const [sheet, setSheet] = useState<null | 'share' | 'playtest' | 'export'>(null);
  const [comboAt, setComboAt] = useState<number>();

  useEffect(() => {
    let live = true;
    if (isPauper(deck)) { setAvg(null); return; }
    commanderAverage(deck.commanders).then((a) => live && setAvg(a));
    return () => { live = false; };
  }, [deck.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !sheet && comboAt === undefined) onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose, sheet, comboAt]);

  const r = useMemo(() => {
    const peers = peerIndex(poolCards, pool);
    return buildReveal({
      deck, stats, baseline, identity, combos: combos.included, pool, avg,
      grade: (c) => { try { return gradeCard(c, pool.get(c.name), deck, undefined, peers); } catch { return undefined; } },
    });
  }, [deck, stats, baseline, identity, combos.included, pool, poolCards, avg]);

  const art = deck.commanders.map((n) => artOf(cached(n))).filter((u): u is string => !!u).slice(0, 2);
  const who = shortName(deck.commanders);
  const imported = !builtHere(deck); // a list brought in and cut down: the way back out comes first
  const have = new Set([...deck.commanders, ...deck.cards.filter((c) => c.board === 'main').map((c) => c.name)]);
  const from = [
    r.compareFrom.edhrecDecks ? `Lands, curve and creatures: EDHREC's average of ${r.compareFrom.edhrecDecks.toLocaleString('en-US')} ${who} decks.` : '',
    r.compareFrom.favorites ? 'Roles: your favorite decks.' : 'Roles: typical Commander counts.',
  ].filter(Boolean).join(' ');

  return (
    <div className="reveal" role="dialog" aria-modal="true" aria-label="Your deck is done">
      <div className="reveal-scroll">
        <header className="reveal-hero">
          <div className={'reveal-art' + (art.length > 1 ? ' two' : '')}>
            {art.map((u) => <img key={u} src={u} alt="" />)}
          </div>
          <button className="reveal-x" onClick={onClose} aria-label="Close">✕</button>
          <div className="reveal-title">
            <div className="reveal-eyebrow">Deck Forged · 100 Cards</div>
            <h2>{deck.name}</h2>
            <div className="reveal-meta">
              {identity.map((c) => <ManaSymbol key={c} s={c} />)}
              <span>{isPauper(deck) ? 'Pauper Commander' : `Bracket ${deckTag(deck)} · ${tuning.brackets[deckTag(deck)]?.label ?? ''}`}</span>
            </div>
          </div>
        </header>
        <PublishNote deck={deck} onPublish={() => setSheet('share')} />
        {imported && <div className="reveal-publish"><span>At 100 cards. Take your list back with you.</span><button className="btn small" onClick={() => setSheet('export')}>Export</button></div>}
        <StyleNote onStyle={onStyle} />

        <section className="reveal-sec reveal-plan">
          <h5>The Plan</h5>
          <p className="reveal-headline">{r.headline}</p>
          {r.plan.length > 0 && (
            <ul className="reveal-steps">
              {r.plan.map((p, i) => {
                const label = p.role === 'win' ? 'Win' : 'Engine';
                const more = p.count > p.cards.length ? `${p.count} cards` : '';
                return (
                  <li key={p.text}>
                    <b className={r.plan[i - 1]?.role === p.role ? 'again' : undefined}>{label}</b>
                    <div>{p.text}{p.cards.length > 0 && <span className="muted small">{[p.cards.join(', '), more].filter(Boolean).join(' · ')}</span>}</div>
                  </li>
                );
              })}
            </ul>
          )}
          {r.lines.length > 0 && <ul className="reveal-lines">{r.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
          {r.themes.length > 0 && (
            <div className="reveal-themes">{r.themes.map((t) => <span key={t.key} className="reveal-chip">{t.label} <span className="n">{t.count}</span></span>)}</div>
          )}
        </section>

        {r.stars.length > 0 && (
          <section className="reveal-sec">
            <h5>Strongest Cards</h5>
            <div className="reveal-stars">
              {r.stars.map((s, i) => (
                <div key={s.card.name} className="reveal-star" style={{ animationDelay: `${0.12 + i * 0.07}s` }}>
                  <CardImage card={s.card} zoom />
                  <span className="small">{s.why}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {r.combos.length > 0 && (
          <section className="reveal-sec">
            <h5>Combos</h5>
            <ul className="notes">{r.combos.map((c, i) => (
              <li key={c.cards.join('+')}><button className="link combo-row" onClick={() => setComboAt(i)}>{c.cards.join(' + ')}{c.produces[0] ? `: ${c.produces[0]}` : ''} ›</button></li>
            ))}</ul>
          </section>
        )}

        <section className="reveal-sec">
          <h5>Vs a Typical {who} Deck</h5>
          <table className="reveal-compare">
            <thead><tr><th /><th>Yours</th><th>Typical</th><th /></tr></thead>
            <tbody>{r.compare.map((c) => (
              <tr key={c.label}><td>{c.label}</td><td><b>{c.yours}</b></td><td className="muted">{c.typical}</td><td className={'diff ' + c.diff}>{diffWord(c.diff)}</td></tr>
            ))}</tbody>
          </table>
          {r.edhrec && r.edhrec.total > 0 && (
            <p className="reveal-edhrec"><b>{r.edhrec.regulars}</b> cards most {who} decks run.{r.edhrec.own > 0 && <> <b>{r.edhrec.own}</b> pick{r.edhrec.own > 1 ? 's' : ''} that {r.edhrec.own > 1 ? 'are' : 'is'} all yours.</>}</p>
          )}
          <p className="muted small">{avg === undefined ? 'Checking EDHREC…' : from}</p>
        </section>

        <section className="reveal-sec reveal-next">
          <button className="btn wide reveal-share" onClick={() => setSheet('share')}><Icon name="share" size={18} /> Share Deck</button>
          <div className="row">
            {canRefine(deck, stats) && <button className="btn ghost" onClick={onRefine}>Refine Deck</button>}
            <button className="btn ghost" onClick={() => setSheet('playtest')}>Playtest</button>
            <button className="btn ghost" onClick={() => setSheet('export')}>Export</button>
            {accounts.publicDecks && !deck.published && !waitingToPublish(deck.id) && <button className="btn ghost" onClick={() => setSheet('share')}>Publish</button>}
          </div>
          <button className="link reveal-keep" onClick={onClose}>Keep Tweaking</button>
        </section>
      </div>
      {sheet === 'share' && <Lazy quiet><ShareSheet deck={deck} stats={stats} onClose={() => setSheet(null)} /></Lazy>}
      {sheet === 'export' && <Lazy quiet><ExportSheet onClose={() => setSheet(null)} /></Lazy>}
      {sheet === 'playtest' && <Lazy quiet><PlaytestSheet onRefine={onRefine} onClose={() => setSheet(null)} /></Lazy>}
      {comboAt !== undefined && <ComboSheet combos={r.combos.slice(comboAt, comboAt + 1)} have={have} onClose={() => setComboAt(undefined)} />}
    </div>
  );
}
