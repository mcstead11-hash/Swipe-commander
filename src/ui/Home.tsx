import { useRef, useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { cached } from '../data/cards';
import { DeckImport } from './Setup';
import { PackagesPanel } from './Packages';
import { syncNow, downloadBackup, restoreBackup } from '../state/sync';
import { parseText } from '../engine/importExport';

export function Home({ onNew, onUpgrade, onChallenge, onOpen }: { onNew: () => void; onUpgrade: () => void; onChallenge: () => void; onOpen: (id: string) => void }) {
  const { decks, deleteDeck } = useStore();
  const [panel, setPanel] = useState<'' | 'baseline' | 'packages' | 'settings'>('');
  return (
    <div className="pad home">
      <h1 className="logo">Swipe Commander</h1>
      <div className="row">
        <button className="btn wide" onClick={onNew}>New Deck</button>
        <button className="btn ghost wide" onClick={onUpgrade}>Upgrade / Finish a Deck</button>
      </div>
      {decks.length > 0 && <h5>Your decks</h5>}
      <ul className="deck-cards">
        {decks.map((d) => {
          const c = cached(d.commanders[0]);
          const size = d.cards.filter((x) => x.board === 'main').reduce((s, x) => s + x.qty, 0) + d.commanders.length;
          return (
            <li key={d.id} onClick={() => onOpen(d.id)} style={c?.images[0] ? { backgroundImage: `url(${c.images[0].replace('/normal/', '/art_crop/')})` } : undefined}>
              <div className="deck-card-body">
                <b>{d.name}</b>
                <span className="small">{size}/100 · Bracket {d.bracket}{d.mode === 'upgrade' ? ' · Upgrade' : ''}</span>
              </div>
              <button className="x" onClick={(e) => { e.stopPropagation(); if (confirm(`Delete ${d.name}?`)) deleteDeck(d.id); }} aria-label="Delete">×</button>
            </li>
          );
        })}
      </ul>
      <button className="challenge-tile" onClick={onChallenge}>
        <span className="challenge-dice">🎲</span>
        <span><b>Challenge</b><span className="muted small"> Roll a surprising commander and a theme to build around</span></span>
      </button>
      <div className="row">
        <button className={'tab-link' + (panel === 'baseline' ? ' on' : '')} onClick={() => setPanel(panel === 'baseline' ? '' : 'baseline')}>Favorite Decks</button>
        <button className={'tab-link' + (panel === 'packages' ? ' on' : '')} onClick={() => setPanel(panel === 'packages' ? '' : 'packages')}>Packages</button>
        <button className={'tab-link' + (panel === 'settings' ? ' on' : '')} onClick={() => setPanel(panel === 'settings' ? '' : 'settings')}>Collection & Sync</button>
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

      <label className="toggle">
        <input type="checkbox" checked={settings.goalAI !== false} onChange={(e) => updateSettings({ goalAI: e.target.checked })} />
        <span>Read my deck goals with Claude (through your worker; off = phrase list only)</span>
      </label>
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
