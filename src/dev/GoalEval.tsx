import { useState } from 'react';
import { goalFeatures, phraseRead } from '../engine/goal';
import { readGoalAI } from '../engine/goalAI';
import { GOAL_SET, scoreGoals, type GoalScore } from './goalset';

/**
 * Hidden page (open the app with ?goal-eval): reads the 30 test plans with the
 * phrase list and with Claude (through the worker) and prints both hit rates.
 */
export function GoalEval() {
  const [out, setOut] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const fmt = (name: string, s: GoalScore) => `${name}: plans fully understood ${s.full}/${GOAL_SET.length}, steps ${s.stepHits}/${s.steps}, negations handled ${s.negationsOk}/${s.negations}\n\n${s.misses.join('\n')}`;
  const run = async () => {
    setBusy(true);
    const phrases = await scoreGoals((t) => goalFeatures(t, [], phraseRead(t)));
    let failed = 0;
    const ai = await scoreGoals(async (t) => {
      const r = await readGoalAI(t);
      if (!r) { failed++; return []; }
      return goalFeatures(t, [], r);
    });
    setOut(`${fmt('Phrase list', phrases)}\n\n----\n\n${fmt('Claude', ai)}${failed ? `\n\n${failed} requests got no answer from the worker.` : ''}`);
    setBusy(false);
  };
  return (
    <div className="pad">
      <h2>Goal reader check</h2>
      <button className="btn" disabled={busy} onClick={run}>{busy ? 'Reading 30 plans…' : 'Run'}</button>
      <pre id="goal-eval-out" style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{out}</pre>
    </div>
  );
}
