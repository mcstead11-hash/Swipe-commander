import { ManaCost } from './Mana';
import { useMemo, useState } from 'react';
import type { Card, Deck } from '../data/types';
import { cached, isBasic, partnerKind } from '../data/cards';
import { useStore } from '../state/store';
import { companionFits, notReal, offColor } from '../engine/commander';
import { commanderQueryFor, isPauper, isPauperCommander } from '../engine/pauper';
import { cardCount, leads, pairs } from '../engine/lists';
import { CardPicker, PartnerPicker, pauperShape, regularCommander } from './Setup';
import { CardImage } from './SwipeStack';
import { Sheet } from './Sheets';

const copies = (cards: { qty: number }[]) => cards.reduce((n, c) => n + c.qty, 0);

/** A few names, then how many more. */
function someNames(names: string[], max = 5): string {
  return names.length > max + 1 ? `${names.slice(0, max).join(', ')} and ${names.length - max} more` : names.join(', ');
}

/** Deck Settings: who leads the deck, with Change. */
export function CommanderRow({ deck }: { deck: Deck }) {
  const [open, setOpen] = useState(false);
  const [undo, setUndo] = useState<{ names: string; run: () => void }>();
  const cards = deck.commanders.map((n) => cached(n)).filter((c): c is Card => !!c);
  const names = deck.commanders.join(' + ');
  return (
    <>
      <div className="picked cmdr-row">
        {cards.map((c) => <CardImage key={c.name} card={c} className="thumb" zoom />)}
        <div><div className="muted small">{deck.commanders.length > 1 ? 'Commanders' : 'Commander'}</div><b>{names}</b>{cards.map((c) => <ManaCost key={c.name} cost={c.manaCost} className="cmdr-cost" />)}</div>
        <button className="link" aria-label="Change commander" onClick={() => setOpen(true)}>Change</button>
      </div>
      {undo?.names === names && <p className="small deck-note" role="status">Commander changed · <button className="link" onClick={() => { undo.run(); setUndo(undefined); }}>Undo</button></p>}
      {open && <ChangeCommanderSheet deck={deck} onClose={() => setOpen(false)} onChanged={(n, run) => { setUndo({ names: n, run }); setOpen(false); }} />}
    </>
  );
}

