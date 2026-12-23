import { useEffect, useMemo, useRef, useState } from 'react';
import { cached, shown } from '../data/cards';
import { Pic } from './picture';
import { useDeck } from '../state/store';
import { CardImage } from './SwipeStack';
import { Sheet } from './Sheets';
import { Icon } from './Icons';
import { longPress } from './hooks';
import {
  draw, inZone, keep, move, mulligan, newGame, nextTurn, play, playZone, setLife, shuffleLibrary, taxOf, toggleTap, untapAll,
  ZONE_LABEL, type PtCard, type PtState, type Zone,
} from '../engine/playtest';

/** On the table as a land: a land card, or a spell // land card played as its land side. */
const isLand = (c: PtCard) => c.back || !!cached(c.name)?.isLand;
const typeOf = (name: string) => cached(name)?.typeLine ?? '';

/** The game in progress, so closing Playtest by accident doesn't lose it. One deck at a time, gone on reload. */
let saved: { key: string; past: PtState[]; s: PtState } | undefined;
const UNDO_STEPS = 60;

function Face({ c }: { c: PtCard }) {
  const raw = cached(c.name);
  const images = raw && shown(raw).images;
  return <Pic src={images && ((c.back && images[1]) || images[0])} alt="" draggable={false} fallback={<span className="sc-fallback">{c.name}</span>} />;
}

/** A card on the table or in a pile. */
function PtTile({ c, onTap, onHold }: { c: PtCard; onTap: () => void; onHold: () => void }) {
  return (
    <button className={'pt-card' + (c.tapped ? ' tapped' : '')} {...longPress(onHold, onTap)} aria-label={`${c.name}${c.tapped ? ' (tapped)' : ''}`} title={c.name}>
      <Face c={c} />
    </button>
  );
}

const FLICK = 56;

/** A card in hand: tap to read it, flick it up to play it. */
function HandCard({ c, onTap, onPlay }: { c: PtCard; onTap: () => void; onPlay: () => void }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const [d, setD] = useState<{ x: number; y: number } | null>(null);
  const up = (e: React.PointerEvent) => {
    const from = start.current;
    start.current = null;
    setD(null);
    if (from && from.y - e.clientY > FLICK) onPlay();
  };
  return (
    <button className={'pt-card' + (c.fresh ? ' new' : '') + (d ? ' lift' : '') + (d && d.y < -FLICK ? ' ready' : '')} aria-label={c.name} title={c.name}
      style={d ? { transform: `translate(${d.x}px, ${d.y}px)` } : undefined}
      onPointerDown={(e) => { if (e.button) return; start.current = { x: e.clientX, y: e.clientY }; dragged.current = false; e.currentTarget.setPointerCapture?.(e.pointerId); }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const x = e.clientX - start.current.x;
        const y = e.clientY - start.current.y;
        if (!dragged.current && Math.abs(x) + Math.abs(y) < 10) return;
        dragged.current = true;
        setD({ x, y: Math.min(12, y) });
      }}
      onPointerUp={up} onPointerCancel={() => { start.current = null; setD(null); }}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => { if (!dragged.current) onTap(); dragged.current = false; }}>
      <Face c={c} />
    </button>
  );
}

