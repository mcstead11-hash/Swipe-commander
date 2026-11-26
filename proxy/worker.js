// SwipeForge proxy: a tiny Cloudflare Worker that lets the app read Moxfield
// and Archidekt decks and ask Commander Spellbook for combos (none of them
// allow browser requests from other sites). Only these hosts are allowed.
// Use it as:  https://<your-worker>.workers.dev/?url=
const ALLOWED = ['api2.moxfield.com', 'api.moxfield.com', 'archidekt.com', 'www.archidekt.com', 'backend.commanderspellbook.com'];
// POST is only forwarded to Commander Spellbook's combo finder.
const POST_PATHS = { 'backend.commanderspellbook.com': ['/find-my-combos', '/find-my-combos/'] };

export default {
  async fetch(request) {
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
  },
};
