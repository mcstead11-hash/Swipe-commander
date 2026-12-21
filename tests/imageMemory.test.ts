import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { warm, warmCap, warmedCount, setImageFactory, releaseImage, BLANK_IMG } from '../src/ui/imageMemory';

class FakeImg { src = ''; decoding = ''; }

describe('swipe picture memory (iPhone tab crashes on fast swiping)', () => {
  it('keeps only a few pictures decoded ahead and lets go of the rest', () => {
    const made: FakeImg[] = [];
    setImageFactory(() => { const i = new FakeImg(); made.push(i); return i; });
    for (let i = 0; i < 200; i++) warm(`https://cards.scryfall.io/normal/${i}.jpg`);
    expect(warmedCount()).toBe(warmCap());
    expect(warmCap()).toBeLessThanOrEqual(6);
    const live = made.filter((m) => m.src !== BLANK_IMG);
    expect(live).toHaveLength(warmCap()); // every dropped picture was released, not left for the GC
  });
  it('warming the same picture again reuses it', () => {
    const made: FakeImg[] = [];
    setImageFactory(() => { const i = new FakeImg(); made.push(i); return i; });
    warm('a'); warm('b'); warm('a');
    expect(made).toHaveLength(2);
  });
  it('releaseImage tolerates nothing', () => { expect(() => releaseImage(null)).not.toThrow(); });
  it('the swipe card never makes throwaway Image() objects or keeps its own cache', () => {
    const src = readFileSync('src/ui/SwipeStack.tsx', 'utf8');
    expect(src).not.toMatch(/new Image\(/);
    expect(src).toMatch(/ref=\{imgRef\}/);
  });
  it('phones get no blur or blend on the swipe card pills and strike flash', () => {
    const css = readFileSync('src/ui/styles.css', 'utf8');
    const phone = css.slice(css.indexOf('@media (pointer: coarse), (max-width: 699px) {'));
    const block = phone.slice(0, phone.indexOf('\n}\n'));
    for (const sel of ['.price-tag', '.card-tag', '.deck-toolbar', '.feedback-fab']) expect(block).toContain(sel);
    expect(block).toMatch(/\.strike-flash \{ mix-blend-mode: normal; \}/);
  });
});

describe('no background sparks behind any swipe stack (iPhone tab crash on the Lands tab, 2026-12-21)', () => {
  it('every swipe stack turns the sparks off, not just the Swipe tab', () => {
    const stack = readFileSync('src/ui/SwipeStack.tsx', 'utf8');
    expect(stack).toMatch(/useEmbersOff\(\);/);
    const embers = readFileSync('src/ui/ForgeEmbers.tsx', 'utf8');
    expect(embers).toMatch(/attributeFilter: \['data-embers', 'data-swiping'\]/);
    expect(embers).toMatch(/else if \(embersHeldOff\(\)\) stopTimer/);
  });
  it('phones draw the hammer without filters, and the idle hammer is hidden', () => {
    const css = readFileSync('src/ui/styles.css', 'utf8');
    const phone = css.slice(css.indexOf('@media (pointer: coarse), (max-width: 699px) {'));
    expect(phone.slice(0, phone.indexOf('\n}\n'))).toMatch(/\.hammer \{ filter: none; \}/);
    expect(readFileSync('src/ui/SwipeStack.tsx', 'utf8')).toMatch(/opacity: 0, visibility: 'hidden' \}/);
  });
});
