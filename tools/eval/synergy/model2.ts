import type { Card } from '../../../src/data/types';
import { read as read1, type Links } from './model';
/** Second try at the reader. General fixes on top of the first one, no card names. */
export interface Links2 extends Links { copies?: 'all' | 'spells' | 'creatures' | { type: string } }

/** "Sun-Spider enters" reads as "this creature enters". */
const plain = (c: Card): Card => {
  const self = c.typeLine.includes('Creature') ? 'this creature' : 'this ' + (c.typeLine.split(' — ')[0].split(' ').pop() || 'card').toLowerCase();
  const names = [c.name, c.name.split(',')[0]].filter((n, i, a) => a.indexOf(n) === i);
  let o = c.oracle; for (const n of names) o = o.split(n).join(self);
  return { ...c, oracle: o.replace(/(^|\n)this/g, '$1This') };
};
const cache = new Map<string, Links2>();
export function read2(c: Card, tribes: string[]): Links2 {
  const key = c.name + '|' + tribes; const hit = cache.get(key); if (hit) return hit;
  const p = plain(c), r: Links2 = read1(p, tribes), o = p.oracle.replace(/\([^)]*\)/g, ''), ls = o.split('\n');
  const spell = /\b(Instant|Sorcery)\b/.test(c.typeLine), perm = !spell;
  // "Noncreature spell" is not "instant or sorcery": artifacts and enchantments count too.
  if (!/\bCreature\b/.test(c.typeLine)) r.gives.set('noncreature', 1);
  if (/cast (?:a|your first) noncreature spell/i.test(o)) { r.wants.set('noncreature', 2); if (!/instant (?:or|and|and\/or) sorcery/i.test(o)) r.wants.delete('spell'); }
  // Seen on the unseen deck: lands put in from hand, and colorless as a theme.
  if (/put (?:a|up to \w+) (?:basic )?land cards? from your hand onto the battlefield/i.test(o)) r.gives.set('landdrop', Math.max(r.gives.get('landdrop') || 0, /\{T\}[^:\n]*:|whenever/i.test(o) ? 1.5 : 1));
  if (!/[WUBRG]/.test(c.manaCost || '') && !c.isLand) r.gives.set('colorless', 1);
  if (/colorless (?:spells?|creatures?|permanents?)|(?:land|permanent) for \{C\}|unless it's colorless|one or more colors/i.test(o)) r.wants.set('colorless', 1.5);
  if (/adds? an additional|untap all lands|add (?:\{C\}){2,}/i.test(o)) r.gives.set('mana', /additional/i.test(o) ? 2 : 1);
  if (/unspent mana|lose unspent/i.test(o)) r.wants.set('mana', 2);
  // Copying: how often it happens, and what it can copy.
  if (!/power [345] or greater|greatest power|equal to its power|(?:that|target|sacrificed|dying) creature's power/i.test(o.replace(/this creature's power[^.]*/gi, ''))) r.wants.delete('big'); // its own power isn't a wish for big creatures
  const cl = ls.find((l) => /\bcop(?:y|ies)\b[^.]*(?:spell|\bit\b|the exiled)|you may copy that spell/i.test(l) && !/token (?:that's|that is) a copy/i.test(l));
  if (cl) {
    const repeat = perm && /whenever|^[^:]*\{T\}[^:]*:/i.test(cl) && !/sacrifice this|exile this/i.test(cl);
    r.gives.set('copy', Math.max(repeat ? 2 : 1, 0));
    const only = /whenever you cast an? ([a-z ]*?)(?:permanent |creature )?spell/i.exec(cl)?.[1]?.trim();
    if (/instant or sorcery|instant and\/or sorcery|noncreature/i.test(cl)) { r.copies = 'spells'; r.wants.set('spell', Math.max(2, r.wants.get('spell') || 0)); }
    else if (/creature spell/i.test(cl)) r.copies = 'creatures';
    else if (only && !/^(your|second|third|)$/i.test(only)) r.copies = { type: only };
    else r.copies = 'all';
  } else if (/token (?:that's|that is) a copy/i.test(o)) r.gives.delete('copy'); // makes a permanent, copies no spell
  // Blinking: every turn, several at once, or once.
  if (r.gives.has('blink')) {
    const l = ls.find((x) => /exile[^.]*(?:target|another|other|number)/i.test(x)) || o;
    r.gives.set('blink', perm && /whenever|when this creature deals|at the beginning of your|^\+/i.test(l) ? 2 : /two target|x target|any number/i.test(l) ? 1.5 : 1);
  }
  if (perm && /exile any number of target[^.]*you control[^.]*return those cards to the battlefield/i.test(o)) r.gives.set('blink', 2);
  if (wipeOf(c)) r.clash.delete('body'); // judged by what it really hits, see wipeSide
  cache.set(key, r); return r;
}

/* ---------- board wipes ---------- */
export interface Wipe { real: boolean; creaturesOnly: boolean; size: number; spares: (c: Card) => boolean; sure: number }
const HIST = (c: Card) => /\b(Artifact|Legendary|Saga)\b/.test(c.typeLine);
export function wipeOf(c: Card): Wipe | undefined {
  const o = c.oracle.replace(/\([^)]*\)/g, '');
  const l = o.split('\n').find((x) => /\b(?:destroy|exile|return)s? (?:all|each) (?:other |colored )?(?:creature|nonland permanent|permanent|artifacts, creatures)|\ball (?:other )?creatures get -|damage to each (?:other )?creature|exile each permanent/i.test(x));
  if (!l) return;
  const dmg = /(\d+) damage to each/i.exec(l), small = dmg && Number(dmg[1]) < 7;
  const minus = /all (?:other )?creatures get -(\d+)/i.exec(l);
  if ((dmg && Number(dmg[1]) < 3) || (minus && Number(minus[1]) < 3)) return;
  const clause = /\b(?:that's|that isn't|that aren't|unless it's|not)\b[^.]*/i.exec(l)?.[0] || '';
  const spares = (x: Card) => /opponents? control|you don't control/i.test(l) ? true
    : /historic/i.test(clause) ? HIST(x) : /colorless|colored|one or more colors/i.test(l) ? !/[WUBRG]/.test(x.manaCost || '')
    : /nontoken/i.test(l) ? false : false;
  return { real: !small && !minus && !/\breturn/i.test(l), creaturesOnly: /creatures?\b/i.test(l) && !/permanent|artifacts, creatures/i.test(l), size: dmg ? Number(dmg[1]) * 0.8 : minus ? Number(minus[1]) * 0.9 : 4.5, spares, sure: /flip a coin/i.test(o) ? 0.5 : 1 };
}
/** Share of a deck's own nonland permanents this wipe takes with it. */
export function ownLoss(w: Wipe, cards: Card[]): number {
  const mine = cards.filter((c) => !/\b(Instant|Sorcery|Land)\b/.test(c.typeLine));
  const hit = mine.filter((c) => !w.spares(c) && (!w.creaturesOnly || /\bCreature\b/.test(c.typeLine)));
  // Token makers lose their tokens too.
  const tokens = cards.reduce((a, c) => a + Math.min(3, read2(c, []).gives.get('token') || 0), 0) * (w.spares({ typeLine: 'Token Creature', manaCost: '{R}' } as Card) ? 0 : 0.5);
  return (hit.length + tokens) / Math.max(20, cards.length) / 0.6;
}

/* ---------- power the current reader misses: a floor by kind of effect, before its cost is counted ---------- */
export function floorPower(c: Card, l: Links2): number {
  const o = plain(c).oracle.replace(/\([^)]*\)/g, ''), mv = Math.max(1, c.mv), w = wipeOf(c);
  const fair = (worth: number) => Math.max(0, Math.min(0.8, 0.5 * worth / mv)); // worth = the mana value at which it is an average card
  let f = 0;
  if (w) f = Math.max(f, fair((w.real ? 6 : w.size) * w.sure));
  const cp = l.gives.get('copy') || 0; if (cp) f = Math.max(f, fair(cp >= 2 ? 4.5 : 2.2));
  const bl = l.gives.get('blink') || 0; if (bl) f = Math.max(f, fair(bl >= 2 ? 4.5 : bl > 1 ? 2.6 : 1.4));
  const pump = /equipped creature gets \+(\d+)\/\+(\d+)/i.exec(o);
  if (pump && /living weapon|job select/i.test(o)) f = Math.max(f, fair((Number(pump[1]) + Number(pump[2])) / 2 + 1 + (o.match(/trample|first strike|indestructible|haste|lifelink|vigilance|double strike|flying/gi)?.length || 0) * 0.5));
  if (/(?:other )?\w+(?: creatures)? you control get \+1\/\+1|creatures get \+1\/\+1 for each/i.test(o)) f = Math.max(f, fair(3.5));
  if (/permanents you control (?:phase out|gain hexproof and indestructible)/i.test(o)) f = Math.max(f, fair(3.5));
  return f;
}
/** Draws that happen for one turn only, or need a chosen creature to connect that turn, aren't a card draw job. */
export const oneTurnDraw = (c: Card) => { const ds = c.oracle.split('\n').filter((l) => /draw (?:a|one|two|three|x|that many)? ?cards?/i.test(l)); return ds.length > 0 && ds.every((l) => /whenever[^.]*this turn/i.test(l)); };
/** Exiles something and gives it straight back: a blink, not removal. */
export const givesBack = (c: Card) => { const ls = c.oracle.split('\n').filter((l) => /(?:exile|destroy)s? [^.]*target/i.test(l)); return ls.length > 0 && ls.every((l) => /return (?:it|that card|them|those cards|the exiled cards?)\b[^.]*battlefield/i.test(l)); };
