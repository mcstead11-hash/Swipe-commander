import { useRef, useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { cached } from '../data/cards';
import { DeckImport } from './Setup';
import { PackagesPanel } from './Packages';
import { syncNow, downloadBackup, restoreBackup } from '../state/sync';
import { parseText } from '../engine/importExport';
import { BRAND } from '../config/brand';

export function Home({ onNew, onUpgrade, onChallenge, onOpen }: { onNew: () => void; onUpgrade: () => void; onChallenge: () => void; onOpen: (id: string) => void }) {
  const { decks, deleteDeck } = useStore();
  const [panel, setPanel] = useState<'' | 'baseline' | 'packages' | 'settings'>('');
  return (
    <div className="pad home">
      <header className="home-head">
        <img className="home-mark" src={BRAND.mark} alt="" width={40} height={40} />
        <div>
          <h1 className="logo">{BRAND.name}</h1>
          <div className="home-tagline">{BRAND.tagline}</div>
        </div>
      </header>
      <div className="home-actions">
        <button className="action-card primary" onClick={onNew}>
          <b>New Deck</b>
          <span>Start from a commander</span>
        </button>
        <button className="action-card" onClick={onUpgrade}>
          <b>Upgrade / Finish</b>
          <span>Import a list and improve it</span>
        </button>
      </div>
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
                </span>
                <span className="deck-progress"><span style={{ width: `${Math.min(100, size)}%` }} /></span>
              </div>
              <button className="x" onClick={(e) => { e.stopPropagation(); if (confirm(`Delete ${d.name}?`)) deleteDeck(d.id); }} aria-label="Delete">×</button>
            </li>
          );
        })}
      </ul>
      <button className="challenge-tile" onClick={onChallenge}>
        <span className="challenge-dice">🎲</span>
        <span><b>Challenge</b><span className="muted small"> Roll a surprising commander and a theme to build around</span></span>
        <span className="chev" aria-hidden>›</span>
      </button>
      <h5>Library</h5>
      <div className="tool-list">
        {([['baseline', 'Favorite Decks', 'Decks the app learns your habits from'], ['packages', 'Packages', 'Card bundles you add in one tap'], ['settings', 'Collection & Sync', 'Your cards, link proxy and backups']] as const).map(([k, label, sub]) => (
          <button key={k} className={'tab-link' + (panel === k ? ' on' : '')} onClick={() => setPanel(panel === k ? '' : k)} aria-expanded={panel === k}>
            <span><b>{label}</b><span className="muted small">{sub}</span></span>
            <span className="chev" aria-hidden>›</span>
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

      <h5>Link proxy (for Moxfield links)</h5>
      <p className="muted small">Already set up: Moxfield and Archidekt links go through your Cloudflare worker. Leave this blank unless you want to use a different proxy.</p>
      <input className="input" inputMode="url" placeholder={`Using ${tuning.network.corsProxy.replace(/^https:\/\//, '').replace(/\/\?url=$/, '')}`} value={settings.corsProxy || ''} onChange={(e) => updateSettings({ corsProxy: e.target.value.trim() || undefined })} />
      <h5>Sync with desktop</h5>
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
