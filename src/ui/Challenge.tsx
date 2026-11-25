import { useEffect, useState } from 'react';
import { useStore } from '../state/store';
import type { Card, Color } from '../data/types';
import { rollCommander, rollTheme, type ChallengeFilters } from '../engine/challenge';
import { goalFeatures } from '../engine/goal';
import { tuning } from '../config/tuning';
import { CardImage } from './SwipeStack';

const COLORS: Color[] = ['W', 'U', 'B', 'R', 'G'];

/** Roll a surprising commander and a theme. Accept starts a deck with the theme as its goal. */
export function ChallengeScreen({ onBack, onAccept }: { onBack: () => void; onAccept: () => void }) {
  const { createDeck, openDeck } = useStore();
  const [filters, setFilters] = useState<ChallengeFilters>({ colors: [], exactColors: false });
  const [cmdr, setCmdr] = useState<Card>();
  const [theme, setTheme] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const rerollCommander = async (alsoTheme: boolean) => {
    setBusy(true); setErr('');
    const c = await rollCommander(filters);
    setBusy(false);
    if (!c) return setErr("Couldn't roll a commander. Check your filters or connection.");
    setCmdr(c);
    if (alsoTheme || !theme) setTheme(rollTheme(c));
  };
  useEffect(() => { rerollCommander(true); /* first roll */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const accept = async () => {
    if (!cmdr) return;
    createDeck({
      commanders: [cmdr.name], name: `${cmdr.name}: ${theme}`, theme,
      vision: { picks: [], features: [], goal: `Build around ${theme}`, goalFeatures: goalFeatures(theme) },
    });
    onAccept();
    await openDeck();
  };

  const toggleColor = (c: Color) =>
    setFilters({ ...filters, colors: filters.colors.includes(c) ? filters.colors.filter((x) => x !== c) : [...filters.colors, c] });

  return (
    <div className="pad challenge">
      <div className="subhead" style={{ justifyContent: 'space-between' }}>
        <button className="link" onClick={onBack}>‹ Home</button>
        <span>Challenge</span>
        <button className="link" onClick={() => setShowFilters(!showFilters)}>Filters</button>
      </div>
      {showFilters && (
        <div className="panel">
          <div className="chips">
            {COLORS.map((c) => <button key={c} className={'chip pip pip-' + c + (filters.colors.includes(c) ? ' on' : '')} onClick={() => toggleColor(c)}>{c}</button>)}
          </div>
          <label className="toggle small"><input type="checkbox" checked={filters.exactColors} onChange={(e) => setFilters({ ...filters, exactColors: e.target.checked })} />Exactly these colors (otherwise within them)</label>
          <label className="field">Max commander price $<input className="input" inputMode="decimal" value={filters.maxPrice ?? ''} onChange={(e) => setFilters({ ...filters, maxPrice: e.target.value ? Number(e.target.value) : undefined })} /></label>
        </div>
      )}
      <div className="challenge-card">
        {cmdr ? <CardImage card={cmdr} /> : <div className="empty-note">{busy ? 'Rolling…' : err}</div>}
      </div>
      {cmdr && (
        <div className="challenge-prompt">
          Build <b>{cmdr.name}</b> around <b className="accent">{theme}</b>
        </div>
      )}
      {err && cmdr && <div className="error">{err}</div>}
      <div className="row wrap center">
        <button className="btn ghost" disabled={busy} onClick={() => rerollCommander(false)}>🎲 Commander</button>
        <button className="btn ghost" disabled={busy || !cmdr} onClick={() => setTheme(rollTheme(cmdr, Math.random, theme))}>🎲 Theme</button>
        <button className="btn ghost" disabled={busy} onClick={() => rerollCommander(true)}>🎲 Both</button>
      </div>
      <button className="btn wide" disabled={!cmdr || busy} onClick={accept}>Accept challenge</button>
      <p className="muted small center">Rolls {tuning.challenge.rollsPerPick} random commanders and keeps the least played one.</p>
    </div>
  );
}
