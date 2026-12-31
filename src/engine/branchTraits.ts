/**
 * Branch Off (Matt 2026-12-30): the exact things a card does, as chips you can combine ("enters trigger" + "Equipment").
 * Every trait is one pattern, used twice: on the card's own text here, and as a Scryfall regex search, so both always
 * mean the same thing. When a trigger and an effect are both on, they must be in the same ability: "When this enters,
 * create a token", not a card that enters with a trigger and makes tokens some other way.
 *
 * Patterns run on text with the card's own name as "~" (Scryfall does the same), upper or lower case. Keep them to
 * what Scryfall's regex knows: no \b, no lookbehind.
 */
export type TraitKind = 'when' | 'do' | 'is';
export interface Trait {
  key: string;
  label: string;
  kind: TraitKind;
  /** Any of these patterns. For `is` traits, tested on the type line. */
  re: string[];
  /** Effects only: one more way to do it, a pattern for the whole ability, trigger included. */
  whole?: string;
  /** Scryfall search for an `is` trait. */
  q?: string;
  /** Reminder text counts (Living Weapon, Investigate). */
  reminder?: boolean;
  /** How people type it. */
  words: RegExp;
}

export interface TextCard { name: string; typeLine: string; oracle: string; mv: number }

const ANY = '([^\\n]|\\n•)*'; // the rest of the ability, its bullet choices included
const NUM = '(two|three|four|five|six|seven|eight|nine|ten|x|that many|a number of|twice|[0-9]+)';

const w = (s: string) => new RegExp(`\\b(?:${s})\\b`, 'g');
const TRIG = '(?: (?:triggers?|triggered|abilit(?:y|ies)|effects?|stuff))*';

