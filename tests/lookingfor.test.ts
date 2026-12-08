import { describe, it, expect } from 'vitest';
import { seedCards } from '../src/data/cards';
import { steeringFeatures } from '../src/engine/roles';
import { cardSimilarity, keyPhrases } from '../src/engine/similar';
import { lookingForQueries } from '../src/sources/lookingFor';
import { rank } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { card, deck, settings, baseline } from './fixtures';

const horobi = card('Tribute to Horobi // Echo of Death\'s Wail', {
  typeLine: 'Enchantment — Saga // Enchantment Creature — Spirit', identity: ['B'], keywords: ['Flying', 'Haste', 'Transform'],
  oracle: "(As this Saga enters and after your draw step, add a lore counter.)\nI, II — Each opponent creates a 1/1 black Rat creature token with \"This creature can't block.\"\nIII — Exile this Saga, then return it to the battlefield transformed under your control.\n//\nFlying, haste\nWhen Echo of Death's Wail enters, gain control of all Rat tokens.\nWhenever Echo of Death's Wail attacks, you may sacrifice another creature. If you do, draw a card.",
});
const horse = card('Akroan Horse', {
  typeLine: 'Artifact Creature — Horse', keywords: ['Defender'],
  oracle: 'Defender\nWhen Akroan Horse enters, an opponent gains control of it.\nAt the beginning of each upkeep, the controller of Akroan Horse creates a 1/1 white Soldier creature token.',
});
const donate = card('Donate', { typeLine: 'Sorcery', identity: ['U'], oracle: 'Target player gains control of target permanent you control.' });
const forcedFruition = card('Hunted Gift', { typeLine: 'Enchantment', oracle: 'At the beginning of each upkeep, target opponent creates a 1/1 white Soldier creature token. Whenever a creature an opponent controls dies, draw a card.' });
const otherHorse = card('Plain Horse', { typeLine: 'Creature — Horse', oracle: 'Vigilance' });
const rats = card('Rat Lord', { typeLine: 'Creature — Rat', identity: ['B'], oracle: 'Other Rats you control get +1/+1.' });
const thief = card('Act of Theft', { typeLine: 'Sorcery', identity: ['R'], oracle: 'Gain control of target creature until end of turn. Untap it. It gains haste. You may sacrifice it.' });
seedCards([horobi, horse, donate, forcedFruition, otherHorse, rats, thief]);

describe('🎯 steering reads mechanics, not creature types', () => {
  it('Akroan Horse is about giving opponents things, not horses', () => {
    const f = steeringFeatures(horse);
    expect(f).toContain('theme:gifts');
    expect(f).not.toContain('sub:horse');
    expect(cardSimilarity(donate, horse)).toBeGreaterThan(cardSimilarity(otherHorse, horse));
    expect(cardSimilarity(forcedFruition, horse)).toBeGreaterThan(cardSimilarity(otherHorse, horse));
  });
  it('Tribute to Horobi steers to gifts, stealing, sacrifice, sagas and flip cards, not rats', () => {
    const f = steeringFeatures(horobi);
    for (const x of ['theme:gifts', 'theme:theft', 'theme:sacrifice', 'theme:sagas']) expect(f).toContain(x);
    expect(f).not.toContain('theme:transform'); // a card layout isn't a deck direction
    expect(f).not.toContain('sub:spirit');
    expect(cardSimilarity(thief, horobi)).toBeGreaterThan(cardSimilarity(rats, horobi));
    expect(lookingForQueries(horobi).join(' ')).not.toMatch(/t:rat|t:spirit/);
  });
  it('key phrases are readable', () => {
    expect(keyPhrases(horse).join(' | ')).toMatch(/opponent gains control of it/);
  });
  it('a 🎯 card pulls similar mechanics above same-type cards in the feed', () => {
    const d = deck({ commanders: [], vision: { picks: [horse.name], features: [], perfect: [horse.name] } });
    const r = rank([otherHorse, forcedFruition, donate], new Map(), { deck: d, stats: deckStats(d), baseline, settings }, ['W', 'U', 'B', 'R', 'G']);
    expect(r[r.length - 1].card.name).toBe('Plain Horse');
    expect(r[0].reasons[0]).toMatch(/Like your 🎯 Akroan Horse/);
  });
});
import { lookupOtags } from '../src/engine/otags';
import { addCardOtags, otagsOf } from '../src/engine/roles';
import { tuning } from '../src/config/tuning';
import { themeOtags } from '../src/engine/themes';
tuning.network.scryfallLimitedGapMs = 0; // no need to pace the fake Scryfall

