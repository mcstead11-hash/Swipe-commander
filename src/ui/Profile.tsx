import { useRef, useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { syncNow, downloadBackup, restoreBackup } from '../state/sync';
import { SITE_INFO } from '../engine/importExport';
import { CollectionImport } from './CollectionImport';
import { Icon } from './Icons';
import { DeckImport } from './Setup';
import { PackagesPanel } from './Packages';
import { AccountCard, DeleteAccount } from './Account';
import { useAccount } from '../state/account';

/**
 * Profile: the account card on top (name, and sign-in once accounts are on: ui/Account.tsx),
 * then the app-wide settings grouped by what they're for.
 */
export function ProfileScreen({ onBack, onFeedback, onIntro }: { onBack: () => void; onFeedback: () => void; onIntro?: () => void }) {
  const { settings, updateSettings } = useStore();
  const signedIn = useAccount((a) => a.status === 'signedIn');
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

      <AccountCard />

      <h5>Favorite Decks</h5>
      <FavoriteDecksPanel />

      <h5>My Packages</h5>
      <PackagesPanel />

      <h5>Preferences</h5>
      <div className="panel">
        <b>Deck Site</b>
        <p className="muted small">Used for import and export.</p>
        <div className="chips">
          {(['moxfield', 'archidekt'] as const).map((k) => (
            <button key={k} className={'chip' + ((settings.deckSite ?? 'moxfield') === k ? ' on' : '')} onClick={() => updateSettings({ deckSite: k })}>{SITE_INFO[k].label}</button>
          ))}
        </div>
        <hr className="rule" />
        <b>Guided Mode</b>
        <p className="muted small">Makes sure each deck gets win conditions, answers and graveyard hate, and points out gaps.</p>
        <label className="toggle">
          <input type="checkbox" checked={settings.guided !== false} onChange={(e) => updateSettings({ guided: e.target.checked })} />
          <span>Guided mode</span>
        </label>
        <hr className="rule" />
        <b>Currency</b>
        <p className="muted small">Dollars use TCGplayer, euros use Cardmarket.</p>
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
          <span>Favor cards I own</span>
        </label>
        <div className="muted small">{settings.collection.length} cards in your collection</div>
        <CollectionImport onAdd={(cards, from) => {
          const names = [...new Set([...settings.collection, ...cards.map((c) => c.name)])];
          const added = names.length - settings.collection.length;
          updateSettings({ collection: names });
          setCollMsg(`${from}Added ${added.toLocaleString()} new card${added === 1 ? '' : 's'}.`);
        }} onMsg={setCollMsg}>
          <button className="btn ghost" disabled={!settings.collection.length} onClick={() => { if (confirm('Clear your collection?')) { updateSettings({ collection: [] }); setCollMsg(''); } }}>Clear</button>
        </CollectionImport>
        {collMsg && <div className="muted small">{collMsg}</div>}
      </div>

      <h5>Backup</h5>
      <div className="panel">
        <p className="muted small">Save everything to a file, or bring a saved file back.</p>
        <div className="row wrap">
          <button className="btn ghost" onClick={downloadBackup}>Download Backup</button>
          <button className="btn ghost" onClick={() => fileRef.current?.click()}>Restore Backup</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) { await restoreBackup(f); setSyncMsg('Restored.'); } }} />
        </div>
        {/* Old GitHub Gist sync: hidden now that accounts sync (Matt 2026-12-12); kept only for devices already set up. */}
        {settings.gistToken && (
          <>
            <hr className="rule" />
            <b>GitHub Sync (Old)</b>
            <p className="muted small">Signing in does this for you now.</p>
            <div className="row wrap">
              <button className="btn ghost" onClick={async () => { setSyncMsg('Syncing…'); try { setSyncMsg(await syncNow()); } catch (e) { setSyncMsg(String((e as Error).message)); } }}>Sync Now</button>
              <button className="btn ghost" onClick={() => { updateSettings({ gistToken: undefined, gistId: undefined }); setSyncMsg('GitHub sync turned off.'); }}>Turn Off</button>
            </div>
          </>
        )}
        {syncMsg && <div className="muted small">{syncMsg}</div>}
      </div>

      <h5>How It Works</h5>
      <div className="panel">
        <b>Intro Tour</b>
                <button className="btn ghost" onClick={onIntro}>Replay the Intro</button>
      </div>

      <h5>Feedback</h5>
      <div className="panel">
        <b>Bugs and Ideas</b>
                <button className="btn ghost" onClick={onFeedback}>Send Feedback</button>
      </div>

      {(signedIn || settings.corsProxy) && (
        <>
          <h5>Advanced</h5>
          <div className="panel">
            {/* Link proxy only shows for someone who already set a custom one. */}
            {settings.corsProxy && (
              <>
                <b>Link Proxy</b>
                <p className="muted small">Clear it to use the built-in one.</p>
                <input className="input" inputMode="url" value={settings.corsProxy} onChange={(e) => updateSettings({ corsProxy: e.target.value.trim() || undefined })} />
              </>
            )}
            <DeleteAccount />
          </div>
        </>
      )}
    </div>
  );
}

/** Favorite decks: imported lists the app learns typical counts from. */
function FavoriteDecksPanel() {
  const { favorites, baseline, addFavorite, removeFavorite, loading } = useStore();
  const [adding, setAdding] = useState(false);
  return (
    <div className="panel">
      <p className="muted small">Import decks you like. Suggestions aim for their role counts, curve and lands.</p>
      {favorites.map((f) => (
        <div key={f.id} className="fav"><span>{f.name}</span><button className="link" onClick={() => removeFavorite(f.id)}>Remove</button></div>
      ))}
      {adding ? (
        <DeckImport onParsed={async (d) => { setAdding(false); await addFavorite({ name: d.name, source: 'import', commanders: d.commanders, cards: d.cards }); }} />
      ) : (
        <button className="btn ghost" onClick={() => setAdding(true)}>+ Add a Favorite Deck</button>
      )}
      {loading && <div className="muted small">{loading}</div>}
      {baseline.deckCount > 0 && <p className="muted small">Average of your {baseline.deckCount} favorite{baseline.deckCount > 1 ? 's' : ''}:</p>}
      {baseline.deckCount > 0 && (
        <div className="baseline-grid">
          {tuning.roles.map((r) => <div key={r.key}><span className="muted small">{r.label}</span><b>{baseline.roles[r.key]}</b></div>)}
          <div><span className="muted small">Lands</span><b>{baseline.lands}</b></div>
        </div>
      )}
    </div>
  );
}