export const TRAITS: Trait[] = [
  /* ---- when it happens ---- */
  { key: 'when:enters', label: 'Enters Trigger', kind: 'when', reminder: true, re: ['when(ever)? ~[^,.\\n]* enters'],
    words: w(`(?:etb|etbs|enters?(?: the battlefield)?|entering(?: the battlefield)?|comes? into play)${TRIG}`) },
  { key: 'when:dies', label: 'Dies Trigger', kind: 'when', reminder: true, re: ['when(ever)? ~[^,.\\n]* (dies|leaves|is put into a graveyard)'],
    words: w(`(?:ltb|dies|die|dying|death|leaves?(?: the battlefield| play)?|leaving(?: the battlefield)?)${TRIG}`) },
  { key: 'when:attacks', label: 'Attack Trigger', kind: 'when', reminder: true, re: ['when(ever)? (~|equipped creature|enchanted creature|you|a creature you control|one or more creatures you control)[^,.\\n]* attacks?'],
    words: w(`(?:attacks?|attacking)${TRIG}`) },
  { key: 'when:damage', label: 'Combat Damage Trigger', kind: 'when', re: ['when(ever)? [^,.\\n]*deals? combat damage to (a|an|one or more) (player|opponent)'],
    words: w(`(?:combat damage|saboteurs?|deals? damage to (?:a |an )?(?:player|opponent)s?|hits? (?:a )?players?)${TRIG}`) },
  { key: 'when:cast', label: 'Cast Trigger', kind: 'when', re: ['when(ever)? you cast'], words: w(`(?:(?:when|whenever) (?:i|you) cast(?: a spell| spells)?|cast triggers?)${TRIG}`) },
  { key: 'when:turn', label: 'Every Turn', kind: 'when', re: ['at the beginning of (your|each|combat on your)[^,.\\n]*(upkeep|step|combat|phase|turn)'],
    words: w(`(?:(?:each|every) turn|upkeeps?|end steps?)${TRIG}`) },
  { key: 'when:tap', label: 'Tap Ability', kind: 'when', re: ['\\{t\\}[^:\\n]*: (?!add)'], words: w('tap abilit(?:y|ies)|tap to|taps to') },
  { key: 'when:others-enter', label: 'Rewards Things Entering', kind: 'when', re: ['when(ever)? (~ or another|another|an?|one or more) [^,.\\n]*enters?'],
    words: w('(?:rewards?|pays? (?:me|you)(?: off)?) (?:for )?(?:things|permanents|artifacts|creatures|tokens) entering|(?:when|whenever) (?:another|other) [a-z]+ enters?') },
  { key: 'when:others-die', label: 'Rewards Things Dying', kind: 'when', re: ['when(ever)? (~ or another|another|an?|one or more) [^,.\\n]*(dies?|is put into a graveyard|are put into)'],
    words: w('death payoffs?|(?:when|whenever) (?:another|other|a) creatures? dies?') },

  /* ---- what it does ---- */
  { key: 'do:many', label: 'Makes 2 or More', kind: 'do', reminder: true,
    re: [`create ${NUM} [^.\\n]*tokens?`, 'create an? [^.\\n]*token,? and (an? |two |three |x )[^.\\n]*token', 'create an? [^\\n]*token for each', 'create [^.\\n]*equal to'],
    whole: 'when(ever)? ~[^,.\\n]* (or|and) [^\\n]*create [^\\n]*token',
    words: w('(?:makes?|making|creates?|creating)? ?(?:multiple|several|two or more|2 or more|2\\+|many|lots of|a bunch of|a lot of|more than one|a couple(?: of)?) (?:things|tokens?|bodies|permanents|stuff)|(?:makes?|making|creates?|creating) (?:multiple|several|many|two or more|2 or more)|go(?:es|ing)? wide') },
  { key: 'do:artifacts', label: 'Makes Artifacts', kind: 'do', reminder: true, re: ['create [^.\\n]*(artifact|treasure|clue|food|blood|map|powerstone|gold|junk|lander)[^.\\n]*token'],
    words: w('(?:makes?|making|creates?|creating) (?:an? )?(?:artifacts?|treasures?|clues?|foods?)(?: tokens?)?|(?:artifact|treasure|clue|food) tokens?') },
  { key: 'do:creatures', label: 'Makes Creatures', kind: 'do', reminder: true, re: ['create [^.\\n]*creature tokens?'],
    words: w('(?:makes?|making|creates?|creating) (?:an? )?(?:creatures?|bodies|body)(?: tokens?)?|creature tokens?') },
  { key: 'do:tokens', label: 'Makes Tokens', kind: 'do', reminder: true, re: ['create [^\\n]*token'],
    words: w('(?:makes?|making|creates?|creating) (?:an? )?(?:tokens?|things|stuff)|token makers?|tokens?') },
  { key: 'do:draw', label: 'Draws Cards', kind: 'do', re: ['(, |\\. |then |and |may |: |, you |\\. you )draw [^.\\n]*card', '(^|\\n|• )(you )?draw [^.\\n]*card'],
    words: w('(?:draws?|drawing)(?: (?:(?:me|you) )?(?:a |some |extra )?cards?)?|card draw|card advantage') },
  { key: 'do:remove', label: 'Removes Things', kind: 'do',
    re: ['(destroy|exile) (up to [a-z]+ )?(other |another )?target (?![^\\n]*(return|you control|card))', '(destroy|exile) (all|each) (other )?[a-z]', 'deals? [^.\\n]*damage to (any|up to one target|target creature|target permanent|each creature)', 'fights? (up to one )?(other |another )?target'],
    words: w('removal|removes? (?:things|stuff|a permanent)|(?:destroys?|kills?|exiles?) (?:something|things|stuff|an? [a-z]+|creatures?|permanents?)') },
  { key: 'do:counterspell', label: 'Counters Spells', kind: 'do', re: ['counter (target|that|up to one) [^.\\n]*(spell|ability)', 'counter (it|that spell)'], words: w('counterspells?|counter magic|counters? (?:a |target )?(?:spells?|abilit(?:y|ies))') },
  { key: 'do:bounce', label: 'Bounces', kind: 'do', re: ["return (up to [a-z]+ )?(other |another |target |a |an |all |each )[^.\\n]*to (its|their|your) owners?'?s?'? hands?", 'return (another |a |an )[^.\\n]*you control[^.\\n]* to [a-z\' ]*hand'],
    words: w('bounces?|bouncing') },
  { key: 'do:blink', label: 'Blinks', kind: 'do', re: ['exile [^\\n]*return[^\\n]* (to|onto) the battlefield', 'exile [^\\n]*put (it|those cards|both cards) onto the battlefield'], words: w('blinks?|blinking|flickers?|flickering') },
  { key: 'do:retrigger', label: 'Doubles Triggers', kind: 'do', re: ['triggers an additional time'], words: w('(?:doubles?|doubling|copies|copy) (?:the )?triggers?') },
  { key: 'do:recursion', label: 'Brings Cards Back', kind: 'do', re: ['return [^.\\n]*from your graveyard', 'put [^.\\n]*from (your|a) graveyard onto the battlefield', 'cast [^.\\n]*from your graveyard'],
    words: w('recursion|reanimat(?:es?|ion|ing)|brings? (?:cards?|things|creatures?|artifacts?) back|(?:from|out of) (?:my|your|the) graveyard') },
  { key: 'do:landramp', label: 'Finds Lands', kind: 'do', re: ['search your library for [^.\\n]*(land|plains|island|swamp|mountain|forest)'], words: w('(?:finds?|fetch(?:es)?|searches for|tutors?) (?:for )?(?:a |basic )?lands?|land ramp') },
  { key: 'do:tutor', label: 'Searches Your Library', kind: 'do', re: ['search your library for (an?|up to [a-z]+|one|two|x) (?![^.\\n]*(land|plains|island|swamp|mountain|forest))'], words: w('tutors?|(?:searches|search) (?:my|your|the) library') },
  { key: 'do:mana', label: 'Makes Mana', kind: 'do', re: ['adds? (\\{|one mana|two mana|three mana|x mana|an amount|an additional)'], words: w('(?:makes?|adds?|taps? for) mana') },
  { key: 'do:cheaper', label: 'Makes Spells Cheaper', kind: 'do', re: ['spells [^.\\n]*cost [^.\\n]*less to cast'], words: w('cost reduc(?:tion|ers?)|(?:makes? )?(?:spells?|things) cheaper') },
  { key: 'do:counters', label: 'Adds +1/+1 Counters', kind: 'do', re: ['put [^.\\n]*\\+1/\\+1 counters? on'], words: /(?:(?:adds?|puts?|gives?) )?\+1\/\+1 counters?/g },
  { key: 'do:lifegain', label: 'Gains Life', kind: 'do', re: ['you gain [^.\\n]*life', '(you|~|creatures you control) (have|has|gains?) lifelink'], words: w('(?:gains?|gaining) (?:me |you )?life|life ?gain') },
  { key: 'do:drain', label: 'Drains Life', kind: 'do', re: ['(each opponent|target opponent|target player|that player|defending player) loses [^.\\n]*life', 'deals? [^.\\n]*damage to each (opponent|player)'], words: w('drains?(?: life)?|pings?(?: (?:each |every )?opponents?)?') },
  { key: 'do:copy', label: 'Copies Things', kind: 'do', re: ["(token|tokens|become|becomes|enter|enters) (that's |that are |as |a |an )*(a )?cop(y|ies) of", 'copy (that|target|it|this)'], words: w('cop(?:y|ies|ying)(?: (?:things|creatures?|artifacts?|spells?|stuff))?|clones?') },
  { key: 'do:team', label: 'Boosts Your Team', kind: 'do', re: ['(creatures|tokens) you control (get|have|gain)', 'other [^.\\n]*you control (get|have)'], words: w('(?:boosts?|pumps?|buffs?) (?:my |your |the )?(?:team|creatures|board)|anthems?') },
  { key: 'do:evasion', label: 'Evasion & Haste', kind: 'do', re: ["(creatures? you control|target creature|equipped creature|enchanted creature)[^.\\n]*(flying|can't be blocked|menace|trample|haste|shadow|double strike)"], words: w('evasion|unblockable') },
  { key: 'do:protect', label: 'Protects Your Things', kind: 'do', re: ['(you control|equipped creature|enchanted creature|target)[^.\\n]* (have|has|gains?) [^.\\n]*(hexproof|indestructible|protection|shroud|ward)', 'phases? out'], words: w('protects?|protection|hexproof|indestructible') },
  { key: 'do:untap', label: 'Untaps Things', kind: 'do', re: ['untap (another |up to |target |all |each |that |two |it)'], words: w('untaps?(?: (?:things|stuff|artifacts?|creatures?))?|untappers?') },
  { key: 'do:mill', label: 'Fills Your Graveyard', kind: 'do', re: ['(, |\\. |then |and |may |: |^|\\n)(you )?mill ', 'surveil', 'discard [^.\\n]*cards?[^.\\n]*(draw|:)', 'draw [^.\\n]*, then discard'], words: w('self[- ]mill|mills?|fills? (?:my|your) graveyard|loots?|looting') },
  { key: 'do:sac', label: 'Sacrifice Outlet', kind: 'do', re: ['sacrifice (another|an?|x|one or more|two) (?!~)[^.:\\n]*:', 'may sacrifice (another|an?) '], words: w('sac(?:rifice)? outlets?|sacrifices? (?:things|stuff|creatures?|artifacts?|tokens?)') },
  { key: 'do:discard', label: 'Makes Them Discard', kind: 'do', re: ['(opponent|player|players) discards?'], words: w('discards?') },

  /* ---- what it is ---- */
  ...([
    ['equipment', 'Equipment', 'equipments?'], ['vehicle', 'Vehicles', 'vehicles?'], ['aura', 'Auras', 'auras?'], ['saga', 'Sagas', 'sagas?'],
    ['artifact', 'Artifacts', 'artifacts?'], ['enchantment', 'Enchantments', 'enchantments?'], ['planeswalker', 'Planeswalkers', 'planeswalkers?|walkers?'],
    ['creature', 'Creatures', 'creatures?'], ['instant', 'Instants', 'instants?'], ['sorcery', 'Sorceries', 'sorcer(?:y|ies)'], ['legendary', 'Legendary', 'legendary|legends?|legendaries'],
  ] as const).map(([t, label, words]): Trait => ({ key: 'is:' + t, label, kind: 'is', re: [t], q: `t:${t}`, words: w(words) })),
  { key: 'is:spell', label: 'Instants & Sorceries', kind: 'is', re: ['instant|sorcery'], q: '(t:instant or t:sorcery)', words: w('instants? (?:and|or|&) sorcer(?:y|ies)|sorcer(?:y|ies) (?:and|or) instants?') },
];
const BY_KEY = new Map(TRAITS.map((t) => [t.key, t]));

