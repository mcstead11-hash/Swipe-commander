// Live check of the launch post's path (Matt 2027-01-01): a new visitor on a phone brings in a Commander deck that's
// over 100, cuts it to exactly 100, and copies the list back out. Run by .github/workflows/smoke.yml after smoke.cjs.
//
//   BASE_URL=https://getswipeforge.com/ node tools/smoke/cut.cjs           finds an oversized public deck to cut
//   The deck comes from Archidekt; the Moxfield link and the pasted list use that same deck.
//   DECK=25821919                  one Archidekt deck by number instead of a search
//   MOCK=/path/to/mock.cjs         fake card sites: text only (offline check of the script itself)
//   SHOTS=dir                      where screenshots go (default smoke-shots)
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE_URL || 'https://getswipeforge.com/';
const SHOTS = process.env.SHOTS || 'smoke-shots';
const PROXY = process.env.LINK_PROXY || 'https://jolly-wave-86e5.mcstead11.workers.dev/?url=';
const WAIT_MS = 90_000;
const [LOW, HIGH] = [104, 125]; // a deck someone is really trying to cut down

const json = async (url) => {
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`${r.status} from ${url.slice(0, 120)}`);
  return r.json();
};
const viaProxy = (url) => json(PROXY + encodeURIComponent(url));

function readArchidekt(deck, id) {
  const out = { url: `https://archidekt.com/decks/${id}`, commanders: [], cards: [] };
  const off = new Set((deck.categories || []).filter((c) => c.includedInDeck === false).map((c) => c.name));
  for (const e of deck.cards || []) {
    const cats = e.categories || [];
    const name = e.card?.oracleCard?.name;
    if (cats.includes('Commander')) out.commanders.push(name);
    else if (!cats.some((c) => /^sideboard$|maybe/i.test(c) || off.has(c))) out.cards.push([name, e.quantity]);
  }
  return out;
}

/** An oversized public deck: { url, commanders, cards: [[name, qty]] }, main deck only. */
const find = {
  async archidekt() {
    for (let page = 1; page <= 12; page++) {
      const res = process.env.DECK ? { results: [{ id: process.env.DECK }] } : await viaProxy(`https://archidekt.com/api/decks/v3/?deckFormat=3&orderBy=-updatedAt&page=${page}`);
      for (const d of res.results || []) {
        if (d.size !== undefined && (d.size < LOW || d.size > HIGH + 40)) continue;
        const deck = await viaProxy(`https://archidekt.com/api/decks/${d.id}/`).catch(() => undefined);
        if (!deck) continue;
        const out = readArchidekt(deck, d.id);
        if (usable(out)) return out;
      }
    }
  },
};
/** Moxfield refuses GitHub's machines, so its answer is stood in for: the same deck, in the shape Moxfield sends. */
function asMoxfield(d) {
  const board = (rows) => ({ cards: Object.fromEntries(rows.map(([name, quantity], i) => [`c${i}`, { quantity, card: { name } }])) });
  const answer = { name: 'Oversized deck', publicId: 'smoke-test', boards: { commanders: board(d.commanders.map((n) => [n, 1])), mainboard: board(d.cards) } };
  return { ...d, url: 'https://moxfield.com/decks/smoke-test', answer };
}
/** When no oversized public deck turns up (or Archidekt is busy), the other two ways in still get checked, with this one. */
const SAMPLE = {
  url: 'the built-in sample', commanders: ['Meren of Clan Nel Toth'],
  cards: [...'Sol Ring|Arcane Signet|Golgari Signet|Cultivate|Kodama\'s Reach|Rampant Growth|Farseek|Nature\'s Lore|Sakura-Tribe Elder|Wood Elves|Solemn Simulacrum|Burnished Hart|Eternal Witness|Viscera Seer|Carrion Feeder|Blood Artist|Zulaport Cutthroat|Fleshbag Marauder|Merciless Executioner|Plaguecrafter|Grim Haruspex|Midnight Reaper|Skullclamp|Ashnod\'s Altar|Phyrexian Altar|Grave Pact|Dictate of Erebos|Pitiless Plunderer|Victimize|Reanimate|Animate Dead|Necromancy|Beast Within|Assassin\'s Trophy|Putrefy|Infernal Grasp|Go for the Throat|Feed the Swarm|Toxic Deluge|Damnation|Pernicious Deed|Harmonize|Night\'s Whisper|Phyrexian Arena|Sign in Blood|Read the Bones|Demonic Tutor|Diabolic Tutor|Birthing Pod|Spore Frog|Satyr Wayfinder|Stitcher\'s Supplier|Gravecrawler|Mitotic Slime|Woodfall Primus|Massacre Wurm|Grave Titan|Sheoldred, Whispering One|Avenger of Zendikar|Craterhoof Behemoth|Acidic Slime|Reclamation Sage|Shriekmaw|Ravenous Chupacabra|Gray Merchant of Asphodel|Golgari Grave-Troll|Living Death|Buried Alive|Swiftfoot Boots|Lightning Greaves'.split('|').map((n) => [n, 1]), ['Command Tower', 1], ['Overgrown Tomb', 1], ['Swamp', 18], ['Forest', 17]],
};
const size = (d) => d.commanders.length + d.cards.reduce((n, [, q]) => n + q, 0);
const usable = (d) => d.commanders.length === 1 && size(d) >= LOW && size(d) <= HIGH && new Set(d.cards.map(([n]) => n)).size === d.cards.length;

