import type { Color } from '../data/types';
import { colorName } from '../engine/stats';
import { ManaSymbol } from './Mana';

/** Tolabow's Rulebreaker: instants and sorceries may use one more color. Any = the first off-color one you add decides. */
export function RuleColor({ own, value, onChange }: { own: readonly string[]; value?: Color; onChange: (c: Color | undefined) => void }) {
  return (
    <div className="chips" role="group" aria-label="Extra color">
      <button type="button" className={'chip' + (value ? '' : ' on')} aria-pressed={!value} onClick={() => onChange(undefined)}>Any</button>
      {(['W', 'U', 'B', 'R', 'G'] as Color[]).filter((c) => !own.includes(c)).map((c) => (
        <button type="button" key={c} className={'chip' + (value === c ? ' on' : '')} aria-pressed={value === c} aria-label={colorName(c)} onClick={() => onChange(c)}><ManaSymbol s={c} className="inline" /></button>
      ))}
    </div>
  );
}
