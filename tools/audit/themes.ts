/**
 * Theme audit (runs in a browser that can reach Scryfall, e.g. a tab on api.scryfall.com):
 * pulls the top commander cards by EDHREC rank plus which of them carry each
 * taxonomy otag, then reports every card's themes so the taxonomy rules can be
 * checked against real cards. Build: npx vite build -c tools/audit/vite.config.ts
 */
import { trimCard, seedCards } from '../../src/data/cards';
import { addCardOtags } from '../../src/engine/roles';
import { themeScores, definingThemes, themeOtags } from '../../src/engine/themes';
import { THEMES } from '../../src/config/themes';
import type { Card } from '../../src/data/types';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function get(url: string) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url);
    if (r.status === 429) { await sleep(1000); continue; }
    return r.json();
  }
  throw new Error('rate limited');
}

export interface AuditData { cards: Card[]; tags: Record<string, string[]>; missing: string[]; cutoff: number }

/** Top `pages` pages of f:commander by EDHREC rank, and each taxonomy otag's members among them. */
export async function collect(pages = 15, log: (s: string) => void = () => {}): Promise<AuditData> {
  const cards: Card[] = [];
  for (let p = 1; p <= pages; p++) {
    const j = await get(`https://api.scryfall.com/cards/search?q=${encodeURIComponent('f:commander')}&order=edhrec&page=${p}`);
    cards.push(...j.data.map(trimCard));
    await sleep(110);
  }
  const cutoff = Math.max(...cards.map((c) => c.edhrecRank ?? 0));
  const tags: Record<string, string[]> = {};
  const missing: string[] = [];
  for (const t of themeOtags()) {
    const names: string[] = [];
    for (let p = 1; p <= 8; p++) {
      const j = await get(`https://api.scryfall.com/cards/search?q=${encodeURIComponent(`otag:${t} f:commander`)}&order=edhrec&page=${p}`);
      await sleep(110);
      if (j.object === 'error') { missing.push(t); break; }
      let past = false;
      for (const c of j.data) { if ((c.edhrec_rank ?? 1e9) > cutoff) { past = true; break; } names.push(c.name); }
      if (past || !j.has_more) break;
    }
    tags[t] = names;
    log(t + ' ' + names.length);
  }
  return { cards, tags, missing, cutoff };
}

export function load(d: AuditData) {
  seedCards(d.cards);
  for (const [t, names] of Object.entries(d.tags)) for (const n of names) addCardOtags(n, [t]);
}

const short = (c: Card) => c.name.split(' // ')[0];
/** One line per card: rank, name, defining themes (score and what earned each). */
export function lines(d: AuditData, from = 0, to = 100, all = false): string {
  return d.cards.filter((c) => !c.isLand).slice(from, to).map((c) => {
    const s = themeScores(c);
    const def = new Set(definingThemes(c));
    const shown = (all ? s : s.filter((x) => def.has(x.key))).map((x) => `${x.key}${def.has(x.key) ? '' : '?'}(${x.score.toFixed(1)}:${x.why.join('+')})`);
    return `${c.edhrecRank} ${short(c)}: ${shown.join(', ') || '-'}`;
  }).join('\n');
}

/** Per theme: how many cards have it (and as a defining theme), with a sample. */
export function summary(d: AuditData, sample = 6, seed = 1): string {
  const spells = d.cards.filter((c) => !c.isLand);
  let r = seed;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const out: string[] = [];
  const none = spells.filter((c) => !themeScores(c).length).length;
  out.push(`${spells.length} nonland cards, ${none} with no theme. Missing otags: ${d.missing.join(', ') || 'none'}`);
  for (const t of THEMES) {
    const has = spells.filter((c) => themeScores(c).some((x) => x.key === t.key));
    const def = has.filter((c) => definingThemes(c).includes(t.key));
    const pick = [...def].sort(() => rnd() - 0.5).slice(0, sample).map(short);
    out.push(`${t.key} ${has.length}/${def.length}: ${pick.join('; ')}`);
  }
  return out.join('\n');
}

/** Cards with a theme, for spot-checking one rule. */
export function members(d: AuditData, key: string, defining = true, n = 40, skip = 0): string {
  return d.cards.filter((c) => !c.isLand && (defining ? definingThemes(c) : themeScores(c).map((x) => x.key)).includes(key))
    .slice(skip, skip + n).map((c) => `${short(c)} [${themeScores(c).find((x) => x.key === key)!.why.join('+')}]`).join('; ');
}

export const find = (d: AuditData, name: string) => d.cards.find((c) => c.name.toLowerCase().startsWith(name.toLowerCase()));
