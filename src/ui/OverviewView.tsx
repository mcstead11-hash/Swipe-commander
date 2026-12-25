import { isPauper, exportPrinting } from '../engine/pauper';
import { SpiceSteps } from './Spice';
import { MoneyInput } from './MoneyInput';
import { LandTarget } from './LandTarget';
import { BudgetTracker } from './Budget';
import { money } from '../engine/budget';
import { guidedOn } from '../engine/checks';
import { useState } from 'react';
import { bracketHint } from '../engine/power';
import { tuning } from '../config/tuning';
import { spiceLevel } from '../engine/score';
import { useStore } from '../state/store';
import { deckNotes, bracketStatus, suggestedLands } from '../engine/stats';
import { exportText, SITE_INFO } from '../engine/importExport';
import { cached } from '../data/cards';
import { useStats } from './hooks';
import { VisionSummary } from './Direction';
import { ComboChips } from './Setup';
import { ComboSheet } from './ComboSheet';
import { lazyNamed, Lazy } from './lazy';
import { HistorySheet } from './History';
import { ForThisDeck } from './Returns';
import { accounts } from '../config/accounts';
import { headedToBrowse, waitingToPublish } from '../engine/autoPublish';
import { finishedUnpublished, publishAll, publishNow, setPrivate, useBuilder } from './autoPublish';
import { useAccount } from '../state/account';

const FinishSheet = lazyNamed(() => import('./Finish'), 'FinishSheet');
const ShareSheet = lazyNamed(() => import('./Share'), 'ShareSheet');
import { relevantCombos, comboMode } from '../engine/combos';
import { BracketWhyBody } from './BracketWhy';
import { bracketWhy, taggedBracket } from '../engine/bracketWhy';
import { deckName, nicknameOf, NICKNAME_MAX, commanderName } from '../engine/deckName';
import type { Deck } from '../data/types';
import { CommanderRow, OffColorBox } from './ChangeCommander';

/** Rename a deck; clearing it goes back to the commander's name. */
function NicknameField({ deck, onSave }: { deck: Deck; onSave: (name: string) => void }) {
  const [draft, setDraft] = useState(() => nicknameOf(deck));
  return (
    <label className="field">Nickname
      <input className="input" value={draft} maxLength={NICKNAME_MAX} placeholder={commanderName(deck.commanders)}
        onChange={(e) => { setDraft(e.target.value); onSave(deckName(e.target.value, deck.commanders)); }} />
    </label>
  );
}

/** Private: off unless the owner turns it on (Matt 2026-12-24). A deck that won't reach Browse by itself gets a Publish button. */
function PrivateField({ deck, size, onShare }: { deck: Deck; size: number; onShare: () => void }) {
  const builder = useBuilder();
  const signedIn = useAccount((s) => s.status === 'signedIn');
  const decks = useStore((s) => s.decks);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!accounts.publicDecks || !accounts.autoPublish) return null;
  const left = finishedUnpublished(decks).length;
  const headed = headedToBrowse(deck, size, waitingToPublish(deck.id));
  const run = async (work: () => Promise<void>) => {
    setFailed(false); setBusy(true);
    try { await work(); } catch { setFailed(true); } finally { setBusy(false); }
  };
  const change = (on: boolean) => run(async () => {
    await setPrivate(deck, on);
    if (!on && size === 100 && builder) await publishNow(deck.id); // already finished: public means now
  });
  const as = builder ? ` as @${builder.username}` : '';
  const hint = failed ? 'Couldn’t reach the server. Try again.'
    : deck.published ? `In Browse${as}.`
    : deck.private ? 'Kept out of Browse. Share links still work.'
    : !headed ? 'Not in Browse yet.'
    : builder ? (size < 100 ? `Goes in Browse${as} at 100 cards.` : `Going in Browse${as}.`)
    : signedIn ? `Goes in Browse ${size < 100 ? 'at 100 cards ' : ''}once you pick a username.`
    : 'Goes in Browse at 100 cards if you’re signed in.';
  const button = deck.published || deck.private ? '' : !builder ? (signedIn ? 'Pick a Username' : 'Sign In') : headed ? '' : 'Publish';
  return (
    <div className="field">
      <label className="toggle"><input type="checkbox" checked={!!deck.private} disabled={busy} onChange={(e) => void change(e.target.checked)} />Private</label>
      <div className="muted small" role="status">{hint}{button && <> <button className="link small" disabled={busy} onClick={() => (builder ? void run(() => publishNow(deck.id)) : onShare())}>{button}</button></>}</div>
      {builder && button && left > 1 && <button className="btn ghost small" disabled={busy} onClick={() => void run(publishAll)}>Publish All {left} Finished Decks</button>}
    </div>
  );
}

