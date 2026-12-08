import { isPauperCommander } from '../engine/pauper';
import { MoneyInput } from './MoneyInput';
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store';
import type { Card, Color } from '../data/types';
import { rollCommanders, rollTheme, partnerPool, pickPartner, type ChallengeFilters } from '../engine/challenge';
import { Wheel } from './Wheel';
import { goalFeatures, challengeChip } from '../engine/goal';
import { tuning } from '../config/tuning';
import { CardImage } from './SwipeStack';
import { Icon } from './Icons';
import { CardZoom } from './Sheets';
import { getCard, partnerKind } from '../data/cards';
import { ManaSymbol } from './Mana';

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
  // Cheater stamps: >0 = that wheel was dragged onto a pick; the number restarts the stamp animation.
  // A dragged theme taints the whole challenge, so it stamps every card.
  const [cheated, setCheated] = useState(0); // commander wheel
  const [themeCheated, setThemeCheated] = useState(0);
  // Partner wheel: pops out under the commander wheel when the commander can have a second one.
  const [partner, setPartner] = useState<Card>();
  const [pool, setPool] = useState<{ for: string; label: string; cards: Card[] }>();
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [partnerSpin, setPartnerSpin] = useState(0);
  const [partnerLanded, setPartnerLanded] = useState(true);
  const [partnerCheated, setPartnerCheated] = useState(0);
  const [zoom, setZoom] = useState<Card>(); // tapped card shown full screen
  const partnerFor = useRef(''); // the commander the partner wheel is loading for (drops stale results)

  /** After a commander lands: pop out the partner wheel if it can have one, and spin it. */
  const openPartner = async (c: Card) => {
    partnerFor.current = c.name;
    setPartner(undefined);
    if (!partnerKind(c)) { setPartnerOpen(false); setPartnerLanded(true); return; }
    setPartnerLanded(false);
    const cards = await partnerPool(c, filters);
    if (partnerFor.current !== c.name) return;
    const pick = pickPartner(cards);
    if (!pick) { setPartnerOpen(false); setPartnerLanded(true); return setErr(`Couldn't find a ${partnerKind(c)!.label.toLowerCase()} for ${c.name}.`); }
    setPool({ for: c.name, label: partnerKind(c)!.label, cards });
    setPartner(pick);
    setPartnerCheated(0);
    setPartnerSpin(1); // the wheel remounts per commander, so this is its first spin
    setPartnerOpen(true);
  };
  const tuckPartner = () => { partnerFor.current = ''; setPartnerOpen(false); setPartner(undefined); setPartnerLanded(true); };
  const rerollPartner = () => {
    if (!pool || !partnerLanded || pool.cards.length < 2) return;
    setPartnerCheated(0);
    setPartnerLanded(false);
    setPartner(pickPartner(pool.cards, Math.random, partner?.name));
    setPartnerSpin((n) => n + 1);
  };

  const spinTheme = (c: Card | undefined, avoid: string) => {
    setThemeCheated(0);
    setTheme(rollTheme(c, Math.random, avoid));
    setSpinningTheme(true);
    setThemeSpin((n) => n + 1);
  };
  const rerollCommander = async (alsoTheme: boolean) => {
    if (busy) return;
    setBusy(true); setErr(''); setRevealed(false); setCheated(0); tuckPartner();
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
  const spinning = busy || !revealed || spinningTheme || !partnerLanded;
  const duo = partnerOpen && !!partner && pool?.for === cmdr?.name;

  const accept = async () => {
    if (!cmdr) return;
    createDeck({
      // A rolled Background goes second, behind the creature that chooses it.
      commanders: !duo ? [cmdr.name] : /\bBackground\b/.test(cmdr.typeLine) ? [partner!.name, cmdr.name] : [cmdr.name, partner!.name],
      name: `${duo ? `${cmdr.name} + ${partner!.name}` : cmdr.name}: ${theme}`, theme,
      // Worded as the matching goal chip, so the goal step shows that chip picked.
      vision: { picks: [], features: [], goal: `Build around ${challengeChip(theme)}`, goalFeatures: goalFeatures(challengeChip(theme)) },
      format: filters.pauper ? 'pauper' : undefined,
      challenge: { cheated: cheated + themeCheated + (duo ? partnerCheated : 0) > 0 },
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
            {COLORS.map((c) => <button key={c} className={'chip pip pip-' + c + (filters.colors.includes(c) ? ' on' : '')} onClick={() => toggleColor(c)} aria-label={c}><ManaSymbol s={c} /></button>)}
          </div>
          <label className="toggle small"><input type="checkbox" checked={filters.exactColors} onChange={(e) => setFilters({ ...filters, exactColors: e.target.checked })} />Exactly these colors (otherwise within them)</label>
          <MoneyInput label="Max commander price" value={filters.maxPrice} onChange={(v) => setFilters({ ...filters, maxPrice: v })} />
          <label className="toggle small"><input type="checkbox" checked={!!filters.pauper} onChange={(e) => setFilters({ ...filters, pauper: e.target.checked || undefined })} />Pauper Commander (uncommon commander, commons in the deck)</label>
        </div>
      )}
      <div className="wheels-stage">
        <Wheel side="left" label="Commander" value={cmdr?.name || ''} decoys={decoys} spinId={cmdrSpin} waiting={busy}
          onSpin={() => rerollCommander(false)} onLanded={() => { setRevealed(true); if (cmdr) openPartner(cmdr); }}
          className={partnerOpen ? 'lifted' : ''}
          onPick={async (name) => { if (name === cmdr?.name) return; if (filters.pauper && !seen.includes(name) && !(await isPauperCommander(name))) return setErr(`${name} can't lead a Pauper Commander deck.`); tuckPartner(); const c = await getCard(name); if (c) { setCmdr(c); setRevealed(true); setCheated((n) => n + 1); openPartner(c); } else setErr(`Couldn't load ${name}.`); }} />
        {pool && (
          <Wheel key={pool.for} side="left" small label="Partner" value={partner?.name || ''} decoys={pool.cards.map((c) => c.name)}
            spinId={partnerSpin} waiting={false} canSpin={pool.cards.length > 1}
            className={'partner ' + (partnerOpen && pool.for === cmdr?.name ? 'out' : 'tucked')}
            onSpin={rerollPartner} onLanded={() => setPartnerLanded(true)}
            onPick={(name) => { const p = pool.cards.find((c) => c.name === name); if (!p || p.name === partner?.name) return; setPartner(p); setPartnerLanded(true); setPartnerCheated((n) => n + 1); }} />
        )}
        <Wheel side="right" label="Theme" value={theme} decoys={tuning.challenge.themes} spinId={themeSpin} waiting={busy && spinningTheme}
          onSpin={() => !busy && cmdr && spinTheme(cmdr, theme)} onLanded={() => setSpinningTheme(false)}
          onPick={(t) => { if (t === theme) return; setTheme(t); setSpinningTheme(false); setThemeCheated((n) => n + 1); }} />
        <div className={'wheels-center' + (duo ? ' duo' : '')}>
          <div className={'challenge-card' + (revealed && cmdr ? ' shown' : '')} onClick={() => revealed && cmdr && setZoom(cmdr)}
            role="button" aria-label={cmdr ? `Magnify ${cmdr.name}` : undefined}>
            {cmdr && <CardImage card={cmdr} />}
            {cheated + themeCheated > 0 && <div key={`${cheated}.${themeCheated}`} className="cheater-stamp">Cheater</div>}
          </div>
          {duo && (
            <div className={'challenge-card partner-card' + (partnerLanded ? ' shown' : '')} onClick={() => partnerLanded && setZoom(partner)}
              role="button" aria-label={`Magnify ${partner!.name}`}>
              <CardImage card={partner!} />
              {partnerCheated + themeCheated > 0 && <div key={`${partnerCheated}.${themeCheated}`} className="cheater-stamp">Cheater</div>}
            </div>
          )}
          <div className={'challenge-prompt' + (!spinning && cmdr ? ' shown' : '')}>
            {cmdr && <>Build <b>{cmdr.name}</b>{duo && <> + <b>{partner!.name}</b></>} around <b className="accent">{theme}</b></>}
          </div>
          <button className="wheel-btn both" disabled={busy} onClick={() => rerollCommander(true)} aria-label="Spin both wheels" title="Reroll the commander and the theme">
            <Icon name="dice" size={18} />Both
          </button>
        </div>
      </div>
      {zoom && <CardZoom card={zoom} onClose={() => setZoom(undefined)} />}
      {err && <div className="error">{err}</div>}
      <div className="row" style={{ alignItems: 'center' }}>
        <button className="btn wide" disabled={!cmdr || spinning} onClick={accept}>Accept Challenge</button>
      </div>
    </div>
  );
}
