import { useRef, useState, type ReactNode } from 'react';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { importCollectionUrl, isCollectionLink, parseCollectionText, type CollectionCard } from '../engine/collectionImport';

/**
 * One box for a collection: a Moxfield or Archidekt collection link, a pasted CSV export or
 * plain list, or an uploaded CSV file.
 */
export function CollectionImport({ onAdd, onMsg, children }: {
  onAdd: (cards: CollectionCard[], from: string) => void;
  onMsg: (msg: string) => void;
  children?: ReactNode;
}) {
  const proxy = useStore((s) => s.settings.corsProxy || tuning.network.corsProxy);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const isLink = isCollectionLink(text) && !text.trim().includes('\n');

  const addText = (t: string, from = '') => {
    const cards = parseCollectionText(t);
    if (!cards.length) return onMsg("Couldn't find any cards in that. Paste one card per line, a CSV export, or a collection link.");
    onAdd(cards, from);
    setText('');
  };

  const go = async () => {
    const t = text.trim();
    if (!t) return;
    if (!isLink) return addText(t);
    setBusy(true);
    const res = await importCollectionUrl(t, proxy, { onProgress: onMsg });
    setBusy(false);
    if ('error' in res) return onMsg(res.error);
    const label = res.site === 'moxfield' ? 'Moxfield' : 'Archidekt';
    if (!res.cards.length) return onMsg(`That ${label} collection looks empty.`);
    setText('');
    onAdd(res.cards, `Read ${res.cards.length.toLocaleString()} cards from ${label}${res.truncated ? ' (it stopped partway, so try again or use a CSV export for the rest)' : ''}. `);
  };

  return (
    <>
      <textarea
        className="input"
        rows={3}
        placeholder="Paste a Moxfield or Archidekt collection link, a CSV export, or one card per line"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="row wrap">
        <button className="btn ghost" disabled={!text.trim() || busy} onClick={go}>{busy ? 'Reading…' : isLink ? 'Import Collection' : 'Add to Collection'}</button>
        <button className="btn ghost" disabled={busy} onClick={() => fileRef.current?.click()}>Upload CSV</button>
        {children}
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) addText(await f.text(), `Read ${f.name}. `);
          }}
        />
      </div>
    </>
  );
}
