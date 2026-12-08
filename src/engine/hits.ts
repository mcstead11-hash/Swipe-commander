import type { Card, Color, Deck } from '../data/types';
import { cached } from '../data/cards';
import { TRIBE_TYPES } from '../config/themes';

/**
 * "Hits" (Matt 2026-12-08): for a card that cares about a kind of card ("Whenever you cast an Aura,
 * Equipment, or Vehicle spell", landfall, tribal lords, "for each artifact you control"...), how many
 * cards in the deck it counts. Rule-based: card text is parsed into a card filter, strictly. Any word
 * the parser doesn't know makes it give up on that clause, so a card shows nothing rather than a wrong number.
 * Pure and cached per card text; the Deck tab computes it once per deck change, never on the swipe path.
 */

/** One "kind of card": every listed part must hold (an AND); a clause is a list of these (an OR). */
export interface Alt {
  types: string[]; notTypes: string[];
  subs: string[]; notSubs: string[];
  supers: string[]; notSupers: string[];
  colors: Color[]; colorless?: boolean; multi?: boolean; mono?: boolean;
  mvMin?: number; mvMax?: number; powMin?: number; powMax?: number; touMin?: number; touMax?: number;
  keyword?: string;
  /** historic = artifact, legendary or Saga; outlaw = Assassin, Mercenary, Pirate, Rogue or Warlock. */
  group?: 'historic' | 'outlaw';
  noun: boolean;
}

export type Role = 'input' | 'output' | 'scale';

export interface Clause {
  /** Plain words for what it counts, e.g. "Aura, Equipment, or Vehicle spells". */
  label: string;
  /** spell = cast or cost clause (lands never count); permanent = on the battlefield. */
  ctx: 'spell' | 'permanent';
  /**
   * Matt 2026-12-08, "if I do what this card says, how many Ys are possible?":
   * output = what the effect reaches (tutor and graveyard-recursion targets);
   * input = what sets it off (cast / enters / dies / attacks triggers, "if you control" conditions);
   * scale = what it counts or affects on its own ("for each artifact you control", lords, cost reducers, attached, cheaper equip).
   * When a card has outputs, the Hits number is the outputs; inputs show as a quiet "Triggered by" line.
   */
  role: Role;
  alts: Alt[];
}

const TYPES = ['artifact', 'creature', 'enchantment', 'instant', 'sorcery', 'planeswalker', 'land', 'battle', 'kindred'];
const SUPERS = ['legendary', 'snow', 'basic'];
const COLORS: Record<string, Color> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const KEYWORDS = ['flying', 'trample', 'haste', 'vigilance', 'lifelink', 'deathtouch', 'reach', 'menace', 'defender', 'first strike', 'double strike', 'hexproof', 'indestructible', 'flash', 'changeling'];
const OUTLAWS = ['assassin', 'mercenary', 'pirate', 'rogue', 'warlock'];
const EXTRA_SUBS = [
  // noncreature subtypes
  'aura', 'equipment', 'vehicle', 'saga', 'curse', 'shrine', 'cartouche', 'class', 'room', 'case', 'background', 'rune', 'shard', 'role',
  'gate', 'desert', 'cave', 'sphere', 'lesson', 'trap', 'arcane', 'adventure', 'forest', 'island', 'mountain', 'plains', 'swamp',
  'clue', 'food', 'treasure', 'blood', 'map', 'powerstone', 'fortification', 'mount', 'spacecraft', 'planet',
  // creature types not in the theme list
  'artificer', 'barbarian', 'bard', 'berserker', 'druid', 'ranger', 'scout', 'mercenary', 'nomad', 'citizen', 'peasant', 'noble',
  'detective', 'kirin', 'moonfolk', 'nightmare', 'god', 'demigod', 'hound', 'horse', 'ox', 'boar', 'crab', 'dryad', 'nymph', 'centaur',
  'cyclops', 'gargoyle', 'homunculus', 'incarnation', 'juggernaut', 'manticore', 'praetor', 'processor', 'scion', 'spawn', 'drone',
  'salamander', 'thrull', 'whale', 'wraith', 'yeti', 'servo', 'archer', 'nightstalker', 'minion', 'hippo', 'badger', 'raccoon', 'bison',
  'camel', 'elk', 'mole', 'squid', 'jellyfish', 'starfish', 'unicorn', 'chimera', 'harpy', 'hag', 'sorcerer', 'coward', 'employee',
  'astartes', 'robot', 'alien', 'doctor', 'clown', 'toy', 'gremlin', 'imp', 'efreet', 'beeble', 'atog', 'avatar', 'specter', 'sliver',
  'bringer', 'army', 'warlock', 'assassin', 'pirate', 'rogue', 'egg', 'archon', 'dauthi', 'eldrazi', 'flagbearer',
];
const SUBS = new Set([...TRIBE_TYPES, ...EXTRA_SUBS]);
const IRREGULAR: Record<string, string> = { fungi: 'fungus', mice: 'mouse', sorceries: 'sorcery', allies: 'ally', equipment: 'equipment', merfolk: 'merfolk', kithkin: 'kithkin', djinn: 'djinn', moonfolk: 'moonfolk' };
/** Words that carry no meaning for the filter. */
const FILLER = new Set(['a', 'an', 'another', 'other', 'nontoken', 'each', 'the', '~', 'spell', 'spells']);

