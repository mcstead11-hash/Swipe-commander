// SwipeForge proxy: a tiny Cloudflare Worker that lets the app read Moxfield
// and Archidekt decks and ask Commander Spellbook for combos (none of them
// allow browser requests from other sites), plus PDHREC pages for Pauper Commander decks. Only these hosts are allowed.
// Use it as:  https://<your-worker>.workers.dev/?url=
//
// It also takes in-app bug reports and ideas at /feedback and files them as
// GitHub issues (see handleFeedback below). That part needs one secret on the
// worker: GITHUB_TOKEN, a fine-grained token for the repo that gets the reports only,
// with Issues and Contents set to read and write. Set GITHUB_REPO (like "name/swipeforge-feedback")
// to file reports in a separate PRIVATE repo instead of the app's own; the app then stops saying
// reports are public. That repo needs a first commit (tick "Add a README"). Without it, GET /feedback
// answers { ready: false } and the app shows its copy-the-report fallback.
const ALLOWED = ['api2.moxfield.com', 'api.moxfield.com', 'archidekt.com', 'www.archidekt.com', 'backend.commanderspellbook.com', 'www.pdhrec.com', 'pdhrec.com'];
// POST is only forwarded to Commander Spellbook's combo finder.
const POST_PATHS = { 'backend.commanderspellbook.com': ['/find-my-combos', '/find-my-combos/'] };

export default {
  async fetch(request, env = {}) {
    const path = new URL(request.url).pathname.replace(/\/+$/, '');
    if (path === '/feedback') return handleFeedback(request, env);
    return proxy(request);
  },
};

async function proxy(request) {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  const target = new URL(request.url).searchParams.get('url');
  let url;
  try { url = new URL(target); } catch { return new Response('Missing ?url=', { status: 400, headers: cors }); }
  if (url.protocol !== 'https:' || !ALLOWED.includes(url.hostname)) return new Response('Host not allowed', { status: 403, headers: cors });
  const isPost = request.method === 'POST';
  if (isPost && !(POST_PATHS[url.hostname] || []).includes(url.pathname)) return new Response('POST not allowed here', { status: 405, headers: cors });
  if (!isPost && request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });
  const res = await fetch(url.toString(), {
    method: isPost ? 'POST' : 'GET',
    body: isPost ? await request.text() : undefined,
    headers: {
      Accept: 'application/json',
      ...(isPost ? { 'Content-Type': 'application/json' } : {}),
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
    },
    ...(isPost ? {} : { cf: { cacheTtl: 300 } }),
  });
  return new Response(res.body, { status: res.status, headers: { ...cors, 'Content-Type': res.headers.get('Content-Type') || 'application/json' } });
}

/* ---------------- Feedback ---------------- */

export const FEEDBACK = {
  repo: 'mcstead11-hash/swipe-commander', // override with env.GITHUB_REPO
  // Sites allowed to send reports (override with env.ALLOWED_ORIGINS, comma separated).
  origins: ['https://getswipeforge.com', 'https://www.getswipeforge.com', 'https://mcstead11-hash.github.io', 'http://localhost:5173', 'http://localhost:4173'],
  imageBranch: 'feedback-uploads', // pictures go on their own branch, never main
  kinds: { bug: { label: 'bug', title: 'Bug' }, idea: { label: 'idea', title: 'Idea' }, other: { label: 'feedback', title: 'Feedback' } },
  minLength: 5,
  maxLength: 4000,
  maxImages: 3,
  maxImageBytes: 1_500_000,
  perIpPerHour: 5,
  allPerHour: 40,
  // Context the app may attach. Anything else is dropped.
  contextKeys: ['version', 'place', 'commanders', 'deckSize', 'deckMode', 'bracket', 'spice', 'device', 'browser', 'screen', 'installed', 'online', 'errors'],
};

const hits = new Map(); // per-isolate rate limit: key -> [timestamps]

