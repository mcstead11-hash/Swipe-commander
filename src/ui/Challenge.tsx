import { isPauperCommander } from '../engine/pauper';
import { MoneyInput } from './MoneyInput';
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store';
import type { Card, Color } from '../data/types';
import { spinCommander, rollTheme, topTheme, partnerPool, pickPartner, pickPartnerFor, type ChallengeFilters } from '../engine/challenge';
import { Wheel } from './Wheel';
import { goalFeatures, challengeChip } from '../engine/goal';
import { tuning } from '../config/tuning';
import { CardImage, onTop, typing } from './SwipeStack';
import { Icon } from './Icons';
import { CardZoom } from './Sheets';
import { getCard, partnerKind } from '../data/cards';
import { ManaSymbol } from './Mana';

const COLORS: Color[] = ['W', 'U', 'B', 'R', 'G'];

export type ChallengeKey = 'commander' | 'theme' | 'both' | 'partner' | 'accept';
/** Desktop keys, laid out like the screen: left wheel, right wheel, Both below, partner wheel tucked under the commander. */
export function challengeKey(key: string, o: { partner?: boolean } = {}): ChallengeKey | null {
  switch (key) {
    case 'ArrowLeft': return 'commander';
    case 'ArrowRight': return 'theme';
    case 'ArrowDown': case ' ': case 'Spacebar': return 'both';
    case 'ArrowUp': return o.partner ? 'partner' : null;
    case 'Enter': return 'accept';
    default: return null;
  }
}

export type Rolls = { cmdr?: string; theme?: string; partner?: string };
export type Solo = { cmdr: boolean; theme: boolean; partner: boolean };
/**
 * Fair play: only a Both spin that nobody touched is clean. A wheel cheats when it sits off its latest random
 * result (dragged; dragging back clears it), or when it was rerolled on its own since the last Both spin.
 * A theme cheat taints the whole challenge, so it stamps every card.
 */
export function cheats(now: Rolls, rolled: Rolls, solo: Solo) {
  const cmdr = solo.cmdr || now.cmdr !== rolled.cmdr;
  const theme = solo.theme || now.theme !== rolled.theme;
  const partner = !!now.partner && (solo.partner || now.partner !== rolled.partner);
  return { cmdr: cmdr || theme, partner: partner || theme, any: cmdr || theme || partner };
}

