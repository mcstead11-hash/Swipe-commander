import { useState } from 'react';
import type { Board, Deck, DeckCard } from '../data/types';
import { useStore } from '../state/store';
import { bulkLabel, cleanTag, hasTag, MAX_TAGS } from '../engine/bulk';
import { deckTags } from './Tags';
import { Sheet } from './Sheets';

/** Deck tab, select mode: what to do with the picked cards. Stays put above the bottom menu. */
export function BulkBar({ deck, picked, allPicked, onAll, onClear }: {
  deck: Deck; picked: DeckCard[]; allPicked: boolean; onAll: () => void; onClear: () => void;
}) {
  const bulk = useStore((s) => s.bulkEdit);
  const undo = useStore((s) => s.undo);
  const [tagging, setTagging] = useState(false);
  const count = picked.reduce((n, c) => n + c.qty, 0);
  const last = deck.history[deck.history.length - 1];
  const move = (to: Board) => { bulk(picked, { what: 'move', to }); onClear(); };
  return (
    <>
      <div className="bulk-bar" role="toolbar" aria-label="Selected cards">
        <div className="bulk-top">
          {!count && last?.kind === 'bulk'
            ? <span role="status">{bulkLabel(last)} · <button className="link" onClick={undo}>Undo</button></span>
            : <span role="status"><b>{count}</b> Selected</span>}
          <button className="link" onClick={allPicked ? onClear : onAll}>{allPicked ? 'Clear' : 'Select All'}</button>
        </div>
        <div className="bulk-acts">
          <button className="btn ghost" disabled={!count} onClick={() => setTagging(true)}>Tag</button>
          {picked.some((c) => c.board !== 'main') && <button className="btn ghost" onClick={() => move('main')}>To Deck</button>}
          {(!count || picked.some((c) => c.board !== 'maybe')) && <button className="btn ghost" disabled={!count} onClick={() => move('maybe')}>To Maybe</button>}
          <button className="btn danger" disabled={!count} onClick={() => { bulk(picked, { what: 'remove' }); onClear(); }}>Remove</button>
        </div>
      </div>
      {tagging && count > 0 && <BulkTagSheet deck={deck} picked={picked} count={count} onClose={() => setTagging(false)} />}
    </>
  );
}

function BulkTagSheet({ deck, picked, count, onClose }: { deck: Deck; picked: DeckCard[]; count: number; onClose: () => void }) {
  const bulk = useStore((s) => s.bulkEdit);
  const [text, setText] = useState('');
  const add = (t: string) => { const tag = cleanTag(t); if (tag) bulk(picked, { what: 'tag', tag }); setText(''); };
  // On every picked card: tap × to take it off them all. On some or none: tap to put it on the rest.
  const all = deckTags(deck);
  const shared = all.filter((t) => picked.every((c) => hasTag(c, t)));
  const q = text.trim().toLowerCase();
  const ideas = all.filter((t) => !shared.includes(t) && (!q || t.toLowerCase().startsWith(q))).slice(0, 12);
  const full = picked.filter((c) => (c.tags?.length || 0) >= MAX_TAGS).length;
  return (
    <Sheet title={`Tag ${count} Card${count === 1 ? '' : 's'}`} onClose={onClose}>
      <div className="tag-edit">
        <div className="tag-row">
          {shared.map((t) => (
            <span key={t} className="utag main">{t}<button aria-label={`Remove tag ${t} from the selected cards`} onClick={() => bulk(picked, { what: 'untag', tag: t })}>×</button></span>
          ))}
          <form className="tag-new" onSubmit={(e) => { e.preventDefault(); add(text); }}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a tag" aria-label="Add a tag" maxLength={24} />
          </form>
        </div>
        {ideas.length > 0 && <div className="tag-row">{ideas.map((t) => <button key={t} className="utag idea" onClick={() => add(t)}>+ {t}</button>)}</div>}
        {full > 0 && <p className="muted small">{full} of these already {full === 1 ? 'has' : 'have'} {MAX_TAGS} tags, the most a card can hold.</p>}
      </div>
      <button className="btn primary bulk-done" onClick={() => { add(text); onClose(); }}>Done</button>
    </Sheet>
  );
}
