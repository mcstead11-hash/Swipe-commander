import type { CardSource, Candidate, SourceContext } from './types';
import { fetchWithTimeout, withProxy } from '../data/http';
import { kvGet, kvSet } from '../data/cache';
import { fromServerCache } from '../data/serverCache';
import { tuning } from '../config/tuning';
import { isPauper } from '../engine/pauper';

/** EDHREC commander pages: synergy and inclusion rate, plus theme and budget pages. */

const BASE = 'https://json.edhrec.com/pages/commanders/';

export function edhrecSlug(names: string[]): string {
  const s = (n: string) =>
    n.split(' // ')[0].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-');
  return names.map(s).sort().join('-');
}

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Page { cards: { name: string; synergy: number; inclusion: number }[]; themes: { label: string; slug: string }[]; avg?: CommanderAverage | null }

/** The average deck for a commander on EDHREC: lands, card types and nonland curve (index 7 = 7+), over `decks` lists. */
export interface CommanderAverage { decks: number; lands: number; types: Record<string, number>; curve: number[] }

/** Read the average-deck numbers off a commander page's JSON (top-level type counts + panels.mana_curve). */
export function readAverage(json: any): CommanderAverage | undefined {
  if (!json || typeof json.land !== 'number') return undefined;
  const types: Record<string, number> = {};
  for (const k of ['creature', 'instant', 'sorcery', 'artifact', 'enchantment', 'planeswalker', 'battle']) if (typeof json[k] === 'number') types[k] = json[k];
  const mc = json.panels?.mana_curve || {};
  const curve = Array.from({ length: 8 }, (_, i) => Number(mc[i] ?? mc[String(i)] ?? 0) || 0);
  return { decks: Number(json.container?.json_dict?.card?.num_decks) || 0, lands: json.land, types, curve };
}

/**
 * One EDHREC JSON page. 'missing' = EDHREC answered that there's no such page (a commander nobody
 * has built yet). Throws when EDHREC couldn't be reached and our server copy hasn't got it either.
 */
async function edhrecJson(url: string): Promise<any | 'missing'> {
  try {
    const res = await fetchWithTimeout(url);
    if (res.status === 404 || res.status === 403) return 'missing';
    if (res.ok) return await res.json();
  } catch { /* fall back below */ }
  const copy = await fromServerCache<any>(url);
  if (copy) return copy;
  throw new Error('EDHREC unreachable');
}

async function loadPage(path: string): Promise<Page | null> {
  const key = 'edhrec:' + path;
  const hit = await kvGet<{ at: number; page: Page }>('meta', key);
  // An empty page (old wrong partner order) is fetched again; so is a commander page saved before the average was kept.
  if (hit && hit.page.cards.length && Date.now() - hit.at < 3 * 86400e3 && (hit.page.avg !== undefined || path.includes('/'))) return hit.page;
  let json: any;
  try {
    json = await edhrecJson(BASE + path + '.json');
    // Partner and background pages live under one name order; the other order answers with an empty page and a redirect.
    const redirect = typeof json?.redirect === 'string' ? json.redirect.replace(/^\/?commanders\//, '').replace(/^\//, '') : '';
    if (redirect && redirect !== path) json = await edhrecJson(BASE + redirect + '.json');
  } catch (e) {
    // EDHREC is down and so is our copy: last time's page, however old, beats an empty feed.
    if (hit?.page.cards.length) return hit.page;
    throw e;
  }
  if (json === 'missing' || !json) return null;
  const lists: any[] = json.container?.json_dict?.cardlists || [];
  const seen = new Set<string>();
  const cards: Page['cards'] = [];
  for (const list of lists) {
    for (const cv of list.cardviews || []) {
      if (seen.has(cv.name)) continue;
      seen.add(cv.name);
      const inclusion = cv.potential_decks ? (cv.num_decks ?? cv.inclusion ?? 0) / cv.potential_decks : 0;
      cards.push({ name: cv.name, synergy: cv.synergy ?? 0, inclusion });
    }
  }
  const themes = (json.panels?.taglinks || []).map((t: any) => ({ label: t.value, slug: t.slug }));
  const page: Page = { cards, themes, avg: path.includes('/') ? undefined : readAverage(json) ?? null };
  await kvSet('meta', key, { at: Date.now(), page });
  return page;
}

/**
 * PDHREC (pdhrec.com), the Pauper Commander counterpart of EDHREC. Its commander pages are HTML,
 * one `<a class="gallery-item" synergy=".." popularity="<decks>">` per card with the name in the
 * image's alt text, plus "In N decks" for the commander. No CORS, so it goes through the link proxy
 * (proxy/worker.js allows pdhrec.com). Returns null when it can't be read, and the deck falls back
 * to EDHREC's page filtered to commons.
 */
export function parsePdhrec(html: string): Page | null {
  const total = Number(html.match(/In (\d+) decks/)?.[1] || 0);
  const cards: Page['cards'] = [];
  const seen = new Set<string>();
  const re = /<a\s+class="gallery-item"([^>]*)>\s*<img[^>]*alt="([^"]+)"/g;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const attrs = m[1];
    const name = m[2].replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const synergy = Number(attrs.match(/synergy="([-\d.e]+)"/)?.[1] || 0);
    const decks = Number(attrs.match(/popularity="(\d+)"/)?.[1] || 0);
    cards.push({ name, synergy: Number.isFinite(synergy) ? synergy : 0, inclusion: total ? Math.min(1, decks / total) : 0 });
  }
  return cards.length ? { cards, themes: [] } : null;
}

