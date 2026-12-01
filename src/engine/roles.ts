import { tuning } from '../config/tuning';
import type { Card, Color } from '../data/types';
import { search, identityQuery, norm } from '../data/cards';
import { scryfallFailures } from '../data/http';
import { themesOf } from './themes';
import { EVERGREEN_KEYWORDS } from '../config/themes';

/**
 * Role tagging. Scryfall oracle tags (otags) are the primary source;
 * oracle-text patterns from the config are the fallback.
 */

const otagIndex = new Map<string, Set<string>>(); // normalized card name -> role keys from otags
const flagIndex = new Map<string, Set<string>>(); // normalized name -> 'massLandDenial' | 'extraTurn'
const loadedIdentities = new Set<string>();
const cardOtags = new Map<string, Set<string>>(); // normalized name -> Scryfall otags we know it has

/** Record Scryfall otags for a card (from a tag lookup or from an otag search that found it). */
export function addCardOtags(name: string, tags: string[]) {
  const n = norm(name);
  touch(n);
  if (!cardOtags.has(n)) cardOtags.set(n, new Set());
  for (const t of tags) cardOtags.get(n)!.add(t);
}
/**
 * Every "search your library for ..." on the card only finds lands (Cultivate, Invasion of Zendikar,
 * Rampant Rejuvenator). That's ramp, not a tutor. Scryfall's tutor tag covers land searches too
 * (tutor-land sits under it), so the tag alone can't tell.
 */
const SEARCH = /search (?:your|their|his or her) library for ([^.]*?)(?:,|\band\b|\bput\b|\breveal\b|\bthen\b|\.|$)/gim;
const FINDS_LAND = /\b(?:lands?|forests?|plains|islands?|swamps?|mountains?|deserts?|gates?|caves?)\b/i;
const FINDS_OTHER = /\b(?:nonland|creature|artifact|enchantment|instant|sorcery|planeswalker|battle|permanent|equipment|aura|legendary|spell)s?\b|^(?:a|an|any|one|up to \w+) cards?\b/i;
export function searchesOnlyLands(card: Card): boolean {
  const finds = [...card.oracle.replace(/\([^)]*\)/g, '').matchAll(SEARCH)].map((m) => m[1].trim());
  return finds.length > 0 && finds.every((f) => FINDS_LAND.test(f) && !FINDS_OTHER.test(f.replace(/\b(?:land|basic land) cards?\b/gi, 'land')));
}

const otagCache = new WeakMap<Card, { v: number; t: string[] }>();
/** The card's known otags (shared array: don't mutate). A land search's "tutor" tag reads as tutor-land. */
export function otagsOf(card: Card): string[] {
  const hit = otagCache.get(card);
  const v = cardStamp(card);
  if (hit && hit.v === v) return hit.t;
  let t = [...(cardOtags.get(norm(card.name)) || [])];
  if (t.includes('tutor') && searchesOnlyLands(card)) t = [...new Set(t.map((x) => (x === 'tutor' ? 'tutor-land' : x)))];
  otagCache.set(card, { v, t });
  return t;
}

const compiled = tuning.roles.map((r) => ({ key: r.key, res: r.patterns.map((p) => new RegExp(p, 'i')) }));

/**
 * Rules text that counts for a spell's roles: for spell // land cards
 * (MDFCs) the land face is left out, since it only counts as half a land.
 */
export function spellText(card: Card): string {
  const faces = card.oracle.split('\n//\n');
  const types = card.typeLine.split(' // ');
  if (faces.length < 2 || card.isLand) return card.oracle;
  return faces.filter((_, i) => !/\bLand\b/.test(types[i] || '')).join('\n') || faces[0];
}

/**
 * A one-shot "draw a card" (Pentarch Ward, Opt, an Aura that cantrips when
 * its creature dies) only replaces itself, so it isn't card draw. It counts
 * when it repeats (whenever / at the beginning of / an activated ability).
 */
const REPEATS = /\bwhenever\b|\bat the beginning of\b|^[^"]*:/i;
function drawsCards(text: string, res: RegExp[]): boolean {
  return text.split('\n').some((line) => res.some((re) => {
    const m = re.exec(line);
    if (!m) return false;
    const once = /^draws? a card/i.test(m[0]) && !/draws? a card for each/i.test(line.slice(m.index));
    return !once || REPEATS.test(line);
  }));
}

export function heuristicRoles(card: Card): string[] {
  if (card.isLand) return [];
  const text = spellText(card).replace(/\([^)]*\)/g, ''); // drop reminder text
  return compiled.filter((r) => (r.key === 'draw' ? drawsCards(text, r.res) : r.res.some((re) => re.test(text)))).map((r) => r.key);
}

