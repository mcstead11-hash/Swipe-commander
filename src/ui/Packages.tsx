import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../state/store';
import type { CardPackage, Deck } from '../data/types';
import { cached, getCards, isBasic } from '../data/cards';
import { parseText } from '../engine/importExport';
import { bundlesOf, listsOf } from '../engine/lists';
import { planPackage, type PackagePlan } from '../engine/packages';
import { deckStats, bracketStatus, bracketFlags } from '../engine/stats';
import { Sheet } from './Sheets';
import { useStats } from './hooks';

const deckSpells = (d: Deck) =>
  d.cards.filter((c) => c.board === 'main' && !isBasic(c.name) && !cached(c.name)?.isLand).map((c) => c.name);

/** Create or edit a package: paste a list, or start from one of your decks. */
export function PackageEditor({ pkg, initial, onClose }: { pkg?: CardPackage; initial?: string[]; onClose: () => void }) {
  const { decks, savePackage, deletePackage } = useStore();
  const [name, setName] = useState(pkg?.name || '');
  const [text, setText] = useState((pkg?.cards || initial || []).join('\n'));
  const count = parseText(text).cards.length;
  return (
    <Sheet onClose={onClose} title={pkg ? 'Edit package' : 'New package'}>
      <label className="field">Name<input className="input" placeholder="e.g. Simic ramp core" value={name} onChange={(e) => setName(e.target.value)} /></label>
      {decks.length > 0 && (
        <label className="field">Start from a deck
          <select className="input" value="" onChange={(e) => {
            const d = decks.find((x) => x.id === e.target.value);
            if (d) setText([...new Set([...parseText(text).cards.map((c) => c.name), ...deckSpells(d)])].join('\n'));
          }}>
            <option value="">Choose a deck…</option>
            {decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
      )}
      <label className="field">Cards ({count}), one per line. Mix colors freely: each deck only gets what fits its colors.
        <textarea className="input" rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Sol Ring\nArcane Signet\nCultivate\n…'} />
      </label>
      <div className="row wrap">
        <button className="btn" disabled={!count} onClick={() => { savePackage({ id: pkg?.id, name, cards: parseText(text).cards.map((c) => c.name) }); onClose(); }}>Save Package</button>
        {pkg && <button className="btn danger" onClick={() => { if (confirm(`Delete ${pkg.name}?`)) { deletePackage(pkg.id); onClose(); } }}>Delete</button>}
      </div>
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
  const stats = deckStats(deck);
  const status = bracketStatus(deck, stats, combos.included);

  return (
    <Sheet onClose={onClose} title="Add a Package or List">
      {!ready && <div className="muted small">Loading cards…</div>}
      {done && <div className="flag-box ok-box">{done}</div>}
      {packages.map((p) => {
        const plan = plans.get(p.id);
        const isOpen = open === p.id;
        return (
          <div key={p.id} className="pkg">
            <button className="pkg-head" onClick={() => setOpen(isOpen ? null : p.id)}>
              <b>{p.name}{p.list && <span className="muted small"> · List</span>}</b>
              <span className="muted small">
                {plan ? `${plan.add.length} fit · ${plan.inDeck.length} already in · ${plan.offColor.length} off-color` : `${p.cards.length} cards`}
              </span>
            </button>
            {isOpen && plan && (
              <div className="pkg-body">
                {plan.add.length ? (
                  <ul className="pkg-list">
                    {plan.add.map((c) => {
                      const f = bracketFlags(c, deck, stats, status, combos.almost);
                      return <li key={c.name}>{c.name}{f.length > 0 && <span className="flag-inline"> ⚠ {f[0]}</span>}</li>;
                    })}
                  </ul>
                ) : <div className="muted small">Nothing new to add for these colors.</div>}
                {(plan.notCommon?.length || 0) > 0 && <div className="muted small">Not commons, left out: {plan.notCommon!.join(', ')}</div>}
                {(plan.ruledOut?.length || 0) > 0 && <div className="muted small">Left out by My Rules: {plan.ruledOut!.join(', ')}</div>}
                {plan.overBudget.length > 0 && <div className="muted small">Over your per-card cap: {plan.overBudget.join(', ')}</div>}
                {plan.overDeckBudget && <div className="muted small">{plan.overDeckBudget}</div>}
                {plan.unknown.length > 0 && <div className="muted small">Not found: {plan.unknown.join(', ')}</div>}
                <div className="row wrap">
                  <button className="btn" disabled={!plan.add.length} onClick={async () => {
                    await applyPackage(p.name, plan.add.map((c) => c.name));
                    setDone(`Added ${plan.add.length} cards from ${p.name}.`);
                    setOpen(null);
                  }}>Add {plan.add.length} cards</button>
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
