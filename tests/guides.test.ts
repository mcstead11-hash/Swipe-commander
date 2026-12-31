import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GUIDES, type GuideId } from '../src/config/guides';
import { tuning } from '../src/config/tuning';

const src = (f: string) => readFileSync(new URL(`../src/ui/${f}.tsx`, import.meta.url), 'utf8');
const text = (id: GuideId) => [GUIDES[id].title, GUIDES[id].lead, ...GUIDES[id].rows.map((r) => r.text)].join(' ');

describe('first-visit guides', () => {
  it('stay short, with icons that exist', () => {
    const icons = src('Icons');
    for (const [id, g] of Object.entries(GUIDES)) {
      expect(g.rows.length, id).toBeLessThanOrEqual(3);
      expect(new Set(g.rows.map((r) => r.icon)).size, id).toBe(g.rows.length); // the icon is also the row's key
      for (const r of g.rows) expect(r.text.length, r.text).toBeLessThanOrEqual(90);
      for (const i of [g.icon, ...g.rows.map((r) => r.icon)]) expect(icons, i).toMatch(new RegExp(`^  ${i}: '`, 'm'));
    }
  });

  it('are each shown by their screen', () => {
    const on: Record<GuideId, string> = { playtest: 'Playtest', refine: 'CutView', cut: 'CutView', lands: 'LandsView', stats: 'StatsView', free: 'FreeSwipe', challenge: 'Challenge' };
    for (const [id, f] of Object.entries(on)) expect(src(f), id).toMatch(new RegExp(`<Guide [^>]*${id}`));
  });

  // If one of these fails, a button or rule the guide names has changed: update src/config/guides.ts too.
  it('name buttons and rules the screens really have', () => {
    const named: [GuideId, string, string][] = [
      ['refine', 'Swipe for Replacements', 'CutView'], ['lands', 'Auto-Fill Basics', 'LandsView'],
      ['free', 'Swipe Right To', 'FreeSwipe'], ['challenge', 'Both', 'Challenge'], ['challenge', 'Cheater', 'Challenge'],
    ];
    for (const [id, words, f] of named) { expect(text(id)).toContain(words); expect(src(f)).toContain(words); }
    expect(src('CutView')).toContain("labels={{ left: 'Cut', right: 'Keep' }}");
    expect(tuning.lands.autoCutBasics.on).toBe(true);
  });
});
