import { tuning } from '../config/tuning';
import type { Card, Color } from '../data/types';
import { search, identityQuery, norm } from '../data/cards';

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
  indexVersion++;
  const n = norm(name);
  if (!cardOtags.has(n)) cardOtags.set(n, new Set());
  for (const t of tags) cardOtags.get(n)!.add(t);
}
export function otagsOf(card: Card): string[] {
  return [...(cardOtags.get(norm(card.name)) || [])];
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

export function rolesOf(card: Card): string[] {
  const tagged = otagIndex.get(norm(card.name));
  if (tagged && tagged.size) return [...tagged];
  return heuristicRoles(card);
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
  indexVersion++;
  const n = norm(name);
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
  return found;
}

/** For tests: register otag roles directly. */
export function setOtagRoles(name: string, roles: string[]) {
  indexVersion++;
  otagIndex.set(norm(name), new Set(roles));
}

/** Does the card's text care about this creature type (vs. just being one)? */
export function caresAboutType(card: Card, sub: string): boolean {
  const v = sub.replace(/^sub:/, '');
  const re = new RegExp(`\\b${v.replace(/[^a-z-]/g, '')}(s|es)?\\b`, 'i');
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
    !f.startsWith('mv:') && f !== 'theme:etb' && f !== 'theme:draw' && (!f.startsWith('sub:') || caresAboutType(card, f)));
  return hit.s;
}

/** Coarse features used to learn your taste from swipes (cached per card until the otag indexes change). */
let indexVersion = 0;
const featureCache = new WeakMap<Card, { v: number; f: string[]; s?: string[] }>();
export function featuresOf(card: Card): string[] {
  const hit = featureCache.get(card);
  if (hit && hit.v === indexVersion) return hit.f;
  const f = computeFeatures(card);
  featureCache.set(card, { v: indexVersion, f });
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
  if (faces.length > 1 || /\btransform/i.test(card.oracle)) f.push('theme:transform');
  f.push('mv:' + Math.min(6, Math.round(card.mv)));
  for (const k of card.keywords.slice(0, 6)) f.push('kw:' + k.toLowerCase());
  const themeText = caringText(card.oracle);
  for (const [label, re] of THEME_HINTS) if (re.test(themeText)) f.push('theme:' + label);
  if (/\{X\}/.test(card.manaCost) && !f.includes('theme:big')) f.push('theme:big');
  const tl = card.typeLine.toLowerCase();
  for (const [label, re] of TYPE_THEMES) if (re.test(tl) && !f.includes('theme:' + label)) f.push('theme:' + label);
  const selfMillWrong = /mills?\b/i.test(card.oracle) && !SELF_MILL.test(card.oracle);
  for (const t of otagsOf(card)) if (!(t === 'self-mill' && selfMillWrong)) f.push('otag:' + t);
  return f;
}

/** A card whose own type is a deck direction (a planeswalker reads as Superfriends). */
const TYPE_THEMES: [string, RegExp][] = [['superfriends', /\bplaneswalker\b/], ['vehicles', /\bvehicle\b/], ['equipment', /\bequipment\b/], ['auras', /\baura\b/], ['sagas', /\bsaga\b/]];
/** Mill text that hits you (not "target player mills" / "each opponent mills"). */
const SELF_MILL = /(^|\n|[.:,] )(you )?mills? (a|an|one|two|three|four|five|six|seven|x|\d+|that many|cards)\b|\byou mill\b|into your graveyard/i;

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
  [/\b(?:destroy|exile|counter)s? (?:up to (?:one|two|three|x|\d+) )?(?:another )?(?:target|all|each|any number of target)\b(?![^.;\n]*\byou (?:control|own)\b)[^.;\n]*/gi, 'remove'],
];
export function caringText(oracle: string): string {
  let t = oracle;
  for (const [re, to] of INCIDENTAL) t = t.replace(re, to);
  return t;
}

