import { tuning } from '../config/tuning';
import type { Card } from '../data/types';
import { cached } from '../data/cards';
import { themesOf, isBroadTheme, themeOfFeature } from './themes';
import { cardStamp } from './roles';
import { isWinTheme } from '../config/gamePlan';
import { REAL_WORDS } from '../config/realWords';
import { ABILITY_WORD, FILLER, GOAL_KEYWORDS, LIGHT, LIGHT_LEAD, LIGHT_START, NOT_TYPES, POWER_TEXT, REWRITES } from '../config/goalWords';
import { THEMES, TRIBE_TYPES, EVERGREEN_KEYWORDS } from '../config/themes';

export interface PlanStep { text: string; features: string[]; role: 'engine' | 'finisher' }

const FINISH = /\b(swing|win|kill (?:them|everyone|the table|people|opponents|my opponents)|finish|attack|beat|overrun|alpha|one[- ]shot|close (it|the game)|drain|burn (them|everyone)|lethal|take over)/;

const strip = (p: string) => p.replace(/['\u2018\u2019]/g, '');
const esc = (p: string) => p.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** Otags outside the phrase lists that Scryfall confirmed exist, from words people typed (engine/goalGuess.ts). */
const learned = new Set<string>();
export function learnOtags(tags: string[]): boolean {
  const before = learned.size;
  for (const t of tags) learned.add(t);
  return learned.size > before;
}

/** Keyword abilities, by name: a theme's own ("cascade") reads as that theme, others as cards with the keyword ("haste"). */
const KEYWORD_PHRASES: [string, string][] = [
  ...THEMES.filter((d) => !d.broad).flatMap((d) => (d.keywords || []).map((k): [string, string] => [k.toLowerCase() + '$', 'theme:' + d.key])).filter(([k]) => !['support$', 'training$', 'sneak$'].includes(k)),
  ...GOAL_KEYWORDS.map((k): [string, string] => [k + '$', 'kw:' + k]),
];

const phraseRes = new Map<string, RegExp>();
/** Matches a phrase at the start of a word ("mill" in "milling"). A phrase ending in $ must be the whole word. */
function phraseRe(p: string): RegExp {
  let re = phraseRes.get(p);
  if (!re) phraseRes.set(p, (re = new RegExp('(^|[^a-z])' + esc(strip(p.replace(/\$$/, ''))) + (p.endsWith('$') ? '(?![a-z])' : ''), 'g')));
  re.lastIndex = 0;
  return re;
}

/** Every Scryfall card tag by name (public/otags.json, made when the site is built). Empty until loaded, and in tests. */
let allTags = new Set<string>();
export function setAllOtags(tags: string[]): void { allTags = new Set(tags); }
export const allOtags = () => allTags;
/** Tags the text names outright: "attack triggers" -> attack-trigger, "aikido" -> aikido. One-word tags only when no list knows the word. */
function namedOtags(t: string, read: [number, number][]): { tag: string; from: number; to: number }[] {
  if (!allTags.size) return [];
  const ws = [...t.matchAll(/[a-z0-9]+/g)].filter((m) => !m[0].startsWith(CMDR)).map((m) => ({ w: m[0], from: m.index!, to: m.index! + m[0].length }));
  const out: { tag: string; from: number; to: number }[] = [];
  for (let i = 0; i < ws.length; i++) {
    for (let n = Math.min(5, ws.length - i); n > 0; n--) {
      const part = ws.slice(i, i + n), from = part[0].from, to = part[n - 1].to;
      if (/[^a-z0-9 -]/.test(t.slice(from, to)) || part.every((x) => FILLER.has(x.w))) continue;
      if (n === 1 && (part[0].w.length < 5 || singulars(part[0].w).some((w) => TRIBES.has(w)) || read.some(([a, b]) => a < to && b > from))) continue;
      const head = part.slice(0, -1).map((x) => x.w);
      const tag = singulars(part[n - 1].w).map((w) => [...head, w].join('-')).find((x) => allTags.has(x));
      if (tag) { out.push({ tag, from, to }); i += n - 1; break; }
    }
  }
  return out;
}

const QUOTED = /"\s*([a-z][a-z0-9' -]{2,39})"/g;
/** Mechanics one phrase asks for: Scryfall otags first, then text themes. `t` is normalized text. `read` collects the matched stretches of it. */
function phraseFeatures(t: string, read: [number, number][] = []): string[] {
  const starts = (p: string) => {
    const re = phraseRe(p);
    let any = false;
    for (let m = re.exec(t); m; m = re.exec(t)) {
      any = true;
      read.push([m.index + m[1].length, m.index + m[0].length]);
    }
    return any;
  };
  const found = new Map<string, number>(); // feature -> longest phrase that matched it (longer = more specific)
  const hit = (f: string, len: number) => found.set(f, Math.max(found.get(f) || 0, len));
  for (const [phrase, ts] of Object.entries(tuning.goal.otags)) if (starts(phrase)) ts.forEach((x) => hit('otag:' + x, phrase.length));
  for (const tag of [...tuning.steering.otags, ...learned]) if (starts(tag.replace(/-/g, ' ')) || starts(tag)) hit('otag:' + tag, tag.length);
  for (const [phrase, feats] of Object.entries(tuning.goal.keywords)) if (starts(phrase)) feats.forEach((f) => hit(f, phrase.length));
  for (const [phrase, f] of KEYWORD_PHRASES) if (starts(phrase)) hit(f, phrase.length - 1);
  // A quoted word no list knows ('"outlaw"') is cards whose text says it. A quoted theme ("blink") is still the theme.
  for (const m of t.matchAll(QUOTED)) {
    if (m[1].includes(CMDR) || phraseFeatures(m[1]).length) continue;
    hit('text:' + m[1].trim(), m[1].length);
    read.push([m.index, m.index + m[0].length]);
  }
  for (const x of namedOtags(t, read)) { 
    hit('otag:' + x.tag, x.to - x.from); read.push([x.from, x.to]);
    if (/^(?:tribal|typal)-/.test(x.tag)) found.delete('theme:tribal'); // it says which tribe
  }
  // Small creatures that get through: the ones that do it themselves.
  if (found.has('body:small') && found.has('otag:gives-evasion')) { hit('body:sneaky', 99); found.delete('body:small'); }
  // Paying life isn't gaining it.
  if (/\bpay\w* (?:my |own |some |all my )*life\b/.test(t) && !/gain|lifelink/.test(t)) found.delete('theme:lifegain');
  // "big creatures" is about creatures, not X spells.
  if (/\bbig creature|\bhigh mana value creature/.test(t) && !/\bbig (?:x )?spell|\bx spell/.test(t)) found.delete('theme:big');
  // Opponents' graveyards are something to hate, not to use.
  if (found.has('otag:graveyard-hate') && !/\b(my|mine|own)\b/.test(t)) for (const f of ['otag:self-mill', 'otag:reanimate', 'otag:recursion', 'theme:graveyard', 'otag:mill', 'theme:mill']) found.delete(f);
  // Most specific first; otags before text themes on ties.
  return [...found].sort((a, b) => b[1] - a[1] || Number(b[0].startsWith('otag:')) - Number(a[0].startsWith('otag:'))).map(([f]) => f);
}

/* ---------- Text clean-up before matching: typos, then synonyms ---------- */
let lexicon: { words: Set<string>; stems: string[]; long: string[]; syn: RegExp; synMap: Map<string, string> } | null = null;
function lex() {
  if (lexicon) return lexicon;
  const G = tuning.goal;
  const phrases = [...Object.keys(G.otags), ...Object.keys(G.keywords), ...Object.keys(G.synonyms), ...Object.values(G.synonyms).flat(),
    ...tuning.steering.otags.map((x) => x.replace(/-/g, ' ')), ...G.chips.map((c) => c.toLowerCase())];
  const words = new Set(phrases.flatMap((p) => strip(p).split(/[^a-z]+/)).filter((w) => w.length >= 3));
  for (const w of COMMON) words.add(w);
  const synMap = new Map<string, string>();
  for (const [canon, vs] of Object.entries(G.synonyms)) for (const v of vs) synMap.set(strip(v), canon);
  const alts = [...synMap.keys()].sort((a, b) => b.length - a.length).map(esc);
  lexicon = {
    words, synMap,
    stems: [...words].filter((w) => w.length >= 4),
    long: [...words].filter((w) => w.length >= 5),
    syn: new RegExp(`(^|[^a-z0-9+/])(${alts.join('|')})(?![a-z])`, 'g'),
  };
  return lexicon;
}
// Everyday words that are one letter from a deck word ("drawn"/"drain", "these"/"theft"): never "fixed".
const COMMON = ['drawn', 'these', 'those', 'their', 'there', 'where', 'every', 'would', 'could', 'should', 'which', 'other', 'about', 'after', 'again',
  'while', 'until', 'until', 'start', 'games', 'great', 'cards', 'card', 'spells', 'plays', 'stuff', 'thing', 'things', 'turns', 'times', 'board', 'build',
  'built', 'large', 'small', 'still', 'stack', 'match', 'makes', 'lives', 'leave', 'loves', 'force', 'trade', 'early', 'later', 'mostly', 'never', 'maybe',
  'lethal', 'opponent', 'opponents', 'people', 'player', 'players', 'everyone', 'everybody', 'value', 'grind', 'having', 'giving', 'using', 'being'];

/** Damerau-Levenshtein distance, stopping early past `max`. */
function dist(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let row = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      row = Math.min(row, d[i][j]);
    }
    if (row > max) return max + 1;
  }
  return d[a.length][b.length];
}