/** Roll a surprising commander and a theme. Accept starts a deck with the theme as its goal. */
export function ChallengeScreen({ onBack, onAccept }: { onBack: () => void; onAccept: () => void }) {
  const { createDeck, openDeck, settings } = useStore();
  const stamps = settings.cheaterStamps !== false; // Profile > Preferences: some people would rather not be called out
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
  const [looking, setLooking] = useState<'' | 'theme' | 'partner'>(''); // a wheel rerolled alone, free-spinning while #1 themes load
  // Cheater stamps (see cheats()): what each wheel last landed on at random, and which wheels were rerolled alone
  // since the last Both spin. stamp restarts the stamp animation on each new cheat.
  const rolled = useRef<{ cmdr?: string; theme?: string; partners: Record<string, string> }>({ partners: {} });
  const [solo, setSolo] = useState<Solo>({ cmdr: false, theme: false, partner: false });
  const [stamp, setStamp] = useState(0);
  const bump = () => setStamp((n) => n + 1);
  // Partner wheel: pops out under the commander wheel when the commander can have a second one.
  const [partner, setPartner] = useState<Card>();
  const [pool, setPool] = useState<{ for: string; label: string; cards: Card[] }>();
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [partnerSpin, setPartnerSpin] = useState(0);
  const [partnerLanded, setPartnerLanded] = useState(true);
  const [zoom, setZoom] = useState<Card>(); // tapped card shown full screen
  const partnerFor = useRef(''); // the commander the partner wheel is loading for (drops stale results)
  const rootRef = useRef<HTMLDivElement>(null);

  /** After a commander lands: pop out the partner wheel if it can have one, and spin it. */
  const openPartner = async (c: Card) => {
    partnerFor.current = c.name;
    setPartner(undefined);
    if (!partnerKind(c)) { setPartnerOpen(false); setPartnerLanded(true); return; }
    setPartnerLanded(false);
    const cards = await partnerPool(c, filters);
    if (partnerFor.current !== c.name) return;
    // Back on a commander that already spun a partner: bring that partner back rather than spinning a new one.
    const kept = cards.find((x) => x.name === rolled.current.partners[c.name]);
    const pick = kept || (await pickPartnerFor(cards, theme)) || pickPartner(cards);
    if (partnerFor.current !== c.name) return;
    if (pick && !kept) rolled.current.partners[c.name] = pick.name;
    if (!pick) { setPartnerOpen(false); setPartnerLanded(true); return setErr(`Couldn't find a ${partnerKind(c)!.label.toLowerCase()} for ${c.name}.`); }
    setPool({ for: c.name, label: partnerKind(c)!.label, cards });
    setPartner(pick);
    setPartnerSpin((n) => n + 1); // always a new number: the same commander can come up again, and its wheel is still there
    setPartnerOpen(true);
  };
  const tuckPartner = () => { partnerFor.current = ''; setPartnerOpen(false); setPartner(undefined); setPartnerLanded(true); };
  const rerollPartner = async () => {
    if (!pool || !partnerLanded || looking || pool.cards.length < 2) return;
    setLooking('partner'); setPartnerLanded(false); setErr('');
    const p = (await pickPartnerFor(pool.cards, theme, partner?.name)) || partner; // nothing else fits the theme: land where it was
    setLooking('');
    if (partnerFor.current !== pool.for) return; // the commander changed meanwhile
    if (p) rolled.current.partners[pool.for] = p.name;
    setSolo((s) => ({ ...s, partner: true })); bump();
    setPartner(p);
    setPartnerSpin((n) => n + 1);
  };

  const rerollTheme = async () => {
    if (busy || looking || !cmdr) return;
    setLooking('theme'); setSpinningTheme(true);
    // The partner counts too, even one still on its way out.
    const coming = rolled.current.partners[cmdr.name];
    const second = duo ? partner : coming ? await getCard(coming) : undefined;
    const tops = (await Promise.all([cmdr, ...(second ? [second] : [])].map(topTheme))).flat();
    setLooking('');
    spinTheme(cmdr, theme, tops, true);
  };
  /** Lands the theme wheel on a random theme, never one of `tops` (the commanders' #1 themes). */
  const spinTheme = (c: Card | undefined, avoid: string, tops: string[], alone = false) => {
    const t = rollTheme(c, Math.random, avoid, tops);
    rolled.current.theme = t;
    if (alone) { setSolo((s) => ({ ...s, theme: true })); bump(); }
    setTheme(t);
    setSpinningTheme(true);
    setThemeSpin((n) => n + 1);
  };
  const rerollCommander = async (alsoTheme: boolean) => {
    if (busy || looking) return;
    setBusy(true); setErr(''); setRevealed(false); tuckPartner();
    if (alsoTheme) setSpinningTheme(true);
    const { pick, partner: second, rolls, tops, clash } = await spinCommander(filters, alsoTheme ? '' : theme);
    setBusy(false);
    if (!pick) { setSpinningTheme(false); return setErr("Couldn't roll a commander. Check your filters or connection."); }
    setSeen((s) => [...new Set([...s, ...rolls.map((r) => r.name)])].slice(-40));
    rolled.current = { ...rolled.current, cmdr: pick.name, partners: second ? { [pick.name]: second.name } : {} };
    // Both spins wipe the slate; a commander reroll alone (with its partner riding along) is a cheat.
    if (alsoTheme) setSolo({ cmdr: false, theme: false, partner: false });
    else { setSolo((s) => ({ ...s, cmdr: true, partner: false })); bump(); }
    setCmdr(pick);
    setCmdrSpin((n) => n + 1);
    if (alsoTheme || !theme || clash) spinTheme(pick, theme, tops);
  };
  useEffect(() => { rerollCommander(true); /* first roll */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const decoys = [...new Set([...seen, ...tuning.challenge.reelDecoys])];
  const spinning = busy || !revealed || spinningTheme || !partnerLanded;
  const duo = partnerOpen && !!partner && pool?.for === cmdr?.name;
  const cheat = cheats({ cmdr: cmdr?.name, theme, partner: duo ? partner!.name : undefined },
    { cmdr: rolled.current.cmdr, theme: rolled.current.theme, partner: cmdr ? rolled.current.partners[cmdr.name] : undefined }, solo);

  const accept = async () => {
    if (!cmdr) return;
    createDeck({
      // A rolled Background goes second, behind the creature that chooses it.
      commanders: !duo ? [cmdr.name] : /\bBackground\b/.test(cmdr.typeLine) ? [partner!.name, cmdr.name] : [cmdr.name, partner!.name],
      name: `${duo ? `${cmdr.name} + ${partner!.name}` : cmdr.name}: ${theme}`, theme,
      // Worded as the matching goal chip, so the goal step shows that chip picked.
      vision: { picks: [], features: [], goal: `Build around ${challengeChip(theme)}`, goalFeatures: goalFeatures(challengeChip(theme)) },
      format: filters.pauper ? 'pauper' : undefined,
      challenge: { cheated: cheat.any },
    });
    onAccept();
    await openDeck();
  };

  // Desktop keys: same moves as the buttons, with the same guards. Not while typing or with a sheet/zoom on top.
  // Space and Enter on a focused button already click it, so leave those to the button.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      const a = challengeKey(e.key, { partner: duo });
      if (!a || !onTop(rootRef.current)) return;
      if ((a === 'both' && e.key !== 'ArrowDown' || a === 'accept') && (e.target as HTMLElement | null)?.closest?.('button, a, [role="button"]')) return;
      e.preventDefault();
      if (a === 'commander') { if (!busy) rerollCommander(false); }
      else if (a === 'theme') rerollTheme();
      else if (a === 'both') { if (!busy) rerollCommander(true); }
      else if (a === 'partner') rerollPartner();
      else if (a === 'accept') { if (cmdr && !spinning) accept(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  const toggleColor = (c: Color) =>
    setFilters({ ...filters, colors: filters.colors.includes(c) ? filters.colors.filter((x) => x !== c) : [...filters.colors, c] });

  return (
    <div className="pad challenge" ref={rootRef}>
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
          onPick={async (name) => { if (name === cmdr?.name) return; if (filters.pauper && !seen.includes(name) && !(await isPauperCommander(name))) return setErr(`${name} can't lead a Pauper Commander deck.`); tuckPartner(); const c = await getCard(name); if (c) { setCmdr(c); setRevealed(true); bump(); openPartner(c); } else setErr(`Couldn't load ${name}.`); }} />
        {pool && (
          <Wheel key={pool.for} side="left" small label="Partner" value={partner?.name || ''} decoys={pool.cards.map((c) => c.name)}
            spinId={partnerSpin} waiting={looking === 'partner'} canSpin={pool.cards.length > 1}
            className={'partner ' + (partnerOpen && pool.for === cmdr?.name ? 'out' : 'tucked')}
            onSpin={rerollPartner} onLanded={() => setPartnerLanded(true)}
            onPick={(name) => { const p = pool.cards.find((c) => c.name === name); if (!p || p.name === partner?.name) return; setPartner(p); setPartnerLanded(true); bump(); }} />
        )}
        <Wheel side="right" label="Theme" value={theme} decoys={tuning.challenge.themes} spinId={themeSpin} waiting={looking === 'theme' || (busy && spinningTheme)}
          onSpin={rerollTheme} onLanded={() => setSpinningTheme(false)}
          onPick={(t) => { if (t === theme) return; setTheme(t); setSpinningTheme(false); bump(); }} />
        <div className={'wheels-center' + (duo ? ' duo' : '')}>
          <div className={'challenge-card' + (revealed && cmdr ? ' shown' : '')} onClick={() => revealed && cmdr && setZoom(cmdr)}
            role="button" aria-label={cmdr ? `Magnify ${cmdr.name}` : undefined}>
            {cmdr && <CardImage card={cmdr} />}
            {stamps && cheat.cmdr && <div key={stamp} className="cheater-stamp">Cheater</div>}
          </div>
          {duo && (
            <div className={'challenge-card partner-card' + (partnerLanded ? ' shown' : '')} onClick={() => partnerLanded && setZoom(partner)}
              role="button" aria-label={`Magnify ${partner!.name}`}>
              <CardImage card={partner!} />
              {stamps && cheat.partner && <div key={stamp} className="cheater-stamp">Cheater</div>}
            </div>
          )}
        </div>
        <button className="wheel-btn both" disabled={busy || !!looking} onClick={() => rerollCommander(true)} aria-label="Spin both wheels" title="Reroll the commander and the theme">
          <Icon name="dice" size={18} />Both
        </button>
      </div>
      {/* Full width under the wheels, so long names wrap here instead of squeezing between the wheels. */}
      <div className={'challenge-prompt' + (!spinning && cmdr ? ' shown' : '')} aria-live="polite">
        {cmdr && <>Build <b>{cmdr.name}</b>{duo && <> + <b>{partner!.name}</b></>} around <b className="accent">{theme}</b></>}
      </div>
      {zoom && <CardZoom card={zoom} onClose={() => setZoom(undefined)} />}
      {err && <div className="error">{err}</div>}
      <div className="row" style={{ alignItems: 'center' }}>
        <button className="btn wide" disabled={!cmdr || spinning} onClick={accept}>Accept Challenge</button>
      </div>
      <ChallengeKeyHint partner={duo} />
    </div>
  );
}

/** Desktop-only key hints (hidden on phones by the .key-hint CSS), in screen order. */
export function ChallengeKeyHint({ partner }: { partner?: boolean }) {
  return (
    <div className="key-hint" aria-hidden>
      <span><kbd>←</kbd> Commander</span>
      {partner && <span><kbd>↑</kbd> Partner</span>}
      <span><kbd>↓</kbd> <kbd>Space</kbd> Both</span>
      <span><kbd>→</kbd> Theme</span>
      <span><kbd>Enter</kbd> Accept</span>
    </div>
  );
}
