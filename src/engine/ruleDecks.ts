import type { Deck, RuleDeckCond, RuleDecks } from '../data/types';
import { cached, fold } from '../data/cards';
import { COLOR_WORDS, singular } from './freeSwipe';
import { isPauper } from './pauper';
import { bracketOf } from './power';
import { caresAboutType } from './roles';
import { themeLabel, themeOfFeature, themeOfWord } from './themes';

/**
 * Rules for some decks only (Matt 2026-12-25): "no counterspells in my blue decks", "no tutors at bracket 2 or lower",
 * "never show Sol Ring except in my Krenko deck". Finds the deck part of a rule (engine/rules.ts reads the rest),
 * says it back, and checks a deck against it.
 */

/** Your decks and the commanders a word might name (state/rules.ts; tests pass their own). */
export interface DeckLookups {
  decks?(): Pick<Deck, 'id' | 'name' | 'commanders'>[];
  isType(word: string): Promise<boolean>;
  /** Legal commanders whose name starts with these words ("krenko" is both Krenkos). */
  commanders?(phrase: string): Promise<string[]>;
}

/* ---------- finding the deck part ---------- */

const NEG = "(?:except(?: for)?|but not|not|unless(?: (?:it'?s|it is|theyre|the deck is|the)(?= (?:(?:at|in) )?bracket))?|other than|outside(?: of)?|apart from|aside from|excluding|besides)";
const MY = '(?:(?:any|all|every|each|a|an|the|my|our|of|other)\\s+)*';
// Words before "decks", never reaching back over another "in" ("with flying in my blue decks").
const WORDS = "((?:(?!(?:in|for|with|on|from|inside|except|unless|but|decks?)\\b)[\\w$€'/&+,-]+\\s+){0,7}?)";
const TAIL = '((?:\\s+(?:with|without|that|which|at|in|under|over|above|below)\\b[^.;,]*)?)';
const BRACKET = 'brackets?\\s+(?:is\\s+)?\\d(?:\\s*(?:\\+|(?:-|to|through|and|or)\\s*(?:\\d|below|under|lower|less|down|above|over|higher|up|more)))?';

interface Clause { text: string; not: boolean; only: boolean; all: boolean; one: boolean }
type Find = [RegExp, (m: RegExpExecArray) => { clause: Clause; keep?: string } | undefined];
const FINDS: Find[] = [
  // "my blue decks shouldn't have counterspells"
  [new RegExp(`^\\s*(?:in\\s+)?${MY}${WORDS}(decks?)\\s+(?:dont|do not|shouldnt|should not|should never|never|cant|wont)\\s+(?:ever\\s+)?(?:want|need|run|have|play|get|use|show|see)\\b`, 'i'),
    (m) => (m[1].trim() ? { clause: { text: m[1], not: false, only: false, all: false, one: !/s$/i.test(m[2]) }, keep: ' never ' } : undefined)],
  // "blue decks: no counterspells"
  [new RegExp(`^\\s*${MY}${WORDS}(decks?)\\s*:`, 'i'), (m) => (m[1].trim() ? { clause: { text: m[1], not: false, only: false, all: false, one: !/s$/i.test(m[2]) } } : undefined)],
  // "in my blue decks", "except in decks without green", "only in bracket 3 decks", "out of my Krenko deck"
  [new RegExp(`(?:\\b(${NEG})\\s+)?(?:\\b(only|just)\\s+)?\\b(in|for|inside|out of|outside of|outside)\\s+${MY}${WORDS}(decks?)\\b${TAIL}\\s*,?`, 'i'),
    (m) => (m[4].trim() || m[6].trim() ? { clause: { text: `${m[4]} ${m[6]}`, not: !!m[1] || /outside/i.test(m[3]), only: !!m[2], all: !!m[6].trim(), one: !/s$/i.test(m[5]) } } : undefined)],
  // "at bracket 2 or lower", "below bracket 4"
  [new RegExp(`(?:\\b(${NEG})\\s+)?(?:\\b(only|just)\\s+)?\\b(?:(?:in|at|for)\\s+)?((?:(?:below|under|above|over)\\s+)?(?:my\\s+)?${BRACKET})(?:\\s+decks?\\b)?\\s*,?`, 'i'),
    (m) => ({ clause: { text: m[3], not: !!m[1], only: !!m[2], all: true, one: false } })],
  // "when Krenko is my commander", "with Krenko as my commander"
  [/\b(?:(unless)|(only) (?:when|if|with)|when|if|with)\s+((?:(?!\b(?:when|if|with)\b)[^.;])+?)\s+(?:is|as)\s+(?:my |the )?commander\b\s*,?/i,
    (m) => ({ clause: { text: m[3], not: !!m[1], only: !!m[2], all: true, one: true } })],
  // "unless the deck is blue", "if my commander is mono red", "when I'm playing blue"
  [/\b(?:(unless)|(only) (?:when|if)|when|if|while)\s+(?:(?:my|the|a) (?:deck|commander)|im|i)\s+((?:is|isnt|has|have|doesnt have|playing|play|runs|run|in|not)\b[^.;,]*),?/i,
    (m) => (/^(?:have|has)?\s*(?:already|own)/i.test(m[3]) ? undefined : { clause: { text: m[3].replace(/doesnt have/i, 'without'), not: !!m[1], only: !!m[2], all: true, one: false } })],
];

