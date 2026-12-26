import { tuning } from '../config/tuning';

/**
 * How many lands a deck should have: − 38 +, for one deck. `value` unset = the suggested number, which follows
 * the deck's curve; any number you pick stays put until Use Suggested. `have` puts the current count in front.
 */
export function LandTarget({ value, suggested, onChange, have }: { value?: number; suggested: number; onChange: (n: number | undefined) => void; have?: string }) {
  const { min, max } = tuning.lands.pick;
  const n = value ?? suggested;
  const step = (by: number) => onChange(Math.min(max, Math.max(min, n + by)));
  return (
    <div className="land-target">
      {have !== undefined && <><b className="lt-have">{have}</b> /</>}
      <span className="lt-step" role="group" aria-label="Land target">
        <button type="button" onClick={() => step(-1)} disabled={n <= min} aria-label="One fewer land">−</button>
        <b aria-live="polite">{n}</b>
        <button type="button" onClick={() => step(1)} disabled={n >= max} aria-label="One more land">+</button>
      </span>
      lands
      {value !== undefined && value !== suggested && <button type="button" className="link small lt-reset" onClick={() => onChange(undefined)}>Use Suggested ({suggested})</button>}
    </div>
  );
}
