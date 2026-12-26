import { create } from 'zustand';
import { accounts } from '../config/accounts';

/**
 * "Are you a person?" checks for account calls (Cloudflare Turnstile, Matt 2026-12-26).
 * Supabase asks for a token on guest accounts, sign-up, password sign-in, reset and
 * resend; tokens work once and last 5 minutes, so every call gets a fresh one.
 *
 * Off while accounts.captcha.siteKey is empty. When a check can't run (blocked script, no answer) the call
 * goes ahead without a token and the server decides, so the app never hangs on it.
 */

interface Turnstile {
  render(el: HTMLElement, opts: Record<string, unknown>): string | undefined;
  remove(id: string): void;
}
declare global { interface Window { turnstile?: Turnstile } }

const SCRIPT = `${accounts.captcha.host}/turnstile/v0/api.js?render=explicit`;

export const captchaOn = () => !!accounts.captcha.siteKey;

/** `cancel` is set while someone has to tap the check, which is when ui/HumanCheck.tsx shows it. */
export const useCaptcha = create<{ cancel?: () => void }>(() => ({}));

let host: HTMLElement | null = null;
/** Where checks are drawn (ui/HumanCheck.tsx). */
export const setCaptchaHost = (el: HTMLElement | null) => { host = el; };

let scriptP: Promise<Turnstile | undefined> | undefined;
function loadScript(): Promise<Turnstile | undefined> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptP ??= new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => resolve(window.turnstile);
    s.onerror = () => { s.remove(); scriptP = undefined; resolve(undefined); }; // the next call tries again
    document.head.append(s);
  });
  return scriptP;
}

/** Wrong key, wrong site or an unsupported browser: trying again can't help. */
const hopeless = (code: unknown) => /^(110|400)/.test(String(code));

/**
 * A fresh token, or undefined when there isn't one. `quiet` is for calls the visitor didn't ask for
 * (the background guest account): it never puts anything on screen.
 */
export async function captchaToken(quiet = false): Promise<string | undefined> {
  if (!captchaOn()) return undefined;
  return new Promise((resolve) => {
    let id: string | undefined, box: HTMLElement | undefined, done = false, errors = 0;
    const finish = (token?: string) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (useCaptcha.getState().cancel === cancel) useCaptcha.setState({ cancel: undefined });
      resolve(token);
      // Not inside its own callback, which is where this usually runs.
      setTimeout(() => { if (id) window.turnstile?.remove(id); box?.remove(); }, 0);
    };
    const cancel = () => finish();
    const timer = setTimeout(cancel, accounts.captcha.timeoutMs);
    void loadScript().then((ts) => {
      if (done) return;
      if (!ts || !host) { finish(); return; }
      box = document.createElement('div');
      host.append(box);
      id = ts.render(box, {
        sitekey: accounts.captcha.siteKey,
        appearance: 'interaction-only',
        theme: 'dark',
        'retry-interval': 1500,
        callback: (token: string) => finish(token),
        'error-callback': (code: unknown) => { if (hopeless(code) || ++errors > 1) finish(); return true; },
        'unsupported-callback': cancel,
        'before-interactive-callback': () => {
          if (done) return;
          if (quiet) { finish(); return; }
          clearTimeout(timer); // take as long as you need; Cancel is there
          useCaptcha.setState({ cancel });
        },
      });
    }).catch(cancel);
  });
}
