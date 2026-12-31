import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The low-key animations (CLAUDE.md, "Motion"): off with reduced motion, and they play once so phones go back to idle.
const css = readFileSync(new URL('../src/ui/styles.css', import.meta.url), 'utf8');
const motion = css.slice(css.indexOf('───────── Motion')).replace(/^[\s\S]*?\*\//, '');

describe('motion', () => {
  it('only animates when reduced motion is off', () => {
    const outside = motion.replace(/@media \(prefers-reduced-motion: no-preference\)[^{]*\{[\s\S]*?\n\}/g, '').replace(/@keyframes .*/g, '');
    expect(motion).toContain('prefers-reduced-motion: no-preference');
    expect(outside.trim()).toBe('');
  });
  it('never loops', () => expect(motion).not.toMatch(/infinite/));
  it('moves and fades only, so nothing shifts the page', () => {
    for (const [, body] of motion.matchAll(/@keyframes [\w-]+ \{(.*)\}/g))
      for (const [, prop] of body.matchAll(/([\w-]+):/g)) expect(['transform', 'opacity']).toContain(prop);
  });
});
