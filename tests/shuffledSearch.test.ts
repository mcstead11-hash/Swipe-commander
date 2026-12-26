import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { card } from './fixtures';

// Random order in Free Swipe (Matt 2026-12-26: "I keep coming back and the flow is the exact same cards every time").
const TOTAL = 175 * 4 + 10;
const all = Array.from({ length: TOTAL }, (_, i) => card(`Card ${i}`));
let asked: number[] = [], fail = new Set<number>();
vi.mock('../src/data/cards', () => ({
  syntaxSearch: vi.fn(async (_q: string, _s: string, page: number, sort: { order?: string }) => {
    expect(sort.order).toBe('name'); // Scryfall has no random sort
    asked.push(page);
    if (fail.has(page)) return { cards: [], total: 0, error: 'down' };
    return { cards: all.slice((page - 1) * 175, page * 175), total: TOTAL, more: page < 5 };
  }),
}));
import { shuffledSearch } from '../src/data/shuffledSearch';
import { advancedSearch, emptyAdvanced } from '../src/engine/freeSwipe';

beforeEach(() => { asked = []; fail = new Set(); });
afterEach(() => vi.clearAllMocks());

const drain = async (next: ReturnType<typeof shuffledSearch>) => {
  const names: string[] = [];
  for (let n = 0; n < 20; n++) { const r = await next(); names.push(...r.cards.map((c) => c.name)); if (!r.more) break; }
  return names;
};

test('every match comes up once, and each page is asked for once', async () => {
  const names = await drain(shuffledSearch('is:commander', ''));
  expect(names).toHaveLength(TOTAL);
  expect(new Set(names).size).toBe(TOTAL);
  expect([...asked].sort()).toEqual([1, 2, 3, 4, 5]);
});
test('two visits start with different cards', async () => {
  const a = await shuffledSearch('x', '')(), b = await shuffledSearch('x', '')();
  expect(a.cards.slice(0, 10).map((c) => c.name)).not.toEqual(b.cards.slice(0, 10).map((c) => c.name));
});
test('one failed page is asked again and nothing is lost', async () => {
  const next = shuffledSearch('x', '', () => 0.5);
  fail = new Set([3]);
  const names: string[] = [];
  for (let n = 0; n < 20; n++) {
    const r = await next(); names.push(...r.cards.map((c) => c.name));
    if (asked.includes(3)) fail.clear();
    if (!r.more && !r.error) break;
  }
  expect(new Set(names).size).toBe(TOTAL);
});
test('Random has no direction', () => {
  expect(advancedSearch({ ...emptyAdvanced(), name: 'elf', order: 'random', dir: 'desc' })).toEqual({ q: 'name:elf', colors: [], order: 'random' });
});
