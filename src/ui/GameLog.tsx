import { useState } from 'react';
import { useStore } from '../state/store';
import type { Deck, PlayedGame } from '../data/types';
import { editGame, inGames } from '../engine/games';
import { changeText, dayOfGame, dayText, gameLog, gamesPlayed, localDay, sinceChange, tally, tallyText } from '../engine/gameLog';
import { tuning } from '../config/tuning';
import { Icon } from './Icons';

/** Won or Lost (tap again to clear) and the day, today unless you change it. */
export function ResultPicker({ won, day, onWon, onDay }: { won?: boolean; day?: string; onWon: (w?: boolean) => void; onDay: (d?: string) => void }) {
  const today = localDay();
  return (
    <div className="gp-result">
      <div className="seg" role="group" aria-label="Result">
        {([[true, 'Won'], [false, 'Lost']] as const).map(([w, label]) => (
          <button key={label} className={won === w ? 'on' : undefined} aria-pressed={won === w} onClick={() => onWon(won === w ? undefined : w)}>{label}</button>
        ))}
      </div>
      <input className="input" type="date" aria-label="Day played" value={day || today} max={today}
        onChange={(e) => { const d = e.target.value; onDay(d && d < today ? d : undefined); }} />
    </div>
  );
}

const lastPlayed = (games: PlayedGame[]) => `Last played ${dayText(games[games.length - 1])}`;

/** The record, how it's gone since the cards changed, and every game: tap one to fix it or take it out. */
export function GameLog({ deck }: { deck: Deck }) {
  const updateDeck = useStore((s) => s.updateDeck);
  const [open, setOpen] = useState<number>();
  const [all, setAll] = useState(false);
  const [gone, setGone] = useState<PlayedGame>();
  const games = gamesPlayed(deck);
  const rows = gameLog(deck);
  const shown = all ? rows : rows.slice(0, tuning.games.logShown);
  const since = sinceChange(deck);
  const edit = (at: number, p: Partial<PlayedGame>) => updateDeck({ games: editGame(deck.games, at, (g) => ({ ...g, ...p })) });
  return (
    <>
      {games.length > 0 && <p className="gp-sum">{[inGames(games.length), tallyText(tally(games)), lastPlayed(games)].filter(Boolean).join(' · ')}</p>}
      {since && (
        <dl className="gp-since">
          <div><dt>Since last change <span className="muted">({changeText(since.change)})</span></dt><dd>{tallyText(since.since)}</dd></div>
          <div><dt>Before that</dt><dd>{tallyText(since.before)}</dd></div>
        </dl>
      )}
      <ul className="gp-log">
        {shown.map(({ game: g, change }) => (
          <li key={g.at}>
            <button className="gp-log-row" aria-expanded={open === g.at} onClick={() => setOpen(open === g.at ? undefined : g.at)}>
              <span>{dayText(g)}</span>
              <b className={g.won === undefined ? 'muted' : g.won ? 'won' : 'lost'}>{g.won === undefined ? 'No result' : g.won ? 'Won' : 'Lost'}</b>
              <Icon name="down" size={14} />
            </button>
            {open === g.at && (
              <div className="gp-log-edit">
                <ResultPicker won={g.won} day={dayOfGame(g)} onWon={(won) => edit(g.at, { won, day: dayOfGame(g) })} onDay={(d) => { setAll(true); edit(g.at, { day: d ?? localDay() }); }} />
                <button className="link" onClick={() => { setGone(g); setOpen(undefined); updateDeck({ games: (deck.games || []).filter((x) => x.at !== g.at) }); }}>Remove Game</button>
              </div>
            )}
            {change && <p className="gp-change muted small">Changed before this game: {changeText(change)}</p>}
          </li>
        ))}
      </ul>
      {rows.length > shown.length && <button className="link small" onClick={() => setAll(true)}>Show All {rows.length}</button>}
      {gone && <p className="muted small" role="status">Game removed. <button className="link" onClick={() => { updateDeck({ games: [...(deck.games || []), gone].sort((a, b) => a.at - b.at) }); setGone(undefined); }}>Undo</button></p>}
    </>
  );
}

/** The Deck tab's row: the record, tap for every game. Stays while a removed game can still be undone. */
export function GameLogRow({ deck }: { deck: Deck }) {
  const [open, setOpen] = useState(false);
  const games = gamesPlayed(deck);
  if (!games.length && !open) return null;
  return (
    <section className="deck-notes" aria-label="Games">
      <button className="deck-notes-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <b className="with-icon"><Icon name="dice" size={16} /> Games</b>{!open && <span className="muted small">{games.length}</span>}
        {!open && <span className="deck-notes-last muted small">{[tallyText(tally(games)), lastPlayed(games)].filter(Boolean).join(' · ')}</span>}
      </button>
      {open && <GameLog deck={deck} />}
    </section>
  );
}