/** A word without its ending, for comparing spellings ("sacraficing" -> "sacrafic"). */
const base = (w: string) => w.replace(/(?:ings?|ers?|ed|es|e|s)$/, '');

/** "sacrafice" -> "sacrifice", "vehicals" -> "vehicles": a word within one letter (two for long words) of exactly one deck word. */
export function fixWord(w: string, spare: Set<string> = REAL_WORDS): string {
  const L = lex();
  if (w.length < 5 || spare.has(w) || w.startsWith(CMDR) || L.words.has(w) || L.stems.some((s) => w.startsWith(s))) return w;
  // "cheaply", "passively": adverbs are never deck words, so never "fix" them into one ("cheat", "massive").
  if (/ly$/.test(w)) return w;
  let best = '', bestD = 3, tie = false;
  const wb = base(w);
  for (const k of L.long) {
    if (k[0] !== w[0]) continue; // typos almost never change the first letter
    // Compared without their endings too, so "sacraficing" finds "sacrifice". Two letters off only in long words.
    const kb = base(k), max = Math.min(w.length, k.length) >= 8 ? 2 : 1;
    const d = Math.min(dist(w, k, max), wb.length >= 6 && kb.length >= 6 && dist(wb, kb, 1) <= 1 ? 1 : max + 1);
    if (d > max) continue;
    if (d < bestD) { best = k; bestD = d; tie = false; } else if (d === bestD && base(k) !== base(best)) tie = true;
  }
  return best && !tie ? best : w;
}

