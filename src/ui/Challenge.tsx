import { useEffect, useState } from 'react';
import { useStore } from '../state/store';
import type { Card, Color } from '../data/types';
import { rollCommanders, rollTheme, type ChallengeFilters } from '../engine/challenge';
import { Wheel } from './Wheel';
import { goalFeatures } from '../engine/goal';
import { tuning } from '../config/tuning';
import { CardImage } from './SwipeStack';
import { Icon } from './Icons';
import { getCard } from '../data/cards';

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
  const [cheated, setCheated] = useState(0); // >0 = picked by dragging a wheel; the number restarts the stamp animation

  const spinTheme = (c: Card | undefined, avoid: string) => {
    setCheated(0);
    setTheme(rollTheme(c, Math.random, avoid));
    setSpinningTheme(true);
    setThemeSpin((n) => n + 1);
  };
  const rerollCommander = async (alsoTheme: boolean) => {
    if (busy) return;
    setBusy(true); setErr(''); setRevealed(false); setCheated(0);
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
        <button className="link home-btn" onClick={onBack} aria-label="Home"><Icon name="home" size={18} /> Home</button>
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
      <div className="wheels-stage">
        <Wheel side="left" label="Commander" value={cmdr?.name || ''} decoys={decoys} spinId={cmdrSpin} waiting={busy}
          duration={tuning.challenge.spinMs.commander} onSpin={() => rerollCommander(false)} onLanded={() => setRevealed(true)}
          onPick={async (name) => { if (name === cmdr?.name) return; const c = await getCard(name); if (c) { setCmdr(c); setRevealed(true); setCheated((n) => n + 1); } else setErr(`Couldn't load ${name}.`); }} />
        <Wheel side="right" label="Theme" value={theme} decoys={tuning.challenge.themes} spinId={themeSpin} waiting={false}
          duration={tuning.challenge.spinMs.theme} onSpin={() => !busy && cmdr && spinTheme(cmdr, theme)} onLanded={() => setSpinningTheme(false)}
          onPick={(t) => { if (t === theme) return; setTheme(t); setSpinningTheme(false); setCheated((n) => n + 1); }} />
        <div className="wheels-center">
          <div className={'challenge-card' + (revealed && cmdr ? ' shown' : '')}>
            {cmdr && <CardImage card={cmdr} />}
            {cheated > 0 && <div key={cheated} className="cheater-stamp">Cheater</div>}
          </div>
          <div className={'challenge-prompt' + (!spinning && cmdr ? ' shown' : '')}>
            {cmdr && <>Build <b>{cmdr.name}</b> around <b className="accent">{theme}</b></>}
          </div>
        </div>
      </div>
      {err && <div className="error">{err}</div>}
      <div className="row" style={{ alignItems: 'center' }}>
        <button className="btn ghost" disabled={busy} onClick={() => rerollCommander(true)}>🎲 Both</button>
        <button className="btn wide" disabled={!cmdr || spinning} onClick={accept}>Accept Challenge</button>
      </div>
    </div>
  );
}