async function loadPdhrec(slug: string, proxy: string): Promise<Page | null> {
  const key = 'pdhrec:' + slug;
  const hit = await kvGet<{ at: number; page: Page }>('meta', key);
  if (hit && Date.now() - hit.at < 3 * 86400e3) return hit.page;
  if (!proxy.trim()) return null;
  try {
    const res = await fetchWithTimeout(withProxy(`https://www.pdhrec.com/commander/${slug}/`, proxy));
    if (!res.ok) return null;
    const page = parsePdhrec(await res.text());
    if (page) await kvSet('meta', key, { at: Date.now(), page });
    return page;
  } catch {
    return null;
  }
}

/** EDHREC's average deck for these commanders (cached with the commander page), or null when it can't be read. */
export async function commanderAverage(commanders: string[]): Promise<CommanderAverage | null> {
  try { return (await loadPage(edhrecSlug(commanders)))?.avg ?? null; } catch { return null; }
}

/** A commander's themes on EDHREC, most-built first (cached with the commander page). Empty when it can't be read. */
export async function commanderThemes(commanders: string[]): Promise<{ label: string; slug: string }[]> {
  try { return (await loadPage(edhrecSlug(commanders)))?.themes ?? []; } catch { return []; }
}

const STOP = new Set(['want', 'deck', 'cards', 'card', 'that', 'this', 'with', 'into', 'more', 'less', 'lots', 'play', 'make', 'have', 'like', 'some', 'them', 'they', 'their', 'from', 'lean', 'just', 'game', 'games', 'good', 'really', 'should', 'would', 'every', 'turn', 'turns']);
function themeMatches(theme: string, themes: Page['themes']) {
  const words = theme.toLowerCase().split(/[^a-z0-9+]+/).filter((w) => w.length > 3 && !STOP.has(w));
  return themes.filter((t) => words.some((w) => t.label.toLowerCase().includes(w) || t.slug.includes(w))).slice(0, 2);
}

export const edhrecSource: CardSource = {
  id: 'edhrec',
  label: 'EDHREC',
  async gather(ctx: SourceContext) {
    const slug = edhrecSlug(ctx.deck.commanders);
    // Pauper Commander: PDHREC first (same signals, so everything downstream reads it like EDHREC).
    // Without it, EDHREC's page still helps for legendary uncommons; the scorer keeps only the commons.
    const pdh = isPauper(ctx.deck) ? await loadPdhrec(slug, ctx.settings.corsProxy || tuning.network.corsProxy) : null;
    const main = pdh || await loadPage(slug);
    if (!main) return [];
    const site = pdh ? 'PDHREC' : 'EDHREC';
    const out = new Map<string, Candidate>();
    for (const c of main.cards) {
      out.set(c.name, {
        name: c.name,
        signals: { 'edhrec.synergy': c.synergy, 'edhrec.inclusion': c.inclusion },
        reasons: [`In ${Math.round(c.inclusion * 100)}% of ${site} decks${c.synergy > 0.1 ? `, +${Math.round(c.synergy * 100)}% synergy` : ''}`],
      });
    }
    if (pdh) return [...out.values()]; // EDHREC's theme and budget pages are for regular Commander
    const themeText = [ctx.deck.theme, ctx.deck.vision?.goal].filter(Boolean).join(' ');
    if (themeText) {
      for (const t of themeMatches(themeText, main.themes)) {
        const page = await loadPage(`${slug}/${t.slug}`).catch(() => null);
        for (const c of page?.cards || []) {
          const cand = out.get(c.name) || { name: c.name, signals: {}, reasons: [] };
          cand.signals['edhrec.theme'] = Math.max(cand.signals['edhrec.theme'] || 0, c.inclusion);
          cand.signals['edhrec.synergy'] ??= c.synergy;
          cand.reasons.push(`Popular in ${t.label} builds`);
          out.set(c.name, cand);
        }
      }
    }
    if (ctx.deck.budgetCard || ctx.deck.budgetDeck) {
      const page = await loadPage(`${slug}/budget`).catch(() => null);
      for (const c of page?.cards || []) {
        const cand = out.get(c.name) || { name: c.name, signals: { 'edhrec.inclusion': c.inclusion }, reasons: [] };
        cand.signals['edhrec.budget'] = 1;
        cand.reasons.push('On the EDHREC budget list');
        out.set(c.name, cand);
      }
    }
    return [...out.values()];
  },
};
