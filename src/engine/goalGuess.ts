import { tuning } from '../config/tuning';
import { THEMES } from '../config/themes';
import { scryfallFetch } from '../data/http';
import { kvGet, kvSet } from '../data/cache';
import { textQuery } from './goalBodies';
import { allOtags, countersUnsure, learnOtags, phraseRead, setAllOtags } from './goal';

/**
 * "Did you mean?" for parts of a goal the word lists don't know (Matt 2026-12-26). Where it looks:
 * our own theme names and tags for a word with the same root, then Scryfall: a tag with that name, or failing that,
 * cards whose rules text says the word (written into the goal in quotes). Nothing is applied until it's tapped; a tap
 * writes the words into the goal, so the text always says what the deck is after.
 */
export interface Guess { from: string; say: string; label: string; otag?: string }

const title = (s: string) => s.replace(/-/g, ' ').replace(/(^|\s)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
const root = (w: string) => w.replace(/(?:ations?|ings?|ers?|ed|es|e|s|y)$/, '');

let vocab: { say: string; label: string; roots: string[] }[] | null = null;
const words = () => (vocab ??= [
  ...THEMES.filter((t) => !t.broad).map((t) => ({ say: t.label, label: t.label })),
  ...tuning.steering.otags.map((t) => ({ say: t.replace(/-/g, ' '), label: title(t) })),
].map((x) => ({ ...x, roots: x.say.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4).map(root) })));

/** Themes and tags sharing a word's root ("flickery", "sacrificial"). Only ones the goal box then really reads. */
function nearby(phrase: string): Guess[] {
  const out: Guess[] = [];
  for (const w of phrase.split(/[^a-z]+/)) {
    const r = root(w);
    if (r.length < 4) continue;
    for (const v of words()) {
      if (!v.roots.some((x) => x.length >= 4 && (x.startsWith(r) || (r.startsWith(x) && r.length - x.length <= 3)))) continue;
      if (out.some((g) => g.label === v.label) || !phraseRead(v.say).steps.length) continue;
      out.push({ from: phrase, say: v.say, label: v.label });
    }
  }
  return out;
}

