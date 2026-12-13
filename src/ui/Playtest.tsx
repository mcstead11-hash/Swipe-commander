import { useMemo, useState } from 'react';
import { cached, shown } from '../data/cards';
import { Pic } from './picture';
import { useDeck } from '../state/store';
import { CardImage } from './SwipeStack';
import { Sheet } from './Sheets';
import { longPress } from './hooks';
import {
  draw, inZone, keep, move, mulligan, newGame, nextTurn, setLife, shuffleLibrary, taxOf, toggleTap, untapAll,
  ZONE_LABEL, type PtCard, type PtState, type Zone,
} from '../engine/playtest';

const isLand = (name: string) => { const c = cached(name); return !!c && (c.isLand || /\bLand\b/.test(c.typeLine.split(' // ')[0])); };

/** One card in a zone. Tap does the zone's main thing; hold opens the move menu. */
function PtTile({ c, onTap, onHold, small }: { c: PtCard; onTap: () => void; onHold: () => void; small?: boolean }) {
  const raw = cached(c.name);
  const card = raw && shown(raw);
  return (
    <button className={'pt-card' + (c.tapped ? ' tapped' : '') + (c.fresh ? ' new' : '') + (small ? ' small' : '')} {...longPress(onHold, onTap)}
      aria-label={`${c.name}${c.tapped ? ' (tapped)' : ''}`} title={c.name}>
      <Pic src={card?.images[0]} alt={c.name} draggable={false} fallback={<span className="sc-fallback">{c.name}</span>} />
    </button>
  );
}

