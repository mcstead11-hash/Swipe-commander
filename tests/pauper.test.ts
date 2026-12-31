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
    expect(commanderQuery({ colors: ['G'], exactColors: false, pauper: true })).toBe('is:paupercommander -is:meldresult id<=g');
    expect(commanderQuery({ colors: [], exactColors: false })).toBe('is:commander legal:commander -is:meldresult');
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

describe('Pauper Commander printings', () => {
  const orig = globalThis.fetch;
  it('shows the cheapest paper common for the 99 and an uncommon for commanders, prices and exports them', async () => {
    const { tuning } = await import('../src/config/tuning');
    const { refreshPdhPrints, needPauperLegality, shown, cached } = await import('../src/data/cards');
    const { priceOf } = await import('../src/engine/budget');
    const { exportText } = await import('../src/engine/importExport');
    const { exportPrinting } = await import('../src/engine/pauper');
    tuning.network.retryBaseMs = 1;
    tuning.network.scryfallDelayMs = 0;
    tuning.network.scryfallLimitedGapMs = 0;
    seedCards([
      card('Shipwreck Dowser', { set: 'fdn', rarity: 'uncommon', images: ['fdn.jpg'], priceUsd: 0.21, legalPauper: true }),
      card('Tatyova, Benthic Druid', { set: 'dom', rarity: 'uncommon', images: ['dom.jpg'], priceUsd: 0.5 }),
    ]);
    const queries: string[] = [];
    globalThis.fetch = (async (url: string) => {
      const q = decodeURIComponent(new URL(url).searchParams.get('q') || '');
      queries.push(q);
      const raw = q.includes('r:uncommon')
        ? { name: 'Tatyova, Benthic Druid', set: 'cmm', collector_number: '360', rarity: 'uncommon', image_uris: { normal: 'cmm-taty.jpg' }, prices: { usd: '0.22' } }
        : { name: 'Shipwreck Dowser', set: 'cmm', collector_number: '123', rarity: 'common', image_uris: { normal: 'cmm.jpg' }, prices: { usd: '0.17' } };
      return new Response(JSON.stringify({ data: [{ object: 'card', id: raw.set + raw.name, oracle_id: raw.name, type_line: 'Creature', legalities: {}, keywords: [], ...raw }], has_more: false }), { status: 200 });
    }) as typeof fetch;
    try {
      const changed = await refreshPdhPrints(['Shipwreck Dowser'], ['Tatyova, Benthic Druid'], 'usd', 1000);
      expect(changed).toBe(2);
      expect(queries.some((q) => q.includes('r:common') && q.includes('game:paper') && q.includes('prefer:usd-low'))).toBe(true);
      const dowser = cached('Shipwreck Dowser')!;
      needPauperLegality(false);
      expect(shown(dowser).images[0]).toBe('fdn.jpg'); // regular decks: default printing
      needPauperLegality(true, ['Tatyova, Benthic Druid']);
      expect(shown(dowser).images[0]).toBe('cmm.jpg');
      expect(shown(dowser).rarity).toBe('common');
      expect(shown(cached('Tatyova, Benthic Druid')!).images[0]).toBe('cmm-taty.jpg');
      expect(priceOf(dowser)).toBe(0.17);
      const pdh = deck({ format: 'pauper', commanders: ['Tatyova, Benthic Druid'] });
      const text = exportText(pdh.commanders, [{ name: 'Shipwreck Dowser', qty: 1 }], 'moxfield', undefined, exportPrinting(pdh));
      expect(text).toContain('1 Shipwreck Dowser (CMM) 123');
      expect(text).toContain('1 Tatyova, Benthic Druid (CMM) 360');
      expect(exportText(pdh.commanders, [{ name: 'Shipwreck Dowser', qty: 1 }], 'moxfield')).toContain('1 Shipwreck Dowser\n');
      // Looked up already: not asked again until the week is up.
      queries.length = 0;
      await refreshPdhPrints(['Shipwreck Dowser'], ['Tatyova, Benthic Druid'], 'usd', 2000);
      expect(queries).toEqual([]);
    } finally {
      globalThis.fetch = orig;
      needPauperLegality(false);
    }
  });
});

describe('Pauper Commander printings in the swipe feed', () => {
  it('knows which cards still need their common printing looked up', async () => {
    const { pdhPrintKnown, needPauperLegality } = await import('../src/data/cards');
    seedCards([card('Boros Signet', { rarity: 'uncommon' }), card('Ghost Card', { rarity: 'common', pdhPrintAt: Math.max(Date.now(), Date.UTC(2026, 11, 12, 16)), pdhPrint: null })]);
    needPauperLegality(true, ['Caparocti Sunborn']);
    try {
      expect(pdhPrintKnown(card('Boros Signet'))).toBe(false);
      expect(pdhPrintKnown(card('Ghost Card'))).toBe(true); // looked up, no paper common: keeps its default printing
      expect(pdhPrintKnown(card('Mountain'))).toBe(true);
    } finally { needPauperLegality(false); }
  });
});

describe('Pauper Commander printing lookup races', () => {
  const orig = globalThis.fetch;
  it('still finds the printing when the cached card is replaced while the search runs (Boros Signet)', async () => {
    const { tuning } = await import('../src/config/tuning');
    const { refreshPdhPrints, cached } = await import('../src/data/cards');
    tuning.network.retryBaseMs = 1;
    tuning.network.scryfallDelayMs = 0;
    tuning.network.scryfallLimitedGapMs = 0;
    seedCards([card('Boros Signet', { set: 'tdc', rarity: 'uncommon', images: ['tdc.jpg'] })]);
    globalThis.fetch = (async () => {
      // A background refresh swaps in a fresher copy of the card mid-search.
      seedCards([card('Boros Signet', { set: 'tdc', rarity: 'uncommon', images: ['tdc.jpg'], priceUsd: 2 })]);
      const raw = { object: 'card', id: 'cmr-signet', name: 'Boros Signet', oracle_id: 'bs', set: 'cmr', collector_number: '334', rarity: 'common', type_line: 'Artifact', legalities: {}, keywords: [], image_uris: { normal: 'cmr.jpg' }, prices: { usd: '0.60' } };
      return new Response(JSON.stringify({ data: [raw], has_more: false }), { status: 200 });
    }) as typeof fetch;
    try {
      await refreshPdhPrints(['Boros Signet'], [], 'usd', Date.UTC(2026, 11, 13));
      expect(cached('Boros Signet')!.pdhPrint?.set).toBe('cmr');
      expect(cached('Boros Signet')!.priceUsd).toBe(2); // written onto the fresher copy
    } finally { globalThis.fetch = orig; }
  });

  it('asks again about "no common printing" answers saved before the fix', async () => {
    const { pdhPrintKnown, needPauperLegality } = await import('../src/data/cards');
    seedCards([card('Old None', { pdhPrint: null, pdhPrintAt: Date.UTC(2026, 11, 10) })]);
    needPauperLegality(true, []);
    try { expect(pdhPrintKnown(card('Old None'))).toBe(false); } finally { needPauperLegality(false); }
  });
});
