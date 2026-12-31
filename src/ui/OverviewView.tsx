import { useMemo, useState } from 'react';
import { FinishButton } from './FinishButton';
import { isPauper } from '../engine/pauper';
import { BudgetTracker } from './Budget';
import { guidedOn } from '../engine/checks';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import type { Card } from '../data/types';
import { deckNoteRows, bracketStatus } from '../engine/stats';
import { analyze } from '../engine/analytics';
import { SITE_INFO } from '../engine/importExport';
import { useCopyDeck } from './CopyExport';
import { useStats } from './hooks';
import { DeckPlan } from './Direction';
import { ComboSheet } from './ComboSheet';
import { lazyNamed, Lazy } from './lazy';
import { Icon } from './Icons';
import { DeckHero } from './DeckHero';
import { RoleRow } from './RoleRows';
import { CardDetails, CommanderSheet, Sheet } from './Sheets';
import { ForThisDeck } from './Returns';
import { canRefine } from '../engine/cut';
import { relevantCombos } from '../engine/combos';
import { BracketWhyBody } from './BracketWhy';
import { bracketWhy, taggedBracket } from '../engine/bracketWhy';
import { NotRealBox, OffColorBox } from './ChangeCommander';

const FinishSheet = lazyNamed(() => import('./Finish'), 'FinishSheet');
const ShareSheet = lazyNamed(() => import('./Share'), 'ShareSheet');
const PlaytestSheet = lazyNamed(() => import('./Playtest'), 'PlaytestSheet');
const HistorySheet = lazyNamed(() => import('./History'), 'HistorySheet');

/** Where on Stats to land: a role's cards, or straight into swiping more of it. */
export interface StatsStart { role: string; swipe?: boolean }