describe('🎯 Scryfall otags lead', () => {
  it('finds a card\'s otags by group-testing searches', async () => {
    const orig = globalThis.fetch;
    const queries: string[] = [];
    // Fake Scryfall: Akroan Horse has otag:donate and otag:synergy-token, nothing else.
    globalThis.fetch = (async (u: string) => {
      const q = decodeURIComponent(new URL(u).searchParams.get('q') || '');
      queries.push(q);
      const has = ['donate', 'synergy-token'].some((t) => new RegExp(`otag:${t}(\\b|\\)|$)`).test(q));
      return has ? new Response(JSON.stringify({ data: [{ name: 'Akroan Horse', id: 'h', oracle_id: horse.oracleId, type_line: horse.typeLine, oracle_text: horse.oracle, cmc: 4, legalities: { commander: 'legal' } }], has_more: false }))
        : new Response('{}', { status: 404 });
    }) as typeof fetch;
    try {
      const tags = await lookupOtags(horse);
      expect(tags.sort()).toEqual(['donate', 'synergy-token']);
      expect(queries.length).toBeLessThan(new Set([...tuning.lookingFor.otags, ...themeOtags()]).size / 2); // group testing: far fewer searches than tags
      expect(otagsOf(horse)).toContain('donate');
    } finally { globalThis.fetch = orig; }
  });
  it('shared otags dominate similarity', () => {
    addCardOtags('Donate', ['donate']);
    addCardOtags('Plain Horse', []);
    expect(cardSimilarity(donate, horse)).toBeGreaterThan(0.4);
    expect(cardSimilarity(donate, horse)).toBeGreaterThan(cardSimilarity(otherHorse, horse) * 2);
  });
});


import { heuristicRoles } from '../src/engine/roles';
describe('roles on spell // land cards', () => {
  it('Fell the Profane is removal, not ramp', () => {
    const fell = card('Fell the Profane // Fell Mire', {
      typeLine: 'Instant // Land', isMdfcLand: true, producedMana: ['B'],
      oracle: "Destroy target creature or planeswalker.\n//\nAs Fell Mire enters, you may pay 3 life. If you don't, it enters tapped.\n{T}: Add {B}.",
    });
    expect(heuristicRoles(fell)).toEqual(['removal']);
  });
  it('a transforming creature still reads its back face', () => {
    expect(heuristicRoles(card('Front // Back', { typeLine: 'Creature — Human // Creature — Horror', oracle: 'Vigilance\n//\nWhen this enters, destroy target artifact.' }))).toContain('removal');
  });
});

