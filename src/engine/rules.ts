import { RULE_GROUPS, RULE_HINTS, RULE_KEYWORDS } from '../config/rules';
import { tuning } from '../config/tuning';
import type { Card, CardRule, Currency, Deck, RuleCond, RuleMode, RulePart } from '../data/types';
import { isBasic, norm } from '../data/cards';
import { currency, priceOf, symbol } from './budget';
import { landEntry } from './tapped';
import { inDecks, readDecks, takeDecks, type DeckLookups } from './ruleDecks';
import { COLOR_WORDS, PHRASES, THEME_ALIASES, singular, themeRe } from './freeSwipe';

/**
 * Your own rules (Matt 2026-12-25): plain words in Profile > My Rules that apply to every deck, like "never show
 * original dual lands". Rule-based, no AI: this file turns the words into card tests and applies them; the
 * Scryfall lookups (card names, previews, saved card lists) are in state/rules.ts.
 *
 * Never Show and Only Show keep cards out of everything the app suggests or adds by itself; Show Less and Show
 * More only move them. Search, imports and your own packages always work.
 */

/* ---------- reading the words ---------- */

export interface Reading { label: string; rule: Pick<CardRule, 'mode' | 'any' | 'except' | 'decks'> }
export interface ParsedRule {
  text: string;
  mode: RuleMode;
  /** What was understood, most likely first (more than one = ask which). Empty when something wasn't. */
  readings: Reading[];
  /** Words nothing matched (after card names were tried too). */
  unknown: string[];
  hint?: string;
}

const NUMBER: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const STOP = new Set(('a an the and or of for to in on with that which who i im me my mine please any all every ever card cards spell spells one ones thing things stuff type types kind kinds effect effects based ' +
  'is are be it its they them their have has having give gives giving let lets make makes making do does get gets anything something from as cost costs costing worth priced at all by take takes taking').split(' '));
const TYPES = ['legendary', 'artifact', 'creature', 'enchantment', 'instant', 'planeswalker', 'land', 'equipment', 'aura', 'vehicle', 'saga', 'battle', 'snow', 'background', 'shrine', 'sorcery'];
const PLURAL: Record<string, string> = { sorceries: 'sorcery', equipments: 'equipment', legendaries: 'legendary' };
const RARITY: Record<string, string> = { common: 'common', uncommon: 'uncommon', rare: 'rare', mythic: 'mythic' };
const COLOR_NAME: Record<string, string> = { w: 'white', u: 'blue', b: 'black', r: 'red', g: 'green', c: 'colorless', m: 'multicolor' };

