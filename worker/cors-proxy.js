// Optional Cloudflare Worker that lets the app import Moxfield links.
// Moxfield blocks requests from browsers on other sites, so the app
// can't call it directly. Deploy this (free tier is fine), then set
// tuning.network.corsProxy to 'https://<your-worker>.workers.dev/?url='.
const ALLOWED = ['api2.moxfield.com', 'archidekt.com'];

export default {
  async fetch(request) {
    const target = new URL(request.url).searchParams.get('url');
    if (!target) return new Response('missing url', { status: 400 });
    const host = new URL(target).hostname;
    if (!ALLOWED.includes(host)) return new Response('host not allowed', { status: 403 });
    const res = await fetch(target, { headers: { 'User-Agent': 'SwipeCommander/0.1', Accept: 'application/json' } });
    const out = new Response(res.body, res);
    out.headers.set('Access-Control-Allow-Origin', '*');
    return out;
  },
};
