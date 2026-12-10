import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BRAND } from '../config/brand';
import { introEnv, introTiles, type IntroTile } from '../engine/intro';
import { tuning } from '../config/tuning';
import { MARKS } from './SwipeStack';

/**
 * What each tile says. Plain, friendly copy; the picture carries the gesture.
 * KEEP IN SYNC: these tiles teach the swipe gestures and spice. When a gesture, a stamp label (MARKS in
 * SwipeStack.tsx) or the new-deck spice level changes, update this copy too. tests/intro.test.ts checks it.
 */
export const COPY: Record<IntroTile, { title: string; body: string }> = {
  welcome: {
    title: `Welcome to ${BRAND.name}`,
    body: 'Build a Commander deck one card at a time. Pick a commander, say what you want the deck to do, pick a direction, then swipe through cards chosen for it.',
  },
  swipe: {
    title: 'Right to add, left to skip',
    body: 'Swipe a card right to put it in your deck, or left to pass. Every swipe teaches the feed what you like, so it gets sharper as you go.',
  },
  strong: {
    title: 'Say how you really feel',
    body: 'Some cards deserve more than a plain yes or no. Tap any card to read it, and Undo takes back a swipe.',
  },
  spice: {
    title: 'Pick your spice',
    body: `The chili at the top of the swipe screen sets how adventurous picks are, from tried-and-true to deep cuts. New decks start at ${tuning.spice.levels[tuning.spice.default].label}. Star a theme when you pick your direction to lean into it. Change either any time.`,
  },
  install: {
    title: 'Keep it on your home screen',
    body: 'In Safari, tap the Share button, then Add to Home Screen. It opens full screen like an app, and your decks stay on this phone.',
  },
};

/** The three strong moves, with the same stamp names the swipe screen shows. */
export const MOVES: { mark: keyof typeof MARKS; how: string }[] = [
  { mark: 'yes', how: 'Swipe up or hold Add. It goes in and its themes get a boost.' },
  { mark: 'maybe', how: 'Swipe down to save it to your Maybe pile for later.' },
  { mark: 'no', how: "Hold Skip and it won't show up in this deck again." },
];

function ShareGlyph() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3v12M8 7l4-4 4 4" /><path d="M6 11H5v9h14v-9h-1" />
    </svg>
  );
}

/** Small CSS pictures, one per tile. Transform-only animation, off with reduced motion. */
function Picture({ tile }: { tile: IntroTile }) {
  switch (tile) {
    case 'welcome':
      return <div className="intro-pic"><img className="intro-mark" src={BRAND.mark} alt="" width={84} height={84} /></div>;
    case 'swipe':
      return (
        <div className="intro-pic">
          <span className="intro-side no" aria-hidden>✕</span>
          <span className="intro-card sway" aria-hidden />
          <span className="intro-side yes" aria-hidden>✓</span>
        </div>
      );
    case 'strong':
      return (
        <div className="intro-pic">
          <span className="intro-card lift" aria-hidden><span className="intro-star">★</span></span>
        </div>
      );
    case 'spice':
      return (
        <div className="intro-pic">
          <span className="intro-chilies" aria-hidden>
            {[1, 2, 3, 4, 5].map((n) => <span key={n} className={n <= 3 ? 'lit heat-' + n : ''}>{n === 5 ? '🔥' : '🌶'}</span>)}
          </span>
        </div>
      );
    case 'install':
      return <div className="intro-pic"><span className="intro-share" aria-hidden><ShareGlyph /></span></div>;
  }
}

/**
 * First-run intro: a few tiles over the current screen. Swipe or tap Next to move on; Skip or the
 * last button closes it for good (onDone marks settings.introSeen).
 */
export function Intro({ onDone }: { onDone: () => void }) {
  const [tiles] = useState(() => introTiles(introEnv()));
  const [i, setI] = useState(0);
  const start = useRef<number | null>(null);
  const tile = tiles[i];
  const last = i === tiles.length - 1;
  const go = (n: number) => setI(Math.max(0, Math.min(tiles.length - 1, n)));
  const { title, body } = COPY[tile];
  // Portaled to <body>: #root's direct children get position: relative from the ember layering rules.
  return createPortal(
    <div className="intro" role="dialog" aria-modal="true" aria-label={`${BRAND.name} intro`}>
      <div className="intro-top">
        <button className="link" onClick={onDone}>Skip</button>
      </div>
      <div
        className="intro-tile"
        key={tile}
        onPointerDown={(e) => { start.current = e.clientX; }}
        onPointerUp={(e) => {
          if (start.current === null) return;
          const dx = e.clientX - start.current;
          start.current = null;
          if (dx < -40) { if (last) onDone(); else go(i + 1); }
          else if (dx > 40) go(i - 1);
        }}
        onPointerCancel={() => { start.current = null; }}
      >
        <Picture tile={tile} />
        <h2>{title}</h2>
        {tile === 'strong' && (
          <ul className="intro-moves">
            {MOVES.map((m) => (
              <li key={m.mark}><span className={'intro-move-icon ' + m.mark} aria-hidden>{MARKS[m.mark].icon}</span><span><b>{MARKS[m.mark].title}</b> {m.how}</span></li>
            ))}
          </ul>
        )}
        <p>{body}</p>
      </div>
      <div className="intro-dots" role="tablist" aria-label="Intro steps">
        {tiles.map((t, n) => (
          <button key={t} role="tab" aria-selected={n === i} aria-label={`Step ${n + 1} of ${tiles.length}`} className={n === i ? 'on' : ''} onClick={() => go(n)} />
        ))}
      </div>
      <div className="intro-actions">
        {i > 0 ? <button className="btn ghost" onClick={() => go(i - 1)}>Back</button> : <span />}
        <button className="btn" onClick={() => (last ? onDone() : go(i + 1))}>{last ? "Let's Go" : 'Next'}</button>
      </div>
    </div>,
    document.body,
  );
}
