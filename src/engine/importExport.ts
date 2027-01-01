import { getJson, withProxy } from '../data/http';
import type { DeckCard, DeckSite } from '../data/types';

/** Deck list import (text, Moxfield, Archidekt) and export. */

export interface ParsedDeck {
  name: string;
  commanders: string[];
  companion?: string;
  cards: ParsedCard[];
  maybe: ParsedCard[];
  /** Sideboard cards (left out = none). */
  side?: ParsedCard[];
  /** `moxfield:<publicId>` / `archidekt:<id>` for a link import (saved as the deck's importedFrom). */
  source?: string;
}

export interface ParsedCard { name: string; qty: number; tags?: string[] }

/** An import's cards as deck entries: the 99 (commanders and companion left out), Sideboard and Maybe Deck, with their tags. */
export function importedCards(d: ParsedDeck, skip: (name: string) => boolean): DeckCard[] {
  const as = (board: DeckCard['board']) => (c: ParsedCard): DeckCard =>
    ({ name: c.name, qty: c.qty, board, addedBy: 'import', ...(c.tags?.length ? { tags: c.tags } : {}) });
  return [
    ...d.cards.filter((c) => !skip(c.name)).map(as('main')),
    ...(d.side || []).filter((c) => !skip(c.name)).map(as('side')),
    ...d.maybe.map(as('maybe')),
  ];
}

/** Category names deck sites use for boards, never kept as your own tags. */
const BOARD_CATS = /^(commanders?|maybe(board)?|considering|sideboard|companions?|premium|tokens?|attractions?|stickers?)$/i;