function rateLimited(key, limit, now) {
  const recent = (hits.get(key) || []).filter((t) => now - t < 3_600_000);
  if (recent.length >= limit) { hits.set(key, recent); return true; }
  recent.push(now);
  hits.set(key, recent);
  return false;
}

/** Only for tests. */
export function resetFeedbackLimits() { hits.clear(); }

const json = (body, status, headers) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });

/** Stop @mentions in user text from pinging GitHub users. */
const noPing = (s) => s.replace(/@(?=[A-Za-z0-9])/g, '@\u200b');
const cell = (s) => noPing(String(s)).replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ').slice(0, 300);

const IMAGE_TYPES = {
  'image/jpeg': { ext: 'jpg', magic: [0xff, 0xd8, 0xff] },
  'image/png': { ext: 'png', magic: [0x89, 0x50, 0x4e, 0x47] },
  'image/webp': { ext: 'webp', magic: [0x52, 0x49, 0x46, 0x46] },
};

function checkImage(img) {
  if (!img || typeof img.data !== 'string' || !IMAGE_TYPES[img.type]) return 'Pictures must be JPEG, PNG or WebP.';
  if (img.data.length * 0.75 > FEEDBACK.maxImageBytes) return 'One of the pictures is too big.';
  let head;
  try { head = atob(img.data.slice(0, 16)); } catch { return 'A picture could not be read.'; }
  if (!IMAGE_TYPES[img.type].magic.every((b, i) => head.charCodeAt(i) === b)) return 'A picture could not be read.';
  return '';
}

/** Validates a report. Returns an error message, or '' if it's fine. */
export function checkReport(body) {
  if (!body || typeof body !== 'object') return 'Bad request.';
  if (body.website) return 'Bad request.'; // honeypot field people never see
  if (!FEEDBACK.kinds[body.kind]) return 'Pick Bug, Idea or Other.';
  const msg = typeof body.message === 'string' ? body.message.trim() : '';
  if (msg.length < FEEDBACK.minLength) return 'Tell us a little more.';
  if (msg.length > FEEDBACK.maxLength) return 'That message is too long.';
  const images = body.images || [];
  if (!Array.isArray(images) || images.length > FEEDBACK.maxImages) return `Up to ${FEEDBACK.maxImages} pictures.`;
  for (const img of images) { const e = checkImage(img); if (e) return e; }
  return '';
}

/** Builds the GitHub issue title and body. Image URLs are already uploaded. */
export function issueFor(body, imageUrls = []) {
  const kind = FEEDBACK.kinds[body.kind];
  const msg = noPing(body.message.trim());
  const first = msg.split(/\r?\n/).find((l) => l.trim()) || msg;
  const title = `[${kind.title}] ${first.length > 70 ? first.slice(0, 67).trimEnd() + '…' : first}`;
  const ctx = body.context && typeof body.context === 'object' ? body.context : {};
  const labels = { version: 'App version', place: 'Where', commanders: 'Commander', deckSize: 'Deck size', deckMode: 'Deck mode', bracket: 'Bracket', spice: 'Spice', device: 'Device', browser: 'Browser', screen: 'Screen', installed: 'Installed app', online: 'Online', errors: 'Recent errors' };
  const rows = FEEDBACK.contextKeys.filter((k) => ctx[k] !== undefined && ctx[k] !== '').map((k) => `| ${labels[k]} | ${cell(ctx[k])} |`);
  const parts = [
    `**${kind.title} sent from the app**`,
    '',
    msg.split(/\r?\n/).map((l) => `> ${l}`).join('\n'),
  ];
  if (imageUrls.length) parts.push('', '### Pictures', '', ...imageUrls.map((u, i) => `![Picture ${i + 1}](${u})`));
  if (rows.length) parts.push('', '### Context', '', '| | |', '|---|---|', ...rows);
  parts.push('', '<sub>Sent with SwipeForge in-app feedback. The quoted text and pictures come from a user.</sub>');
  return { title, body: parts.join('\n'), labels: [kind.label, 'from-app'] };
}

