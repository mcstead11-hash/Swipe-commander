import { isPauper } from '../engine/pauper';
import { useState } from 'react';
import { useStore } from '../state/store';
import type { Deck } from '../data/types';
import { cached, withPrint } from '../data/cards';
import { BRAND } from '../config/brand';
import { Icon } from './Icons';
import { ProfileButton } from './ProfileButton';

export function Home({ onProfile, onNew, onUpgrade, onChallenge, onOpen }: { onProfile: () => void; onNew: () => void; onUpgrade: () => void; onChallenge: () => void; onOpen: (id: string, finished: boolean) => void }) {
  const { decks, deleteDeck } = useStore();
  const [showFinished, setShowFinished] = useState(() => readFlag(FINISHED_KEY, false));
  const toggleFinished = (open: boolean) => { setShowFinished(open); writeFlag(FINISHED_KEY, open); };
  // Decks still being built: open by default, since that's where the work is.
  const [showFoundry, setShowFoundry] = useState(() => readFlag(FOUNDRY_KEY, true));
  const toggleFoundry = (open: boolean) => { setShowFoundry(open); writeFlag(FOUNDRY_KEY, open); };
  const { recent, active, finished } = homeGroups(decks);
  const tile = ({ d, size }: { d: Deck; size: number }) => {
    // Pauper Commander decks show their commanders' uncommon printing.
    const arts = d.commanders.map((n) => { const c = cached(n); return (c && isPauper(d) ? withPrint(c, c.pdhCmdrPrint) : c)?.images[0]?.replace('/normal/', '/art_crop/'); }).filter(Boolean) as string[];
    return (
      <li key={d.id} onClick={() => onOpen(d.id, size >= 100)}>
        {arts.length > 0 && (
          <div className="deck-art" aria-hidden>
            {arts.map((a) => <span key={a} style={{ backgroundImage: `url(${a})` }} />)}
          </div>
        )}
        <div className="deck-card-body">
          <b>{d.name}</b>
          <span className="deck-meta">
            <span className="deck-count">{size}/100</span>
            {isPauper(d) ? <span className="deck-pill pauper" title="Pauper Commander: uncommon commander, commons in the 99">Pauper</span> : <span className="deck-pill">Bracket {d.bracket}</span>}
            {d.mode === 'upgrade' && <span className="deck-pill">Upgrade</span>}
            {d.challenge && (
              <span className={'deck-pill flair' + (d.challenge.cheated ? ' cheater' : '')} title={d.challenge.cheated ? 'Challenge deck, and a wheel was dragged' : 'Made from a Challenge spin'}>
                <Icon name="dice" size={12} />{d.challenge.cheated ? 'Cheater' : 'Challenge'}
              </span>
            )}
          </span>
          <span className="deck-progress"><span style={{ width: `${Math.min(100, size)}%` }} /></span>
        </div>
        <button className="x" onClick={(e) => { e.stopPropagation(); if (confirm(`Delete ${d.name}?`)) deleteDeck(d.id); }} aria-label="Delete">×</button>
      </li>
    );
  };
  return (
    <div className="pad home">
      <section className="hero">
        <header className="home-head">
          <img className="home-mark" src={BRAND.mark} alt="" width={40} height={40} />
          <h1 className="logo" aria-label={BRAND.name}>{BRAND.wordmark[0]}<span className="accent">{BRAND.wordmark[1]}</span></h1>
          <ProfileButton onClick={onProfile} />
        </header>
        <div className="hero-fan" aria-hidden>
          {[0, 1, 2].map((i) => {
            const d = recent[i]?.d;
            const c0 = d && cached(d.commanders[0]);
            const img = c0 && (isPauper(d) ? withPrint(c0, c0.pdhCmdrPrint) : c0).images[0];
            return <span key={i} className={'fan-card f' + i + (img ? '' : ' back')} style={img ? { backgroundImage: `url(${img})` } : undefined} />;
          })}
        </div>
        <h2 className="hero-title">Forge your next<br /><span className="accent">Commander deck.</span></h2>
        <p className="hero-sub">Swipe right on the cards you love.</p>
        <div className="home-actions">
          <button className="action-card primary" onClick={onNew}><Icon name="plus" /><b>New Deck</b></button>
          <button className="action-card" onClick={onUpgrade}><Icon name="upgrade" /><b>Upgrade / Finish</b></button>
          <button className="action-card challenge" onClick={onChallenge}>
            <Icon name="dice" /><b>Challenge</b><span>Random commander and theme</span>
            <Icon name="chevron" size={18} className="chev" />
          </button>
        </div>
      </section>
      {recent.length > 0 && (
        <section className="deck-folder recent-decks" aria-label="Recent decks">
          <h3 className="folder-head"><span>Recent Decks</span></h3>
          <ul className="deck-cards">{recent.map(tile)}</ul>
        </section>
      )}
      {active.length > 0 && (
        <details className="deck-folder foundry-decks" open={showFoundry} onToggle={(e) => toggleFoundry((e.currentTarget as HTMLDetailsElement).open)}>
          <summary><span>In The Foundry</span><span className="count">{active.length}</span><Icon name="chevron" size={16} className="chev" /></summary>
          <ul className="deck-cards">{active.map(tile)}</ul>
        </details>
      )}
      {finished.length > 0 && (
        <details className="deck-folder finished-decks" open={showFinished} onToggle={(e) => toggleFinished((e.currentTarget as HTMLDetailsElement).open)}>
          <summary><span>Finished Decks</span><span className="count">{finished.length}</span><Icon name="chevron" size={16} className="chev" /></summary>
          <ul className="deck-cards">{finished.map(tile)}</ul>
        </details>
      )}
    </div>
  );
}

/** Cards in the 100: main board plus the commander(s). */
export const deckSize = (d: Deck) => d.cards.filter((x) => x.board === 'main').reduce((s, x) => s + x.qty, 0) + d.commanders.length;
/** Most recently changed first; older saves without timestamps fall back to when they were made, then sink. */
const lastChange = (d: Deck) => d.updatedAt || d.createdAt || 0;
export const byLastChange = (a: { d: Deck }, b: { d: Deck }) => lastChange(b.d) - lastChange(a.d);

/** How many of the latest-changed decks stay pinned at the top of Home. */
export const RECENT_COUNT = 5;
type Sized = { d: Deck; size: number };
/** Home's deck groups: the 5 most recently changed decks on top, then the rest split into in-progress and finished (no repeats). */
export function homeGroups(decks: Deck[]): { recent: Sized[]; active: Sized[]; finished: Sized[] } {
  const sized = decks.map((d) => ({ d, size: deckSize(d) })).sort(byLastChange);
  const recent = sized.slice(0, RECENT_COUNT);
  const rest = sized.slice(RECENT_COUNT);
  return { recent, active: rest.filter((x) => x.size < 100), finished: rest.filter((x) => x.size >= 100) };
}

const FINISHED_KEY = 'home.finishedOpen';
const FOUNDRY_KEY = 'home.foundryOpen';
function readFlag(k: string, fallback: boolean) { try { const v = localStorage.getItem(k); return v === null ? fallback : v === '1'; } catch { return fallback; } }
function writeFlag(k: string, v: boolean) { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* private mode */ } }
