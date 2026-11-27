import { MoneyInput } from './MoneyInput';
import { money } from '../engine/budget';
import { useState } from 'react';
import { bracketHint } from '../engine/power';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { deckNotes, bracketStatus } from '../engine/stats';
import { exportText, SITE_INFO } from '../engine/importExport';
import { cached } from '../data/cards';
import { useStats } from './hooks';
import { VisionSummary } from './Direction';
import { ComboChips } from './Setup';
import { relevantCombos, comboMode } from '../engine/combos';

export function OverviewView({ onEditVision, onOpenStats }: { onEditVision: () => void; onOpenStats: () => void }) {
  const { deck, stats } = useStats();
  const { baseline, combos, updateDeck, identity, settings } = useStore();
  const site = settings.deckSite ?? 'moxfield';
  const [copied, setCopied] = useState('');
  if (!deck || !stats) return null;
  const notes = deckNotes(stats, baseline, identity);
  const status = bracketStatus(deck, stats, combos.included);
  const cmdrMv = deck.commanders.map((n) => cached(n)?.mv ?? 0);

  const doExport = async (style: 'site' | 'plain') => {
    const text = exportText(deck.commanders, deck.cards, style === 'site' ? site : 'plain', deck.companion);
    try { await navigator.clipboard.writeText(text); setCopied(style); } catch { setCopied(''); window.prompt('Copy your list', text); }
    if (style === 'site') window.open(SITE_INFO[site].open, '_blank');
    setTimeout(() => setCopied(''), 2500);
  };

  return (
    <div className="pad">
      <div className="overview-top">
        <div><b>{stats.size}</b><span className="muted">/100 cards</span></div>
        <div><b className={deck.budgetDeck && stats.price > deck.budgetDeck ? 'over-budget' : undefined}>{money(stats.price, undefined, 0)}</b><span className="muted">{deck.budgetDeck ? ` / ${money(deck.budgetDeck, undefined, 0)}` : ''}</span></div>
        <div><b>{stats.avgMv.toFixed(2)}</b><span className="muted"> avg MV</span></div>
        <div><b>{cmdrMv.join(' + ')}</b><span className="muted"> commander MV</span></div>
      </div>

      <VisionSummary onEdit={onEditVision} />

      {notes.length > 0 && (
        <ul className="notes">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
      )}

      <h5>Bracket</h5>
      <div className="chips">
        {[1, 2, 3, 4, 5].map((b) => (
          <button key={b} className={'chip' + (deck.bracket === b ? ' on' : '')} onClick={() => updateDeck({ bracket: b })}>{b}</button>
        ))}
        <span className="muted small">{tuning.brackets[deck.bracket].label}</span>
      </div>
      <div className="muted small">{bracketHint(deck.bracket)}</div>
      <div className={'bracket-status ' + (status.within ? 'ok' : 'over')}>
        {status.within ? `Within bracket ${deck.bracket}. Cards that would break it are flagged while you swipe.` : `Above bracket ${deck.bracket}: ${status.problems.join('; ')}. Flags are off.`}
        <div className="muted small">Game Changers: {stats.gameChangers.length}{stats.gameChangers.length ? ` (${stats.gameChangers.join(', ')})` : ''}</div>
      </div>

      <button className="btn ghost wide" onClick={onOpenStats}>See Full Stats<span className="muted small"> roles, curve, colors, themes</span></button>

      {relevantCombos(combos.included).length > 0 && (
        <>
          <h5>Infinite combos in deck</h5>
          <ul className="notes">{relevantCombos(combos.included).slice(0, 8).map((c, i) => <li key={i}>{c.cards.join(' + ')}{c.produces[0] ? `: ${c.produces[0]}` : ''}</li>)}</ul>
        </>
      )}

      <h5>Export</h5>
      <div className="row wrap">
        <button className="btn ghost" onClick={() => doExport('site')}>{copied === 'site' ? 'Copied' : `Open in ${SITE_INFO[site].label}`}</button>
        <button className="btn ghost" onClick={() => doExport('plain')}>{copied === 'plain' ? 'Copied' : 'Copy as Text'}</button>
      </div>
      <p className="muted small">Copies the list and opens {SITE_INFO[site].label} so you can paste it in. You can switch sites under Home &gt; Collection &amp; Sync.</p>

      <h5>Deck settings</h5>
      <label className="field">Spice: {deck.spice ?? tuning.spice.default} ({tuning.spice.levels[deck.spice ?? tuning.spice.default].label})
        <input type="range" min={1} max={5} step={1} value={deck.spice ?? tuning.spice.default} onChange={(e) => updateDeck({ spice: Number(e.target.value) })} style={{ accentColor: 'var(--accent)' }} />
      </label>
      <div className="field">Infinite combos (2-3 cards)
        <ComboChips value={comboMode(deck)} onChange={(m) => updateDeck({ comboMode: m })} />
        {combos.available === false && <div className="muted small">Couldn't reach Commander Spellbook just now, so combos aren't being checked. It retries as you build.</div>}
      </div>
      {deck.theme && <label className="field">Theme notes (older decks; the goal now covers this)<input className="input" value={deck.theme} onChange={(e) => updateDeck({ theme: e.target.value })} /></label>}
      <div className="row">
        <MoneyInput label="Max per card" value={deck.budgetCard} onChange={(v) => updateDeck({ budgetCard: v })} />
        <MoneyInput label="Max deck" value={deck.budgetDeck} onChange={(v) => updateDeck({ budgetDeck: v })} />
      </div>
      {deck.budgetDeck && <label className="toggle small"><input type="checkbox" checked={!!deck.budgetSkipCommander} onChange={(e) => updateDeck({ budgetSkipCommander: e.target.checked || undefined })} />Commander Doesn't Count Toward the Budget</label>}
    </div>
  );
}
