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

describe('no sideways panning', () => {
  // Matt 2026-12-21: on phones the deck screens could be dragged off to the right (the hidden hammer and the
  // 5-color pip line stuck out), and card swipes then got in the way of getting back.
  it('.content never scrolls horizontally', () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({ sel: m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim(), body: m[2] }));
    expect(rules.some((r) => r.sel === '.content' && /overflow-x:\s*hidden/.test(r.body))).toBe(true);
    expect(rules.some((r) => /(^|,)\s*\.content\s*(,|$)/.test(r.sel) && /overflow(-x)?:\s*(auto|scroll|visible)/.test(r.body) && !/overflow-y/.test(r.body))).toBe(false);
  });
});

describe('installed on an iPhone (iOS 26)', () => {
  // Matt 2026-12-31: a strip as tall as the status bar sat empty under the tab bar on every screen.
  it('asks for the whole screen, and nothing stops the page growing', () => {
    expect(css).toMatch(/@media \(display-mode: standalone\)[^{]*\{\s*html \{ min-height: min\(100lvh, calc\(100% \+ env\(safe-area-inset-top\)\)\); \}/);
    const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)];
    const root = rules.filter((m) => m[1].split(',').some((s) => /^(html|body)$/.test(s.trim())));
    expect(root.length).toBeGreaterThan(0);
    for (const m of root) expect(m[2]).not.toMatch(/overflow(-y)?:\s*(hidden|clip)/);
  });
});