/** Creature types ("sub:soldier") and a mana value cap ("mv:2") are traits too, made on the spot. */
export function traitOf(key: string): Trait | undefined {
  const hit = BY_KEY.get(key);
  if (hit) return hit;
  const [kind, v] = key.split(':');
  if (kind === 'mv' && /^\d+$/.test(v)) return { key, label: `${v} Mana or Less`, kind: 'is', re: [], q: `mv<=${v}`, words: /$^/g };
  if (kind === 'sub' && /^[a-z'-]+$/.test(v)) return { key, label: v[0].toUpperCase() + v.slice(1), kind: 'is', re: [v], q: `t:${v}`, words: /$^/g };
  return undefined;
}

/* ---------------- Reading a card ---------------- */

const texts = new WeakMap<TextCard, { full: string; bare: string }>();
/** Its text with "~" for itself, with and without reminder text. */
function textOf(c: TextCard) {
  let hit = texts.get(c);
  if (hit) return hit;
  let t = c.oracle;
  for (const face of c.name.split(' // ')) {
    t = t.split(face).join('~');
    const short = face.split(',')[0];
    if (short !== face) t = t.split(short).join('~');
  }
  // Legends go by a first name too ("When Niko enters").
  const first = c.name.split(/[ ,]/)[0];
  if (/\bLegendary\b/.test(c.typeLine) && first.length > 2 && !/^the$/i.test(first)) t = t.replace(new RegExp(`(\\bwhen(?:ever)? )${first.replace(/[^\w]/g, '.')}(?=[ ,])`, 'gi'), '$1~');
  t = t.replace(/\bthis (?:creature|artifact|enchantment|equipment|aura|vehicle|saga|land|planeswalker|permanent|card|spell|class|case|room|spacecraft|siege)\b/gi, '~');
  texts.set(c, (hit = { full: t, bare: t.replace(/ ?\([^)]*\)/g, '') }));
  return hit;
}

const compiled = new Map<string, RegExp>();
const rx = (s: string) => { let r = compiled.get(s); if (!r) compiled.set(s, (r = new RegExp(s, 'i'))); return r; };

const split = (keys: string[]) => {
  const ts = keys.map(traitOf).filter((t): t is Trait => !!t);
  return { when: ts.filter((t) => t.kind === 'when'), does: ts.filter((t) => t.kind === 'do'), is: ts.filter((t) => t.kind === 'is') };
};
/** The patterns for a trigger and an effect in one ability. */
const joined = (a: Trait, b: Trait) => a.re.flatMap((x) => b.re.map((y) => `${x}${ANY}${y}`));

/** Does the card have every one of these, with each effect tied to each trigger? */
export function hasTraits(c: TextCard, keys: string[]): boolean {
  const { when, does, is } = split(keys);
  const type = c.typeLine.split(' // ')[0];
  for (const t of is) if (t.key.startsWith('mv:') ? c.mv > +t.key.slice(3) : !rx(t.re[0]).test(type)) return false;
  if (!when.length && !does.length) return true;
  const { full, bare } = textOf(c);
  const has = (t: Trait, res: string[]) => res.some((r) => rx(r).test(t.reminder ? full : bare));
  if (!does.length) return when.every((t) => has(t, t.re));
  if (!when.length) return does.every((t) => has(t, t.whole ? [...t.re, t.whole] : t.re));
  return when.every((a) => does.every((b) => has(b, joined(a, b)) || (!!b.whole && rx(b.whole).test(full) && has(a, a.re))));
}

/** The same thing as a Scryfall search. `loose`: trigger and effect anywhere on the card, for a pair Scryfall finds too
 *  complex to look for in one ability (hasTraits still holds the cards to that). */
export function traitQuery(keys: string[], loose = false): string {
  const { when, does, is } = split(keys);
  const find = (t: Trait, res: string[]) => res.map((r) => `${t.reminder ? 'fo' : 'o'}:/${r.replace(/\//g, '\\/')}/`);
  const any = (xs: string[]) => (xs.length > 1 ? `(${xs.join(' or ')})` : xs[0]);
  const parts = is.map((t) => t.q!);
  if (!does.length || loose) parts.push(...when.map((t) => any(find(t, t.re))));
  if (!when.length || loose) parts.push(...does.map((t) => any(find(t, t.whole ? [...t.re, t.whole] : t.re))));
  if (!loose) for (const a of when) for (const b of does) {
    const alts = find(b, joined(a, b));
    if (b.whole) alts.push(`(${find(b, [b.whole])[0]} ${any(find(a, a.re))})`);
    parts.push(any(alts));
  }
  return parts.join(' ');
}

/** How many things its text makes, for putting the ones that make more first. */
export function thingsMade(c: TextCard): number {
  const N: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, x: 3, that: 2 };
  let n = 0;
  for (const line of textOf(c).full.split('\n')) {
    const makes = [...line.matchAll(/create (\w+)[^.]*?token/gi)].reduce((s, m) => s + (N[m[1].toLowerCase()] ?? (Number(m[1]) || 1)), 0);
    n += makes * (makes && /^when(ever)? ~[^,.]* (or|and) /i.test(line) ? 2 : 1);
  }
  return n;
}

