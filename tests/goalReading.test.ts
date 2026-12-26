import { describe, it, expect, vi, afterEach } from 'vitest';
import { goalFeatures, goalVision, setAllOtags, normalizeGoal, phraseRead, fixWord, countersUnsure } from '../src/engine/goal';
import { applyGuess, liveGuesses, quickGuesses, tagGuesses, tagNames, tagsLike, takeGuess } from '../src/engine/goalGuess';
import { bodyFeatures, goalFeaturesOn } from '../src/engine/goalBodies';
import { goalQueries } from '../src/sources/goal';
import { addCardOtags } from '../src/engine/roles';
import { readTags } from '../tools/otags/fetch.mjs';
import { chipLabel, rank, deckFeatureCounts } from '../src/engine/score';
import { deckStats } from '../src/engine/stats';
import { staplePhase } from '../src/engine/phase';
import { cached, seedCards } from '../src/data/cards';
import { tuning } from '../src/config/tuning';
import type { Candidate } from '../src/sources/types';
import type { DeckVision } from '../src/data/types';
import { card, deck, settings, baseline } from './fixtures';

// What the goal box understands (Matt 2026-12-26): plain words stay as typed, sizes and costs read, the commander's own
// abilities count when you point at them, "a little" pulls gently, and unknown words are offered, never guessed.
const legend = (name: string, identity: string[], oracle: string, keywords: string[] = []) =>
  card(name, { identity, keywords, typeLine: 'Legendary Creature — Human Hero', oracle } as Parameters<typeof card>[1]);
const BEN = 'Scarlet Spider, Ben Reilly', TAL = 'Talrand, Sky Summoner', ATR = "Atraxa, Praetors' Voice";
seedCards([
  legend(BEN, ['R', 'G'], "Web-slinging {R}{G} (You may cast this spell for {R}{G} if you also return a tapped creature you control to its owner's hand.)\nTrample\nSensational Save — If Scarlet Spider was cast using web-slinging, he enters with X +1/+1 counters on him, where X is the mana value of the returned creature.", ['Web-slinging', 'Trample', 'Sensational Save']),
  legend(TAL, ['U'], 'Whenever you cast an instant or sorcery spell, create a 2/2 blue Drake creature token with flying.'),
  legend(ATR, ['W', 'U', 'B', 'G'], 'Flying, vigilance, deathtouch, lifelink\nAt the beginning of your end step, proliferate.', ['Proliferate']),
]);
const GOAL = "I want to play high mv creatures for cheap and use them to buff my commander's web sling abilities, also needs counter payoffs and some light blink/ETB synergies";
const f = (g: string, c?: string) => goalFeatures(g, [], undefined, c ? [c] : []);

describe('typo fixer', () => {
  it('never changes real words into deck words', () => {
    for (const w of ['cheap', 'sling', 'finished', 'story', 'something', 'think', 'depends', 'clean', 'computer', 'animal']) expect(fixWord(w), w).toBe(w);
    expect(f('cheap spells')).not.toContain('theme:cheat');
    expect(f('cheap removal')).toEqual(['role:removal']);
  });
  it('still fixes misspelt deck words', () => {
    for (const [w, k] of [['sacrafice', 'sacrifice'], ['vehicals', 'vehicles'], ['sacraficing', 'sacrificing'], ['reanimte', 'reanimate'], ['artefacts', 'artifacts'], ['graveyrad', 'graveyard']]) {
      expect(fixWord(w).slice(0, 6), w).toBe(k.slice(0, 6));
    }
  });
});

describe('the whole sentence', () => {
  const v = goalVision(GOAL, [], [BEN]);
  it('reads every part', () => {
    expect(v.goalFeatures).toEqual(expect.arrayContaining(['body:discount', 'body:big', 'theme:counters', 'theme:bounce', 'theme:blink', 'theme:creature-etb']));
    expect(v.goalFeatures[0]).toBe('body:discount');
    expect(v.goalFeatures).not.toContain('otag:cost-reducer'); // makes other spells cheaper, not what these creatures cost
    expect(v.goalFeatures).not.toContain('theme:attack');
    expect(v.goalFeatures).not.toContain('otag:anthem');
    expect(phraseRead(GOAL, [BEN]).unread).toEqual([]);
  });
  it('keeps only blink light, with one early search and the rest last', () => {
    expect(v.goalLight).toEqual(expect.arrayContaining(['theme:blink', 'theme:creature-etb']));
    expect(v.goalLight).not.toContain('theme:counters');
    expect(goalQueries(v.goalFeatures).filter((q) => /blink|flicker/.test(q))).toHaveLength(1);
  });
});

