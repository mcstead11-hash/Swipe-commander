import { isPauper } from '../engine/pauper';
import { BudgetTracker } from './Budget';
import { money } from '../engine/budget';
import { guidedOn } from '../engine/checks';
import { useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { deckNotes, bracketStatus, suggestedLands } from '../engine/stats';
import { SITE_INFO } from '../engine/importExport';
import { useCopyDeck } from './CopyExport';
import { cached } from '../data/cards';
import { useStats } from './hooks';
import { VisionSummary } from './Direction';
import { ComboSheet } from './ComboSheet';
import { lazyNamed, Lazy } from './lazy';
import { Icon } from './Icons';
import { settingsLine } from './DeckSettings';
import { HistorySheet } from './History';
import { ForThisDeck } from './Returns';

const FinishSheet = lazyNamed(() => import('./Finish'), 'FinishSheet');
const ShareSheet = lazyNamed(() => import('./Share'), 'ShareSheet');
import { relevantCombos } from '../engine/combos';
import { BracketWhyBody } from './BracketWhy';
import { bracketWhy, taggedBracket } from '../engine/bracketWhy';
import { CommanderRow, OffColorBox } from './ChangeCommander';

/** Notes shown before Show More: the page should read at a glance. */
const NOTES = 3;

export function OverviewView({ onSettings, onEditVision, onOpenStats, onReveal, onCut }: { onSettings: () => void; onEditVision: () => void; onOpenStats: () => void; onReveal?: () => void; onCut: () => void }) {
  const { deck, stats } = useStats();
  const { baseline, combos, identity, settings } = useStore();
  const [comboAt, setComboAt] = useState<number>(); // which in-deck combo's readout is open
  const site = settings.deckSite ?? 'moxfield';
  const { copy, copied, hasMaybe, hasSide } = useCopyDeck();
  const [finishing, setFinishing] = useState(false);
  const [why, setWhy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [history, setHistory] = useState(false);
  const [allNotes, setAllNotes] = useState(false);
  if (!deck || !stats) return null;
  const notes = guidedOn(settings) ? deckNotes(stats, baseline, identity) : [];
  const status = bracketStatus(deck, stats, combos.included);
  const cmdrMv = deck.commanders.map((n) => cached(n)?.mv ?? 0);

  const openSite = async () => { await copy('site'); window.open(SITE_INFO[site].open, '_blank'); };

  return (
    <div className="pad">
      <div className="overview-top">
        <div><b>{stats.size}</b><span className="muted">/100 cards</span></div>
        {deck.budgetDeck
          ? <div><b className={stats.price > deck.budgetDeck ? 'over-budget' : undefined}>{money(Math.abs(deck.budgetDeck - stats.price), undefined, 0)}</b><span className="muted">{stats.price > deck.budgetDeck ? ' over budget' : ' left'}</span></div>
          : <div><b>{money(stats.price, undefined, 0)}</b><span className="muted"> total</span></div>}
        <div><b>{stats.avgMv.toFixed(2)}</b><span className="muted"> avg MV</span></div>
        <div><b>{cmdrMv.join(' + ')}</b><span className="muted"> commander MV</span></div>
      </div>
      <CommanderRow key={`cmdr-${deck.id}`} deck={deck} />
      <OffColorBox deck={deck} />
      <button className="hm-browse ds-row" onClick={onSettings}>
        <Icon name="view" size={18} /><span>Deck Settings<small className="muted">{settingsLine(deck, suggestedLands(stats))}</small></span><Icon name="chevron" size={16} />
      </button>
      {deck.mode === 'build' && stats.size >= tuning.finish.promptFrom && stats.size < 100 && (
        <button className="finish-banner" onClick={() => setFinishing(true)}>✨ Finish My Deck</button>
      )}
      {onReveal && stats.size === 100 && (
        <button className="finish-banner" onClick={onReveal}>✨ See Your Deck Reveal</button>
      )}
      {finishing && <Lazy quiet><FinishSheet onClose={() => setFinishing(false)} /></Lazy>}

      <ForThisDeck deck={deck} stats={stats} onCut={onCut} />

      {deck.budgetDeck ? <BudgetTracker deck={deck} stats={stats} /> : null}

      <VisionSummary onEdit={onEditVision} />

      {notes.length > 0 && (
        <>
          <ul className="notes">{(allNotes ? notes : notes.slice(0, NOTES)).map((n) => <li key={n}>{n}</li>)}</ul>
          {!allNotes && notes.length > NOTES && <button className="link small notes-more" onClick={() => setAllNotes(true)}>Show {notes.length - NOTES} More</button>}
        </>
      )}

      {isPauper(deck) ? (
        <>
          <h5>Pauper Commander</h5>
          <div className="muted small">Uncommon commander, commons in the 99. Anything else gets flagged.</div>
        </>
      ) : (
        <>
        <h5>Bracket</h5>
        <div className={'bracket-status ' + (status.within ? 'ok' : 'over')}>
          {status.within ? `Within bracket ${deck.bracket}.` : `Above bracket ${deck.bracket}: ${status.problems.join('; ')}. Flags are off.`}
          <button className="link small bwhy-toggle" onClick={() => setWhy(!why)} aria-expanded={why}>Why Bracket {taggedBracket(deck.bracket, bracketWhy(deck, stats, combos.included).cards, stats.size)}? {why ? '▴' : '▾'}</button>
        </div>
        {why && <div className="bwhy-inline"><BracketWhyBody deck={deck} stats={stats} /></div>}
        </>
      )}

      <button className="btn ghost wide" onClick={onOpenStats}>See Full Stats</button>

      {relevantCombos(combos.included).length > 0 && (
        <>
          <h5>Infinite Combos</h5>
          <ul className="notes">{relevantCombos(combos.included).slice(0, 8).map((c, i) => (
            <li key={i}><button className="link combo-row" onClick={() => setComboAt(i)}>{c.cards.join(' + ')}{c.produces[0] ? `: ${c.produces[0]}` : ''} ›</button></li>
          ))}</ul>
          {comboAt !== undefined && (
            <ComboSheet combos={relevantCombos(combos.included).slice(comboAt, comboAt + 1)} onClose={() => setComboAt(undefined)}
              have={new Set([...deck.commanders, ...deck.cards.filter((c) => c.board === 'main').map((c) => c.name)])} />
          )}
        </>
      )}

      <h5>Share & Export</h5>
      <div className="row wrap">
        <button className="btn" onClick={() => setSharing(true)}>🔗 Share Deck</button>
        <button className="btn ghost" onClick={openSite}>{copied === 'site' ? 'Copied' : `Open in ${SITE_INFO[site].label}`}</button>
        <button className="btn ghost" onClick={() => copy('plain')}>{copied === 'plain' ? 'Copied' : 'Copy for Cockatrice / Text'}</button>
        {hasMaybe && <button className="btn ghost" onClick={() => copy('maybe')}>{copied === 'maybe' ? 'Copied' : 'Copy Maybe Pile'}</button>}
        {hasSide && <button className="btn ghost" onClick={() => copy('side')}>{copied === 'side' ? 'Copied' : 'Copy Sideboard'}</button>}
      </div>
      <p className="muted small">Share makes a link and an image. Open copies the list and opens {SITE_INFO[site].label}.</p>
      {sharing && <Lazy quiet><ShareSheet deck={deck} stats={stats} onClose={() => setSharing(false)} /></Lazy>}

      <h5>History</h5>
      <button className="btn ghost wide" onClick={() => setHistory(true)}>Version History{deck.versions?.length ? ` (${deck.versions.length})` : ''}</button>
      {history && <HistorySheet deck={deck} onClose={() => setHistory(false)} />}
    </div>
  );
}
