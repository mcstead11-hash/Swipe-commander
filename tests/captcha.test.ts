import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { accounts } from '../src/config/accounts';
import { captchaToken, setCaptchaHost, useCaptcha } from '../src/engine/captcha';

type Opts = Record<string, (arg?: unknown) => void>;
let opts: Opts[] = [];
const remove = vi.fn();
const el = () => ({ append: vi.fn(), remove: vi.fn() });
const tick = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

beforeEach(() => {
  vi.useFakeTimers();
  opts = [];
  remove.mockClear();
  accounts.captcha.siteKey = 'test-key';
  vi.stubGlobal('window', { turnstile: { render: (_: unknown, o: Opts) => { opts.push(o); return `w${opts.length}`; }, remove } });
  vi.stubGlobal('document', { createElement: el, head: el() });
  setCaptchaHost(el() as unknown as HTMLElement);
});
afterEach(() => { accounts.captcha.siteKey = ''; vi.useRealTimers(); vi.unstubAllGlobals(); useCaptcha.setState({ cancel: undefined }); });

describe('person check', () => {
  it('does nothing without a site key', async () => {
    accounts.captcha.siteKey = '';
    expect(await captchaToken()).toBeUndefined();
    expect(opts).toHaveLength(0);
  });

  it('gets a fresh token for every call and cleans up', async () => {
    for (const t of ['one', 'two']) {
      const p = captchaToken();
      await tick();
      opts.at(-1)!.callback(t);
      expect(await p).toBe(t);
    }
    vi.runAllTimers();
    expect(remove.mock.calls.map((c) => c[0])).toEqual(['w1', 'w2']);
  });

  it('shows itself only when a tap is needed, waits for it, and can be cancelled', async () => {
    const p = captchaToken();
    await tick();
    expect(useCaptcha.getState().cancel).toBeUndefined();
    opts[0]['before-interactive-callback']();
    expect(useCaptcha.getState().cancel).toBeDefined();
    vi.advanceTimersByTime(accounts.captcha.timeoutMs * 4);
    expect(useCaptcha.getState().cancel).toBeDefined();
    useCaptcha.getState().cancel!();
    expect(await p).toBeUndefined();
    expect(useCaptcha.getState().cancel).toBeUndefined();
  });

  it('never shows anything for the background guest account', async () => {
    const p = captchaToken(true);
    await tick();
    opts[0]['before-interactive-callback']();
    expect(useCaptcha.getState().cancel).toBeUndefined();
    expect(await p).toBeUndefined();
  });

  it('gives up instead of hanging: no answer, a wrong key, or two errors', async () => {
    const slow = captchaToken();
    await tick();
    vi.advanceTimersByTime(accounts.captcha.timeoutMs);
    expect(await slow).toBeUndefined();
    const wrong = captchaToken();
    await tick();
    opts[1]['error-callback']('110200');
    expect(await wrong).toBeUndefined();
    const flaky = captchaToken();
    await tick();
    opts[2]['error-callback']('300010');
    opts[2].callback('second try');
    expect(await flaky).toBe('second try');
  });

  it('every account call Supabase protects sends a token', () => {
    const src = readFileSync('src/state/account.ts', 'utf8');
    const calls = src.split('\n').filter((l) => /auth\.(signInAnonymously|signInWithPassword|signInWithOtp|signUp|resetPasswordForEmail|resend)\(/.test(l));
    expect(calls).toHaveLength(6);
    for (const l of calls) expect(l).toContain('captchaToken');
  });
});
