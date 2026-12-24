import { strength as S, type Effect } from '../config/strength';
import type { Card, Deck } from '../data/types';
import { cached } from '../data/cards';
import { spellText } from './roles';

/**
 * How much a card does for its mana, read from its own text: no play data. Each line is worth its effects times how
 * often they happen ("whenever you cast" beats "when it enters"), plus its body and keywords, compared with its cost.
 * strengthIn() then checks the deck: a line that needs Elves, Equipment or enchantments is worth less without them.
 * Rule-based on purpose (no AI calls); numbers in config/strength.ts.
 */

export interface Need { keys: string[]; label: string } // any of these types / subtypes (lowercase)
interface Line { worth: number; needs?: Need; label?: string; repeats: boolean }
export interface Strength {
  v: number; // 0-1: a lot (1) or very little (0) for its mana
  sure: number; // 0-1: how much of the text the rules understood
  label?: string; // its biggest effect ("card draw")
  repeats?: boolean; // and it keeps happening
  missing?: { label: string; have: number }; // what this deck is short on for it to work
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const num = (w?: string) => {
  if (!w) return 1;
  const n = WORDS[w.toLowerCase()] ?? (/^\d+$/.test(w) ? Number(w) : S.scaling);
  return Math.min(n, S.scalingMax);
};
const manaIn = (s: string) => (s.match(/\{([^}]+)\}/g) || []).reduce((a, x) => { const v = x.slice(1, -1); return a + (/^\d+$/.test(v) ? Number(v) : v === 'T' || v === 'Q' ? 0 : v === 'X' ? 2 : 1); }, 0);

/** Rules text with reminder text dropped and the card's own name (or "this creature") written as ~. */
function plain(card: Card): string {
  let t = spellText(card).replace(/\([^)]*\)/g, '');
  const full = card.name.split(' // ')[0];
  const names = [full, ...(full.includes(',') ? [full.split(',')[0]] : [])];
  for (const n of names) t = t.split(n).join('~');
  return t.replace(/\bthis (?:creature|artifact|enchantment|equipment|aura|permanent|vehicle|land|saga|class)\b/gi, '~');
}