/* ---------------- Chips for a card ---------------- */

/** What it does itself: "more cards like this". */
export function ownTraits(c: TextCard): string[] {
  const out = TRAITS.filter((t) => t.key !== 'is:spell' && t.key !== 'is:legendary' && hasTraits(c, [t.key])).map((t) => t.key);
  // "Makes Tokens" says nothing more once the kind of token is there.
  return out.includes('do:artifacts') || out.includes('do:creatures') ? out.filter((k) => k !== 'do:tokens') : out;
}

const CARED: [string, RegExp][] = [
  ['is:equipment', /\bEquipment\b/i], ['is:vehicle', /\bVehicles?\b/i], ['is:aura', /\bAuras?\b/i], ['is:saga', /\bSagas?\b/i],
  ['is:spell', /\binstants?\b[^.\n]*\bsorcer(?:y|ies)\b/i], ['is:artifact', /\bartifacts?\b/i], ['is:enchantment', /\benchantments?\b/i], ['is:planeswalker', /\bplaneswalkers?\b/i], ['is:legendary', /\b(?:legendary|historic)\b/i],
];

/**
 * What goes with it: the cards it works on, read off its text. Someone who blinks things wants enters triggers, someone
 * who draws off Equipment wants Equipment. `cares`: its text without passing mentions (engine/roles.ts caringText).
 */
