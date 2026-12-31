import { useEffect, useRef, useState } from 'react';
import { Sheet } from './Sheets';
import { toAvatar } from './avatarImage';
import { accounts, accountsOn } from '../config/accounts';
import { useStore } from '../state/store';
import { useAccount, signIn, signOut, deleteAccount, syncAccount, uploadAvatar, removeAvatar, passwordSignIn, signUp, sendCode, verifyCode, UNCONFIRMED, setPassword, usernameAvailable, setUsername } from '../state/account';
import { cleanUsername, usernameProblem } from '../engine/username';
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
  const providerLabel = acct.user?.provider === 'email' ? 'your SwipeForge account' : accounts.providers.find((p) => p.id === acct.user?.provider)?.label;
  const [sheet, setSheet] = useState(false);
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
            <UsernameEditor />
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
          <div className="account-signin">
            <span className="muted small">{acct.status === 'guest' ? 'Backed up. Sign in to use it on any device.' : 'Saved on this device.'}</span>
            <div className="row wrap account-actions">
              <button className="btn small" disabled={acct.status === 'checking'} onClick={() => setSheet(true)}>Sign In</button>
            </div>
          </div>
        )}
        {sheet && <SignInSheet onClose={() => setSheet(false)} />}
        {acct.error && <span className="muted small warn">{acct.error}</span>}
      </div>
    </section>
  );
}

const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.1z" />
    <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
  </svg>
);
const DiscordMark = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
    <path fill="#5865F2" d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.4 18.4 0 0 0-5.5 0L8.6 3a19.7 19.7 0 0 0-4.9 1.5C.6 9.1-.3 13.6.1 18.1a19.9 19.9 0 0 0 6 3l1.3-2a12.9 12.9 0 0 1-2-1c.2-.1.3-.3.5-.4a14.2 14.2 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2a19.8 19.8 0 0 0 6-3c.5-5.2-.8-9.7-3.6-13.7zM8 15.4c-1.2 0-2.2-1.1-2.2-2.4S6.8 10.6 8 10.6s2.2 1.1 2.2 2.4-1 2.4-2.2 2.4zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4z" />
  </svg>
);
const MARKS: Record<string, () => JSX.Element> = { google: GoogleMark, discord: DiscordMark };

/** The one sign-in screen (Home and Profile): SwipeForge account (Sign In / Create Account), then Google / Discord.
 * Closes itself once you're in. */
