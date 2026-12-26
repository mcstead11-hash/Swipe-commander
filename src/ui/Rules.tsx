import { useEffect, useRef, useState } from 'react';
import { tuning } from '../config/tuning';
import { RULE_EXAMPLES } from '../config/rules';
import type { CardRule, RuleMode } from '../data/types';
import { canBeOnly, describe, listsOf, ruleKey, splitRules, type ParsedRule } from '../engine/rules';
import { describeDecks, inDecks } from '../engine/ruleDecks';
import { exampleKey, loadRuleLists, previewRule, readRule, useRuleLists, type RulePreview } from '../state/rules';
import { useStore } from '../state/store';
import { CardImage } from './SwipeStack';
import { useStuck } from './Loader';

const MODE: Record<RuleMode, string> = { hide: 'Never Show', less: 'Show Less', more: 'Show More', only: 'Only Show' };
const uid = () => Math.random().toString(36).slice(2, 10);

/** Profile > My Rules: type a rule in plain words, see which cards it means, add it. Covers every deck, or the ones it names (engine/rules.ts, engine/ruleDecks.ts). */
export function RulesPanel() {
  const rules = useStore((s) => s.settings.rules) || [];
  const updateSettings = useStore((s) => s.updateSettings);
  const lists = useRuleLists((s) => s.lists);
  const [text, setText] = useState('');
  const [reading, setReading] = useState(false);
  const [drafts, setDrafts] = useState<(ParsedRule & { id: string })[]>([]);
  const [failed, setFailed] = useState(false);
  const run = useRef(0);
  useEffect(() => { loadRuleLists(useStore.getState().settings.rules); }, []); // a list that failed earlier gets another try

  // A suggestion goes away once you have its rule, and comes back if you remove it.
  const [keys, setKeys] = useState<string[]>();
  useEffect(() => { let live = true; void Promise.all(RULE_EXAMPLES.map(exampleKey)).then((k) => { if (live) setKeys(k); }); return () => { live = false; }; }, []);
  const mine = new Set(rules.map(ruleKey));
  const examples = keys ? RULE_EXAMPLES.filter((_, i) => !mine.has(keys[i])) : [];

  const check = async (src = text) => {
    if (!src.trim()) return;
    const n = ++run.current;
    setText(src); setReading(true); setFailed(false); setDrafts([]);
    try {
      const got = await Promise.all(splitRules(src).map(readRule));
      if (n === run.current) setDrafts(got.map((d) => ({ ...d, id: uid() })));
    } catch { if (n === run.current) setFailed(true); }
    if (n === run.current) setReading(false);
  };
  const save = (next: CardRule[]) => updateSettings({ rules: next });
  const drop = (id: string) => setDrafts((d) => { const left = d.filter((x) => x.id !== id); if (!left.length) setText(''); return left; });
  const add = (d: ParsedRule & { id: string }, rule: Pick<CardRule, 'mode' | 'any' | 'except' | 'decks'>) => {
    const now = useStore.getState().settings.rules || [];
    const same = (r: CardRule) => ruleKey(r) === ruleKey(rule);
    save([{ id: uid(), text: d.text, ...rule, at: Date.now() }, ...now.filter((r) => !same(r))]);
    drop(d.id);
  };

  return (
    <>
      <p className="muted small rules-lead">These cover every deck, or just the ones you name. You can still add any card by searching.</p>
      <form className="free-search rules-form" onSubmit={(e) => { e.preventDefault(); void check(); }}>
        <input className="input" value={text} onChange={(e) => { setText(e.target.value); run.current++; setReading(false); setDrafts([]); }} placeholder="Never show original dual lands"
          aria-label="Your rule, in plain words" autoCapitalize="sentences" enterKeyHint="go" />
        <button className="btn" type="submit" disabled={!text.trim() || reading}>Check</button>
      </form>
      {reading && <Reading onRetry={() => void check()} />}
      {failed && <div className="flag-box">Couldn't read that right now. Check your connection and try again.</div>}
      {drafts.map((d) => <Draft key={d.id} d={d} onAdd={(r) => add(d, r)} onCancel={() => drop(d.id)} />)}

      {!drafts.length && !reading && examples.length > 0 && (
        <div className="row wrap rules-examples">
          {examples.map((x) => <button key={x} className="chip small" onClick={() => void check(x)}>{x}</button>)}
        </div>
      )}

      {rules.length > 0 && (
        <section aria-label="Your rules">
          <h5>Your Rules</h5>
          <div className="panel">
            {rules.map((r) => {
              const waits = r.off ? [] : listsOf([r]).map((q) => lists[q]).filter(Boolean);
              const w = waits[0];
              return (
                <div key={r.id} className={'fav rule-row' + (r.off ? ' off' : '')}>
                  <label className="toggle">
                    <input type="checkbox" checked={!r.off} onChange={() => save(rules.map((x) => (x.id === r.id ? { ...x, off: !r.off || undefined } : x)))} />
                    <span><span className="muted small">{MODE[r.mode]}</span><br /><b>{describe(r)}</b>
                      {r.decks && <><br /><span className="muted small">{describeDecks(r.decks)}</span></>}
                      {w && <><br /><span className="muted small">{w.state === 'failed' ? 'Couldn\'t load its cards yet.' : `Getting its cards${w.total ? ` (${w.done!.toLocaleString()} of ${w.total.toLocaleString()})` : ''}…`}</span></>}
                    </span>
                  </label>
                  {w?.state === 'failed' && <button className="link" onClick={() => loadRuleLists([r])}>Retry</button>}
                  <button className="link" aria-label={`Remove rule: ${[describe(r), describeDecks(r.decks)].filter(Boolean).join('. ')}`} onClick={() => save(rules.filter((x) => x.id !== r.id))}>Remove</button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

function Reading({ onRetry }: { onRetry: () => void }) {
  const [stuck, again] = useStuck('rule check');
  return (
    <div className="muted small picker-note" role="status"><span className="picker-dot" aria-hidden /> Finding the cards…
      {stuck && <button className="link" onClick={() => { again(); onRetry(); }}>Retry</button>}
    </div>
  );
}

/** What the app thinks you mean, with the cards, before anything is saved. */
function Draft({ d, onAdd, onCancel }: { d: ParsedRule; onAdd: (r: Pick<CardRule, 'mode' | 'any' | 'except' | 'decks'>) => void; onCancel: () => void }) {
  const [pick, setPick] = useState(0);
  const [mode, setMode] = useState<RuleMode>(d.mode);
  const [seen, setSeen] = useState<Record<number, RulePreview>>({});
  const [tries, setTries] = useState(0);
  const decks = useStore((s) => s.decks);
  const reading = d.readings[pick];
  useEffect(() => {
    if (!reading || seen[pick]) return;
    let live = true;
    previewRule(reading.rule).then((p) => { if (live) setSeen((s) => ({ ...s, [pick]: p })); }, () => { if (live) setSeen((s) => ({ ...s, [pick]: { cards: [], error: 'Couldn\'t load the cards.' } })); });
    return () => { live = false; };
  }, [pick, tries]); // eslint-disable-line react-hooks/exhaustive-deps
  const retry = () => { setSeen(({ [pick]: _gone, ...rest }) => rest); setTries((n) => n + 1); };

  if (!reading) return (
    <div className="panel rule-draft" role="status">
      <b>I didn't get {d.unknown.map((u) => `"${u}"`).join(' or ')}</b>
      <p className="muted small">{d.hint || 'Try a card name, a card or creature type, a theme like stax, or a price like "over $20".'}</p>
    </div>
  );
  const p = seen[pick];
  const none = !!p && !p.error && p.total === 0;
  const tooMany = !!p?.total && p.total > tuning.rules.maxCards && listsOf([reading.rule]).length > 0;
  const modes: RuleMode[] = ['hide', 'less', 'more', ...(canBeOnly(reading.rule) ? ['only' as const] : [])];
  return (
    <div className="panel rule-draft">
      {d.readings.length > 1 && (
        <>
          <span className="muted small">Which did you mean?</span>
          <div className="chips">{d.readings.map((r, i) => <button key={r.label} className={'chip small' + (i === pick ? ' on' : '')} aria-pressed={i === pick} onClick={() => setPick(i)}>{r.label}</button>)}</div>
        </>
      )}
      <div className="chips" role="radiogroup" aria-label="What to do with them">
        {modes.map((m) => <button key={m} role="radio" aria-checked={m === mode} className={'chip small' + (m === mode ? ' on' : '')} onClick={() => setMode(m)}>{MODE[m]}</button>)}
      </div>
      <div><b>{describe(reading.rule)}</b>{p?.total ? <span className="muted small"> · {p.total.toLocaleString()} card{p.total === 1 ? '' : 's'}</span> : null}</div>
      {reading.rule.decks && (() => {
        const now = decks.filter((x) => inDecks(x, reading.rule.decks));
        const names = now.slice(0, tuning.rules.deckNames).map((x) => x.name).join(', ');
        return <div className="small">{describeDecks(reading.rule.decks)}<span className="muted"> · {!now.length ? 'none of yours yet' : now.length > tuning.rules.deckNames ? `${names} and ${now.length - tuning.rules.deckNames} more` : names}</span></div>;
      })()}
      {!p && <Reading onRetry={retry} />}
      {p?.error && <div className="muted small">{p.error} <button className="link" onClick={retry}>Retry</button></div>}
      {none && <div className="muted small">No Commander cards match that.</div>}
      {tooMany && <div className="muted small">That's too many cards for one rule. Try something narrower.</div>}
      <div className="row">
        <button className="btn" disabled={!p || !!p.error || none || tooMany} onClick={() => onAdd({ ...reading.rule, mode })}>Add Rule</button>
        <button className="btn ghost" onClick={onCancel}>Cancel</button>
      </div>
      {!!p?.cards.length && <div className="rule-cards">{p.cards.map((c) => <CardImage key={c.name} card={c} zoom />)}</div>}
    </div>
  );
}