/** The deck's front page (Matt 2026-12-30): what it is, how it's doing, and what to do next. Settings are one tap away. */
export function OverviewView({ onSettings, onEditVision, onOpenStats, onReveal, onCut, onRefine }: { onRefine: () => void; onSettings: () => void; onEditVision: () => void; onOpenStats: (at?: StatsStart) => void; onReveal?: () => void; onCut: () => void }) {
  const { deck, stats } = useStats();
  const { baseline, combos, identity, settings } = useStore();
  const [comboAt, setComboAt] = useState<number>(); // which in-deck combo's readout is open
  const [sheet, setSheet] = useState<'finish' | 'share' | 'export' | 'playtest' | 'history' | 'commander'>();
  const [card, setCard] = useState<Card>();
  const [why, setWhy] = useState(false);
  const [allNotes, setAllNotes] = useState(false);
  const a = useMemo(() => (deck && stats ? analyze(deck, baseline, identity, stats) : null), [deck, stats, baseline, identity]);
  if (!deck || !stats || !a) return null;
  const O = tuning.overview;
  const notes = guidedOn(settings) ? deckNoteRows(stats, baseline, identity) : [];
  const status = bracketStatus(deck, stats, combos.included);
  const tag = taggedBracket(deck.bracket, bracketWhy(deck, stats, combos.included).cards, stats.size);
  const inDeck = relevantCombos(combos.included);
  const early = stats.size < tuning.analytics.flagsFrom; // a new deck isn't short on anything yet
  const roles = O.roles.map((k) => a.roles.find((r) => r.key === k)).filter((r): r is NonNullable<typeof r> => !!r);
  const top = Math.max(...a.curve.counts, 1);
  const close = () => setSheet(undefined);

  return (
    <div className="pad overview">
      <DeckHero deck={deck} stats={stats} onOpen={() => setSheet('commander')}>
        <button className="ov-settings" onClick={onSettings}><Icon name="view" size={16} /> Deck Settings</button>
      </DeckHero>
      <NotRealBox deck={deck} />
      <OffColorBox deck={deck} />
      {deck.mode === 'build' && stats.size >= tuning.finish.promptFrom && stats.size < 100 && (
        <FinishButton open={100 - stats.size} onClick={() => setSheet('finish')} />
      )}
      <div className="ov-actions">
        <button className="btn ghost" onClick={() => setSheet('share')}><Icon name="share" size={18} /> Share</button>
        <button className="btn ghost" onClick={() => setSheet('playtest')}><Icon name="card" size={18} /> Playtest</button>
        <button className="btn ghost" onClick={() => setSheet('export')}><Icon name="clipboard" size={18} /> Export</button>
      </div>

      <div className="ov-cols">
        <div>
          <DeckPlan onRedo={onEditVision} onOpenCard={setCard} />

          {notes.length > 0 && (
            <section className="panel ov-notes">
              <h5>Worth a Look</h5>
              {(allNotes ? notes : notes.slice(0, O.notes)).map((n) => (n.role ? (
                <button key={n.text} className="ov-note" onClick={() => onOpenStats({ role: n.role!, swipe: n.light })}>
                  <span>{n.text}</span><em>{n.light ? 'Swipe More' : 'See Cards'}</em>
                </button>
              ) : <div key={n.text} className="ov-note"><span>{n.text}</span></div>))}
              {!allNotes && notes.length > O.notes && <button className="link small notes-more" onClick={() => setAllNotes(true)}>Show {notes.length - O.notes} More</button>}
            </section>
          )}

          <ForThisDeck deck={deck} stats={stats} onCut={onCut} />

          {inDeck.length > 0 && (
            <section className="panel ov-notes">
              <h5>Infinite Combos</h5>
              {inDeck.slice(0, 8).map((c, i) => (
                <button key={i} className="ov-note" onClick={() => setComboAt(i)}><span>{c.cards.join(' + ')}{c.produces[0] ? `: ${c.produces[0]}` : ''}</span><Icon name="chevron" size={16} /></button>
              ))}
            </section>
          )}
        </div>

        <div>
          {deck.budgetDeck ? <BudgetTracker deck={deck} stats={stats} /> : null}

          <section className="panel ov-looking">
            <h5>How It's Looking</h5>
            {roles.map((r) => <RoleRow key={r.key} label={r.label} have={r.count} want={r.target} level={early && r.level === 'light' ? 'ok' : r.level} onClick={() => onOpenStats({ role: r.key })} />)}
            <RoleRow label="Lands" have={a.lands.effective} want={a.lands.target} level={stats.size >= 60 ? a.lands.level : 'ok'} />
            <button className="link small ov-more" onClick={() => onOpenStats()}>See Full Stats</button>
          </section>

          <section className="panel">
            <h5>Mana Curve <span className="muted small">average {stats.avgMv.toFixed(2)}</span></h5>
            <div className="ov-curve" role="img" aria-label={a.curve.counts.map((n, mv) => `${n} at ${mv === 6 ? '6 or more' : mv}`).join(', ')}>
              {a.curve.counts.map((n, mv) => <div key={mv}><b>{n || ''}</b><i style={{ height: (n / top) * 68 }} /><span>{mv === 6 ? '6+' : mv}</span></div>)}
            </div>
          </section>

          {!isPauper(deck) && (
            <section className="panel">
              <h5>Bracket {tag}</h5>
              <div className={status.within ? 'muted' : 'ov-over'}>
                {status.within ? `Within your target of ${deck.bracket}.` : `Above your target of ${deck.bracket}: ${status.problems.join('; ')}. Bracket warnings are off.`}
              </div>
              <button className="link small ov-more" onClick={() => setWhy(!why)} aria-expanded={why}>Why Bracket {tag}? {why ? '▴' : '▾'}</button>
              {why && <BracketWhyBody deck={deck} stats={stats} />}
            </section>
          )}

          <section className="panel ov-notes">
            {onReveal && stats.size === 100 && <button className="ov-note" onClick={onReveal}><span>See Your Deck Reveal</span><Icon name="chevron" size={16} /></button>}
            {canRefine(deck, stats) && <button className="ov-note" onClick={onRefine}><span>Refine Your Deck</span><Icon name="chevron" size={16} /></button>}
            <button className="ov-note" onClick={() => setSheet('history')}><span>Version History{deck.versions?.length ? ` (${deck.versions.length})` : ''}</span><Icon name="chevron" size={16} /></button>
          </section>
        </div>
      </div>

      {sheet === 'finish' && <Lazy quiet><FinishSheet onClose={close} /></Lazy>}
      {sheet === 'share' && <Lazy quiet><ShareSheet deck={deck} stats={stats} onClose={close} /></Lazy>}
      {sheet === 'playtest' && <Lazy quiet><PlaytestSheet onRefine={onRefine} onClose={close} /></Lazy>}
      {sheet === 'history' && <Lazy quiet><HistorySheet deck={deck} onClose={close} /></Lazy>}
      {sheet === 'export' && <ExportSheet onClose={close} />}
      {sheet === 'commander' && <CommanderSheet names={deck.commanders} companion={deck.companion} onClose={close} />}
      {card && <Sheet onClose={() => setCard(undefined)}><CardDetails card={card} /></Sheet>}
      {comboAt !== undefined && (
        <ComboSheet combos={inDeck.slice(comboAt, comboAt + 1)} onClose={() => setComboAt(undefined)}
          have={new Set([...deck.commanders, ...deck.cards.filter((c) => c.board === 'main').map((c) => c.name)])} />
      )}
    </div>
  );
}

/** Every way to take the list somewhere else. */
function ExportSheet({ onClose }: { onClose: () => void }) {
  const site = useStore((s) => s.settings.deckSite ?? 'moxfield');
  const { copy, copied, hasMaybe, hasSide } = useCopyDeck();
  const openSite = async () => { await copy('site'); window.open(SITE_INFO[site].open, '_blank'); };
  return (
    <Sheet onClose={onClose} title="Export">
      <button className="btn wide" onClick={openSite}>{copied === 'site' ? 'Copied' : `Open in ${SITE_INFO[site].label}`}</button>
      <p className="muted small">Copies the list and opens {SITE_INFO[site].label}, ready to paste.</p>
      <button className="btn ghost wide" onClick={() => copy('plain')}>{copied === 'plain' ? 'Copied' : 'Copy for Cockatrice / Text'}</button>
      {hasMaybe && <button className="btn ghost wide" onClick={() => copy('maybe')}>{copied === 'maybe' ? 'Copied' : 'Copy Maybe Pile'}</button>}
      {hasSide && <button className="btn ghost wide" onClick={() => copy('side')}>{copied === 'side' ? 'Copied' : 'Copy Sideboard'}</button>}
    </Sheet>
  );
}
