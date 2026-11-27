import { useEffect, useState } from 'react';
import { parseMoney, symbol } from '../engine/budget';

/**
 * A price field in your currency. Keeps what you type ("2.", "2,50", "$40") while you type and
 * hands back the parsed amount, or undefined when empty / zero / not a number (= no cap).
 */
export function MoneyInput({ label, value, onChange }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void }) {
  const [text, setText] = useState(value != null ? String(value) : '');
  // Follow changes made elsewhere (sync, another screen) without fighting the typing.
  useEffect(() => {
    if (parseMoney(text) !== value) setText(value != null ? String(value) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const bad = text.trim() !== '' && parseMoney(text) == null && !/^\s*[$€]?\s*0*([.,]0*)?\s*$/.test(text);
  return (
    <label className="field">{label} {symbol()}
      <input className="input" inputMode="decimal" value={text} onChange={(e) => { setText(e.target.value); onChange(parseMoney(e.target.value)); }} />
      {bad && <span className="muted small">Not a number, so no cap</span>}
    </label>
  );
}
