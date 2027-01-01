import { exportPrinting } from '../engine/pauper';
import { useState } from 'react';
import { boardText, exportText, SITE_INFO, siteFor } from '../engine/importExport';
import { useDeck, useStore } from '../state/store';

/** site = your deck site's import format; plain = just the cards, for anywhere else; maybe / side = that pile alone. */
export type CopyKind = 'site' | 'plain' | 'maybe' | 'side';

/** Copies the deck (commanders + main board only) to the clipboard, or one of its side piles on its own. */
export function useCopyDeck() {
  const deck = useDeck();
  const site = siteFor(useStore((s) => s.settings.deckSite), deck?.importedFrom);
  const [copied, setCopied] = useState<CopyKind | null>(null);
  const label = SITE_INFO[site].label;
  const copy = async (kind: CopyKind = 'site') => {
    if (!deck) return;
    const text = kind === 'maybe' || kind === 'side' ? boardText(deck.cards, kind)
      : exportText(deck.commanders, deck.cards, kind === 'site' ? site : 'plain', deck.companion, exportPrinting(deck));
    try { await navigator.clipboard.writeText(text); setCopied(kind); setTimeout(() => setCopied(null), 2500); }
    catch { window.prompt('Copy your list', text); }
  };
  const has = (board: 'maybe' | 'side') => !!deck?.cards.some((c) => c.board === board);
  return { copy, copied, site, label, ready: !!deck, hasMaybe: has('maybe'), hasSide: has('side') };
}

/** Copy the deck to the clipboard in the chosen deck site's import format, commander marked. */
export function CopyExport({ compact }: { compact?: boolean }) {
  const { copy, copied, label, ready } = useCopyDeck();
  if (!ready) return null;
  return (
    <div className={'row copy-export' + (compact ? ' compact' : '')}>
      <button className="btn ghost wide" onClick={() => copy()}>{copied ? `✓ Copied, paste into ${label}` : `Copy for ${label}`}</button>
    </div>
  );
}
