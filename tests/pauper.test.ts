import { describe, it, expect } from 'vitest';
import { trimCard, seedCards } from '../src/data/cards';
import { formatBlock, formatQuery, legalInPauper, isPauper, commanderQueryFor } from '../src/engine/pauper';
import { excluded } from '../src/engine/score';
import { bracketFlags, bracketStatus, deckStats } from '../src/engine/stats';
import { commanderQuery, partnerQuery } from '../src/engine/challenge';
import { planPackage } from '../src/engine/packages';
import { parsePdhrec } from '../src/sources/edhrec';
import { card, deck } from './fixtures';

// Pauper Commander (PDH): uncommon commander, the 99 printed at common (Scryfall legalities.paupercommander).
const sc = (name: string, p: Record<string, unknown> = {}) => ({ object: 'card', name, oracle_id: name, id: name, layout: 'normal', type_line: 'Instant', mana_cost: '{R}', cmc: 1, oracle_text: '', color_identity: ['R'], colors: ['R'], prices: {}, keywords: [], image_uris: {}, ...p });

describe('Pauper Commander', () => {
  it('reads PDH legality from Scryfall (commons legal, banned and uncommon-only not)', () => {
    expect(trimCard(sc('Lightning Bolt', { rarity: 'uncommon', legalities: { commander: 'legal', paupercommander: 'legal' } })).legalPauper).toBe(true);
    expect(trimCard(sc('Rhystic Study', { legalities: { commander: 'legal', paupercommander: 'banned' } })).legalPauper).toBe(false);
    expect(trimCard(sc('Sol Ring', { legalities: { commander: 'legal', paupercommander: 'not_legal' } })).legalPauper).toBe(false);
  });

  it('falls back to rarity for cards cached before PDH legality was stored; basics always fine', () => {
    expect(legalInPauper(card('Old Common', { rarity: 'common' }))).toBe(true);
    expect(legalInPauper(card('Old Rare', { rarity: 'rare' }))).toBe(false);
    expect(legalInPauper(card('Mountain', { typeLine: 'Basic Land — Mountain', isLand: true, rarity: 'rare', legalPauper: false }))).toBe(true);
    // A stored answer wins over the default printing's rarity (Lightning Bolt's default printing is uncommon).
    expect(legalInPauper(card('Bolt', { rarity: 'uncommon', legalPauper: true }))).toBe(true);
  });

  it('feeds, Finish and swaps (excluded) only offer commons in a PDH deck, and still everything in regular decks', () => {
    const pdh = deck({ format: 'pauper', commanders: ['Uncommon Guy'] });
    const reg = deck({ commanders: ['Uncommon Guy'] });
    const rare = card('Rare Thing', { rarity: 'rare', legalPauper: false });
    const common = card('Common Thing', { rarity: 'common', legalPauper: true });
    // Legal in PDH but banned in regular Commander: PDH follows its own list.
    const pdhOnly = card('PDH Only', { rarity: 'common', legalPauper: true, legalCommander: false });
    expect(excluded(rare, pdh, deckStats(pdh), ['R'])).toBe('not legal');
    expect(excluded(common, pdh, deckStats(pdh), ['R'])).toBeNull();
    expect(excluded(pdhOnly, pdh, deckStats(pdh), ['R'])).toBeNull();
    expect(excluded(rare, reg, deckStats(reg), ['R'])).toBeNull();
    expect(formatBlock(rare, pdh)).toMatch(/common/);
    expect(formatBlock(rare, reg)).toBeNull();
  });

  it('searches use f:paupercommander, commander pickers is:paupercommander', () => {
    expect(isPauper(deck({ format: 'pauper' }))).toBe(true);
    expect(formatQuery(deck({ format: 'pauper' }))).toBe('f:paupercommander');
    expect(formatQuery(deck())).toBe('f:commander');
    expect(commanderQueryFor(true)).toBe('is:paupercommander');
    expect(commanderQuery({ colors: ['G'], exactColors: false, pauper: true })).toBe('is:paupercommander id<=g');
    expect(commanderQuery({ colors: [], exactColors: false })).toBe('is:commander legal:commander');
    const partner = card('Partner Pal', { oracle: 'Partner', keywords: ['Partner'] });
    expect(partnerQuery(partner, { colors: [], exactColors: false, pauper: true })).toContain('is:paupercommander');
  });

  it('has no brackets: no bracket flags or problems', () => {
    const pdh = deck({ format: 'pauper', bracket: 1 });
    const gc = card('Big Deal', { gameChanger: true });
    const stats = deckStats(pdh);
    const status = bracketStatus(pdh, stats, []);
    expect(status.within).toBe(true);
    expect(bracketFlags(gc, pdh, stats, status, [])).toEqual([]);
  });

  it('packages leave out cards that were never commons, and say so', () => {
    seedCards([card('Common Rock', { legalPauper: true, rarity: 'common' }), card('Sol Ring', { legalPauper: false, rarity: 'uncommon' })]);
    const plan = planPackage({ id: 'p', name: 'Rocks', cards: ['Common Rock', 'Sol Ring'], updatedAt: 0 }, deck({ format: 'pauper' }), ['R']);
    expect(plan.add.map((c) => c.name)).toEqual(['Common Rock']);
    expect(plan.notCommon).toEqual(['Sol Ring']);
  });

  it('parses PDHREC commander pages into synergy and inclusion', () => {
    const html = `<div>Tatyova, Benthic Druid <br> In 786 decks.</div>
      <a\n    class="gallery-item"\n    synergy="0.7087"\n    popularity="597"\n    typeline="Creature"\n    >\n    <img\n      loading="lazy"\n      alt="Sakura-Tribe Scout"\n      src="x.jpg">
      <a class="gallery-item" synergy="-0.05" popularity="700" typeline="Land"><img alt="Evolving Wilds" src="y.jpg">
      <a class="gallery-item" synergy="0.2" popularity="10"><img alt="Kodama&#39;s Reach" src="z.jpg">`;
    const page = parsePdhrec(html)!;
    expect(page.cards.map((c) => c.name)).toEqual(['Sakura-Tribe Scout', 'Evolving Wilds', "Kodama's Reach"]);
    expect(page.cards[0].synergy).toBeCloseTo(0.7087);
    expect(page.cards[0].inclusion).toBeCloseTo(597 / 786);
    expect(parsePdhrec('<html>nothing</html>')).toBeNull();
  });
});
