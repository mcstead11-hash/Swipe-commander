import { useStore } from '../state/store';
import { cached } from '../data/cards';
import { BRAND } from '../config/brand';
import { Icon } from './Icons';
import { ProfileButton } from './Profile';

export function Home({ onProfile, onNew, onUpgrade, onChallenge, onOpen }: { onProfile: () => void; onNew: () => void; onUpgrade: () => void; onChallenge: () => void; onOpen: (id: string) => void }) {
  const { decks, deleteDeck } = useStore();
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
    </div>
  );
}
