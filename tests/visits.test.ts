import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sources } from '../src/config/sources';
import { sourceLabel } from '../src/engine/appStats';
import { readFileSync } from 'node:fs';
import { outlivesPage } from '../src/data/http';
import { noteVisit, sourceOf } from '../src/engine/visits';
import { clearEvents, logEvent, pendingEvents, setEventSender, setEventSource } from '../src/engine/events';

const at = (search = '') => ({ search, host: 'getswipeforge.com' });

describe('where a visit came from', () => {
  it('uses a known tag, and never keeps an unknown one', () => {
    expect(sourceOf(at('?from=r-edh'), 'https://www.reddit.com/')).toBe('r-edh');
    expect(sourceOf(at('?from=R-EDH'), '')).toBe('r-edh');
    expect(sourceOf(at('?from=r-edhbrews'), 'https://www.reddit.com/')).toBe('r-edhbrews');
    expect(sourceOf(at('?from=jane.doe@example.com'), '')).toBe('other');
  });
  it('falls back to the kind of site, never its address', () => {
    expect(sourceOf(at(), 'https://www.reddit.com/user/someone')).toBe('reddit');
    expect(sourceOf(at(), 'android-app://com.reddit.frontpage/')).toBe('reddit');
    expect(sourceOf(at(), 'https://www.google.co.uk/')).toBe('search');
    expect(sourceOf(at(), 'https://t.co/abc')).toBe('social');
    expect(sourceOf(at(), 'https://janes-blog.example/')).toBe('other');
    expect(sourceOf(at(), 'https://getswipeforge.com/help.html')).toBe('direct');
    expect(sourceOf(at(), '')).toBe('direct');
    expect(sourceOf(at('?d=abcd1234'), 'https://discord.com/')).toBe('shared-deck');
  });
});

describe('logging a visit', () => {
  let store: Record<string, string>;
  let address: string;
  const load = (url: string, referrer = '', day = '2027-01-19') => {
    address = url;
    noteVisit(new URL(url) as unknown as Location, referrer, new Date(`${day}T15:00:00Z`));
  };
  beforeEach(() => {
    clearEvents();
    store = {};
    const ls = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
    vi.stubGlobal('localStorage', new Proxy(ls, { ownKeys: () => Object.keys(store), getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }));
    vi.stubGlobal('history', { state: null, replaceState: (_s: unknown, _t: string, u: string) => { address = u; } });
  });
  afterEach(() => { vi.unstubAllGlobals(); setEventSource(undefined); clearEvents(); });

  it('logs once a day, keeps the first source, and drops the tag from the address', () => {
    load('https://getswipeforge.com/?from=r-edh&d=abcd1234#x');
    expect(address).toBe('/?d=abcd1234#x');
    load('https://getswipeforge.com/');
    load('https://getswipeforge.com/', 'https://discord.com/', '2027-01-27');
    expect(pendingEvents().map((e) => [e.kind, e.data?.src, e.data?.now])).toEqual([['visit', 'r-edh', 'r-edh'], ['visit', 'r-edh', 'discord']]);
    logEvent('swipe', undefined, { card: 'Sol Ring' });
    expect(pendingEvents()[2].data?.src).toBe('r-edh');
  });
  it('does not credit people who were already here, or a sign-in coming back', () => {
    store['sb-x-auth-token'] = '{}';
    load('https://getswipeforge.com/?code=abc', 'https://accounts.google.com/');
    expect(store['sf-source']).toBe('before');
    expect(pendingEvents()).toEqual([]);
  });
});

it('the privacy page says so', () => {
  expect(readFileSync('public/privacy.html', 'utf8')).toContain('kind of place your link came from');
});

it('App Stats has a name for every tag we can post', () => {
  for (const t of sources.tags) expect(sourceLabel(t), t).not.toBe('');
});

describe('short visits', () => {
  afterEach(() => { setEventSender(undefined); clearEvents(); vi.useRealTimers(); });
  it('are sent as soon as there is an account, not a second or more later', async () => {
    vi.useFakeTimers();
    clearEvents();
    const sent: string[] = [];
    logEvent('visit');
    logEvent('share_opened');
    setEventSender(async (b) => { sent.push(...b.map((e) => e.kind)); });
    await vi.advanceTimersByTimeAsync(1);
    expect(sent).toEqual(['visit', 'share_opened']);
  });
  it('finish sending after the page closes, except batches browsers would refuse', () => {
    const url = 'https://x.supabase.co/rest/v1/events?columns=kind';
    expect(outlivesPage(url, { body: '[]' })?.keepalive).toBe(true);
    expect(outlivesPage(url, { body: 'x'.repeat(30_000) })?.keepalive).toBeUndefined();
    expect(outlivesPage('https://x.supabase.co/rest/v1/decks', { body: '[]' })?.keepalive).toBeUndefined();
  });
});
