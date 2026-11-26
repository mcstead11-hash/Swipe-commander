import type { CardSource, Candidate, SourceContext } from './types';
import { getJson } from '../data/http';
import { kvGet, kvSet } from '../data/cache';

/** EDHREC commander pages: synergy and inclusion rate, plus theme and budget pages. */

const BASE = 'https://json.edhrec.com/pages/commanders/';

export function edhrecSlug(names: string[]): string {
  const s = (n: string) =>
    n.split(' // ')[0].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-');
  return names.map(s).sort().join('-');
}

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Page { cards: { name: string; synergy: number; inclusion: number }[]; themes: { label: string; slug: string }[] }

async function loadPage(path: string): Promise<Page | null> {
  const key = 'edhrec:' + path;
  const hit = await kvGet<{ at: number; page: Page }>('meta', key);
  if (hit && hit.page.cards.length && Date.now() - hit.at < 3 * 86400e3) return hit.page; // an empty page (old wrong partner order) is fetched again
  let json = await getJson<any>(BASE + path + '.json');
  // Partner and background pages live under one name order; the other order answers with an empty page and a redirect.
  const redirect = typeof json?.redirect === 'string' ? json.redirect.replace(/^\/?commanders\//, '').replace(/^\//, '') : '';
  if (redirect && redirect !== path) json = await getJson<any>(BASE + redirect + '.json');
  if (!json) return null;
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
  const page = { cards, themes };
  await kvSet('meta', key, { at: Date.now(), page });
  return page;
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
    const main = await loadPage(slug);
    if (!main) return [];
    const out = new Map<string, Candidate>();
    for (const c of main.cards) {
      out.set(c.name, {
        name: c.name,
        signals: { 'edhrec.synergy': c.synergy, 'edhrec.inclusion': c.inclusion },
        reasons: [`In ${Math.round(c.inclusion * 100)}% of EDHREC decks${c.synergy > 0.1 ? `, +${Math.round(c.synergy * 100)}% synergy` : ''}`],
      });
    }
    const themeText = [ctx.deck.theme, ctx.deck.vision?.goal].filter(Boolean).join(' ');
    if (themeText) {
      for (const t of themeMatches(themeText, main.themes)) {
        const page = await loadPage(`${slug}/${t.slug}`);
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
      const page = await loadPage(`${slug}/budget`);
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
