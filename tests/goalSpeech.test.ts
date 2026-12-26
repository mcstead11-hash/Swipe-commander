import { describe, it, expect } from 'vitest';
import { goalFeatures, goalVision, phraseRead } from '../src/engine/goal';
import { card } from './fixtures';
import { chipLabel } from '../src/engine/score';

// Ways of talking the word lists used to read piece by piece, and get wrong (pressure test, 2026-12-26).
const f = (g: string) => goalFeatures(g);
const has = (g: string, want: string[], not: string[] = []) => {
  const got = f(g);
  for (const w of want) expect(got, g).toContain(w);
  for (const n of not) expect(got, g).not.toContain(n);
};

describe('goals in plain speech', () => {
  it('every "no" counts', () => {
    const v = goalVision('treasures, but no tutors and no extra turns');
    expect(v.goalAvoid).toEqual(expect.arrayContaining(['role:tutor', 'theme:extra-turns']));
    expect(v.goalFeatures).not.toContain('theme:extra-turns');
    expect(goalVision('tokens without mill or without stax').goalAvoid).toEqual(expect.arrayContaining(['theme:mill', 'theme:stax']));
  });
  it('the table is not always being helped', () => {
    has('make the whole table bleed', ['theme:drain'], ['theme:group-hug']);
    has('pump spells so everyone gets it', ['text:target creature gets'], ['theme:group-hug']);
    has('help the whole table draw', ['otag:group-hug']);
    has('force everybody to draw and make it hurt', ['otag:group-hug', 'otag:punisher'], ['role:draw']);
  });
  it('drawing cards, however it is put', () => {
    for (const g of ['draw me cards', 'draw a card for each one', 'draw tons of cards', 'drawing extra cards']) has(g, ['role:draw']);
    has('whenever I draw a card', ['otag:draw-matters'], ['role:draw']);
  });
  it('copying things is not copying spells', () => {
    for (const g of ['copy my best artifact', 'make every creature a copy of my commander', 'turn them all into copies of something', 'copy my creatures']) has(g, ['theme:clones'], ['otag:copy-spell', 'theme:copy']);
    has('copy my spells', ['otag:copy-spell'], ['theme:clones']);
    has('copy the good ones', ['theme:copy']);
  });
  it('taking and taxing', () => {
    has('gain control of the biggest thing', ['theme:theft'], ['role:counter', 'theme:big']);
    has('make their stuff cost more', ['theme:stax']);
    has('slow everyone down', ['theme:stax']);
    has('artifacts that cost less', ['otag:cost-reducer'], ['theme:stax']);
  });
  it('words that only look like a mechanic', () => {
    has('ping everyone to death', ['theme:pingers'], ['theme:aristocrats', 'otag:death-trigger']);
    has('snakes with deathtouch', ['kw:deathtouch'], ['otag:death-trigger']);
    has('burn through cheap spells', ['theme:spells'], ['theme:burn']);
    has('every time one hits the table', [], ['theme:voltron', 'theme:attack']);
    has('kill them in one hit', ['theme:voltron']);
    has('punish nonbasic lands', ['text:nonbasic land'], ['theme:landfall', 'theme:lands']);
    has('a big snake army', ['theme:tokens'], ['theme:big', 'body:big']);
    has('big dumb dinosaurs', ['body:big'], ['theme:big']);
  });
  it('found on live cards: hits, pump spells, casting again, and ordinary words that are also types', () => {
    has('draw me cards when they hit', ['theme:attack', 'text:combat damage to a player']);
    has('cheap cantrips and pump spells', ['otag:cantrip', 'text:target creature gets'], ['otag:anthem']);
    has('cast them again out of the graveyard', ['theme:flashback'], ['otag:reanimate']);
    const pool = [card('A Doctor', { typeLine: 'Legendary Creature \u2014 Time Lord Doctor' }), card('Urza Land', { typeLine: 'Land \u2014 Urza\u2019s Mine' })];
    expect(goalFeatures('get paid every time, make it all mine', pool)).not.toEqual(expect.arrayContaining(['sub:time']));
    expect(goalFeatures('a deck of doctors', pool)).toContain('sub:doctor');
  });
  it('making a lot of something is tokens', () => {
    for (const g of ['keep making more zombies', 'make a pile of little goblins', 'make a bunch of attackers']) has(g, ['theme:tokens']);
    has('make lots of mana', [], ['theme:tokens']);
    has('make my creatures unblockable', ['otag:gives-evasion'], ['theme:tokens']);
  });
  it('blink, evasion, size and hands', () => {
    has('exile my own creatures and bring them back for value', ['theme:blink'], ['otag:reanimate']);
    has('throw artifacts in the bin and bring them back', ['otag:reanimate']);
    has('sneaky little guys', ['otag:gives-evasion']);
    has('walls with huge butts', ['theme:toughness'], ['theme:big-creatures']);
    has('keep my hand full', ['theme:big-hand'], ['theme:big-creatures']);
    has('no cards in hand', ['text:no cards in hand']);
    has('creatures with power 2 or less', ['text:power 2 or less']);
    expect(chipLabel('text:power 2 or less')).toBe('Says "power 2 or less"');
    expect(phraseRead('no cards in hand').avoid).toEqual([]);
  });
});
