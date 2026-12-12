import { getJson, withProxy } from '../data/http';

/** Deck list import (text, Moxfield, Archidekt) and export. */

export interface ParsedDeck {
  name: string;
  commanders: string[];
  companion?: string;
  cards: { name: string; qty: number }[];
  maybe: { name: string; qty: number }[];
  /** `moxfield:<publicId>` / `archidekt:<id>` for a link import (saved as the deck's importedFrom). */
  source?: string;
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
    .replace(/\s+\([A-Z0-9]{2,6}\)\s*[\w-]*\s*$/i, '') // (SET) 123
    .replace(/\s+#.*$/, '')
    .trim();
}

export function parseText(text: string): ParsedDeck {
  const out: ParsedDeck = { name: 'Imported deck', commanders: [], cards: [], maybe: [] };
  let section: 'main' | 'commander' | 'maybe' | 'side' | 'companion' | 'skip' = 'main';
  const side: { name: string; qty: number }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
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
    if (section === 'commander' || isCmdrTag) out.commanders.push(name);
    else if (section === 'companion') out.companion = name;
    else if (section === 'maybe') out.maybe.push({ name, qty });
    else if (section === 'side') side.push({ name, qty });
    else {
      const prev = out.cards.find((c) => c.name === name);
      if (prev) prev.qty += qty; else out.cards.push({ name, qty });
    }
  }
  // MTGO-style exports (Moxfield's "Copy for MTGO") put the commander(s) alone in the sideboard.
  if (!out.commanders.length && side.length >= 1 && side.length <= 2) out.commanders.push(...side.map((c) => c.name));
  else out.maybe.push(...side);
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
    const board = (b: any) => Object.values(b?.cards || {}).map((e: any) => ({ name: e.card.name, qty: e.quantity }));
    const boards = json.boards || {};
    return {
      name: json.name || 'Moxfield deck',
      commanders: board(boards.commanders).map((c) => c.name),
      companion: board(boards.companions)[0]?.name,
      cards: board(boards.mainboard),
      maybe: board(boards.maybeboard),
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
      if (cats.includes('Commander')) out.commanders.push(name);
      else if (cats.some((c) => /maybe/i.test(c)) || cats.some((c) => excludedCats.has(c))) out.maybe.push({ name, qty: e.quantity });
      else out.cards.push({ name, qty: e.quantity });
    }
    return out;
  }
  return { error: 'That link doesn\'t look like a Moxfield or Archidekt deck.' };
}

export const SITE_INFO = {
  moxfield: { label: 'Moxfield', open: 'https://moxfield.com/decks/personal', linkHint: 'moxfield.com/decks/…' },
  archidekt: { label: 'Archidekt', open: 'https://archidekt.com/sandbox', linkHint: 'archidekt.com/decks/…' },
} as const;

/**
 * `printing`: a set and collector number per card, for Pauper Commander decks (the common printing,
 * uncommon for commanders), written the way Moxfield and Archidekt read them: "1 Opt (DMU) 60".
 */
export function exportText(commanders: string[], cards: { name: string; qty: number; board?: string }[], style: 'moxfield' | 'archidekt' | 'plain', companion?: string,
  printing?: (name: string, asCommander: boolean) => { set: string; number?: string } | null | undefined): string {
  const main = cards.filter((c) => (c.board ?? 'main') === 'main');
  const maybe = cards.filter((c) => c.board === 'maybe');
  const at = (name: string, cmdr = false) => {
    const p = style !== 'plain' ? printing?.(name, cmdr) : null;
    return p?.set ? `${name} (${p.set.toUpperCase()})${p.number ? ' ' + p.number : ''}` : name;
  };
  const line = (c: { name: string; qty: number }) => `${c.qty} ${at(c.name)}`;
  if (style === 'archidekt') {
    return [
      ...commanders.map((n) => `1 ${at(n, true)} [Commander{top}]`),
      ...(companion ? [`1 ${companion} [Companion]`] : []),
      ...main.map(line),
      ...maybe.map((c) => `${line(c)} [Maybeboard{noDeck}{noPrice}]`),
    ].join('\n');
  }
  if (style === 'moxfield') {
    // Moxfield's bulk-edit format: commanders get their own section.
    return [
      ...main.map(line),
      '',
      'COMMANDER:',
      ...commanders.map((n) => `1 ${at(n, true)}`),
      ...(companion ? ['', 'COMPANION:', `1 ${companion}`] : []),
      ...(maybe.length ? ['', 'MAYBEBOARD:', ...maybe.map(line)] : []),
    ].join('\n');
  }
  return [
    'Commander', ...commanders.map((n) => `1 ${n}`),
    ...(companion ? ['', 'Companion', `1 ${companion}`] : []),
    '', 'Deck', ...main.map(line),
    ...(maybe.length ? ['', 'Maybeboard', ...maybe.map(line)] : []),
  ].join('\n');
}