/**
 * The commander's own name in the goal ("fuel Kambal", "Muldrotha recurs stuff") is who, not what: take it out
 * before matching, misspelt too ("kamber"), so its words never read as mechanics ("Gravetide" -> graveyard).
 * Only the personal name (before the comma) and words no phrase list knows: "The Ur-Dragon" keeps "dragon".
 */
// The commander's name becomes this marker (+ a letter per commander), so the plan step that names it ("fuel Kamber")
// can stand for the commander's own mechanics. Never a deck word, never typo-fixed.
const CMDR = 'qqcmdr';
function forgetCommanders(t: string, commanders: string[]): string {
  const L = lex();
  const names = commanders.map((n, i) => strip(n.toLowerCase()).split(' // ')[0].split(',')[0].split(/[^a-z]+/)
    .filter((w) => w.length >= 4 && !L.words.has(w) && !L.stems.some((s) => w.startsWith(s))).map((w) => [w, i] as const)).flat();
  if (!names.length) return t;
  return t.replace(/[a-z]+/g, (w) => {
    const hit = names.find(([n]) => w === n || (w.length >= 4 && w[0] === n[0] && dist(w, n, 2) <= (n.length >= 5 ? 2 : 1)));
    return hit ? ' ' + CMDR + 'abcd'[hit[1]] + ' ' : w;
  }).replace(/(qqcmdr[a-d])(?: qqcmdr[a-d])+/g, '$1').replace(/\s+/g, ' ');
}

/** A commander's own mechanics. Its unusual keywords count for what they do, so their reminder text is read too (web-slinging returns a creature to hand). */
const mechCache = new Map<string, { c: Card; v: number; f: string[] }>();
export function commanderMechanics(c: Card): string[] {
  const hit = mechCache.get(c.name), v = cardStamp(c);
  if (hit && hit.c === c && hit.v === v) return hit.f;
  const plain = c.oracle.split('\n').map((l) => (EVERGREEN_KEYWORDS.some((k) => l.toLowerCase().startsWith(k)) ? l : l.replace(/[()]/g, ' '))).join('\n');
  const keys = [...new Set([...themesOf(c), ...themesOf({ ...c, oracle: plain })])].filter((k) => !isBroadTheme(k));
  const f = keys.map((k) => 'theme:' + k);
  // "X is the mana value of the returned creature": bigger creatures make it better.
  if (/mana value of (?:the|that) (?:[\w-]+ )?(?:creature|permanent)|(?:that|the) creatures? mana value|greatest mana value among creatures/.test(strip(c.oracle.toLowerCase()))) f.push('body:big');
  mechCache.set(c.name, { c, v, f });
  return f;
}

/** "fuel Kamber", "my commander's abilities": the commander's own mechanics (Kamber: opponents' creatures dying, Blood tokens). */
function commanderSteps(p: string, commanders: string[]): string[] {
  const out: string[] = [];
  for (const m of p.matchAll(/qqcmdr([a-d])/g)) {
    const c = cached(commanders['abcd'.indexOf(m[1])] || '');
    if (c) for (const f of commanderMechanics(c)) if (!out.includes(f)) out.push(f);
  }
  return out;
}

const MINE = '(?:my|the|our|his|her|its|their|this)';
const CMDRS = '(?:commanders?|generals?)';
const ABOUT_CMDR = new RegExp(`\\b${MINE} ${CMDRS}(?: (?!and\\b|or\\b|with\\b|to\\b|then\\b)[a-z-]+){0,3}? ${ABILITY_WORD}\\b|\\b(?:what|whatever|how) ${MINE} ${CMDRS} (?:does|do|wants?|cares? about|works)\\b`, 'g');
const WITH_CMDR = new RegExp(`\\b((?:build |built )?around|synerg\\w+ (?:with|for)|works? with|combos? with|triggers?|triggering|abuse|exploit|fuel|feed|enable|maximi[sz]e|take advantage of) ${MINE} ${CMDRS}\\b`, 'g');
const GROW_CMDR = new RegExp(`\\b(?:pump|buff|boost|grow|strengthen|enhance|beef up|power up|juice up|bulk up|enlarge)(?:ing|s)? (?:up )?${MINE} ${CMDRS}\\b|\\bmake ${MINE} ${CMDRS} (?:big|bigger|huge|massive|strong|stronger|giant|lethal|a threat)\\b`, 'g');

/**
 * What the goal says about the commander without naming it. "My commander's web sling abilities", "build around my
 * commander" and the name of one of its abilities all stand for what it does (the marker). "Buff my commander" is Voltron,
 * never a team pump.
 */
