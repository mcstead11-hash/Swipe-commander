// Swipe Commander worker (Cloudflare). Two jobs:
//  1. Link proxy: lets the app read Moxfield and Archidekt decks.
//       GET https://<your-worker>.workers.dev/?url=<deck api url>   (only those two hosts)
//  2. Goal reader: POST /goal reads "What do you want this deck to do?" with a
//     small Claude model and returns the plan as mechanics from the app's list.
//     The Anthropic API key lives here as a secret (ANTHROPIC_API_KEY), never in the app.
//     Without the secret, /goal answers 503 and the app falls back to its phrase list.
//
// Abuse limits on /goal: only the app's origins, small bodies, short goals,
// output locked to a JSON schema, and per-IP + per-instance rate limits.
// Optional variable ALLOWED_ORIGINS (comma-separated) overrides the origin list.
const ALLOWED = ['api2.moxfield.com', 'api.moxfield.com', 'archidekt.com', 'www.archidekt.com'];
const ORIGINS = ['https://mcstead11-hash.github.io', 'http://localhost:5173', 'http://localhost:4173'];
const MODEL = 'claude-haiku-5-5';
const LIMITS = { bodyBytes: 12000, goalChars: 600, vocab: 400, perIp: 20, perIpWindowMs: 10 * 60 * 1000, perHour: 400 };

const ipHits = new Map(); // ip -> timestamps (per worker instance; good enough to stop a runaway loop)
let hourStart = 0, hourCount = 0;
const answers = new Map(); // body -> answer (per instance; the app caches too)

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/goal') return goal(request, env);
    return proxy(request, url);
  },
};

async function proxy(request, reqUrl) {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  const target = reqUrl.searchParams.get('url');
  let url;
  try { url = new URL(target); } catch { return new Response('Missing ?url=', { status: 400, headers: cors }); }
  if (url.protocol !== 'https:' || !ALLOWED.includes(url.hostname)) return new Response('Host not allowed', { status: 403, headers: cors });
  const res = await fetch(url.toString(), {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
    },
    cf: { cacheTtl: 300 },
  });
  return new Response(res.body, { status: res.status, headers: { ...cors, 'Content-Type': res.headers.get('Content-Type') || 'application/json' } });
}

