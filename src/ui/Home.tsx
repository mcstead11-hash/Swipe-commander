import { useRef, useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { cached } from '../data/cards';
import { DeckImport } from './Setup';
import { PackagesPanel } from './Packages';
import { syncNow, downloadBackup, restoreBackup } from '../state/sync';
import { parseText, SITE_INFO } from '../engine/importExport';
import { BRAND } from '../config/brand';
import { Icon } from './Icons';

export function Home({ onNew, onUpgrade, onChallenge, onOpen }: { onNew: () => void; onUpgrade: () => void; onChallenge: () => void; onOpen: (id: string) => void }) {
  const { decks, deleteDeck } = useStore();
  const [panel, setPanel] = useState<'' | 'baseline' | 'packages' | 'settings'>('');
  return (
    <div className="pad home">
      <section className="hero">
        <header className="home-head">
          <img className="home-mark" src={BRAND.mark} alt="" width={40} height={40} />
          <h1 className="logo" aria-label={BRAND.name}>{BRAND.wordmark[0]}<span className="accent">{BRAND.wordmark[1]}</span></h1>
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
        {([['baseline', 'Favorite Decks', 'heart'], ['packages', 'Packages', 'box'], ['settings', 'Collection & Sync', 'sync']] as const).map(([k, label, icon]) => (
          <button key={k} className={'tab-link' + (panel === k ? ' on' : '')} onClick={() => setPanel(panel === k ? '' : k)} aria-expanded={panel === k}>
            <span className="tool-icon"><Icon name={icon} size={20} /></span><span><b>{label}</b></span>
            <Icon name="chevron" size={18} className="chev" />
          </button>
        ))}
      </div>
      {panel === 'baseline' && <Baseline />}
      {panel === 'packages' && <PackagesPanel />}
      {panel === 'settings' && <SettingsPanel />}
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

function SettingsPanel() {
  const { settings, updateSettings } = useStore();
  const [collText, setCollText] = useState('');
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="panel">
      <label className="toggle">
        <input type="checkbox" checked={settings.collectionOn} onChange={(e) => updateSettings({ collectionOn: e.target.checked })} />
        <span>Use my collection (boosts cards I own)</span>
      </label>
      <div className="muted small">{settings.collection.length} cards in your collection</div>
      <textarea className="input" rows={3} placeholder="Paste your collection (one card per line, quantities OK)" value={collText} onChange={(e) => setCollText(e.target.value)} />
      <div className="row">
        <button className="btn ghost" onClick={() => {
          const p = parseText(collText);
          const names = [...new Set([...settings.collection, ...p.cards.map((c) => c.name)])];
          updateSettings({ collection: names }); setCollText(''); setMsg(`Collection now has ${names.length} cards.`);
        }}>Add to Collection</button>
        <button className="btn ghost" onClick={() => { if (confirm('Clear your collection?')) updateSettings({ collection: [] }); }}>Clear</button>
      </div>

      <h5>Deck Site</h5>
      <p className="muted small">Where you keep your decks. Import and export use this site's format.</p>
      <div className="chips">
        {(['moxfield', 'archidekt'] as const).map((k) => (
          <button key={k} className={'chip' + ((settings.deckSite ?? 'moxfield') === k ? ' on' : '')} onClick={() => updateSettings({ deckSite: k })}>{SITE_INFO[k].label}</button>
        ))}
      </div>

      <h5>Currency</h5>
      <p className="muted small">Prices and budget caps. Dollars are TCGplayer prices, euros are Cardmarket, both via Scryfall. Caps you've set keep their numbers.</p>
      <div className="chips">
        {(['usd', 'eur'] as const).map((k) => (
          <button key={k} className={'chip' + ((settings.currency ?? 'usd') === k ? ' on' : '')} onClick={() => updateSettings({ currency: k })}>{k === 'usd' ? '$ Dollars' : '€ Euros'}</button>
        ))}
      </div>

      <h5>Link Proxy</h5>
      <p className="muted small">Already set up: deck links go through your Cloudflare worker. Leave this blank unless you want to use a different proxy.</p>
      <input className="input" inputMode="url" placeholder={`Using ${tuning.network.corsProxy.replace(/^https:\/\//, '').replace(/\/\?url=$/, '')}`} value={settings.corsProxy || ''} onChange={(e) => updateSettings({ corsProxy: e.target.value.trim() || undefined })} />
      <h5>Sync With Desktop</h5>
      <p className="muted small">Uses a private GitHub Gist. Make a token at github.com/settings/tokens with only the “gist” scope, paste it on both devices, then tap Sync.</p>
      <input className="input" type="password" placeholder="GitHub token (gist scope)" value={settings.gistToken || ''} onChange={(e) => updateSettings({ gistToken: e.target.value.trim() })} />
      <input className="input" placeholder="Gist ID (filled in after first sync; paste it on your other device)" value={settings.gistId || ''} onChange={(e) => updateSettings({ gistId: e.target.value.trim() || undefined })} />
      <div className="row wrap">
        <button className="btn" onClick={async () => { setMsg('Syncing…'); try { setMsg(await syncNow()); } catch (e) { setMsg(String((e as Error).message)); } }}>Sync Now</button>
        <button className="btn ghost" onClick={downloadBackup}>Download Backup</button>
        <button className="btn ghost" onClick={() => fileRef.current?.click()}>Restore Backup</button>
        <input ref={fileRef} type="file" accept="application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) { await restoreBackup(f); setMsg('Restored.'); } }} />
      </div>
      {settings.lastSync && <div className="muted small">Last sync {new Date(settings.lastSync).toLocaleString()}</div>}
      {msg && <div className="muted small">{msg}</div>}
    </div>
  );
}
