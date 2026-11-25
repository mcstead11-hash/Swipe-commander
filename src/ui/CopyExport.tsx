import { useState } from 'react';
import { exportText } from '../engine/importExport';
import { useDeck } from '../state/store';

/** Copy the deck to the clipboard in Moxfield's (or Archidekt's) import format, commander marked. */
export function CopyExport({ compact }: { compact?: boolean }) {
  const deck = useDeck();
  const [copied, setCopied] = useState('');
  if (!deck) return null;
  const copy = async (style: 'moxfield' | 'archidekt') => {
    const text = exportText(deck.commanders, deck.cards, style, deck.companion);
    try { await navigator.clipboard.writeText(text); setCopied(style); setTimeout(() => setCopied(''), 2500); }
    catch { window.prompt('Copy your list', text); }
  };
  return (
    <div className={'row copy-export' + (compact ? ' compact' : '')}>
      <button className="btn ghost wide" onClick={() => copy('moxfield')}>{copied === 'moxfield' ? '✓ Copied, paste into Moxfield' : '📋 Copy for Moxfield'}</button>
      <button className="btn ghost" onClick={() => copy('archidekt')}>{copied === 'archidekt' ? '✓ Copied' : 'Archidekt'}</button>
    </div>
  );
}