/** Takes the deck parts out of a rule. `only`: "counterspells only in blue decks". */
export function takeDecks(text: string): { rest: string; clauses: Clause[]; only: boolean } {
  let rest = text;
  const clauses: Clause[] = [];
  for (let n = 0; n < 3; n++) {
    let hit = false;
    for (const [re, read] of FINDS) {
      const m = re.exec(rest);
      const got = m && read(m);
      if (!m || !got) continue;
      clauses.push(got.clause);
      rest = `${rest.slice(0, m.index)} ${got.keep ?? ''} ${rest.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim();
      hit = true;
      break;
    }
    if (!hit) break;
  }
  return { rest, clauses, only: clauses.some((c) => c.only) };
}

/* ---------- reading it ---------- */

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
const COLOR = Object.keys(COLOR_WORDS).filter((w) => COLOR_WORDS[w].length === 1 && w !== 'colorless').join('|');
const COMBO = Object.keys(COLOR_WORDS).filter((w) => COLOR_WORDS[w].length > 1).join('|');
const FILLER = new Set('a an the my any all every each our of that thats which who is are has have having run runs running play plays playing color colors colour colours colored coloured deck decks commander commanders im in it its at with level theme themed based some other'.split(' '));
const UP = '(?:\\+|(?:and|or) (?:above|over|higher|up|more))', DOWN = '(?:and|or) (?:below|under|lower|less|down|fewer)';
const clampB = (n: number) => Math.min(5, Math.max(1, n));

type Lone = RuleDeckCond;
async function readClause(c: Clause, look: DeckLookups): Promise<{ any: RuleDeckCond[][]; unknown: string[] }> {
  let t = ` ${c.text.toLowerCase().replace(/[’']/g, '').replace(/\b(brackets?) is\b/g, '$1').replace(/\s+/g, ' ').trim()} `;
  // A deck you have, by its name or commander, when you say "deck" ("my Krenko deck", "my Sword and Shield deck").
  const whole = t.trim();
  const plain = (s: string) => s.split(/\s+/).filter((w) => w && !FILLER.has(w)).join(' ');
  if (c.one && !COLOR_WORDS[whole]) { const mine = ownDeck(plain(whole), look); if (mine) return { any: [[mine]], unknown: [] }; }

  const conds: Lone[] = [];
  const take = (re: RegExp, make: (m: string[]) => Lone | undefined) => {
    t = t.replace(new RegExp(re.source, 'g'), (...a) => { const m = a.slice(0, -2).map((x) => x ?? '') as string[]; const x = make(m); return x ? ` §${conds.push(x) - 1} ` : m[0]; });
  };
  const bracket = (lo: number, hi: number): Lone | undefined => (lo > hi || lo > 5 || hi < 1 ? undefined : { k: 'bracket', lo: clampB(lo), hi: clampB(hi) });
  take(new RegExp(`\\bbrackets? (\\d) ?${UP}`), (m) => bracket(+m[1], 5));
  take(new RegExp(`\\bbrackets? (\\d) ${DOWN}\\b`), (m) => bracket(1, +m[1]));
  take(/\b(?:below|under) (?:my )?brackets? (\d)\b/, (m) => bracket(1, +m[1] - 1));
  take(/\b(?:above|over) (?:my )?brackets? (\d)\b/, (m) => bracket(+m[1] + 1, 5));
  take(/\bbrackets? (\d) ?(?:-|to|through) ?(\d)\b/, (m) => bracket(+m[1], +m[2]));
  take(/\bbrackets? (\d) (?:and|or) (\d)\b/, (m) => (+m[2] - +m[1] === 1 ? bracket(+m[1], +m[2]) : undefined));
  take(/\bbrackets? (\d)\b/, (m) => bracket(+m[1], +m[1]));
  take(/\b(?:cedh|competitive)\b/, () => bracket(5, 5));
  take(/\bhigh(?:er)?[- ]?power(?:ed)?\b/, () => bracket(4, 5));
  take(/\b(?:casual|low(?:er)?[- ]?power(?:ed)?)\b/, () => bracket(1, 2));

  const N = `(${Object.keys(NUM).join('|')}|[1-5])`, n = (s: string) => NUM[s] ?? +s;
  const count = (lo: number, hi: number): Lone | undefined => (lo > hi ? undefined : { k: 'colors', lo, hi });
  take(new RegExp(`\\b${N}[- ]?(?:${UP})[- ]colou?rs?(?:ed)?\\b|\\b${N}[- ]colou?rs? ?${UP}`), (m) => count(n(m[1] || m[2]), 5));
  take(new RegExp(`\\b${N}[- ]?(?:${DOWN})[- ]colou?rs?(?:ed)?\\b|\\b${N}[- ]colou?rs? ${DOWN}\\b`), (m) => count(0, n(m[1] || m[2])));
  take(new RegExp(`\\b(?:more than|over) ${N} colou?rs?\\b`), (m) => count(n(m[1]) + 1, 5));
  take(new RegExp(`\\b(?:fewer than|less than|under) ${N} colou?rs?\\b`), (m) => count(0, n(m[1]) - 1));
  take(new RegExp(`\\b${N}[- ]?colou?rs?(?:ed)?\\b`), (m) => count(n(m[1]), n(m[1])));
  take(/\bmono[- ]?colou?r(?:ed)?\b/, () => count(1, 1));
  take(/\bmulti[- ]?colou?r(?:ed)?\b/, () => count(2, 5));
  const exact = (v: string): Lone => ({ k: 'color', v: [...new Set(v)].join(''), exact: true });
  take(new RegExp(`\\bmono[- ]?(${COLOR})\\b`), (m) => exact(COLOR_WORDS[m[1]]));
  take(new RegExp(`\\b(${COMBO})\\b`), (m) => exact(COLOR_WORDS[m[1]]));
  take(/\bcolou?rless\b/, () => exact(''));
  t = t.replace(/\bnon[- ](?=[a-z§])/g, ' not ').replace(new RegExp(`\\bnon(?=${COLOR})`, 'g'), ' not ');
  // "blue-black decks" are exactly those two; "blue and black decks" are either.
  take(new RegExp(`\\b((?:${COLOR})(?:(?: ?[-/] ?| )(?:${COLOR})\\b)+)`), (m) => exact(m[1].split(/[^a-z]+/).map((w) => COLOR_WORDS[w]).join('')));
  take(new RegExp(`\\b(${COLOR})\\b`), (m) => ({ k: 'color', v: COLOR_WORDS[m[1]] }));
  take(/\b(?:pauper|pdh)\b/, () => ({ k: 'pauper' }));
  take(/\bbudgets?\b/, () => ({ k: 'budget' }));

  const any: RuleDeckCond[][] = [];
  const unknown: string[] = [];
  const all = c.all && !/\bor\b/.test(t.replace(/§\d+/g, ''));
  for (const seg of t.split(/,|&|\b(?:and|or)\b/)) {
    const mine: RuleDeckCond[] = [];
    let words: string[] = [], not = false;
    const flush = async () => {
      const w = words; words = [];
      if (!w.length) return;
      const x = await readWords(w.join(' '), c.one, look);
      if (x) { mine.push(not ? { ...x, not: true } : x); not = false; } else unknown.push(w.join(' '));
    };
    for (const w of seg.split(/\s+/).filter(Boolean)) {
      const m = /^§(\d+)$/.exec(w);
      if (m) { await flush(); mine.push(not ? { ...conds[+m[1]], not: true } : conds[+m[1]]); not = false; }
      else if (/^(?:not|without|isnt|arent|no|non)$/.test(w)) { await flush(); not = true; }
      else if (!FILLER.has(w)) words.push(w);
    }
    await flush();
    if (mine.length) { if (all && any.length) any[0].push(...mine); else any.push(mine); }
  }
  if (!any.length && !unknown.length) unknown.push(whole);
  return { any, unknown };
}

const has = (name: string, phrase: string) => ` ${fold(name)} `.includes(` ${fold(phrase)} `);
const title = (s: string) => s.replace(/\b[a-z]/g, (x) => x.toUpperCase());

function ownDeck(phrase: string, look: DeckLookups): RuleDeckCond | undefined {
  if (!phrase) return undefined;
  const decks = look.decks?.() || [];
  const cmd = [...new Set(decks.flatMap((d) => d.commanders).filter((n) => has(n, phrase)))];
  const named = decks.filter((d) => has(d.name, phrase));
  if (cmd.length) return { k: 'commander', v: cmd, label: cmd.length === 1 ? cmd[0] : title(phrase) };
  return named.length ? { k: 'deck', v: named.map((d) => d.id), label: named.length === 1 ? named[0].name : title(phrase) } : undefined;
}

/** Words that aren't a color or a bracket: a theme, a creature type, one of your decks or a commander. */
async function readWords(phrase: string, one: boolean, look: DeckLookups): Promise<RuleDeckCond | undefined> {
  if (/^(?:tribal|typal|kindred)$/.test(phrase)) return { k: 'theme', v: 'sub:', label: 'tribal' };
  const p = phrase.replace(/ (?:tribal|typal|kindred)$/, '');
  if (one) { const mine = ownDeck(p, look); if (mine) return mine; }
  const key = themeOfWord(p);
  if (key) return { k: 'theme', v: `theme:${key}`, label: themeLabel(key) };
  const type = singular(p);
  if (/^[a-z-]+$/.test(type) && (await look.isType(type))) return { k: 'theme', v: `sub:${type}`, label: tribeWord(type) };
  const mine = ownDeck(p, look);
  if (mine) return mine;
  const cmd = await look.commanders?.(p);
  return cmd?.length ? { k: 'commander', v: cmd, label: cmd.length === 1 ? cmd[0] : title(p) } : undefined;
}
const tribeWord = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export async function readDecks(clauses: Clause[], look: DeckLookups): Promise<{ decks: RuleDecks[]; unknown: string[] }> {
  const got = await Promise.all(clauses.map((c) => readClause(c, look)));
  return { decks: got.map((g, i) => ({ any: g.any, ...(clauses[i].not ? { not: true } : {}) })), unknown: got.flatMap((g) => g.unknown) };
}

/* ---------- saying it back ---------- */

const NAMES: Record<string, string> = { w: 'white', u: 'blue', b: 'black', r: 'red', g: 'green' };
const COUNT = ['colorless', 'one-color', 'two-color', 'three-color', 'four-color', 'five-color'];
function sayGroup(g: RuleDeckCond[]): string {
  const adj: string[] = [], tail: string[] = [];
  const color: string[] = [];
  for (const c of g) {
    const no = c.not ? 'non-' : '';
    if (c.k === 'color') (c.not || !c.exact ? color : adj).push(no + (!c.exact ? NAMES[c.v] : !c.v ? 'colorless' : (c.v.length === 1 ? 'mono-' : '') + [...c.v].map((x) => NAMES[x]).join('-')));
    else if (c.k === 'colors') {
      if (c.lo === c.hi) adj.push(no + COUNT[c.lo]);
      else tail.push(`${c.not ? 'without' : 'with'} ${c.hi >= 5 ? `${c.lo} or more` : c.lo <= 0 ? `${c.hi} or fewer` : `${c.lo} to ${c.hi}`} colors`);
    } else if (c.k === 'bracket') tail.push(`${c.not ? 'not ' : ''}at bracket ${c.lo === c.hi ? c.lo : c.lo === 1 ? `${c.hi} or lower` : c.hi === 5 ? `${c.lo} or higher` : `${c.lo} to ${c.hi}`}`);
    else if (c.k === 'pauper') adj.push(no + 'Pauper');
    else if (c.k === 'budget') adj.push(no + 'budget');
    else adj.push((c.k === 'deck' && c.v.length === 1 ? 'your ' : '') + no + c.label);
  }
  // "white and blue decks" would read as either, so several colors at once are said in full.
  if (color.length > 1) tail.unshift(`that are ${color.join(' and ')}`); else adj.unshift(...color);
  const last = g.length === 1 && g[0].k === 'deck' && g[0].v.length === 1 ? 'deck' : 'decks';
  return [...adj, last, ...tail].join(' ');
}
/** "In blue decks", "In every deck except Krenko decks". Empty = every deck. */
export function describeDecks(decks?: RuleDecks[]): string {
  if (!decks?.length) return '';
  const say = (d: RuleDecks) => d.any.map(sayGroup).join(' or ');
  const yes = decks.filter((d) => !d.not).map(say), no = decks.filter((d) => d.not).map(say);
  return `In ${yes.length ? yes.join(' that are also ') : 'every deck'}${no.length ? ` except ${no.join(' and ')}` : ''}`;
}

/* ---------- checking a deck ---------- */

/** Does the deck pass? undefined = can't tell yet (its commander hasn't loaded), so the rule waits. */
function test(deck: Deck, c: RuleDeckCond): boolean | undefined {
  switch (c.k) {
    case 'bracket': { const b = bracketOf(deck); return b >= c.lo && b <= c.hi; }
    case 'pauper': return isPauper(deck);
    case 'budget': return !!(deck.budgetCard || deck.budgetDeck);
    case 'deck': return c.v.includes(deck.id);
    case 'commander': return deck.commanders.some((n) => c.v.some((v) => fold(v) === fold(n)));
  }
  const cmd = deck.commanders.map((n) => cached(n));
  if (!cmd.length || cmd.some((x) => !x)) return undefined;
  if (c.k === 'theme') {
    const v = deck.vision, off = new Set(v?.offThemes || []);
    const on = [...(v?.features || []), ...(v?.goalFeatures || []), ...(v?.starred || [])].filter((f) => !off.has(f));
    if (c.v.startsWith('sub:')) return on.some((f) => (c.v === 'sub:' ? f.startsWith('sub:') : f === c.v)) || (c.v !== 'sub:' && cmd.some((x) => caresAboutType(x!, c.v)));
    return on.some((f) => `theme:${themeOfFeature(f)}` === c.v);
  }
  const ids = new Set(cmd.flatMap((x) => x!.identity));
  if (c.k === 'colors') return ids.size >= c.lo && ids.size <= c.hi;
  const want = [...c.v.toUpperCase()] as ('W' | 'U' | 'B' | 'R' | 'G')[];
  return want.every((x) => ids.has(x)) && (!c.exact || ids.size === want.length);
}

const seen = new WeakMap<Deck, WeakMap<RuleDecks[], boolean>>(); // asked for every card in every feed
/** Is this one of the decks a rule is for? A rule for some decks never applies where there's no deck. */
export function inDecks(deck: Deck | undefined, decks?: RuleDecks[]): boolean {
  if (!decks?.length) return true;
  if (!deck) return false;
  const known = seen.get(deck)?.get(decks);
  if (known !== undefined) return known;
  let sure = true;
  const ok = decks.every((d) => {
    const hits = d.any.map((g) => g.map((c) => { const r = test(deck, c); if (r === undefined) sure = false; return r === undefined ? undefined : r !== !!c.not; }));
    if (hits.some((g) => g.every((x) => x === true))) return !d.not;
    return !hits.some((g) => !g.includes(false)) && !!d.not; // a group with only passes and unknowns left: wait
  });
  if (sure) { if (!seen.has(deck)) seen.set(deck, new WeakMap()); seen.get(deck)!.set(decks, ok); }
  return ok;
}