const THEME_HINTS: [string, RegExp][] = [
  ['counters', /\+1\/\+1 counter|double the number of [^.]*counters|twice that many [^.]*counters/i],
  // Soul Warden / Impact Tremors style: payoffs for creatures entering (go-wide, tokens, blink).
  ['creature-etb', /whenever (another|a|one or more)( other)?( nontoken)? creatures?( tokens?)? (you control )?enters?\b|whenever (another|a) creature enters (the battlefield )?under your control/i],
  ['tokens', /create .* token/i],
  ['sacrifice', /sacrifice (a|another)/i],
  // Your own graveyard as a resource (not "exile each opponent's graveyard").
  ['graveyard', /your graveyard|cards? in graveyards|from (a|any) graveyard|graveyards? (to|onto) the battlefield/i],
  ['lifegain', /gain .* life|(have|has|gains?) lifelink|with lifelink/i],
  ['spells', /instant or sorcery/i],
  ['artifacts', /artifact/i],
  ['enchantments', /enchantment/i],
  ['etb', /enters( the battlefield)?/i],
  ['attack', /whenever .* attacks/i],
  ['draw', /draw/i],
  ['discard', /discard/i],
  // Cares about flyers (a flyers lord, "for each creature with flying"), not just has flying.
  ['flying', /(creatures?|permanents?|spells?|cards?) (you control )?with flying|flying creatures|(you control|creatures) (have|gain)[^.]*\bflying|\bflyers?\b/i],
  ['blink', /exile .* return .* to the battlefield/i],
  // Oracle text now reads "Whenever a land you control enters", so match that too.
  ['landfall', /landfall|lands? (you control )?enters?\b|lands? enter (the battlefield )?under your control|play an additional land|play (lands|land cards) from|land cards? from your graveyard|sacrifice a land|lands you control (have|are)|for each land you control/i],
  ['theft', /gain control of|you don't own|cast .* spells? (from among|exiled with)|an opponent's library/i],
  ['mill', /mills?\b|puts? the top .* cards? of (their|his or her) library into/i],
  ['voltron', /\bequip\b|equipped creature|enchanted creature gets \+/i],
  ['burn', /damage to each opponent|deals? \d+ damage to (each|any|target) (player|opponent)/i],
  ['stax', /can't (cast|attack|untap)|don't untap|cost \{\d\} more|costs? \{\d\} more/i],
  ['copy', /\bcop(y|ies)\b/i],
  // Big X spells need an X; doubling counters or power isn't one (that's counters/voltron).
  ['big', /\{X\}/],
  ['dragons', /\bdragon\b/i],
  ['politics', /each player|each opponent may|vote|goad/i],
  ['gifts', /(each|target) opponent creates|(target|an|each) (player|opponent) gains control|(target|each) (player|opponent) (draws|creates|puts)|under (an|target) opponent's control/i],
  // Card types that are deck directions in their own right.
  // Cares about walkers: loyalty, proliferate, walkers you control / cast / find. Not "damage to a player or planeswalker".
  ['superfriends', /loyalty (counters?|abilit)|\bproliferate\b|planeswalkers? (you control|spells?|cards?)|planeswalker (you control|spell|card)|for each planeswalker|planeswalkers? (get|have|gain)|another planeswalker/i],
  ['vehicles', /\bvehicles?\b|\bcrew(ed)?\b/i],
  ['equipment', /\bequipment\b|equipped creature|\bequip\b/i],
  ['auras', /\bauras?\b|enchanted creature/i],
  ['historic', /\bhistoric\b|legendary (creatures?|spells?|permanents?)\b/i],
  ['ninjutsu', /ninjutsu|unblocked/i],
  ['sagas', /\bsagas?\b|lore counter|chapter/i],
  // Turning noncreatures into creatures (Tezzeret, March of the Machines, manlands of artifacts)
  ['animate', /becomes? an? (\d+\/\d+ )?(artifact )?creature|(artifacts|noncreature artifacts|enchantments|lands) you control (are|become)[^.]*creatures|is an? (\d+\/\d+ )?(artifact )?creature in addition/i],
  // Team pump finishers: Overrun, Craterhoof-style
  ['cheat', /from your hand onto the battlefield|put (a|an|that|any number of) [^.]*creature cards?[^.]* onto the battlefield/i],
  ['overrun', /creatures you control get \+\d+\/\+\d+[^.]*(until end of turn|trample)|creatures you control gain trample/i],
  ['artifact-tokens', /create[^.]*\b(treasure|clue|food|blood|map|powerstone|gold|junk|incubator|artifact)\b[^.]*tokens?/i],
];

/** Snapshot / restore of the otag-derived indexes (used by the steering evaluation harness). */
export function dumpIndexes() {
  const ser = (m: Map<string, Set<string>>) => Object.fromEntries([...m].map(([k, v]) => [k, [...v]]));
  return { roles: ser(otagIndex), flags: ser(flagIndex), otags: ser(cardOtags) };
}
export function loadIndexes(d: { roles: Record<string, string[]>; flags: Record<string, string[]>; otags: Record<string, string[]> }) {
  indexVersion++;
  for (const [k, v] of Object.entries(d.roles)) otagIndex.set(k, new Set(v));
  for (const [k, v] of Object.entries(d.flags)) flagIndex.set(k, new Set(v));
  for (const [k, v] of Object.entries(d.otags)) cardOtags.set(k, new Set(v));
}
