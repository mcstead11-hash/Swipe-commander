import { useState } from 'react';
import { accounts, accountsOn } from '../config/accounts';
import { useStore } from '../state/store';
import { useAccount, signIn, signOut, deleteAccount, syncAccount } from '../state/account';
import { Avatar } from './ProfileButton';

const ago = (t?: number) => {
  if (!t) return '';
  const s = Math.round((Date.now() - t) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : new Date(t).toLocaleString();
};

/** Top of Profile: name and avatar, plus sign-in when accounts are on. */
export function AccountCard() {
  const { settings, updateSettings } = useStore();
  const acct = useAccount();
  const on = accountsOn();
  const signedIn = acct.status === 'signedIn';
  const providerLabel = accounts.providers.find((p) => p.id === acct.user?.provider)?.label;

  return (
    <section className="account-card" aria-label="Account">
      <Avatar size={56} />
      <div className="account-body">
        <input
          className="account-name"
          aria-label="Your name"
          placeholder={acct.user?.name || 'Add your name'}
          maxLength={40}
          value={settings.profileName || ''}
          onChange={(e) => updateSettings({ profileName: e.target.value || undefined })}
        />
        {signedIn ? (
          <>
            <span className="muted small">
              {providerLabel ? `Signed in with ${providerLabel}` : 'Signed in'}
              {acct.syncing ? ' · Syncing…' : acct.syncedAt ? ` · Synced ${ago(acct.syncedAt)}` : ''}
            </span>
            <div className="row wrap account-actions">
              <button className="btn ghost small" disabled={acct.syncing} onClick={() => void syncAccount()}>Sync Now</button>
              <button className="btn ghost small" onClick={() => void signOut()}>Sign Out</button>
            </div>
          </>
        ) : !on ? (
          <span className="muted small">Saved on this device.</span>
        ) : null}
        {on && !signedIn && (
          <div className="account-signin" style={{ marginTop: 2 }}>
            <span className="muted small">Sign in to keep your decks on every device.</span>
            <div className="row wrap account-actions">
              {accounts.providers.filter((p) => p.ready).map((p) => (
                <button key={p.id} className="btn small" disabled={acct.status === 'checking'} onClick={() => void signIn(p.id)}>{p.label}</button>
              ))}
            </div>
          </div>
        )}
        {acct.error && <span className="muted small warn">{acct.error}</span>}
      </div>
    </section>
  );
}

/** Advanced > Delete Account, only while signed in. */
export function DeleteAccount() {
  const acct = useAccount();
  const [msg, setMsg] = useState('');
  if (acct.status !== 'signedIn') return null;
  return (
    <>
      <hr className="rule" />
      <b>Delete Account</b>
      <p className="muted small">Removes your account and its cloud copy. Decks on this device stay.</p>
      <button className="btn danger" onClick={async () => {
        if (!confirm('Delete your SwipeForge account?')) return;
        try { await deleteAccount(); setMsg('Account deleted.'); } catch (e) { setMsg((e as Error).message); }
      }}>Delete Account</button>
      {msg && <div className="muted small">{msg}</div>}
    </>
  );
}
