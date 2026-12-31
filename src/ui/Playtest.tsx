import { useBack } from './back';
import { useStore } from '../state/store';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cached, shown } from '../data/cards';
import { tokenCard } from '../data/tokens';
import { Pic } from './picture';
import { canRefine } from '../engine/cut';
import { CardImage } from './SwipeStack';
import { Sheet } from './Sheets';
import { Guide } from './Guide';
import { Icon } from './Icons';
import { longPress, useStats } from './hooks';
import { Loader } from './Loader';
import { tokenSize, useDeckTokens } from './Tokens';
import {
  addCounters, addTokens, draw, inZone, move, newGame, nextTurn, play, playZone, removeTokens, setLife, shuffleLibrary, stacks, startGame, tapAll, taxOf, toggleTap, untapAll,
  ZONE_LABEL, type PtCard, type PtState, type Zone,
} from '../engine/playtest';

/** On the table as a land: a land card, or a spell // land card played as its land side. */
const isLand = (c: PtCard) => !c.tokenId && (c.back || !!cached(c.name)?.isLand);
const typeOf = (name: string) => cached(name)?.typeLine ?? '';
/** What a permanent's own counters are called. */
const counterName = (c: PtCard) => {
  const t = ((c.tokenId ? tokenCard(c.tokenId)?.typeLine : typeOf(c.name)) ?? '').split(' // ')[0];
  return /Planeswalker/.test(t) ? 'Loyalty' : /Battle/.test(t) ? 'Defense' : 'Other Counters';
};
const signed = (n: number) => (n < 0 ? `−${-n}/−${-n}` : `+${n}/+${n}`);

/** The game in progress, so closing Playtest by accident doesn't lose it. One deck at a time, gone on reload. */
let saved: { key: string; past: PtState[]; s: PtState } | undefined;
const UNDO_STEPS = 60;

/** Flagged to look at first in Refine. Tokens and commanders never are. */
const useFlagged = (c?: PtCard) => useStore((s) => !!c && !c.token && !c.commander && !!s.decks.find((d) => d.id === s.currentDeckId)?.flagged?.includes(c.name));

function Face({ c, corner }: { c: PtCard; /** In your hand: the corner flag is always there, to tap. */ corner?: boolean }) {
  const raw = c.tokenId ? undefined : cached(c.name);
  const images = c.tokenId ? tokenCard(c.tokenId)?.images : raw && shown(raw).images;
  const flagged = useFlagged(c);
  return (
    <>
      <Pic src={images && ((c.back && images[1]) || images[0])} alt="" draggable={false} fallback={<span className="sc-fallback">{c.name}</span>} />
      {corner && <span className={'pt-corner' + (flagged ? ' on' : '')} title={flagged ? 'Remove Flag' : 'Flag for Refine'}><i><Icon name="flag" size={14} /></i></span>}
      {flagged && !corner && <span className="pt-flag" role="img" aria-label="Flagged"><Icon name="flag" size={13} /></span>}
    </>
  );
}

/** A card on the table or in a pile. `n` alike tokens show as one with a count. */
function PtTile({ c, n = 1, onTap, onHold }: { c: PtCard; n?: number; onTap: () => void; onHold: () => void }) {
  const marks = [c.plus ? signed(c.plus) : '', c.counters ? String(c.counters) : ''].filter(Boolean);
  return (
    <button className={'pt-card' + (c.tapped ? ' tapped' : '') + (n > 1 ? ' stacked' : '')} {...longPress(onHold, onTap)} title={c.name}
      aria-label={`${n > 1 ? `${n} ` : ''}${c.name}${c.tapped ? ' (tapped)' : ''}${marks.length ? `, counters ${marks.join(' and ')}` : ''}`}>
      <Face c={c} />
      {n > 1 && <span className="pt-count">×{n}</span>}
      {marks.length > 0 && <span className="pt-marks">{marks.map((m) => <b key={m}>{m}</b>)}</span>}
    </button>
  );
}

/** Was the card's corner flag what got pressed? It sits inside the card's own button, so a flick can start on it too. */
const onCorner = (e: React.SyntheticEvent) => !!(e.target as Element).closest?.('.pt-corner');

const FLICK = 56;

