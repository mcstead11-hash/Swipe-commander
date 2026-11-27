import { useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { cached } from '../data/cards';
import { DeckImport } from './Setup';
import { PackagesPanel } from './Packages';
import { BRAND } from '../config/brand';
import { Icon } from './Icons';
import { ProfileButton } from './Profile';

export function Home({ onProfile, onNew, onUpgrade, onChallenge, onOpen }: { onProfile: () => void; onNew: () => void; onUpgrade: () => void; onChallenge: () => void; onOpen: (id: string) => void }) {
  const { decks, deleteDeck } = useStore();
  const [panel, setPanel] = useState<'' | 'baseline' | 'packages'>('');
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
            const d = decks[i];
            const img = d && cached(d.commanders[0])?.images[0];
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
      {decks.length > 0 && <h5>Your Decks</h5>}
      <ul className="deck-cards">
        {decks.map((d) => {
          const arts = d.commanders.map((n) => cached(n)?.images[0]?.replace('/normal/', '/art_crop/')).filter(Boolean) as string[];
          const size = d.cards.filter((x) => x.board === 'main').reduce((s, x) => s + x.qty, 0) + d.commanders.length;
          return (
            <li key={d.id} onClick={() => onOpen(d.id)}>
              {arts.length > 0 && (
                <div className="deck-art" aria-hidden>
                  {arts.map((a) => <span key={a} style={{ backgroundImage: `url(${a})` }} />)}
                </div>
              )}
              <div className="deck-card-body">
                <b>{d.name}</b>
                <span className="deck-meta">
                  <span className="deck-count">{size}/100</span>
                  <span className="deck-pill">Bracket {d.bracket}</span>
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
        })}
      </ul>
      <h5>More</h5>
      <div className="tool-list">
        {([['baseline', 'Favorite Decks', 'heart'], ['packages', 'Packages', 'box']] as const).map(([k, label, icon]) => (
          <button key={k} className={'tab-link' + (panel === k ? ' on' : '')} onClick={() => setPanel(panel === k ? '' : k)} aria-expanded={panel === k}>
            <span className="tool-icon"><Icon name={icon} size={20} /></span><span><b>{label}</b></span>
            <Icon name="chevron" size={18} className="chev" />
          </button>
        ))}
      </div>
      {panel === 'baseline' && <Baseline />}
      {panel === 'packages' && <PackagesPanel />}
    </div>
  );
}

function Baseline() {
  const { favorites, baseline, addFavorite, removeFavorite, loading } = useStore();
  const [adding, setAdding] = useState(false);
  return (
    <div className="panel">
      <p className="muted small">Import decks you like. The app learns your usual role counts, curve and land count from them, and quietly fills gaps toward those numbers.</p>
      {favorites.map((f) => (
        <div key={f.id} className="fav"><span>{f.name}</span><button className="link" onClick={() => removeFavorite(f.id)}>Remove</button></div>
      ))}
      {adding ? (
        <DeckImport onParsed={async (d) => { setAdding(false); await addFavorite({ name: d.name, source: 'import', commanders: d.commanders, cards: d.cards }); }} />
      ) : (
        <button className="btn ghost" onClick={() => setAdding(true)}>+ Add a Favorite Deck</button>
      )}
      {loading && <div className="muted small">{loading}</div>}
      {baseline.deckCount > 0 && <p className="muted small">Average per deck across your {baseline.deckCount} favorite{baseline.deckCount > 1 ? 's' : ''}:</p>}
      {baseline.deckCount > 0 && (
        <div className="baseline-grid">
          {tuning.roles.map((r) => <div key={r.key}><span className="muted small">{r.label}</span><b>{baseline.roles[r.key]}</b></div>)}
          <div><span className="muted small">Lands</span><b>{baseline.lands}</b></div>
        </div>
      )}
    </div>
  );
}
