import type { Color } from '../data/types';
import { overSize, picksColor } from '../engine/rulebreaker';
import { RuleColor } from './RuleColor';
import { logStep } from '../engine/events';
import { LEVEL, useBack } from './back';
import { Pic } from './picture';
import { commanderQueryFor, isPauperCommander, looksPauper } from '../engine/pauper';
import { MoneyInput } from './MoneyInput';
import { LandTarget } from './LandTarget';
import { suggestedLands } from '../engine/stats';
import { useEffect, useMemo, useState } from 'react';
import { bracketHint, inferBracket } from '../engine/power';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { autocomplete, cached, pickerSearch, getCard, getCards, canBeCommander, partnerKind, search, norm } from '../data/cards';
import type { Card } from '../data/types';
import { goalVision } from '../engine/goal';
import { importVision } from '../engine/importThemes';
import { featureLabels } from '../engine/score';
import { importedCards, parseText, importUrl, isDeckLink, isUnfinishedImport, importedCount, SITE_INFO, type ParsedDeck } from '../engine/importExport';
import { CardImage } from './SwipeStack';
import { isProfileLink } from '../engine/profileImport';
import { ProfileImport } from './ProfileImport';
import { Icon } from './Icons';
import { PageBar } from './PageBar';
import { CardPic, useCards } from './IdeaTiles';
import { SWAP_PAIR } from '../config/ideaCards';
import { companionRule, companionBlock } from '../engine/companion';
import { deckName, NICKNAME_MAX } from '../engine/deckName';
import { popularCommanders } from '../data/popular';
import { ruleHides } from '../engine/rules';
import { leads, listsOf, pairs } from '../engine/lists';

/** Fallback checks on the device when the filtered commander search comes back empty. */
export const regularCommander = (c: Card) => c.legalCommander && canBeCommander(c);
export const pauperShape = (c: Card) => /Creature|Vehicle|Spacecraft/.test(c.typeLine.split(' // ')[0]) || /Background/.test(c.typeLine);

/** How many card images to show in a picker's results. Fewer, bigger results read better than a long name list. */
const PICK_RESULTS = 6;

/** Commanders on your lists that fit here, one tap away. With several lists, chips pick which one shows. */
function FromLists({ fits, onPick }: { fits: (c: Card) => boolean; onPick: (c: Card, listId: string) => void }) {
  const packages = useStore((s) => s.packages);
  const lists = useMemo(() => listsOf(packages), [packages]);
  const [db, setDb] = useState<Map<string, Card>>();
  const [on, setOn] = useState<string>();
  const [all, setAll] = useState(false);
  useEffect(() => {
    const names = lists.flatMap((l) => l.cards);
    if (!names.length) return;
    let live = true;
    void getCards(names).then((m) => { if (live) setDb(m); }).catch(() => undefined);
    return () => { live = false; };
  }, [lists]);
  if (!db) return null;
  const rows = lists.map((l) => ({ l, cards: l.cards.map((n) => db.get(norm(n))).filter((c): c is Card => !!c && fits(c)) })).filter((r) => r.cards.length).sort((a, b) => b.cards.length - a.cards.length);
  const cur = rows.find((r) => r.l.id === on) || rows[0];
  if (!cur) return null;
  const shown = all ? cur.cards : cur.cards.slice(0, PICK_RESULTS);
  return (
    <>
      <div className="muted small picker-popular">{rows.length > 1 ? 'From your lists' : `From ${cur.l.name}`}</div>
      {rows.length > 1 && (
        <div className="row wrap picker-lists">
          {rows.map(({ l, cards }) => <button key={l.id} className={'chip small' + (l.id === cur.l.id ? ' on' : '')} aria-pressed={l.id === cur.l.id} onClick={() => { setOn(l.id); setAll(false); }}>{l.name} {cards.length}</button>)}
        </div>
      )}
      <div className="pick-grid popular">
        {shown.map((c) => (
          <button key={c.name} className="pick-card" onClick={() => onPick(c, cur.l.id)} title={c.name}>
            <Pic src={c.images[0]} alt={c.name} loading="lazy" draggable={false} fallback={<span className="pick-fallback">{c.name}</span>} />
          </button>
        ))}
      </div>
      {cur.cards.length > shown.length && <button className="link small" onClick={() => setAll(true)}>Show All {cur.cards.length}</button>}
    </>
  );
}