/** A card in hand: tap to read it, flick it up to play it, tap its corner to flag it. */
function HandCard({ c, onTap, onPlay, onFlag }: { c: PtCard; onTap: () => void; onPlay: () => void; onFlag?: () => void }) {
  const corner = useRef(false); // read on the way down: once the pointer is captured, the click only names the card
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
      onPointerDown={(e) => { if (e.button) return; start.current = { x: e.clientX, y: e.clientY }; dragged.current = false; corner.current = onCorner(e); e.currentTarget.setPointerCapture?.(e.pointerId); }}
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
      onClick={() => { if (!dragged.current) { if (corner.current && onFlag) onFlag(); else onTap(); } dragged.current = false; corner.current = false; }}>
      <Face c={c} corner={!!onFlag} />
    </button>
  );
}

/** One kind of counter with − and +. */
function Stepper({ label, value, onStep, min }: { label: string; value: string | number; onStep: (by: number) => void; min?: boolean }) {
  return (
    <div className="pt-step" role="group" aria-label={label}>
      <span>{label}</span>
      <button aria-label={`Fewer: ${label}`} disabled={min} onClick={() => onStep(-1)}>−</button>
      <b aria-live="polite">{value}</b>
      <button aria-label={`More: ${label}`} onClick={() => onStep(1)}>+</button>
    </div>
  );
}

