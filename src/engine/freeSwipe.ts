import type { Board, Card, Color, Deck, DeckCard } from '../data/types';
import { fitsIdentity, isSyntaxQuery } from '../data/cards';
import { formatBlock } from './pauper';
import { maxCopies } from './copies';

/**
 * Free Swipe: swipe through any search, no deck needed. Plain words ("blue mana rocks", "cheap
 * green removal") are read into a Scryfall search; Scryfall syntax is used as typed.
 */

/** Phrases that mean a Scryfall tag or filter. Longest phrases first, so "spot removal" wins over "removal". */
const PHRASES: [RegExp, string][] = [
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
  [/\bgoad\w*\b/, 'otag:goad'],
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

const COLOR_WORDS: Record<string, string> = {
  white: 'w', blue: 'u', black: 'b', red: 'r', green: 'g', colorless: 'c',
  azorius: 'wu', dimir: 'ub', rakdos: 'br', gruul: 'rg', selesnya: 'gw', orzhov: 'wb', izzet: 'ur', golgari: 'bg', boros: 'rw', simic: 'gu',
  esper: 'wub', grixis: 'ubr', jund: 'brg', naya: 'rgw', bant: 'gwu', abzan: 'wbg', jeskai: 'urw', sultai: 'bgu', mardu: 'rwb', temur: 'gur',
};

const STOP = new Set(('a an the and or of for to in on with that which who i im my me want wanting looking look find show some any good best great ' +
  'cards card deck decks fit fits fitting into color colors colour identity mono only just like similar stuff things ones type types spells spell mana commander edh').split(' '));

const IRREGULAR: Record<string, string> = { elves: 'elf', dwarves: 'dwarf', wolves: 'wolf', werewolves: 'werewolf', mice: 'mouse', fungi: 'fungus', sphinxes: 'sphinx', foxes: 'fox', allies: 'ally', harpies: 'harpy', dryads: 'dryad', octopuses: 'octopus', thopters: 'thopter' };
const singular = (w: string) => IRREGULAR[w] || (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') ? w.slice(0, -1) : w);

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
  let t = ` ${text.toLowerCase().replace(/[’']/g, '').replace(/[,.;!?]/g, ' ')} `;
  const parts: string[] = [];
  const take = (re: RegExp, out: string | ((m: RegExpMatchArray) => string)) => {
    const g = new RegExp(re.source, 'g');
    t = t.replace(g, (...args) => {
      const m = args.slice(0, -2) as unknown as RegExpMatchArray;
      parts.push(typeof out === 'string' ? out.replace('$1', m[1] ?? '') : out(m));
      return ' ';
    });
  };
  take(/(?:under|below|less than|<)\s*\$\s*(\d+(?:\.\d+)?)|(?:under|below|less than)\s*(\d+(?:\.\d+)?)\s*(?:dollars?|bucks|usd)/, (m) => `usd<${m[1] ?? m[2]}`);
  take(/\b(\d+)\s*(?:mana|mv|cmc|drops?)\b|\b(\d+)-drops?\b/, (m) => `mv=${m[1] ?? m[2]}`);
  for (const [re, out] of PHRASES) take(re, out);
  for (const [re, out] of TYPES) take(re, out);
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

/** Free Swipe's saved cards, newest first, no repeats. */
export function saveCard(saved: string[], name: string): string[] {
  return [name, ...saved.filter((n) => n !== name)];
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
    if (!fitsIdentity(c, identity) || formatBlock(c, deck)) { offColor.push(c.name); continue; }
    const j = out.findIndex((x) => x.name === c.name && x.board === board);
    const inMain = out.some((x) => x.name === c.name && x.board === 'main');
    if (j >= 0 || (board === 'maybe' && inMain) || maxCopies(c) < 1) { had.push(c.name); continue; }
    if (board === 'main') { const m = out.findIndex((x) => x.name === c.name && x.board === 'maybe'); if (m >= 0) out.splice(m, 1); }
    out.push({ name: c.name, qty: 1, board, addedBy: 'search' });
    added.push(c.name);
  }
  return { cards: out, added, offColor, had };
}
