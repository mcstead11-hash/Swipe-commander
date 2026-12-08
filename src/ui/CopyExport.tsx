import { exportPrinting } from '../engine/pauper';
import { useState } from 'react';
import { exportText, SITE_INFO } from '../engine/importExport';
import { useDeck, useStore } from '../state/store';

/** Copies the deck to the clipboard in the chosen deck site's import format, commander marked. */
export function useCopyDeck() {
  const deck = useDeck();
  const site = useStore((s) => s.settings.deckSite ?? 'moxfield');
  const [copied, setCopied] = useState(false);
  const label = SITE_INFO[site].label;
  const copy = async () => {
    if (!deck) return;
    const text = exportText(deck.commanders, deck.cards, site, deck.companion, exportPrinting(deck));
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { window.prompt('Copy your list', text); }
  };
  return { copy, copied, label, ready: !!deck };
}

/** Copy the deck to the clipboard in the chosen deck site's import format, commander marked. */
export function CopyExport({ compact }: { compact?: boolean }) {
  const { copy, copied, label, ready } = useCopyDeck();
  if (!ready) return null;
  return (
    <div className={'row copy-export' + (compact ? ' compact' : '')}>
      <button className="btn ghost wide" onClick={copy}>{copied ? `✓ Copied, paste into ${label}` : `📋 Copy for ${label}`}</button>
    </div>
  );
}
