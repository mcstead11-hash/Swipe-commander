/**
 * One goal, start to end, through the app's own store and swipe feed: read the goal, fetch its cards, three signpost
 * rounds, the themes screen as it opens, swiping, then Finish My Deck. Scores what was shown against tools/goalcheck/cases.ts.
 * Needs: npm i --no-save react-test-renderer@18.3.1
 *   vite-node tools/goalcheck/run.tsx <case id> [swipes] [seed]     LIVE=1 asks the card sites, else only saved answers
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createElement } from 'react';
import { create, act } from 'react-test-renderer';
import { install, missed } from './net';
import { CASES } from './cases';

const [id, swipes = '60', seed = '1'] = process.argv.slice(2);
const only = process.env.ONLY; // the player only wants this part (steering test)
const DATA = process.env.DATA || 'tools/goalcheck/data', OUT = process.env.OUT || 'tools/goalcheck/out';
mkdirSync(DATA, { recursive: true }); mkdirSync(OUT, { recursive: true });
const live = process.env.LIVE === '1';
const net = install(DATA, live, `${DATA}/${id}.json.gz`);
const k = CASES.find((c) => c.id === id)!;
let s = Number(seed) * 7919 + 13;
const rnd = () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) | 0; return (s >>> 0) / 4294967296; };
Math.random = rnd;
console.warn = () => undefined;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pct = (n: number, d: number) => Math.round((100 * n) / Math.max(1, d));

const { useStore } = await import('../../src/state/store');
const { useFeed } = await import('../../src/ui/hooks');
const { goalVision, setAllOtags, phraseRead } = await import('../../src/engine/goal');
const { quickGuesses, liveGuesses } = await import('../../src/engine/goalGuess');
const { nextRound, rejectedFeatures, themeOptions, defaultThemesOn, startVision } = await import('../../src/engine/direction');
const { chipKey, chipLabel, featureLabel } = await import('../../src/engine/score');
const { goalQueries } = await import('../../src/sources/goal');
const { cached, getCards } = await import('../../src/data/cards');
const { planFinish, applyAdds } = await import('../../src/engine/finish');
const { tuning } = await import('../../src/config/tuning');
const { scryfallQueued } = await import('../../src/data/http');
type Card = import('../../src/data/types').Card;

if (existsSync('public/otags.json')) setAllOtags(JSON.parse(readFileSync('public/otags.json', 'utf8')));
if (existsSync(`${DATA}/otags.json`)) setAllOtags(JSON.parse(readFileSync(`${DATA}/otags.json`, 'utf8')));
if (!live) { tuning.network.scryfallDelayMs = 0; tuning.network.scryfallLimitedGapMs = 0; tuning.network.retries = 0; }

const parts = Object.entries(k.parts);
const partsOf = (c: Card) => parts.filter(([, f]) => f(c)).map(([n]) => n);
const S = () => useStore.getState();
const lines: string[] = [];
const say = (x: string) => { lines.push(x); console.log(x); };

await getCards(k.commanders);
S().createDeck({ commanders: k.commanders, bracket: k.bracket });
await S().openDeck();
for (let i = 0; i < 1500 && (scryfallQueued().bg || scryfallQueued().fg || scryfallQueued().now); i++) await sleep(live ? 400 : 20); // the pool's tags
await sleep(live ? 4000 : 300);

// 1. What the goal is read as.
const gv = goalVision(k.goal, S().poolCards, k.commanders);
const read = phraseRead(k.goal, k.commanders);
const labels = [...new Map(gv.goalFeatures.map((f) => [chipKey(f), f.startsWith('role:') || f.startsWith('sub:') ? featureLabel(f) : chipLabel(f)])).values()];
say(`\n##### ${k.commanders.join(' + ')}\n"${k.goal}"`);
say(`Looking For: ${labels.join(' | ')}`);
say(`features: ${gv.goalFeatures.join(' ')}${gv.goalAvoid ? '\nNot: ' + gv.goalAvoid.join(' ') : ''}${gv.goalLight ? '\nlight: ' + gv.goalLight.join(' ') : ''}`);
const quick = quickGuesses(k.goal, read.unread, k.commanders);
const guesses = [...quick, ...(await liveGuesses(read.unread.filter((p) => !quick.some((g) => g.from === p))))];
if (read.unread.length) say(`unread: ${read.unread.join(', ')} -> did you mean: ${guesses.map((g) => g.label).join(' | ') || '(nothing)'}`);
const before = S().poolCards.length;
await S().loadGoalCards(gv.goalFeatures);
say(`searches: ${goalQueries(gv.goalFeatures).join('  ;  ')}\npool ${before} -> ${S().poolCards.length}`);
const poolBase = Object.fromEntries(parts.map(([n, f]) => [n, S().poolCards.filter(f).length]));

// 2. Signposts: the player picks what answers the goal.
const deck = () => S().decks[0];
const wants = (c: Card) => (only ? k.parts[only](c) : partsOf(c).length > 0) && !k.never?.(c);
const picks: Card[] = [], shown = new Set<string>(), log: { shown: Card[]; picks: Card[] }[] = [];
for (let r = 0; r < tuning.direction.rounds; r++) {
  const opts = nextRound(S().poolCards, S().pool, picks, shown, deck(), new Set(), rnd, gv.goalFeatures, rejectedFeatures(log));
  opts.forEach((c) => shown.add(c.name));
  const got = opts.filter(wants);
  picks.push(...got); log.push({ shown: opts, picks: got });
  say(`round ${r + 1}: ${opts.map((c) => `${got.includes(c) ? '✓' : '✗'} ${c.name} [${partsOf(c).join(', ')}]`).join('  |  ')}`);
}
// 3. The themes screen as it opens, then Start Swiping.
const cmds = k.commanders.map((n) => cached(n)!);
const opts = themeOptions(gv.goalFeatures, picks, cmds);
const on = defaultThemesOn(opts);
const v0 = startVision(gv, opts, (x) => on.has(x.key), picks);
const off = new Set(v0.offThemes ?? []);
S().updateDeck({ vision: { ...v0, passed: [...shown].filter((n) => !picks.some((p) => p.name === n)), passedAt: 0 } });
say(`themes on: ${opts.filter((x) => on.has(x.key)).map((x) => x.label).join(' | ')}   off: ${opts.filter((x) => !on.has(x.key)).map((x) => x.label).join(' | ')}`);
const lost = [...new Set(gv.goalFeatures.filter((f) => off.has(f)).map(chipLabel))];
if (lost.length) say(`!! asked for in the goal but switched off here: ${lost.join(', ')}`);

// 4. Swipe through the real feed.
let feed!: ReturnType<typeof useFeed>;
const Probe = () => { feed = useFeed({ kind: 'main' }); return null; };
await act(async () => { create(createElement(Probe)); });
const seen: { name: string; parts: string[]; yes: boolean; why?: string; score?: number; roles: string[] }[] = [];
for (let i = 0; i < Number(swipes); i++) {
  for (let w = 0; w < 100 && !feed.current; w++) await act(async () => { await sleep(50); });
  if (!feed.current) break;
  const c = feed.current.card, ps = partsOf(c);
  const yes = k.never?.(c) ? false : wants(c) ? rnd() < 0.85 : rnd() < 0.12;
  seen.push({ name: c.name, parts: ps, yes, why: feed.whyPicked(c.name)?.reason, score: feed.current.score, roles: feed.current.roles });
  await act(async () => { S().swipe(c.name, yes ? 'right' : 'left'); await sleep(260); });
}
const share = (xs: typeof seen, f: (x: (typeof seen)[number]) => boolean) => pct(xs.filter(f).length, xs.length);
const table = parts.map(([n]) => `${n}: first 20 ${share(seen.slice(0, 20), (x) => x.parts.includes(n))}%, all ${share(seen, (x) => x.parts.includes(n))}% (pool has ${poolBase[n]})`);
const onGoal = { first20: share(seen.slice(0, 20), (x) => !!x.parts.length), all: share(seen, (x) => !!x.parts.length) };
say(`fed ${seen.length}: on goal first 20 ${onGoal.first20}%, all ${onGoal.all}%\n  ` + table.join('\n  '));
if (k.never) say(`  never-cards shown: ${seen.filter((x) => k.never!(cached(x.name)!)).map((x) => x.name).join(', ') || 'none'}`);
say(seen.map((x) => `${x.yes ? '+' : '-'}${x.parts.length ? '' : '·'}${x.name}`).join(', '));

// 5. Finish My Deck.
const d = deck();
const plan = planFinish({ deck: d, baseline: S().baseline, settings: S().settings, pool: S().pool, poolCards: S().poolCards, landCards: S().landCards, identity: S().identity, combos: { included: [], almost: [] } });
const done = applyAdds(d.cards, plan.adds).filter((c) => c.board === 'main');
const cards = done.map((c) => ({ qty: c.qty, c: cached(c.name)! })).filter((x) => x.c);
const spells = cards.filter((x) => !x.c.isLand).map((x) => x.c);
const size = done.reduce((n, c) => n + c.qty, 0) + k.commanders.length;
say(`finished: ${size} cards, ${spells.length} spells, on goal ${pct(spells.filter((c) => partsOf(c).length).length, spells.length)}% (${parts.map(([n, f]) => `${n} ${spells.filter(f).length}`).join(', ')}); off color ${cards.filter((x) => !x.c.identity.every((i) => S().identity.includes(i))).length}, not legal ${cards.filter((x) => !x.c.legalCommander).length}${k.never ? ', never ' + spells.filter(k.never).map((c) => c.name).join('/') : ''}`);
say(`finish added: ${plan.adds.filter((a) => a.kind === 'spell').map((a) => a.name).join(', ')}`);
if (missed.size) say(`(no saved answer for ${missed.size}: ${[...missed].slice(0, 6).join(' ; ')})`);
writeFileSync(`${OUT}/${id}${only ? '-' + only.replace(/\W+/g, '_') : ''}.json`, JSON.stringify({ id, labels, features: gv.goalFeatures, unread: read.unread, guesses: guesses.map((g) => g.label), lost, onGoal, seen, size, text: lines.join('\n') }));
net.save();
console.error(JSON.stringify(net.sizes()));
process.exit(0);