const roleCache = new WeakMap<Card, { v: number; r: string[] }>();
/** The card's roles: Scryfall otags when known, rules text otherwise (shared array: don't mutate). */
/**
 * Scryfall's removal and recursion tags are broad, and so is role text:
 * flickering your own creature (Ephemerate, Cloudshift) isn't removal, and
 * getting lands back (Crucible, Life from the Loam) isn't Recursion.
 */
const OWN_FLICKER = /exile (?:up to \w+ )?(?:another )?(?:target )?(?:[\w-]+ )*?(?:creatures?|permanents?|artifacts?)[^.]*? you (?:control|own)[^.]*?(?:then return|return (?:it|them|that card|those cards) to the battlefield)|exile [^.]* you control\. (?:at the beginning of the next end step, )?return (?:it|that card|them|those cards) to the battlefield/i;
const HITS_THEIRS = /(?:destroy|exile|return) (?:target|each|all|up to \w+ target)? ?(?:\w+ )*?(?:creatures?|permanents?|artifacts?|enchantments?|planeswalkers?)(?! you control)(?! you own)[^.]*?(?:an opponent controls|you don't control|your opponents control|(?:to|in)to (?:its|their) owner's (?:hand|library))|destroy target|deals? \d+ damage to (?:any )?target/i;
const LAND_BACK = /\bland cards?\b[^.]*\bgraveyard|play (?:lands?|land cards?) from your graveyard|graveyard[^.]*\bland cards?\b/i;
const OTHER_BACK = /(?<!\bland )\b(?:(?:creature|artifact|enchantment|instant|sorcery|permanent|nonland|historic|legendary|planeswalker|target) )?cards?\b(?! named)[^.]*?\bfrom (?:your|a|any|their) graveyards?|(?:cast|play) (?!lands?\b)[^.]*from your graveyard|return (?:it|this card) from your graveyard/i;
/**
 * Board wipes mean creature wipes (Matt): destroy, exile, bounce, sacrifice, -X/-X or
 * damage to all/each creature, one-sided ones included. Artifact- or enchantment-only
 * sweepers (Fade from History, Multani's Decree) aren't board wipes.
 */
const WIPES_CREATURES = [
  /\b(?:destroy|exile|return)s?\s+(?:all|each)\b[^.]*?\b(?:creatures?|permanents?)\b(?!\s+cards?)/i,
  /\b(?:all|each)\b[^.]*?\bcreatures?\b[^.]*?\bgets?\s+[-−]/i,
  /\bcreatures (?:your opponents control|you don't control)\b[^.]*?\bgets?\s+[-−]/i,
  /\bdamage to each (?:other )?(?:[\w-]+ )?creature|\beach (?:other )?creature deals\b/i,
  /\bsacrifices? all\b[^.]*?\bcreatures?\b/i,
];
export function wipesCreatures(card: Card): boolean {
  const text = spellText(card).replace(/\([^)]*\)/g, '');
  if (WIPES_CREATURES.some((re) => re.test(text))) return true;
  // Overload (Cyclonic Rift, Vandalblast): "target" becomes "each" when overloaded.
  return /\boverload\b/i.test(card.oracle) && /\b(?:destroy|exile|return|damage to)\b[^.]*?\btarget (?:[\w-]+ )*?(?:creature|permanent)\b(?!\s+cards?)/i.test(text);
}

function notReally(card: Card, roles: string[]): string[] {
  const text = spellText(card).replace(/\([^)]*\)/g, '');
  const out = roles.filter((r) => {
    if (r === 'tutor') return !searchesOnlyLands(card); // finding lands is ramp
    if (r === 'wipe') return wipesCreatures(card);
    if (r === 'removal') return !(OWN_FLICKER.test(text) && !HITS_THEIRS.test(text.replace(OWN_FLICKER, '')));
    if (r === 'recursion') return !(LAND_BACK.test(text) && !OTHER_BACK.test(text));
    return true;
  });
  // A sweeper that isn't a creature wipe (Fade from History, Vandalblast) is still mass interaction.
  if (roles.includes('wipe') && !out.includes('wipe') && !out.includes('mass')) out.push('mass');
  return out;
}

export function rolesOf(card: Card): string[] {
  const hit = roleCache.get(card);
  const v = cardStamp(card);
  if (hit && hit.v === v) return hit.r;
  const tagged = otagIndex.get(norm(card.name));
  const r = notReally(card, tagged && tagged.size ? [...tagged] : heuristicRoles(card));
  roleCache.set(card, { v, r });
  return r;
}

export function roleSource(card: Card): 'otag' | 'text' {
  const tagged = otagIndex.get(norm(card.name));
  return tagged && tagged.size ? 'otag' : 'text';
}

/**
 * Text that counts for Mass land denial. Planeswalker ultimates (loyalty cost
 * of −6 or more) are dropped: Liliana, Dreadhorde General's −9 makes players
 * sacrifice lands, but nobody treats her as an MLD card.
 */
