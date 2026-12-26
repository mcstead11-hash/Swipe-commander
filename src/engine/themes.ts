import { THEMES, themeTuning as T, type ThemeDef } from '../config/themes';
import type { Card } from '../data/types';
import { tuning } from '../config/tuning';
import { caringText, otagsOf, spellText, cardStamp } from './roles';

/**
 * Card themes from the curated taxonomy (src/config/themes.ts). Every place
 * that shows a theme (signpost labels, theme chips, "You keep picking X",
 * Stats, Challenge) goes through here, so a card is only ever called
 * something on that list.
 */

interface Compiled { def: ThemeDef; text: RegExp[]; not: RegExp[]; repeat: RegExp[]; types?: RegExp; typeIf?: RegExp; cost?: RegExp; otags: Set<string>; weak: Set<string>; kws: Set<string> }
const compiled: Compiled[] = THEMES.map((def) => ({
  def,
  text: (def.text || []).map((p) => new RegExp(p, 'im')),
  not: (def.not || []).map((p) => new RegExp(p, 'im')),
  repeat: (def.repeat || []).map((p) => new RegExp(p, 'i')),
  types: def.types ? new RegExp(def.types, 'i') : undefined,
  cost: def.cost ? new RegExp(def.cost, 'i') : undefined,
  typeIf: def.typeIf ? new RegExp(def.typeIf, 'im') : undefined,
  otags: new Set(def.otags || []),
  weak: new Set(def.weakOtags || []),
  kws: new Set((def.keywords || []).map((k) => k.toLowerCase())),
}));
const byKey = new Map(THEMES.map((d) => [d.key, d]));
const byOtag = new Map<string, string>();
const byKeyword = new Map<string, string>();
const strongOtags = new Set<string>();
for (const c of compiled) for (const t of c.otags) strongOtags.add(t);
for (const c of compiled) {
  for (const t of [...c.otags, ...c.weak]) if (!byOtag.has(t)) byOtag.set(t, c.def.key);
  for (const k of c.kws) if (!byKeyword.has(k)) byKeyword.set(k, c.def.key);
}

/** Singular, lowercase form of a chip word, so "Auras" and "Aura" (or "Tokens Matter" and "Token") read as one. */
export const chipWord = (w: string) => w.toLowerCase().trim().replace(/s matter$/, '').replace(/ matters?$/, '').replace(/s$/, '');
const byWord = new Map<string, string>();
for (const d of THEMES) for (const w of [d.key, d.label]) { const k = chipWord(w); if (!byWord.has(k)) byWord.set(k, d.key); }
/** The curated theme a plain chip word names, if any ("aura" is the Auras theme). */
export const themeOfWord = (w: string) => byWord.get(chipWord(w));

export const themeDef = (key: string) => byKey.get(key);
export const isThemeKey = (key: string) => byKey.has(key);
/** A theme that labels a card but isn't a deck direction on its own (Creature Spells). */
export const isBroadTheme = (key: string) => !!byKey.get(key)?.broad;
export const themeLabel = (key: string) => byKey.get(key)?.label ?? key;
/** A broad Scryfall tag that only hints at a theme (death-trigger: "when this dies" isn't Aristocrats). */
export const isWeakOtag = (tag: string) => byOtag.has(tag) && !strongOtags.has(tag);
/** Every Scryfall tag the taxonomy reads, so the pool gets tagged with them. */
export const themeOtags = (): string[] => [...byOtag.keys()];

/** The theme a feature stands for: theme:tokens, otag:synergy-token and kw:populate are all Tokens. */
export function themeOfFeature(f: string): string | undefined {
  const i = f.indexOf(':');
  const kind = f.slice(0, i), v = f.slice(i + 1);
  if (kind === 'theme') return byKey.has(v) ? v : undefined;
  if (f === 'body:big') return 'big-creatures'; // engine/goalBodies.ts: big by size, not by its text
  if (kind === 'otag') return byOtag.get(v);
  if (kind === 'kw') return byKeyword.get(v);
  return undefined;
}

/** The card's rules text that can say what it's about (no reminder text, no passing mentions, no land face of an MDFC). */
const themeText = (card: Card) => caringText(withoutUltimates(spellText(card)));
/** A planeswalker's ultimate (−6 or more) isn't what the card is about (Vraska's poison −9). */
const withoutUltimates = (t: string) => t.split('\n').filter((l) => {
  const m = /^[−-](\d+):/.exec(l.trim());
  return !(m && Number(m[1]) >= tuning.bracketMld.ignoreUltimatesFrom);
}).join('\n');