/** Goldfish playtester, full screen: opening hand and mulligans, then turns with the table on top and the whole hand below. */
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
  const key = deck ? [deck.id, ...deck.commanders, ...pool].join('|') : '';
  const [game, setGame] = useState<{ past: PtState[]; s: PtState }>(() =>
    (saved?.key === key && saved.s.turn > 0 ? saved : { past: [], s: newGame(pool, deck?.commanders ?? []) }));
  const [bottom, setBottom] = useState<number[]>([]);
  const [view, setView] = useState<number | null>(null);
  const [pile, setPile] = useState<Zone | null>(null);
  const [menu, setMenu] = useState(false);
  useEffect(() => { saved = { key, ...game }; }, [key, game]);

  const { s } = game;
  /** Every change goes through here, so Undo covers all of it. */
  const act = (f: (s: PtState) => PtState) => setGame((g) => {
    const next = f(g.s);
    return next === g.s ? g : { past: [...g.past, g.s].slice(-UNDO_STEPS), s: next };
  });
  const undo = () => setGame((g) => (g.past.length ? { past: g.past.slice(0, -1), s: g.past[g.past.length - 1] } : g));

  // Escape backs out one layer at a time (an open pile is a Sheet and closes itself).
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || pile) return;
      if (view !== null) setView(null); else if (menu) setMenu(false); else onClose();
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose, pile, view, menu]);

  if (!deck) return null;
  if (pool.length < 7) return <Sheet onClose={onClose} title="Playtest"><div className="muted">Add 7 cards to playtest.</div></Sheet>;

  const hand = inZone(s, 'hand');
  const field = inZone(s, 'battlefield');
  const lands = field.filter(isLand);
  const perms = field.filter((c) => !isLand(c));
  const command = inZone(s, 'command');
  const count = (z: Zone) => inZone(s, z).length;
  const choosing = s.turn === 0;
  const landsInHand = hand.filter((c) => cached(c.name)?.isLand).length;
  const focus = view === null ? undefined : s.cards.find((c) => c.uid === view);

  // Taking a card out of the library shuffles it first, like any search.
  const from = (g: PtState, uid: number) => (g.cards.find((c) => c.uid === uid)?.zone === 'library' ? shuffleLibrary(g) : g);
  const cast = (c: PtCard, asLand = false) => act((g) => play(from(g, c.uid), c.uid, typeOf(c.name), asLand));
  const send = (to: Zone, where?: 'top' | 'bottom') => { if (focus) act((g) => move(from(g, focus.uid), focus.uid, to, where)); setView(null); };
  const pickBottom = (uid: number) => setBottom((b) => (b.includes(uid) ? b.filter((x) => x !== uid) : b.length < s.toBottom ? [...b, uid] : b));
  const restart = () => { act(() => newGame(pool, deck.commanders)); setBottom([]); setMenu(false); };
  const fromMenu = (f: (s: PtState) => PtState) => { act(f); setMenu(false); };

  return (
    <div className="pt-screen" role="dialog" aria-modal="true" aria-label="Playtest">
      <div className="pt">
        <div className="pt-topwrap">
          <div className="pt-top">
            <button className="pt-icon" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
            <span className="pt-turn">{choosing ? (s.mulligans ? `Mulligan ${s.mulligans}` : 'Opening Hand') : `Turn ${s.turn}`}</span>
            {choosing && game.past.length > 0 && game.past[game.past.length - 1].turn > 0 && <button className="link" onClick={undo}>Undo New Game</button>}
            {!choosing && (
              <>
                <div className="pt-life" role="group" aria-label="Life">
                  <button aria-label="Lose 1 life" {...longPress(() => act((g) => setLife(g, g.life - 5)), () => act((g) => setLife(g, g.life - 1)))}>−</button>
                  <b aria-live="polite">{s.life}</b>
                  <button aria-label="Gain 1 life" {...longPress(() => act((g) => setLife(g, g.life + 5)), () => act((g) => setLife(g, g.life + 1)))}>+</button>
                </div>
                <button className="pt-icon" aria-label="More" aria-expanded={menu} onClick={() => setMenu(!menu)}>⋯</button>
              </>
            )}
          </div>
          {menu && (
            <>
              <div className="menu-catch" onClick={() => setMenu(false)} />
              <div className="menu pt-menu" role="menu">
                <button className="menu-item" role="menuitem" onClick={() => fromMenu(untapAll)}>Untap All</button>
                <button className="menu-item" role="menuitem" onClick={() => fromMenu((g) => shuffleLibrary(g))}>Shuffle Library</button>
                <button className="menu-item" role="menuitem" onClick={restart}>New Game</button>
              </div>
            </>
          )}
        </div>

        {choosing ? (
          <>
            <div className="pt-open">
              <div className="pt-open-grid">
                {hand.map((c) => {
                  const out = bottom.includes(c.uid);
                  return (
                    <button key={c.uid} className={'pt-card' + (out ? ' out' : '')} aria-label={c.name} aria-pressed={s.toBottom ? out : undefined}
                      {...longPress(() => setView(c.uid), () => (s.toBottom ? pickBottom(c.uid) : setView(c.uid)))}>
                      <Face c={c} />
                      {out && <span className="pt-out">To Bottom</span>}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="pt-note">
              {s.toBottom > 0
                ? <>Tap <b>{s.toBottom}</b> to put on the bottom ({bottom.length}/{s.toBottom}). Hold to read.</>
                : <><b>{landsInHand}</b> {landsInHand === 1 ? 'land' : 'lands'}, <b>{hand.length - landsInHand}</b> {hand.length - landsInHand === 1 ? 'spell' : 'spells'}</>}
            </div>
            <div className="pt-actions">
              <button className="btn" disabled={bottom.length !== s.toBottom} onClick={() => { act((g) => keep(g, bottom)); setBottom([]); }}>Keep {7 - s.toBottom}</button>
              <button className="btn ghost" disabled={s.mulligans >= 6} onClick={() => { act((g) => mulligan(g)); setBottom([]); }}>Mulligan</button>
            </div>
          </>
        ) : (
          <>
            <div className="pt-field">
              {field.length === 0 && <div className="pt-empty">Flick a card up to play it. Tap it to read it.</div>}
              {perms.length > 0 && (
                <div className={'pt-perms' + (perms.length > 4 ? ' many' : '')}>
                  {perms.map((c) => <PtTile key={c.uid} c={c} onTap={() => act((g) => toggleTap(g, c.uid))} onHold={() => setView(c.uid)} />)}
                </div>
              )}
              {field.length > 0 && s.turn <= 2 && <div className="pt-label">Tap a card to tap it, hold to move it.</div>}
            </div>

            {/* Lands stay put above the piles, however full the table gets. */}
            {lands.length > 0 && (
              <div className="pt-landwrap">
                <div className="pt-label">Lands · {lands.filter((c) => !c.tapped).length} of {lands.length} untapped</div>
                <div className="pt-lands">
                  {lands.map((c) => <div key={c.uid} className="pt-slot"><PtTile c={c} onTap={() => act((g) => toggleTap(g, c.uid))} onHold={() => setView(c.uid)} /></div>)}
                </div>
              </div>
            )}

            <div className="pt-piles">
              {command.map((c) => {
                const raw = cached(c.name);
                const art = raw && shown(raw).images[0]?.replace('/normal/', '/art_crop/');
                const tax = taxOf(s, c.name);
                return (
                  <button key={c.uid} className="pt-cmdr" style={art ? { backgroundImage: `url("${art}")` } : undefined} onClick={() => setView(c.uid)} aria-label={`Command Zone: ${c.name}`}>
                    Commander{tax > 0 && ` +${tax}`}
                  </button>
                );
              })}
              {(['library', 'graveyard', 'exile'] as Zone[]).map((z) => (
                <button key={z} className="pt-pile" onClick={() => setPile(z)} disabled={!count(z)}><b>{count(z)}</b>{ZONE_LABEL[z]}</button>
              ))}
            </div>

            {hand.length > 0 && <div className="pt-hand" aria-label={`Hand, ${hand.length} cards`}>
              {hand.map((c) => <div key={c.uid} className="pt-slot"><HandCard c={c} onTap={() => setView(c.uid)} onPlay={() => cast(c)} /></div>)}
            </div>}

            <div className="pt-actions">
              <button className="btn" onClick={() => act(nextTurn)}>Next Turn</button>
              <button className="btn ghost" onClick={() => act((g) => draw(g))} disabled={!count('library')}>Draw</button>
              <button className="btn ghost" onClick={undo} disabled={!game.past.length}>Undo</button>
            </div>
          </>
        )}
      </div>

      {focus && (
        <div className="pt-view" onClick={() => setView(null)}>
          <div className="pt-view-in">
            <div className="pt-view-card">{cached(focus.name) ? <CardImage card={cached(focus.name)!} face={focus.back ? 1 : 0} /> : <h3>{focus.name}</h3>}</div>
            {choosing ? <button className="btn ghost">Back</button> : (
              <div className="pt-moves" onClick={(e) => e.stopPropagation()}>
                {focus.zone === 'battlefield'
                  ? <button className="btn full" onClick={() => { act((g) => toggleTap(g, focus.uid)); setView(null); }}>{focus.tapped ? 'Untap' : 'Tap'}</button>
                  : <button className="btn full" onClick={() => { cast(focus); setView(null); }}>{playLabel(focus, taxOf(s, focus.name))}</button>}
                {focus.zone !== 'battlefield' && cached(focus.name)?.isMdfcLand && (
                  <button className="btn ghost full" onClick={() => { cast(focus, true); setView(null); }}>Play as Land</button>
                )}
                {focus.zone !== 'battlefield' && playZone(typeOf(focus.name)) === 'graveyard' && <button className="btn ghost" onClick={() => send('battlefield')}>To Battlefield</button>}
                {focus.commander && focus.zone !== 'command' && <button className="btn ghost" onClick={() => send('command')}>To Command Zone</button>}
                {(['hand', 'graveyard', 'exile'] as Zone[]).filter((z) => z !== focus.zone).map((z) => <button key={z} className="btn ghost" onClick={() => send(z)}>To {ZONE_LABEL[z]}</button>)}
                {!focus.commander && <button className="btn ghost" onClick={() => send('library', 'top')}>Library Top</button>}
                {!focus.commander && <button className="btn ghost" onClick={() => send('library', 'bottom')}>Library Bottom</button>}
                <button className="btn ghost full" onClick={() => setView(null)}>Back</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Library: names only (a hundred pictures is too much for a phone), A to Z so looking doesn't spoil the next draw. */}
      {pile && (
        <Sheet onClose={() => setPile(null)} title={`${ZONE_LABEL[pile]} ${count(pile)}`}>
          {pile === 'library' ? (
              <ul className="pt-lib">
                {[...inZone(s, 'library')].sort((a, b) => a.name.localeCompare(b.name)).map((c) => (
                  <li key={c.uid}><button onClick={() => { setPile(null); setView(c.uid); }}>{c.name}</button></li>
                ))}
              </ul>
          ) : (
            <div className="pt-pile-cards">
              {inZone(s, pile).map((c) => { const open = () => { setPile(null); setView(c.uid); }; return <PtTile key={c.uid} c={c} onTap={open} onHold={open} />; })}
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}

const playLabel = (c: PtCard, tax: number) => {
  if (cached(c.name)?.isLand) return 'Play Land';
  if (c.commander && tax) return `Cast (+${tax} Mana)`;
  return 'Cast';
};
