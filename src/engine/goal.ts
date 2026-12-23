import { tuning } from '../config/tuning';
import type { Card } from '../data/types';
import { cached } from '../data/cards';
import { themesOf, isBroadTheme, themeOfFeature } from './themes';
import { isWinTheme } from '../config/gamePlan';

export interface PlanStep { text: string; features: string[]; role: 'engine' | 'finisher' }

const FINISH = /\b(swing|win|kill (?:them|everyone|the table|people|opponents|my opponents)|finish|attack|beat|overrun|alpha|one[- ]shot|close (it|the game)|drain|burn (them|everyone)|lethal|take over)/;

const strip = (p: string) => p.replace(/['\u2018\u2019]/g, '');
const esc = (p: string) => p.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** Mechanics one phrase asks for: Scryfall otags first, then text themes. `t` is normalized text. */
function phraseFeatures(t: string): string[] {
  const starts = (p: string) => new RegExp('(^|[^a-z])' + esc(strip(p))).test(t); // phrase at the start of a word
  const found = new Map<string, number>(); // feature -> longest phrase that matched it (longer = more specific)
  const hit = (f: string, len: number) => found.set(f, Math.max(found.get(f) || 0, len));
  for (const [phrase, ts] of Object.entries(tuning.goal.otags)) if (starts(phrase)) ts.forEach((x) => hit('otag:' + x, phrase.length));
  for (const tag of tuning.steering.otags) if (starts(tag.replace(/-/g, ' ')) || starts(tag)) hit('otag:' + tag, tag.length);
  for (const [phrase, feats] of Object.entries(tuning.goal.keywords)) if (starts(phrase)) feats.forEach((f) => hit(f, phrase.length));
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

/** "sacrafice" -> "sacrifice", "vehicals" -> "vehicles": a word within one letter (two for long words) of exactly one deck word. */
function fixWord(w: string): string {
  const L = lex();
  if (w.length < 5 || w.startsWith(CMDR) || L.words.has(w) || L.stems.some((s) => w.startsWith(s))) return w;
  // "cheaply", "passively": adverbs are never deck words, so never "fix" them into one ("cheat", "massive").
  if (/ly$/.test(w)) return w;
  const max = w.length >= 8 ? 2 : 1;
  let best = '', bestD = max + 1, tie = false;
  for (const k of L.long) {
    if (k[0] !== w[0]) continue; // typos almost never change the first letter
    // compare against the start of the word too, so "sacraficing" finds "sacrifice"
    const d = Math.min(dist(w, k, max), w.length > k.length ? dist(w.slice(0, k.length), k, max) : max + 1);
    if (d < bestD) { best = k; bestD = d; tie = false; } else if (d === bestD && k !== best) tie = true;
  }
  return bestD <= max && !tie ? best : w;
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

/** "fuel Kamber": the named commander's own themes (Kamber: opponents' creatures dying, Blood tokens). */
function commanderSteps(p: string, commanders: string[]): string[] {
  const out: string[] = [];
  for (const m of p.matchAll(/qqcmdr([a-d])/g)) {
    const c = cached(commanders['abcd'.indexOf(m[1])] || '');
    if (c) for (const k of themesOf(c)) if (!isBroadTheme(k) && !out.includes('theme:' + k)) out.push('theme:' + k);
  }
  return out;
}

/** Lower case, no apostrophes, commander names out, typos fixed, slang rewritten to the words the phrase lists know. */
export function normalizeGoal(text: string, commanders: string[] = []): string {
  let t = strip(text.toLowerCase()).replace(/&/g, ' and ').replace(/\s+/g, ' ');
  t = forgetCommanders(t, commanders);
  t = t.replace(/[a-z]+/g, fixWord);
  const L = lex();
  return t.replace(L.syn, (_m, pre: string, v: string) => pre + (L.synMap.get(v) ?? v));
}

// "no sacrifice", "without combos", "I don't want to attack", "not by milling myself": what follows is unwanted.
const NEGATE = /\b(?:no|not|without|dont|do not|doesnt|does not|never|avoid|stop|hate|hating|anti|against|shut down|instead of)\b/;
// Negations aimed at opponents ("stop their recursion", "hate on graveyard decks") ask for hate, not avoidance.
const AGAINST = /\b(?:stop|hate|hating|anti|against|shut down)\b/;
// Asked for even inside "stop them ...": these ARE the stopping.
const DENIAL = new Set(['otag:graveyard-hate', 'otag:counterspell', 'role:counter', 'otag:tax', 'theme:stax', 'otag:symmetrical', 'role:removal', 'otag:spot-removal', 'role:wipe', 'otag:board-wipe', 'otag:pillowfort', 'otag:hand-disruption', 'otag:fog']);
const HATE: [RegExp, string][] = [[/^(?:otag:(?:self-mill|reanimate|recursion)|theme:graveyard)$/, 'otag:graveyard-hate'], [/^(?:theme:spells|otag:cast-trigger)$/, 'otag:counterspell']];
const LEAD = /\b(i want to|id like to|i wanna|my deck should|the deck should|want to)\b/g;
const SPLIT = /[,;.!]|\b(?:and then|then|before|after|so that|so|until|while|to|and|by|into)\b/;

export interface GoalRead { steps: PlanStep[]; avoid: string[]; tribes: string[]; rest?: string } // rest: the normalized text minus give/kill-small parts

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

/** The phrase-list reading: steps, plus mechanics the text says no to. */
export function phraseRead(text: string, commanders: string[] = []): GoalRead {
  const avoid = new Set<string>();
  const steps: PlanStep[] = [];
  const t = normalizeGoal(text, commanders);
  let rest = t;
  for (let clause of t.split(/[,;.!:]|\bbut\b|\bjust\b|\binstead\b/)) {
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
        if (h) { if (!wanted.includes(h[1])) wanted.push(h[1]); avoid.add(f); } else if (!wanted.includes(f)) avoid.add(f);
        if (hate && f === 'otag:graveyard-hate') ['otag:self-mill', 'otag:reanimate', 'otag:recursion', 'theme:graveyard'].forEach((x) => avoid.add(x));
      }
      if (wanted.length) steps.push({ text: rest.trim(), features: wanted, role: 'engine' });
    }
    for (const p of pos.split(SPLIT).map((x) => x?.trim()).filter((x): x is string => !!x && x.length > 1)) {
      // The named commander's mechanics come right after the step's own lead, so goal searches reach them.
      const own = phraseFeatures(p), cmd = commanderSteps(p, commanders);
      const features = [...new Set([...own.slice(0, 1), ...cmd, ...own.slice(1)])].filter((f) => !avoid.has(f));
      if (features.length) steps.push({ text: p.replace(/qqcmdr[a-d]/g, 'your commander'), features, role: 'engine' });
    }
  }
  for (const x of steps) if (FINISH.test(x.text)) x.role = 'finisher';
  // No step says how it wins: the last one that can end a game does ("Voltron, Blink" wins with Voltron, never with Blink).
  if (steps.length > 1 && !steps.some((x) => x.role === 'finisher')) {
    // A step's own theme is its first theme: feature (Voltron's first tag is Equipment). Ramp is a means, whatever it ramps into.
    const canWin = (x: PlanStep) => !/^(?:role:|otag:land-ramp$)/.test(x.features[0]) && isWinTheme(themeOfFeature(x.features.find((f) => f.startsWith('theme:')) ?? x.features[0]));
    const last = steps.filter(canWin).pop();
    if (last) last.role = 'finisher';
  }
  return { steps: steps.map((x) => ({ ...x, features: x.features.filter((f) => !avoid.has(f)) })).filter((x) => x.features.length), avoid: [...avoid], tribes: [], rest };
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
  const steps = read.steps.map((x) => x.features);
  for (let i = 0; steps.some((f) => f[i]); i++) for (const f of steps) if (f[i]) add(f[i]);
  // Phrases that span the clause split ("opponents stuff", "extra combat").
  phraseFeatures(read.rest ?? normalizeGoal(text, commanders)).filter((f) => !avoid.has(f)).forEach(add);
  // Creature types: "elves" -> sub:elf, "zombies" -> sub:zombie, when cards with that type exist
  const subs = new Set(pool.flatMap((c) => (c.typeLine.split(' — ')[1] || '').toLowerCase().split(/\s+/).filter(Boolean)));
  for (const w of read.tribes) if (!pool.length || subs.has(w)) add('sub:' + w);
  for (const raw of t.split(/[^a-z-]+/)) {
    for (const w of singulars(raw)) if (w.length > 2 && subs.has(w)) add('sub:' + w);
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
export function goalVision(text: string, pool: Card[] = [], commanders: string[] = []): { goal?: string; goalFeatures: string[]; goalAvoid?: string[] } {
  const read = readGoal(text, commanders);
  const avoid = text.trim() ? read.avoid : [];
  return { goal: text.trim() || undefined, goalFeatures: goalFeatures(text, pool, read), goalAvoid: avoid.length ? avoid : undefined };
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

/** Tapping a chip: removes every part that names it, or adds it once. Never duplicates a theme already there. */
export function toggleGoalChip(goal: string, chip: string, aliases: string[] = []): string {
  const names = new Set([chip, ...aliases].map(chipNorm));
  const parts = goalParts(goal);
  const kept = parts.filter((p) => !names.has(chipNorm(p)));
  return (kept.length < parts.length ? kept : [...parts, chip]).join(', ');
}