describe('sizes and costs', () => {
  it('big creatures by any name', () => {
    for (const g of ['high mv creatures', 'high cmc creatures', 'high mana value creatures', 'expensive creatures', 'cast 7 drops', 'creatures with mana value 6 or more', 'big dumb creatures']) {
      expect(f(g), g).toContain('body:big');
      expect(f(g), g).not.toContain('theme:big');
      expect(f(g), g).not.toContain('theme:mana-value');
    }
    expect(f('odd mana values')).toContain('theme:mana-value');
    expect(f('high cmc spells')).toContain('theme:big');
  });
  it('paying less', () => {
    for (const g of ['artifacts that cost less', 'reduce the cost of my artifacts', 'discounted artifacts']) expect(f(g), g).toEqual(expect.arrayContaining(['otag:cost-reducer', 'theme:artifacts']));
    expect(f('artifacts that cost less')).not.toContain('body:big');
  });
  it('reads size off the card', () => {
    const c = (mv: number, oracle = '', keywords: string[] = [], typeLine = 'Creature — Beast') => bodyFeatures(card('B' + mv + oracle, { mv, oracle, keywords, typeLine }));
    expect(c(7)).toEqual(['body:big']);
    expect(c(12, 'This spell costs {X} less to cast, where X is the total power of creatures you control.\nTrample')).toEqual(['body:big', 'body:discount']);
    expect(c(5, '', ['Evoke'])).toEqual(['body:discount']);
    expect(c(7, '', [], 'Sorcery')).toEqual([]);
    expect(chipLabel('body:big')).toBe('Big Creatures');
  });
});

describe('counters', () => {
  it('bare "counters" is the commander\'s own kind, else +1/+1', () => {
    expect(f('counter payoffs', BEN)[0]).toMatch(/counters/);
    expect(f('counter payoffs', BEN)).toContain('theme:counters');
    expect(f('counter payoffs')).toContain('theme:counters');
    expect(f('counter payoffs', ATR)).toContain('theme:proliferate');
  });
  it('countering things is counterspells', () => {
    for (const g of ['counter their spells', 'counter everything', 'lots of counterspells', 'counter magic']) {
      expect(f(g, BEN), g).toContain('otag:counterspell');
      expect(f(g, BEN), g).not.toContain('theme:counters');
      expect(f(g, BEN), g).not.toContain('otag:counters-matter');
    }
  });
  it('leaves other kinds alone', () => {
    expect(f('-1/-1 counters')).toContain('theme:minus-counters');
    expect(f('-1/-1 counters')).not.toContain('theme:counters');
    expect(normalizeGoal('poison counters', [BEN])).not.toContain('+1/+1');
  });
  it('asks when a blue commander uses none', () => {
    expect(countersUnsure('counters and card draw', [TAL])).toBe('counters');
    expect(countersUnsure('counters and card draw', [BEN])).toBeUndefined();
    const [g] = quickGuesses('counters and card draw', [], [TAL]);
    expect(applyGuess('Counters and card draw', g)).toBe('counterspells and card draw');
  });
});

describe('the commander', () => {
  it('its abilities count only when you point at them', () => {
    for (const g of ["my commander's abilities", 'web-slinging', 'web slinging tricks', 'build around my commander', 'what my commander does']) expect(f(g, BEN), g).toEqual(expect.arrayContaining(['theme:counters', 'theme:bounce']));
    expect(f('landfall', BEN)).not.toContain('theme:counters');
  });
  it('buffing it is Voltron, not a team pump', () => {
    expect(f('buff my commander', BEN)).toContain('theme:voltron');
    expect(f('buff my commander', BEN)).not.toContain('otag:anthem');
    expect(f('buff my team')).toContain('otag:anthem');
  });
});

