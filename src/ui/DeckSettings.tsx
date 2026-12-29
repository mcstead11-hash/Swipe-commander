import { useEffect, useRef, useState } from 'react';
import { tuning } from '../config/tuning';
import { accounts } from '../config/accounts';
import type { Deck } from '../data/types';
import { headedToBrowse, waitingToPublish } from '../engine/autoPublish';
import { money } from '../engine/budget';
import { comboMode } from '../engine/combos';
import { deckName, nicknameOf, NICKNAME_MAX, commanderName } from '../engine/deckName';
import { isPauper } from '../engine/pauper';
import { bracketHint } from '../engine/power';
import { picksColor } from '../engine/rulebreaker';
import { spiceLevel } from '../engine/score';
import { suggestedLands } from '../engine/stats';
import { useAccount } from '../state/account';
import { useStore } from '../state/store';
import { finishedUnpublished, publishAll, publishNow, setPrivate, useBuilder } from './autoPublish';
import { useStats } from './hooks';
import { Icon } from './Icons';
import { LandTarget } from './LandTarget';
import { lazyNamed, Lazy } from './lazy';
import { MoneyInput } from './MoneyInput';
import { ComboChips } from './Setup';
import { RuleColor } from './RuleColor';
import { SpiceSteps } from './Spice';

const ShareSheet = lazyNamed(() => import('./Share'), 'ShareSheet');

/** The settings that matter most, in one line, for the row on Overview that opens this page. */
export function settingsLine(deck: Deck, lands: number): string {
  return [
    isPauper(deck) ? 'Pauper' : `Bracket ${deck.bracket}`,
    `${tuning.spice.levels[spiceLevel(deck)].label} spice`,
    `${deck.landTarget ?? lands} lands`,
    deck.budgetDeck ? `${money(deck.budgetDeck, undefined, 0)} budget` : '',
  ].filter(Boolean).join(' · ');
}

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

/** Everything you can set on a deck, off Overview so that page stays about how the deck is doing (Matt 2026-12-28). */
export function DeckSettings({ onBack }: { onBack: () => void }) {
  const { deck, stats } = useStats();
  const { combos, updateDeck, identity, openDeck } = useStore();
  const [sharing, setSharing] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  // Opens at its top, and going back lands on the top of Overview, where the row you tapped is.
  useEffect(() => { const page = top.current?.parentElement; page?.scrollTo(0, 0); return () => page?.scrollTo(0, 0); }, []);
  if (!deck || !stats) return null;
  return (
    <div className="pad deck-settings" ref={top}>
      <div className="subhead"><button className="link home-btn" onClick={onBack}><Icon name="back" size={18} /> Overview</button><span>Deck Settings</span></div>

      <div className="panel">
        <NicknameField key={deck.id} deck={deck} onSave={(name) => name !== deck.name && updateDeck({ name })} />
        <PrivateField key={`private-${deck.id}`} deck={deck} size={stats.size} onShare={() => setSharing(true)} />
      </div>

      <h5>Suggestions</h5>
      <div className="panel">
        {!isPauper(deck) && (
          <>
            <b>Target Bracket</b>
            <div className="chips">
              {[1, 2, 3, 4, 5].map((b) => (
                <button key={b} className={'chip' + (deck.bracket === b ? ' on' : '')} aria-pressed={deck.bracket === b} onClick={() => updateDeck({ bracket: b })}>{b}</button>
              ))}
              <span className="muted small">{tuning.brackets[deck.bracket].label}</span>
            </div>
            <div className="muted small">{bracketHint(deck.bracket)}</div>
            <hr className="rule" />
          </>
        )}
        <b>Spice</b>
        <SpiceSteps level={spiceLevel(deck)} onChange={(n) => updateDeck({ spice: n })} />
        <hr className="rule" />
        <b>Land Target</b>
        <LandTarget value={deck.landTarget} suggested={suggestedLands(stats)} onChange={(n) => updateDeck({ landTarget: n })} />
        {picksColor(deck) && (
          <>
            <hr className="rule" />
            <b>Extra Color for Instants and Sorceries</b>
            <RuleColor own={identity} value={deck.ruleColor} onChange={(c) => { updateDeck({ ruleColor: c }); void openDeck(); }} />
          </>
        )}
        <hr className="rule" />
        <b>Infinite Combos (2-3 Cards)</b>
        <ComboChips value={comboMode(deck)} onChange={(m) => updateDeck({ comboMode: m })} />
        {combos.available === false && <div className="muted small">Combo check is offline. Retrying as you build.</div>}
        {deck.theme && <><hr className="rule" /><label className="field">Theme Notes<input className="input" value={deck.theme} onChange={(e) => updateDeck({ theme: e.target.value })} /></label></>}
      </div>

      <h5>Budget</h5>
      <div className="panel">
        <div className="row">
          <MoneyInput label="Max per Card" value={deck.budgetCard} onChange={(v) => updateDeck({ budgetCard: v })} />
          <MoneyInput label="Max Deck" value={deck.budgetDeck} onChange={(v) => updateDeck({ budgetDeck: v })} />
        </div>
        {deck.budgetDeck && <label className="toggle small"><input type="checkbox" checked={!!deck.budgetSkipCommander} onChange={(e) => updateDeck({ budgetSkipCommander: e.target.checked || undefined })} />Commander Doesn't Count Toward the Budget</label>}
      </div>
      {sharing && <Lazy quiet><ShareSheet deck={deck} stats={stats} onClose={() => setSharing(false)} /></Lazy>}
    </div>
  );
}