/** Goldfish playtester, full screen: opening hand (New Hand or Draw a Card), then turns with the table on top and the whole hand below. */
export function PlaytestSheet({ onClose, onRefine }: { onClose: () => void; /** Seen enough: go cut what isn't working. */ onRefine: () => void }) {
  const { deck, stats } = useStats();
  const flagCard = useStore((st) => st.flagCard);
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
  const [view, setView] = useState<number | null>(null);
  const [pile, setPile] = useState<Zone | null>(null);
  const [menu, setMenu] = useState(false);
  const [making, setMaking] = useState(false);
  /** With a stack of alike tokens open, changes go to one of them or all. */
  const [whole, setWhole] = useState(false);
  const [made, retryTokens] = useDeckTokens(deck);
  useEffect(() => { saved = { key, ...game }; }, [key, game]);

  const { s } = game;
  const focus = view === null ? undefined : s.cards.find((c) => c.uid === view);
  const flagged = useFlagged(focus);
  /** Every change goes through here, so Undo covers all of it. */
  const act = (f: (s: PtState) => PtState) => setGame((g) => {
    const next = f(g.s);
    return next === g.s ? g : { past: [...g.past, g.s].slice(-UNDO_STEPS), s: next };
  });
  const undo = () => setGame((g) => (g.past.length ? { past: g.past.slice(0, -1), s: g.past[g.past.length - 1] } : g));

  // Back does the same as Escape below.
  useBack(pool.length >= 7, onClose);
  useBack(view !== null, () => setView(null));
  useBack(menu, () => setMenu(false));

  // Escape backs out one layer at a time (an open pile is a Sheet and closes itself).
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || pile || making) return;
      if (view !== null) setView(null); else if (menu) setMenu(false); else onClose();
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose, pile, making, view, menu]);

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
  const untouched = s.turn === 1 && !field.length && !count('graveyard') && !count('exile');

  // Taking a card out of the library shuffles it first, like any search.
  const from = (g: PtState, uid: number) => (g.cards.find((c) => c.uid === uid)?.zone === 'library' ? shuffleLibrary(g) : g);
  const cast = (c: PtCard, asLand = false) => act((g) => play(from(g, c.uid), c.uid, typeOf(c.name), asLand, made?.start[c.name]));
  const tiles = stacks(perms);
  const alike = focus?.zone === 'battlefield' ? tiles.find((t) => t.some((c) => c.uid === focus.uid)) ?? [focus] : [];
  const picked = whole ? alike.map((c) => c.uid) : focus ? [focus.uid] : [];
  const openCard = (uid: number) => { setWhole(false); setView(uid); };
  const step = (kind: 'plus' | 'counters', by: number) => act((g) => addCounters(g, picked, kind, by));
  const send = (to: Zone, where?: 'top' | 'bottom') => { if (focus) act((g) => move(from(g, focus.uid), focus.uid, to, where)); setView(null); };
  const newHand = () => { act(() => newGame(pool, deck.commanders)); setMenu(false); };
  const refinable = !!stats && canRefine(deck, stats);
  const flags = deck.cards.filter((c) => c.board === 'main' && deck.flagged?.includes(c.name)).length;
  // Something feels off about a card: flag it and carry on, and Refine starts with it.
  const flagIn = (c: PtCard) => (refinable && !c.token && !c.commander ? () => flagCard(c.name) : undefined);
  const flagButton = refinable && focus && !focus.token && !focus.commander && (
    <button className="btn ghost pt-flagit" onClick={(e) => { e.stopPropagation(); flagCard(focus.name); setView(null); }}>
      <Icon name="flag" size={16} /> {flagged ? 'Remove Flag' : 'Flag for Refine'}
    </button>
  );
  const fromMenu = (f: (s: PtState) => PtState) => { act(f); setMenu(false); };

  return (
    <div className="pt-screen" role="dialog" aria-modal="true" aria-label="Playtest">
      <Guide id="playtest" without={refinable ? undefined : 'flag'} />
      <div className="pt">
        <div className="pt-topwrap">
          <div className="pt-top">
            <button className="pt-icon" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
            <span className="pt-turn">{choosing ? 'Opening Hand' : `Turn ${s.turn}`}</span>
            {choosing && game.past.length > 0 && <button className="link" onClick={undo}>Undo</button>}
            {refinable && <button className="pt-refine" onClick={onRefine} title="Swipe back through your deck" aria-label={flags ? `Refine, ${flags} flagged` : undefined}>Refine{flags > 0 && <b>{flags}</b>}</button>}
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
                <button className="menu-item" role="menuitem" onClick={newHand}>New Hand</button>
              </div>
            </>
          )}
        </div>

        {choosing ? (
          <>
            <div className="pt-open">
              <div className="pt-open-grid">
                {hand.map((c) => (
                  <button key={c.uid} className="pt-card" aria-label={c.name} title={c.name} onClick={(e) => { const flag = flagIn(c); if (flag && onCorner(e)) flag(); else setView(c.uid); }}><Face c={c} corner={!!flagIn(c)} /></button>
                ))}
              </div>
            </div>
            <div className="pt-note">
              <b>{landsInHand}</b> {landsInHand === 1 ? 'land' : 'lands'}, <b>{hand.length - landsInHand}</b> {hand.length - landsInHand === 1 ? 'spell' : 'spells'}
            </div>
            {/* No mulligan rules (Matt 2026-12-25): a new seven any time, or draw and start playing. */}
            <div className="pt-actions">
              <button className="btn" onClick={() => act(startGame)}>Draw a Card</button>
              <button className="btn ghost" onClick={newHand}>New Hand</button>
            </div>
          </>
        ) : (
          <>
            <div className="pt-field">
              {field.length === 0 && <div className="pt-empty">Flick a card up to play it. Tap it to read it.</div>}
              {perms.length > 0 && (
                <div className={'pt-perms' + (tiles.length > 4 ? ' many' : '')}>
                  {tiles.map((t) => <PtTile key={t[0].uid} c={t[0]} n={t.length} onTap={() => act((g) => toggleTap(g, t[0].uid))} onHold={() => openCard(t[0].uid)} />)}
                </div>
              )}
              {field.length > 0 && s.turn <= 2 && <div className="pt-label">Tap a card to tap it, hold to move it or add counters.</div>}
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
              {hand.map((c) => <div key={c.uid} className="pt-slot"><HandCard c={c} onTap={() => setView(c.uid)} onPlay={() => cast(c)} onFlag={flagIn(c)} /></div>)}
            </div>}

            <div className="pt-actions">
              <button className="btn" onClick={() => act(nextTurn)}>Next Turn</button>
              <button className="btn ghost" onClick={() => act((g) => draw(g))} disabled={!count('library')}>Draw</button>
              {/* Until something is played, New Hand is one tap away; then its spot goes to Token (New Hand stays in the menu). */}
              {untouched ? <button className="btn ghost" onClick={newHand}>New Hand</button>
                : (!made || !made.ok || made.tokens.length > 0) && <button className="btn ghost" onClick={() => setMaking(true)}>Token</button>}
              <button className="btn ghost" onClick={undo} disabled={!game.past.length}>Undo</button>
            </div>
          </>
        )}
      </div>

      {focus && (
        <div className="pt-view" onClick={() => setView(null)}>
          <div className={'pt-view-in' + (focus.zone === 'battlefield' ? ' field' : '')}>
            <div className="pt-view-card">{focus.tokenId ? <Face c={focus} /> : cached(focus.name) ? <CardImage card={cached(focus.name)!} face={focus.back ? 1 : 0} /> : <h3>{focus.name}</h3>}</div>
            {choosing ? <div className="pt-moves">{flagButton}<button className={'btn ghost' + (flagButton ? '' : ' full')}>Back</button></div> : (
              <div className="pt-moves" onClick={(e) => e.stopPropagation()}>
                {alike.length > 1 && (
                  <div className="seg full" role="radiogroup" aria-label="Change">
                    <button role="radio" aria-checked={!whole} className={whole ? '' : 'on'} onClick={() => setWhole(false)}>Just One</button>
                    <button role="radio" aria-checked={whole} className={whole ? 'on' : ''} onClick={() => setWhole(true)}>All {alike.length}</button>
                  </div>
                )}
                {focus.zone === 'battlefield' && (
                  <div className="pt-steps full">
                    <Stepper label="+1/+1 Counters" value={focus.plus ? signed(focus.plus) : 0} onStep={(by) => step('plus', by)} />
                    <Stepper label={counterName(focus)} value={focus.counters ?? 0} min={!focus.counters} onStep={(by) => step('counters', by)} />
                  </div>
                )}
                {focus.zone === 'battlefield'
                  ? <button className="btn full" onClick={() => { act((g) => tapAll(g, picked, !focus.tapped)); setView(null); }}>{focus.tapped ? 'Untap' : 'Tap'}{whole && alike.length > 1 ? ` All ${alike.length}` : ''}</button>
                  : <button className="btn full" onClick={() => { cast(focus); setView(null); }}>{playLabel(focus, taxOf(s, focus.name))}</button>}
                {focus.zone !== 'battlefield' && cached(focus.name)?.isMdfcLand && (
                  <button className="btn ghost full" onClick={() => { cast(focus, true); setView(null); }}>Play as Land</button>
                )}
                {focus.zone !== 'battlefield' && playZone(typeOf(focus.name)) === 'graveyard' && <button className="btn ghost" onClick={() => send('battlefield')}>To Battlefield</button>}
                {focus.zone === 'battlefield' && (
                  <button className={'btn ghost' + (focus.commander && !focus.token ? ' full' : '')} onClick={() => { act((g) => addTokens(g, { name: focus.name, tokenId: focus.tokenId, back: focus.back }, 1, made?.start[focus.name])); setView(null); }}>Make a Token Copy</button>
                )}
                {focus.token && <button className="btn ghost" onClick={() => { act((g) => removeTokens(g, picked)); setView(null); }}>Remove{whole && alike.length > 1 ? ` All ${alike.length}` : ''}</button>}
                {!focus.token && focus.commander && focus.zone !== 'command' && <button className="btn ghost" onClick={() => send('command')}>To Command Zone</button>}
                {!focus.token && (['hand', 'graveyard', 'exile'] as Zone[]).filter((z) => z !== focus.zone).map((z) => <button key={z} className="btn ghost" onClick={() => send(z)}>To {ZONE_LABEL[z]}</button>)}
                {!focus.token && !focus.commander && <button className="btn ghost" onClick={() => send('library', 'top')}>Library Top</button>}
                {!focus.token && !focus.commander && <button className="btn ghost" onClick={() => send('library', 'bottom')}>Library Bottom</button>}
                {flagButton && <div className="pt-last full">{flagButton}<button className="btn ghost" onClick={() => setView(null)}>Back</button></div>}
                {!flagButton && <button className="btn ghost full" onClick={() => setView(null)}>Back</button>}
              </div>
            )}
          </div>
        </div>
      )}

      {making && (
        <Sheet onClose={() => setMaking(false)} title="Tokens">
          {!made ? <Loader text="Finding your tokens" what="playtest tokens" onRetry={retryTokens} /> : (
            <>
              {made.tokens.length > 0 && <div className="muted small pt-tip">Tap to make one, hold for five.</div>}
              <div className="pt-pile-cards">
                {made.tokens.map((t) => {
                  const n = field.filter((c) => c.tokenId === t.id).length;
                  const make = (k: number) => act((g) => addTokens(g, { name: t.card.name, tokenId: t.id }, k));
                  return (
                    <button key={t.id} className="pt-card" {...longPress(() => make(5), () => make(1))} title={t.card.name}
                      aria-label={`Make ${t.card.name} ${tokenSize(t)}${n ? `, ${n} on the table` : ''}`}>
                      <Face c={{ uid: -1, name: t.card.name, tokenId: t.id, zone: 'battlefield' }} />
                      {n > 0 && <span className="pt-count">×{n}</span>}
                    </button>
                  );
                })}
              </div>
              {!made.ok && <p className="muted small">Couldn't load every token. <button className="link" onClick={retryTokens}>Retry</button></p>}
            </>
          )}
        </Sheet>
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
