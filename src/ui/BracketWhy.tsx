import { useBack } from './back';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { cached } from '../data/cards';
import type { Deck } from '../data/types';
import type { DeckStats } from '../engine/stats';
import { bracketWhy, taggedBracket, migrateBracket, BRACKET_RULES } from '../engine/bracketWhy';

const canHover = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
const MAX_NAMES = 6;

/** The "why" panel: picked vs what the cards say, the deciding cards, and what moves it. */
export function BracketWhyBody({ deck, stats }: { deck: Deck; stats: DeckStats }) {
  const combos = useStore((s) => s.combos);
  const w = bracketWhy(deck, stats, combos.included);
  const tag = taggedBracket(w.picked, w.cards, stats.size);
  const name = (b: number) => tuning.brackets[b]?.label;
  const verdict = w.picked === w.cards ? 'Cards agree.'
    : w.picked === 1 ? `Cards say ${w.cards}. 1 is about the idea, so your pick stands.`
    : tag === w.picked ? `Aiming for ${w.picked}. Cards say ${w.cards} so far.`
    : `Your target was ${w.picked}. Cards say ${w.cards}.`;
  return (
    <div className="bwhy">
      <div className="bwhy-title">Bracket {tag} <span className="muted">{name(tag)}</span></div>
      {tuning.brackets[tag]?.turns && <div className="muted small">Games go about {tuning.brackets[tag].turns} turns.</div>}
      <div className={'bwhy-verdict ' + (w.picked === w.cards ? 'ok' : 'over')}>{verdict}</div>
      <ul className="bwhy-list">
        {w.factors.map((f) => (
          <li key={f.key} className={f.deciding ? 'deciding' : ''}>
            <div className="bwhy-row"><span>{f.label}</span><b>{f.cards.length}</b></div>
            {f.cards.length > 0 && (
              <div className="bwhy-cards">{f.cards.slice(0, MAX_NAMES).join(', ')}{f.cards.length > MAX_NAMES ? ` +${f.cards.length - MAX_NAMES} more` : ''}</div>
            )}
            {f.deciding && <div className="bwhy-tag">Puts it at {w.cards}</div>}
          </li>
        ))}
      </ul>
      {w.down && <div className="bwhy-move">↓ {w.down}</div>}
      {w.up && <div className="bwhy-move">↑ {w.up}</div>}
      {w.picked !== w.cards && <div className="muted small bwhy-foot">Suggestions follow your target ({w.picked}).</div>}
    </div>
  );
}

/** "Bracket N" that explains itself: hover on desktop, tap on phones. */
export function BracketPill({ deck, stats, className = '' }: { deck: Deck; stats: DeckStats; className?: string }) {
  const tag = useTaggedBracket(deck, stats);
  const [open, setOpen] = useState<'hover' | 'tap' | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number }>();
  const btn = useRef<HTMLButtonElement>(null);
  useBack(open === 'tap', () => setOpen(null));
  const leave = useRef<number>();
  useEffect(() => () => window.clearTimeout(leave.current), []);
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const r = btn.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.min(300, window.innerWidth - 24);
      setPos({ top: r.bottom + 8, left: Math.max(12, Math.min(r.left, window.innerWidth - width - 12)), width });
    };
    place();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); window.removeEventListener('keydown', esc); };
  }, [open]);

  const hoverIn = () => { window.clearTimeout(leave.current); if (canHover() && open !== 'tap') setOpen('hover'); };
  const hoverOut = () => { if (open === 'hover') leave.current = window.setTimeout(() => setOpen((o) => (o === 'hover' ? null : o)), 150); };

  return (
    <>
      <button ref={btn} type="button" className={'bracket-pill ' + className} aria-haspopup="dialog" aria-expanded={!!open}
        aria-label={`Bracket ${tag}. Why this bracket?`}
        onClick={(e) => { e.stopPropagation(); setOpen(open === 'tap' ? null : 'tap'); }}
        onMouseEnter={hoverIn} onMouseLeave={hoverOut}>
        Bracket <b>{tag}</b>
      </button>
      {open && pos && createPortal(
        <>
          {open === 'tap' && <div className="bwhy-scrim" onClick={(e) => { e.stopPropagation(); setOpen(null); }} />}
          <div className="bwhy-pop" role="dialog" aria-label="Why this bracket" style={{ top: pos.top, left: pos.left, width: pos.width, maxHeight: `calc(100vh - ${pos.top + 12}px)` }}
            onClick={(e) => e.stopPropagation()} onMouseEnter={hoverIn} onMouseLeave={hoverOut}>
            <BracketWhyBody deck={deck} stats={stats} />
          </div>
        </>,
        document.body,
      )}
    </>
  );
}

/** The deck's tag (taggedBracket) for the open deck. */
export function useTaggedBracket(deck: Deck, stats: DeckStats): number {
  const combos = useStore((s) => s.combos);
  return taggedBracket(deck.bracket, bracketWhy(deck, stats, combos.included).cards, stats.size);
}

/**
 * Saves the bracket the open deck's cards fit on the deck, so Home tags it the same way without combo data.
 * Also moves decks made before the 2026-12-14 bracket update (no deck.bracketRules): old 4 (Optimized)
 * became either 4 High-Power or 5 Unlimited, so it moves to 5 when the cards say 5 (Matt 2026-12-17).
 */
export function useSaveCardBracket(deck: Deck | undefined, stats: DeckStats | null) {
  const combos = useStore((s) => s.combos);
  const updateDeck = useStore((s) => s.updateDeck);
  const cards = deck && stats && deck.format !== 'pauper' ? bracketWhy(deck, stats, combos.included).cards : undefined;
  useEffect(() => {
    if (cards === undefined || !deck) return;
    const patch: Partial<Deck> = {};
    if (deck.cardBracket !== cards) patch.cardBracket = cards;
    // Only once every card is loaded: a half-loaded list reads low and would keep an old 4 that belongs at 5.
    if (deck.bracketRules !== BRACKET_RULES && deck.cards.every((c) => c.board !== 'main' || cached(c.name))) {
      patch.bracketRules = BRACKET_RULES;
      const moved = migrateBracket(deck.bracket, cards);
      if (moved !== deck.bracket) patch.bracket = moved;
    }
    if (Object.keys(patch).length) updateDeck(patch);
  }, [cards, deck, updateDeck]);
}