export function partnerTraits(c: TextCard, cares: string = c.oracle, tribes: string[] = []): string[] {
  const own = new Set(ownTraits(c));
  const text = textOf({ ...c, oracle: cares }).bare.replace(/create[^.\n]*tokens?/gi, '');
  const out: string[] = [];
  const add = (on: boolean, ...keys: string[]) => { if (on) for (const k of keys) if (!out.includes(k)) out.push(k); };
  for (const [k, re] of CARED) add(re.test(text), k);
  add(true, ...tribes);
  add(own.has('do:blink') || own.has('do:retrigger') || own.has('do:bounce'), 'when:enters');
  add(/\bartifacts?\b[^.\n]*\b(?:enters?|entered)\b/i.test(text), 'do:artifacts', 'do:many');
  add(/\bcreatures?\b[^.\n]*\b(?:enters?|entered)\b/i.test(text), 'do:creatures', 'do:many');
  add(/\btokens?\b/i.test(text), 'do:tokens');
  add(own.has('do:sac'), 'when:dies', 'do:tokens');
  add(own.has('when:others-die'), 'do:sac', 'do:creatures');
  add(own.has('when:enters'), 'do:blink', 'do:retrigger');
  add(own.has('when:dies'), 'do:sac');
  add(own.has('do:tokens') || own.has('do:creatures') || own.has('do:artifacts'), 'when:others-enter');
  add(own.has('when:attacks') || own.has('when:damage'), 'do:evasion');
  add(/whenever you gain life/i.test(text), 'do:lifegain');
  add(/whenever you draw/i.test(text), 'do:draw');
  add(/\+1\/\+1 counters? on/i.test(text), 'do:counters');
  add(own.has('do:recursion'), 'do:mill');
  add(own.has('when:tap'), 'do:untap');
  return out.filter((k) => !own.has(k));
}

