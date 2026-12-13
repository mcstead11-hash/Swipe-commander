/**
 * Plain words for when card sites don't answer (deck screens' Retry note, the empty feed)
 * and for being offline. Source ids come from src/sources; most of them search Scryfall.
 */
const SITE: Record<string, string> = { edhrec: 'EDHREC', spellbook: 'Commander Spellbook' };
const siteOf = (id: string) => SITE[id] ?? 'Scryfall';

/** The card sites that failed, by name, deduped, in a fixed order. */
export function failedSites(ids: string[]): string[] {
  const order = ['Scryfall', 'EDHREC', 'Commander Spellbook'];
  const names = new Set(ids.map(siteOf));
  return order.filter((n) => names.has(n));
}

const list = (n: string[]) => (n.length <= 1 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`);

/** One line for the Retry note on deck screens. */
export function loadWarningText(ids: string[], online: boolean): string {
  if (!online) return "You're offline. Some suggestions didn't load.";
  const sites = failedSites(ids);
  if (!sites.length) return "Some suggestions didn't load.";
  return `${list(sites)} ${sites.length === 1 ? 'is' : 'are'} slow to answer. Some suggestions didn't load.`;
}

/** What an empty feed says when loading failed rather than running out. */
export function emptyFeedText(ids: string[], online: boolean): string {
  if (!online) return "You're offline. Cards come back when you reconnect.";
  const sites = failedSites(ids);
  return sites.length ? `Couldn't reach ${list(sites)}.` : "Couldn't load cards right now.";
}