function mldText(oracle: string): string {
  return oracle.split('\n').filter((l) => {
    const m = /^[−-](\d+):/.exec(l.trim());
    return !(m && Number(m[1]) >= tuning.bracketMld.ignoreUltimatesFrom);
  }).join('\n');
}

/** True when the card itself mass-hits lands (not just "permanents"). */
export function isMassLandDenial(card: Card): boolean {
  const text = mldText(card.oracle);
  return tuning.bracketMld.confirm.some((p) => new RegExp(p, 'i').test(text));
}

export function bracketFlagsOf(card: Card): string[] {
  const out = new Set(flagIndex.get(norm(card.name)) || []);
  const text = card.oracle;
  for (const [flag, pats] of Object.entries(tuning.bracketPatterns)) {
    if (pats.some((p) => new RegExp(p, 'i').test(flag === 'massLandDenial' ? mldText(text) : text))) out.add(flag);
  }
  // Scryfall's community "mass-land-denial" tag is broad (it includes
  // ultimates and "sacrifice the rest" effects). Only keep it when the card's
  // own text, minus ultimates, actually wipes, bounces or locks lands.
  if (out.has('massLandDenial') && !isMassLandDenial(card)) out.delete('massLandDenial');
  return [...out];
}

function tag(index: Map<string, Set<string>>, name: string, key: string) {
  const n = norm(name);
  touch(n);
  if (!index.has(n)) index.set(n, new Set());
  index.get(n)!.add(key);
}

/**
 * Loads the most-played cards for each role in a color identity from
 * Scryfall otag searches. Returns every card found, which also feeds
 * the candidate pool.
 */
export async function loadRoleIndex(ci: Color[] | 'all'): Promise<Card[]> {
  const key = ci === 'all' ? 'all' : identityQuery(ci);
  const idq = ci === 'all' ? '' : ` id<=${key}`;
  const found: Card[] = [];
  if (loadedIdentities.has(key)) return found;
  loadedIdentities.add(key);
  const failedBefore = scryfallFailures;
  for (const role of tuning.roles) {
    const not = ((role as { excludeOtags?: string[] }).excludeOtags || []).map((t) => ` -otag:${t}`).join('');
    const q = `(${role.otags.map((t) => `otag:${t}`).join(' or ')})${not}${idq} f:commander -t:land`;
    const cards = await search(q, tuning.roleIndexPages);
    for (const c of cards) tag(otagIndex, c.name, role.key);
    found.push(...cards);
  }
  for (const [flag, tags] of Object.entries(tuning.bracketOtags)) {
    const q = `(${tags.map((t) => `otag:${t}`).join(' or ')})${idq} f:commander`;
    const cards = await search(q, 1);
    for (const c of cards) tag(flagIndex, c.name, flag);
  }
  if (scryfallFailures > failedBefore) loadedIdentities.delete(key); // retry on the next open
  return found;
}

/** For tests: register otag roles directly. */
export function setOtagRoles(name: string, roles: string[]) {
  touch(norm(name));
  otagIndex.set(norm(name), new Set(roles));
}

/** Does the card's text care about this creature type (vs. just being one)? */
export function caresAboutType(card: Card, sub: string): boolean {
  const v = sub.replace(/^sub:/, '');
  const stem = v.replace(/[^a-z-]/g, '');
  // Elf -> Elves, Dwarf -> Dwarves, Wolf -> Wolves
  const re = new RegExp(`\\b(?:${stem}(s|es)?${/f$/.test(stem) ? `|${stem.slice(0, -1)}ves` : ''})\\b`, 'i');
  const first = card.name.split(' // ')[0];
  return re.test(card.oracle.split(first).join(''));
}

/**
 * Features that say what a card is about: creature types only when the text
 * cares about that tribe, no mana value, no generic ETB/draw tags.
 */
export function steeringFeatures(card: Card): string[] {
  const all = featuresOf(card);
  const hit = featureCache.get(card)!;
  if (hit.s) return hit.s;
  hit.s = all.filter((f) =>
    !f.startsWith('mv:') && !EVERGREEN_KW.has(f) && (!f.startsWith('sub:') || caresAboutType(card, f)));
  return hit.s;
}

const EVERGREEN_KW = new Set(EVERGREEN_KEYWORDS.map((k) => 'kw:' + k));

/** Coarse features used to learn your taste from swipes (cached per card until that card's otag knowledge changes). */
let indexVersion = 0;
/** Changes whenever any otag knowledge changes (caches keyed on pairs of cards rebuild). */
export const indexStamp = () => indexVersion;
/**
 * Per card: changes only when that card's otags or roles change. Learning one card's otags used to throw away
 * every card's cached features and themes, so the next ranking recomputed the whole pool (slow on phones).
 */
