import { useState } from 'react';
import { exportText, SITE_INFO } from '../engine/importExport';
import { useDeck, useStore } from '../state/store';

/** Copy the deck to the clipboard in the chosen deck site's import format, commander marked. */
export function CopyExport({ compact }: { compact?: boolean }) {
  const deck = useDeck();
  const site = useStore((s) => s.settings.deckSite ?? 'moxfield');
  const [copied, setCopied] = useState(false);
  if (!deck) return null;
  const label = SITE_INFO[site].label;
  const copy = async () => {
    const text = exportText(deck.commanders, deck.cards, site, deck.companion);
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { window.prompt('Copy your list', text); }
  };
  return (
    <div className={'row copy-export' + (compact ? ' compact' : '')}>
      <button className="btn ghost wide" onClick={copy}>{copied ? `✓ Copied, paste into ${label}` : `📋 Copy for ${label}`}</button>
    </div>
  );
}