import { backsFeature, themeNames } from '../src/engine/score';
import { themesOf } from '../src/engine/themes';
import { gradeWords, type Grades } from '../src/engine/quality';
describe('broad tags are not themes (Aetherworks Marvel)', () => {
  const marvel = card('Aetherworks Marvel', { typeLine: 'Legendary Artifact', identity: [], mv: 4,
    oracle: 'Whenever a permanent you control is put into a graveyard, you get {E} (an energy counter).\n{T}, Pay {E}{E}{E}{E}{E}{E}: Look at the top six cards of your library. You may cast a spell from among them without paying its mana cost. Put the rest on the bottom of your library in a random order.' });
  const rejuv = card('Rampant Rejuvenator', { typeLine: 'Creature — Plant Hydra', identity: ['G'], mv: 4,
    oracle: 'This creature enters with two +1/+1 counters on it.\nWhenever you gain life, put a +1/+1 counter on this creature.\nWhen this creature dies, search your library for up to X basic land cards, where X is its power, put them onto the battlefield, then shuffle.' });
  const blood = card('Blood Artist', { typeLine: 'Creature — Vampire', identity: ['B'], mv: 2,
    oracle: 'When Blood Artist dies or whenever another creature dies, target player loses 1 life and you gain 1 life.' });
  seedCards([marvel, rejuv, blood]);
  addCardOtags('Aetherworks Marvel', ['death-trigger']);
  addCardOtags('Rampant Rejuvenator', ['death-trigger']);
  addCardOtags('Blood Artist', ['death-trigger']);
  it('a lone death-trigger tag is not Aristocrats', () => {
    expect(themesOf(marvel)).not.toContain('aristocrats');
    expect(backsFeature(marvel, 'otag:death-trigger')).toBe(false);
    expect(backsFeature(rejuv, 'otag:death-trigger')).toBe(false);
    expect(themeNames(['otag:death-trigger'], marvel)).toEqual([]);
    expect(themesOf(blood)).toContain('aristocrats');
    expect(backsFeature(blood, 'otag:death-trigger')).toBe(true);
    expect(themeNames(['otag:death-trigger'], blood)).toEqual(['Aristocrats']);
  });
  it('one shared broad tag does not make two cards alike', () => {
    expect(cardSimilarity(marvel, rejuv)).toBeLessThan(0.2);
  });
  it('Fit names the 🎯 card and says how it sits with your themes', () => {
    const g = { quality: 8, fit: 5, bar: 4, qGate: 1, fGate: 1, pop: 0.6, popWhy: 'rank', fitLevel: 'similar', themeKeys: [] } as Grades;
    expect(gradeWords(marvel, { ...g, similarTo: 'Rampant Rejuvenator' }).fit).toBe("Like your 🎯 Rampant Rejuvenator, but it isn't on any of your themes");
    expect(gradeWords(marvel, { ...g, similarTo: 'X', themeFitKey: 'artifacts', themeFitLevel: 'touches' }).fit).toBe("Like your 🎯 X. Touches on Artifacts, but it's not what the card is about");
  });
});

import { searchesOnlyLands, rolesOf, setOtagRoles } from '../src/engine/roles';
import { isTutor } from '../src/engine/phase';
describe('land searches are ramp, not tutors (Invasion of Zendikar)', () => {
  const t = (o: string) => searchesOnlyLands(card('X', { oracle: o }));
  it('tells land searches from real tutors', () => {
    expect(t('When this Siege enters, search your library for up to two basic land cards, put them onto the battlefield tapped, then shuffle.')).toBe(true);
    expect(t('Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.')).toBe(true);
    expect(t('Search your library for a Forest or Plains card, put it onto the battlefield, then shuffle.')).toBe(true);
    expect(t('Search your library for a land card with a basic land type, put it onto the battlefield tapped, then shuffle.')).toBe(true);
    expect(t('Search your library for a card, put that card into your hand, then shuffle.')).toBe(false);
    expect(t('Search your library for a creature card, reveal it, put it into your hand, then shuffle.')).toBe(false);
    expect(t('Search your library for a basic land card or a creature card, reveal it.')).toBe(false);
    expect(t('Search your library for a basic land card, put it onto the battlefield. Search your library for a creature card with mana value 2.')).toBe(false);
  });
  it('a Scryfall tutor tag on a land search reads as tutor-land, and the card is not a Tutor', () => {
    const inv = card('Invasion of Zendikar', { typeLine: 'Battle — Siege', identity: ['G'], mv: 4,
      oracle: 'When this Siege enters, search your library for up to two basic land cards, put them onto the battlefield tapped, then shuffle.' });
    seedCards([inv]);
    addCardOtags('Invasion of Zendikar', ['tutor', 'ramp']);
    setOtagRoles('Invasion of Zendikar', ['ramp', 'tutor']);
    expect(otagsOf(inv)).toContain('tutor-land');
    expect(otagsOf(inv)).not.toContain('tutor');
    expect(rolesOf(inv)).toEqual(['ramp']);
    expect(isTutor(inv)).toBe(false);
  });
});
