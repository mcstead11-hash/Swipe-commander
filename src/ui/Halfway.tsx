import { Icon } from './Icons';
import { useState } from 'react';
import { learnedAtHalfway, forgetLearned } from '../engine/learnNotes';
import { useStore, useDeck } from '../state/store';
import { setThemeOn } from '../engine/direction';
import { halfwayThemes, spellProgress, thinThemes } from '../engine/halfway';
import type { DeckStats } from '../engine/stats';
import type { DeckVision } from '../data/types';
import { Sheet } from './Sheets';
import { ThemeChips } from './Direction';

/**
 * Halfway check-in (tuning.halfway): what the deck is about so far, with the same theme chips as the
 * deck vision so you can lean into a theme or ease off one. Shown once per deck; any close is final.
 */
export function HalfwayCheck({ stats, onClose, onRedo, onFinish }: { stats: DeckStats; onClose: () => void; onRedo?: () => void; onFinish?: () => void }) {
  const deck = useDeck();
  const updateDeck = useStore((s) => s.updateDeck);
  const [forgot, setForgot] = useState(false);
  if (!deck) return null;
  const learned = learnedAtHalfway(deck);
  const v: DeckVision = deck.vision || { picks: [], features: [] };
  const themes = halfwayThemes(deck);
  const byKey = new Map(themes.map((t) => [t.key, t]));
  const thin = thinThemes(themes);
  const { spells, slots } = spellProgress(deck, stats);
  return (
    <Sheet onClose={onClose} title="Halfway There">
      <div className="halfway">
        <p>{spells} of about {slots} spells in. {themes.some((t) => t.inDeck) ? 'Your themes so far:' : 'No clear theme yet.'}</p>
        {themes.length > 0 && <ThemeChips items={themes}
          onToggle={(k, on) => updateDeck({ vision: setThemeOn(v, byKey.get(k)!.features, on) })} />}
        {thin.length > 0 && (
          <p className="muted small">Still light: {thin.map((t) => `${t.label} (${t.count})`).join(', ')}.</p>
        )}
        {forgot ? <p className="learned muted" role="status">Forgotten.</p> : learned && (
          <p className="learned"><span>You skip weaker {learned.label} cards, so you're seeing stronger ones.</span>
            <button className="link" onClick={() => { updateDeck(forgetLearned(deck, learned.key)); setForgot(true); }}>Forget</button></p>
        )}
        <div className="halfway-actions">
          <button className="btn" onClick={onClose}>Looks Right</button>
          {onFinish && stats.size < 100 && <button className="btn ghost with-icon" onClick={() => { onClose(); onFinish(); }}><Icon name="spark" size={18} /> Finish My Deck</button>}
          {onRedo && <button className="btn ghost" onClick={() => { onClose(); onRedo(); }}>Redo Direction</button>}
        </div>
      </div>
    </Sheet>
  );
}
