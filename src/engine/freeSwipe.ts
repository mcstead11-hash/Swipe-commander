import { colorQuery, deckFits, ruleBreak } from './rulebreaker';
import type { Board, Card, Color, Deck, DeckCard } from '../data/types';
import { cached, isSyntaxQuery } from '../data/cards';
import { formatBlock } from './pauper';
import { maxCopies } from './copies';
import { THEMES } from '../config/themes';

/**
 * Free Swipe: swipe through any search, no deck needed. Plain words ("blue mana rocks", "cheap
 * green removal") are read into a Scryfall search; Scryfall syntax is used as typed.
 */

/** Phrases that mean a Scryfall tag or filter. Longest phrases first, so "spot removal" wins over "removal". */
export const PHRASES: [RegExp, string][] = [
  [/\bmana (?:rocks?|artifacts?)\b/, 'otag:mana-rock'],
  [/\bmana (?:dorks?|creatures?|elves)\b/, 'otag:mana-dork'],
  [/\b(?:land ramp|ramp lands?)\b/, 'otag:land-ramp'],
  [/\b(?:board ?wipes?|wraths?|sweepers?|mass removal)\b/, 'otag:board-wipe'],
  [/\bspot removal\b/, 'otag:spot-removal'],
  [/\b(?:removal|kill spells?)\b/, 'otag:removal'],
  [/\bcounter ?spells?\b/, 'otag:counterspell'],
  [/\+1\/\+1 counters?|\bcounters matter\b/, 'otag:counters-matter'],
  [/\b(?:card draw|draw(?:ing)? cards?|card advantage)\b/, 'otag:draw'],
  [/\btutors?\b/, 'otag:tutor'],
  [/\bsac(?:rifice)? outlets?\b/, 'otag:sacrifice-outlet'],
  [/\b(?:reanimat\w*)\b/, 'otag:reanimate'],
  [/\brecursion\b/, 'otag:recursion'],
  [/\b(?:blink|flicker)\w*\b/, 'otag:blink'],
  [/\bextra turns?\b/, 'otag:extra-turn'],
  [/\bextra combats?\b/, 'otag:extra-combat'],
  [/\bself[- ]mill\b/, 'otag:self-mill'],
  [/\bmill\b/, 'otag:mill'],
  [/\banthems?\b/, 'otag:anthem'],
  [/\bfogs?\b/, 'otag:fog'],
  [/\bgraveyard hate\b/, 'otag:graveyard-hate'],
  [/\bcost reduc\w*\b/, 'otag:cost-reducer'],
  [/\bwheels?\b/, 'otag:wheel'],
  [/\bclones?\b/, 'otag:clone'],
  [/\b(?:theft|steal\w*)\b/, 'otag:theft'],
  [/\bbounce\b/, 'otag:bounce'],
  [/\blandfall\b/, 'otag:landfall'],
  [/\bcantrips?\b/, 'otag:cantrip'],
  [/\bloot\w*\b/, 'otag:loot'],
  [/\bpingers?\b/, 'otag:pinger'],
  [/\buntap\w*\b/, 'otag:untapper'],
  [/\brituals?\b/, 'otag:ritual'],
  [/\bdeath triggers?\b/, 'otag:death-trigger'],
  [/\bdiscard\b/, 'otag:discard'],
  [/\bramp\b/, 'otag:ramp'],
  [/\b(?:token makers?|tokens?)\b/, 'o:create o:token'],
  [/\btreasures?\b/, 'o:treasure'],
  [/\b(?:flying|flyers?|fliers?)\b/, 'kw:flying'],
  [/\b(haste|trample|lifelink|deathtouch|vigilance|menace|hexproof|indestructible|flash|ward)\b/, 'kw:$1'],
  [/\bcheap\b/, 'mv<=2'],
];

const TYPES: [RegExp, string][] = [
  [/\blegendary\b/, 't:legendary'],
  [/\bartifacts?\b/, 't:artifact'],
  [/\bcreatures?\b/, 't:creature'],
  [/\benchantments?\b/, 't:enchantment'],
  [/\binstants?\b/, 't:instant'],
  [/\bsorcer(?:y|ies)\b/, 't:sorcery'],
  [/\bplaneswalkers?\b/, 't:planeswalker'],
  [/\bequipment\b/, 't:equipment'],
  [/\bauras?\b/, 't:aura'],
  [/\bvehicles?\b/, 't:vehicle'],
  [/\bsagas?\b/, 't:saga'],
  [/\bbattles?\b/, 't:battle'],
  [/\blands?\b/, 't:land'],
];

