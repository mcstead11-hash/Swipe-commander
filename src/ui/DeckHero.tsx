import type { ReactNode } from 'react';
import type { Card, Deck } from '../data/types';
import type { DeckStats } from '../engine/stats';
import { cached, shown } from '../data/cards';
import { commanderName, nicknameOf } from '../engine/deckName';
import { money } from '../engine/budget';
import { isPauper } from '../engine/pauper';
import { useStore } from '../state/store';
import { BracketPill } from './BracketWhy';
import { ManaSymbol } from './Mana';

const artOf = (c?: Card) => (c && shown(c))?.images[0]?.replace('/normal/', '/art_crop/');

/** Overview's top: the commander's art with the deck's name and the few numbers that sum it up. Tap it for the card. */
export function DeckHero({ deck, stats, onOpen, children }: { deck: Deck; stats: DeckStats; onOpen: () => void; /** The button in the corner. */ children?: ReactNode }) {
  const identity = useStore((s) => s.identity);
  const arts = deck.commanders.map((n) => artOf(cached(n))).filter((u): u is string => !!u).slice(0, 2);
  return (
    <header className="deck-hero ov-hero">
      <div className="deck-hero-art" aria-hidden>{arts.map((a) => <span key={a} style={{ backgroundImage: `url("${a}")` }} />)}</div>
      <button className="ov-hero-open" onClick={onOpen} aria-label={`See ${commanderName(deck.commanders)}`} />
      <div className="deck-hero-body">
        <h2>{deck.name}</h2>
        {nicknameOf(deck) && <span className="small">{commanderName(deck.commanders)}</span>}
        <div className="deck-hero-stats">
          {identity.length > 0 && <span className="ov-pips">{identity.map((c) => <ManaSymbol key={c} s={c} />)}</span>}
          <span><b>{stats.size}</b> {stats.size === 1 ? 'card' : 'cards'}</span>
          {stats.price > 0 && <span><b>{money(stats.price, undefined, 0)}</b></span>}
          {isPauper(deck) ? <span>Pauper Commander</span> : <BracketPill deck={deck} stats={stats} />}
        </div>
      </div>
      {children}
    </header>
  );
}