function pointAtCommander(t: string, commanders: string[]): string {
  if (!commanders.length) return t.replace(GROW_CMDR, ' voltron ');
  const all = commanders.slice(0, 4).map((_, i) => CMDR + 'abcd'[i]).join(' ');
  commanders.slice(0, 4).forEach((n, i) => {
    for (const k of cached(n)?.keywords ?? []) {
      const kw = strip(k.toLowerCase());
      if (EVERGREEN_KEYWORDS.includes(kw) || themeOfFeature('kw:' + kw) || kw.length < 5) continue; // Landfall is already a theme of its own
      const words = kw.split(/[^a-z]+/).filter(Boolean), last = words.pop()!;
      const stem = last.replace(/(?:ing|ers?|ed|s)$/, '');
      t = t.replace(new RegExp(`\\b${[...words, stem.length >= 3 ? stem : last].map(esc).join('[^a-z]*')}(?:ing|er|ed|s)*\\b(?: ${ABILITY_WORD}\\b)?`, 'g'), ` ${CMDR}${'abcd'[i]} `);
    }
  });
  t = t.replace(/\s+/g, ' ')
    .replace(new RegExp(`\\b${MINE} ${CMDRS} (${CMDR}[a-d])`, 'g'), '$1')
    .replace(ABOUT_CMDR, ` ${all} `)
    .replace(WITH_CMDR, `$1 ${all}`)
    .replace(new RegExp(`\\b(?:pump|buff|boost|grow|strengthen|enhance|power up|beef up)(?:ing|s)? (?:up )?(?=${CMDR})`, 'g'), '');
  return t.replace(GROW_CMDR, ' voltron ');
}

/* "high cmc", "7 drops", "expensive creatures" -> high mana value creatures (or big spells, when it says spells). */
const HIGH = '(?:highe?r?|highest|big|bigger|biggest|large|huge|heavy|expensive|massive|top[- ]end)';
const COST = '(?:mv|cmc|mana values?|converted mana costs?|mana costs?|casting costs?|costed|costs?)';
const NOUN = '(?: (creatures?|spells?|instants?|sorcer(?:y|ies)|cards?|stuff|things?|permanents?))?';
const HIGH_MV: RegExp[] = [
  new RegExp(`\\b${HIGH}[- ]${COST}\\b${NOUN}`, 'g'),
  new RegExp(`\\b(?:[6-9]|1[0-9]|six|seven|eight|nine|ten)(?:\\+|[- ]plus)?[- ](?:drops?|mana|${COST})\\b${NOUN}`, 'g'),
  new RegExp(`\\b${COST} (?:of )?(?:[6-9]|1[0-9])(?:\\+| or (?:more|greater|higher|above))?${NOUN}`, 'g'),
  /\b(?:expensive|costly|pricey|overcosted) (creatures?)\b/g,
];
const SPELLY = /^(?:spell|instant|sorcer)/;
/** Paying less than the printed cost. "Cheap removal" is only an adjective, so "cheap" on its own never counts. */
const LESS = /\b(?:for (?:cheap|less|free|nothing)|at a discount|on the cheap|cheaper|cheaply|discount(?:s|ed|ing)?|costs? (?:me )?(?:much |way |a lot )?less|cost reduc\w*|reduc\w+ (?:(?:the|their|its|my|creature|spell|casting|mana) )*costs?|(?:lower|cut|cutting|lowering) (?:(?:the|their|its|my|casting|mana) )*costs?|under ?cost(?:ed)?|without paying)\b/;
const BIG = /\bhigh mana value creature|\bbig creature|\bbig (?:stuff|things?)\b/;
const PLAYED = /\b(?:play|cast|creatures?|spells?|artifacts?|enchantments?|permanents?|things?|stuff|cards?|everything)\b/;

/** Themes about one kind of counter -> the words the phrase lists know. */
const COUNTER_WORDS: [string, string][] = [['counters', '+1/+1 counter'], ['minus-counters', '-1/-1 counter'], ['proliferate', 'proliferate'], ['time-counters', 'time counter'], ['experience', 'experience counter'], ['energy', 'energy'], ['poison', 'poison counter']];
/** "counters" that isn't already a kind of counter and isn't countering something. */
const BARE_COUNTER = /(^|[^a-z0-9/+-])(?<!\b(?:\d|time|poison|energy|charge|loyalty|lore|oil|shield|stun|rad|quest|verse|age|experience|level|finality|void|infect|toxic|minus|kinds of) )(counters?)(?= *(?:$|[^a-z ])| +(?!(?:their|theirs|everything|anything|every|all|each|target|it|them|that|those|what|whatever|whoever|opponents?|spells?|magic|war|wars|abilit\w+|enemy|anyone|everyone|people|of all|the) ?))/g;
/** Which counters a bare "counters" means for this commander: its own kind, else +1/+1. Undefined when it could be counterspells. */
function counterWord(commanders: string[]): { word: string; sure: boolean } {
  const cs = commanders.map((n) => cached(n)).filter((c): c is Card => !!c);
  const own = COUNTER_WORDS.find(([k]) => cs.some((c) => commanderMechanics(c).includes('theme:' + k)));
  if (own) return { word: own[1], sure: true };
  return { word: '+1/+1 counter', sure: !cs.some((c) => c.identity.includes('U')) };
}

