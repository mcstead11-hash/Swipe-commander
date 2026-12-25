import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { buildContext, checkMessage, describeDevice, noteError, notePlace, reportText, resetFeedbackTrail } from '../src/engine/feedback';
// @ts-expect-error plain JS worker
import worker, { checkReport, issueFor, handleFeedback, resetFeedbackLimits } from '../proxy/worker.js';
import type { Deck } from '../src/data/types';

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const env = { version: 'abc123', ua: iphone, width: 390, height: 844, installed: true, online: true };
const deck = {
  id: 'd1', name: 'My Secret Deck Name', commanders: ['Atraxa, Praetors\' Voice'], mode: 'build', bracket: 3, spice: 4,
  cards: [{ name: 'Sol Ring', qty: 1, board: 'main', addedBy: 'swipe' }, { name: 'Forest', qty: 30, board: 'main', addedBy: 'swipe' }, { name: 'Maybe', qty: 1, board: 'maybe', addedBy: 'swipe' }],
} as unknown as Deck;

// A tiny valid JPEG header, base64.
const jpeg = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1));
const png = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0));

describe('feedback context (app side)', () => {
  beforeEach(() => resetFeedbackTrail());

  it('reads device and browser from the user agent', () => {
    expect(describeDevice(iphone)).toEqual({ device: 'iPhone', browser: 'Safari 17' });
    expect(describeDevice('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36')).toEqual({ device: 'Android phone', browser: 'Chrome 126' });
    expect(describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0').browser).toBe('Edge 126');
  });

  it('sends the commander and deck shape but never the deck name or card list', () => {
    notePlace('deck/swipe'); notePlace('deck/swipe'); notePlace('home'); notePlace('profile');
    noteError(new Error('Boom\n  at stack line'));
    const ctx = buildContext(deck, env);
    expect(ctx).toMatchObject({ version: 'abc123', place: 'deck/swipe > home > profile', commanders: 'Atraxa, Praetors\' Voice', deckSize: '32/100', deckMode: 'Build', bracket: '3', spice: '4', device: 'iPhone', installed: 'Yes', errors: 'Boom' });
    const all = JSON.stringify(ctx);
    expect(all).not.toContain('Secret');
    expect(all).not.toContain('Sol Ring');
  });

  it('works with no deck open', () => {
    const ctx = buildContext(undefined, env);
    expect(ctx.commanders).toBeUndefined();
    expect(ctx.place).toBeUndefined();
  });

  it('keeps only the last few screens and errors', () => {
    for (const p of ['a', 'b', 'c', 'd', 'e', 'f']) notePlace(p);
    for (const e of ['1', '2', '3', '4']) noteError(e);
    const ctx = buildContext(undefined, env);
    expect(ctx.place).toBe('c > d > e > f');
    expect(ctx.errors).toBe('2 / 3 / 4');
  });

  it('builds a copyable text report and checks message length', () => {
    const text = reportText('bug', '  Swipe froze  ', buildContext(deck, env));
    expect(text).toContain('SwipeForge bug report');
    expect(text).toContain('Swipe froze');
    expect(text).toContain('Commander: Atraxa');
    expect(checkMessage('hi')).not.toBe('');
    expect(checkMessage('The feed froze')).toBe('');
    expect(checkMessage('x'.repeat(5000))).not.toBe('');
  });
});

describe('feedback worker', () => {
  const origin = 'https://getswipeforge.com';
  const post = (body: unknown, headers: Record<string, string> = {}) => new Request('https://w.example/feedback', {
    method: 'POST', body: JSON.stringify(body), headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4', ...headers },
  });
  const good = { kind: 'bug', message: 'Swipe froze after undo', context: { version: 'abc', commanders: 'Atraxa', name: 'should be dropped' }, images: [] };
  let calls: { url: string; init: RequestInit }[] = [];

  beforeEach(() => {
    resetFeedbackLimits();
    calls = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({ url, init });
      if (url.includes('/git/ref/heads/')) return new Response('{}', { status: 404 });
      if (url.endsWith('/git/trees')) return Response.json({ sha: 't1' });
      if (url.endsWith('/git/commits')) return Response.json({ sha: 'c1' });
      if (url.endsWith('/git/refs')) return Response.json({ ref: 'r' }, { status: 201 });
      if (url.includes('/contents/')) return Response.json({}, { status: 201 });
      if (url.endsWith('/issues')) return Response.json({ number: 42 }, { status: 201 });
      return new Response('nope', { status: 500 });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('says whether it is set up', async () => {
    const off = await worker.fetch(new Request('https://w.example/feedback', { headers: { Origin: origin } }), {});
    expect(await off.json()).toEqual({ ready: false });
    const on = await worker.fetch(new Request('https://w.example/feedback/', { headers: { Origin: origin } }), { GITHUB_TOKEN: 't' });
    expect(await on.json()).toEqual({ ready: true });
    expect(on.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  });

  it('accepts the custom domain, and an ALLOWED_ORIGINS var replaces the list', async () => {
    const from = (o: string, e: Record<string, string>) => handleFeedback(new Request('https://w.example/feedback', { headers: { Origin: o } }), e);
    expect((await from('https://getswipeforge.com', {})).headers.get('Access-Control-Allow-Origin')).toBe('https://getswipeforge.com');
    expect((await from('https://www.getswipeforge.com', {})).headers.get('Access-Control-Allow-Origin')).toBe('https://www.getswipeforge.com');
    expect((await from('https://other.example', { ALLOWED_ORIGINS: 'https://other.example, https://x.example' })).headers.get('Access-Control-Allow-Origin')).toBe('https://other.example');
  });

  it('still proxies deck sites on the root path', async () => {
    const res = await worker.fetch(new Request('https://w.example/?url=https://evil.example/x'), {});
    expect(res.status).toBe(403);
  });

  it('rejects other sites, missing tokens, bots and junk', async () => {
    expect((await handleFeedback(post(good, { Origin: 'https://evil.example' }), { GITHUB_TOKEN: 't' })).status).toBe(403);
    expect((await handleFeedback(post(good), {})).status).toBe(503);
    expect(checkReport({ ...good, website: 'spam.example' })).not.toBe('');
    expect(checkReport({ ...good, kind: 'rant' })).not.toBe('');
    expect(checkReport({ ...good, message: 'hi' })).not.toBe('');
    expect(checkReport({ ...good, images: [{ type: 'image/jpeg', data: png }] })).not.toBe('');
    expect(checkReport({ ...good, images: [{ type: 'image/gif', data: jpeg }] })).not.toBe('');
    expect(checkReport({ ...good, images: [1, 2, 3, 4].map(() => ({ type: 'image/jpeg', data: jpeg })) })).not.toBe('');
    expect(checkReport({ ...good, images: [{ type: 'image/jpeg', data: jpeg }, { type: 'image/png', data: png }] })).toBe('');
    expect(calls).toHaveLength(0);
  });

  it('files a labeled issue, uploading pictures to their own branch first', async () => {
    const res = await handleFeedback(post({ ...good, images: [{ type: 'image/jpeg', data: jpeg }] }), { GITHUB_TOKEN: 'secret' }, Date.UTC(2026, 11, 8));
    expect(await res.json()).toEqual({ ok: true, number: 42 });
    const urls = calls.map((c) => c.url.replace('https://api.github.com/repos/mcstead11-hash/swipe-commander', ''));
    expect(urls).toEqual(['/git/ref/heads/feedback-uploads', '/git/trees', '/git/commits', '/git/refs', expect.stringMatching(/^\/contents\/feedback\/2026-12\/.+-1\.jpg$/), '/issues']);
    expect(JSON.parse(String(calls[2].init.body)).parents).toEqual([]); // not based on main
    expect(JSON.parse(String(calls[4].init.body)).branch).toBe('feedback-uploads');
    const issue = JSON.parse(String(calls[5].init.body));
    expect(issue.labels).toEqual(['bug', 'from-app']);
    expect(issue.title).toBe('[Bug] Swipe froze after undo');
    expect(issue.body).toContain('raw.githubusercontent.com/mcstead11-hash/swipe-commander/feedback-uploads/feedback/2026-12/');
    expect(issue.body).toContain('| Commander | Atraxa |');
    expect(issue.body).not.toContain('should be dropped');
    expect((calls[5].init.headers as Record<string, string>).Authorization).toBe('Bearer secret');
  });

  it('can file into a separate private repo instead', async () => {
    const env = { GITHUB_TOKEN: 't', GITHUB_REPO: 'mcstead11-hash/swipeforge-feedback' };
    const res = await handleFeedback(post({ ...good, images: [{ type: 'image/jpeg', data: jpeg }] }), env, Date.UTC(2026, 11, 8));
    expect(res.status).toBe(200);
    expect(calls.every((c) => c.url.startsWith('https://api.github.com/repos/mcstead11-hash/swipeforge-feedback/'))).toBe(true);
    expect(JSON.parse(String(calls.at(-1)!.init.body)).body).toMatch(/https:\/\/github\.com\/mcstead11-hash\/swipeforge-feedback\/blob\/feedback-uploads\/feedback\/2026-12\/.+-1\.jpg\?raw=true/);
    const get = await handleFeedback(new Request('https://w.example/feedback', { headers: { Origin: origin } }), env);
    expect(await get.json()).toEqual({ ready: true, private: true });
  });

  it('formats ideas and defuses mentions', () => {
    const { title, body, labels } = issueFor({ kind: 'idea', message: '@octocat please add a dark mode | now\nsecond line', context: { place: 'a|b' } });
    expect(labels).toEqual(['idea', 'from-app']);
    expect(title.startsWith('[Idea] @​octocat')).toBe(true);
    expect(body).toContain('> second line');
    expect(body).toContain('a\\|b');
    expect(body).not.toMatch(/@octocat/);
  });

  it('rate limits per person', async () => {
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await handleFeedback(post(good), { GITHUB_TOKEN: 't' })).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    // Someone else still gets through.
    expect((await handleFeedback(post(good, { 'CF-Connecting-IP': '5.6.7.8' }), { GITHUB_TOKEN: 't' })).status).toBe(200);
  });

  it('reports a GitHub failure without leaking details', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('bad creds', { status: 401 })));
    const res = await handleFeedback(post(good), { GITHUB_TOKEN: 't' });
    expect(res.status).toBe(502);
    expect((await res.json()).error).not.toMatch(/401|token/i);
  });
});
