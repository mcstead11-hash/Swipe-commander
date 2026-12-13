import { describe, it, expect } from 'vitest';
import { recordVersion, cardsAt, diffCards, versionSummary } from '../src/engine/versions';
import type { DeckCard } from '../src/data/types';

const c = (name: string, qty = 1, board: 'main' | 'maybe' = 'main'): DeckCard => ({ name, qty, board, addedBy: 'swipe' });
const cfg = { foldMs: 1000, keep: 5 };

describe('deck version history', () => {
  it('diffs adds, cuts, copies and board moves', () => {
    expect(diffCards([c('A'), c('B'), c('Rats', 5)], [c('A'), c('Rats', 7), c('B', 1, 'maybe')]).sort()).toEqual([
      ['B', 'main', -1], ['B', 'maybe', 1], ['Rats', 'main', 2],
    ].sort());
  });

  it('folds edits close together into one version and starts a new one after a gap', () => {
    let v = recordVersion(undefined, [], [c('A')], 0, undefined, cfg);
    v = recordVersion(v, [c('A')], [c('A'), c('B')], 500, undefined, cfg);
    expect(v).toHaveLength(1);
    expect(v![0].lines).toHaveLength(2);
    v = recordVersion(v, [c('A'), c('B')], [c('B')], 5000, undefined, cfg);
    expect(v).toHaveLength(2);
    expect(versionSummary(v![1]).cut).toEqual(['A']);
  });

  it('drops a version whose changes were all undone', () => {
    let v = recordVersion(undefined, [], [c('A')], 0, undefined, cfg);
    v = recordVersion(v, [c('A')], [c('A'), c('B')], 5000, undefined, cfg);
    v = recordVersion(v, [c('A'), c('B')], [c('A')], 5500, undefined, cfg);
    expect(v).toHaveLength(1);
  });

  it('rebuilds any older list from today and restoring is itself a version', () => {
    const lists = [[c('A')], [c('A'), c('B')], [c('B'), c('C', 2)], [c('C', 3), c('D', 1, 'maybe')]];
    let v = recordVersion(undefined, [], lists[0], 0, undefined, cfg);
    for (let i = 1; i < lists.length; i++) v = recordVersion(v, lists[i - 1], lists[i], i * 5000, undefined, cfg);
    const deck = { cards: lists[3], versions: v };
    for (let i = 0; i < lists.length; i++) expect(diffCards(cardsAt(deck, i), lists[i])).toEqual([]);
    const back = cardsAt(deck, 1);
    const v2 = recordVersion(v, lists[3], back, 15_500, v![1].at, cfg);
    expect(v2).toHaveLength(5); // never folds into the last edit
    expect(v2![4].restoredTo).toBe(v![1].at);
    expect(diffCards(cardsAt({ cards: back, versions: v2 }, 3), lists[3])).toEqual([]);
  });

  it('keeps only the newest versions', () => {
    let v = recordVersion(undefined, [], [c('X0')], 0, undefined, cfg);
    for (let i = 1; i < 9; i++) v = recordVersion(v, [c('X' + (i - 1))], [c('X' + i)], i * 5000, undefined, cfg);
    expect(v).toHaveLength(5);
  });
});