/** A line that happens again and again: a trigger or an activated ability. */
const REPEATS = /\bwhenever\b|\bat the beginning of\b|^[^"]*:/i;

export interface ThemeScore { key: string; score: number; raw: number; why: string[] }

const cache = new WeakMap<Card, { v: number; all: ThemeScore[]; s: ThemeScore[] }>();
function cachedScores(card: Card) {
  const v = cardStamp(card);
  const hit = cache.get(card);
  if (hit && hit.v === v) return hit;
  const all = compute(card);
  const e = { v, all, s: all.filter((t) => t.raw >= T.min) };
  cache.set(card, e);
  return e;
}
const allScores = (card: Card) => cachedScores(card).all;
/** Every theme the card qualifies for, strongest first, with what earned it. */
export const themeScores = (card: Card): ThemeScore[] => cachedScores(card).s;

function compute(card: Card, landsToo = false): ThemeScore[] {
  if (card.isLand && !landsToo) return [];
  const text = themeText(card);
  const tags = new Set(otagsOf(card));
  const kws = new Set(card.keywords.map((k) => k.toLowerCase()));
  const frontTypes = card.isMdfcLand ? card.typeLine.split(' // ')[0] : card.typeLine;
  const out: ThemeScore[] = [];
  compiled.forEach((c, order) => {
    const costHit = !!c.cost && c.cost.test(card.manaCost.split(' // ')[0]);
    if (c.def.needsCost && !costHit) return;
    let score = 0;
    const why: string[] = [];
    const tag = [...c.otags].find((t) => tags.has(t));
    if (tag) { score += T.otag; why.push('otag:' + tag); }
    else { const w = [...c.weak].find((t) => tags.has(t)); if (w) { score += T.weakOtag; why.push('otag:' + w); } }
    const kw = [...c.kws].find((k) => kws.has(k));
    if (kw) { score += T.keyword; why.push('kw:' + kw); }
    if (!c.not.some((re) => re.test(text))) {
      const hits = c.text.filter((re) => re.test(text)).length;
      const lines = text.split('\n');
      const rep = c.repeat.filter((re) => lines.some((l) => re.test(l) && REPEATS.test(l))).length;
      const once = !hits && !rep && c.repeat.some((re) => re.test(text));
      if (hits + rep) { score += T.text + (hits + rep > 1 ? T.textMore : 0); why.push('text'); }
      else if (once) { score += T.weakText; why.push('once'); }
    }
    if (c.types && c.types.test(frontTypes) && (!c.typeIf || c.typeIf.test(text))) { score += T.type; why.push('type'); }
    if (costHit) { score += T.cost; why.push('cost'); }
    if (score > 0) out.push({ key: c.def.key, score: score - order * 1e-4, raw: score, why });
  });
  return out.sort((a, b) => b.score - a.score);
}

/**
 * A land's themes (lands are left out of themeScores so they never define a deck's themes). Used only to tell
 * whether a land belongs to themes the deck already has, such as a landfall land in a landfall deck.
 */
export const landThemes = (card: Card): string[] => card.isLand ? compute(card, true).filter((t) => t.raw >= T.min).map((t) => t.key) : [];

/** Every theme the card has any hint of, even below the bar (a label of last resort). */
export const weakThemeScores = (card: Card): ThemeScore[] => allScores(card);

/** Keys of every theme the card has (all of them steer). */
export const themesOf = (card: Card): string[] => themeScores(card).map((t) => t.key);

/** The card's 2-3 most defining themes: a third only when it's nearly as strong as the top one. */
export function definingThemes(card: Card, n = T.shown): string[] {
  const s = themeScores(card);
  const top = s[0]?.score || 0;
  return s.filter((t, i) => i < 2 || t.score >= top * T.thirdAt).slice(0, n).map((t) => t.key);
}

/**
 * Does this card really have what the feature stands for? A broad Scryfall tag (death-trigger, self-mill)
 * only stands for its theme when the card has that theme: death-trigger is on every "when this dies"
 * card and on Aetherworks Marvel, and none of those are Aristocrats.
 */
export function backsFeature(card: Card, f: string): boolean {
  if (!f.startsWith('otag:') || !isWeakOtag(f.slice(5))) return true;
  return themesOf(card).includes(themeOfFeature(f)!);
}