/** Tags written on a list line: Archidekt's "[Ramp,Draw]" categories and Moxfield's "#Ramp" tags. */
export function lineTags(line: string): string[] {
  const out: string[] = [];
  const cat = line.match(/\[([^\]]*)\]\s*(\^[^^]*\^)?\s*$/);
  if (cat) for (const t of cat[1].split(',')) { const n = t.replace(/\{[^}]*\}/g, '').trim(); if (n && !BOARD_CATS.test(n)) out.push(n); }
  const hash = line.match(/\s#(.*)$/);
  if (hash) for (const t of hash[1].split(/\s+#/)) { const n = t.replace(/^!/, '').trim(); if (n) out.push(n); }
  return [...new Set(out)].slice(0, 6);
}

/** Cards in an import's main deck, commanders counted once. */
export function importedCount(d: ParsedDeck): number {
  const cmdrs = new Set(d.commanders.map((n) => n.toLowerCase()));
  return d.commanders.length + d.cards.filter((c) => !cmdrs.has(c.name.toLowerCase())).reduce((s, c) => s + c.qty, 0);
}
/** Under 100 cards = a deck to finish: it goes straight to swiping, no Upgrade goal page. */
export const isUnfinishedImport = (d: ParsedDeck) => importedCount(d) < 100;

const LINE = /^\s*(\d+)\s*x?\s+(.+?)\s*$/i;

function cleanName(raw: string) {
  return raw
    .replace(/\s+\*[A-Z]+\*\s*$/i, '') // *F* foil markers
    .replace(/\s+\[[^\]]*\]\s*$/g, '') // [Category] tags (Archidekt)
    .replace(/\s+\^[^^]*\^\s*$/g, '') // ^tags^
    .replace(/\s+\([A-Z0-9]{2,6}\)\s*[\w★†-]*\s*$/i, '') // (SET) 123
    .replace(/\s+#.*$/, '')
    .trim();
}

export function parseText(text: string): ParsedDeck {
  const out: ParsedDeck = { name: 'Imported deck', commanders: [], cards: [], maybe: [] };
  let section: 'main' | 'commander' | 'maybe' | 'side' | 'companion' | 'skip' = 'main';
  const side: ParsedCard[] = [];
  // Our own plain copy has no headings: the deck, a blank line, then one or two commanders.
  const blocks = text.trim().split(/\r?\n\s*\r?\n/).map((b) => b.split(/\r?\n/).map((l) => l.trim()));
  const plain = blocks.length === 2 && blocks[1].length <= 2 && blocks[0].length > 2
    && blocks[1].every((l) => /^1x?\s/.test(l)) && blocks[0].every((l) => LINE.test(l));
  let started = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { if (started && plain) section = 'commander'; continue; }
    started = true;
    const header = line.replace(/^\/\/\s*|^#+\s*/, '').replace(/:$/, '').toLowerCase();
    if (/^(commanders?|command zone)\b/.test(header) && !LINE.test(line)) { section = 'commander'; continue; }
    if (/^sideboard\b/.test(header) && !LINE.test(line)) { section = 'side'; continue; }
    if (/^(maybe(board)?|considering)\b/.test(header) && !LINE.test(line)) { section = 'maybe'; continue; }
    if (/^companions?\b/.test(header) && !LINE.test(line)) { section = 'companion'; continue; }
    if (/^(deck|main(board)?|mainboard|creatures?|lands?|instants?|sorcer(y|ies)|artifacts?|enchantments?|planeswalkers?|battles?|other|spells)\b/.test(header) && !LINE.test(line)) { section = 'main'; continue; }
    if (/^(tokens?|attractions?|stickers?)\b/.test(header) && !LINE.test(line)) { section = 'skip'; continue; }
    if (line.startsWith('//')) continue;
    const m = line.match(LINE);
    const qty = m ? Number(m[1]) : 1;
    let name = cleanName(m ? m[2] : line);
    const isCmdrTag = /\[commander\b/i.test(line) || /\*CMDR\*/i.test(line);
    if (!name) continue;
    name = name.replace(/\s*\*CMDR\*\s*/i, '').trim();
    if (section === 'skip') continue;
    const tags = lineTags(line);
    const entry: ParsedCard = tags.length ? { name, qty, tags } : { name, qty };
    const isSideTag = /\[sideboard\b/i.test(line);
    const isMaybeTag = /\[(maybe(board)?|considering)\b/i.test(line);
    if (section === 'commander' || isCmdrTag) out.commanders.push(name);
    else if (section === 'companion') out.companion = name;
    else if (section === 'maybe' || isMaybeTag) out.maybe.push(entry);
    else if (section === 'side' || isSideTag) side.push(entry);
    else {
      const prev = out.cards.find((c) => c.name === name);
      if (prev) prev.qty += qty; else out.cards.push(entry);
    }
  }
  // MTGO-style exports (Moxfield's "Copy for MTGO") put the commander(s) alone in the sideboard.
  if (!out.commanders.length && side.length >= 1 && side.length <= 2) out.commanders.push(...side.map((c) => c.name));
  else if (side.length) out.side = side;
  return out;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const MOXFIELD_HELP = 'On Moxfield: open the deck, tap More (⋯) > Export > Copy for MTGO/plain text, then paste the list below.';
export const ARCHIDEKT_HELP = 'On Archidekt: open the deck, tap Export (or Extras > Export) > Copy, then paste the list below.';

/** Direct first, then through the proxy (if one is set). */
async function fetchDeckJson(url: string, proxy: string): Promise<any | null> {
  const direct = await getJson<any>(url);
  if (direct) return direct;
  return proxy.trim() ? getJson<any>(withProxy(url, proxy)) : null;
}

export function isDeckLink(s: string) {
  // (moxfield.com/users/… and archidekt.com/u/… are whole profiles: engine/profileImport.ts)
  return /moxfield\.com\/decks\/|archidekt\.com\/(api\/)?decks\//.test(s);
}

export async function importUrl(url: string, proxy = ''): Promise<ParsedDeck | { error: string }> {
  const mox = url.match(/moxfield\.com\/decks\/([\w-]+)/);
  if (mox) {
    const json = await fetchDeckJson(`https://api2.moxfield.com/v3/decks/all/${mox[1]}`, proxy);
    if (!json) return { error: proxy.trim()
      ? `Moxfield didn't answer through your link proxy. ${MOXFIELD_HELP}`
      : `Moxfield links need a link proxy (Profile > Advanced). ${MOXFIELD_HELP}` };
    const tagsOf: Record<string, string[]> = json.authorTags || {};
    const board = (b: any): ParsedCard[] => Object.values(b?.cards || {}).map((e: any) => {
      const tags = (tagsOf[e.card.name] || []).filter((t) => typeof t === 'string' && t.trim()).slice(0, 6);
      return tags.length ? { name: e.card.name, qty: e.quantity, tags } : { name: e.card.name, qty: e.quantity };
    });
    const boards = json.boards || {};
    return {
      name: json.name || 'Moxfield deck',
      commanders: board(boards.commanders).map((c) => c.name),
      companion: board(boards.companions)[0]?.name,
      cards: board(boards.mainboard),
      maybe: board(boards.maybeboard),
      ...(Object.keys(boards.sideboard?.cards || {}).length ? { side: board(boards.sideboard) } : {}),
      source: `moxfield:${json.publicId || mox[1]}`,
    };
  }
  const arch = url.match(/archidekt\.com\/(?:api\/)?decks\/(\d+)/);
  if (arch) {
    const json = await fetchDeckJson(`https://archidekt.com/api/decks/${arch[1]}/`, proxy);
    if (!json) return { error: `Couldn't reach Archidekt${proxy.trim() ? '' : ' (a link proxy may help: Home > Collection & sync)'}. ${ARCHIDEKT_HELP}` };
    const out: ParsedDeck = { name: json.name || 'Archidekt deck', commanders: [], cards: [], maybe: [], source: `archidekt:${arch[1]}` };
    const excludedCats = new Set((json.categories || []).filter((c: any) => c.includedInDeck === false).map((c: any) => c.name));
    for (const e of json.cards || []) {
      const name = e.card?.oracleCard?.name || e.card?.name;
      const cats: string[] = e.categories || [];
      if (!name) continue;
      const tags = cats.filter((c) => !BOARD_CATS.test(c) && !excludedCats.has(c)).slice(0, 6);
      const entry: ParsedCard = tags.length ? { name, qty: e.quantity, tags } : { name, qty: e.quantity };
      if (cats.includes('Commander')) out.commanders.push(name);
      else if (cats.some((c) => /^sideboard$/i.test(c))) (out.side ??= []).push(entry);
      else if (cats.some((c) => /maybe/i.test(c)) || cats.some((c) => excludedCats.has(c))) out.maybe.push(entry);
      else out.cards.push(entry);
    }
    return out;
  }
  return { error: 'That link doesn\'t look like a Moxfield or Archidekt deck.' };
}

export const SITE_INFO = {
  moxfield: { label: 'Moxfield', open: 'https://moxfield.com/decks/personal', linkHint: 'moxfield.com/decks/…' },
  archidekt: { label: 'Archidekt', open: 'https://archidekt.com/sandbox', linkHint: 'archidekt.com/decks/…' },
} as const;

/** The site a deck goes back to: the one picked in Profile, else the one it came from. */
export const siteFor = (picked?: DeckSite, importedFrom?: string): DeckSite =>
  picked ?? (importedFrom?.startsWith('archidekt:') ? 'archidekt' : 'moxfield');

/** Just the cards on one side board, one per line: Maybe and Sideboard are copied on their own, never with the deck. */
export function boardText(cards: { name: string; qty: number; board?: string }[], board: 'maybe' | 'side'): string {
  return cards.filter((c) => c.board === board).map((c) => `${c.qty} ${c.name}`).join('\n');
}

/**
 * The deck itself: commanders and the main board. Sideboard and Maybe cards are never in it (see `boardText`).
 * 'plain' has no heading lines, because apps like Cockatrice read "Commander" as a card: the deck, one blank line,
 * then the commanders. Cockatrice puts whatever follows a lone blank line in the sideboard, where commanders go.
 * `printing`: a set and collector number per card, for printings you chose and for Pauper Commander decks (the
 * common printing, uncommon for commanders), written the way Moxfield and Archidekt read them: "1 Opt (DMU) 60".
 */
export function exportText(commanders: string[], cards: { name: string; qty: number; board?: string; tags?: string[] }[], style: 'moxfield' | 'archidekt' | 'plain', companion?: string,
  printing?: (name: string, asCommander: boolean) => { set: string; number?: string } | null | undefined): string {
  const main = cards.filter((c) => (c.board ?? 'main') === 'main');
  const at = (name: string, cmdr = false) => {
    const p = style !== 'plain' ? printing?.(name, cmdr) : null;
    return p?.set ? `${name} (${p.set.toUpperCase()})${p.number ? ' ' + p.number : ''}` : name;
  };
  const line = (c: { name: string; qty: number }) => `${c.qty} ${at(c.name)}`;
  if (style === 'archidekt') {
    return [
      ...commanders.map((n) => `1 ${at(n, true)} [Commander{top}]`),
      ...(companion ? [`1 ${at(companion)} [Companion]`] : []),
      // Archidekt reads "[Ramp,Draw]" as categories, the first being the card's main one.
      ...main.map((c) => (c.tags?.length ? `${line(c)} [${c.tags.map((t) => t.replace(/[[\],{}]/g, '')).join(',')}]` : line(c))),
    ].join('\n');
  }
  if (style === 'moxfield') {
    // Moxfield's bulk-edit format: commanders get their own section.
    return [
      ...main.map(line),
      '',
      'COMMANDER:',
      ...commanders.map((n) => `1 ${at(n, true)}`),
      ...(companion ? ['', 'COMPANION:', `1 ${at(companion)}`] : []),
    ].join('\n');
  }
  // A companion sits outside the 100 and can't be marked without a heading, so it's left out here.
  return [...main.map(line), '', ...commanders.map((n) => `1 ${n}`)].join('\n');
}