async function goal(request, env) {
  const origin = request.headers.get('Origin') || '';
  const origins = env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()) : ORIGINS;
  const okOrigin = origins.includes(origin);
  const cors = { 'Access-Control-Allow-Origin': okOrigin ? origin : origins[0], 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (request.method !== 'POST') return json({ error: 'POST only' }, 405);
  if (!okOrigin) return json({ error: 'origin not allowed' }, 403);
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'not configured' }, 503);

  const raw = await request.text();
  if (raw.length > LIMITS.bodyBytes) return json({ error: 'too big' }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: 'bad json' }, 400); }
  const text = typeof body.goal === 'string' ? body.goal.trim() : '';
  if (!text || text.length > LIMITS.goalChars) return json({ error: 'goal missing or too long' }, 400);
  const commanders = (Array.isArray(body.commanders) ? body.commanders : []).filter((c) => typeof c === 'string' && c.length <= 80).slice(0, 2);
  // Vocabulary: [key, label] pairs, e.g. ["otag:donate", "Donate"]. Keys are locked into the output schema.
  const vocab = (Array.isArray(body.vocab) ? body.vocab : [])
    .filter((v) => Array.isArray(v) && /^(otag|theme|role|kw):[a-z0-9+/-]{1,40}$/.test(v[0]) && typeof v[1] === 'string' && v[1].length <= 60)
    .slice(0, LIMITS.vocab);
  if (vocab.length < 5) return json({ error: 'vocab missing' }, 400);

  const cacheKey = JSON.stringify([text.toLowerCase(), commanders, vocab.map((v) => v[0])]);
  if (answers.has(cacheKey)) return json(answers.get(cacheKey));

  // Rate limits
  const now = Date.now();
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const hits = (ipHits.get(ip) || []).filter((t) => now - t < LIMITS.perIpWindowMs);
  if (hits.length >= LIMITS.perIp) return json({ error: 'slow down' }, 429);
  if (now - hourStart > 3600 * 1000) { hourStart = now; hourCount = 0; }
  if (hourCount >= LIMITS.perHour) return json({ error: 'busy' }, 429);
  hits.push(now); ipHits.set(ip, hits); hourCount++;
  if (ipHits.size > 5000) ipHits.clear();

  const keys = vocab.map((v) => v[0]);
  const schema = {
    type: 'object', additionalProperties: false, required: ['steps', 'avoid', 'tribes'],
    properties: {
      steps: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'role', 'features'],
        properties: { text: { type: 'string' }, role: { type: 'string', enum: ['engine', 'finisher'] }, features: { type: 'array', items: { $ref: '#/$defs/m' } } } } },
      avoid: { type: 'array', items: { $ref: '#/$defs/m' } },
      tribes: { type: 'array', items: { type: 'string' } },
    },
    $defs: { m: { type: 'string', enum: keys } },
  };
  const system = `You read what a Magic: The Gathering Commander player wants their deck to do and map it to mechanics from a fixed list. The app uses them to find cards.

Mechanics (key = label). otag: keys are Scryfall oracle tags, theme: keys are text themes, role: keys are deck roles, kw: keys are keywords.
${vocab.map((v) => `${v[0]} = ${v[1]}`).join('\n')}

Rules:
- Split the plan into its steps, in order. "engine" steps set the deck up; "finisher" steps are how it wins (attacking, draining, a big final turn). A one-step plan is a single engine step unless it is only about winning.
- For each step give 1 to 3 mechanics from the list, the most specific first. Prefer an otag: key when one fits; add a theme: key when it covers what the otag misses.
- Read MTG slang: "sac" = sacrifice, "ETB" = enters the battlefield, "yard" = graveyard, "wheel" = everyone discards and redraws, "voltron" = one big creature with equipment or auras, "aristocrats" = sacrifice + death triggers, "go wide" = many tokens, "stax" = tax and lock pieces, "fatties" = big creatures.
- Negations go in "avoid": things the player says they don't want ("no sacrifice", "without combos", "not by milling myself") and things they want to STOP opponents from doing ("stop their recursion" means a graveyard-hate step, with recursion and reanimate in avoid). Never put a mechanic in both a step and avoid.
- "tribes": creature types the plan names, singular and lowercase (e.g. "elf", "zombie"). Empty if none.
- Only use what the text asks for. Don't add generic staples (ramp, draw, removal) unless the player mentions them. If nothing fits, return no steps.`;
  const user = (commanders.length ? `Commander: ${commanders.join(' + ')}\n` : '') + `Goal: ${text}`;

  let res;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2026-10-21' },
      body: JSON.stringify({
        model: MODEL, max_tokens: 2000, system,
        output_config: { effort: 'low', format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content: user }],
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    return json({ error: 'model unreachable' }, 502);
  }
  if (!res.ok) return json({ error: 'model error', status: res.status }, 502);
  const msg = await res.json();
  if (msg.stop_reason !== 'end_turn') return json({ error: 'no answer', stop: msg.stop_reason }, 502);
  let out;
  try { out = JSON.parse(msg.content.find((b) => b.type === 'text').text); } catch { return json({ error: 'bad answer' }, 502); }
  // Belt and braces: keep only known keys, short strings.
  const known = new Set(keys);
  const answer = {
    steps: (out.steps || []).slice(0, 6).map((s) => ({ text: String(s.text || '').slice(0, 120), role: s.role === 'finisher' ? 'finisher' : 'engine', features: (s.features || []).filter((f) => known.has(f)).slice(0, 4) })).filter((s) => s.features.length),
    avoid: (out.avoid || []).filter((f) => known.has(f)).slice(0, 8),
    tribes: (out.tribes || []).filter((t) => typeof t === 'string' && /^[a-z' -]{2,30}$/.test(t)).slice(0, 4),
    model: MODEL,
  };
  if (answers.size > 500) answers.clear();
  answers.set(cacheKey, answer);
  return json(answer);
}
