import { useEffect, useState } from 'react';
import { useStore } from '../state/store';
import type { Card, Color } from '../data/types';
import { rollCommanders, rollTheme, type ChallengeFilters } from '../engine/challenge';
import { Reel } from './Reel';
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
  const [cmdrSpin, setCmdrSpin] = useState(0);
  const [themeSpin, setThemeSpin] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [seen, setSeen] = useState<string[]>([]);
  const [spinningTheme, setSpinningTheme] = useState(false);

  const spinTheme = (c: Card | undefined, avoid: string) => {
    setTheme(rollTheme(c, Math.random, avoid));
    setSpinningTheme(true);
    setThemeSpin((n) => n + 1);
  };
  const rerollCommander = async (alsoTheme: boolean) => {
    if (busy) return;
    setBusy(true); setErr(''); setRevealed(false);
    if (alsoTheme) setSpinningTheme(true);
    const { pick, rolls } = await rollCommanders(filters);
    setBusy(false);
    if (!pick) { setSpinningTheme(false); return setErr("Couldn't roll a commander. Check your filters or connection."); }
    setSeen((s) => [...new Set([...s, ...rolls.map((r) => r.name)])].slice(-40));
    setCmdr(pick);
    setCmdrSpin((n) => n + 1);
    if (alsoTheme || !theme) spinTheme(pick, theme);
  };
  useEffect(() => { rerollCommander(true); /* first roll */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const decoys = [...new Set([...seen, ...tuning.challenge.reelDecoys])];
  const spinning = busy || !revealed || spinningTheme;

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
      <div className="reels">
        <Reel label="Commander" value={cmdr?.name || ''} decoys={decoys} spinId={cmdrSpin} waiting={busy}
          duration={tuning.challenge.spinMs.commander} length={tuning.challenge.reelLength}
          onTap={() => rerollCommander(false)} onLanded={() => setRevealed(true)} />
        <Reel label="Theme" value={theme} decoys={tuning.challenge.themes} spinId={themeSpin} waiting={false}
          duration={tuning.challenge.spinMs.theme} length={tuning.challenge.reelLength}
          onTap={() => !busy && cmdr && spinTheme(cmdr, theme)} onLanded={() => setSpinningTheme(false)} />
      </div>
      <div className="muted small center">Tap a wheel to spin just that one.</div>
      {err && <div className="error">{err}</div>}
      <div className={'challenge-card' + (revealed && cmdr ? ' shown' : '')}>
        {cmdr && <CardImage card={cmdr} />}
      </div>
      <div className={'challenge-prompt' + (!spinning && cmdr ? ' shown' : '')}>
        {cmdr && <>Build <b>{cmdr.name}</b> around <b className="accent">{theme}</b></>}
      </div>
      <div className="row" style={{ alignItems: 'center' }}>
        <button className="btn ghost" disabled={busy} onClick={() => rerollCommander(true)}>🎲 Both</button>
        <button className="btn wide" disabled={!cmdr || spinning} onClick={accept}>Accept challenge</button>
      </div>
      <p className="muted small center">Rolls {tuning.challenge.rollsPerPick} random commanders and keeps the least played one.</p>
    </div>
  );
}