/** Reports go to a repo of their own, which is private (see the note at the top). */
const ownRepo = (env) => !!env.GITHUB_REPO && env.GITHUB_REPO !== FEEDBACK.repo;

async function gh(env, path, init = {}) {
  const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO || FEEDBACK.repo}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'swipeforge-feedback',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!res.ok) throw new Error(`GitHub ${res.status} on ${path}`);
  return res.status === 204 ? null : res.json();
}

/** Makes the pictures branch the first time (an empty branch with only a README, not based on main). */
async function ensureImageBranch(env) {
  try { await gh(env, `/git/ref/heads/${FEEDBACK.imageBranch}`); return; } catch { /* missing: create it */ }
  const tree = await gh(env, '/git/trees', { method: 'POST', body: JSON.stringify({ tree: [{ path: 'README.md', mode: '100644', type: 'blob', content: 'Pictures attached to in-app feedback reports. Not part of the app.\n' }] }) });
  const commit = await gh(env, '/git/commits', { method: 'POST', body: JSON.stringify({ message: 'Start feedback pictures branch', tree: tree.sha, parents: [] }) });
  await gh(env, '/git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${FEEDBACK.imageBranch}`, sha: commit.sha }) });
}

async function uploadImages(env, images, now) {
  if (!images.length) return [];
  await ensureImageBranch(env);
  const repo = env.GITHUB_REPO || FEEDBACK.repo;
  const d = new Date(now);
  const folder = `feedback/${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  const id = `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const urls = [];
  // One at a time: parallel writes to the same branch conflict.
  for (const [i, img] of images.entries()) {
    const path = `${folder}/${id}-${i + 1}.${IMAGE_TYPES[img.type].ext}`;
    await gh(env, `/contents/${path}`, { method: 'PUT', body: JSON.stringify({ message: `Feedback picture ${id}-${i + 1}`, content: img.data, branch: FEEDBACK.imageBranch }) });
    // raw.githubusercontent.com can't show a private repo's pictures; github.com can, to people with access.
    urls.push(ownRepo(env) ? `https://github.com/${repo}/blob/${FEEDBACK.imageBranch}/${path}?raw=true` : `https://raw.githubusercontent.com/${repo}/${FEEDBACK.imageBranch}/${path}`);
  }
  return urls;
}

export async function handleFeedback(request, env = {}, now = Date.now()) {
  const origin = request.headers.get('Origin') || '';
  const origins = env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()) : FEEDBACK.origins;
  const okOrigin = origins.includes(origin);
  const cors = { 'Access-Control-Allow-Origin': okOrigin ? origin : origins[0], 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' };
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (request.method === 'GET') return json({ ready: !!env.GITHUB_TOKEN, ...(ownRepo(env) ? { private: true } : {}) }, 200, cors);
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, cors);
  if (!okOrigin) return json({ error: 'Reports can only be sent from the app.' }, 403, cors);
  if (!env.GITHUB_TOKEN) return json({ error: 'Feedback isn\'t set up yet.' }, 503, cors);
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (rateLimited(`ip:${ip}`, FEEDBACK.perIpPerHour, now) || rateLimited('all', FEEDBACK.allPerHour, now))
    return json({ error: 'That\'s a lot of reports at once. Try again in an hour.' }, 429, cors);
  if (Number(request.headers.get('Content-Length') || 0) > 6_000_000) return json({ error: 'That report is too big.' }, 413, cors);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad request.' }, 400, cors); }
  const problem = checkReport(body);
  if (problem) return json({ error: problem }, 400, cors);
  try {
    const urls = await uploadImages(env, body.images || [], now);
    const issue = await gh(env, '/issues', { method: 'POST', body: JSON.stringify(issueFor(body, urls)) });
    return json({ ok: true, number: issue.number }, 200, cors);
  } catch (e) {
    console.error('feedback failed', e);
    return json({ error: 'Couldn\'t send it right now. Try again in a bit.' }, 502, cors);
  }
}