const NUM: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const num = (w: string) => (w in NUM ? NUM[w] : /^\d+$/.test(w) ? +w : NaN);

/** Singular form if the word is a known type/subtype, else null. */
function known(w: string): { kind: 'type' | 'sub' | 'super'; v: string } | null {
  const cands = [w, IRREGULAR[w], w.replace(/ies$/, 'y'), w.replace(/ves$/, 'f'), w.replace(/es$/, ''), w.replace(/s$/, '')].filter(Boolean) as string[];
  for (const c of cands) {
    if (TYPES.includes(c) || c === 'tribal') return { kind: 'type', v: c === 'tribal' ? 'kindred' : c };
    if (SUPERS.includes(c)) return { kind: 'super', v: c };
    if (SUBS.has(c)) return { kind: 'sub', v: c };
  }
  return null;
}

const emptyAlt = (): Alt => ({ types: [], notTypes: [], subs: [], notSubs: [], supers: [], notSupers: [], colors: [], noun: false });

/** "with mana value 4 or greater", "with power 3 or less", "with flying". False = didn't understand it. */
function qualifier(alt: Alt, q: string): boolean {
  q = q.trim();
  if (!q) return true;
  let m = q.match(/^with (mana value|converted mana cost|power|toughness) (\w+) or (greater|more|less|fewer)$/);
  if (m) {
    if (m[2] === 'x') return true; // "mana value X or less": any
    const n = num(m[2]);
    if (Number.isNaN(n)) return false;
    const up = m[3] === 'greater' || m[3] === 'more';
    if (m[1] === 'power') { if (up) alt.powMin = n; else alt.powMax = n; }
    else if (m[1] === 'toughness') { if (up) alt.touMin = n; else alt.touMax = n; }
    else if (up) alt.mvMin = n; else alt.mvMax = n;
    return true;
  }
  m = q.match(/^with ([a-z ]+)$/);
  if (m && KEYWORDS.includes(m[1])) { alt.keyword = m[1]; return true; }
  return false;
}

