import { useState } from 'react';
import { useStore } from '../state/store';
import type { Deck, PlayedGame } from '../data/types';
import { gameRows, inGames, type GameRow } from '../engine/games';
import { CardArt } from './CardArt';
import { DeckNotes } from './DeckNotes';
import { tuning } from '../config/tuning';

/** Stats > Game Nights: the cards that keep letting you down, and the ones that carry. Nothing until you log a game. */
export function GameNights({ deck, onAdd, onFind, onSwap, onOpenCard }: { deck: Deck; onAdd: () => void; onFind: (game: number) => void; onSwap: (name: string) => void; onOpenCard: (name: string) => void }) {
  const updateDeck = useStore((s) => s.updateDeck);
  const [gone, setGone] = useState<PlayedGame>();
  const [hadNotes] = useState(() => !!deck.games?.some((g) => g.note)); // stays up so a removed note can be undone
  const games = deck.games || [];
  if (!games.length && !gone) return null;
  const list = (title: string, what: 'dead' | 'good', rows: GameRow[]) => rows.length > 0 && (
    <>
      <h6>{title}</h6>
      <ul className="gp-list">
        {rows.map((r) => (
          <li key={r.name}>
            <button className="gp-row" onClick={() => onOpenCard(r.name)}>
              <CardArt name={r.name} />
              <span className="gp-who"><b>{r.name}</b><span className="muted small">{inGames(r.n)}</span>
                <span className={'gp-pips ' + what} aria-hidden>{r.hits.map((h, i) => <i key={i} className={h ? 'on' : ''} />)}</span></span>
            </button>
            {what === 'dead' && <button className="link" aria-label={`Swap ${r.name}`} onClick={() => onSwap(r.name)}>Swap</button>}
          </li>
        ))}
      </ul>
    </>
  );
  return (
    <section className="gp-nights" aria-label="Game Nights">
      <div className="gp-nights-head"><b>Game Nights</b><span className="muted small">{inGames(games.length)}</span></div>
      {list('Felt Dead', 'dead', gameRows(deck, 'dead'))}
      {list('Carried', 'good', gameRows(deck, 'good'))}
      {(games.some((g) => g.note) || hadNotes) && <><h6>Your Notes</h6><DeckNotes deck={deck} onFind={onFind} max={tuning.games.notesShown} /></>}
      <button className="btn ghost wide" onClick={onAdd}>Add a Game</button>
      {gone
        ? <p className="muted small" role="status">Last game removed. <button className="link" onClick={() => { updateDeck({ games: [...games, gone].sort((a, b) => a.at - b.at) }); setGone(undefined); }}>Undo</button></p>
        : <button className="link muted small" onClick={() => { setGone(games[games.length - 1]); updateDeck({ games: games.slice(0, -1) }); }}>Remove Last Game</button>}
    </section>
  );
}
