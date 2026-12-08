import { useRef, useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { syncNow, downloadBackup, restoreBackup } from '../state/sync';
import { SITE_INFO } from '../engine/importExport';
import { CollectionImport } from './CollectionImport';
import { Icon } from './Icons';
import { DeckImport } from './Setup';
import { PackagesPanel } from './Packages';

/** First letter of the local profile name, or a person glyph when there isn't one. */
function Avatar({ size = 34 }: { size?: number }) {
  const name = useStore((s) => s.settings.profileName?.trim());
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.44 }} aria-hidden>
      {name ? name[0].toUpperCase() : <Icon name="user" size={Math.round(size * 0.58)} />}
    </span>
  );
}

/** Round avatar shown top-right on Home; opens the Profile screen. */
export function ProfileButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="profile-btn" onClick={onClick} aria-label="Profile and settings" title="Profile and settings">
      <Avatar />
    </button>
  );
}

/**
 * Profile: the account card on top (a local name for now; sign-in slots in here later),
 * then the app-wide settings grouped by what they're for.
 */
export function ProfileScreen({ onBack, onFeedback, onIntro }: { onBack: () => void; onFeedback: () => void; onIntro?: () => void }) {
  const { settings, updateSettings } = useStore();
  const [collMsg, setCollMsg] = useState('');
  const [syncMsg, setSyncMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <div className="pad profile">
      <div className="subhead" style={{ justifyContent: 'space-between' }}>
        <button className="link home-btn" onClick={onBack} aria-label="Home"><Icon name="home" size={18} /> Home</button>
        <span>Profile</span>
        <span style={{ width: 64 }} aria-hidden />
      </div>

      <section className="account-card" aria-label="Account">
        <Avatar size={56} />
        <div className="account-body">
          <input
            className="account-name"
            aria-label="Your name"
            placeholder="Add your name"
            maxLength={40}
            value={settings.profileName || ''}
            onChange={(e) => updateSettings({ profileName: e.target.value || undefined })}
          />
          <span className="muted small">Your decks and settings are saved on this device. Sign-in is on the way.</span>
        </div>
      </section>

      <h5>Favorite Decks</h5>
      <FavoriteDecksPanel />

      <h5>My Packages</h5>
      <PackagesPanel />

      <h5>Preferences</h5>
      <div className="panel">
        <b>Deck Site</b>
        <p className="muted small">Where you keep your decks. Import and export use this site's format.</p>
        <div className="chips">
          {(['moxfield', 'archidekt'] as const).map((k) => (
            <button key={k} className={'chip' + ((settings.deckSite ?? 'moxfield') === k ? ' on' : '')} onClick={() => updateSettings({ deckSite: k })}>{SITE_INFO[k].label}</button>
          ))}
        </div>
        <hr className="rule" />
        <b>Guided Mode</b>
        <p className="muted small">On: suggestions make sure each deck gets a few win conditions, answers to tricky threats and some graveyard hate, and Overview and Stats point out gaps. Off: no checks or notes, just your swipes and role targets. Nothing is ever blocked either way.</p>
        <label className="toggle">
          <input type="checkbox" checked={settings.guided !== false} onChange={(e) => updateSettings({ guided: e.target.checked })} />
          <span>Guided mode</span>
        </label>
        <hr className="rule" />
        <b>Currency</b>
        <p className="muted small">Used for prices and budget caps. Dollars are TCGplayer prices, euros are Cardmarket, both via Scryfall. Caps you've set keep their numbers.</p>
        <div className="chips">
          {(['usd', 'eur'] as const).map((k) => (
            <button key={k} className={'chip' + ((settings.currency ?? 'usd') === k ? ' on' : '')} onClick={() => updateSettings({ currency: k })}>{k === 'usd' ? '$ Dollars' : '€ Euros'}</button>
          ))}
        </div>
      </div>

      <h5>Collection</h5>
      <div className="panel">
        <label className="toggle">
          <input type="checkbox" checked={settings.collectionOn} onChange={(e) => updateSettings({ collectionOn: e.target.checked })} />
          <span>Use my collection (boosts cards I own)</span>
        </label>
        <div className="muted small">{settings.collection.length} cards in your collection</div>
        <CollectionImport onAdd={(cards, from) => {
          const names = [...new Set([...settings.collection, ...cards.map((c) => c.name)])];
          const added = names.length - settings.collection.length;
          updateSettings({ collection: names });
          setCollMsg(`${from}Added ${added.toLocaleString()} new card${added === 1 ? '' : 's'}. Your collection now has ${names.length.toLocaleString()}.`);
        }} onMsg={setCollMsg}>
          <button className="btn ghost" disabled={!settings.collection.length} onClick={() => { if (confirm('Clear your collection?')) { updateSettings({ collection: [] }); setCollMsg(''); } }}>Clear</button>
        </CollectionImport>
        {collMsg && <div className="muted small">{collMsg}</div>}
      </div>

      <h5>Sync & Backup</h5>
      <div className="panel">
        <b>Sync With Desktop</b>
        <p className="muted small">Uses a private GitHub Gist. Make a token at github.com/settings/tokens with only the “gist” scope, paste it on both devices, then tap Sync.</p>
        <input className="input" type="password" placeholder="GitHub token (gist scope)" value={settings.gistToken || ''} onChange={(e) => updateSettings({ gistToken: e.target.value.trim() })} />
        <input className="input" placeholder="Gist ID (filled in after first sync; paste it on your other device)" value={settings.gistId || ''} onChange={(e) => updateSettings({ gistId: e.target.value.trim() || undefined })} />
        <div className="row wrap">
          <button className="btn" onClick={async () => { setSyncMsg('Syncing…'); try { setSyncMsg(await syncNow()); } catch (e) { setSyncMsg(String((e as Error).message)); } }}>Sync Now</button>
          <button className="btn ghost" onClick={downloadBackup}>Download Backup</button>
          <button className="btn ghost" onClick={() => fileRef.current?.click()}>Restore Backup</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) { await restoreBackup(f); setSyncMsg('Restored.'); } }} />
        </div>
        {settings.lastSync && <div className="muted small">Last sync {new Date(settings.lastSync).toLocaleString()}</div>}
        {syncMsg && <div className="muted small">{syncMsg}</div>}
      </div>

      <h5>How It Works</h5>
      <div className="panel">
        <b>Intro Tour</b>
        <p className="muted small">The quick tour from your first visit: swipes, strong picks, spice and stars.</p>
        <button className="btn ghost" onClick={onIntro}>Replay the Intro</button>
      </div>

      <h5>Feedback</h5>
      <div className="panel">
        <b>Bugs and Ideas</b>
        <p className="muted small">Something broken, or something you wish it did? Send it in, screenshots welcome.</p>
        <button className="btn ghost" onClick={onFeedback}>Send Feedback</button>
      </div>

      <h5>Advanced</h5>
      <div className="panel">
        <b>Link Proxy</b>
        <p className="muted small">Already set up: deck links go through your Cloudflare worker. Leave this blank unless you want to use a different proxy.</p>
        <input className="input" inputMode="url" placeholder={`Using ${tuning.network.corsProxy.replace(/^https:\/\//, '').replace(/\/\?url=$/, '')}`} value={settings.corsProxy || ''} onChange={(e) => updateSettings({ corsProxy: e.target.value.trim() || undefined })} />
      </div>
    </div>
  );
}

/** Favorite decks: imported lists the app learns typical counts from. */
function FavoriteDecksPanel() {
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