const cardVersion = new Map<string, number>();
let resetVersion = 0;
function touch(n: string) { indexVersion++; cardVersion.set(n, indexVersion); }
const normed = new WeakMap<Card, string>();
export function cardStamp(card: Card) {
  let n = normed.get(card);
  if (n === undefined) { n = norm(card.name); normed.set(card, n); }
  return Math.max(resetVersion, cardVersion.get(n) ?? 0);
}
const featureCache = new WeakMap<Card, { v: number; f: string[]; s?: string[] }>();
export function featuresOf(card: Card): string[] {
  const hit = featureCache.get(card);
  const v = cardStamp(card);
  if (hit && hit.v === v) return hit.f;
  const f = computeFeatures(card);
  featureCache.set(card, { v, f });
  return f;
}
function computeFeatures(card: Card): string[] {
  const f: string[] = [];
  for (const r of rolesOf(card)) f.push('role:' + r);
  const faces = card.typeLine.split(' // ');
  faces.forEach((face, i) => {
    const types = face.split(/\s+—\s+|\s+-\s+/);
    for (const t of (types[0] || '').split(' ')) if (t && t !== 'Legendary' && t !== 'Basic' && (i === 0 || t !== 'Land')) f.push('type:' + t.toLowerCase());
    for (const t of (types[1] || '').split(' ')) if (t) f.push('sub:' + t.toLowerCase());
  });
  f.push('mv:' + Math.min(6, Math.round(card.mv)));
  for (const k of card.keywords.slice(0, 6)) f.push('kw:' + k.toLowerCase());
  // Themes come only from the curated taxonomy (config/themes.ts).
  for (const t of themesOf(card)) f.push('theme:' + t);
  for (const t of otagsOf(card)) f.push('otag:' + t);
  return f;
}

/**
 * Oracle text with passing mentions taken out, so a theme hint only fires when
 * the card actually cares about the thing: reminder text, "a player or
 * planeswalker" damage/attack wording, and removal clauses ("destroy target
 * artifact or enchantment" is hate, not an artifacts deck).
 */
const RECIPIENT = '(?:player|opponent|creature|battle|permanent)s?';
const INCIDENTAL: [RegExp, string][] = [
  [/\([^)]*\)/g, ''],
  // The card's own evergreen keywords ("Flying, vigilance") say nothing about what the deck does.
  [/^(?:(?:flying|haste|vigilance|trample|reach|defender|deathtouch|lifelink|menace|first strike|double strike|hexproof|indestructible|flash|ward(?: ?\{[^}]*\})*|protection from [a-z ]+)(?:, |$))+$/gim, ''],
  [/\bexcept by creatures with flying( (and|or) reach)?/gi, ''],
  // "you or a planeswalker you control" (attack restrictions, pillowfort)
  [/\byou(?:,| or|, or) (?:an? |one or more )?planeswalkers? you control\b/gi, 'you'],
  // "player or planeswalker", "creature, player, or planeswalker", "planeswalker or player"
  [new RegExp(`\\b${RECIPIENT}(?:,? (?:or|and) |, )(?:${RECIPIENT}(?:,? (?:or|and) |, ))*planeswalkers?\\b`, 'gi'), 'player'],
  [new RegExp(`\\bplaneswalkers?(?:,? (?:or|and) |, )${RECIPIENT}\\b`, 'gi'), 'player'],
  // Removal / counter clauses that don't target your own stuff
  [/\b(?:destroy|exile|counter)s? (?:up to (?:one|two|three|x|\d+) )?(?:another )?(?:target|all|each|any number of target)\b(?![^.;\n]*\b(?:you (?:control|own)|onto the battlefield)\b)[^.;\n]*/gi, 'remove'],
];
export function caringText(oracle: string): string {
  let t = oracle;
  for (const [re, to] of INCIDENTAL) t = t.replace(re, to);
  return t;
}

/** Snapshot / restore of the otag-derived indexes (used by the steering evaluation harness). */
export function dumpIndexes() {
  const ser = (m: Map<string, Set<string>>) => Object.fromEntries([...m].map(([k, v]) => [k, [...v]]));
  return { roles: ser(otagIndex), flags: ser(flagIndex), otags: ser(cardOtags) };
}
export function loadIndexes(d: { roles: Record<string, string[]>; flags: Record<string, string[]>; otags: Record<string, string[]> }) {
  indexVersion++;
  resetVersion = indexVersion;
  for (const [k, v] of Object.entries(d.roles)) otagIndex.set(k, new Set(v));
  for (const [k, v] of Object.entries(d.flags)) flagIndex.set(k, new Set(v));
  for (const [k, v] of Object.entries(d.otags)) cardOtags.set(k, new Set(v));
}