/** Goldfish playtester: mulligan, turns, play cards to zones, tap, life, commander tax. Commanders start in the command zone. */
export function PlaytestSheet({ onClose }: { onClose: () => void }) {
  const deck = useDeck();
  const pool = useMemo(() => {
    if (!deck) return [] as string[];
    const out: string[] = [];
    for (const dc of deck.cards) {
      if (dc.board !== 'main' || deck.commanders.includes(dc.name)) continue;
      for (let i = 0; i < dc.qty; i++) out.push(dc.name);
    }
    return out;
  }, [deck]);
  const [s, setS] = useState<PtState>(() => newGame(pool, deck?.commanders ?? []));
  const [bottom, setBottom] = useState<number[]>([]);
  const [focus, setFocus] = useState<PtCard | null>(null);
  const [pile, setPile] = useState<Zone | null>(null);

  if (!deck) return null;
  if (pool.length < 7) return <Sheet onClose={onClose} title="Playtest"><div className="muted">Add 7 cards to playtest.</div></Sheet>;

  const hand = inZone(s, 'hand');
  const field = inZone(s, 'battlefield');
  const lands = field.filter((c) => isLand(c.name));
  const perms = field.filter((c) => !isLand(c.name));
  const lib = inZone(s, 'library');
  const choosing = s.turn === 0;
  const restart = () => { setS(newGame(pool, deck.commanders)); setBottom([]); };
  const go = (to: Zone, where?: 'top' | 'bottom') => { if (focus) setS(move(s, focus.uid, to, where)); setFocus(null); };

  const tapHand = (c: PtCard) => {
    if (!choosing) return setS(move(s, c.uid, 'battlefield'));
    if (!s.toBottom) return;
    setBottom((b) => (b.includes(c.uid) ? b.filter((x) => x !== c.uid) : b.length < s.toBottom ? [...b, c.uid] : b));
  };
  const count = (z: Zone) => inZone(s, z).length;

  return (
    <Sheet onClose={onClose} title="Playtest">
      <div className="pt">
        <div className="pt-top">
          <span className="pt-turn">{choosing ? (s.mulligans ? `Mulligan ${s.mulligans}` : 'Opening Hand') : `Turn ${s.turn}`}</span>
          <div className="pt-life" role="group" aria-label="Life">
            <button aria-label="Lose 1 life" {...longPress(() => setS(setLife(s, s.life - 5)), () => setS(setLife(s, s.life - 1)))}>−</button>
            <b aria-live="polite">{s.life}</b>
            <button aria-label="Gain 1 life" {...longPress(() => setS(setLife(s, s.life + 5)), () => setS(setLife(s, s.life + 1)))}>+</button>
          </div>
          <span className="muted small">Library {lib.length}</span>
        </div>

        {inZone(s, 'command').length > 0 && (
          <div className="pt-zone pt-command">
            {inZone(s, 'command').map((c) => (
              <div key={c.uid} className="pt-cmdr">
                <PtTile c={c} small onTap={() => !choosing && setS(move(s, c.uid, 'battlefield'))} onHold={() => setFocus(c)} />
                {taxOf(s, c.name) > 0 && <span className="pt-tax" title="Commander tax">+{taxOf(s, c.name)}</span>}
              </div>
            ))}
            <span className="muted small">{choosing ? 'Command Zone' : 'Tap to cast'}</span>
          </div>
        )}

        {!choosing && (
          <>
            <div className="pt-label muted small">Battlefield{field.length ? '' : ': tap a card in hand to play it'}</div>
            {perms.length > 0 && <div className="pt-zone pt-field">{perms.map((c) => <PtTile key={c.uid} c={c} onTap={() => setS(toggleTap(s, c.uid))} onHold={() => setFocus(c)} />)}</div>}
            {lands.length > 0 && <div className="pt-zone pt-field pt-lands">{lands.map((c) => <PtTile key={c.uid} c={c} small onTap={() => setS(toggleTap(s, c.uid))} onHold={() => setFocus(c)} />)}</div>}
          </>
        )}

        <div className="pt-label muted small">
          Hand {hand.length}
          {choosing && s.toBottom > 0 && <> · tap {s.toBottom} to put on the bottom ({bottom.length}/{s.toBottom})</>}
        </div>
        <div className="pt-zone pt-hand">
          {hand.map((c) => (
            <div key={c.uid} className={bottom.includes(c.uid) ? 'pt-bottom' : undefined}>
              <PtTile c={c} onTap={() => tapHand(c)} onHold={() => setFocus(c)} />
            </div>
          ))}
        </div>

        {!choosing && (
          <div className="row wrap pt-piles">
            {(['graveyard', 'exile'] as Zone[]).map((z) => (
              <button key={z} className="chip" onClick={() => setPile(z)} disabled={!count(z)}>{ZONE_LABEL[z]} <b>{count(z)}</b></button>
            ))}
          </div>
        )}

        <div className="pt-actions">
          {choosing ? (
            <>
              <button className="btn" disabled={bottom.length !== s.toBottom} onClick={() => { setS(keep(s, bottom)); setBottom([]); }}>Keep {7 - s.toBottom}</button>
              <button className="btn ghost" disabled={s.mulligans >= 6} onClick={() => { setS(mulligan(s)); setBottom([]); }}>Mulligan</button>
            </>
          ) : (
            <>
              <button className="btn" onClick={() => setS(nextTurn(s))}>Next Turn</button>
              <button className="btn ghost" onClick={() => setS(draw(s))} disabled={!lib.length}>Draw</button>
              <button className="btn ghost" onClick={() => setS(untapAll(s))}>Untap All</button>
              <button className="btn ghost" onClick={() => setS(shuffleLibrary(s))}>Shuffle</button>
            </>
          )}
          <button className="btn ghost" onClick={restart}>Restart</button>
        </div>
        {!choosing && <p className="muted small center">Tap a hand card to play it, a permanent to tap it. Hold any card to move it.</p>}
      </div>

      {focus && (
        <Sheet onClose={() => setFocus(null)} title={focus.name}>
          <div className="pt-focus">
            {cached(focus.name) && <CardImage card={cached(focus.name)!} />}
            <div className="pt-moves">
              {focus.zone !== 'hand' && <button className="btn ghost" onClick={() => go('hand')}>To Hand</button>}
              {focus.zone !== 'battlefield' && <button className="btn ghost" onClick={() => go('battlefield')}>To Battlefield</button>}
              {focus.zone !== 'graveyard' && <button className="btn ghost" onClick={() => go('graveyard')}>To Graveyard</button>}
              {focus.zone !== 'exile' && <button className="btn ghost" onClick={() => go('exile')}>To Exile</button>}
              {focus.commander && focus.zone !== 'command' && <button className="btn ghost" onClick={() => go('command')}>To Command Zone</button>}
              {!focus.commander && <button className="btn ghost" onClick={() => go('library', 'top')}>Top of Library</button>}
              {!focus.commander && <button className="btn ghost" onClick={() => go('library', 'bottom')}>Bottom of Library</button>}
            </div>
          </div>
        </Sheet>
      )}
      {pile && (
        <Sheet onClose={() => setPile(null)} title={ZONE_LABEL[pile]}>
          <div className="pt-zone pt-hand">
            {inZone(s, pile).map((c) => <PtTile key={c.uid} c={c} onTap={() => { setPile(null); setFocus(c); }} onHold={() => { setPile(null); setFocus(c); }} />)}
          </div>
        </Sheet>
      )}
    </Sheet>
  );
}