describe('a little', () => {
  it('softens only what it stands beside', () => {
    for (const [g, light, full] of [['voltron with a bit of protection', 'role:protection', 'theme:voltron'], ['landfall with a minor token subtheme', 'theme:tokens', 'theme:landfall'], ['planeswalkers with a splash of poison', 'theme:poison', 'theme:superfriends'], ['mill, some blink', 'theme:blink', 'theme:mill']]) {
      const v = goalVision(g);
      expect(v.goalLight, g).toContain(light);
      expect(v.goalLight, g).not.toContain(full);
      expect(v.goalFeatures, g).toEqual(expect.arrayContaining([light, full]));
    }
    expect(goalVision('a little blink').goalLight).toBeUndefined(); // the whole goal
    expect(goalVision('tokens, reanimate some big creatures').goalLight).toBeUndefined();
  });
  it('pulls gently, however many you have', () => {
    const blink = card('Closet', { identity: ['W'], oracle: 'At the beginning of your end step, you may exile target creature you control, then return that card to the battlefield under your control.' });
    const own = [...Array(30)].map((_, i) => card('Blinker ' + i, { identity: ['W'], oracle: blink.oracle }));
    seedCards([blink, ...own]);
    const cands = new Map<string, Candidate>([[blink.name, { name: blink.name, signals: {}, reasons: [] }]]);
    const goalSignal = (goalLight?: string[], n = 0) => {
      const d = deck({ vision: { picks: [], features: [], goalFeatures: ['theme:blink'], goalLight } as DeckVision, cards: own.slice(0, n).map((c) => ({ name: c.name, qty: 1, board: 'main', addedBy: 'swipe' })) } as Parameters<typeof deck>[0]);
      return rank([blink], cands, { deck: d, stats: deckStats(d), baseline, settings, phase: staplePhase(d, cands), deckFeatures: deckFeatureCounts(d, cached), goalRarity: () => 1 }, ['W'])[0].signals.goal;
    };
    expect(goalSignal(['theme:blink']) / goalSignal()).toBeLessThan(0.6);
    expect(goalSignal(['theme:blink'], 15)).toBeCloseTo(goalSignal(['theme:blink']), 5);
  });
});

describe('words it does not know', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('spots them and leaves everyday words out', () => {
    expect(phraseRead('tokens and seismic wobbles for my friends').unread).toEqual(['seismic wobbles']);
    expect(phraseRead('I want a fun deck that wins with goblins and haste').unread).toEqual([]);
  });
  it('asks Scryfall for a tag of that name, and a tap teaches it', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      const q = new URL(url).searchParams.get('q')!;
      asked.push(q);
      // Unknown tags: ignored with a warning (every card matches), or nothing found.
      const body = q.startsWith('otag:wobble ') ? { total_cards: 40 } : q.includes('seismic-wobbles') ? { total_cards: 30000, warnings: ['Invalid expression'] } : {};
      return new Response(JSON.stringify(body), { status: 'total_cards' in body ? 200 : 404 });
    });
    const old = tuning.goal.guess.lookups;
    tuning.goal.guess.lookups = 12;
    const got = await tagGuesses(['wobbles']);
    const none = await tagGuesses(['seismic-wobbles']);
    tuning.goal.guess.lookups = old;
    expect(got).toEqual([{ from: 'wobbles', say: 'wobble', label: 'Wobble', otag: 'wobble' }]);
    expect(none.every((g) => g.otag !== 'seismic-wobbles')).toBe(true);
    await takeGuess(got[0]);
    expect(f(applyGuess('Lots of wobbles', got[0]))).toContain('otag:wobble');
  }, 30_000);
  it('names the tags most specific first', () => {
    expect(tagNames('daring crimes').slice(0, 5)).toEqual(['daring-crimes', 'daring', 'crime', 'synergy-daring', 'synergy-crime']);
  });
});

describe('words found in card text', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('offers cards that say the word when no tag has its name', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      const q = new URL(url).searchParams.get('q')!;
      const n = q.startsWith('o:"bandit"') ? 60 : q.startsWith('o:"spork"') ? 9000 : q.startsWith('otag:zork ') || q.startsWith('o:"zork"') ? 30 : 0;
      return new Response(JSON.stringify(n ? { total_cards: n } : {}), { status: n ? 200 : 404 });
    });
    const got = await liveGuesses(['bandits', 'zork']);
    expect(got.map((g) => g.label)).toEqual(['Cards That Say "bandit"', 'Zork']); // a tag beats plain text
    expect(applyGuess('tokens and Bandits', got[0])).toBe('tokens and "bandit"');
    expect(await liveGuesses(['sporks'])).toEqual([]); // on too many cards to mean anything
  }, 30_000);
  it('reads quoted words, iPhone quotes too', () => {
    for (const g of ['tokens and "outlaw"', 'tokens and \u201cOutlaw\u201d']) {
      expect(f(g), g).toEqual(expect.arrayContaining(['theme:tokens', 'text:outlaw']));
      expect(phraseRead(g).unread, g).toEqual([]);
    }
    expect(f('"blink"')).toEqual(f('blink')); // a theme in quotes is still the theme
    expect(goalVision('tokens, no "outlaw"').goalAvoid).toEqual(['text:outlaw']);
    expect(chipLabel('text:outlaw')).toBe('Says "outlaw"');
    expect(goalQueries(['text:outlaw'])).toEqual(['o:"outlaw"']);
  });
  it('matches the rules text, not reminder text', () => {
    const says = (oracle: string) => goalFeaturesOn(card('T' + oracle, { oracle }), ['text:outlaw']).includes('text:outlaw');
    expect(says('Whenever one or more outlaws you control attack, draw a card.')).toBe(true);
    expect(says('Flying (Pirates are outlaws.)')).toBe(false);
  });
});