/** Lower case, no apostrophes, commander names out, typos fixed, slang rewritten to the words the phrase lists know. */
export function normalizeGoal(text: string, commanders: string[] = []): string {
  let t = strip(text.toLowerCase()).replace(/[\u201c\u201d]/g, '"').replace(/&/g, ' and ').replace(/\s+/g, ' ');
  t = forgetCommanders(t, commanders);
  t = pointAtCommander(t, commanders);
  t = t.replace(/"[^"]*"|[a-z]+/g, (w) => (w[0] === '"' ? w : fixWord(w))); // quoted words are meant as written
  t = pointAtCommander(t, commanders); // again, for a misspelt "comander"
  for (const [re, to] of REWRITES) t = t.replace(re, to);
  t = t.replace(POWER_TEXT, (_m, n: string, way: string) => `"power ${n} or ${/^(?:less|lower|under|smaller)$/.test(way) ? 'less' : 'greater'}"`);
  for (const re of HIGH_MV) t = t.replace(re, (m: string, noun?: string) => (/^[^a-z]*(?:[6-9]|1\d|six|seven|eight|nine|ten)\S* mana$/.test(m) ? m : SPELLY.test(noun || '') ? 'big spell' : 'high mana value creatures'));
  const L = lex();
  t = t.split(/("[^"]*")/).map((x) => (x[0] === '"' ? x : x.replace(L.syn, (_m, pre: string, v: string) => pre + (L.synMap.get(v) ?? v)))).join(''); // never inside quotes
  t = t.replace(/\b(?:big|huge|giant|massive|enormous|gigantic) (?:(?!x\b|and\b|or\b|spells?\b)[a-z]+ )?(creatures?)\b/g, 'big $1');
  if (/\bcounters?\b/.test(t)) t = t.replace(BARE_COUNTER, (_m, pre: string) => pre + counterWord(commanders).word);
  return t.replace(/\s+/g, ' ').trim();
}

// "no sacrifice", "without combos", "I don't want to attack", "not by milling myself": what follows is unwanted.
const NEGATE = /\b(?:no|not|without|dont|do not|doesnt|does not|never|avoid|stop|hate|hating|anti|against|shut down|instead of)\b/;
// Negations aimed at opponents ("stop their recursion", "hate on graveyard decks") ask for hate, not avoidance.
const AGAINST = /\b(?:stop|hate|hating|anti|against|shut down)\b/;
// Asked for even inside "stop them ...": these ARE the stopping.
const DENIAL = new Set(['otag:graveyard-hate', 'otag:counterspell', 'role:counter', 'otag:tax', 'theme:stax', 'otag:symmetrical', 'role:removal', 'otag:spot-removal', 'role:wipe', 'otag:board-wipe', 'otag:pillowfort', 'otag:hand-disruption', 'otag:fog']);
const HATE: [RegExp, string][] = [[/^(?:otag:(?:self-mill|reanimate|recursion)|theme:graveyard)$/, 'otag:graveyard-hate'], [/^(?:theme:spells|otag:cast-trigger)$/, 'otag:counterspell']];
const LEAD = /\b(i want to|id like to|i wanna|my deck should|the deck should|want to)\b/g;
const SPLIT = /(?:[,;.!]|\b(?:and then|then|before|after|so that|so|until|while|to|and|by|into)\b)(?=(?:[^"]*"[^"]*")*[^"]*$)/; // never inside quotes

export interface GoalRead { steps: PlanStep[]; avoid: string[]; tribes: string[]; rest?: string; light: string[]; unread: string[]; drop?: string[] }
// rest: the normalized text minus give/kill-small parts. light: mechanics asked for only "a little". unread: words no list knows. drop: read by a phrase, but not what the goal means.

/*
 * Two plan shapes the word lists can't read, because the object is the opposite of what you'd collect:
 * - Giving things away: "give my opponents small tokens" wants cards that hand opponents things (Donate), not your own
 *   token makers. Cards, mana, lands or life handed to the table is Group Hug.
 * - Killing little things: "kill those tokens", "pick off their 1/1s" wants pingers and small sweepers, not tokens.
 */
const GIVE = /\b(?:give|gift|donate|hand out)\b/;
const TABLE = /\b(?:opponents?|each player|every player|everyone|everybody|the table|other players|the other players)\b/;
const HUG = /\b(?:cards?|draws?|mana|lands?|life|ramp)\b/;
const KILL = /\b(?:kill|destroy|wipe|sweep|clear|ping|shoot|snipe|pick off|murder|take out|get rid of|deal with)\w*\b/;
const SMALL = /\b(?:tokens?|small|little|tiny|weenies?|x\/1s?|1\/1s?|chump blockers?)\b/;
const GIVE_FEATURES = ['theme:gifts', 'otag:donate'], HUG_FEATURES = ['theme:group-hug', 'otag:group-hug'], SMALL_FEATURES = ['theme:pingers', 'otag:pinger'];

// Where a give/kill part ends: the next step of the plan. "to" only ends it when it isn't "to my opponents".
const PART_END = /\b(?:and then|then|before|after|so that|so|until|while|and|by|into|for|so i can|to (?!(?:my |the |all |each |every |other )*(?:opponents?|players?|everyone|everybody|table)\b))\b/;

/** A clause that gives things to opponents or kills little creatures: [the step, the clause with that part taken out]. */
function shapedStep(clause: string): [PlanStep, string] | null {
  const span = (at: number) => { const tail = clause.slice(at); const e = PART_END.exec(tail.replace(/^\S+/, (w) => ' '.repeat(w.length))); return e ? at + e.index : clause.length; };
  const g = GIVE.exec(clause);
  if (g) {
    const end = span(g.index), part = clause.slice(g.index, end);
    if (TABLE.test(part)) return [{ text: part.trim(), features: HUG.test(part) && !/\btokens?\b/.test(part) ? HUG_FEATURES : GIVE_FEATURES, role: 'engine' }, clause.slice(0, g.index) + ' , ' + clause.slice(end)];
  }
  const k = KILL.exec(clause);
  if (k) {
    const end = span(k.index), part = clause.slice(k.index, end);
    if (SMALL.test(part) && !/\b(?:my|our|own)\b/.test(part)) return [{ text: part.trim(), features: SMALL_FEATURES, role: 'engine' }, clause.slice(0, k.index) + ' , ' + clause.slice(end)];
  }
  return null;
}

/** "high mv creatures for cheap": big creatures that cost less, things that cut costs, and ways to skip them. */
function cheapLead(p: string, read: [number, number][]): string[] {
  const m = LESS.exec(p);
  if (!m || !PLAYED.test(p.replace(m[0], ' '))) return [];
  const big = BIG.test(p);
  if (!big && /^(?:cheaply|for (?:free|nothing)|without paying)$/.test(m[0])) return []; // "cheaply kill them"; free is Cheat Into Play already
  read.push([m.index, m.index + m[0].length]);
  // "Big creatures for cheap" is about what those creatures cost. Cards that make other spells cheaper only when it says so.
  const reduce = /reduc|cut|lower|discount|costs? .*less/.test(m[0]);
  return big ? ['body:discount', 'body:big', ...(reduce ? ['otag:cost-reducer'] : []), 'theme:cheat'] : ['otag:cost-reducer'];
}

const TRIBES = new Set(TRIBE_TYPES);
/** Runs of words in one part of the goal that nothing matched and that aren't everyday words ("web sling"). */
function unreadWords(p: string, read: [number, number][]): string[] {
  const out: string[] = [];
  let run: string[] = [];
  const flush = () => { if (run.length) out.push(run.join(' ')); run = []; };
  let prevEnd = -1;
  for (const m of p.matchAll(/[a-z]+(?:-[a-z]+)*/g)) {
    const at = m.index!, end = at + m[0].length;
    const known = read.some(([a, b]) => a < end && b > at) || m[0].length < 3 || m[0].startsWith(CMDR) || /ly$/.test(m[0])
      || m[0].split('-').every((w) => FILLER.has(w)) || singulars(m[0]).some((w) => TRIBES.has(w));
    if (known || (run.length && at !== prevEnd + 1)) flush();
    if (!known) { run.push(m[0]); prevEnd = end; }
  }
  flush();
  return out;
}

// Each "no" is its own part: "no tutors and no extra turns" says no to both.
const clauses = (t: string) => t.split(/[,;.!:]|\bbut\b|\bjust\b|\binstead\b|\b(?:and|or)\b(?= (?:no|not|without|dont|never|avoid)\b)/);

/** The phrase-list reading: steps, plus mechanics the text says no to. */
export function phraseRead(text: string, commanders: string[] = []): GoalRead {
  const avoid = new Set<string>();
  const steps: PlanStep[] = [];
  const t = normalizeGoal(text, commanders);
  let rest = t;
  const unread: string[] = [], light = new Set<string>(), full = new Set<string>();
  // What the goal plainly asks for stays wanted even if a "no" part touches it ("lifegain, but not the drain kind").
  const asked = new Set(clauses(t).flatMap((c) => {
    const n = NEGATE.exec(c), f = phraseFeatures(n ? c.slice(0, n.index) : c)[0];
    return f ? [themeOfFeature(f) ?? f] : [];
  }));
  for (let clause of clauses(t)) {
    const shaped = NEGATE.test(clause) ? null : shapedStep(clause);
    if (shaped) { steps.push(shaped[0]); rest = rest.replace(clause, shaped[1]); clause = shaped[1]; }
    const neg = NEGATE.exec(clause);
    // A negation reaches to the next "and" ("stop their recursion and grind them out": only recursion is negated).
    const end = neg ? clause.slice(neg.index).search(/\band\b/) : -1;
    const negEnd = neg ? (end < 0 ? clause.length : neg.index + end) : 0;
    const pos = (neg ? clause.slice(0, neg.index) + ' , ' + clause.slice(negEnd) : clause).replace(LEAD, ' ');
    if (neg) {
      const rest = clause.slice(neg.index, negEnd);
      const hate = AGAINST.test(neg[0]);
      const fs = phraseFeatures(rest);
      const wanted: string[] = hate ? fs.filter((f) => DENIAL.has(f)) : [];
      for (const f of fs) {
        const h = hate && HATE.find(([re]) => re.test(f));
        if (h) { if (!wanted.includes(h[1])) wanted.push(h[1]); avoid.add(f); } else if (!wanted.includes(f) && (hate || !asked.has(themeOfFeature(f) ?? f) || themeOfFeature(f) === themeOfFeature(fs[0]))) avoid.add(f);
        if (hate && f === 'otag:graveyard-hate') ['otag:self-mill', 'otag:reanimate', 'otag:recursion', 'theme:graveyard'].forEach((x) => avoid.add(x));
      }
      if (wanted.length) steps.push({ text: rest.trim(), features: wanted, role: 'engine' });
    }
    for (const p of pos.replace(LIGHT_START, ' , $&').split(SPLIT).map((x) => x?.trim()).filter((x): x is string => !!x && x.length > 1)) {
      // The named commander's mechanics come right after the step's own lead, so goal searches reach them.
      const read: [number, number][] = [];
      const own = phraseFeatures(p, read), cmd = commanderSteps(p, commanders);
      const lead = cheapLead(p, read);
      const features = [...new Set([...lead, ...own.slice(0, 1), ...cmd, ...own.slice(1)])].filter((f) => !avoid.has(f));
      const isLight = LIGHT.test(p) || LIGHT_LEAD.test(p);
      features.forEach((f) => (isLight ? light : full).add(f));
      unread.push(...unreadWords(p, read));
      if (features.length) steps.push({ text: p.replace(/qqcmdr[a-d]/g, 'your commander'), features, role: 'engine' });
    }
  }
  // Everyone draws, and it hurts: cards that punish drawing, and it's no longer a favor to the table.
  const drop: string[] = [];
  const drawing = steps.find((x) => x.features.includes('body:table-draw') || x.features.includes('otag:wheel')), hurts = steps.find((x) => x.features.includes('otag:punisher'));
  if (drawing && hurts) {
    hurts.features = ['body:draw-punish', ...hurts.features];
    if (!/\b(?:help|hug|friend|gift)/.test(t)) { drop.push('otag:group-hug', 'theme:group-hug'); for (const x of steps) x.features = x.features.filter((f) => !drop.includes(f)); }
  }
  for (const x of steps) if (FINISH.test(x.text)) x.role = 'finisher';
  // No step says how it wins: the last one that can end a game does ("Voltron, Blink" wins with Voltron, never with Blink).
  if (steps.length > 1 && !steps.some((x) => x.role === 'finisher')) {
    // A step's own theme is its first theme: feature (Voltron's first tag is Equipment). Ramp is a means, whatever it ramps into.
    const canWin = (x: PlanStep) => !/^(?:role:|otag:land-ramp$)/.test(x.features[0]) && isWinTheme(themeOfFeature(x.features.find((f) => f.startsWith('theme:')) ?? x.features[0]));
    const last = steps.filter(canWin).pop();
    if (last) last.role = 'finisher';
  }
  return { steps: steps.map((x) => ({ ...x, features: x.features.filter((f) => !avoid.has(f)) })).filter((x) => x.features.length), avoid: [...avoid], tribes: [], rest,
    light: full.size ? [...light].filter((f) => !full.has(f)) : [], unread: [...new Set(unread)], drop }; // nothing but light parts: then none of it is
}

/** The goal says plain "counters" and this blue commander uses none, so it could mean counterspells (read as +1/+1 until you say). */
export function countersUnsure(text: string, commanders: string[] = []): string | undefined {
  if (!/\bcounters?\b/i.test(text) || counterWord(commanders).sure) return undefined;
  const t = strip(text.toLowerCase()).replace(/\s+/g, ' ');
  return [...t.matchAll(BARE_COUNTER)][0]?.[2];
}

/** The goal as read by the phrase lists. `commanders`: the deck's commander names (left out of the reading). */
export function readGoal(text: string, commanders: string[] = []): GoalRead {
  return phraseRead(text, commanders);
}

/**
 * A win plan split into steps ("make artifact tokens | use them for value |
 * animate them | swing out"), each with its mechanics. Any step about attacking/winning
 * is the finisher, else the last step that can end a game; the rest are the engine.
 */
export function goalPlan(text: string, commanders: string[] = []): PlanStep[] {
  return readGoal(text, commanders).steps;
}

/** Mechanics the goal says no to ("no sacrifice", "stop their recursion" -> recursion). Pushed down in the feed. */
export function goalAvoid(text: string, commanders: string[] = []): string[] {
  return text.trim() ? readGoal(text, commanders).avoid : [];
}

/** Turns "what do you want this deck to do?" into mechanic keys (same as theme chips), every step of the plan represented early. */
export function goalFeatures(text: string, pool: Card[] = [], given?: GoalRead, commanders: string[] = []): string[] {
  const t = text.toLowerCase();
  if (!t.trim()) return [];
  const out: string[] = [];
  const add = (f: string) => { if (!out.includes(f)) out.push(f); };
  const read = given || readGoal(text, commanders);
  const avoid = new Set(read.avoid);
  // Round-robin over the plan's steps so each step gets a mechanic near the front (goal searches and round 1 use the first few).
  // A step you only want a little of gets its first mechanic in that round, and the rest at the very end.
  const light = new Set(read.light);
  const steps = read.steps.map((x) => x.features), main = steps.map((fs) => fs.filter((f, i) => !light.has(f) || i === 0));
  for (let i = 0; main.some((f) => f[i]); i++) for (const f of main) if (f[i]) add(f[i]);
  // Phrases that span the clause split ("opponents stuff", "extra combat").
  phraseFeatures(read.rest ?? normalizeGoal(text, commanders)).filter((f) => !avoid.has(f) && !light.has(f) && !read.drop?.includes(f)).forEach(add);
  read.light.forEach(add);
  // Creature types: "elves" -> sub:elf, "zombies" -> sub:zombie, when cards with that type exist
  const subs = new Set(pool.flatMap((c) => c.typeLine.split(' // ').flatMap((face) => (face.split(' — ')[1] || '').toLowerCase().split(/\s+/)).filter(Boolean))); // face by face, or a two-faced card makes "creature" a type
  for (const w of read.tribes) if (!pool.length || subs.has(w)) add('sub:' + w);
  for (const raw of t.split(/[^a-z-]+/)) {
    for (const w of singulars(raw)) if (w.length > 2 && subs.has(w) && !NOT_TYPES.has(w)) add('sub:' + w);
  }
  return out;
}

function singulars(w: string): string[] {
  const out = [w];
  if (w.endsWith('ves')) out.push(w.slice(0, -3) + 'f');
  if (w.endsWith('ies')) out.push(w.slice(0, -3) + 'y');
  if (w.endsWith('es')) out.push(w.slice(0, -2));
  if (w.endsWith('s')) out.push(w.slice(0, -1));
  if (w === 'men') out.push('man');
  return out;
}

/**
 * Goal chips ordered by fit: chips the commander's own text fits come first,
 * then by how many pool cards share the chip's mechanics. Ties keep config order.
 */
export function rankChips(chips: string[], commanders: Card[], pool: Card[], featuresOf: (c: Card) => string[]): string[] {
  const cmd = commanders.map((c) => new Set(featuresOf(c)));
  const poolF = pool.map((c) => new Set(featuresOf(c)));
  const score = (chip: string) => {
    const fs = goalFeatures(chip);
    const fits = (set: Set<string>) => fs.some((f) => set.has(f));
    return cmd.filter(fits).length * tuning.goal.chipCommanderWeight + poolF.filter(fits).length;
  };
  return chips.map((c, i) => ({ c, i, s: score(c) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.c);
}

/** The goal fields saved on a deck's vision. */
export function goalVision(text: string, pool: Card[] = [], commanders: string[] = []): { goal?: string; goalFeatures: string[]; goalAvoid?: string[]; goalLight?: string[] } {
  const read = readGoal(text, commanders);
  const avoid = text.trim() ? read.avoid : [];
  return { goal: text.trim() || undefined, goalFeatures: goalFeatures(text, pool, read), goalAvoid: avoid.length ? avoid : undefined, goalLight: read.light.length ? read.light : undefined };
}

/** Chip text compared loosely: case, "&" vs "and", punctuation and a leading "Build around" don't matter. */
export function chipNorm(s: string): string {
  return s.toLowerCase().replace(/^\s*build around\s+/, '').replace(/&/g, ' and ').replace(/[^a-z0-9+]+/g, ' ').trim();
}

/**
 * The goal chip a Challenge theme lands on: the chip with the same name, or one whose mechanics
 * are all the theme's and lead with the same one ("Go-wide tokens" = Tokens). Otherwise the theme is its own chip.
 */
export function challengeChip(theme: string, chips: string[] = tuning.goal.chips): string {
  const n = chipNorm(theme);
  const named = chips.find((c) => chipNorm(c) === n);
  if (named) return named;
  const tf = goalFeatures(theme);
  if (!tf.length) return theme;
  return chips.find((c) => { const cf = goalFeatures(c); return cf.length > 0 && cf[0] === tf[0] && cf.every((f) => tf.includes(f)); }) ?? theme;
}

const goalParts = (goal: string) => goal.split(/\s*,\s*/).filter((p) => p.trim());

/** Whether a chip is already in the goal text (by its name or one of `aliases`, e.g. the Challenge theme it stands for). */
export function chipInGoal(goal: string, chip: string, aliases: string[] = []): boolean {
  const names = new Set([chip, ...aliases].map(chipNorm));
  return goalParts(goal).some((p) => names.has(chipNorm(p)));
}

/** Whether the goal is nothing but these chips ("Reanimator", "Tokens, Stax"). Then the chips themselves show what's on, with no Looking For. */
export function goalIsChips(goal: string, chips: string[]): boolean {
  const names = new Set(chips.map(chipNorm)), parts = goalParts(goal);
  return parts.length > 0 && parts.every((p) => names.has(chipNorm(p)));
}

/** Tapping a chip: removes every part that names it, or adds it once. Never duplicates a theme already there. */
export function toggleGoalChip(goal: string, chip: string, aliases: string[] = []): string {
  const names = new Set([chip, ...aliases].map(chipNorm));
  const parts = goalParts(goal);
  const kept = parts.filter((p) => !names.has(chipNorm(p)));
  return (kept.length < parts.length ? kept : [...parts, chip]).join(', ');
}