/** One alternative's words ("noncreature", "white creature", "Elves") into an Alt. Null = unsure. */
function altOf(words: string[]): Alt | null {
  const a = emptyAlt();
  for (const raw of words) {
    const w = raw.replace(/^non-/, 'non');
    if (FILLER.has(w)) continue;
    if (w in COLORS) { a.colors.push(COLORS[w]); continue; }
    if (w === 'colorless') { a.colorless = true; continue; }
    if (w === 'multicolored') { a.multi = true; continue; }
    if (w === 'monocolored') { a.mono = true; continue; }
    if (w === 'historic' || w === 'outlaw' || w === 'outlaws') { a.group = w.startsWith('outlaw') ? 'outlaw' : 'historic'; a.noun = true; continue; }
    if (w === 'permanent' || w === 'permanents') { a.noun = true; a.notTypes.push('instant', 'sorcery'); continue; }
    if (w.startsWith('non')) {
      const k = known(w.slice(3));
      if (!k) return null;
      (k.kind === 'type' ? a.notTypes : k.kind === 'sub' ? a.notSubs : a.notSupers).push(k.v);
      continue;
    }
    const k = known(w);
    if (!k) return null;
    if (k.kind === 'super') { a.supers.push(k.v); continue; }
    (k.kind === 'type' ? a.types : a.subs).push(k.v);
    a.noun = true;
  }
  return a;
}

const hasModifier = (a: Alt) => !!(a.notTypes.length || a.notSubs.length || a.supers.length || a.notSupers.length || a.colors.length
  || a.colorless || a.multi || a.mono || a.mvMin !== undefined || a.mvMax !== undefined || a.keyword);

/**
 * A noun phrase ("an Aura, Equipment, or Vehicle", "another nontoken creature with power 4 or greater",
 * "white or blue creature", "noncreature, nonland permanent") into its alternatives. Null = unsure.
 */
export function parsePhrase(phrase: string, ctx: Clause['ctx']): Alt[] | null {
  let p = phrase.toLowerCase().trim().replace(/^(?:one or more|each|any number of) /, '').replace(/\s+/g, ' ');
  if (/\b(token|tokens|card|cards|opponent|opponents|attacking|blocking|tapped|untapped|commander|named)\b/.test(p)) return null;
  // Trailing qualifier ("with mana value 5 or greater") applies to every alternative.
  let q = '';
  const wi = p.indexOf(' with ');
  if (wi >= 0) { q = p.slice(wi); p = p.slice(0, wi); } else if (p.startsWith('with ')) { q = p; p = ''; }
  // A list that ends in "or" (Aura, Equipment, or Vehicle) is an OR list; plain commas (nonland, noncreature) stack up.
  const isList = /(?:,? or |,? and\/or |,? and )/.test(p);
  const parts = isList ? p.split(/,? (?:and\/or|or|and) |, /) : [p.replace(/,/g, '')];
  const alts: Alt[] = [];
  for (const part of parts) {
    const a = altOf(part.split(' ').filter(Boolean));
    if (!a) return null;
    alts.push(a);
  }
  // "white or blue creature": a noun-less alternative borrows the last one's noun.
  const last = alts[alts.length - 1];
  for (const a of alts) {
    if (a.noun || a === last || !last.noun) continue;
    a.types.push(...last.types); a.subs.push(...last.subs); a.group = last.group; a.noun = true;
  }
  for (const a of alts) {
    if (!qualifier(a, q)) return null;
    // A bare "spell" / "permanent" counts nearly everything, which says nothing.
    if (!a.noun && !hasModifier(a)) return null;
    if (ctx === 'permanent' && !a.noun && !a.types.length && !hasModifier(a)) return null;
  }
  if (ctx === 'permanent' && alts.every((a) => !a.noun && !a.notTypes.length)) return null;
  if (alts.some((a) => a.noun && !a.types.length && !a.subs.length && !a.group && a.notTypes.length <= 2 && !hasModifier({ ...a, notTypes: [] }))) return null; // bare "permanent"
  return alts;
}

const pluralize = (s: string) => s
  .replace(/\b(sorcery|ally)\b$/i, (w) => w.slice(0, -1) + 'ies')
  .replace(/\b(elf|dwarf|wolf|werewolf)\b$/i, (w) => w.slice(0, -1) + 'ves')
  .replace(/\b([A-Za-z]+[^s])\b$/, (w) => (/^(equipment|merfolk|kithkin|djinn)$/i.test(w) ? w : /(x|ch|sh)$/i.test(w) ? w + 'es' : w + 's'));

