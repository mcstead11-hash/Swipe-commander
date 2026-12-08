import { describe, expect, it } from 'vitest';
import { dragIntent, keyAction } from '../src/ui/SwipeStack';

describe('keyboard swiping', () => {
  it('main feed: arrows add/skip, up is definitely yes, down/M maybe, Z/Backspace undo', () => {
    const o = { upStrong: true, undo: true };
    expect(keyAction('ArrowRight', o)).toBe('right');
    expect(keyAction('ArrowLeft', o)).toBe('left');
    expect(keyAction('ArrowUp', o)).toBe('strong');
    expect(keyAction('ArrowDown', o)).toBe('up');
    expect(keyAction('m', o)).toBe('up');
    expect(keyAction('z', o)).toBe('undo');
    expect(keyAction('Backspace', o)).toBe('undo');
    expect(keyAction('a', o)).toBeNull();
  });
  it('cut mode and Find Replacement: no up or maybe; no undo without a handler', () => {
    expect(keyAction('ArrowUp', { allowUp: false })).toBeNull();
    expect(keyAction('ArrowDown', { allowUp: false })).toBeNull();
    expect(keyAction('z', {})).toBeNull();
  });
  it('upgrade: up is its own move, down is not maybe', () => {
    expect(keyAction('ArrowUp', { upMaybe: false })).toBe('up');
    expect(keyAction('ArrowDown', { upMaybe: false })).toBeNull();
  });
});

describe('drag gestures', () => {
  const main = { up: true, down: true };
  it('main feed: up is its own move, down is Maybe', () => {
    expect(dragIntent(0, -120, main)).toBe('up');
    expect(dragIntent(0, 120, main)).toBe('down');
  });
  it('sideways wins over a diagonal, and short drags do nothing (taps stay taps)', () => {
    expect(dragIntent(100, 130, main)).toBe('right');
    expect(dragIntent(-100, -130, main)).toBe('left');
    expect(dragIntent(60, 130, main)).toBe('down');
    expect(dragIntent(4, 3, main)).toBeNull();
    expect(dragIntent(0, 80, main)).toBeNull();
  });
  it('cut mode, Find Replacement and Upgrade: no swipe-down Maybe', () => {
    expect(dragIntent(0, 120, { up: false, down: false })).toBeNull();
    expect(dragIntent(0, -120, { up: false, down: false })).toBeNull();
    expect(dragIntent(0, 120, { up: true, down: false })).toBeNull();
    expect(dragIntent(0, -120, { up: true, down: false })).toBe('up');
  });
});