export function OverviewView({ onEditVision, onOpenStats, onReveal, onCut }: { onEditVision: () => void; onOpenStats: () => void; onReveal?: () => void; onCut: () => void }) {
  const { deck, stats } = useStats();
  const { baseline, combos, updateDeck, identity, settings } = useStore();
  const [comboAt, setComboAt] = useState<number>(); // which in-deck combo's readout is open
  const site = settings.deckSite ?? 'moxfield';
  const [copied, setCopied] = useState('');
  const [finishing, setFinishing] = useState(false);
  const [why, setWhy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [history, setHistory] = useState(false);
  if (!deck || !stats) return null;
  const notes = guidedOn(settings) ? deckNotes(stats, baseline, identity) : [];
  const status = bracketStatus(deck, stats, combos.included);
  const cmdrMv = deck.commanders.map((n) => cached(n)?.mv ?? 0);

  const doExport = async (style: 'site' | 'plain') => {
    const text = exportText(deck.commanders, deck.cards, style === 'site' ? site : 'plain', deck.companion, exportPrinting(deck));
    try { await navigator.clipboard.writeText(text); setCopied(style); } catch { setCopied(''); window.prompt('Copy your list', text); }
    if (style === 'site') window.open(SITE_INFO[site].open, '_blank');
    setTimeout(() => setCopied(''), 2500);
  };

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
        <ul className="notes">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
      )}

      {isPauper(deck) ? (
        <>
          <h5>Pauper Commander</h5>
          <div className="muted small">Uncommon commander, commons in the 99. Anything else gets flagged.</div>
        </>
      ) : (
        <>
        <h5>Target Bracket</h5>
        <div className="chips">
          {[1, 2, 3, 4, 5].map((b) => (
            <button key={b} className={'chip' + (deck.bracket === b ? ' on' : '')} onClick={() => updateDeck({ bracket: b })}>{b}</button>
          ))}
          <span className="muted small">{tuning.brackets[deck.bracket].label}</span>
        </div>
        <div className="muted small">{bracketHint(deck.bracket)}</div>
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
          <h5>Infinite combos in deck</h5>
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
        <button className="btn ghost" onClick={() => doExport('site')}>{copied === 'site' ? 'Copied' : `Open in ${SITE_INFO[site].label}`}</button>
        <button className="btn ghost" onClick={() => doExport('plain')}>{copied === 'plain' ? 'Copied' : 'Copy as Text'}</button>
      </div>
      <p className="muted small">Share makes a link and an image. Open copies the list and opens {SITE_INFO[site].label}.</p>
      {sharing && <Lazy quiet><ShareSheet deck={deck} stats={stats} onClose={() => setSharing(false)} /></Lazy>}

      <h5>History</h5>
      <button className="btn ghost wide" onClick={() => setHistory(true)}>Version History{deck.versions?.length ? ` (${deck.versions.length})` : ''}</button>
      {history && <HistorySheet deck={deck} onClose={() => setHistory(false)} />}

      <h5>Deck settings</h5>
      <NicknameField key={deck.id} deck={deck} onSave={(name) => name !== deck.name && updateDeck({ name })} />
      <PrivateField key={`private-${deck.id}`} deck={deck} size={stats.size} onShare={() => setSharing(true)} />
      <div className="field">Spice
        <div className="muted small">How adventurous your suggestions are</div>
        <SpiceSteps level={spiceLevel(deck)} onChange={(n) => updateDeck({ spice: n })} />
      </div>
      <div className="field">Land target
        <LandTarget value={deck.landTarget} suggested={suggestedLands(stats)} onChange={(n) => updateDeck({ landTarget: n })} />
      </div>
      <div className="field">Infinite combos (2-3 cards)
        <ComboChips value={comboMode(deck)} onChange={(m) => updateDeck({ comboMode: m })} />
        {combos.available === false && <div className="muted small">Combo check is offline. Retrying as you build.</div>}
      </div>
      {deck.theme && <label className="field">Theme notes<input className="input" value={deck.theme} onChange={(e) => updateDeck({ theme: e.target.value })} /></label>}
      <div className="row">
        <MoneyInput label="Max per card" value={deck.budgetCard} onChange={(v) => updateDeck({ budgetCard: v })} />
        <MoneyInput label="Max deck" value={deck.budgetDeck} onChange={(v) => updateDeck({ budgetDeck: v })} />
      </div>
      {deck.budgetDeck && <label className="toggle small"><input type="checkbox" checked={!!deck.budgetSkipCommander} onChange={(e) => updateDeck({ budgetSkipCommander: e.target.checked || undefined })} />Commander Doesn't Count Toward the Budget</label>}
    </div>
  );
}