export const COLOR_WORDS: Record<string, string> = {
  white: 'w', blue: 'u', black: 'b', red: 'r', green: 'g', colorless: 'c',
  azorius: 'wu', dimir: 'ub', rakdos: 'br', gruul: 'rg', selesnya: 'gw', orzhov: 'wb', izzet: 'ur', golgari: 'bg', boros: 'rw', simic: 'gu',
  esper: 'wub', grixis: 'ubr', jund: 'brg', naya: 'rgw', bant: 'gwu', abzan: 'wbg', jeskai: 'urw', sultai: 'bgu', mardu: 'rwb', temur: 'gur',
};

const STOP = new Set(('a an the and or of for to in on with that which who i im my me want wanting looking look find show some any good best great ' +
  'cards card deck decks fit fits fitting into color colors colour identity mono only just like similar stuff things ones type types spells spell mana commander edh').split(' '));

const IRREGULAR: Record<string, string> = { elves: 'elf', dwarves: 'dwarf', wolves: 'wolf', werewolves: 'werewolf', mice: 'mouse', fungi: 'fungus', sphinxes: 'sphinx', foxes: 'fox', allies: 'ally', harpies: 'harpy', dryads: 'dryad', octopuses: 'octopus', thopters: 'thopter' };
export const singular = (w: string) => IRREGULAR[w] || (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') ? w.slice(0, -1) : w);

/**
 * Deck themes by name ("lifegain", "spellslinger", "aristocrats", "goad"): their curated Scryfall
 * search from config/themes.ts. Scryfall has no card text or type called "lifegain", so a plain
 * word search finds nothing. Several-word names are read before card types ("big creatures"),
 * one-word names after them, so "lands" stays a card type.
 */
const THEME_SKIP = new Set(['big', 'cheat', 'attack', 'copy', 'chaos', 'lands', 'spells', 'flash', 'untap', 'party']);
export const THEME_ALIASES: [string, string][] = (() => {
  const out = new Map<string, string>();
  const put = (name: string, query: string) => {
    const n = name.toLowerCase().replace(/[^a-z0-9+/ -]+/g, ' ').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
    if (n && !THEME_SKIP.has(n) && !STOP.has(n) && !out.has(n)) out.set(n, query);
  };
  for (const t of THEMES) {
    put(t.key, t.query);
    for (const part of t.label.split('&')) put(part, t.query);
  }
  put('life gain', THEMES.find((t) => t.key === 'lifegain')?.query || '');
  return [...out.entries()].filter(([, q]) => q).sort((a, b) => b[0].length - a[0].length);
})();
export const themeRe = (name: string) => new RegExp(`(?<![\\w+/-])${name.replace(/[+/]/g, (c) => `\\${c}`)}(?:s|es)?(?![\\w+/-])`);

/** WUBRG order, so "id<=ub" reads the way Scryfall prints it. */
const WUBRG = 'wubrgc';
const sortColors = (s: string) => [...new Set(s)].sort((a, b) => WUBRG.indexOf(a) - WUBRG.indexOf(b)).join('');

/**
 * Plain words to a Scryfall search. Known phrases become tags and filters, card types become t:,
 * color words become a color identity cap, a price ("under $2") becomes usd<, a mana value ("2 mana",
 * "3 drops") becomes mv=. Any other word looks in card types and rules text ("elves" finds Elf cards
 * and cards that care about Elves).
 */
export function plainToScryfall(text: string): string {
  if (isSyntaxQuery(text)) return text.trim();
  let t = ` ${text.toLowerCase().replace(/[’']/g, '').replace(/[,;!?]|\.(?!\d)/g, ' ')} `;
  const parts: string[] = [];
  const take = (re: RegExp, out: string | ((m: RegExpMatchArray) => string)) => {
    const g = new RegExp(re.source, 'g');
    t = t.replace(g, (...args) => {
      const m = args.slice(0, -2) as unknown as RegExpMatchArray;
      parts.push(typeof out === 'string' ? out.replace('$1', m[1] ?? '') : out(m));
      return ' ';
    });
  };
  take(/(?:under|below|less than|<)\s*\$\s*(\d*\.?\d+)|(?:under|below|less than)\s*(\d*\.?\d+)\s*(?:dollars?|bucks|usd)/, (m) => `usd<${amount(m[1] ?? m[2])}`);
  take(/\b(\d+)\s*(?:mana|mv|cmc|drops?)\b|\b(\d+)-drops?\b/, (m) => `mv=${m[1] ?? m[2]}`);
  for (const [re, out] of PHRASES) take(re, out);
  for (const [name, q] of THEME_ALIASES) if (name.includes(' ')) take(themeRe(name), q);
  for (const [re, out] of TYPES) take(re, out);
  for (const [name, q] of THEME_ALIASES) if (!name.includes(' ')) take(themeRe(name), q);
  let colors = '';
  t = t.replace(/\b[a-z]+\b/g, (w) => (COLOR_WORDS[w] ? ((colors += COLOR_WORDS[w]), ' ') : w));
  if (colors) parts.push(`id<=${colors.includes('c') && colors.length > 1 ? sortColors(colors.replace(/c/g, '')) : sortColors(colors)}`);
  for (const w of t.split(/\s+/)) {
    if (!w || STOP.has(w) || !/^[a-z][a-z-]*$/.test(w)) continue;
    const s = singular(w);
    parts.push(`(t:${s} or o:${s})`);
  }
  return [...new Set(parts)].join(' ');
}

/** The colors picked on the color row, as a Scryfall identity cap (none picked = any colors). */
export function colorScope(colors: Color[]): string {
  return colors.length ? `id<=${colors.join('').toLowerCase()}` : '';
}

/** The color row while swiping for a deck: at that deck's own colors, what its Rulebreaker commander lets in comes along. */
export function deckScope(colors: Color[], deck?: Deck): string {
  const own = new Set((deck?.commanders || []).flatMap((n) => cached(n)?.identity || []));
  const same = !!deck && !!ruleBreak(deck) && own.size === colors.length && colors.every((c) => own.has(c));
  return same ? colorQuery(colors, deck) : colorScope(colors);
}

export interface Placed { cards: DeckCard[]; added: string[]; offColor: string[]; had: string[] }

/**
 * Put saved cards into a deck's main board or Maybe pile. Cards outside the deck's colors (or not legal
 * in a Pauper deck) stay out and are named; cards already there are left alone. Sending to the deck
 * takes a card out of the Maybe pile.
 */
export function placeCards(deck: Deck, cards: Card[], identity: Color[], board: Board): Placed {
  const out = [...deck.cards];
  const added: string[] = [], offColor: string[] = [], had: string[] = [];
  for (const c of cards) {
    if (deck.commanders.includes(c.name)) { had.push(c.name); continue; }
    if (!deckFits(c, deck, identity) || formatBlock(c, deck)) { offColor.push(c.name); continue; }
    const j = out.findIndex((x) => x.name === c.name && x.board === board);
    const inMain = out.some((x) => x.name === c.name && x.board === 'main');
    if (j >= 0 || (board === 'maybe' && inMain) || maxCopies(c) < 1) { had.push(c.name); continue; }
    if (board === 'main') { const m = out.findIndex((x) => x.name === c.name && x.board === 'maybe'); if (m >= 0) out.splice(m, 1); }
    out.push({ name: c.name, qty: 1, board, addedBy: 'search' });
    added.push(c.name);
  }
  return { cards: out, added, offColor, had };
}

/* ---------------- Advanced search (laid out like Scryfall's advanced search page) ---------------- */

export type StatKey = 'mv' | 'pow' | 'tou' | 'loy';
export type Compare = '=' | '<' | '>' | '<=' | '>=' | '!=';
export type ColorMatch = '=' | '>=' | '<=';
export type Rarity = 'c' | 'u' | 'r' | 'm';
export type PriceKey = 'usd' | 'eur';
export type SortKey = 'edhrec' | 'random' | 'name' | 'cmc' | 'usd' | 'released' | 'rarity' | 'color' | 'power' | 'toughness' | 'artist';
export type SortDir = 'auto' | 'asc' | 'desc';
/** A type or criterion chip: `not` turns it into an exclusion, like Scryfall's is / not toggle. */
export type Chip = { value: string; not?: boolean };

export interface AdvancedForm {
  name: string;
  text: string;
  types: Chip[];
  /** A type typed but not added as a chip yet. It still counts. */
  typing: string;
  colors: string[]; // w u b r g c
  colorMatch: ColorMatch;
  identity: string[]; // w u b r g c
  mana: string;
  stats: { key: StatKey; cmp: Compare; value: string }[];
  sets: string;
  block: string;
  rarity: Rarity[];
  criteria: Chip[];
  prices: { key: PriceKey; cmp: Compare; value: string }[];
  artist: string;
  flavor: string;
  lore: string;
  order: SortKey;
  dir: SortDir;
}

export const emptyAdvanced = (): AdvancedForm => ({
  name: '', text: '', types: [], typing: '', colors: [], colorMatch: '>=', identity: [], mana: '',
  stats: [{ key: 'mv', cmp: '=', value: '' }], sets: '', block: '', rarity: [], criteria: [],
  prices: [{ key: 'usd', cmp: '<', value: '' }], artist: '', flavor: '', lore: '', order: 'edhrec', dir: 'auto',
});

/** Scryfall's `is:` criteria that matter for Commander decks, in the words its form uses. */
export const CRITERIA: [string, string][] = [
  ['is:commander', 'Can be your commander'], ['is:partner', 'Partner'], ['is:companion', 'Companion'],
  ['is:gamechanger', 'Game Changer'], ['is:reserved', 'Reserved List'], ['is:spell', 'Is a spell'], ['is:permanent', 'Is a permanent'],
  ['is:historic', 'Historic'], ['is:modal', 'Modal (choose one)'], ['is:vanilla', 'Vanilla creature'], ['is:frenchvanilla', 'French vanilla'],
  ['is:bear', 'Bear (2 mana 2/2)'], ['is:dfc', 'Double-faced'], ['is:mdfc', 'Modal double-faced'], ['is:split', 'Split card'],
  ['is:adventure', 'Adventure'], ['is:flip', 'Flip card'], ['is:meld', 'Meld'], ['is:transform', 'Transforms'],
  ['is:hybrid', 'Hybrid mana'], ['is:phyrexian', 'Phyrexian mana'],
  ['is:fetchland', 'Fetch land'], ['is:shockland', 'Shock land'], ['is:dual', 'Original dual land'], ['is:checkland', 'Check land'],
  ['is:fastland', 'Fast land'], ['is:painland', 'Pain land'], ['is:bounceland', 'Bounce land'], ['is:gainland', 'Gain land'],
  ['is:triland', 'Tri land'], ['is:manland', 'Creature land'], ['is:scryland', 'Scry land'], ['is:shadowland', 'Shadow land'],
  ['is:bikeland', 'Cycling land'], ['is:filterland', 'Filter land'], ['is:canopyland', 'Canopy land'], ['is:slowland', 'Slow land'],
  ['is:pathway', 'Pathway'], ['is:surveilland', 'Surveil land'], ['is:battleland', 'Battle land'],
];

/** Common type line words for the Type Line picker (Scryfall suggests these as you type). */
export const TYPE_WORDS = ['Legendary', 'Creature', 'Artifact', 'Enchantment', 'Instant', 'Sorcery', 'Planeswalker', 'Land', 'Battle',
  'Basic', 'Snow', 'Tribal', 'Kindred', 'Equipment', 'Aura', 'Vehicle', 'Saga', 'Background', 'Food', 'Treasure', 'Class', 'Shrine', 'Room', 'Case'];

/** Wrap a value in quotes when Scryfall needs them (spaces or symbols). */
const quote = (s: string) => (/^[\w{}/+-]+$/.test(s) ? s : `"${s.replace(/"/g, '')}"`);
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
const anyOf = (xs: string[]) => (xs.length > 1 ? `(${xs.join(' or ')})` : xs[0] || '');
const colorCode = (cs: string[]) => sortColors(cs.filter((c) => c !== 'c').join('')) || (cs.includes('c') ? 'c' : '');
/**
 * A typed amount as Scryfall reads it, however it was typed: ".25", "$2", "2." and "0,25" all count.
 * Empty when it isn't a number, and the field is then left out of the search.
 */
const amount = (v: string) => {
  let s = v.replace(/[\s$€]/g, '');
  s = /^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? s.replace(/^\./, '0.').replace(/\.$/, '') : '';
};
/** A stat can also be negative, * or X. */
const statValue = (v: string) => (/^(-\d+(\.\d+)?|\*|X)$/i.test(v.trim()) ? v.trim() : amount(v));

/**
 * The advanced search form as one Scryfall search, the same way Scryfall's own advanced search page
 * builds it. Empty fields add nothing. Sorting is not part of the search (see `advancedOrder`).
 */
export function advancedQuery(f: AdvancedForm): string {
  const parts: string[] = [];
  for (const w of words(f.name)) parts.push(`name:${quote(w)}`);
  if (f.text.trim()) parts.push(`o:${quote(f.text.trim())}`);
  for (const t of f.types) if (t.value.trim()) parts.push(`${t.not ? '-' : ''}t:${quote(t.value.trim().toLowerCase())}`);
  const typing = f.typing.trim().toLowerCase();
  if (typing && !f.types.some((t) => t.value.trim().toLowerCase() === typing)) parts.push(`t:${quote(typing)}`);
  const cc = colorCode(f.colors);
  if (cc) parts.push(`c${f.colorMatch}${cc}`);
  const id = colorCode(f.identity);
  if (id) parts.push(id === 'c' ? 'id=c' : `id<=${id}`);
  if (f.mana.trim()) parts.push(`m:${f.mana.replace(/\s+/g, '')}`);
  for (const s of f.stats) { const v = statValue(s.value); if (v) parts.push(`${s.key}${s.cmp}${v}`); }
  const sets = f.sets.split(/[\s,]+/).filter(Boolean).map((s) => `s:${s.toLowerCase()}`);
  if (sets.length) parts.push(anyOf(sets));
  if (f.block.trim()) parts.push(`b:${quote(f.block.trim().toLowerCase())}`);
  if (f.rarity.length) parts.push(anyOf(f.rarity.map((r) => `r:${r}`)));
  for (const c of f.criteria) parts.push(`${c.not ? '-' : ''}${c.value}`);
  for (const p of f.prices) { const v = amount(p.value); if (v) parts.push(`${p.key}${p.cmp}${v}`); }
  if (f.artist.trim()) parts.push(`a:${quote(f.artist.trim())}`);
  if (f.flavor.trim()) parts.push(`ft:${quote(f.flavor.trim())}`);
  if (f.lore.trim()) parts.push(`lore:${quote(f.lore.trim())}`);
  return parts.join(' ');
}

/**
 * What Free Swipe runs for the form: the search, the commander colors for the color row (Commander
 * colors cap identity there, so the row and the form never disagree), and the sort.
 * Colorless alone stays in the search (id=c), since the row has no colorless button.
 */
export function advancedSearch(f: AdvancedForm): { q: string; colors: Color[]; order?: SortKey; dir?: SortDir } {
  const onlyC = f.identity.length === 1 && f.identity[0] === 'c';
  const q = advancedQuery({ ...f, identity: onlyC ? ['c'] : [] });
  const colors = (['W', 'U', 'B', 'R', 'G'] as Color[]).filter((c) => f.identity.includes(c.toLowerCase()));
  return { q, colors, ...(f.order !== 'edhrec' ? { order: f.order } : {}), ...(f.dir !== 'auto' && f.order !== 'random' ? { dir: f.dir } : {}) };
}

/** An "or" outside quotes and brackets, which would swallow whatever is joined after it. */
const looseOr = (q: string) => {
  let s = q.replace(/"[^"]*"/g, ' ');
  for (let prev = ''; prev !== s;) { prev = s; s = s.replace(/\([^()]*\)/g, ' '); }
  return /\bor\b/i.test(s);
};

/**
 * The search box and the form as one search: cards must match both. The box alone runs as typed.
 * Commander colors alone search every card that fits them (the color row does the capping).
 * Empty q = nothing filled in.
 */
export function boxAndForm(box: string, f: AdvancedForm): ReturnType<typeof advancedSearch> {
  const form = advancedSearch(f);
  const typed = plainToScryfall(box);
  if (!form.q) return { ...form, q: typed ? box.trim() : form.colors.length ? 'f:commander' : '' };
  if (!typed) return form;
  return { ...form, q: `${looseOr(typed) ? `(${typed})` : typed} ${form.q}` };
}
