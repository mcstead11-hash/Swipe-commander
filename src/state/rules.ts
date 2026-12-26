import { create } from 'zustand';
import { tuning } from '../config/tuning';
import type { Card, CardRule, Settings } from '../data/types';
import { fold, frontFace, nameQuery, getCards, norm, refreshLowPrices, searchChecked, syntaxSearch } from '../data/cards';
import { kvGet, kvSet } from '../data/cache';
import { scryfallFetch } from '../data/http';
import { currency } from '../engine/budget';
import { TRIBE_TYPES } from '../config/themes';
import { covers, hasRuleList, listsOf, parseRule, previewQuery, ruleKey, setRuleList, setRules, type ParsedRule, type RuleLookups } from '../engine/rules';
import { useStore } from './store';

/**
 * The Scryfall side of your own rules (engine/rules.ts): looks up the names in a rule, previews its cards,
 * and keeps the card lists its searches need ('meta' rulelist:<search>, names only, refreshed weekly).
 * The rules themselves live in settings and sync; the lists are per device.
 */
const API = 'https://api.scryfall.com';
const SCOPE = 'f:commander -t:basic';
const KEY = (q: string) => 'rulelist:' + q;

const lookups: RuleLookups = {
  async names(phrases) {
    const out = new Map<string, string>();
    if (!phrases.length) return out;
    const db = await getCards(phrases);
    for (const p of phrases) {
      const c = db.get(norm(p));
      if (c && [c.name, frontFace(c.name)].some((n) => fold(n) === fold(p))) out.set(p, c.name);
    }
    return out;
  },
  async isType(word) {
    if (!/^[a-z][a-z'-]+$/i.test(word)) return false;
    const { cards, ok } = await searchChecked(`t:${word} ${SCOPE}`, 1);
    if (!ok && !cards.length) throw new Error('Scryfall unreachable'); // "not a type" can't be trusted offline
    const re = new RegExp(`\\b${word}\\b`, 'i'); // Scryfall also matches parts of words ("art" finds Artifact)
    return cards.some((c) => re.test(c.typeLine));
  },
  decks: () => useStore.getState().decks,
  async commanders(phrase) {
    const want = fold(phrase);
    if (want.length < 3) return [];
    const { cards, ok } = await searchChecked(`is:commander f:commander ${nameQuery(phrase)}`, 1);
    if (!ok && !cards.length) throw new Error('Scryfall unreachable');
    return cards.map((c) => c.name).filter((n) => `${fold(n)} `.startsWith(want + ' '));
  },
  async fuzzy(phrase) {
    if (phrase.length < 4) return undefined;
    try {
      const res = await scryfallFetch(`${API}/cards/named?fuzzy=${encodeURIComponent(phrase)}`);
      return res.ok ? ((await res.json()) as { name?: string }).name : undefined;
    } catch { return undefined; }
  },
};
/** Reads an example without Scryfall, to tell whether you already have it. */
const offline: RuleLookups = { names: async () => new Map(), isType: async (w) => TRIBE_TYPES.includes(w.toLowerCase()), fuzzy: async () => undefined };
export const exampleKey = async (text: string): Promise<string> => { const r = (await parseRule(text, offline)).readings[0]; return r ? ruleKey(r.rule) : ''; };
export const readRule = (text: string): Promise<ParsedRule> => parseRule(text, lookups);

export interface RulePreview { total?: number; cards: Card[]; error?: string }
/** A look at the cards a rule covers before it's saved. `total` is left out when it can only be told card by card (prices, your collection). */
export async function previewRule(rule: Pick<CardRule, 'any' | 'except' | 'mode'>): Promise<RulePreview> {
  const { q, exact } = previewQuery(rule);
  if (!q) return { cards: [] };
  const r = await syntaxSearch(q, SCOPE);
  if (r.error) return { cards: [], error: r.error };
  // Scryfall skips words it doesn't know and answers with everything else, so a warning means the count is wrong.
  if (r.warning) return { cards: [], error: 'Scryfall couldn\'t read that one.' };
  if (exact) return { total: r.total, cards: r.cards.slice(0, tuning.rules.preview) };
  // Scryfall's price search matches any printing; the app goes by the cheapest one, so check those here.
  const top = r.cards.slice(0, 75);
  await refreshLowPrices(top.map((c) => c.name), currency());
  const db = await getCards(top.map((c) => c.name));
  const as = { ...rule, mode: 'hide' as const, any: rule.any.map((p) => ({ conds: p.conds.filter((c) => c.k !== 'q') })), except: undefined };
  return { cards: top.map((c) => db.get(norm(c.name)) || c).filter((c) => covers(c, as)).slice(0, tuning.rules.preview) };
}

interface ListState { state: 'loading' | 'failed'; done?: number; total?: number }
/** Lists being fetched (or that failed), for the rules screen. */
export const useRuleLists = create<{ lists: Record<string, ListState> }>(() => ({ lists: {} }));
const note = (q: string, s?: ListState) => useRuleLists.setState(({ lists: { [q]: _old, ...rest } }) => ({ lists: s ? { ...rest, [q]: s } : rest }));

const running = new Map<string, Promise<void>>();
function ensureList(q: string): Promise<void> {
  const prior = running.get(q);
  if (prior) return prior;
  const p = loadList(q).catch(() => { if (!hasRuleList(q)) note(q, { state: 'failed' }); }).finally(() => running.delete(q));
  running.set(q, p);
  return p;
}

const put = (q: string, names: string[]) => {
  setRuleList(q, names);
  note(q);
  useStore.setState((s) => ({ poolVersion: s.poolVersion + 1 })); // feeds re-check their cards
};

async function loadList(q: string) {
  const saved = await kvGet<{ at: number; names: string[] }>('meta', KEY(q));
  if (saved) {
    if (!hasRuleList(q)) put(q, saved.names);
    if (Date.now() - saved.at < tuning.rules.refreshDays * 86400e3) return;
  } else note(q, { state: 'loading' });
  const names: string[] = [];
  let url: string | null = `${API}/cards/search?order=name&q=${encodeURIComponent(`(${q}) ${SCOPE}`)}`;
  while (url) {
    const res: Response = await scryfallFetch(url, undefined, { background: true });
    if (res.status === 404) break; // no cards match
    if (!res.ok) throw new Error(`rule list ${res.status}`);
    const json = (await res.json()) as { data?: { name: string }[]; has_more?: boolean; next_page?: string; total_cards?: number; warnings?: string[] };
    if (json.warnings?.length) throw new Error('rule list: search not understood');
    names.push(...(json.data || []).map((c) => c.name));
    if (!saved) note(q, { state: 'loading', done: names.length, total: json.total_cards });
    url = json.has_more && names.length < tuning.rules.maxCards ? json.next_page ?? null : null;
  }
  await kvSet('meta', KEY(q), { at: Date.now(), names });
  put(q, names);
}

/** Load the card lists the rules need (again, after a failure). */
export const loadRuleLists = (rules: CardRule[] | undefined) => { for (const q of listsOf((rules || []).filter((r) => !r.off))) if (!hasRuleList(q)) void ensureList(q); };

let seen: { rules?: Settings['rules']; collection?: string[] } = {};
/** Rules follow settings everywhere, including ones that arrive from another device. */
function follow(settings: Settings) {
  if (settings.rules === seen.rules && settings.collection === seen.collection) return;
  const changed = settings.rules !== seen.rules;
  seen = { rules: settings.rules, collection: settings.collection };
  setRules(settings.rules, settings.collection);
  if (changed) for (const q of listsOf((settings.rules || []).filter((r) => !r.off))) void ensureList(q);
}
let started = false;
export function startRules() {
  if (started) return;
  started = true;
  follow(useStore.getState().settings);
  useStore.subscribe((s) => follow(s.settings));
}