/* ---------------- Typing it ---------------- */

const FILLER = /\b(?:cards?|that|which|who|have|has|having|with|its|their|own|also|would|like|some|something|do|does|can|and|or|when|whenever|it|they|them|an?|the|on|make|makes|making|create|creates|give|gives|me|my|i|want|more|multiple|triggers?|abilit(?:y|ies)|effects?|etc|really|just|good|for|to|in|of|play|cast)\b/g;
/** Reads "equipment with an ETB trigger" into chips. `rest`: the words no chip covers, for a plain search. */
export function readTraits(text: string): { keys: string[]; rest: string } {
  let t = ` ${text.toLowerCase().replace(/[’‘]/g, "'").replace(/[,;!?]|\.(?!\d)/g, ' ').replace(/\s+/g, ' ')} `;
  const keys: string[] = [];
  const take = (key: string, re: RegExp) => { t = t.replace(re, () => { if (!keys.includes(key)) keys.push(key); return ' '; }); };
  // Longer ideas first, so "makes multiple artifacts" isn't read as the card type.
  t = t.replace(/\b(?:make|makes|making|create|creates|creating) (multiple|several|many|two or more|lots of|a bunch of) (artifacts?|creatures?|treasures?|clues?)\b/g, (_, n, x) => ` makes ${n} things makes ${x} `);
  take('is:spell', BY_KEY.get('is:spell')!.words);
  for (const x of TRAITS) if (x.kind === 'do') take(x.key, x.words);
  for (const x of TRAITS.filter((y) => y.key.startsWith('when:others'))) take(x.key, x.words);
  for (const x of TRAITS) if (x.kind === 'when') take(x.key, x.words);
  for (const x of TRAITS) if (x.kind === 'is') take(x.key, x.words);
  const rest = t.replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
  return { keys: keys.includes('do:many') ? keys.filter((k) => k !== 'do:tokens') : keys, rest };
}
