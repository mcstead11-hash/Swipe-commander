import { describe, it, expect, afterEach } from 'vitest';
import { tuning } from '../src/config/tuning';
import { seedCards } from '../src/data/cards';
import { useStore } from '../src/state/store';
import { card } from './fixtures';

const orig = globalThis.fetch;
afterEach(() => { globalThis.fetch = orig; });
tuning.network.retryBaseMs = 1;
tuning.network.scryfallDelayMs = 0;
tuning.network.scryfallLimitedGapMs = 0;

describe('opening a deck while the card sites are down', () => {
  it('says some suggestions did not load, so you can retry', async () => {
    seedCards([card('Warn Cmdr', { identity: ['G'], typeLine: 'Legendary Creature — Elf' })]);
    globalThis.fetch = (async () => new Response('busy', { status: 503 })) as typeof fetch;
    const s = useStore.getState();
    const d = s.createDeck({ commanders: ['Warn Cmdr'] });
    await s.openDeck(d.id);
    expect(useStore.getState().loadWarning).toBe(true);
  });
});