export function SignInSheet({ onClose }: { onClose: () => void }) {
  const acct = useAccount();
  const signedIn = acct.status === 'signedIn';
  const [step, setStep] = useState<Step>('signin');
  useEffect(() => { if (signedIn) onClose(); }, [signedIn, onClose]);
  const providers = accounts.providers.filter((p) => p.ready);
  const head = step === 'signup' || step === 'confirm' ? 'Create Your SwipeForge Account' : step === 'signin' ? 'Sign In to SwipeForge' : 'Reset Your Password';
  return (
    <Sheet onClose={onClose}>
      <div className="signin-sheet">
        <header className="signin-head">
          <img src="./icon.svg" alt="" width={44} height={44} />
          <h3>{head}</h3>
          <p className="muted">Your decks, on every device.</p>
        </header>
        {accounts.email.ready && <EmailForm step={step} setStep={setStep} />}
        {providers.length > 0 && (step === 'signin' || step === 'signup') && (
          <>
            {accounts.email.ready && <div className="signin-or"><span>or continue with</span></div>}
            <div className="signin-providers">
              {providers.map((p) => {
                const Mark = MARKS[p.id];
                return <button key={p.id} className="btn signin-provider" disabled={acct.status === 'checking'} onClick={() => void signIn(p.id)}>{Mark && <Mark />}{p.label}</button>;
              })}
            </div>
          </>
        )}
        {acct.error && <span className="muted small warn">{acct.error}</span>}
      </div>
    </Sheet>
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
export function EmailForm({ step, setStep }: { step: Step; setStep: (s: Step) => void }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [code, setCode] = useState('');
  const [handle, setHandle] = useState('');
  const check = useUsernameCheck(step === 'signup' ? handle : '');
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
    if (step === 'signin') void act(async () => {
      try { await passwordSignIn(email, pw); } catch (e) {
        if ((e as Error).message !== UNCONFIRMED) throw e;
        // Signed up but never typed the code: open the code step with a fresh one, since the first has likely expired.
        go('confirm', 'Confirm your email to finish signing up.');
        await sendCode(email, 'signup');
        setMsg(`Confirm your email to finish signing up. We sent a new code to ${email.trim()}.`);
      }
    });
    if (step === 'signup') void act(async () => { if (await signUp(email, pw, handle)) go('confirm', `We sent a code to ${email.trim()}.`); });
    if (step === 'confirm') void act(async () => { await verifyCode(email, code, 'signup'); });
    if (step === 'forgot') void act(async () => { await sendCode(email, 'recovery'); go('reset', `We sent a code to ${email.trim()}.`); });
    if (step === 'reset') void act(async () => { await verifyCode(email, code, 'recovery'); await setPassword(pw); });
  };

  const needsEmail = step !== 'confirm' && step !== 'reset';
  const needsPw = step === 'signin' || step === 'signup' || step === 'reset';
  const needsCode = step === 'confirm' || step === 'reset';
  const ready = (!needsEmail || emailOk) && (!needsPw || (step === 'signin' ? pw.length > 0 : pwOk)) && (!needsCode || code.replace(/\s/g, '').length >= 6)
    && (step !== 'signup' || check.state === 'free');
  const label = { signin: 'Sign In', signup: 'Create Account', confirm: 'Confirm', forgot: 'Send Reset Code', reset: 'Save New Password' }[step];

  const tabbed = step === 'signin' || step === 'signup';
  return (
    <form className="email-form" onSubmit={submit}>
      {tabbed && (
        <div className="seg" role="tablist">
          {(['signin', 'signup'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={step === t} className={step === t ? 'on' : ''} onClick={() => go(t)}>{t === 'signin' ? 'Sign In' : 'Create Account'}</button>
          ))}
        </div>
      )}
      {step === 'signup' && (
        <div className="username-field">
          <div className="username-input"><span aria-hidden>@</span><input className="input" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={24} placeholder="Username" aria-label="Username" value={handle} onChange={(e) => setHandle(e.target.value.toLowerCase())} /></div>
          <UsernameNote check={check} />
        </div>
      )}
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
        {step === 'signin' && <button type="button" className="link" onClick={() => go('forgot')}>Forgot Password?</button>}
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

type Check = { state: 'idle' | 'bad' | 'checking' | 'free' | 'taken' | 'error'; msg?: string };

/** Live check of a typed username: format first, then (after a short pause) whether it's free. */
function useUsernameCheck(value: string, current?: string): Check {
  const [check, setCheck] = useState<Check>({ state: 'idle' });
  useEffect(() => {
    const u = cleanUsername(value);
    if (!u) { setCheck({ state: 'idle' }); return; }
    const bad = usernameProblem(u);
    if (bad) { setCheck({ state: 'bad', msg: bad }); return; }
    if (u === current) { setCheck({ state: 'free' }); return; }
    setCheck({ state: 'checking' });
    let live = true;
    const t = setTimeout(() => {
      usernameAvailable(u).then(
        (ok) => live && setCheck(ok ? { state: 'free' } : { state: 'taken', msg: 'That username is taken.' }),
        (e: Error) => live && setCheck({ state: 'error', msg: e.message }),
      );
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [value, current]);
  return check;
}

function UsernameNote({ check }: { check: Check }) {
  if (check.state === 'idle') return <span className="muted small">3 to 20 letters, numbers or _</span>;
  if (check.state === 'checking') return <span className="muted small">Checking…</span>;
  if (check.state === 'free') return <span className="small ok">✓ Available</span>;
  return <span className="small warn">{check.msg}</span>;
}

/**
 * Signed-in Profile: your @username, tap to change it. Google and Discord users pick one here.
 * The Share sheet's Publish uses it too (startOpen), so a missing username isn't a dead end there.
 */
export function UsernameEditor({ startOpen = false }: { startOpen?: boolean }) {
  const current = useAccount((s) => s.user?.username);
  const [editing, setEditing] = useState(startOpen && !current);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const check = useUsernameCheck(editing ? value : '', current);
  const open = () => { setValue(current || ''); setMsg(''); setEditing(true); };
  if (!editing) {
    return current
      ? <><button className="link username-show" onClick={open} aria-label="Change username">@{current}</button>
          {accounts.publicDecks && <a className="link small public-profile-link" href={`./?u=${current}`}>Public Profile</a>}</>
      : <button className="link username-show" onClick={open}>Pick a Username</button>;
  }
  const changed = cleanUsername(value) !== current;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !changed || check.state !== 'free') return;
    setBusy(true); setMsg('');
    try { await setUsername(value); setEditing(false); } catch (err) { setMsg((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <form className="username-field" onSubmit={save}>
      <div className="username-input"><span aria-hidden>@</span><input className="input" autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={24} placeholder="Username" aria-label="Username" value={value} onChange={(e) => setValue(e.target.value.toLowerCase())} /></div>
      {msg ? <span className="small warn">{msg}</span> : changed ? <UsernameNote check={check} /> : null}
      <div className="row wrap account-actions">
        <button className="btn small" type="submit" disabled={busy || !changed || check.state !== 'free'}>{busy ? 'One Sec…' : 'Save'}</button>
        {!startOpen && <button className="btn ghost small" type="button" onClick={() => setEditing(false)}>Cancel</button>}
      </div>
    </form>
  );
}
