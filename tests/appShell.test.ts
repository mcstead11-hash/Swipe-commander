import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Deck screens (.app) must stay position: fixed so the tab bar sits at the bottom of the screen.
// Guards against a broader #root > ... rule out-ranking the .app pin, as happened in PR 141.
const css = readFileSync(new URL('../src/ui/styles.css', import.meta.url), 'utf8');

function specificity(sel: string): [number, number, number] {
  const ids = (sel.match(/#[\w-]+/g) || []).length;
  const classes = (sel.match(/\.[\w-]+|:not|\[[^\]]+\]/g) || []).length - (sel.match(/:not/g) || []).length;
  const els = (sel.replace(/\([^)]*\)/g, '').match(/(^|[\s>+~])[a-z][\w-]*/gi) || []).length;
  return [ids, classes, els];
}
const cmp = (a: number[], b: number[]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

describe('app shell pinning', () => {
  it('the fixed .app rule out-ranks any #root child position rule', () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m, i) => ({ sel: m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim(), body: m[2], i }));
    const pin = rules.filter((r) => /#root\s*>\s*\.app/.test(r.sel) && /position:\s*fixed/.test(r.body)).pop();
    expect(pin).toBeTruthy();
    for (const r of rules) {
      if (r === pin || !/position:\s*(relative|static|absolute)/.test(r.body)) continue;
      for (const sel of r.sel.split(',').map((s) => s.trim())) {
        if (!/^#root\s*>\s*:not/.test(sel)) continue;
        const c = cmp(specificity(pin!.sel), specificity(sel));
        expect(c > 0 || (c === 0 && pin!.i > r.i), `${pin!.sel} vs ${sel}`).toBe(true);
      }
    }
  });
});