export function CardPicker({ label, value, onPick, query, keep, popular, fromLists, near }: { label: string; value?: Card; onPick: (c?: Card, listId?: string) => void; query?: string; keep?: (c: Card) => boolean; popular?: boolean; /** Also offer cards from your lists that pass this. */ fromLists?: (c: Card) => boolean; /** Cards to offer first, like the legends already in the deck. */ near?: { label: string; cards: Card[] } }) {
  const [q, setQ] = useState('');
  // Before you type: a row of popular commanders to tap, for anyone who doesn't have a name in mind.
  const [pop, setPop] = useState<Card[]>([]);
  useEffect(() => {
    if (!popular) return setPop([]);
    let live = true;
    void popularCommanders().then((cs) => { if (live) setPop(cs.filter((c) => !ruleHides(c))); });
    return () => { live = false; };
  }, [popular]);
  const [hits, setHits] = useState<string[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  // What the results below belong to, so "No Commanders Found" never shows for text still being looked up.
  const [status, setStatus] = useState<{ for: string; state: 'loading' | 'done' | 'offline' }>({ for: '', state: 'done' });
  const typed = q.trim();
  useEffect(() => {
    if (typed.length < 2) { setHits([]); setCards([]); setStatus({ for: '', state: 'done' }); return; }
    let live = true; // a slower answer for older text never replaces a newer one
    setStatus({ for: typed, state: 'loading' });
    const t = setTimeout(async () => {
      try {
        if (query) {
          const res = await pickerSearch(typed, query, keep, PICK_RESULTS);
          if (!live) return;
          setCards(res.cards);
          setStatus({ for: typed, state: res.ok || res.cards.length ? 'done' : 'offline' });
        } else {
          const names = await autocomplete(typed);
          if (!live) return;
          setHits(names);
          setStatus({ for: typed, state: 'done' });
        }
      } catch {
        if (live) setStatus({ for: typed, state: 'offline' });
      }
    }, 220);
    return () => { live = false; clearTimeout(t); };
  }, [typed, query]); // eslint-disable-line react-hooks/exhaustive-deps
  const settled = status.for === typed && status.state !== 'loading';
  const found = query ? cards.length : hits.length;
  const noun = /commander|partner|background|doctor|companion/i.test(label) ? 'Commanders' : 'Cards';
  const pick = (c: Card, listId?: string) => { onPick(c, listId); setQ(''); setHits([]); setCards([]); };
  if (value) {
    return (
      <div className="picked">
        <CardImage card={value} className="thumb" zoom />
        <div><div className="muted small">{label}</div><b>{value.name}</b></div>
        <button className="link" onClick={() => onPick(undefined)}>Change</button>
      </div>
    );
  }
  return (
    <div className="field">
      <span>{label}</span>
      <input className="input" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)}
        autoCapitalize="off" autoCorrect="off" spellCheck={false} autoComplete="off" enterKeyHint="search" />
      {typed.length >= 2 && !settled && found === 0 && <div className="muted small picker-note" role="status"><span className="picker-dot" aria-hidden /> Searching…</div>}
      {typed.length >= 2 && settled && found === 0 && (
        <div className="muted small picker-note" role="status">
          {status.state === 'offline' ? "Couldn't reach the card database. Check your connection and try again." : `No ${noun} Found. Try part of the name.`}
        </div>
      )}
      {query && typed.length >= 2 && cards.length > 0 && (
        <div className="pick-grid">
          {cards.map((c) => (
            <button key={c.name} className="pick-card" onClick={() => pick(c)} title={c.name}>
              <Pic src={c.images[0]} alt={c.name} loading="lazy" draggable={false} fallback={<span className="pick-fallback">{c.name}</span>} />
            </button>
          ))}
        </div>
      )}
      {!!near?.cards.length && typed.length < 2 && (
        <>
          <div className="muted small picker-popular">{near.label}</div>
          <div className="pick-grid popular">
            {near.cards.map((c) => (
              <button key={c.name} className="pick-card" onClick={() => pick(c)} title={c.name}>
                <Pic src={c.images[0]} alt={c.name} loading="lazy" draggable={false} fallback={<span className="pick-fallback">{c.name}</span>} />
              </button>
            ))}
          </div>
        </>
      )}
      {fromLists && typed.length < 2 && <FromLists fits={fromLists} onPick={pick} />}
      {popular && typed.length < 2 && pop.length > 0 && (
        <>
          <div className="muted small picker-popular">Popular This Week</div>
          <div className="pick-grid popular">
            {pop.map((c) => (
              <button key={c.name} className="pick-card" onClick={() => pick(c)} title={c.name}>
                <Pic src={c.images[0]} alt={c.name} loading="lazy" draggable={false} fallback={<span className="pick-fallback">{c.name}</span>} />
              </button>
            ))}
          </div>
        </>
      )}
      {!query && hits.length > 0 && (
        <ul className="list">
          {hits.slice(0, 8).map((h) => (
            <li key={h} onClick={async () => { const c = await getCard(h); if (c) pick(c); }}>{h}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The second commander, when the first one allows one: a one-tap add for "Partner with X", else a search. */
export function PartnerPicker({ first, value, onPick, pauper, fromLists, near }: { first: Card; value?: Card; onPick: (c?: Card) => void; pauper: boolean; fromLists: boolean; near?: { label: string; cards: Card[] } }) {
  const pk = partnerKind(first);
  if (!pk) return null;
  if (pk.name && !value) return <button className="btn ghost wide" onClick={async () => { const c = await getCard(pk.name!); if (c) onPick(c); }}>+ Add Partner: {pk.name}</button>;
  // Pauper Commander: the second commander has to be a PDH commander too.
  return <CardPicker label={value ? 'Partner' : pk.label + ' (optional)'} value={value} onPick={(c) => onPick(c)} near={near}
    query={pauper ? `${pk.query} ${commanderQueryFor(true)}` : pk.query} fromLists={fromLists && !pauper ? (c) => pairs(first, c) : undefined} />;
}

/** Companion quick-pick: only companions that fit the commanders' colors and whose rule the commanders don't break. */
function CompanionPicker({ commanders, value, onPick }: { commanders: Card[]; value?: Card; onPick: (c?: Card) => void }) {
  const [options, setOptions] = useState<Card[] | null>(null);
  const ids = [...new Set(commanders.flatMap((c) => c.identity))].join('').toLowerCase() || 'c';
  const key = commanders.map((c) => c.name).join('|');
  useEffect(() => {
    if (!commanders.length) return setOptions([]);
    let live = true;
    setOptions(null);
    search(`keyword:companion id<=${ids}`, 1, 'edhrec').then((res) => {
      if (!live) return;
      // Yorion needs 20 extra cards, which Commander doesn't allow.
      setOptions(res.filter((co) => co.name !== 'Yorion, Sky Nomad' && !ruleHides(co) && commanders.every((c) => !companionBlock(c, co.name))));
    });
    return () => { live = false; };
  }, [key, ids]); // eslint-disable-line react-hooks/exhaustive-deps
  if (value) {
    return (
      <div className="picked">
        <CardImage card={value} className="thumb" zoom />
        <div><div className="muted small">Companion</div><b>{value.name}</b></div>
        <button className="link" onClick={() => onPick(undefined)}>Change</button>
      </div>
    );
  }
  return (
    <div className="field">
      <span>Companion (optional)</span>
      {!commanders.length ? <div className="muted small">Pick a commander first.</div>
        : options === null ? <div className="muted small">Finding companions that fit…</div>
        : options.length === 0 ? <div className="muted small">No companion works with {commanders.map((c) => c.name).join(' and ')}.</div>
        : (
          <div className="pick-grid">
            {options.map((c) => (
              <button key={c.name} className="pick-card" onClick={() => onPick(c)} title={`${c.name}: ${companionRule(c.name)?.rule || ''}`}>
                <Pic src={c.images[0]} alt={c.name} loading="lazy" draggable={false} fallback={<span className="pick-fallback">{c.name}</span>} />
              </button>
            ))}
          </div>
        )}
    </div>
  );
}

export function DeckImport({ onParsed, onProfile }: { onParsed: (d: ParsedDeck) => void; onProfile?: (input: string) => void }) {
  const proxy = useStore((s) => s.settings.corsProxy || tuning.network.corsProxy);
  const site = useStore((s) => s.settings.deckSite ?? 'moxfield');
  const [link, setLink] = useState('');
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [pasting, setPasting] = useState(false);
  useCards([SWAP_PAIR.out, SWAP_PAIR.in]);
  const done = (res: ParsedDeck | { error: string }) => {
    if ('error' in res) return setErr(res.error);
    if (!res.cards.length) return setErr("Couldn't find any cards in that.");
    onParsed(res);
  };
  const goLink = async () => {
    setErr('');
    const t = link.trim();
    if (!t) return;
    if (onProfile && isProfileLink(t)) return onProfile(t);
    if (!isDeckLink(t)) return setErr(`That doesn't look like a deck link. Try a ${SITE_INFO[site].label} link or paste the list instead.`);
    setBusy(true);
    const res = await importUrl(t, proxy);
    setBusy(false);
    if ('error' in res) setPasting(true); // the way around a site that's down, already open
    done(res);
  };
  const goText = () => {
    setErr('');
    const t = text.trim();
    if (!t) return;
    if (onProfile && /^\S+$/.test(t) && isProfileLink(t)) return onProfile(t);
    if (/^https?:\/\//.test(t) && isDeckLink(t)) { setLink(t); setText(''); return void importUrl(t, proxy).then(done); }
    done(parseText(t));
  };
  return (
    <div className="bring">
      {onProfile && <>
      <h2 className="screen-lead">Bring a deck you already have</h2>
      <p className="muted screen-sub">Cut it down to 100, swap in better cards or fill the empty slots.</p>
      <div className="panel bring-pair" aria-hidden>
        <figure><CardPic card={cached(SWAP_PAIR.out)} /><figcaption>Out</figcaption></figure>
        <Icon name="arrow" size={26} />
        <figure className="in"><CardPic card={cached(SWAP_PAIR.in)} /><figcaption>In</figcaption></figure>
      </div>
      </>}
      <div className="panel">
        <b>Deck Link</b>
        <input className="input" inputMode="url" aria-label="Deck link" placeholder="Moxfield or Archidekt link" value={link}
          onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && goLink()} />
        <button className="btn wide" disabled={busy || !link.trim()} onClick={goLink}>{busy ? 'Importing…' : 'Import'}</button>
      {!proxy && site === 'moxfield' && <span className="muted small">Moxfield links need a proxy (Profile &gt; Advanced).</span>}
      {err && <div className="error" role="alert">{err}</div>}
      </div>
      <div className="panel">
        <button className="fav folder-row" aria-expanded={pasting} onClick={() => setPasting(!pasting)}><b>Paste a List</b><span className={'muted bring-chev' + (pasting ? ' open' : '')}><Icon name="chevron" size={16} /></span></button>
        {pasting && <>
          <textarea className="input" rows={6} autoFocus aria-label="Deck list" placeholder={'1 Sol Ring\n1 Arcane Signet\n…'} value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn wide" disabled={busy || !text.trim()} onClick={goText}>Import List</button>
        </>}
        {onProfile && <button className="fav folder-row" onClick={() => onProfile('')}><b>Import a Whole Profile</b><span className="muted"><Icon name="chevron" size={16} /></span></button>}
      </div>
    </div>
  );
}

/** New deck (build) or import an existing deck (upgrade). */
/** Where New Deck starts when you come from a shared deck: its commanders, or its whole list. */
/** `list`: the commander came off this list, so its other cards can come along. `home`: tapped on Home. */
export type NewDeckPreset = { commanders: string[]; list?: string; home?: boolean } | { imported: ParsedDeck; fork?: { id: string; by?: string } };

export function NewDeck({ mode, onDone, onCancel, preset }: { mode: 'build' | 'upgrade'; onDone: (id: string, over: boolean) => void; onCancel: () => void; preset?: NewDeckPreset }) {
  const { createDeck, openDeck, updateDeck } = useStore();
  const [cmdr, setCmdr] = useState<Card | undefined>(() => (preset && 'commanders' in preset && preset.home ? cached(preset.commanders[0]) : undefined));
  const [second, setSecond] = useState<Card>();
  const [companion, setCompanion] = useState<Card>();
  const [showCompanion, setShowCompanion] = useState(false);
  const [bracket, setBracket] = useState(3);
  const [pauper, setPauper] = useState(false);
  const [pauperOk, setPauperOk] = useState<boolean | null>(null); // is the picked commander allowed in Pauper Commander?
  const [budgetCard, setBudgetCard] = useState<number>();
  const [budgetDeck, setBudgetDeck] = useState<number>();
  const [lands, setLands] = useState<number>(); // land target you picked; unset = suggested
  const [ruleColor, setRuleColor] = useState<Color>(); // Tolabow's extra color
  const [skipCmdr, setSkipCmdr] = useState(false);
  const [combo, setCombo] = useState<'off' | 'flag' | 'seek'>(tuning.combos.default);
  const [imported, setImported] = useState<ParsedDeck | null>(null);
  const [err, setErr] = useState('');
  const [starting, setStarting] = useState(false);
  const [profile, setProfile] = useState<string | null>(null);
  const [nick, setNick] = useState('');
  const [listId, setListId] = useState(preset && 'commanders' in preset ? preset.list : undefined);
  // An imported list under 100 cards is a deck to finish: build mode (the swipe feed). A full one is an Upgrade deck.
  const finishing = mode === 'upgrade' && !!imported && isUnfinishedImport(imported);
  const deckMode = finishing ? 'build' : mode;
  const cutting = !!imported && overSize({ commanders: cmdr ? [cmdr.name] : [] }, importedCount(imported)) > 0;
  // Scryfall's is:paupercommander knows who's allowed (uncommon creatures, Vehicles, Spacecraft, Backgrounds).
  useEffect(() => {
    setPauperOk(null);
    if (!pauper || !cmdr) return;
    let live = true;
    const names = [cmdr, second].filter((c): c is Card => !!c);
    Promise.all(names.map((c) => isPauperCommander(c.name))).then((ok) => { if (live) setPauperOk(ok.every(Boolean)); });
    return () => { live = false; };
  }, [pauper, cmdr?.name, second?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  // Coming from a shared deck: fill in its commanders, or read its whole list like an import.
  useEffect(() => {
    if (!preset) return;
    if ('imported' in preset) { void onImported(preset.imported); return; }
    let live = true;
    void getCards(preset.commanders).then((db) => {
      if (!live) return;
      const [c1, c2] = preset.commanders.map((n) => db.get(norm(n)));
      if (c1) setCmdr(c1);
      if (c1 && c2) setSecond(c2);
    });
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onImported = async (d: ParsedDeck) => {
    const unfinished = isUnfinishedImport(d);
    setStarting(true);
    setImported(d);
    const db = await getCards([...d.commanders, ...(d.companion ? [d.companion] : []), ...d.cards.map((c) => c.name)]);
    const c1 = d.commanders[0] ? db.get(norm(d.commanders[0])) : undefined;
    const c2 = d.commanders[1] ? db.get(norm(d.commanders[1])) : undefined;
    const comp = d.companion ? db.get(norm(d.companion)) : undefined;
    if (c1) setCmdr(c1);
    else {
      // No commander marked: lists usually open with it, so offer the first card when it can lead. You still confirm it.
      const first = d.cards[0]?.qty === 1 ? db.get(norm(d.cards[0].name)) : undefined;
      if (first && canBeCommander(first)) setCmdr(first);
    }
    if (c2) setSecond(c2);
    if (comp) { setCompanion(comp); setShowCompanion(true); }
    // The list already decides Pauper Commander: every card printed at common reads as PDH.
    const listed = d.cards.filter((c) => !d.commanders.includes(c.name) && c.name !== d.companion);
    const found = listed.map((c) => db.get(norm(c.name))).filter((c): c is Card => !!c);
    let pdh = looksPauper(found, listed.length);
    // A rare/mythic commander over a list of commons is just a cheap deck, not PDH.
    if (pdh && c1) pdh = (await Promise.all([c1, c2].filter((c): c is Card => !!c).map((c) => isPauperCommander(c.name)))).every((ok) => ok !== false);
    setPauper(pdh);
    // The list decides everything (Matt 2026-12-17): with a commander we can read, go straight in.
    // Under 100 cards = finish it on the swipe feed; over 100 = cut it down (see create); exactly 100 = Upgrade.
    // The commander, bracket, combos and budget stay editable on the deck's Overview and its Deck Settings.
    const b = inferBracket(found);
    setBracket(b);
    if (c1 && (pdh || canBeCommander(c1)) && (!d.commanders[1] || c2)) return void start({ imp: d, cmdr: c1, second: c2, companion: comp, bracket: b, pdh, deckMode: unfinished ? 'build' : 'upgrade' });
    setStarting(false);
  };

  /** `o`: start right after an import, before the picks above have landed in state. */
  const start = async (o?: { imp: ParsedDeck; cmdr: Card; second?: Card; companion?: Card; bracket: number; pdh: boolean; deckMode: 'build' | 'upgrade' }) => {
    return create(o ? { imported: o.imp, cmdr: o.cmdr, second: o.second, companion: o.companion, bracket: o.bracket, deckMode: o.deckMode, pauper: o.pdh }
      : { imported, cmdr, second, companion, bracket, deckMode, pauper });
  };

  const create = async ({ imported, cmdr, second, companion, bracket, deckMode: asked, pauper }: { imported: ParsedDeck | null; cmdr?: Card; second?: Card; companion?: Card; bracket: number; deckMode: 'build' | 'upgrade'; pauper: boolean }) => {
    if (!cmdr) return setErr('Pick a commander first.');
    if (pauper) {
      const ok = pauperOk ?? (await Promise.all([cmdr, second].filter((c): c is Card => !!c).map((c) => isPauperCommander(c.name)))).every(Boolean);
      if (!ok) return setErr(`${[cmdr, second].filter(Boolean).map((c) => c!.name).join(' and ')} can't lead a Pauper Commander deck. Pick a creature printed at uncommon.`);
    } else if (!canBeCommander(cmdr)) return setErr(`${cmdr.name} can't be a commander.`);
    const commanders = [cmdr.name, ...(second ? [second.name] : [])];
    const skip = new Set([...commanders, companion?.name].filter(Boolean).map((n) => norm(n!)));
    const cards = imported ? importedCards(imported, (n) => skip.has(norm(n))) : [];
    // Over 100: straight to swiping its own cards down to 100 (Matt 2027-01-01), as a deck being built.
    const over = !!imported && overSize({ commanders }, commanders.length + cards.reduce((n, c) => n + (c.board === 'main' ? c.qty : 0), 0)) > 0;
    const deckMode = over ? 'build' : asked;
    const created = createDeck({
      name: deckName(nick || (imported?.name && imported.name !== 'Imported deck' && mode === 'upgrade' ? imported.name : ''), commanders),
      commanders, companion: companion?.name, bracket, format: pauper ? 'pauper' : undefined, mode: deckMode, comboMode: combo, upgradeGoal: deckMode === 'upgrade' ? 'best' : undefined,
      budgetCard, budgetDeck, budgetSkipCommander: (budgetDeck && skipCmdr) || undefined, landTarget: lands, ruleColor, importedFrom: imported?.source,
      forkedFrom: preset && 'imported' in preset && imported === preset.imported ? preset.fork : undefined,
      fromList: deckMode === 'build' && !imported && !pauper ? listId : undefined,
      cards,
    });
    if (over) updateDeck({ halfwayCheck: true }); // the list is already past halfway
    // An imported deck's own cards say what it's about, so they set the theme chips (and steer Best Swaps).
    const read = imported ? importVision(created) : undefined;
    if (read) updateDeck({ vision: read.vision, importRead: read.on });
    onDone(created.id, over);
    await openDeck();
  };

  useEffect(() => { if (mode === 'build') { logStep('new'); if (preset && 'home' in preset && preset.home) logStep('commander'); } }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
  useBack(profile !== null, () => setProfile(null), LEVEL.step);
  if (profile !== null) return <div className="pad setup"><ProfileImport initial={profile} onBack={() => setProfile(null)} onDone={onCancel} /></div>;

  return (
    <div className="pad setup">
      <PageBar title={mode === 'build' ? 'New Deck' : 'Bring a Deck'} onBack={onCancel} />
      {mode === 'upgrade' && !imported && <DeckImport onParsed={onImported} onProfile={setProfile} />}
      {mode === 'upgrade' && imported && <p className="muted small">{starting ? 'Reading your deck…' : `Imported ${importedCount(imported)} cards from “${imported.name}”.${pauper ? ' Pauper Commander deck.' : ''}`}</p>}
      {(mode === 'build' || imported) && !starting && (
        <>
          <CardPicker label="Commander" value={cmdr} onPick={(c, l) => { if (mode === 'build') logStep('commander'); setErr(''); setCmdr(c); setSecond(undefined); setRuleColor(undefined); setListId(l); }} fromLists={mode === 'build' && !pauper && !imported ? leads : undefined} query={commanderQueryFor(pauper)} keep={pauper ? pauperShape : regularCommander} popular={mode === 'build' && !pauper && !imported} />
          {pauper && cmdr && pauperOk === false && <div className="error">{cmdr.name}{second ? ` or ${second.name}` : ''} can't lead a Pauper Commander deck. Pick a creature printed at uncommon.</div>}
          {cmdr && <PartnerPicker first={cmdr} value={second} onPick={(c) => { setErr(''); setSecond(c); }} pauper={pauper} fromLists={mode === 'build'} />}
          {cmdr && picksColor({ commanders: [cmdr.name] }) && <><h5>Extra Color for Instants and Sorceries</h5><RuleColor own={cmdr.identity} value={ruleColor} onChange={setRuleColor} /></>}
          {cmdr && (
            <label className="field">Nickname (optional)
              <input className="input" value={nick} maxLength={NICKNAME_MAX} onChange={(e) => setNick(e.target.value)}
                placeholder={mode === 'upgrade' && imported?.name && imported.name !== 'Imported deck' ? imported.name : [cmdr, second].filter(Boolean).map((c) => c!.name).join(' + ')} />
            </label>
          )}
          {!pauper && (
            <>
              <h5>Bracket</h5>
              <div className="chips">
                {[1, 2, 3, 4, 5].map((b) => (
                  <button key={b} className={'chip' + (bracket === b ? ' on' : '')} onClick={() => setBracket(b)}>{b}</button>
                ))}
                <span className="muted small">{tuning.brackets[bracket].label}</span>
              </div>
              <div className="muted small">{bracketHint(bracket)}</div>
            </>
          )}
          {imported ? (
            // An import already decides Pauper and its companion; combos and budget live on Overview.
            companion ? <CompanionPicker commanders={[cmdr, second].filter((c): c is Card => !!c)} value={companion} onPick={setCompanion} /> : null
          ) : (
          <details className="advanced" open={companion || pauper ? true : undefined}>
            <summary>Advanced Options</summary>
            <label className="toggle small pauper-toggle"><input type="checkbox" checked={pauper} onChange={(e) => { setPauper(e.target.checked); setErr(''); if (e.target.checked) setCompanion(undefined); }} />Pauper Commander</label>
            <div className="muted small">{pauper
              ? 'Uncommon creature commander, commons in the 99.'
              : 'Uncommon commander, every other card a common.'}</div>
            {!pauper && <div className="companion-slot">
              {showCompanion
                ? <CompanionPicker commanders={[cmdr, second].filter((c): c is Card => !!c)} value={companion} onPick={setCompanion} />
                : <button className="link small" onClick={() => setShowCompanion(true)}>+ Add a Companion (optional)</button>}
              {companion && companionRule(companion.name) && (
                <div className="muted small">Only shows cards that fit: {companionRule(companion.name)!.rule.toLowerCase()}.
                  {[cmdr, second].filter((c): c is Card => !!c).map((c) => companionBlock(c, companion.name) && ` ${c.name} breaks this rule.`)}</div>
              )}
            </div>}
            <h5>Land Target</h5>
            <LandTarget value={lands} suggested={suggestedLands()} onChange={setLands} />
            <h5>Infinite Combos (2-3 Cards)</h5>
            <ComboChips value={combo} onChange={setCombo} />
          <div className="row">
            <MoneyInput label="Max per Card" value={budgetCard} onChange={setBudgetCard} />
            <MoneyInput label="Max Deck" value={budgetDeck} onChange={setBudgetDeck} />
          </div>
          {budgetDeck && <label className="toggle small"><input type="checkbox" checked={skipCmdr} onChange={(e) => setSkipCmdr(e.target.checked)} />Commander Doesn't Count Toward the Budget</label>}
          </details>
          )}
          {err && <div className="error">{err}</div>}
          <button className="btn wide" onClick={() => start()}>{mode === 'build' ? 'Next' : finishing ? 'Start Swiping' : cutting ? 'Start Cutting' : 'Start Upgrading'}</button>
        </>
      )}
    </div>
  );
}

export const COMBO_LABELS = { off: 'Off', flag: 'Flag', seek: 'Seek' } as const;
const COMBO_HELP = {
  off: 'Cards that finish a combo with your deck get pushed way down.',
  flag: 'Cards that finish a combo with your deck get an ∞ badge.',
  seek: 'Cards that finish a combo with your deck get boosted.',
};
export function ComboChips({ value, onChange }: { value: 'off' | 'flag' | 'seek'; onChange: (v: 'off' | 'flag' | 'seek') => void }) {
  return (
    <>
      <div className="chips">
        {(['off', 'flag', 'seek'] as const).map((m) => (
          <button key={m} className={'chip' + (value === m ? ' on' : '')} onClick={() => onChange(m)}>{COMBO_LABELS[m]}</button>
        ))}
      </div>
      <div className="muted small">{COMBO_HELP[value]}</div>
    </>
  );
}

/** Free-text upgrade goal ("Something else"), saved as the deck's goal so it steers like one. */
export function UpgradeGoalText() {
  const deck = useStore((s) => s.decks.find((d) => d.id === s.currentDeckId));
  const { updateDeck, poolCards } = useStore();
  const [text, setText] = useState(deck?.vision?.goal || '');
  if (!deck) return null;
  const save = () => {
    const v = deck.vision || { picks: [], features: [] };
    updateDeck({ vision: { ...v, ...goalVision(text, poolCards, deck.commanders) } });
  };
  return (
    <div className="pad tight">
      <input className="input" placeholder="What should change? e.g. more removal, lean into sacrifice" value={text}
        onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      {(deck.vision?.goalFeatures?.length || 0) > 0 && <div className="muted small">Looking for: {featureLabels(deck.vision!.goalFeatures!).join(', ')}</div>}
    </div>
  );
}