function mockDeck() {
  const { cards } = require(path.resolve(process.env.MOCK));
  const names = cards.filter((c) => !/Legendary|Basic/.test(c.type_line) && c.color_identity.every((x) => 'BG'.includes(x))).map((c) => c.name).slice(0, 75);
  return { url: 'mock', commanders: ['Meren of Clan Nel Toth'], cards: [...names.map((n) => [n, 1]), ['Swamp', 18], ['Forest', 18]] };
}

async function walk(browser, from, deck) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
  if (process.env.MOCK) await require(path.resolve(process.env.MOCK)).install(ctx);
  // As in smoke.cjs: no guest account or activity log for the robot, and no person check it can't pass.
  await ctx.route(/supabase\.co\/(auth|rest)\/v1\//, (r) => r.abort());
  await ctx.route(/challenges\.cloudflare\.com/, (r) => r.abort());
  if (deck.answer) await ctx.route((u) => /v3\/decks\/all\//.test(decodeURIComponent(u.href)), (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(deck.answer) }));
  await ctx.addInitScript(() => {
    window.__copied = [];
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied.push(t); } } });
    window.open = (u) => { window.__opened = u; return null; };
  });
  const page = await ctx.newPage();
  const problems = [];
  // These are decks people are working on right now, so judge the app by the answer it got, not by the one the search saw.
  let got;
  if (from === 'archidekt') page.on('response', (r) => { if (r.ok() && /archidekt\.com\/api\/decks\/\d+/.test(decodeURIComponent(r.url()))) got = r.json().then((d) => readArchidekt(d, d.id), () => undefined); });
  page.on('pageerror', (e) => problems.push(e.message));
  const t0 = Date.now();
  const say = (what) => console.log(`ok  ${from.padEnd(10)} ${what.padEnd(44)} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  const body = async () => (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `cut-${from}-${n}.png`) }).catch(() => undefined);
  const until = async (what, fn, ms = WAIT_MS) => {
    for (const start = Date.now(); ;) {
      if (await fn()) return;
      if (Date.now() - start > ms) throw new Error(`${from}: ${what} not there after ${ms / 1000}s. Screen says: ${(await body()).slice(0, 300)}`);
      await page.waitForTimeout(150);
    }
  };
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await until('home', async () => /Bring a Deck/.test(await body()), 30_000);
    await page.waitForTimeout(2500); // the intro and any update reload come first
    const skip = page.getByText('Skip', { exact: true }).first();
    if (await skip.isVisible().catch(() => false)) await skip.click();
    await page.getByText('Bring a Deck').first().click();
    say('on Bring a Deck');
    if (from === 'text') {
      await page.getByText('Paste a List').click();
      await page.getByLabel('Deck list').fill(['Commander', ...deck.commanders.map((n) => `1 ${n}`), '', 'Deck', ...deck.cards.map(([n, q]) => `${q} ${n}`)].join('\n'));
      await page.getByRole('button', { name: 'Import List' }).click();
    } else {
      await page.getByLabel('Deck link').fill(deck.url);
      await page.getByRole('button', { name: 'Import', exact: true }).click();
    }
    await until('the deck to be read', async () => /\/100\b/.test(await body()));
    deck = (await got) || deck;
    const over = size(deck) - 100;
    await until(`the Cut screen saying ${over} to cut`, async () => new RegExp(`\\b${over} to cut\\b`).test(await body()));
    say('reading done, on the Cut screen');
    const gotIt = page.getByRole('button', { name: 'Got It' });
    await until('the how-to', async () => gotIt.isVisible(), 15_000);
    await page.waitForTimeout(700);
    await shot('1-how-to');
    await gotIt.click();
    const cut = page.getByRole('button', { name: 'Cut', exact: true }).and(page.locator('.round'));
    await until('the first card', async () => cut.isEnabled().catch(() => false));
    say(`first card up, ${over} to cut`);
    await page.waitForTimeout(800);
    await shot('2-first-card');
    // One keep and one undo along the way, then cuts only.
    const keep = page.getByRole('button', { name: 'Keep', exact: true }).and(page.locator('.round'));
    await keep.click(); await page.waitForTimeout(900);
    const whys = [];
    for (let left = over; left > 0; left--) {
      await until(`${left} to cut`, async () => new RegExp(`\\b${left} to cut\\b`).test(await body()) && await cut.isEnabled().catch(() => false), 15_000);
      await page.waitForTimeout(700);
      const why = (await page.locator('.cut-why').innerText().catch(() => '')).trim();
      const name = await page.locator('.cut-view img[alt]').last().getAttribute('alt').catch(() => '');
      whys.push(why && `${name}: ${why}`);
      if (left === Math.ceil(over / 2)) await shot('3-halfway');
      await cut.click();
    }
    console.log('    why: ' + whys.join('\n         '));
    if (whys.some((w) => !w)) throw new Error(`${from}: a card came up with no reason under it`);
    const sheet = page.locator('.reveal');
    await until('the finished deck', async () => sheet.isVisible(), 15_000);
    await page.waitForTimeout(1200);
    await shot('4-at-100');
    await sheet.getByRole('button', { name: 'Export', exact: true }).click();
    await page.waitForTimeout(900);
    await shot('5-export');
    await page.getByRole('button', { name: new RegExp(`^Open in ${from === 'archidekt' ? 'Archidekt' : 'Moxfield'}$`) }).click();
    await page.waitForTimeout(500);
    const text = await page.evaluate(() => window.__copied.at(-1) || '');
    // What came out: exactly 100, the commander marked, and nothing that wasn't in the deck.
    const lines = text.split('\n').map((l) => l.match(/^(\d+) (.+)$/)).filter(Boolean);
    const total = lines.reduce((n, m) => n + Number(m[1]), 0);
    const plain = (n) => n.replace(/ \[[^\]]*\]$/, '').replace(/ \([A-Z0-9]+\) ?\S*$/, '');
    const had = new Set([...deck.commanders, ...deck.cards.map(([n]) => n)]);
    const strange = lines.map((m) => plain(m[2])).filter((n) => !had.has(n));
    if (total !== 100) throw new Error(`${from}: the copied list has ${total} cards`);
    if (strange.length) throw new Error(`${from}: cards that weren't in the deck: ${strange.join(', ')}`);
    if (!(from === 'archidekt' ? /\[Commander/ : /COMMANDER:\n1 /).test(text)) throw new Error(`${from}: no commander marked in the copied list`);
    say(`copied out exactly 100, opened ${await page.evaluate(() => window.__opened)}`);
    await page.keyboard.press('Escape'); // the export sheet
    await page.waitForTimeout(600);
    await sheet.getByRole('button', { name: 'Close' }).click();
    await page.waitForTimeout(900);
    await shot('6-after');
    if (!/\b100\/100\b/.test(await body())) throw new Error(`${from}: not on a 100-card deck after closing. Screen says: ${(await body()).slice(0, 300)}`);
    if (problems.length) throw new Error(`${from}: page error: ${problems.join(' | ')}`);
  } catch (e) { await shot('zz-failure'); throw e; } finally { await ctx.close(); }
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const failed = [];
  const ways = process.env.MOCK ? ['text'] : ['archidekt', 'moxfield', 'text'];
  let last;
  for (const from of ways) {
    let deck;
    if (process.env.MOCK) deck = mockDeck();
    else if (from === 'text') deck = { ...(last ?? SAMPLE), answer: undefined };
    else if (from === 'moxfield') deck = asMoxfield(last ?? SAMPLE);
    else deck = await find[from]().catch((e) => console.log(`--  ${from}: couldn't search for a deck (${e.message})`));
    // No deck to try is the other site's doing, not ours: say so, but don't fail the run.
    if (!deck) { console.log(`--  ${from}: no oversized deck found, skipped`); continue; }
    last = deck;
    console.log(`    ${from}: ${deck.url}, ${size(deck)} cards`);
    await walk(browser, from, deck).catch((e) => { failed.push(e.message); console.log('FAIL ' + e.message); });
  }
  await browser.close();
  fs.writeFileSync(path.join(SHOTS, 'cut-result.json'), JSON.stringify({ ok: !failed.length, error: failed.join(' || ') }, null, 2));
  if (failed.length) process.exit(1);
})();
