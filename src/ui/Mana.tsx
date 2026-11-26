import { GLYPHS } from './manaGlyphs';

/**
 * Real mana symbols, drawn inline as SVG so they work offline and need no font.
 * Colors follow the printed symbols (as Scryfall shows them), with the small
 * dark drop shadow the printed ones have.
 */
const FILL: Record<string, string> = {
  W: '#fffbd5', U: '#aae0fa', B: '#cbc2bf', R: '#f9aa8f', G: '#9bd3ae', C: '#ccc2c0', N: '#ccc2c0',
};
const INK = '#0d0f0f';
const COLORS = 'WUBRGC';

function Glyph({ k, cx, cy, scale }: { k: string; cx: number; cy: number; scale: number }) {
  const d = GLYPHS[k];
  if (!d) {
    // Anything without a glyph (½, ∞, HW…) falls back to its text.
    const size = (k.length > 1 ? 14 : 20) * scale / 0.6;
    return <text x={cx} y={cy} dy=".35em" textAnchor="middle" fontSize={size} fontWeight={700} fill={INK} fontFamily="system-ui, sans-serif">{k}</text>;
  }
  return <path d={d} fill={INK} transform={`translate(${cx - 16 * scale} ${cy - 16 * scale}) scale(${scale})`} />;
}

/** One mana symbol, given its inside text: "W", "2", "W/U", "2/W", "B/P", "T", "X"… */
export function ManaSymbol({ s, className = '' }: { s: string; className?: string }) {
  const sym = s.toUpperCase();
  const parts = sym.split('/');
  const phyrexian = parts.includes('P');
  const sides = parts.filter((p) => p !== 'P');
  const fillOf = (p: string) => FILL[COLORS.includes(p) && p.length === 1 ? p : 'N'];
  const hybrid = sides.length === 2;
  return (
    <svg className={'ms ' + className} viewBox="0 0 32 32" role="img" aria-label={`{${sym}}`}>
      <circle cx="15" cy="17" r="15" fill="#000" opacity=".85" />
      {hybrid ? (
        <>
          <path d="M26.6 4.4A15 15 0 0 0 5.4 25.6Z" fill={fillOf(sides[0])} />
          <path d="M26.6 4.4A15 15 0 0 1 5.4 25.6Z" fill={fillOf(sides[1])} />
          <Glyph k={phyrexian ? 'P' : sides[0]} cx={10.6} cy={9.6} scale={0.38} />
          <Glyph k={phyrexian ? 'P' : sides[1]} cx={21.4} cy={20.4} scale={0.38} />
        </>
      ) : (
        <>
          <circle cx="16" cy="15" r="15" fill={fillOf(sides[0] || 'N')} />
          <Glyph k={phyrexian ? 'P' : sides[0] || ''} cx={16} cy={15} scale={0.6} />
        </>
      )}
    </svg>
  );
}

/** A mana cost (first face only for split and double-faced cards) as a row of symbols. */
export function ManaCost({ cost, className = '' }: { cost: string; className?: string }) {
  const syms = cost.split(' // ')[0].match(/\{[^}]+\}/g) || [];
  if (!syms.length) return null;
  return (
    <span className={'mana ' + className} aria-label={cost}>
      {syms.map((raw, i) => <ManaSymbol key={i} s={raw.slice(1, -1)} />)}
    </span>
  );
}

/** Text with {…} symbols (oracle text, costs inside sentences) drawn as real symbols. */
export function ManaText({ text }: { text: string }) {
  const bits = text.split(/(\{[^}]+\})/);
  return <>{bits.map((b, i) => (/^\{[^}]+\}$/.test(b) ? <ManaSymbol key={i} s={b.slice(1, -1)} className="inline" /> : b))}</>;
}
