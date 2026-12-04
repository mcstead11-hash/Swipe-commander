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
export function HalfwayCheck({ stats, onClose, onRedo }: { stats: DeckStats; onClose: () => void; onRedo?: () => void }) {
  const deck = useDeck();
  const updateDeck = useStore((s) => s.updateDeck);
  if (!deck) return null;
  const v: DeckVision = deck.vision || { picks: [], features: [] };
  const themes = halfwayThemes(deck);
  const byKey = new Map(themes.map((t) => [t.key, t]));
  const thin = thinThemes(themes);
  const { spells, slots } = spellProgress(deck, stats);
  const starred = new Set(v.starred || []);
  return (
    <Sheet onClose={onClose} title="Halfway There">
      <div className="halfway">
        <p>You've added {spells} of about {slots} spells. {themes.some((t) => t.inDeck) ? "Here's what your deck is about so far." : 'No clear theme yet, your picks are nicely spread out.'}</p>
        {themes.length > 0 && <ThemeChips items={themes}
          onToggle={(k, on) => updateDeck({ vision: setThemeOn(v, byKey.get(k)!.features, on) })}
          onStar={(k, star) => {
            const fs = byKey.get(k)!.features;
            updateDeck({ vision: { ...v, starred: star ? [...new Set([...starred, ...fs])] : [...starred].filter((x) => !fs.includes(x)) } });
          }} />}
        {thin.length > 0 && (
          <p className="muted small">Still light: {thin.map((t) => `${t.label} (${t.count})`).join(', ')}. The feed keeps looking for {thin.length === 1 ? 'it' : 'them'}.</p>
        )}
        {themes.length > 0 && <p className="muted small">Lit themes steer your feed. Tap one to lean in or ease off, ☆ for extra weight. Nothing gets hidden.</p>}
        <div className="halfway-actions">
          <button className="btn" onClick={onClose}>Looks Right</button>
          {onRedo && <button className="btn ghost" onClick={() => { onClose(); onRedo(); }}>Redo Direction</button>}
        </div>
      </div>
    </Sheet>
  );
}
