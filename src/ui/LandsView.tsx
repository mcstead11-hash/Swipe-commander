import type { Color } from '../data/types';
import { anyBasics, basicColors } from '../engine/rulebreaker';
import { useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { landTarget, suggestedLands, fmt } from '../engine/stats';
import { LandTarget } from './LandTarget';
import { ManaSymbol } from './Mana';
import { useStats, useFeed } from './hooks';
import { BudgetTracker } from './Budget';
import { priceTag } from '../engine/budget';
import { KeyHint, SwipeStack, swipeVia } from './SwipeStack';
import { Sheet, CardDetails } from './Sheets';
import { DeckCardSheet } from './DeckCardSheet';
import { FinishOffer } from './FinishOffer';
import { Cap } from './Cap';
import { Guide } from './Guide';
import { Icon } from './Icons';
import { cached, isBasic } from '../data/cards';
import { CardList } from './CardList';
import { deckBasicNeeds, type NeedGroup } from '../engine/basicNeeds';
import { autoFillBasics } from '../engine/basicFill';

const BASICS: Record<string, string> = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };

export function LandsView({ note, onBack, onHideNote }: { note?: boolean; onBack?: () => void; onHideNote?: () => void } = {}) {
  const { deck, stats } = useStats();
  const { identity, swipe, undo, setQty, updateDeck } = useStore();
  const feed = useFeed({ kind: 'lands' });
  const [details, setDetails] = useState(false);
  const [editing, setEditing] = useState(false); // land target and basics
  const [showNeeds, setShowNeeds] = useState(false);
  const [needCard, setNeedCard] = useState<string | null>(null);
  // `stats` too: it refreshes when card data finishes loading.
  const needs = useMemo(() => (deck ? deckBasicNeeds(deck, identity) : null), [deck, stats, identity]);
  if (!deck || !stats || !needs) return null;
  const want = landTarget(stats);
  const ranked = feed.ranked.filter((s) => !isBasic(s.card.name));
  const cur = feed.current;
  // Rulebreaker decks (Valko Indorian) run basics for their off-color cards too, and may add any kind in the sheet.
  const colors = basicColors(deck, identity);
  const basics = colors.length ? colors.map((c) => BASICS[c]) : ['Wastes'];
  const rows: (Color | undefined)[] = !anyBasics(deck) ? (colors.length ? colors : [undefined])
    : [...colors, ...(Object.keys(BASICS) as Color[]).filter((c) => !colors.includes(c)), ...(identity.length ? [] : [undefined])];
  const qty = (n: string) => deck.cards.find((c) => c.name === n && c.board === 'main')?.qty || 0;

  const autoBasics = () => {
    const fill = autoFillBasics(basics, colors, stats, want, Object.fromEntries(basics.map((b) => [b, qty(b)])));
    for (const b of basics) if (fill[b] !== qty(b)) setQty(b, fill[b]);
  };

  const short = needs.any.short || colors.some((c) => needs.types[c]?.short);
  const needGroup = (title: string, g: NeedGroup, found: string, basicOnly?: string[]) => (
    <section key={title} className="need-group">
      <h5>{title} <span className={'small ' + (g.short ? 'short' : 'muted')}>{g.cards.length} card{g.cards.length === 1 ? '' : 's'} · {g.lands} {found} in deck</span></h5>
      <CardList cards={g.cards} onOpen={setNeedCard} tag={basicOnly && { names: basicOnly, label: 'Basic Only' }} />
    </section>
  );
  const openNeed = needCard ? cached(needCard) : undefined;

  const toGo = Math.max(0, Math.ceil(want - stats.lands - 1e-9));
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  // Same idea as the Swipe tab's one bar: the counts take a single row, everything you set is in the sheet behind it.
  return (
    <div className="lands">
      <Guide id="lands" />
      {note && toGo > 0 && (
        <div className="lands-nudge lands-arrived" role="status">
          <span>Land time! {toGo} to go.</span>
          {onBack && <button className="link" onClick={onBack}>Back to Spells</button>}
          {onHideNote && <button className="link muted" onClick={onHideNote} aria-label="Hide">✕</button>}
        </div>
      )}
      <button className={'land-bar' + (basics.length > 4 ? ' five' : '')} onClick={() => setEditing(true)} aria-haspopup="dialog"
        aria-label={`${fmt(stats.lands)} of ${want} lands. ${basics.map((b) => `${b} ${qty(b)}`).join(', ')}. Tap to change.`}>
        <span className="lb-count"><b>{fmt(stats.lands)}</b>/{want}<span className="lb-word"> lands</span></span>
        <span className="lb-basics">
          {basics.length < 4 && <span className="muted">Basics</span>}
          {basics.map((b, i) => <span key={b} className="lb-basic"><ManaSymbol s={colors[i] ?? 'C'} className="inline" />{qty(b)}</span>)}
        </span>
        <Icon name="down" size={16} />
      </button>
      <div className="swipe-view">
        <SwipeStack
          card={cur?.card}
          upcoming={ranked.filter((r) => r !== cur).slice(0, 3).map((r) => r.card)}
          price={cur && priceTag(cur.card, deck, stats)}
          onTap={() => setDetails(true)}
          onSwipe={(dir) => { if (cur) { swipe(cur.card.name, dir); onHideNote?.(); } }}
          onUndo={undo}
          overlay={<div className="empty-note">No more nonbasic lands to suggest.</div>}
        />
        <div className="swipe-buttons">
          <Cap label="Skip"><button className="round" onClick={() => swipeVia('left')} aria-label="Skip" disabled={!cur}>✕</button></Cap>
          <Cap label="Undo"><button className="round small" onClick={undo} aria-label="Undo">↺</button></Cap>
          <Cap label="Maybe"><button className="round small" onClick={() => swipeVia('up')} aria-label="Maybe" disabled={!cur}>?</button></Cap>
          <Cap label="Add"><button className="round yes" onClick={() => swipeVia('right')} aria-label="Add" disabled={!cur}>✓</button></Cap>
        </div>
        <KeyHint />
      </div>
      <FinishOffer paused={details || showNeeds || editing} />
      {editing && (
        <Sheet onClose={() => setEditing(false)} title="Your Lands">
          <LandTarget value={deck.landTarget} suggested={suggestedLands(stats)} onChange={(n) => updateDeck({ landTarget: n })} have={fmt(stats.lands)} />
          {stats.mdfcs > 0 && <div className="muted small">Includes {plural(stats.mdfcs, 'spell/land card', 'spell/land cards')}</div>}
          <div className="basics">
            {rows.map((c) => {
              const b = c ? BASICS[c] : 'Wastes';
              const need = c && needs.types[c];
              return (
                <div key={b} className="basic">
                  <ManaSymbol s={c ?? 'C'} className="inline" />
                  <div className="basic-name">
                    <span>{b}</span>
                    {c && <small className="muted">{plural(stats.pips[c], 'pip', 'pips')} · {fmt(stats.sources[c])} {stats.sources[c] === 1 ? 'source' : 'sources'}</small>}
                    {need && <small className={need.short ? 'short' : 'muted'}>{plural(need.cards.length, 'card needs', 'cards need')} it</small>}
                  </div>
                  <button onClick={() => setQty(b, qty(b) - 1)} disabled={!qty(b)} aria-label={`One fewer ${b}`}>−</button>
                  <b aria-live="polite">{qty(b)}</b>
                  <button onClick={() => setQty(b, qty(b) + 1)} aria-label={`One more ${b}`}>+</button>
                </div>
              );
            })}
          </div>
          <div className="land-actions">
            <button className="btn" onClick={autoBasics}>Auto-Fill Basics</button>
            {needs.total > 0 && (
              <button className={'btn ghost needs-basics' + (short ? ' short' : '')} onClick={() => setShowNeeds(true)}>
                {needs.total} Need{needs.total === 1 ? 's' : ''} Basics ›
              </button>
            )}
          </div>
          <BudgetTracker deck={deck} stats={stats} />
        </Sheet>
      )}
      {details && cur && <Sheet side onClose={() => setDetails(false)}><CardDetails card={cur.card} scored={cur} /></Sheet>}
      {showNeeds && needs.total > 0 && (
        <Sheet onClose={() => setShowNeeds(false)} title="Cards That Need Basics">
          {colors.some((c) => needs.types[c]) && <p className="muted small">Duals with the type, like Hallowed Fountain, work too, except for Basic Only cards.</p>}
          {colors.map((c) => needs.types[c] && needGroup(BASICS[c], needs.types[c]!, needs.types[c]!.lands === 1 ? 'land' : 'lands', needs.types[c]!.basicOnly))}
          {needs.any.cards.length > 0 && needGroup('Any Basic', needs.any, needs.any.lands === 1 ? 'basic' : 'basics')}
        </Sheet>
      )}
      <DeckCardSheet card={openNeed} onClose={() => setNeedCard(null)} />
    </div>
  );
}
