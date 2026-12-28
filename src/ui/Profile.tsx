import { LEVEL, useBack } from './back';
import { useEffect, useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { SITE_INFO } from '../engine/importExport';
import { CollectionImport } from './CollectionImport';
import { Icon } from './Icons';
import { DeckImport } from './Setup';
import { bundlesOf } from '../engine/lists';
import { PackagesPanel } from './Packages';
import { RulesPanel } from './Rules';
import { AccountCard, DeleteAccount } from './Account';
import { BlockedBuilders } from './Safety';
import { useSeesStats } from './appStatsAccess';
import { lazyNamed, Lazy } from './lazy';
import { useAccount } from '../state/account';
import { HELP } from '../content/help';
import { CHANGES } from '../content/changes';
import { FAN_CONTENT } from '../content/pages';
import { hasNews } from '../engine/news';
import { adminOn, setAdmin } from '../engine/steerLog';

/**
 * Profile: the account card on top (name, and sign-in once accounts are on: ui/Account.tsx),
 * then the app-wide settings grouped by what they're for.
 */
type Page = 'profile' | 'mine' | 'favorites' | 'packages' | 'collection' | 'rules' | 'help' | 'news' | 'appStats';
const MINE = 'My Cards & Decks';
const AppStats = lazyNamed(() => import('./AppStats'), 'AppStats');

declare const __BUILD_LABEL__: string;
const buildLabel = () => (typeof __BUILD_LABEL__ === 'string' ? __BUILD_LABEL__ : 'dev');

export function ProfileScreen({ onBack, onFeedback, onIntro }: { onBack: () => void; onFeedback: () => void; onIntro?: () => void }) {
  const { settings, updateSettings, favorites, packages, decks } = useStore();
  const news = hasNews(settings.newsSeen, decks.length);
  const signedIn = useAccount((a) => a.status === 'signedIn');
  // Favorite Decks, Packages and Collection live together in one folder, each on its own page (Matt 2026-12-12).
  const [page, setPage] = useState<Page>('profile');
  const under: Page = page === 'favorites' || page === 'packages' || page === 'collection' ? 'mine' : 'profile';
  useBack(page === 'profile' ? 0 : under === 'mine' ? 2 : 1, () => setPage(under), LEVEL.step);
  const seesStats = useSeesStats(); // Matt only
  // Hidden admin tools (steering log on the swipe screen): tap the version line tuning.steerLog.unlockTaps times.
  const [admin, setAdminState] = useState(adminOn);
  const [taps, setTaps] = useState(0);
  const tapVersion = () => {
    const n = taps + 1;
    if (n < tuning.steerLog.unlockTaps) return setTaps(n);
    setTaps(0);
    setAdmin(!admin);
    setAdminState(!admin);
  };
  useEffect(() => { window.scrollTo(0, 0); }, [page]);

  const head = (title: string, back: Page | null) => (
    <div className="subhead" style={{ justifyContent: 'space-between' }}>
      {back
        ? <button className="link" onClick={() => setPage(back)}>‹ {back === 'profile' ? 'Profile' : MINE}</button>
        : <button className="link home-btn" onClick={onBack} aria-label="Home"><Icon name="home" size={18} /> Home</button>}
      <span>{title}</span>
      <span style={{ width: 64 }} aria-hidden />
    </div>
  );
  const row = (to: Page, title: string, sub: string) => (
    <button className="fav folder-row" onClick={() => setPage(to)}>
      <span><b>{title}</b><br /><span className="muted small">{sub}</span></span><span className="muted">›</span>
    </button>
  );
  const plural = (n: number, w: string) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;

  if (page === 'mine') return (
    <div className="pad profile">
      {head(MINE, 'profile')}
      <div className="panel">
        {row('favorites', 'Favorite Decks', plural(favorites.length, 'deck'))}
        {row('packages', 'My Packages', plural(bundlesOf(packages).length, 'package'))}
        {row('collection', 'Collection', plural(settings.collection.length, 'card'))}
      </div>
    </div>
  );
  if (page === 'favorites') return <div className="pad profile">{head('Favorite Decks', 'mine')}<FavoriteDecksPanel /></div>;
  if (page === 'packages') return <div className="pad profile">{head('My Packages', 'mine')}<PackagesPanel /></div>;
  if (page === 'collection') return <div className="pad profile">{head('Collection', 'mine')}<CollectionPanel /></div>;
  if (page === 'rules') return <div className="pad profile">{head('My Rules', 'profile')}<RulesPanel /></div>;
  if (page === 'appStats') return <div className="pad profile">{head('App Stats', 'profile')}<Lazy><AppStats /></Lazy></div>;
  if (page === 'help') return (
    <div className="pad profile">
      {head('Help & FAQ', 'profile')}
      {HELP.map((s) => (
        <section key={s.title}>
          <h5>{s.title}</h5>
          <div className="panel faq">
            {s.items.map((i) => <details key={i.q}><summary>{i.q}</summary><p>{i.a}</p></details>)}
          </div>
        </section>
      ))}
      <div className="panel faq-more">
        <span className="muted small">Didn't find it?</span>
        <button className="btn ghost" onClick={onFeedback}>Send Feedback</button>
      </div>
    </div>
  );
  if (page === 'news') return (
    <div className="pad profile">
      {head("What's New", 'profile')}
      {CHANGES.map((r) => (
        <section key={r.id} className="panel release">
          <b>{r.title}</b>
          <div className="muted small">{r.date}</div>
          <ul>{r.items.map((i) => <li key={i}>{i}</li>)}</ul>
        </section>
      ))}
    </div>
  );

  return (
    <div className="pad profile">
      {head('Profile', null)}

      <AccountCard />

      <div className="panel">
        {row('mine', MINE, 'Favorite decks, packages and collection')}
        {row('rules', 'My Rules', settings.rules?.length ? plural(settings.rules.length, 'rule') : 'Cards you never want to see, in every deck or some')}
        {seesStats && row('appStats', 'App Stats', 'Everyone’s swipes and decks. Only you can see this.')}
      </div>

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
          <span>Use Guided Mode</span>
        </label>
        <hr className="rule" />
        <b>Learning Notes</b>
        <p className="muted small">Says when your swipes change the feed.</p>
        <label className="toggle">
          <input type="checkbox" checked={settings.learnNotes !== false} onChange={(e) => updateSettings({ learnNotes: e.target.checked })} />
          <span>Show Learning Notes</span>
        </label>
        <hr className="rule" />
        <b>Cheater Stamps</b>
        <p className="muted small">Calls out Challenge spins you nudged by hand.</p>
        <label className="toggle">
          <input type="checkbox" checked={settings.cheaterStamps !== false} onChange={(e) => updateSettings({ cheaterStamps: e.target.checked })} />
          <span>Show Cheater Stamps</span>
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

      <h5>Help</h5>
      <div className="panel">
        {row('help', 'Help & FAQ', 'Swiping, suggestions, decks, your data')}
        <button className="fav folder-row" onClick={() => { setPage('news'); if (news) updateSettings({ newsSeen: CHANGES[0].id }); }}>
          <span><b>What's New</b>{news && <span className="news-pill">New</span>}<br /><span className="muted small">{CHANGES[0].title}</span></span><span className="muted">›</span>
        </button>
        <button className="fav folder-row" onClick={onIntro}>
          <span><b>Replay the Intro</b><br /><span className="muted small">A quick look at the swipe moves</span></span><span className="muted">›</span>
        </button>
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
            {signedIn && <BlockedBuilders />}
            <DeleteAccount />
          </div>
        </>
      )}

      {admin && (
        <>
          <h5>Admin</h5>
          <div className="panel">
            <b>Steering Log</b>
            <p className="muted small">On for this device. The swipe screen shows a 🛠 Log button.</p>
            <button className="btn ghost" onClick={() => { setAdmin(false); setAdminState(false); }}>Turn Off</button>
          </div>
        </>
      )}

      <footer className="profile-foot">
        <nav className="foot-links">
          {[['about.html', 'About'], ['privacy.html', 'Privacy'], ['terms.html', 'Terms']].map(([f, l]) => (
            <a key={f} className="muted small" href={`./${f}`} target="_blank" rel="noopener">{l}</a>
          ))}
        </nav>
        <p className="muted small" onClick={tapVersion}>Version {buildLabel()}{admin ? ' · Admin' : ''}</p>
        <p className="muted tiny">{FAN_CONTENT}</p>
      </footer>
    </div>
  );
}

/** Collection: cards you own, favored in suggestions when switched on. */
function CollectionPanel() {
  const { settings, updateSettings } = useStore();
  const [collMsg, setCollMsg] = useState('');
  return (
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