describe('creatures cheaper than their mana value', () => {
  const big = (name: string, keywords: string[] = []) => { const c = card(name, { mv: 7, typeLine: 'Creature — Beast', keywords }); addCardOtags(name, ['cheaper-than-mv']); return c; };
  it('uses the Scryfall tag, minus cards you only cycle or discard', () => {
    expect(goalQueries(['body:discount'])[0]).toMatch(/^\(t:creature mv>=5 otag:cheaper-than-mv .*-keyword:cycling/);
    expect(bodyFeatures(big('Morpher', ['Morph']))).toContain('body:discount');
    expect(bodyFeatures(big('Cycler', ['Cycling']))).not.toContain('body:discount');
    expect(bodyFeatures(big('Landcycler', ['Forestcycling']))).not.toContain('body:discount');
    expect(chipLabel('body:discount')).toBe('Cheaper Than MV');
  });
  it('cost reducers come along only when you say so', () => {
    expect(f('big creatures for cheap')).not.toContain('otag:cost-reducer');
    expect(f('reduce the cost of my big creatures')).toContain('otag:cost-reducer');
    expect(f('spells cheaper than mv')).toContain('otag:cheaper-than-mv');
  });
  it('a two-faced card does not make "creature" a creature type', () => {
    const pool = [card('Two', { typeLine: 'Creature — Elf // Creature — Horror' })];
    expect(goalFeatures('horror creatures', pool)).toContain('sub:horror');
    expect(goalFeatures('horror creatures', pool)).not.toContain('sub:creature');
  });
});

describe("Scryfall's full tag list", () => {
  afterEach(() => { setAllOtags([]); vi.unstubAllGlobals(); });
  const TAGS = ['aikido', 'attack-trigger', 'counter', 'counter-doubler', 'counter-movement', 'fling', 'hate-crime', 'outlaw-tribal-lord', 'typal-outlaw', 'affinity-for-outlaws', 'win-condition', 'elf'];
  it('reads a tag the goal names', () => {
    setAllOtags(TAGS);
    expect(f('aikido and flings')).toEqual(expect.arrayContaining(['otag:aikido', 'otag:fling']));
    expect(f('counter doublers')).toContain('otag:counter-doubler');
    expect(f('elves with counters')).not.toContain('otag:elf');
    expect(f('+1/+1 counters')).not.toContain('otag:counter');
    expect(phraseRead('aikido').unread).toEqual([]);
  });
  it('suggests real tags that share a word, never ones against it', async () => {
    setAllOtags(TAGS);
    expect(tagsLike('outlaws')).toEqual(['typal-outlaw', 'outlaw-tribal-lord', 'affinity-for-outlaws']);
    expect(tagsLike('crimes')).toEqual([]);
    expect(tagsLike('outlaws', ['tribal-outlaw', 'typal-outlaw'])).toHaveLength(1); // one tag, two names
    setAllOtags(['tribal-outlaw', 'typal-outlaw']);
    expect(f('typal outlaw')).toEqual(['otag:tribal-outlaw']);
    expect(f('spells for free')).toContain('otag:potentially-free');
    setAllOtags(TAGS);
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ total_cards: 40 }), { status: 200 }));
    expect((await liveGuesses(['outlaws'])).map((g) => g.otag)).toEqual(['typal-outlaw', 'outlaw-tribal-lord']);
  }, 30_000);
  it('is read off Scryfall\'s page', () => {
    expect(readTags('<a href="/search?q=arttag%3Acat">cat</a><a href="/search?q=oracletag%3Aaikido">aikido</a><a href="/search?q=oracletag%3Acycle-dmu-lord">x</a>')).toEqual(['aikido']);
    expect(readTags('<h2>A</h2><p><a href="#">artsy</a></p><h2>A (functional)</h2><p><a href="#">abrade</a></p>')).toEqual(['abrade']);
  });
});
