import { useEffect, useMemo, useState } from 'react';
import { tuning } from '../config/tuning';
import { phraseRead } from '../engine/goal';
import { applyGuess, quickGuesses, liveGuesses, takeGuess, type Guess } from '../engine/goalGuess';
import { chipKey, chipLabel, featureLabel } from '../engine/score';

/** What the goal was read as, one chip per theme: tap one off if that's not what you meant. */
export function GoalRead({ features, light, off, onToggle }: { features: string[]; light: string[]; off: Set<string>; onToggle: (key: string) => void }) {
  const items = useMemo(() => {
    const m = new Map<string, { key: string; label: string; light: boolean }>();
    for (const f of features) {
      const key = chipKey(f), it = m.get(key);
      if (it) it.light &&= light.includes(f);
      else m.set(key, { key, label: f.startsWith('role:') || f.startsWith('sub:') ? featureLabel(f) : chipLabel(f), light: light.includes(f) });
    }
    return [...m.values()];
  }, [features, light]);
  if (!items.length) return null;
  return (
    <div className="goal-read" aria-live="polite">
      <span className="field-label">Looking for <span className="muted small">· tap to turn off</span></span>
      <div className="chips theme-chips">
        {items.map((x) => (
          <span key={x.key} className={'chip small theme-chip ' + (off.has(x.key) ? 'off' : 'on')}>
            <button aria-pressed={!off.has(x.key)} onClick={() => onToggle(x.key)}>{x.label}{x.light && <span className="chip-count">a little</span>}</button>
          </span>
        ))}
      </div>
    </div>
  );
}

/** "Did you mean?" for words the goal box couldn't read. Never in the way: ignore it and carry on. */
export function GoalGuesses({ goal, commanders, onTake }: { goal: string; commanders: string[]; onTake: (goal: string) => void }) {
  const cmd = commanders.join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const unread = useMemo(() => phraseRead(goal, commanders).unread, [goal, cmd]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const quick = useMemo(() => quickGuesses(goal, unread, commanders), [goal, unread, cmd]);
  const key = unread.join('|');
  const [settled, setSettled] = useState('');
  const [tags, setTags] = useState<{ key: string; list: Guess[] }>({ key: '', list: [] });
  // Once typing pauses, ask Scryfall about the words nothing here covers.
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      setSettled(key);
      const ask = unread.filter((p) => !quick.some((g) => g.from === p));
      if (ask.length) void liveGuesses(ask).then((list) => { if (live) setTags({ key, list }); });
    }, tuning.goal.guess.waitMs);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (settled !== key) return null; // still typing
  const all = [...quick, ...(tags.key === key ? tags.list : [])].slice(0, tuning.goal.guess.shown);
  const lost = unread.filter((p) => !all.some((g) => g.from === p)).slice(0, tuning.goal.guess.shown);
  if (!all.length && !lost.length) return null;
  return (
    <div className="goal-guess" aria-live="polite">
      {all.length > 0 && <>
        <span className="field-label">Did you mean?</span>
        <div className="chips">
          {all.map((g) => <button key={g.from + g.say} className="chip small" onClick={() => void takeGuess(g).finally(() => onTake(applyGuess(goal, g)))}>{g.label}</button>)}
        </div>
      </>}
      {lost.length > 0 && <div className="muted small">Didn't catch: {lost.join(', ')}</div>}
    </div>
  );
}