function cleanLabel(phrase: string, plural: boolean): string {
  let s = phrase.trim().replace(/^~,? (?:or|and\/or|and) /, '').replace(/^(?:one or more|a|an|another|each|any number of) /i, '').replace(/^other /i, '').replace(/~/g, '').trim();
  if (!plural) {
    // Pluralize each noun in the list ("creature or artifact" -> "creatures or artifacts"), not the "with" part.
    const wi = s.indexOf(' with ');
    const head = wi >= 0 ? s.slice(0, wi) : s;
    s = head.split(/(,? (?:or|and\/or|and) |, )/).map((part, i) => (i % 2 ? part : pluralize(part))).join('') + (wi >= 0 ? s.slice(wi) : '');
  }
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Clause patterns, tried on each sentence of the card's own text. */
const PATTERNS: { re: RegExp; ctx: Clause['ctx']; role: Role; label: (m: RegExpMatchArray) => string; phrase: (m: RegExpMatchArray) => string }[] = [
  // Whenever you cast an instant or sorcery spell, ... / a spell with mana value 5 or greater
  { re: /\bwhenever you cast (?:or copy )?(?:your (?:first|second) )?(.+?) spells?((?: with [^,.]+?)?)(?:,|$)/i, ctx: 'spell', role: 'input',
    phrase: (m) => m[1] + m[2], label: (m) => (/^an? ?$/i.test(m[1].trim()) ? 'Spells' + m[2] : cleanLabel(m[1], true) + ' spells' + m[2]) },
  // Artifact spells you cast cost {1} less
  { re: /^(?:each )?(.+?) spells you cast (?:cost|have)\b/i, ctx: 'spell', role: 'scale', phrase: (m) => m[1], label: (m) => cleanLabel(m[1], true) + ' spells' },
  // Whenever another creature you control enters / Landfall
  { re: /\bwhenever (.+?) (?:you control )?enters?\b(?! the battlefield under an opponent's control)/i, ctx: 'permanent', role: 'input',
    phrase: (m) => m[1].replace(/ you control$/i, ''), label: (m) => cleanLabel(m[1].replace(/ you control$/i, ''), /\bone or more\b/i.test(m[1])) },
  // Whenever a Dragon you control attacks / one or more Pirates you control attack
  { re: /\bwhenever (.+?) you control attacks?\b/i, ctx: 'permanent', role: 'input', phrase: (m) => m[1], label: (m) => cleanLabel(m[1], /\bone or more\b/i.test(m[1])) },
  // Whenever another creature you control dies
  { re: /\bwhenever (.+?) (?:you control )?(?:dies|die|is put into a graveyard from the battlefield)\b/i, ctx: 'permanent', role: 'input',
    phrase: (m) => m[1].replace(/ you control$/i, ''), label: (m) => cleanLabel(m[1].replace(/ you control$/i, ''), /\bone or more\b/i.test(m[1])) },
  // Other Elves you control get +1/+1 / Creatures you control have trample
  { re: /^(?:each )?(?:other )?(.+?) you control (?:get|gets|have|has)\b/i, ctx: 'permanent', role: 'scale', phrase: (m) => m[1], label: (m) => cleanLabel(m[1], !/^each /i.test(m[0])) },
  // for each artifact you control / equal to the number of Elves you control
  { re: /\b(?:for each|the number of) (?:other )?(.+?) you control\b/i, ctx: 'permanent', role: 'scale', phrase: (m) => m[1], label: (m) => cleanLabel(m[1], /number of/i.test(m[0])) },
  // for each Aura and Equipment attached to it
  { re: /\bfor each (.+?) attached to\b/i, ctx: 'permanent', role: 'scale', phrase: (m) => m[1], label: (m) => cleanLabel(m[1], false) + ' attached' },
  // Search your library for a red or white instant card with mana value 4 or less
  { re: /\bsearch your library for (?:a|an|up to \w+|any number of) (.+?) cards?((?: with [^,.]+?)?)(?=,|\.| and | that | put | then |$)/i, ctx: 'permanent', role: 'output',
    phrase: (m) => m[1] + m[2], label: (m) => cleanLabel(m[1], true) + ' cards' + m[2] + ' to find' },
  // Return target permanent card with mana value 3 or less from your graveyard (Sun Titan, Sevinne's Reclamation, Reanimate)
  { re: /\b(?:return|put) (?:all|each|target|another target|up to \w+ (?:other )?target|any number of target|a|an) (.+?) cards? ((?:with [^,.]+? )?)(?:and [^,.]+? )?from (?:your|a) graveyard\b/i, ctx: 'permanent', role: 'output',
    phrase: (m) => m[1] + (m[2] ? ' ' + m[2].trim() : ''), label: (m) => cleanLabel(m[1], true) + ' cards' + (m[2] ? ' ' + m[2].trim() : '') + ' to bring back' },
  // Equip Wizard {1} / Equip legendary creature {3}: cheaper for some creatures
  { re: /^equip (?!\{)(.+?) \{/i, ctx: 'permanent', role: 'scale', phrase: (m) => m[1], label: (m) => cleanLabel(m[1], false) + ' (cheaper equip)' },
  // as long as you control three or more artifacts / if you control a Dragon
  { re: /\b(?:as long as|if) you control (?:(?:a|an|another)|(?:\w+|at least \w+) or more) ([^,.]+?)(?:,|\.|$)/i, ctx: 'permanent', role: 'input',
    phrase: (m) => m[1], label: (m) => cleanLabel(m[1], /or more/i.test(m[0])) },
];

/** The card's own rules text, one sentence per entry: name → ~, reminder text out, keyword shorthands spelled out. */
function sentences(card: Card): string[] {
  let text = card.oracle;
  for (const n of [card.name, ...card.name.split(' // '), card.name.split(',')[0]]) if (n && n.length > 2) text = text.split(n).join('~');
  text = text.replace(/\([^)]*\)/g, '').replace(/\n\/\/\n/g, '\n');
  const out: string[] = [];
  for (const line of text.split('\n')) {
    const l = line.replace(/^[•+−\-]?\s*(?:\{\d+\}\s*)?(?:[^—]{1,40} — )?(?=[A-Z])/, (m) => (/—|•|\{/.test(m) ? '' : m)).trim(); // ability words ("Landfall — Whenever"), modes ("• Temur —", "+ {2} —")
    if (/^prowess\b/i.test(l) || /\b(?:has|have) [^.]*\bprowess\b/i.test(l)) out.push('Whenever you cast a noncreature spell, ~ gets +1/+1.');
    const aff = l.match(/^affinity for ([a-z]+)/i);
    if (aff) out.push(`${aff[1].replace(/s$/, '')} spells you cast cost {1} less`);
    for (const s of l.split(/(?<=\.)\s+/)) if (s.trim()) out.push(s.trim().replace(/^"/, ''));
  }
  return out;
}

const clauseCache = new Map<string, Clause[]>();

/** What a card counts. Empty = nothing (no such clause, or the text was too unusual to be sure). */
export function hitClauses(card: Card): Clause[] {
  const key = card.name + '|' + card.oracle;
  let v = clauseCache.get(key);
  if (v) return v;
  v = [];
  if (!card.isLand) {
    const seen = new Set<string>();
    for (const s of sentences(card)) {
      for (const p of PATTERNS) {
        const m = s.match(p.re);
        if (!m) continue;
        const alts = parsePhrase(p.phrase(m), p.ctx);
        if (!alts) continue;
        // "Search for a basic land card" (every ramp spell) just counts basics: not worth a number.
        if (p.re.source.includes('search your library') && alts.every((a) => a.supers.includes('basic') && a.types.join() === 'land' && !a.subs.length)) continue;
        const sig = JSON.stringify(alts);
        if (seen.has(sig)) continue; // same as an earlier clause: try the sentence's other patterns
        seen.add(sig);
        v.push({ label: p.label(m).replace(/ with (?:mana value|converted mana cost) x or (?:less|greater)/i, '').replace(/\s+/g, ' ').trim(), ctx: p.ctx, role: p.role, alts });
        // keep going: "Whenever you cast a historic spell, return target creature card..." has an input and an output
      }
    }
  }
  clauseCache.set(key, v);
  return v;
}

/* ---------- matching ---------- */

type Face = { types: string[]; subs: string[]; supers: string[] };
function facesOf(card: Card, ctx: Clause['ctx']): Face[] {
  const lines = card.typeLine.split(' // ');
  const modal = card.layout === 'modal_dfc' || card.isMdfcLand;
  const use = modal ? lines : lines.slice(0, 1);
  return use.map((t) => {
    const [left, right = ''] = t.split(/\s+—\s+/);
    const lw = left.toLowerCase().split(/\s+/);
    return { types: lw.filter((w) => TYPES.includes(w) || w === 'tribal').map((w) => (w === 'tribal' ? 'kindred' : w)), supers: lw.filter((w) => SUPERS.includes(w)), subs: right.toLowerCase().split(/\s+/).filter(Boolean) };
  }).filter((f) => ctx === 'permanent' || !f.types.includes('land'));
}

const statOf = (v?: string) => (v === undefined ? undefined : /^\d+$/.test(v) ? +v : NaN);

/** Does the card satisfy this alternative? undefined = can't tell (power not known on an older cached card). */
function matchAlt(card: Card, a: Alt, ctx: Clause['ctx']): boolean | undefined {
  const faces = facesOf(card, ctx);
  if (!faces.length) return false;
  const changeling = card.keywords.some((k) => k.toLowerCase() === 'changeling');
  const faceOk = (f: Face) => {
    if (a.types.some((t) => !f.types.includes(t))) return false;
    if (a.notTypes.some((t) => f.types.includes(t))) return false;
    if (a.supers.some((t) => !f.supers.includes(t))) return false;
    if (a.notSupers.some((t) => f.supers.includes(t))) return false;
    const tribal = changeling && (f.types.includes('creature') || f.types.includes('kindred'));
    if (a.subs.some((s) => !f.subs.includes(s) && !(tribal && SUBS.has(s) && !EXTRA_NONCREATURE.has(s)))) return false;
    if (a.notSubs.some((s) => f.subs.includes(s))) return false;
    if (a.group === 'historic' && !(f.types.includes('artifact') || f.supers.includes('legendary') || f.subs.includes('saga'))) return false;
    if (a.group === 'outlaw' && !(OUTLAWS.some((o) => f.subs.includes(o)) || (changeling && f.types.includes('creature')))) return false;
    return true;
  };
  if (!faces.some(faceOk)) return false;
  const cols = card.colors;
  if (a.colors.some((c) => !cols.includes(c))) return false;
  if (a.colorless && cols.length) return false;
  if (a.multi && cols.length < 2) return false;
  if (a.mono && cols.length !== 1) return false;
  if (a.mvMin !== undefined && card.mv < a.mvMin) return false;
  if (a.mvMax !== undefined && card.mv > a.mvMax) return false;
  if (a.keyword && !card.keywords.some((k) => k.toLowerCase() === a.keyword)) return false;
  for (const [v, lo, hi] of [[card.power, a.powMin, a.powMax], [card.toughness, a.touMin, a.touMax]] as const) {
    if (lo === undefined && hi === undefined) continue;
    const p = statOf(v);
    if (p === undefined) return undefined;
    if (Number.isNaN(p)) return false; // */*: varies
    if (lo !== undefined && p < lo) return false;
    if (hi !== undefined && p > hi) return false;
  }
  return true;
}
const EXTRA_NONCREATURE = new Set(['aura', 'equipment', 'vehicle', 'saga', 'curse', 'shrine', 'cartouche', 'class', 'room', 'case', 'background', 'rune', 'shard', 'role',
  'gate', 'desert', 'cave', 'sphere', 'lesson', 'trap', 'arcane', 'adventure', 'forest', 'island', 'mountain', 'plains', 'swamp',
  'clue', 'food', 'treasure', 'blood', 'map', 'powerstone', 'fortification', 'spacecraft', 'planet']);

/** Does a card count for the clause? undefined = can't tell. */
export function matchesClause(card: Card, cl: Clause): boolean | undefined {
  let unsure = false;
  for (const a of cl.alts) {
    const r = matchAlt(card, a, cl.ctx);
    if (r) return true;
    if (r === undefined) unsure = true;
  }
  return unsure ? undefined : false;
}

export interface Hits {
  /** Distinct deck cards it counts (copies of basics count by qty in `count`). */
  names: string[];
  count: number;
  labels: string[];
  /** When the number is a card's outputs: what sets it off (input: "Triggered by: 28 historic spells") or what else it counts (scale), each with its own count. */
  triggers?: { label: string; count: number; role: Role }[];
}

/**
 * Hits for one card against a list of deck cards (main board, commanders included). The card itself never counts.
 * Null = the card cares about nothing, or we can't be sure of the number.
 */
export function hitsFor(card: Card, deckCards: { name: string; qty: number; card: Card; commander?: boolean }[]): Hits | null {
  const clauses = hitClauses(card);
  if (!clauses.length) return null;
  const qty = new Map(deckCards.map((d) => [d.name, d.qty]));
  const counted = clauses.map((cl) => {
    const hit: string[] = [];
    for (const dc of deckCards) {
      if (dc.name === card.name) continue;
      if (dc.commander && cl.role === 'output') continue; // never in your library, and goes to the command zone
      const r = matchesClause(dc.card, cl);
      if (r === undefined) return null; // can't tell (e.g. power unknown on an older cached card)
      if (r) hit.push(dc.name);
    }
    return { cl, hit };
  });
  const hasOutput = clauses.some((c) => c.role === 'output');
  // An output we can't count would leave a misleading number: show nothing.
  if (hasOutput && counted.some((c, i) => !c && clauses[i].role === 'output')) return null;
  const known = counted.filter((c): c is NonNullable<typeof c> => !!c);
  const main = known.filter((c) => !hasOutput || c.cl.role === 'output');
  if (!main.length) return null;
  const names: string[] = [];
  let count = 0;
  for (const c of main) for (const n of c.hit) if (!names.includes(n)) { names.push(n); count += qty.get(n) || 1; }
  const triggers = hasOutput
    ? known.filter((c) => c.cl.role !== 'output').map((c) => ({ label: c.cl.label, role: c.cl.role, count: c.hit.reduce((t, n) => t + (qty.get(n) || 1), 0) }))
    : [];
  return { names, count, labels: main.map((c) => c.cl.label), ...(triggers.length ? { triggers } : {}) };
}

/** Hits for every card in the deck and Maybe Deck (and commanders), counted against the main deck. */
export function deckHits(deck: Deck): Map<string, Hits> {
  const main: { name: string; qty: number; card: Card; commander?: boolean }[] = [];
  const seen = new Set<string>();
  for (const n of deck.commanders) { const c = cached(n); if (c && !seen.has(n)) { seen.add(n); main.push({ name: n, qty: 1, card: c, commander: true }); } }
  for (const dc of deck.cards) {
    if (dc.board !== 'main' || seen.has(dc.name)) continue;
    const c = cached(dc.name);
    if (c) { seen.add(dc.name); main.push({ name: dc.name, qty: dc.qty, card: c }); }
  }
  const out = new Map<string, Hits>();
  const all = new Set([...deck.commanders, ...deck.cards.map((c) => c.name)]);
  for (const n of all) {
    const c = cached(n);
    const h = c && hitsFor(c, main);
    if (h) out.set(n, h);
  }
  return out;
}