/** Scryfall search as typed ("is:dual", "t:creature mv>=6"). Plain "or" isn't syntax here. */
const SYNTAX = /(?:^|[\s(-])(?:t|type|o|oracle|is|not|otag|function|kw|keyword|c|color|id|identity|mv|cmc|m|mana|r|rarity|e|s|set|a|artist|usd|eur|pow|power|tou|toughness|year|date|name|ft|produces)(?::|<=|>=|!=|=|<|>)\S/i;

const clean = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();
const lower = (s: string) => clean(s).toLowerCase().replace(/'/g, '');

const STARTS = "(?:i |we )?(?:never|dont|don't|do not|no|stop|hide|avoid|only(?! (?:in|for|inside|if|when|with|at)\\b)|show|less|more|fewer|prefer|favor)\\b";
/** Several rules in one go ("No tutors. Show more Dragons", "no stax but more goblins"). */
export function splitRules(text: string): string[] {
  return clean(text.replace(/\n+/g, ' ; ')).split(new RegExp(`\\s*;\\s*|\\.\\s+(?=${STARTS}|(?:in|for) (?:my|any|all) )|,?\\s+(?:but|and)\\s+(?=${STARTS})`, 'i')).map((s) => s.trim().replace(/[.!]+$/, '')).filter(Boolean);
}

const VERBS = '(?:\\s+(?:ever|really|want|wanna|need|to|see(?:ing)?|show(?:ing|n)?|suggest(?:ing)?|recommend(?:ing)?|play(?:ing)?|us(?:e|ing)|add(?:ing)?|includ(?:e|ing)|giv(?:e|ing)|get(?:ting)?|offer(?:ing)?|put(?:ting)?|run(?:ning)?|me|like|any|my|auto|automatically)\\b)*';
const INTENTS: [RegExp, RuleMode][] = [
  [/\b(?:nothing|(?:never|dont|do not|no)\b[a-z ]*?\b(?:anything|cards?)) (?:but|except|other than|besides)\b/, 'only'],
  [new RegExp(`\\b(?:i )?(?:dont|do not|not)?${VERBS}\\s*(?:so|as|too|that) (?:many|much)\\b`), 'less'],
  [new RegExp(`(?:\\b(?:show|see|suggest|use|want|play|give)(?: me)?\\s+)?\\b(?:fewer|less(?: of)?|rarely${VERBS}|go easy on|cut (?:back|down) on|ease up on|tone down|not a (?:big |huge )?fan of)\\b`), 'less'],
  [new RegExp(`\\b(?:i )?(?:really )?(?:(?:im )?(?:sick|tired) of|(?:im )?not interested in|dont|do not|never|no longer|no more|wont|will not|cant stand|cannot stand|hate|dislike|avoid|skip|hide|ban|block|exclude|remove|stop|without|no|zero|not|nothing|leave out|get rid of|keep out|take out|filter out)\\b${VERBS}`), 'hide'],
  [new RegExp(`\\b(?:i )?(?:want (?:to )?)?(?:show|suggest|use|see|play)?(?: me)?\\s*(?:only|just|stick to)\\b${VERBS}`), 'only'],
  [new RegExp(`\\b(?:always${VERBS}|(?:(?:show|see|suggest|use|want|play|give)(?: me)?\\s+)?(?:more|lots of|plenty of|tons of)(?: of)?|prefer|favou?r|prioriti[sz]e|i (?:really )?(?:love|like|enjoy)|lean (?:towards?|into|on)|focus on|show(?: me)?)\\b`), 'more'],
];

const mark = (i: number) => ` \u00a7${i} `;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One phrase ("blue and red instants over 6 mana") read into parts, plus the words nothing matched. */
export function readPhrase(text: string): { parts: RulePart[]; unknown: string[]; also?: { from: string; label: string; cond: RuleCond } } {
  let t = ` ${lower(text).replace(/(\d),(?=\d{3})/g, '$1')} `;
  const conds: RuleCond[] = [];
  let also: { from: string; label: string; cond: RuleCond } | undefined;
  const put = (...cs: RuleCond[]) => cs.map((c) => mark(conds.push(c) - 1)).join('');
  const take = (re: RegExp, make: (m: string[]) => RuleCond | RuleCond[] | undefined) => {
    t = t.replace(new RegExp(re.source, 'g'), (...a) => { const m = a.slice(0, -2).map((x) => x ?? '') as string[]; const c = make(m); return c ? put(...[c].flat()) : m[0]; });
  };

  // Words on the card: 'cards that say "each opponent"'.
  take(/(?:cards? |spells? |ones )?(?:that |which )?(?:say|says|mention|mentions|with the (?:words?|text)|contain|contains|containing|saying|mentioning) "([^"]+)"/, (m) => ({ k: 'text', v: m[1] }));
  // Prices and mana costs. "over $20", "$20 or more", "20 dollars"; "over 6 mana", "mana value 7 or more", "7 drops".
  const cur = (s: string): Currency => (/€|eur/.test(s) ? 'eur' : /\$|dollar|buck|usd/.test(s) ? 'usd' : currency());
  const P = '(?:[$€]\\s*(\\d+(?:\\.\\d+)?)|(\\d+(?:\\.\\d+)?)\\s*(?:dollars?|bucks|usd|euros?|eur|€))';
  const GT = '(?:over|above|more than|greater than|higher than|pricier than|more expensive than|>)', LT = '(?:under|below|less than|lower than|cheaper than|less expensive than|<)';
  const COSTS = '(?:(?:that |which )?(?:costs?|costing|worth|priced(?: at)?) )?';
  const price = (op: '>' | '>=' | '<' | '<=') => (m: string[]): RuleCond => ({ k: 'price', op, n: Number(m[1] || m[2]), cur: cur(m[0]) });
  take(new RegExp(`${COSTS}(?:at least )${P}`), price('>='));
  take(new RegExp(`${COSTS}(?:at most |up to |max(?:imum)?(?: of)? )${P}`), price('<='));
  take(new RegExp(`${COSTS}${GT}\\s*${P}`), price('>'));
  take(new RegExp(`${COSTS}${LT}\\s*${P}`), price('<'));
  take(new RegExp(`${COSTS}${P}\\s*(?:\\+|or (?:more|over|higher|up)|and (?:up|over|above))`), price('>='));
  take(new RegExp(`${COSTS}${P}\\s*(?:or (?:less|under|lower)|and (?:under|below|down))`), price('<='));
  const num = `(\\d+|${Object.keys(NUMBER).join('|')})`;
  const mv = (op: '>' | '>=' | '<' | '<=' | '=') => (m: string[]): RuleCond | undefined => {
    const v = m.slice(1).find((x) => x !== '');
    return v == null ? undefined : { k: 'mv', op, n: NUMBER[v] ?? Number(v) };
  };
  const MV = '(?:mana value|converted mana cost|mana cost|mana|mv|cmc|drops?)';
  const MANY = '(?:\\+|or (?:more|higher|greater|over|up)|and (?:up|higher|above|over))', FEW = '(?:or (?:less|lower|fewer|under)|and (?:under|lower|below|down))';
  take(new RegExp(`${COSTS}(?:(?:with )?(?:a )?${MV} (?:of |is )?)?(?:at least )${num}(?: ${MV})\\b`), mv('>='));
  take(new RegExp(`${COSTS}(?:${GT}\\s*${num}[ -]?${MV}\\b|(?:with )?(?:a )?${MV} (?:of |is )?${GT}\\s*${num}\\b)`), mv('>'));
  take(new RegExp(`${COSTS}(?:${LT}\\s*${num}[ -]?${MV}\\b|(?:with )?(?:a )?${MV} (?:of |is )?${LT}\\s*${num}\\b)`), mv('<'));
  take(new RegExp(`${COSTS}(?:${num}[ -]?${MV}?\\s*${MANY}(?: ${MV})\\b|${num}[ -]?${MV}\\s*${MANY}|(?:with )?(?:a )?${MV} (?:of |is )?${num}\\s*${MANY})`), mv('>='));
  take(new RegExp(`${COSTS}(?:${num}[ -]?${MV}?\\s*${FEW}(?: ${MV})\\b|${num}[ -]?${MV}\\s*${FEW}|(?:with )?(?:a )?${MV} (?:of |is )?${num}\\s*${FEW})`), mv('<='));
  take(new RegExp(`${COSTS}(?:${num}[ -]?${MV}\\b|(?:with )?(?:a )?${MV} (?:of |is )?${num}\\b)`), mv('='));

  take(/(?:cards? |ones )?(?:that |which )?(?:i|we) dont (?:already )?(?:own|have)\b|\bunowned\b|(?:not|arent|isnt) in my collection\b/, () => ({ k: 'owned', not: true }));
  take(/(?:cards? |ones )?(?:that |which )?(?:i|we) (?:already )?(?:own|have)\b|\b(?:from|in) my collection\b|\bowned\b|\bmy collection\b/, () => ({ k: 'owned' }));
  take(/\b(?:released |printed |made |from )?(after|since|before) ((?:19|20)\d\d)\b/, (m) => ({ k: 'q', q: `(year${m[1] === 'before' ? '<' : m[1] === 'since' ? '>=' : '>'}${m[2]} -is:reprint)`, label: `cards first printed ${m[1]} ${m[2]}` }));
  take(/\bgame ?changers?\b/, () => ({ k: 'gc' }));
  take(/\b(?:tapped lands?|lands? (?:that |which )?(?:enters?|comes? in(?:to play)?) tapped|tap ?lands?)\b/, () => ({ k: 'tapped' }));
  for (const g of RULE_GROUPS) {
    const cond = (x: { label: string; q?: string; cards?: string[] }): RuleCond => (x.cards ? { k: 'name', v: x.cards, label: x.label } : { k: 'q', q: x.q!, label: x.label });
    take(g.re, () => { if (g.also) also = { from: g.label, label: g.also.label, cond: cond(g.also) }; return cond(g); });
  }
  // Card abilities, checked on the card. Then the groups and deck themes Free Swipe knows.
  take(new RegExp(`\\b(${RULE_KEYWORDS.join('|')})\\b`), (m) => ({ k: 'kw', v: m[1] }));
  for (const [re, q] of PHRASES) if (!/^(?:mv|kw:)/.test(q)) take(re, (m) => ({ k: 'q', q: /^o:.* o:/.test(q) ? `(${q})` : q, label: m[0] }));
  const themes = (multi: boolean) => { for (const [name, q] of THEME_ALIASES) if (name.includes(' ') === multi) take(themeRe(name), (m) => ({ k: 'q', q, label: m[0] })); };
  themes(true);
  take(new RegExp(`\\bnon[ -]?(${TYPES.join('|')})s?\\b`), (m) => ({ k: 'type', v: m[1], not: true }));
  take(/\bnon[ -]?basic(?: lands?)?\b/, () => ({ k: 'type', v: 'land', label: 'nonbasic lands' }));
  t = t.replace(/\b(\w+)\b/g, (w) => {
    const s = PLURAL[w] || w.replace(/s$/, '');
    if (TYPES.includes(w) || TYPES.includes(s)) return put({ k: 'type', v: TYPES.includes(w) ? w : s });
    if (RARITY[s]) return put({ k: 'rarity', v: RARITY[s] });
    if (w === 'multicolor' || w === 'multicolored' || w === 'gold') return put({ k: 'color', v: 'm' });
    if (COLOR_WORDS[w]?.length === 1) return put({ k: 'color', v: COLOR_WORDS[w] });
    return w;
  });
  themes(false);

  // Split "a, b and c" into parts. A part that only narrows ("blue and red instants") shares the next part's cards.
  const parts: RulePart[] = [];
  const unknown: string[] = [];
  let waiting: RuleCond[][] = [];
  const NARROWS = new Set(['color', 'rarity', 'price', 'mv', 'owned']);
  for (const seg of t.split(/[,/&;+]|\b(?:and|or)\b/)) {
    const mine: RuleCond[] = [];
    let miss: string[] = [];
    for (const w of seg.split(/\s+/)) {
      const m = /^\u00a7(\d+)$/.exec(w);
      if (m) { mine.push(conds[+m[1]]); if (miss.length) { unknown.push(miss.join(' ')); miss = []; } } else if (w.replace(/[^a-z0-9]/g, '') && !STOP.has(w.replace(/[^a-z0-9-]/g, ''))) miss.push(w.replace(/^[("]+|[)".!?]+$/g, ''));
    }
    if (miss.length) unknown.push(miss.join(' '));
    if (!mine.length) continue;
    if (mine.every((c) => c.k === 'color' || c.k === 'rarity')) { waiting.push(mine); continue; }
    const nouns = mine.filter((c) => !NARROWS.has(c.k));
    const sharable = mine.filter((c) => c.k !== 'color' && c.k !== 'rarity');
    if (nouns.length) for (const w of waiting) parts.push({ conds: [...w, ...sharable] });
    else for (const w of waiting) parts.push({ conds: w });
    waiting = [];
    parts.push({ conds: mine });
  }
  for (const w of waiting) parts.push({ conds: w });
  return { parts, unknown, ...(also ? { also } : {}) };
}

/** Card names and creature types the words might be (state/rules.ts asks Scryfall; tests pass their own). */
export interface RuleLookups extends DeckLookups {
  /** Real card names for these phrases (loosely matched: case, accents and punctuation don't matter). */
  names(phrases: string[]): Promise<Map<string, string>>;
  /** Is this word a card subtype (Goblin, Sliver, Curse)? */
  isType(word: string): Promise<boolean>;
  /** The one card a misspelled name means, if any. */
  fuzzy(phrase: string): Promise<string | undefined>;
}

const nameCond = (n: string): RuleCond => ({ k: 'name', v: [n], label: n });

/** Reads a phrase, trying card names and creature types for whatever the word lists don't cover. */
async function resolve(phrase: string, look: RuleLookups): Promise<{ parts: RulePart[]; unknown: string[]; others: { label: string; parts: RulePart[] }[] }> {
  const raw = clean(phrase).replace(/^(?:the|any|just|a|an) (?:card |cards )?/i, '').replace(/^cards? /i, '');
  const quoted = [...raw.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const whole = readPhrase(raw);
  const toks = raw.replace(/"/g, '').split(/\s*(?:[,/&;+]|\b(?:and|or)\b)\s*/i);
  // Card names can hold commas and "and" themselves, so every run of pieces is tried, longest first.
  const plainRaw = raw.replace(/"/g, '');
  const runs: { i: number; j: number; text: string }[] = [];
  const at: number[] = [];
  for (let p = 0, k = 0; k < toks.length; k++) { p = plainRaw.indexOf(toks[k], p); at.push(p); p += toks[k].length; }
  const T = tuning.rules;
  for (let i = 0; i < toks.length; i++) for (let j = Math.min(toks.length, i + T.nameRun) - 1; j >= i; j--) if (toks[j] && toks[i]) runs.push({ i, j, text: plainRaw.slice(at[i], at[j] + toks[j].length).trim() });
  const names = await look.names([...new Set([...quoted, ...runs.map((r) => r.text)])].filter((x) => x.length > 1).slice(0, T.maxNames));
  const others: { label: string; parts: RulePart[] }[] = [];

  if (!whole.unknown.length && whole.parts.length) {
    const name = names.get(plainRaw);
    // "Blood Moon" is the card even when its words are known; "counterspell" is the group first, the card second.
    if (name && (quoted.length || /\s/.test(plainRaw))) return { parts: [{ conds: [nameCond(name)] }], unknown: [], others: [] };
    const named = toks.length > 1 && toks.some((x) => /\s/.test(x) && names.has(x));
    if (!named) {
      if (name) others.push({ label: `Just the card ${name}`, parts: [{ conds: [nameCond(name)] }] });
      if (whole.also) {
        const a = whole.also;
        others.push({ label: cap(a.label), parts: whole.parts.map((p) => ({ conds: p.conds.map((c) => (c.label === a.from ? a.cond : c)) })) });
      }
      return { parts: whole.parts, unknown: [], others };
    }
  }

  const parts: RulePart[] = [];
  const unknown: string[] = [];
  for (let i = 0; i < toks.length;) {
    if (!toks[i]) { i++; continue; }
    const mine = runs.filter((r) => r.i === i);
    const named = mine.find((r) => names.has(r.text) && (r.j > r.i || /\s/.test(r.text) || !understood(r.text)));
    if (named) { parts.push({ conds: [nameCond(names.get(named.text)!)] }); i = named.j + 1; continue; }
    const read = mine.find((r) => understood(r.text));
    if (read) { parts.push(...readPhrase(read.text).parts); i = read.j + 1; continue; }
    // "goblins", "white Slivers", "Curses over $5": leftover words that are a card subtype.
    const r = readPhrase(toks[i]);
    const left = r.unknown.flatMap((u) => u.split(' '));
    const subs = left.length <= 2 ? await Promise.all(left.map((w) => look.isType(singular(w)).then((ok) => (ok ? singular(w) : undefined)))) : [undefined];
    if (left.length && subs.every(Boolean)) {
      const own: RuleCond[] = subs.map((s) => ({ k: 'type', v: s! }));
      parts.push(...(r.parts.length ? r.parts.map((p) => ({ conds: [...p.conds, ...own] })) : [{ conds: own }]));
    } else {
      const f = !r.parts.length ? await look.fuzzy(toks[i]) : undefined;
      if (f) parts.push({ conds: [nameCond(f)] }); else unknown.push(...r.unknown);
    }
    i++;
  }
  return { parts, unknown, others };
}
const understood = (s: string) => { const r = readPhrase(s); return !r.unknown.length && r.parts.length > 0; };

/** Reads one rule. Nothing is guessed at silently: any word it can't place comes back in `unknown` and there's no reading. */
export async function parseRule(text: string, look: RuleLookups): Promise<ParsedRule> {
  const src = clean(text);
  let t = src.replace(/\b(?:don['’]?t)\b/gi, 'dont').replace(/\b(?:can['’]?t)\b/gi, 'cant').replace(/\b(?:won['’]?t)\b/gi, 'wont').replace(/\bdoesn['’]?t\b/gi, 'doesnt').replace(/\bi['’]m\b/gi, 'im');
  // "for example, ..." and "in any deck" say nothing extra.
  t = t.replace(/^\s*(?:for example|e\.g\.|please|also|and|ok(?:ay)?|hey)[,:\s]+/i, '').replace(/\b(?:in|for|across|from) (?:any|all|every)(?: of)?(?: my)?(?: commander)? decks?\b|\bin my (?:commander )?decks?\b|\b(?:at all|anymore|any more|anywhere|please|ever again|again)\b/gi, ' ');
  // "in my blue decks", "except at bracket 4": which decks it's for, read on its own.
  const where = takeDecks(t.replace(/['’]/g, (m, i: number, s: string) => (/\b(?:isn|aren|shouldn|doesn)$/i.test(s.slice(0, i)) ? '' : m)));
  if (where.clauses.length) t = where.rest.replace(/^\s*keep\b(?!.*\bkeep\b)/i, 'never show');
  const own = /\bi (?:already )?(?:own|have)\b|\bi dont (?:already )?(?:own|have)\b|\bmy collection\b/i;
  // "no more than $20", "nothing over $20", "max $20 per card": a cap.
  let mode: RuleMode | undefined;
  const capped = /\b(?:no|not|never)(?: cards?)?(?: costing| that costs?)? more than(?= *(?:[$€]|\d+ (?:dollars|bucks|euros|mana)))/i;
  if (capped.test(t)) { t = t.replace(capped, ' at most '); mode = 'only'; }
  // Ownership words hold their own "don't", so they sit out while the ask itself is read.
  const held: string[] = [];
  t = t.replace(/"[^"]*"|\b(?:cards? )?(?:that )?i (?:dont )?(?:already )?(?:own|have)\b(?! to)/gi, (m) => (/^"/.test(m) || own.test(m) ? ` \u00b6${held.push(m) - 1}\u00b6 ` : m));
  t = t.replace(/\bkeep (?:it|them|cards?|everything|prices?)\b|\b(?:a|per|each) card\b/gi, ' ').replace(/(\S.*?)\s+(?:tribal|typal|kindred)\b/gi, (m, w) => (/\b(?:no|dont|never|more|less|fewer|show|hide)$/i.test(w) ? m : w));
  if (!mode) {
    for (const [re, m] of INTENTS) {
      const hit = new RegExp(re.source, 'i').exec(t);
      if (hit && hit[0].trim()) { mode = m; t = t.slice(0, hit.index) + ' ' + t.slice(hit.index + hit[0].length); break; }
    }
  }
  t = t.replace(/\u00b6(\d+)\u00b6/g, (_m, i) => held[+i]);
  t = clean(t.replace(/\bper card\b|\b(?:want|wanna) to (?:see|play)\b|\b(?:to )?(?:see|show|suggest)(?:ing|ed|n)?\b|^\s*(?:i|me|of)\s+(?!d?o?n?t? ?(?:own|have))/gi, ' ').replace(/[.!?]+$/, ''));
  if (mode === 'more') t = t.replace(/\s+more(?: often)?$/i, ''); // "show cards from my collection more"
  const out: ParsedRule = { text: src, mode: mode ?? 'hide', readings: [], unknown: [] };
  if (!t) return { ...out, unknown: [src] };
  const at = where.clauses.length ? await readDecks(where.clauses, look) : undefined;
  if (at?.unknown.length) return { ...out, unknown: at.unknown, hint: DECK_HINT };
  const decks = at?.decks;

  if (SYNTAX.test(t)) return { ...out, readings: [{ label: t, rule: { mode: out.mode, any: [{ conds: [{ k: 'q', q: `(${t})`, label: t }] }], ...(decks ? { decks } : {}) } }] };

  const [main, ...ex] = t.split(/\s*\(?\b(?:except(?: for| if)?|unless (?:its|theyre|it is|they are)|but not|other than|apart from|aside from|besides|excluding)\b\s*/i);
  const a = await resolve(main, look);
  const b = ex.length ? await resolve(ex.join(' and '), look) : undefined;
  out.unknown = [...a.unknown, ...(b?.unknown || [])];
  if (out.unknown.length || !a.parts.length || (b && !b.parts.length)) {
    out.hint = RULE_HINTS.find(([re]) => re.test(lower(t)))?.[1];
    if (!out.unknown.length) out.unknown = [t];
    return out;
  }
  // "Max $10 per card" with no other ask is a cap, not a ban on cheap cards.
  if (!mode && a.parts.length === 1 && a.parts[0].conds.every((c) => c.k === 'price' && c.op[0] === '<')) out.mode = 'only';
  // "Counterspells only in blue decks": keep them out of the others.
  const capRule = a.parts.every((p) => p.conds.every((c) => ONLY_OK.has(c.k)));
  if (decks && !(out.mode === 'only' && capRule) && (out.mode === 'only' || (where.only && !mode))) {
    out.mode = 'hide';
    if (decks.length === 1) decks[0] = { any: decks[0].any, ...(decks[0].not ? {} : { not: true }) };
    else return { ...out, unknown: [src], hint: DECK_HINT };
  }
  // "Only show creatures" would leave a deck with no lands or anything else: that's a Show More.
  if (out.mode === 'only' && !a.parts.every((p) => p.conds.every((c) => ONLY_OK.has(c.k)))) out.mode = 'more';
  const make = (parts: RulePart[], label?: string): Reading => {
    const rule = { mode: out.mode, any: parts, ...(b ? { except: b.parts } : {}), ...(decks ? { decks } : {}) };
    return { label: label ?? describe(rule), rule };
  };
  out.readings = [make(a.parts), ...a.others.map((o) => make(o.parts, o.label))];
  return out;
}
const DECK_HINT = 'For some decks, name a color, bracket, commander or theme, like "in my blue decks" or "at bracket 2 or lower".';
const ONLY_OK = new Set(['price', 'rarity', 'owned', 'mv']);
/** Can this rule be a cap ("Only Show")? */
export const canBeOnly = (r: Pick<CardRule, 'any'>) => r.any.every((p) => p.conds.every((c) => ONLY_OK.has(c.k)));

/* ---------- saying it back ---------- */

const plural = (w: string) => (/(?:s|x|ch|sh)$/.test(w) ? w : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's');
const TRIBE: Record<string, string> = { elf: 'Elves', dwarf: 'Dwarves', wolf: 'Wolves', werewolf: 'Werewolves', merfolk: 'Merfolk', mouse: 'Mice', eldrazi: 'Eldrazi' };
const PLAIN: Record<string, string> = { legendary: 'legendary cards', snow: 'snow cards', equipment: 'equipment' };
const OP: Record<string, [string, string]> = { '>': ['over ', ''], '>=': ['', ' or more'], '<': ['under ', ''], '<=': ['', ' or less'], '=': ['', ''] };

function describePart(p: RulePart): string {
  const adj: string[] = [], noun: string[] = [], tail: string[] = [];
  const types = p.conds.filter((c) => c.k === 'type' && !c.not && !c.label);
  // "Goblin tokens", "red Dragons": a type leads any other group.
  const conds = [...p.conds].sort((a, b) => Number(b.k === 'type') - Number(a.k === 'type'));
  const groups = p.conds.some((c) => c.k === 'q' || c.k === 'gc' || c.k === 'name');
  for (const c of conds) {
    if (c.k === 'color') adj.push(COLOR_NAME[c.v]);
    else if (c.k === 'rarity') adj.push(c.v);
    else if (c.k === 'name') noun.push(c.label || c.v.join(', '));
    else if (c.k === 'q') noun.push(c.label || c.q);
    else if (c.k === 'gc') noun.push('Game Changers');
    else if (c.k === 'tapped') noun.push('lands that enter tapped');
    else if (c.k === 'kw') tail.push(`with ${c.v}`);
    else if (c.k === 'text') tail.push(`that say "${c.v}"`);
    else if (c.k === 'owned') tail.push(c.not ? 'you don\'t own' : 'you own');
    else if (c.k === 'price') tail.push(`${OP[c.op][0]}${symbol(c.cur)}${c.n}${OP[c.op][1]}`);
    else if (c.k === 'mv') tail.push(c.op === '=' ? `that cost ${c.n}` : `${OP[c.op][0]}${c.n} mana${OP[c.op][1]}`);
    else if (c.k === 'type' && c.label) noun.push(c.label);
    else if (c.k === 'type' && c.not) adj.push(`non${c.v}`);
    else if (c.k === 'type') noun.push(c !== types[types.length - 1] || groups ? (TYPES.includes(c.v) ? c.v : cap(c.v)) : TYPES.includes(c.v) ? (PLAIN[c.v] || plural(c.v)) : TRIBE[c.v] || plural(cap(c.v)));
  }
  return [...adj, ...(noun.length ? noun : ['cards']), ...tail].join(' ');
}
const describeParts = (ps: RulePart[]) => ps.map(describePart).join(', ').replace(/, ([^,]*)$/, ps.length > 1 ? ' and $1' : ', $1');

/** What the rule covers, in words: "Original dual lands", "Tutors except land tutors". */
export function describe(r: Pick<CardRule, 'any' | 'except'>): string {
  const s = describeParts(r.any);
  return (SYNTAX.test(s) ? s : cap(s)) + (r.except?.length ? `, except ${describeParts(r.except)}` : '');
}

/* ---------- Scryfall searches behind a rule ---------- */

const quote = (s: string) => (/^[\w-]+$/.test(s) ? s : `"${s.replace(/"/g, '')}"`);
function condQuery(c: RuleCond): string {
  switch (c.k) {
    case 'name': return c.v.length > 1 ? `(${c.v.map((n) => `!"${n}"`).join(' or ')})` : `!"${c.v[0]}"`;
    case 'q': return c.q;
    case 'color': return c.v === 'c' ? '(c=c -t:land)' : `c:${c.v}`;
    case 'type': return `${c.not ? '-' : ''}t:${quote(c.v)}`;
    case 'kw': return `kw:${quote(c.v)}`;
    case 'rarity': return `r:${c.v}`;
    case 'mv': return `(mv${c.op}${c.n} -t:land)`;
    case 'price': return `${c.cur}${c.op}${c.n}`;
    case 'text': return `o:"${c.v.replace(/"/g, '')}"`;
    case 'gc': return 'is:gamechanger';
    case 'tapped': return '(t:land o:"enters tapped" -o:unless)';
    case 'owned': return '';
  }
}
/** The search whose card names decide this part, or null when the card itself says enough. */
export function listQuery(p: RulePart): string | null {
  let q = queries.get(p);
  if (q === undefined) queries.set(p, (q = buildListQuery(p)));
  return q;
}
const queries = new WeakMap<RulePart, string | null>(); // asked for every card in every feed
function buildListQuery(p: RulePart): string | null {
  if (!p.conds.some((c) => c.k === 'q')) return null;
  // Prices follow the app's own cheapest-printing price and ownership your collection, so both are checked on the card.
  return p.conds.filter((c) => c.k !== 'price' && c.k !== 'owned').map(condQuery).join(' ');
}
/** Every card list the rules need. */
export const listsOf = (rules: Pick<CardRule, 'any' | 'except'>[]): string[] => [...new Set(rules.flatMap((r) => [...r.any, ...(r.except || [])]).map(listQuery).filter((q): q is string => !!q))];

const partsQuery = (ps: RulePart[]) => { const qs = ps.map((p) => p.conds.map(condQuery).filter(Boolean).join(' ')).filter(Boolean); return qs.length > 1 ? qs.map((q) => `(${q})`).join(' or ') : qs[0] || ''; };
/** One search for the preview. `exact`: its total is the real count (prices and ownership are only known per card). */
export function previewQuery(r: Pick<CardRule, 'any' | 'except'>): { q: string; exact: boolean } {
  const q = partsQuery(r.any), ex = partsQuery(r.except || []);
  const loose = [...r.any, ...(r.except || [])].some((p) => p.conds.some((c) => c.k === 'price' || c.k === 'owned'));
  return { q: q && `(${q})${ex && !loose ? ` -(${ex})` : ''}`, exact: !loose };
}

/* ---------- applying them ---------- */

const lists = new Map<string, Set<string>>();
let active: CardRule[] = [];
let owned = new Set<string>();
/** The rules in force (engine code reads them here, like the currency in budget.ts). */
export function setRules(rules: CardRule[] | undefined, collection: string[] = []) {
  active = (rules || []).filter((r) => !r.off);
  owned = active.some((r) => [...r.any, ...(r.except || [])].some((p) => p.conds.some((c) => c.k === 'owned'))) ? new Set(collection.map(norm)) : new Set();
}
export const setRuleList = (q: string, names: string[]) => { lists.set(q, new Set(names.map(norm))); };
export const hasRuleList = (q: string) => lists.has(q);

const cmp = (a: number, op: string, b: number) => (op === '>' ? a > b + 1e-9 : op === '>=' ? a >= b - 1e-9 : op === '<' ? a < b - 1e-9 : op === '<=' ? a <= b + 1e-9 : a === b);

/** Does the card pass one test? undefined = it doesn't apply (a land's mana value, a card with no price). */
function test(card: Card, c: RuleCond): boolean | undefined {
  const front = card.typeLine.split(' // ')[0];
  switch (c.k) {
    case 'name': return c.v.some((n) => norm(n) === norm(card.name) || norm(n) === norm(card.name.split(' // ')[0]));
    case 'color': return card.isLand ? false : c.v === 'c' ? !card.colors.length : c.v === 'm' ? card.colors.length > 1 : card.colors.includes(c.v.toUpperCase() as Card['colors'][number]);
    case 'type': {
      const has = new RegExp(`(?:^|[\\s—])${c.v.replace(/[^\w' -]/g, '')}(?=$|\\s)`, 'i').test(front) || (/\bCreature\b/.test(front) && !TYPES.includes(c.v) && card.keywords.includes('Changeling'));
      return c.not ? !has : has;
    }
    case 'kw': return card.keywords.some((k) => k.toLowerCase() === c.v || k.toLowerCase().startsWith(c.v + ' '));
    case 'rarity': return card.rarity ? card.rarity === c.v : undefined;
    case 'mv': return card.isLand ? undefined : cmp(card.mv, c.op, c.n);
    case 'price': { const p = priceOf(card, c.cur, null); return p == null ? undefined : cmp(p, c.op, c.n); }
    case 'text': return card.oracle.toLowerCase().includes(c.v.toLowerCase());
    case 'gc': return card.gameChanger;
    case 'owned': return owned.has(norm(card.name)) !== !!c.not;
    case 'tapped': return landEntry(card) === 'tapped' && card.isLand;
    case 'q': return undefined; // decided by the part's card list
  }
}

function partHits(card: Card, p: RulePart, unsure: boolean): boolean {
  const q = listQuery(p);
  if (q) {
    const names = lists.get(q)!;
    if (!names.has(norm(card.name)) && !names.has(norm(card.name.split(' // ')[0]))) return false;
    return p.conds.every((c) => (c.k === 'price' || c.k === 'owned' ? test(card, c) ?? unsure : true));
  }
  return p.conds.every((c) => test(card, c) ?? unsure);
}

/** Does the rule cover this card? Waits (false) until every card list it needs has loaded. */
export function covers(card: Card, r: Pick<CardRule, 'mode' | 'any' | 'except'>): boolean {
  if (isBasic(card.name)) return false;
  const parts = r.except ? [...r.any, ...r.except] : r.any;
  if (parts.some((p) => { const q = listQuery(p); return q !== null && !lists.has(q); })) return false;
  const only = r.mode === 'only';
  const hit = r.any.some((p) => partHits(card, p, only));
  const spared = !!r.except?.some((p) => partHits(card, p, false));
  return only ? !hit && !spared : hit && !spared;
}

/** A Never Show or Only Show rule keeps this card out of suggestions. Without a deck, only rules for every deck count. */
export const ruleHides = (card: Card, deck?: Deck): boolean => active.some((r) => (r.mode === 'hide' || r.mode === 'only') && inDecks(deck, r.decks) && covers(card, r));

/** The same cards for the same decks, whatever the rule does with them (My Rules hides a suggestion once you have it). */
export const ruleKey = (r: Pick<CardRule, 'any' | 'except' | 'decks'>): string => JSON.stringify([r.any, r.except ?? null, r.decks ?? null]);

/** Show More (+1) and Show Less (-1) rules that cover the card, added up and kept within one step either way. */
export function ruleLean(card: Card, deck?: Deck): number {
  let n = 0;
  for (const r of active) if ((r.mode === 'more' || r.mode === 'less') && inDecks(deck, r.decks) && covers(card, r)) n += r.mode === 'more' ? 1 : -1;
  return Math.max(-1, Math.min(1, n));
}
