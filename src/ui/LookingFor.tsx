import { useEffect, useState } from 'react';
import { useStore, useDeck } from '../state/store';
import { autocomplete, getCard, cached } from '../data/cards';
import type { Card } from '../data/types';
import { steeringFeatures } from '../engine/roles';
import { keyPhrases } from '../engine/similar';
import { lookupOtags } from '../engine/otags';
import { isMechanic, featureLabel } from '../engine/score';
import { Sheet, CardDetails } from './Sheets';
import { CardImage } from './SwipeStack';

/** Search any card and say "this is what I'm looking for": a starred vision pick that steers the feed. */
export function LookingForSheet({ onClose }: { onClose: () => void }) {
  const deck = useDeck();
  const superLike = useStore((s) => s.superLike);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<string[]>([]);
  const [preview, setPreview] = useState<Card | null>(null);
  const [add, setAdd] = useState(true); // star picks go in the deck by default
  const [tags, setTags] = useState<string[] | null>(null);
  useEffect(() => {
    setTags(null);
    if (preview) lookupOtags(preview).then(setTags).catch(() => setTags([]));
  }, [preview]);
  useEffect(() => {
    const t = setTimeout(async () => setHits(await autocomplete(q)), 200);
    return () => clearTimeout(t);
  }, [q]);
  if (!deck) return null;
  const perfect = deck.vision?.perfect || [];
  const themes = preview ? steeringFeatures(preview).filter(isMechanic).slice(0, 5) : [];
  const phrases = preview ? keyPhrases(preview, 3) : [];
  return (
    <Sheet onClose={onClose} title="What are you looking for?">
      <p className="muted small">Pick any card that captures what you want. Its themes get perfect-fit weight, so the next cards steer toward it.</p>
      {perfect.length > 0 && !preview && (
        <div className="vision-thumbs">
          {perfect.map((n) => { const c = cached(n); return c ? <span key={n} className="thumb-wrap"><CardImage card={c} className="mini" zoom /><span className="mini-star">★</span></span> : null; })}
        </div>
      )}
      <input autoFocus className="input" placeholder="Search any card" value={q} onChange={(e) => { setQ(e.target.value); setPreview(null); }} />
      {preview ? (
        <CardDetails card={preview} actions={
          <>
            {preview && (
              <div className="muted small" style={{ width: '100%' }}>
                {tags === null ? 'Looking up Scryfall tags… ' : tags.length ? <>Scryfall tags: <b>{tags.map((t) => featureLabel('otag:' + t)).join(', ')}</b>. </> : 'No Scryfall tags found. '}
                Also steers toward: {[...themes.filter((f) => !f.startsWith('otag:')).map(featureLabel), ...phrases.map((p) => `“${p.replace(/~/g, 'this')}”`)].join(', ')}.
              </div>
            )}
            <label className="toggle small" style={{ width: '100%' }}><input type="checkbox" checked={add} onChange={(e) => setAdd(e.target.checked)} />Also add it to the deck</label>
            <button className="btn" onClick={async () => { await superLike(preview.name, add); onClose(); }}>🎯 This Is What I'm Looking For</button>
            <button className="btn ghost" onClick={() => setPreview(null)}>Back</button>
          </>
        } />
      ) : (
        <ul className="list">
          {hits.slice(0, 10).map((h) => <li key={h} onClick={async () => { const c = await getCard(h); if (c) setPreview(c); }}>{h}</li>)}
        </ul>
      )}
    </Sheet>
  );
}
