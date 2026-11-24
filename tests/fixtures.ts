import type { Card, Deck, Settings, Baseline } from '../src/data/types';
import { tuning } from '../src/config/tuning';

export function card(name: string, p: Partial<Card> = {}): Card {
  return {
    name, id: name, oracleId: name, manaCost: '{2}', mv: 2, typeLine: 'Artifact', oracle: '', colors: [], identity: [],
    images: [], priceUsd: 1, edhrecRank: 1000, gameChanger: false, keywords: [], isLand: false, isMdfcLand: false,
    producedMana: [], legalCommander: true, scryfallUri: '', ...p,
  };
}
export function deck(p: Partial<Deck> = {}): Deck {
  return { id: 'd1', name: 'T', commanders: ['Cmdr'], bracket: 3, theme: '', cards: [], skipped: [], history: [], affinity: {},
    mode: 'build', createdAt: 0, updatedAt: 0, ...p };
}
export const settings: Settings = { collectionOn: false, collection: [], globalAffinity: {}, pickCounts: {} };
export const baseline: Baseline = { deckCount: 0, roles: {}, curve: tuning.defaults.curve, lands: 36, cardFrequency: {} };
