import { useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { targets, deckNotes, bracketStatus, fmt, colorName } from '../engine/stats';
import { exportText } from '../engine/importExport';
import { cached } from '../data/cards';
import { useStats } from './hooks';
import { Bar } from './RolesView';
import { VisionSummary } from './Direction';
import { ComboChips } from './Setup';
import { relevantCombos, comboMode } from '../engine/combos';

export function OverviewView({ onEditVision }: { onEditVision: () => void }) {
  const { deck, stats } = useStats();
  const { baseline, combos, updateDeck, identity } = useStore();
  const [copied, setCopied] = useState('');
  if (!deck || !stats) return null;
  const t = targets(baseline);
  const notes = deckNotes(stats, baseline);
  const status = bracketStatus(deck, stats, combos.included);
  const cmdrMv = deck.commanders.map((n) => cached(n)?.mv ?? 0);
  const maxCurve = Math.max(...stats.curve, ...t.curve, 1);

  const doExport = async (style: 'moxfield' | 'archidekt' | 'plain') => {
    const text = exportText(deck.commanders, deck.cards, style, deck.companion);
    try { await navigator.clipboard.writeText(text); setCopied(style); } catch { setCopied(''); window.prompt('Copy your list', text); }
    if (style === 'moxfield') window.open('https://moxfield.com/decks/personal', '_blank');
    if (style === 'archidekt') window.open('https://archidekt.com/sandbox', '_blank');
    setTimeout(() => setCopied(''), 2500);
  };

  return (
    <div className="pad">
      <div className="overview-top">
        <div><b>{stats.size}</b><span className="muted">/100 cards</span></div>
        <div><b>${stats.price.toFixed(0)}</b><span className="muted">{deck.budgetDeck ? ` / $${deck.budgetDeck}` : ''}</span></div>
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
      <div className={'bracket-status ' + (status.within ? 'ok' : 'over')}>
        {status.within ? `Within bracket ${deck.bracket}. Cards that would break it are flagged while you swipe.` : `Above bracket ${deck.bracket}: ${status.problems.join('; ')}. Flags are off.`}
        <div className="muted small">Game Changers: {stats.gameChangers.length}{stats.gameChangers.length ? ` (${stats.gameChangers.join(', ')})` : ''}</div>
      </div>

      <h5>Roles vs. {baseline.deckCount ? 'your baseline' : 'defaults'}</h5>
      {tuning.roles.map((r) => <Bar key={r.key} have={stats.roles[r.key]} want={t.roles[r.key]} label={r.label} />)}
      <Bar have={stats.lands} want={t.lands} label="Lands" right={`${fmt(stats.lands)} / ${t.lands}${stats.mdfcs ? ` (${stats.mdfcs} MDFC)` : ''}`} />

      <h5>Mana curve</h5>
      <div className="curve">
        {stats.curve.map((n, mv) => (
          <div key={mv} className="curve-col">
            <div className="curve-bars">
              <div className="curve-target" style={{ height: `${((t.curve[mv] || 0) / maxCurve) * 100}%` }} />
              <div className="curve-bar" style={{ height: `${(n / maxCurve) * 100}%` }} />
            </div>
            <div className="small">{n}</div>
            <div className="muted small">{mv === 6 ? '6+' : mv}</div>
          </div>
        ))}
      </div>
      <div className="muted small">Outline = target curve</div>

      <h5>Colors: pips vs. sources</h5>
      {identity.map((c) => (
        <Bar key={c} have={stats.sources[c]} want={Math.max(1, Math.round(stats.pips[c] / 2.5))} label={colorName(c)} right={`${fmt(stats.sources[c])} sources · ${stats.pips[c]} pips`} />
      ))}

      {relevantCombos(combos.included).length > 0 && (
        <>
          <h5>Infinite combos in deck</h5>
          <ul className="notes">{relevantCombos(combos.included).slice(0, 8).map((c, i) => <li key={i}>{c.cards.join(' + ')}{c.produces[0] ? `: ${c.produces[0]}` : ''}</li>)}</ul>
        </>
      )}

      <h5>Export</h5>
      <div className="row wrap">
        <button className="btn ghost" onClick={() => doExport('moxfield')}>{copied === 'moxfield' ? 'Copied' : 'Moxfield'}</button>
        <button className="btn ghost" onClick={() => doExport('archidekt')}>{copied === 'archidekt' ? 'Copied' : 'Archidekt'}</button>
        <button className="btn ghost" onClick={() => doExport('plain')}>{copied === 'plain' ? 'Copied' : 'Text'}</button>
      </div>
      <p className="muted small">Copies the list and opens the site so you can paste it into its import box.</p>

      <h5>Deck settings</h5>
      <label className="field">Spice: {deck.spice ?? tuning.spice.default} ({tuning.spice.levels[deck.spice ?? tuning.spice.default].label})
        <input type="range" min={1} max={5} step={1} value={deck.spice ?? tuning.spice.default} onChange={(e) => updateDeck({ spice: Number(e.target.value) })} style={{ accentColor: 'var(--accent)' }} />
      </label>
      <div className="field">Infinite combos (2-3 cards)
        <ComboChips value={comboMode(deck)} onChange={(m) => updateDeck({ comboMode: m })} />
      </div>
      {deck.theme && <label className="field">Theme notes (older decks; the goal now covers this)<input className="input" value={deck.theme} onChange={(e) => updateDeck({ theme: e.target.value })} /></label>}
      <div className="row">
        <label className="field">Max per card $<input className="input" inputMode="decimal" value={deck.budgetCard ?? ''} onChange={(e) => updateDeck({ budgetCard: e.target.value ? Number(e.target.value) : undefined })} /></label>
        <label className="field">Max deck $<input className="input" inputMode="decimal" value={deck.budgetDeck ?? ''} onChange={(e) => updateDeck({ budgetDeck: e.target.value ? Number(e.target.value) : undefined })} /></label>
      </div>
    </div>
  );
}
