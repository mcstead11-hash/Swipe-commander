// Post-deploy smoke test (Matt 2026-12-14): opens the live site like a new visitor on a phone,
// starts a deck, goes through the deck direction, swipes a few cards, and fails if anything breaks
// or hangs. Run by .github/workflows/smoke.yml after every deploy and once a day.
//
//   BASE_URL=https://getswipeforge.com/ node tools/smoke/smoke.cjs
//   MOCK=/path/to/mock.cjs   use fake card sites (offline check of the script itself)
//   SHOTS=dir                where screenshots go (default smoke-shots)
//   TRACE=1                  log every card-site request with its start and end time (finding slow steps)
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE_URL || 'https://getswipeforge.com/';
const SHOTS = process.env.SHOTS || 'smoke-shots';
const COMMANDER = process.env.COMMANDER || 'Meren';
const SWIPES = 5;
const WAIT_MS = 90_000; // longest any step may take before the run counts as hung

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
  if (process.env.MOCK) await require(path.resolve(process.env.MOCK)).install(ctx);
  // No guest account or activity log for the robot: it would show up in the insights as a real visitor.
  await ctx.route(/supabase\.co\/(auth|rest)\/v1\//, (r) => r.abort());
  await ctx.route(/challenges\.cloudflare\.com/, (r) => r.abort()); // the person check can't pass a robot
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push('Page error: ' + e.message));
  if (process.env.TRACE) {
    const at = () => ((Date.now() - t0) / 1000).toFixed(2).padStart(6);
    const short = (u) => decodeURIComponent(u).replace(/^https?:\/\/[^/]+/, (h) => h.replace(/^https?:\/\//, '') ).slice(0, 140);
    page.on('request', (r) => { if (/scryfall|edhrec|spellbook|supabase/.test(r.url())) console.log(`${at()} >  ${r.method()} ${short(r.url())}`); });
    page.on('requestfinished', (r) => { if (/scryfall|edhrec|spellbook|supabase/.test(r.url())) console.log(`${at()} <  ${short(r.url())}`); });
  }
  const timings = {};
  let step = 'start';
  const t0 = Date.now();
  const mark = (name) => { timings[name] = ((Date.now() - t0) / 1000).toFixed(1) + 's'; step = name; console.log(`ok  ${name.padEnd(22)} ${timings[name]}`); };
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) }).catch(() => undefined);
  const body = async () => (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
  /** Wait until fn() is true, failing on a crash screen or after WAIT_MS. */
  const until = async (what, fn, ms = WAIT_MS) => {
    const start = Date.now();
    for (;;) {
      if (await fn()) return;
      const text = await body();
      if (/Something went wrong on this screen/.test(text)) throw new Error(`Crash screen while waiting for ${what}`);
      if (Date.now() - start > ms) throw new Error(`Hung: ${what} not ready after ${ms / 1000}s. Screen says: ${text.slice(0, 300)}`);
      await page.waitForTimeout(700);
    }
  };

  /** The first-run intro can open a moment after Home shows: close it whenever it's up. */
  const closeIntro = async () => {
    const skip = page.locator('.intro button.link, button.link').filter({ hasText: /^Skip$/ }).first();
    if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 3000 }).catch(() => undefined);
  };
  /** Tap something, retrying through overlays and a reload onto a newer build (update.ts), up to 30s. */
  const tap = async (what, locate) => {
    const start = Date.now();
    for (;;) {
      await closeIntro();
      const el = locate().first();
      try { await el.click({ timeout: 3000 }); return; } catch (e) {
        if (Date.now() - start > 30_000) throw new Error(`Couldn't tap ${what}: ${e.message.split('\n')[0]}. Screen says: ${(await body()).slice(0, 300)}`);
      }
    }
  };

  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await until('home screen', async () => /New Deck|Build My First Deck/.test(await body()) || (await page.getByText('Skip', { exact: true }).count()) > 0, 30_000);
    await page.waitForTimeout(2500); // let the intro and any update reload happen first
    await closeIntro();
    mark('home');
    await shot('0-home');

    await tap('New Deck', () => page.getByRole('button', { name: /^(New Deck|Build My First Deck)$/ }).or(page.getByText(/^(New Deck|Build My First Deck)$/)).filter({ visible: true }));
    await page.locator('input').first().fill(COMMANDER);
    await until('commander search results', async () => (await page.locator('.pick-card').count()) > 0, 30_000);
    await tap('the commander', () => page.locator('.pick-card'));
    await tap('Next (setup)', () => page.getByRole('button', { name: 'Next', exact: true }));
    mark('commander picked');

    await until('goal step', async () => (await page.getByRole('button', { name: /^Next$/ }).count()) > 0, 30_000);
    // "aikido" is a real Scryfall tag the word lists don't know; "outlaws" isn't a tag, so it falls back to card text.
    // The goal box says what it read, and Scryfall answers the searches a goal makes (counts are logged).
    const goalSearches = [];
    page.on('response', async (r) => {
      const q = /api\.scryfall\.com\/cards\/search/.test(r.url()) ? new URL(r.url()).searchParams.get('q') || '' : '';
      if (/mv>=|cost-reducer|cheaper-than|potentially-free|aikido|outlaw|seismic|crime/.test(q)) goalSearches.push(`${q.slice(0, 160)} -> ${r.status()} ${await r.json().then((j) => `${j.total_cards ?? 0} cards ${(j.warnings || []).join(' ')}`, () => '')}`);
    });
    console.log('tag list:', await page.evaluate(() => fetch('otags.json').then((r) => r.json()).then((x) => `${x.length} tags, cheaper-than-mv ${x.includes('cheaper-than-mv')}`, () => 'none')));
    await page.locator('.goal-step textarea').fill('high mv creatures for cheap and some light blink, aikido, outlaws, spells for free');
    await until('what the goal was read as', async () => /Big Creatures/.test(await page.locator('.goal-read').innerText().catch(() => '')), 10_000);
    await until('an answer about unknown words', async () => /Did you mean|Didn't catch/.test(await page.locator('.goal-guess').innerText().catch(() => '')), 30_000);
    await page.waitForTimeout(12000);
    await shot('0-goal');
    console.log('goal box:', (await page.locator('.goal-read, .goal-guess').allInnerTexts()).join(' / ').replace(/\s+/g, ' '));
    // Taking the suggestions: the goal text takes the words, and they show up as read.
    for (const say of [/^Aikido$/, /Outlaw|^Cards That Say/i]) {
      const chip = page.locator('.goal-guess .chip', { hasText: say }).first();
      if (await chip.count()) await chip.click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(2500);
    }
    console.log('after taking suggestions:', await page.locator('.goal-step textarea').inputValue(), '/', (await page.locator('.goal-read').innerText()).replace(/\s+/g, ' '));
    await tap('Next (goal)', () => page.getByRole('button', { name: /^Next$/ }));
    await until('signpost cards', async () => (await page.locator('.direction-hit').count()) > 0);
    mark('signposts shown');
    console.log(goalSearches.map((x) => '    ' + x).join('\n'));
    await shot('1-signposts');

    await tap('a signpost card', () => page.locator('.direction-hit'));
    // On a first deck, Next goes straight to the summary; later decks have Skip Other Rounds.
    const skipRounds = page.getByRole('button', { name: /Skip Other Rounds/ });
    if (await skipRounds.count()) await skipRounds.click();
    else await tap('Next (round 1)', () => page.getByRole('button', { name: /^Next \(/ }));
    await until('deck vision', async () => (await page.getByRole('button', { name: /Start Swiping/ }).count()) > 0, 30_000);
    await tap('Start Swiping (vision)', () => page.getByRole('button', { name: /Start Swiping/ }));

    const add = page.locator('button.round.yes');
    await until('swipe feed', async () => (await add.count()) > 0 && !(await add.isDisabled()));
    mark('feed loaded');
    await shot('2-feed');

    for (let i = 0; i < SWIPES; i++) {
      const looksRight = page.getByRole('button', { name: 'Looks Right' });
      if (await looksRight.count()) await looksRight.click();
      await until(`card ${i + 1}`, async () => !(await add.isDisabled()), 30_000);
      await add.click();
      await page.waitForTimeout(500);
    }
    mark(`${SWIPES} cards added`);
    if (/Something went wrong on this screen/.test(await body())) throw new Error('Crash screen after swiping');
    await shot('3-after-swipes');
    if (problems.length) throw new Error(problems.join(' | '));
    console.log(`\nPASS ${BASE} in ${timings[step]}`);
    fs.writeFileSync(path.join(SHOTS, 'result.json'), JSON.stringify({ ok: true, base: BASE, timings }, null, 2));
    await browser.close();
  } catch (e) {
    await shot('zz-failure');
    const msg = `FAIL at step after "${step}": ${e.message}${problems.length ? ' | ' + problems.join(' | ') : ''}`;
    console.log('\n' + msg);
    fs.writeFileSync(path.join(SHOTS, 'result.json'), JSON.stringify({ ok: false, base: BASE, step, error: msg, timings }, null, 2));
    await browser.close();
    process.exit(1);
  }
})();
