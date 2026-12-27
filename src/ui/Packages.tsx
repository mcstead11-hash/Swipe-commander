import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../state/store';
import type { CardPackage, Deck } from '../data/types';
import { cached, getCards, isBasic } from '../data/cards';
import { parseText } from '../engine/importExport';
import { bundlesOf, cardCount, leads, listsOf } from '../engine/lists';
import { planPackage, type PackagePlan } from '../engine/packages';
import { deckStats, bracketStatus, bracketFlags } from '../engine/stats';
import { Sheet } from './Sheets';
import { ListPicker } from './ListPicker';
import { OnceTip, tipDone } from './OnceTip';
import { useStats } from './hooks';

const deckSpells = (d: Deck) =>
  d.cards.filter((c) => c.board === 'main' && !isBasic(c.name) && !cached(c.name)?.isLand).map((c) => c.name);

/** Create or edit a package: paste cards, or start from one of your decks or lists. Its cards can be saved to a list too. */
export function PackageEditor({ pkg, initial, onClose }: { pkg?: CardPackage; initial?: string[]; onClose: () => void }) {
  const { decks, packages, savePackage, deletePackage } = useStore();
  const lists = listsOf(packages).filter((l) => l.cards.length);
  const [toList, setToList] = useState<string[]>();
  const [note, setNote] = useState('');
  const [name, setName] = useState(pkg?.name || '');
  const [text, setText] = useState((pkg?.cards || initial || []).join('\n'));
  // A package has no commander, so blank lines mean nothing here.
  const names = parseText(text.replace(/\n\s*\n/g, '\n')).cards.map((c) => c.name);
  const count = names.length;
  /** Pasted names can be spelled loosely; a list keeps the real ones, so nothing lands on it twice. */
  const openLists = async () => {
    setNote('');
    await getCards(names).catch(() => undefined);
    setToList(names.map((n) => cached(n)?.name || n));
  };
  return (
    <Sheet onClose={onClose} title={pkg ? 'Edit Package' : 'New Package'}>
      {note && <div className="flag-box ok-box" role="status">{note}</div>}
      <label className="field">Name<input className="input" placeholder="e.g. Simic ramp core" value={name} onChange={(e) => setName(e.target.value)} /></label>
      {decks.length + lists.length > 0 && (
        <label className="field">{lists.length ? 'Start from a deck or list' : 'Start from a deck'}
          <select className="input" value="" onChange={(e) => {
            const d = decks.find((x) => x.id === e.target.value);
            const more = d ? deckSpells(d) : lists.find((l) => l.id === e.target.value)?.cards;
            if (more) setText([...new Set([...names, ...more])].join('\n'));
          }}>
            <option value="">Choose…</option>
            {lists.length > 0 && <optgroup label="Lists">{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>}
            {decks.length > 0 && <optgroup label="Decks">{decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</optgroup>}
          </select>
        </label>
      )}
      <label className="field">Cards ({count}), one per line. Mix colors freely: each deck only gets what fits its colors.
        <textarea className="input" rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Sol Ring\nArcane Signet\nCultivate\n…'} />
      </label>
      <div className="row wrap">
        <button className="btn" disabled={!count} onClick={() => { savePackage({ id: pkg?.id, name, cards: names }); onClose(); }}>Save Package</button>
        {pkg && <button className="btn ghost" disabled={!count} onClick={openLists}>Save to a List</button>}
        {pkg && <button className="btn danger" onClick={() => { if (confirm(`Delete ${pkg.name}?`)) { deletePackage(pkg.id); onClose(); } }}>Delete</button>}
      </div>
      {toList && <ListPicker title="Save to a List" names={toList} onClose={() => setToList(undefined)} onMoved={(l) => { setToList(undefined); setNote(`${cardCount(toList.length)} saved to ${l}.`); }} />}
    </Sheet>
  );
}

/** Profile list of packages. */
export function PackagesPanel() {
  const packages = useStore((s) => s.packages);
  const [editing, setEditing] = useState<CardPackage | 'new' | null>(null);
  return (
    <div className="panel">
      <p className="muted small">Card bundles, like a ramp core, added in one tap from the Deck tab.</p>
      {bundlesOf(packages).map((p) => (
        <button key={p.id} className="fav" onClick={() => setEditing(p)}>
          <span>{p.name}</span><span className="muted small">{p.cards.length} cards ›</span>
        </button>
      ))}
      <button className="btn ghost" onClick={() => setEditing('new')}>+ New Package</button>
      {editing && <PackageEditor pkg={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** Deck tab: pick a package, preview what fits, add it. */
export function ApplyPackageSheet({ onClose }: { onClose: () => void }) {
  const { deck } = useStats();
  const { packages: all, identity, applyPackage, combos } = useStore();
  // Lists can go in too, after the packages; empty ones have nothing to add.
  const packages = useMemo(() => [...bundlesOf(all), ...listsOf(all).filter((l) => l.cards.length)], [all]);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [editor, setEditor] = useState<'new' | 'fromDeck' | null>(null);
  const [done, setDone] = useState('');

  useEffect(() => {
    getCards(packages.flatMap((p) => p.cards)).then(() => setReady(true));
  }, [packages]);

  const plans = useMemo(
    () => (deck && ready ? new Map(packages.map((p) => [p.id, planPackage(p, deck, identity)])) : new Map<string, PackagePlan>()),
    [deck, ready, packages, identity],
  );
  if (!deck) return null;
  const add = async (p: CardPackage, plan: PackagePlan) => {
    await applyPackage(p.name, plan.add.map((c) => c.name));
    setDone(`Added ${cardCount(plan.add.length)} from ${p.name}.`);
    setOpen(null);
    tipDone('add-package');
  };
  const stats = deckStats(deck);
  const status = bracketStatus(deck, stats, combos.included);

  return (
    <Sheet onClose={onClose} title="Add a Package or List">
      {!ready && <div className="muted small">Loading cards…</div>}
      {packages.length > 0 && <OnceTip id="add-package">Add puts in every card that fits this deck. Tap a name to see them first.</OnceTip>}
      {done && <div className="flag-box ok-box">{done}</div>}
      {packages.map((p) => {
        const plan = plans.get(p.id);
        const isOpen = open === p.id;
        const flags = new Map((plan?.add || []).map((c) => [c.name, bracketFlags(c, deck, stats, status, combos.almost)[0]]));
        // One tap adds it, unless something in it needs a look first (bracket, budget, or a list's commanders, often meant for other decks): then the tap opens the preview.
        const look = !!plan?.overDeckBudget || (!!p.list && !!plan?.add.some(leads)) || [...flags.values()].some(Boolean);
        return (
          <div key={p.id} className="pkg">
            <div className="pkg-row">
            <button className="pkg-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p.id)}>
              <b>{p.name}{p.list && <span className="muted small"> · List</span>}</b>
              <span className="muted small">
                {plan ? `${plan.add.length} fit · ${plan.inDeck.length} already in · ${plan.offColor.length} off-color` : `${p.cards.length} cards`}
              </span>
            </button>
            {!isOpen && !!plan?.add.length && (
              <button className="btn small" aria-label={`${look ? 'Review' : 'Add'} ${cardCount(plan.add.length)} from ${p.name}`} onClick={() => (look ? setOpen(p.id) : void add(p, plan))}>{look ? 'Review' : `Add ${plan.add.length}`}</button>
            )}
            </div>
            {isOpen && plan && (
              <div className="pkg-body">
                {plan.add.length ? (
                  <ul className="pkg-list">
                    {plan.add.map((c) => <li key={c.name}>{c.name}{flags.get(c.name) && <span className="flag-inline"> ⚠ {flags.get(c.name)}</span>}</li>)}
                  </ul>
                ) : <div className="muted small">Nothing new to add for these colors.</div>}
                {(plan.notCommon?.length || 0) > 0 && <div className="muted small">Not commons, left out: {plan.notCommon!.join(', ')}</div>}
                {(plan.ruledOut?.length || 0) > 0 && <div className="muted small">Left out by My Rules: {plan.ruledOut!.join(', ')}</div>}
                {plan.overBudget.length > 0 && <div className="muted small">Over your per-card cap: {plan.overBudget.join(', ')}</div>}
                {plan.overDeckBudget && <div className="muted small">{plan.overDeckBudget}</div>}
                {plan.unknown.length > 0 && <div className="muted small">Not found: {plan.unknown.join(', ')}</div>}
                <div className="row wrap">
                  <button className="btn" disabled={!plan.add.length} onClick={() => void add(p, plan)}>Add {cardCount(plan.add.length)}</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
      <div className="row wrap" style={{ marginTop: 12 }}>
        <button className="btn ghost" onClick={() => setEditor('new')}>+ New Package</button>
        <button className="btn ghost" onClick={() => setEditor('fromDeck')}>Save This Deck as a Package</button>
      </div>
      {editor && <PackageEditor initial={editor === 'fromDeck' ? deckSpells(deck) : undefined} onClose={() => setEditor(null)} />}
    </Sheet>
  );
}
