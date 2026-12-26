/** Live answers from Scryfall and EDHREC, kept in one file so a run can be repeated offline (see README.md). */
import { gunzipSync, gzipSync } from 'node:zlib';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Tape { cards: Record<string, any>; search: Record<string, { status: number; ids: string[]; next?: string; total?: number; warnings?: string[] }>; pages: Record<string, { status: number; json: any }> }
const empty = (): Tape => ({ cards: {}, search: {}, pages: {} });
const KEEP = ['id', 'oracle_id', 'name', 'mana_cost', 'cmc', 'type_line', 'oracle_text', 'colors', 'color_identity', 'edhrec_rank', 'game_changer', 'keywords', 'layout', 'produced_mana', 'rarity', 'set', 'set_type', 'security_stamp', 'oversized', 'border_color', 'released_at', 'reprint', 'power', 'toughness'];
const FACE = ['name', 'mana_cost', 'type_line', 'oracle_text', 'colors', 'power', 'toughness', 'oracle_id'];
const pickKeys = (o: any, ks: string[]) => Object.fromEntries(ks.filter((k) => o[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]));
const slim = (c: any) => ({ ...pickKeys(c, KEEP), prices: { usd: c.prices?.usd ?? null }, legalities: { commander: c.legalities?.commander, paupercommander: c.legalities?.paupercommander }, ...(c.card_faces ? { card_faces: c.card_faces.map((f: any) => pickKeys(f, FACE)) } : {}) });
/** Only what the app reads from an EDHREC page. */
const slimPage = (j: any) => ({ redirect: j.redirect, land: j.land, creature: j.creature, instant: j.instant, sorcery: j.sorcery, artifact: j.artifact, enchantment: j.enchantment, planeswalker: j.planeswalker, battle: j.battle, deck: j.deck,
  panels: { taglinks: j.panels?.taglinks, mana_curve: j.panels?.mana_curve },
  container: { json_dict: { card: { num_decks: j.container?.json_dict?.card?.num_decks }, cardlists: (j.container?.json_dict?.cardlists || []).map((l: any) => ({ tag: l.tag, header: l.header, cardviews: (l.cardviews || []).map((v: any) => pickKeys(v, ['name', 'synergy', 'inclusion', 'num_decks', 'potential_decks'])) })) } } });

export const missed = new Set<string>();
export function install(dir: string, live: boolean, out?: string) {
  const tape = empty(), fresh = empty();
  if (existsSync(dir)) for (const f of readdirSync(dir).filter((x) => x.endsWith('.gz'))) {
    const t = JSON.parse(gunzipSync(readFileSync(`${dir}/${f}`)).toString()) as Tape;
    for (const k of ['cards', 'search', 'pages'] as const) Object.assign(tape[k], t[k]);
  }
  const byName = new Map<string, any>();
  const index = (c: any) => { const n = c.name.toLowerCase(); byName.set(n, c); byName.set(n.split(' // ')[0], c); };
  Object.values(tape.cards).forEach(index);
  const real = globalThis.fetch;
  const answer = (status: number, json: any) => new Response(JSON.stringify(json), { status, headers: { 'Content-Type': 'application/json' } });
  const keep = (cs: any[]) => cs.map((c) => { const s = slim(c); tape.cards[c.id] = fresh.cards[c.id] = s; index(s); return c.id as string; });
  const go = async (url: string, init?: RequestInit) => {
    const headers = { ...(init?.headers as Record<string, string>), 'User-Agent': 'goal-check/1.0', Accept: 'application/json' };
    return real(url, { ...init, headers });
  };
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const url = String(input);
    if (/prefer(%3A|:)(usd|eur)-low/.test(url)) return answer(200, { data: [] }); // prices don't matter here
    if (url.startsWith('https://api.scryfall.com/cards/search')) {
      const hit = tape.search[url];
      if (hit) return answer(hit.status, { data: hit.ids.map((i) => tape.cards[i]), has_more: !!hit.next, next_page: hit.next, total_cards: hit.total, warnings: hit.warnings });
      if (!live) { missed.add(decodeURIComponent(url.split('q=')[1] || url)); return answer(404, {}); }
      const r = await go(url, init);
      if (r.status === 429 || r.status >= 500) return r;
      const j: any = await r.json();
      const rec = { status: r.status, ids: keep(j.data || []), next: j.has_more ? j.next_page : undefined, total: j.total_cards, warnings: j.warnings };
      tape.search[url] = fresh.search[url] = rec;
      return answer(r.status, j);
    }
    if (url.endsWith('/cards/collection')) {
      const want: string[] = JSON.parse(String(init?.body)).identifiers.map((x: any) => x.name);
      const lack = want.filter((n) => !byName.has(n));
      if (lack.length && live) {
        const r = await go(url, { ...init, body: JSON.stringify({ identifiers: lack.map((name) => ({ name })) }) });
        if (!r.ok) return r;
        keep(((await r.json()) as any).data || []);
      } else lack.forEach((n) => missed.add('card ' + n));
      return answer(200, { data: want.map((n) => byName.get(n)).filter(Boolean) });
    }
    if (url.startsWith('https://json.edhrec.com/')) {
      const hit = tape.pages[url];
      if (hit) return answer(hit.status, hit.json);
      if (!live) { missed.add(url); return answer(404, {}); }
      const r = await go(url, init);
      const json = r.ok ? slimPage(await r.json()) : {};
      tape.pages[url] = fresh.pages[url] = { status: r.status, json };
      return answer(r.status, json);
    }
    return answer(503, {}); // accounts, error reports, combos: not part of this
  }) as typeof fetch;
  return { save: () => { if (out && live) writeFileSync(out, gzipSync(JSON.stringify(fresh), { level: 9 })); }, sizes: () => ({ cards: Object.keys(tape.cards).length, searches: Object.keys(tape.search).length, pages: Object.keys(tape.pages).length }) };
}
