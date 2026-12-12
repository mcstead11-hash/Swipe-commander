import { useRef, useState } from 'react';
import { toAvatar } from './avatarImage';
import { accounts, accountsOn } from '../config/accounts';
import { useStore } from '../state/store';
import { useAccount, signIn, signOut, deleteAccount, syncAccount, uploadAvatar, removeAvatar, passwordSignIn, signUp, sendCode, verifyCode, setPassword } from '../state/account';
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
  const providerLabel = acct.user?.provider === 'email' ? 'Email' : accounts.providers.find((p) => p.id === acct.user?.provider)?.label;
  return (
    <section className="account-card" aria-label="Account">
      <PhotoPicker />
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
            <SignInOptions />
          </div>
        )}
        {acct.error && <span className="muted small warn">{acct.error}</span>}
      </div>
    </section>
  );
}

/** Sign-in buttons (email opens its form in place). Used in Profile and Home's sign-in sheet. */
export function SignInOptions({ emailFirst = false }: { emailFirst?: boolean }) {
  const acct = useAccount();
  const [emailOpen, setEmailOpen] = useState(emailFirst);
  return (
    <>
      <div className="row wrap account-actions">
        {accounts.email.ready && <button className={'btn small' + (emailOpen ? ' ghost' : '')} disabled={acct.status === 'checking'} onClick={() => setEmailOpen(!emailOpen)}>Email</button>}
        {accounts.providers.filter((p) => p.ready).map((p) => (
          <button key={p.id} className="btn small" disabled={acct.status === 'checking'} onClick={() => void signIn(p.id)}>{p.label}</button>
        ))}
      </div>
      {emailOpen && accounts.email.ready && <EmailForm />}
    </>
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

type Step = 'signin' | 'signup' | 'confirm' | 'forgot' | 'reset';

/** SwipeForge account: email + password. Confirm and reset go by emailed code. */
export function EmailForm() {
  const [step, setStep] = useState<Step>('signin');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const min = accounts.email.minPassword;
  const go = (s: Step, m = '') => { setStep(s); setMsg(m); setCode(''); };
  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setMsg('');
    try { await fn(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim());
  const pwOk = pw.length >= min;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (step === 'signin') void act(async () => { await passwordSignIn(email, pw); });
    if (step === 'signup') void act(async () => { if (await signUp(email, pw)) go('confirm', `We emailed a code to ${email.trim()}.`); });
    if (step === 'confirm') void act(async () => { await verifyCode(email, code, 'signup'); });
    if (step === 'forgot') void act(async () => { await sendCode(email, 'recovery'); go('reset', `We emailed a code to ${email.trim()}.`); });
    if (step === 'reset') void act(async () => { await verifyCode(email, code, 'recovery'); await setPassword(pw); });
  };

  const needsEmail = step !== 'confirm' && step !== 'reset';
  const needsPw = step === 'signin' || step === 'signup' || step === 'reset';
  const needsCode = step === 'confirm' || step === 'reset';
  const ready = (!needsEmail || emailOk) && (!needsPw || (step === 'signin' ? pw.length > 0 : pwOk)) && (!needsCode || code.replace(/\s/g, '').length >= 6);
  const label = { signin: 'Sign In', signup: 'Create Account', confirm: 'Confirm', forgot: 'Send Reset Code', reset: 'Save New Password' }[step];

  return (
    <form className="email-form" onSubmit={submit}>
      {needsEmail && <input className="input" type="email" autoComplete="email" inputMode="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />}
      {needsCode && <input className="input" inputMode="numeric" autoComplete="one-time-code" placeholder="Code from the email" maxLength={12} value={code} onChange={(e) => setCode(e.target.value)} />}
      {needsPw && (
        <input className="input" type="password" autoComplete={step === 'signin' ? 'current-password' : 'new-password'}
          placeholder={step === 'reset' ? `New password (${min}+ characters)` : step === 'signup' ? `Password (${min}+ characters)` : 'Password'}
          value={pw} onChange={(e) => setPw(e.target.value)} />
      )}
      <button className="btn" type="submit" disabled={busy || !ready}>{busy ? 'One Sec…' : label}</button>
      {msg && <span className="muted small">{msg}</span>}
      <div className="row wrap email-links">
        {step === 'signin' && <><button type="button" className="link" onClick={() => go('signup')}>Create Account</button><button type="button" className="link" onClick={() => go('forgot')}>Forgot Password?</button></>}
        {step === 'signup' && <button type="button" className="link" onClick={() => go('signin')}>I Have an Account</button>}
        {step === 'confirm' && <button type="button" className="link" disabled={busy} onClick={() => void act(async () => { await sendCode(email, 'signup'); setMsg('New code sent.'); })}>Send a New Code</button>}
        {step === 'reset' && <button type="button" className="link" disabled={busy} onClick={() => void act(async () => { await sendCode(email, 'recovery'); setMsg('New code sent.'); })}>Send a New Code</button>}
        {(step === 'forgot' || step === 'confirm' || step === 'reset') && <button type="button" className="link" onClick={() => go('signin')}>Back to Sign In</button>}
      </div>
    </form>
  );
}

/** Tap the avatar to pick a photo. Kept on the device, and on the account when signed in. */
function PhotoPicker() {
  const { settings, updateSettings } = useStore();
  const signedIn = useAccount((s) => s.status === 'signedIn');
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const pick = async (f?: File) => {
    if (!f) return;
    setBusy(true); setMsg('');
    try {
      const { dataUrl, blob } = await toAvatar(f);
      updateSettings({ profilePic: dataUrl });
      if (signedIn) await uploadAvatar(blob);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };
  return (
    <div className="photo-picker">
      <button className="avatar-btn" onClick={() => fileRef.current?.click()} aria-label={settings.profilePic ? 'Change photo' : 'Add a photo'} disabled={busy}>
        <Avatar size={56} />
        <span className="avatar-cam" aria-hidden>{busy ? '…' : '+'}</span>
      </button>
      {settings.profilePic && <button className="link small" onClick={() => { updateSettings({ profilePic: undefined }); if (signedIn) void removeAvatar(); }}>Remove</button>}
      {msg && <span className="muted small warn">{msg}</span>}
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void pick(e.target.files?.[0])} />
    </div>
  );
}