function ChangeCommanderSheet({ deck, onClose, onChanged }: { deck: Deck; onClose: () => void; onChanged: (names: string, undo: () => void) => void }) {
  const change = useStore((s) => s.changeCommanders);
  const pauper = isPauper(deck);
  const [now1, now2] = deck.commanders.map((n) => cached(n));
  // A commander that can have a partner starts filled in, so you can change just the partner. Otherwise go straight to picking.
  const [first, setFirst] = useState<Card | undefined>(now1 && partnerKind(now1) ? now1 : undefined);
  const [second, setSecond] = useState<Card | undefined>(first && now2);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // Legends already in the deck. Pauper Commander's uncommon leaders need a lookup, so there it's search only.
  const own = useMemo(() => (pauper ? [] : [...new Set(deck.cards.map((c) => c.name))].map((n) => cached(n)).filter((c): c is Card => !!c && leads(c) && !deck.commanders.includes(c.name))), [deck.cards, deck.commanders, pauper]);

  const next = [first, second].filter((c): c is Card => !!c);
  const same = next.length === deck.commanders.length && next.every((c) => deck.commanders.includes(c.name));
  const off = first ? offColor(deck, next) : [];
  const lostCompanion = first && !companionFits(deck, next);

  const save = async () => {
    setErr('');
    if (pauper) {
      setBusy(true);
      const ok = await Promise.all(next.map((c) => isPauperCommander(c.name))).catch(() => undefined);
      setBusy(false);
      if (!ok || ok.includes(null)) return setErr("Couldn't check that commander. Try again.");
      const bad = next.filter((_, i) => !ok[i]);
      if (bad.length) return setErr(`${bad.map((c) => c.name).join(' and ')} can't lead a Pauper Commander deck. Pick a creature printed at uncommon.`);
    }
    onChanged(next.map((c) => c.name).join(' + '), change(next));
  };

  return (
    <Sheet onClose={onClose} title="Change Commander">
      <CardPicker label="Commander" value={first} query={commanderQueryFor(pauper)} keep={pauper ? pauperShape : regularCommander}
        near={{ label: 'In this deck', cards: own }} fromLists={pauper ? undefined : (c) => leads(c) && !deck.commanders.includes(c.name)}
        onPick={(c) => { setErr(''); setFirst(c); if (c && second && !pairs(c, second)) setSecond(undefined); }} />
      {first && <PartnerPicker key={first.name} first={first} value={second} onPick={(c) => { setErr(''); setSecond(c); }} pauper={pauper} fromLists
        near={{ label: 'In this deck', cards: own.filter((c) => pairs(first, c)) }} />}
      {first && !same && off.length > 0 && (
        <div className="flag-box">{cardCount(copies(off))} won't fit the new colors: {someNames(off.map((c) => c.name))}. You can move or keep them after.</div>
      )}
      {!same && lostCompanion && <div className="flag-box">{deck.companion} can't be the companion anymore, so it comes off.</div>}
      {err && <div className="error">{err}</div>}
      {first && <button className="btn wide" disabled={same || busy} onClick={() => void save()}>Change Commander</button>}
    </Sheet>
  );
}

/** Overview and Deck tab: entries that aren't real deck cards. They don't count toward the 100, so all there is to do is take them out. */
export function NotRealBox({ deck }: { deck: Deck }) {
  useStore((s) => s.poolVersion); // cards may still be loading
  const bulk = useStore((s) => s.bulkEdit);
  const bad = notReal(deck);
  if (!bad.length) return null;
  return (
    <div className="flag-box off-box">
      <div>{bad.length === 1 ? `${bad[0].name} isn't a card you can put in a deck.` : `These aren't cards you can put in a deck: ${someNames(bad.map((c) => c.name))}`}</div>
      <div className="row wrap"><button className="btn small" onClick={() => bulk(bad, { what: 'remove' })}>Remove</button></div>
    </div>
  );
}

/** Overview and Deck tab: cards outside the commanders' colors, with a way to clear them out. */
export function OffColorBox({ deck, note = true }: { deck: Deck; /** false where the screen has its own undo note (Deck tab). */ note?: boolean }) {
  useStore((s) => s.poolVersion); // cards may still be loading
  const bulk = useStore((s) => s.bulkEdit);
  const undo = useStore((s) => s.undo);
  const [cleared, setCleared] = useState<unknown>(); // the history step that emptied the box, while it's still the newest
  const off = offColor(deck);
  const last = deck.history[deck.history.length - 1];
  if (!off.length) return note && cleared && cleared === last ? <p className="small deck-note" role="status">Off-color cards cleared · <button className="link" onClick={undo}>Undo</button></p> : null;
  const run = (op: Parameters<typeof bulk>[1]) => {
    bulk(off, op);
    const d = useStore.getState().decks.find((x) => x.id === deck.id);
    setCleared(d?.history[d.history.length - 1]);
  };
  const n = copies(off);
  return (
    <div className="flag-box off-box">
      <div>{cardCount(n)} {n === 1 ? "doesn't" : "don't"} fit your commander's colors: {someNames(off.map((c) => (c.qty > 1 ? `${c.qty} ${c.name}` : c.name)))}</div>
      <div className="row wrap">
        {off.some((c) => !isBasic(c.name)) && <button className="btn small" onClick={() => run({ what: 'move', to: 'maybe', dropBasics: true })}>Move to Maybe</button>}
        <button className="btn ghost small" onClick={() => run({ what: 'remove' })}>Remove</button>
      </div>
    </div>
  );
}
