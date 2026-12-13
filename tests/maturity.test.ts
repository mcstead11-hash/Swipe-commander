import { describe, it, expect } from 'vitest';
import { hasNews } from '../src/engine/news';
import { failedSites, loadWarningText, emptyFeedText } from '../src/engine/outage';
import { CHANGES, LATEST_CHANGE } from '../src/content/changes';
import { HELP } from '../src/content/help';
import { STATIC_PAGES, FAN_CONTENT } from '../src/content/pages';

describe("What's New dot", () => {
  it('shows for returning people until the latest entry is opened', () => {
    expect(hasNews(undefined, 2, '2026-12-13')).toBe(true);
    expect(hasNews('2026-12-12', 2, '2026-12-13')).toBe(true);
    expect(hasNews('2026-12-13', 2, '2026-12-13')).toBe(false);
  });
  it('never for someone with no decks yet', () => {
    expect(hasNews(undefined, 0, '2026-12-13')).toBe(false);
  });
  it('entries are newest first with unique date ids', () => {
    const ids = CHANGES.map((r) => r.id);
    expect(ids).toEqual([...ids].sort().reverse());
    expect(new Set(ids).size).toBe(ids.length);
    expect(LATEST_CHANGE).toBe(ids[0]);
    for (const id of ids) expect(id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('outage wording', () => {
  it('names the card sites that failed', () => {
    expect(failedSites(['goal', 'edhrec', 'scryfall'])).toEqual(['Scryfall', 'EDHREC']);
    expect(loadWarningText(['edhrec'], true)).toBe("EDHREC is slow to answer. Some suggestions didn't load.");
    expect(loadWarningText(['edhrec', 'spellbook', 'scryfall'], true)).toMatch(/^Scryfall, EDHREC and Commander Spellbook are slow/);
    expect(loadWarningText([], true)).toBe("Some suggestions didn't load.");
    expect(emptyFeedText(['edhrec'], true)).toBe("Couldn't reach EDHREC.");
  });
  it('says offline first', () => {
    expect(emptyFeedText(['edhrec'], false)).toMatch(/offline/);
    expect(loadWarningText(['edhrec'], false)).toMatch(/offline/);
  });
});

describe('help copy matches the app', () => {
  it('teaches the current gestures and stamp names', async () => {
    const { MARKS } = await import('../src/ui/SwipeStack');
    const swipe = HELP.flatMap((s) => s.items).find((i) => i.q === 'How do I swipe?')!.a;
    expect(swipe).toMatch(/right adds/i);
    expect(swipe).toMatch(/left skips/i);
    expect(swipe).toMatch(/down saves it to your maybe/i);
    expect(swipe).toMatch(/swipe up \(or hold add\)/i);
    expect(swipe).toMatch(/hold skip/i);
    for (const m of Object.values(MARKS)) if (m.title !== 'Maybe') expect(swipe).toContain(m.title);
  });
});

describe('public pages', () => {
  it('render with the Fan Content notice, links to each other and escaped text', () => {
    for (const [file, render] of Object.entries(STATIC_PAGES)) {
      const html = render('https://example.com/');
      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain(`https://example.com/${file}`);
      expect(html).toContain('Not approved or endorsed by Wizards');
      expect(html).toContain('./privacy.html');
      expect(html).not.toMatch(/<script/i);
    }
    expect(FAN_CONTENT).toContain('©Wizards of the Coast LLC');
    expect(STATIC_PAGES['help.html']('/')).toContain('Help &amp; FAQ');
  });
});
