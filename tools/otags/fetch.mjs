// The names of Scryfall's card tags (otags), for the goal box: writes public/otags.json when the site is built.
// Scryfall has no API for the list, only the page https://scryfall.com/docs/tagger-tags. If the page can't be read,
// the list the live site already has is kept; without either, the goal box asks about tags one name at a time.
import { writeFileSync } from 'node:fs';

const PAGE = 'https://scryfall.com/docs/tagger-tags';
const LIVE = (process.env.SITE_URL || 'https://getswipeforge.com/').replace(/\/?$/, '/') + 'otags.json';
const MIN = 1500; // far fewer than this means the page changed, not that tags went away

/** Tag names on the page: links that search by card tag (artwork tags use another keyword), else the "(functional)" sections. */
export function readTags(html) {
  const names = new Set();
  for (const m of html.matchAll(/q=(?:oracletag|otag|oracle-tag|function)(?:%3A|:)(?:%22|")?([a-z0-9-]+)/gi)) names.add(m[1].toLowerCase());
  if (names.size < MIN) {
    for (const part of html.split(/<h[1-6][^>]*>/i).filter((p) => /^[^<]*\(functional\)/i.test(p))) {
      for (const m of part.matchAll(/<a\b[^>]*>\s*([a-z0-9-]+)\s*<\/a>/gi)) names.add(m[1].toLowerCase());
    }
  }
  // One-off groupings (a set's cycle, joke tags) never describe a deck.
  return [...names].filter((t) => t.length > 2 && !/^(?:cycle|deprecated|aesthetic|functional-reminder|anagram)-/.test(t)).sort();
}

async function main() {
  const get = async (url) => {
    const r = await fetch(url, { headers: { 'User-Agent': 'tag-list/1.0', Accept: 'text/html,application/json;q=0.9,*/*;q=0.8' }, signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`${r.status} from ${url}`);
    return r;
  };
  let tags = [];
  try {
    const html = await (await get(PAGE)).text();
    tags = readTags(html);
    console.log(`Scryfall tag page: ${html.length} characters, ${tags.length} card tags`);
  } catch (e) { console.log('Scryfall tag page:', e.message); }
  if (tags.length < MIN) {
    try { tags = await (await get(LIVE)).json(); console.log(`kept the live site's list: ${tags.length}`); } catch (e) { console.log('live list:', e.message); }
  }
  if (!Array.isArray(tags) || tags.length < MIN) { console.log('::warning::No Scryfall tag list in this build'); return; }
  writeFileSync(new URL('../../public/otags.json', import.meta.url), JSON.stringify(tags));
  console.log('has cheaper-than-mv:', tags.includes('cheaper-than-mv'), '| sample:', tags.filter((_, i) => i % Math.ceil(tags.length / 40) === 0).join(' '));
}
if (process.argv[1]?.endsWith('fetch.mjs')) await main();