const singular = (w: string) => (w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
/** Tag names worth asking Scryfall about, likeliest first and every word early: "daring crimes" -> daring-crimes, daring, crimes, synergy-daring, synergy-crime... */
export function tagNames(phrase: string): string[] {
  const ws = phrase.split(/[^a-z]+/).filter(Boolean);
  const forms = ws.filter((w) => w.length >= 4).map((w) => [singular(w), `synergy-${singular(w)}`, w, `${singular(w)}s`, `${singular(w)}-matters`]);
  const out = ws.length > 1 ? [ws.join('-')] : [];
  for (let i = 0; i < 5; i++) for (const f of forms) out.push(f[i]);
  return [...new Set(out)];
}

let tagList: Promise<boolean> | null = null;
/** Scryfall's full list of card tags, once per visit. Without it (dev, offline) names are guessed one at a time. */
export function loadAllOtags(): Promise<boolean> {
  return (tagList ??= fetch('otags.json').then((r) => r.json()).then((x: unknown) => {
    if (!Array.isArray(x) || !x.length) return false;
    setAllOtags(x.filter((t): t is string => typeof t === 'string'));
    return true;
  }).catch(() => { tagList = null; return false; }));
}

const SIDE = /^(?:synergy|typal|tribal|gives|gains)-|-matters?$/;
/** Real tags that share the phrase's words, closest first: most of its words, then the fewest other words. */
export function tagsLike(phrase: string, tags: Iterable<string> = allOtags()): string[] {
  const rs = [...new Set(phrase.split(/[^a-z]+/).filter((w) => w.length >= 4).map(root))].filter((r) => r.length >= 3);
  const found: { tag: string; n: number; extra: number }[] = [];
  if (rs.length) for (const tag of tags) {
    if (tag.startsWith('hate-')) continue; // stops the thing, the opposite of wanting it
    const parts = tag.replace(SIDE, '').split('-').map(root);
    const n = rs.filter((r) => parts.includes(r)).length;
    if (n) found.push({ tag, n, extra: parts.length - n });
  }
  // typal-outlaw and tribal-outlaw are one tag under two names.
  const once = new Set<string>();
  return found.sort((a, b) => b.n - a.n || a.extra - b.extra || a.tag.length - b.tag.length).map((x) => x.tag)
    .filter((t) => { const k = t.replace(/^typal-/, 'tribal-'); return !once.has(k) && !!once.add(k); });
}

const asked = new Map<string, Promise<number>>();
/** How many Commander cards a search finds; 0 for a tag that doesn't exist. */
function searchSize(q: string): Promise<number> {
  let p = asked.get(q);
  if (!p) asked.set(q, (p = (async () => {
    const key = 'goal-size:' + q;
    const hit = await kvGet<{ at: number; n: number }>('meta', key);
    if (hit && Date.now() - hit.at < tuning.goal.guess.keepDays * 86400e3) return hit.n;
    const res = await scryfallFetch(`https://api.scryfall.com/cards/search?q=${encodeURIComponent(`${q} f:commander`)}`, undefined, { urgent: true }); // ahead of the deck's own loading: someone is looking at the box
    // An unknown tag is either "nothing found", a refused search, or ignored with a warning (which would match every card).
    if (!res.ok && res.status !== 404 && res.status !== 400) throw new Error('no answer');
    const json = res.ok ? await res.json() as { total_cards?: number; warnings?: string[] } : {};
    const n = json.warnings?.length ? 0 : json.total_cards ?? 0;
    await kvSet('meta', key, { at: Date.now(), n });
    return n;
  })()));
  p.catch(() => asked.delete(q)); // no answer: ask again another time
  return p;
}

const LEARNED = 'goal-otags';
/** Tags found on earlier visits, so a goal that names one still reads it. */
export async function loadLearnedOtags(): Promise<boolean> {
  return learnOtags((await kvGet<string[]>('meta', LEARNED)) || []);
}
/** Taking a suggestion: its tag becomes a word the goal box knows. */
export async function takeGuess(g: Guess): Promise<void> {
  if (!g.otag) return;
  learnOtags([g.otag]);
  const have = (await kvGet<string[]>('meta', LEARNED)) || [];
  if (!have.includes(g.otag)) await kvSet('meta', LEARNED, [...have, g.otag]);
}

/** Suggestions from our own lists, right away. */
export function quickGuesses(goal: string, unread: string[], commanders: string[] = []): Guess[] {
  const c = countersUnsure(goal, commanders);
  return [...(c ? [{ from: c, say: 'counterspells', label: 'Counterspells' }] : []), ...unread.flatMap((p) => nearby(p).slice(0, 2))].slice(0, tuning.goal.guess.shown);
}

/** Cards whose text says the phrase, or one of its words: 'seismic crimes' -> 'seismic crime', then 'seismic', 'crime'. */
async function textGuess(phrase: string): Promise<Guess | null> {
  const G = tuning.goal.guess;
  const ws = phrase.split(/[^a-z]+/).filter(Boolean);
  const tries = [...new Set([ws.map((w, i) => (i === ws.length - 1 ? singular(w) : w)).join(' '), ...ws.filter((w) => w.length >= 4).map(singular)])].slice(0, 3);
  const sizes = await Promise.all(tries.map((x) => searchSize(textQuery('text:' + x)).catch(() => 0)));
  const i = sizes.findIndex((n) => n >= G.minCards && n <= G.maxTextCards);
  return i < 0 ? null : { from: phrase, say: `"${tries[i]}"`, label: `Cards That Say "${tries[i]}"` };
}

/** Suggestions from Scryfall for the parts the quick ones didn't cover: a tag first, else the cards' own text. Never throws. */
export async function liveGuesses(unread: string[]): Promise<Guess[]> {
  const parts = unread.slice(0, tuning.goal.guess.shown);
  const [tags, texts] = await Promise.all([tagGuesses(parts), Promise.all(parts.map(textGuess))]);
  return parts.flatMap((p, i) => { const t = tags.filter((g) => g.from === p); return t.length ? t : texts[i] ?? []; });
}

/** The tag half of it. */
export async function tagGuesses(unread: string[]): Promise<Guess[]> {
  const G = tuning.goal.guess;
  const real = allOtags().size > 0; // names off the real list only need their size checked, and may offer a choice
  const names = unread.map((p) => (real ? tagsLike(p) : tagNames(p)));
  const each = real ? G.perWord : 1;
  const out: Guess[] = [];
  let left = G.lookups;
  // Turn by turn over the parts, so one long part doesn't use up every lookup.
  for (let i = 0; names.some((n) => i < n.length); i++) {
    for (const [k, p] of unread.entries()) {
      const tag = names[k][i];
      if (!tag || out.filter((g) => g.from === p).length >= each) continue;
      if (left-- <= 0) return out;
      try {
        if ((await searchSize('otag:' + tag)) >= G.minCards) out.push({ from: p, say: tag.replace(/-/g, ' '), label: title(tag.replace(/^synergy-/, '')), otag: tag });
      } catch { return out; }
    }
  }
  return out;
}

/** The goal with a suggestion taken: it replaces the words it stands for, or goes on the end when they can't be found. */
export function applyGuess(goal: string, g: Guess): string {
  const re = new RegExp('\\b' + g.from.split(/[^a-z]+/).filter(Boolean).join("[^a-z0-9]+") + '\\b', 'i');
  return re.test(goal) ? goal.replace(re, g.say) : `${goal.replace(/[\s,]+$/, '')}, ${g.say}`;
}