/** How often a line happens, and the part that says what it does. */
function rate(line: string, spell: boolean): { n: number; effect: string; repeats: boolean } {
  const O = S.often;
  let effect = line, n = 1, repeats = false;
  const loyal = /^([+\u2212-]?\d+|[\u2212-]X):/.exec(line);
  const act = /^([^."\u2022]*?):\s*(.*)$/s.exec(line);
  if (loyal) {
    const v = Number(loyal[1].replace('\u2212', '-'));
    n = v >= 0 ? O.plus : v <= -6 ? O.ultimate : O.minus;
    effect = line.slice(loyal[0].length); repeats = v >= 0;
  } else if (act && /\{|sacrifice|discard|tap |pay |exile|remove/i.test(act[1])) {
    const cost = act[1], mana = manaIn(cost);
    effect = act[2];
    if (/sacrifice ~|exile ~/i.test(cost)) n = O.sacrificeSelf / (1 + 0.15 * mana);
    else { n = O.activated / (1 + O.activatedMana * mana); repeats = mana <= 3; if (/sacrifice|discard|tap (?:an|two|\w+) untapped/i.test(cost)) n *= 0.7; }
  } else if (/\bat the beginning of\b/i.test(line)) {
    const each = /at the beginning of (?:each|every)/i.test(line);
    n = each ? O.eachTurn : O.upkeep; repeats = true;
  } else if (/\bwhenever\b/i.test(line)) {
    const w = /\bwhenever ([^,]*),?/i.exec(line)![1];
    n = /becomes? blocked|\bblocks?\b|dealt damage/i.test(w) ? O.blocked
      : /combat damage/i.test(w) ? O.combatDamage : /targets? ~|becomes? the target/i.test(w) ? O.targeted : /becomes? tapped/i.test(w) ? O.tapped
        : /\bdies?\b|leaves? the/i.test(w) ? O.dies : /~ enters or attacks/i.test(w) ? O.entersOrAttacks : /(?:~|creature|you) attacks?/i.test(w) ? O.attack : O.cast;
    effect = line.slice(line.toLowerCase().indexOf('whenever') + 9 + w.length); repeats = true;
  } else if (/\bwhen\b/i.test(line)) {
    const w = /\bwhen ([^,]*),?/i.exec(line)![1];
    n = /dies|leaves/i.test(w) ? O.leaves : O.enters;
    effect = line.slice(line.toLowerCase().indexOf('when') + 5 + w.length);
  } else if (/^\s*[IV]+(?:, [IV]+)*\s*\u2014/.test(line)) n = O.chapter;
  if (!spell && /only once each turn|only one of these|first time each turn/i.test(line)) n *= S.oncePerTurn;
  if (/you may pay \{/i.test(effect)) n *= S.mayPay;
  if (/\bif (?:you (?:control|have)|an opponent|that player|there are|this is|~)|\bas long as\b|only if/i.test(line)) n *= S.condition;
  if (/\bif this is the (?:second|third)/i.test(line)) n *= S.rareCondition;
  if (/^if (?!an effect|one or more)[^.]*\binstead\b/i.test(line) && !/\bwould\b/i.test(line)) n *= S.upgrade;
  return { n, effect, repeats };
}

/** What a token is worth: its size (or a mana for a Treasure), times how many. */
function tokenWorth(text: string): number {
  const m = /creates? (?:up to )?(\w+)?/i.exec(text);
  const pt = /(\d+|x)\/(\d+|x)/i.exec(text);
  const each = /for each|equal to|x tokens/i.test(text) || /creates? (?:x|that many)/i.test(text);
  const n = each ? (/lands? you control/i.test(text) ? S.landScaling : S.scaling) : num(m?.[1]);
  const size = pt ? (/x/i.test(pt[0]) ? 6 : Number(pt[1]) + Number(pt[2])) : 0;
  const one = /copy of/i.test(text) ? 2 : pt ? 0.3 + 0.25 * size + (/flying/i.test(text) ? 0.3 : 0) : /treasure/i.test(text) ? 1 : /clue|map|lander/i.test(text) ? 0.8 : 0.5;
  return Math.min(n, S.scalingMax) * one;
}

function effectWorth(e: Effect, m: RegExpExecArray, text: string): number {
  if (e.label === 'tokens' && /create/i.test(text)) return tokenWorth(text.slice(m.index));
  if (e.label === 'removal' && /damage/i.test(m[0])) {
    const d = /deals? (\w+)(?: damage)|damage equal/i.exec(text);
    return Math.min(3, 0.55 * (d?.[1] ? num(d[1]) : S.scaling));
  }
  if (e.label === 'a small pump') {
    const p = /\+(\d+|x)\/\+(\d+|x)/i.exec(text);
    const base = e.v * (p ? Math.max(1, Math.min(4, num(p[1]))) : 2);
    return /double|x\/\+x/i.test(text) ? base * 0.8 : base;
  }
  return e.v + (e.per ? e.per * num(m[1]) : 0);
}

/* ---------- What the text needs from the rest of the deck ---------- */

const NOT_TYPES = new Set(('Forest Island Swamp Mountain Plains Treasure Food Clue Map Blood Lander Then If When Whenever You Your Each Target Until The That It Its They Those This At As '
  + 'Equip Ward Landfall Constellation Create Search Return Exile Destroy Draw Add Put Other Another Choose Phyrexian Commander Role Ring Class Level').split(' '));
const TYPE_NEED = /(?:whenever (?:you cast|~ or another|another|an?|one or more)|for each|number of|other|another|with an?|search your library for an?) (?:\w+ ){0,3}?(artifact|enchantment|instant|sorcery|equipment|aura|planeswalker|vehicle)s?\b[^.,]*/i;
const single = (w: string) => w.replace(/lves$/, 'lf').replace(/rves$/, 'rf').replace(/ies$/, 'y').replace(/(ch|sh|x|ss)es$/, '$1').replace(/([^s])s$/, '$1').toLowerCase();

/** Types a card hands out rather than asks for: "becomes a 2/2 Robot Villain creature", "are Zombies in addition to their other types", "except it's a Spirit", "amass Orcs". */
const GIVES_TYPE = /\bbecomes? (?:an? |\d|x\/)[^."]*|(?:\bis|\bare|'s|'re) [^.,"]*\bin addition to (?:its|their) other[^.,"]*|\bexcept (?:it's|it is|they're|its|the token)\b[^."]*|\bamass \w+/gi;

function needsOf(line: string, own: string): Need | undefined {
  // Making tokens of a type isn't needing it; neither is removing or taxing an opponent's cards.
  const t = line.replace(GIVES_TYPE, '').replace(/creates? [^.]*?tokens?[^.]*/gi, '').replace(/[^.]*(?:destroy|exile|counter) (?:up to \w+ )?(?:other )?target[^.]*/gi, '').replace(/[^.]*opponent[^.]*/gi, '');
  const subs = [...t.matchAll(/(?<=[a-z,~}] )([A-Z][a-z]{2,})\b/g)].map((m) => m[1]).filter((w) => !NOT_TYPES.has(w));
  if (subs.length) {
    const keys = [...new Set(subs.map(single))];
    const known = keys.filter((k) => own.includes(k) || knownTypes.has(k));
    if (known.length) return { keys: known, label: subs[keys.indexOf(known[0])]?.replace(/s$/, '') ?? known[0] };
  }
  const m = TYPE_NEED.exec(t);
  if (!m) return undefined;
  const keys = [...new Set([...m[0].matchAll(/\b(artifact|enchantment|instant|sorcery|equipment|aura|planeswalker|vehicle)/gi)].map((x) => x[1].toLowerCase()))];
  return { keys, label: keys[0] };
}

/** Subtypes seen on real type lines (so a capitalized name in the text isn't taken for a type). */
const knownTypes = new Set<string>();
const subtypes = (typeLine: string) => typeLine.split(' // ').flatMap((x) => (x.split(' \u2014 ')[1] || '').split(' ')).filter(Boolean).map((x) => x.toLowerCase());

/* ---------- Reading a card ---------- */

interface Read { lines: Line[]; flat: number; sure: number }
const readCache = new WeakMap<Card, Read>();
function read(card: Card): Read {
  const hit = readCache.get(card);
  if (hit) return hit;
  for (const s of subtypes(card.typeLine)) knownTypes.add(s);
  const type = card.typeLine.split(' // ')[0];
  const spell = /\b(?:Instant|Sorcery)\b/.test(type);
  const own = card.typeLine.toLowerCase();
  let flat = 0, understood = 0, total = 0;
  if (/\bCreature\b/.test(type)) {
    const p = Number(card.power), t = Number(card.toughness);
    const size = card.power === undefined ? card.mv * 1.8 : Number.isFinite(p) && Number.isFinite(t) ? p + t : S.starBody;
    flat += S.body * size;
  }
  const lines: Line[] = [];
  let modes: number[] = [], modeLine: Line | undefined;
  const flushModes = () => {
    if (modeLine) { modes.sort((a, b) => b - a); modeLine.worth = modes.reduce((a, x, i) => a + (i ? x * S.modal : x), 0); lines.push(modeLine); }
    modes = []; modeLine = undefined;
  };
  let modeRate = 1, modeRepeats = false;
  for (const raw of plain(card).split('\n')) {
    let line = raw.trim().replace(/^(?!I|V)[A-Z][\w' ]{2,30} \u2014 (?=[A-Z{])/, '');
    if (!line || /^\/\/$/.test(line)) continue;
    const bullet = /^(?:\u2022|\+ (?:\{[^}]+\})+ \u2014)/.test(line);
    if (!bullet) flushModes();
    // A line of keywords: "Flying, haste".
    if (!bullet && line.length < 60 && !/[.:]/.test(line.replace(/\{[^}]*\}/g, ''))) {
      const equip = /^equip\b(?! legendary)/i.test(line);
      if (equip) { flat -= S.equipCost * Math.max(0, manaIn(line) - 1); continue; }
      const kws = Object.keys(S.keywords).filter((k) => new RegExp(`\\b${k}\\b`, 'i').test(line));
      if (kws.length || /^(?:enchant|equip) /i.test(line)) { for (const k of kws) flat += S.keywords[k]; continue; }
    }
    if (/choose (?:one|two|any|up to)[^.]*$|choose one or/i.test(line)) { const r = rate(line, spell); modeRate = r.n; modeRepeats = r.repeats; continue; }
    line = line.replace(/^\u2022 /, '');
    const { n, effect, repeats } = rate(line, spell);
    const mult = bullet ? n * modeRate : n;
    for (const d of S.drawbacks) if (d.re.test(line)) flat += d.v;
    if (/^as an additional cost/i.test(line)) continue;
    let worth = 0, best = 0, label: string | undefined;
    const seen = new Set<string>();
    let rest = effect;
    for (const e of S.effects) {
      if (seen.has(e.label)) continue;
      const m = e.re.exec(rest);
      if (!m) continue;
      seen.add(e.label);
      let w = effectWorth(e, m, rest);
      if (e.label === 'a small pump' && /until end of turn/i.test(rest)) w *= Math.min(1, S.often.pump / mult);
      worth += w;
      if (w > best) { best = w; label = e.label; }
      // Text used once isn't read again as something else ("exile target creature", then "exile").
      rest = rest.slice(0, m.index) + ' ; ' + rest.slice(m.index + m[0].length);
    }
    const weight = Math.min(1, line.length / 40);
    total += weight;
    if (seen.size) understood += weight; else worth = S.unread / Math.max(1, mult / 1.5);
    worth *= mult;
    if (bullet) { modes.push(worth); if (!modeLine || worth >= Math.max(...modes)) modeLine = { worth, label, repeats: modeRepeats || repeats, needs: needsOf(line, own) }; }
    else lines.push({ worth, label, repeats: (repeats || (!spell && n === 1 && !/\bwhen\b/i.test(line))) && !/until end of turn/i.test(spell ? line : ''), needs: needsOf(line, own) });
  }
  flushModes();
  const out = { lines, flat, sure: total ? understood / total : 1 };
  readCache.set(card, out);
  return out;
}

/* ---------- The deck side ---------- */

interface Supply { spells: number; n: Map<string, number>; names: Set<string> }
const supplyCache = new WeakMap<Deck, Supply>();
/** Cards of each type and subtype in the deck (making tokens of a type counts), commanders included. */
function supplyOf(deck: Deck): Supply {
  const hit = supplyCache.get(deck);
  if (hit) return hit;
  const n = new Map<string, number>(), names = new Set<string>();
  let spells = 0, missing = false;
  const main = deck.cards.filter((c) => c.board === 'main');
  for (const [name, qty] of [...deck.commanders.map((x) => [x, 1] as const), ...main.map((c) => [c.name, c.qty] as const)]) {
    const c = cached(name);
    if (!c) { missing = true; continue; }
    if (c.isLand) continue;
    names.add(c.name);
    spells += qty;
    for (const k of typeKeys(c)) n.set(k, (n.get(k) || 0) + qty);
  }
  const out = { spells, n, names };
  if (!missing) supplyCache.set(deck, out); // cards still loading: count again next time
  return out;
}
const keyCache = new WeakMap<Card, Set<string>>();
function typeKeys(c: Card): Set<string> {
  let k = keyCache.get(c);
  if (k) return k;
  k = new Set(c.typeLine.toLowerCase().split(/[^a-z'-]+/).filter(Boolean));
  for (const m of c.oracle.matchAll(/creates? [^.]*?([A-Z][a-z]+(?: [A-Z][a-z]+)*) (?:artifact |enchantment )*creature tokens?/g)) for (const w of m[1].split(' ')) k.add(w.toLowerCase());
  keyCache.set(c, k);
  return k;
}

const costOf = (card: Card) => card.mv + S.xMana * (card.manaCost.split(' // ')[0].match(/\{X\}/g)?.length ?? 0);
const total = (worth: number, mv: number) => {
  const fair = S.baseCost + S.perMana * mv;
  return 1 / (1 + Math.exp(-S.slope * (Math.log(Math.max(0.15, worth) / fair) - S.center)));
};
const topLine = (lines: Line[]) => lines.reduce<Line | undefined>((a, l) => (l.label && (!a || l.worth > a.worth) ? l : a), undefined);
const strengthCache = new WeakMap<Card, Strength>();

/** What the card does for its mana, in any deck. */
export function strengthOf(card: Card): Strength {
  let s = strengthCache.get(card);
  if (s) return s;
  const r = read(card), top = topLine(r.lines);
  s = { v: total(r.flat + r.lines.reduce((a, l) => a + l.worth, 0), costOf(card)), sure: r.sure, label: top?.label, repeats: top?.repeats };
  strengthCache.set(card, s);
  return s;
}

/** ...and in this deck: lines that need a kind of card count by how many of them the deck has. */
export function strengthIn(card: Card, deck: Deck): Strength {
  const base = strengthOf(card), r = read(card), U = S.support;
  if (!r.lines.some((l) => l.needs)) return base;
  const sup = supplyOf(deck);
  if (sup.spells < U.minSpells) return base;
  const enough = Math.max(3, U.share * sup.spells);
  let worth = r.flat, missing: Strength['missing'], lost = 0;
  for (const l of r.lines) {
    if (!l.needs) { worth += l.worth; continue; }
    const have = l.needs.keys.reduce((a, k) => a + (sup.n.get(k) || 0) - (sup.names.has(card.name) && typeKeys(card).has(k) ? 1 : 0), 0);
    const x = Math.max(0, have) / enough;
    const w = l.worth * (x < 1 ? U.floor + (1 - U.floor) * x : 1 + U.bonus * Math.min(1, x - 1));
    worth += w;
    if (x < 0.6 && l.worth - w > lost) { lost = l.worth - w; missing = { label: l.needs.label, have: Math.max(0, have) }; }
  }
  return { ...base, v: total(worth, costOf(card)), missing };
}

/** Share of the grade that play data gets: less for cards too new to have been played much, or with none at all. */
export function playShareOf(card: Card, hasPlays: boolean, now = Date.now()): number {
  if (!hasPlays) return S.noPlayShare;
  const born = card.released ? Date.parse(card.released) : NaN;
  if (!Number.isFinite(born)) return S.playShare;
  return S.playShare * (S.newPlayFloor + (1 - S.newPlayFloor) * clamp01((now - born) / (S.newDays * 86400e3)));
}

/** Play data and what the card does, as one 0-1 number. Text the rules can't read counts less. */
export function meritOf(card: Card, pop: number, hasPlays: boolean, s: Strength): number {
  const p = playShareOf(card, hasPlays), t = (1 - p) * Math.max(S.sureFloor, s.sure);
  return (p * pop + t * s.v) / (p + t);
}

/** "A lot for 3 mana: repeatable card draw". */
export function strengthWords(card: Card, s: Strength): string {
  const mana = /\{X\}/.test(card.manaCost) ? 'its mana' : `${Math.round(card.mv)} mana`;
  const rep = s.repeats && s.label && !/doubling|slowing|off you|drops|pump|cheaper|combats|as big/.test(s.label);
  const what = s.label ? ': ' + (rep ? 'repeatable ' + s.label.replace(/^an? /, '') : s.label) : '';
  if (s.missing) return `Needs ${plural(s.missing.label)}, and this deck has ${s.missing.have || 'none'}`;
  if (s.sure < 0.5 && !s.label) return 'A rough score, since the app can\'t read all of its text';
  return (s.v >= 0.62 ? `Does a lot for ${mana}` : s.v >= 0.38 ? `Fair for ${mana}` : `Not much for ${mana}`) + what;
}
const plural = (w: string) => {
  const c = w.charAt(0).toUpperCase() + w.slice(1);
  return /equipment$/i.test(c) ? c : /lf$/.test(c) ? c.slice(0, -1) + 'ves' : /[^aeiou]y$/.test(c) ? c.slice(0, -1) + 'ies' : /s$/.test(c) ? c : c + 's';
};
