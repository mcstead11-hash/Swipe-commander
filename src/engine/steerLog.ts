import { tuning } from '../config/tuning';
import type { Card, Deck, Settings, SwipeDir } from '../data/types';
import type { Scored, PickWhy } from './score';
import { spiceOf, featureLabel, gatedPart } from './score';
import { steerFeatures, type Momentum } from './steer';
import { featuresOf } from './roles';
import { isMechanic } from './score';
import { keyLabel, deckThemes } from './quality';
import { cardThemes } from './direction';
import { backsFeature } from './themes';

/**
 * Admin-only steering log: what each card on the swipe screen was picked for, and what each swipe taught the feed.
 * Off for everyone; Matt turns it on per device (tap the version line on Profile 7 times). It lives in this
 * browser only (localStorage), is never sent anywhere, and keeps the last tuning.steerLog.keep entries.
 */

/** One labeled row of an entry: a sentence, or a list of names leaning up (green) or down (red). */
export interface LogRow {
  label: string;
  text?: string;
  items?: { name: string; tone?: 'up' | 'down' }[];
}

export interface LogEntry {
  at: number;
  deck: string; // deck id
  kind: 'show' | 'swipe' | 'undo';
  title: string; // "Showing X", "You skipped X"
  card: string;
  summary?: string; // one plain sentence under the title
  rows: LogRow[];
  more?: LogRow[]; // detail rows, folded away until tapped
  tech?: string[]; // numbers for debugging: only in Copy Log, never on screen
}

const ADMIN_KEY = 'sf-admin';
const LOG_KEY = 'sf-steer-log-3'; // v3: plain-English rows (older entries are dropped)
const store = () => (typeof localStorage === 'undefined' ? undefined : localStorage);

export function adminOn(): boolean {
  try { return store()?.getItem(ADMIN_KEY) === '1'; } catch { return false; }
}

export function setAdmin(on: boolean) {
  try { if (on) store()?.setItem(ADMIN_KEY, '1'); else { store()?.removeItem(ADMIN_KEY); store()?.removeItem(LOG_KEY); for (const k of ['sf-steer-log', 'sf-steer-log-2']) store()?.removeItem(k); } } catch { /* private mode */ }
  entries = on ? load() : [];
  emit();
}

let entries: LogEntry[] = load();
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };

function load(): LogEntry[] {
  try { return adminOn() ? JSON.parse(store()?.getItem(LOG_KEY) || '[]') : []; } catch { return []; }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { store()?.setItem(LOG_KEY, JSON.stringify(entries)); } catch { /* full */ } }, 300);
}

export function logEntries(): LogEntry[] { return entries; }
export function subscribeLog(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

export function addEntry(e: Omit<LogEntry, 'at'>) {
  if (!adminOn()) return;
  entries = [...entries, { ...e, at: Date.now() }].slice(-tuning.steerLog.keep);
  save();
  emit();
}

export function clearLog(deckId?: string) {
  entries = deckId ? entries.filter((e) => e.deck !== deckId) : [];
  save();
  emit();
}

const rowText = (r: LogRow) => `${r.label}: ${r.text ?? (r.items || []).map((x) => (x.tone === 'up' ? '↑ ' : x.tone === 'down' ? '↓ ' : '') + x.name).join(', ')}`;

/** Plain text of a deck's log, oldest first, for pasting into a bug report or a chat (with the numbers behind it). */
export function logText(list: LogEntry[]): string {
  return list.map((e) => [`[${new Date(e.at).toLocaleTimeString()}] ${e.title}`, ...(e.summary ? [e.summary] : []),
    ...[...e.rows, ...(e.more || [])].map(rowText), ...(e.tech?.length ? ['Numbers: ' + e.tech.join(' | ')] : [])].join('\n  ')).join('\n\n');
}

// featureLabel plurals some types oddly ("Sorcerys"); fix that here.
const label = (f: string) => { let l: string; try { l = featureLabel(f); } catch { l = f; } return l.replace(/([^aeiou])ys$/i, '$1ies'); };
const roleName = (k: string) => tuning.roles.find((r) => r.key === k)?.label.toLowerCase() || k;
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * Each score signal in plain words: [when it pushes the card up, when it pushes it down].
 * Anything missing falls back to its key (and shows up in tests).
 */
export const SIGNAL_WORDS: Record<string, [string, string]> = {
  goal: ['Fits your goal', 'Works against your goal'], goalAvoid: ['', 'Your goal says no to this'],
  vision: ['Fits your deck vision', 'Off your deck vision'], visionPerfect: ['Has a theme you starred', 'Off your starred themes'],
  lean: ['Left over from your last branch', ''],
  steer: ['Like your recent picks', 'Like cards you just skipped'], mechanicOverlap: ['Shares themes with your picks', ''],
  affinity: ['Like cards you\'ve added', 'Like cards you\'ve skipped'], theme: ['Matches a deck theme', ''], tribe: ['Your creature type', ''],
  lookingFor: ['Like your 🎯 card', ''], 'lookingFor.found': ['Like your 🎯 card', ''], 'lookingFor.otag': ['Does what your 🎯 card does', ''],
  'edhrec.synergy': ['Often played with this commander', ''], 'edhrec.inclusion': ['Played in lots of decks', ''],
  'edhrec.theme': ['Popular in decks with your theme', ''], 'edhrec.budget': ['On EDHREC\'s budget list', ''],
  'scryfall.popularity': ['Popular card', ''], cardQuality: ['Strong card for its mana', ''], 'userDecks.frequency': ['In your favorite decks', ''], 'history.picked': ['You\'ve picked it in other decks', ''],
  'spellbook.combo': ['Part of a combo', 'Part of a combo'], comboSeek: ['Completes a combo you asked for', ''], comboOff: ['', 'Combo, and combos are off'],
  'spice.deepcut': ['Deep cut (spice bonus)', 'Too well known for your spice level'],
  roleGap: ['Fills a job the deck is short on', ''], cleanWipe: ['The deck needs a board wipe', ''], curveFit: ['Fits your mana curve', 'Mana curve is crowded here'],
  curveOver: ['', 'Mana curve is crowded here'], checkGap: ['Fixes something the deck is missing', ''],
  themeBalance: ['Evens out payoffs and enablers', 'You have plenty of this side already'], owned: ['You own it', ''],
  nearBudget: ['', 'Close to your budget limit'], budgetPace: ['', 'Pricey for where your budget is'], noRole: ['', 'Doesn\'t do a job the deck needs'],
  rule: ['Your rules ask for more of these', 'Your rules ask for fewer of these'],
  gameLean: ['Like cards that carried your games', 'As slow as cards that felt dead'], playedDead: ['', 'Felt dead in your games'],
  rejected: ['', 'You\'ve passed on it in other decks'], recentSimilar: ['', 'Too much like cards just shown'], extraCounter: ['', 'Deck already has enough counterspells'],
  bigRamp: ['Big ramp for a big-mana deck', 'Small ramp in a big-mana deck'], rampMisfit: ['', 'Wrong kind of ramp for this deck'],
  stapleCap: ['', 'Deck already has its share of generic staples'], staplePhase: ['', 'Generic staple, held back until the theme is set'],
  powerStaple: ['Strong for your bracket', 'Too strong for your bracket'], bracketPower: ['Strong for your bracket', 'Too strong for your bracket'],
  concept: ['Fits your concept', 'Breaks your concept'], conditional: ['', 'Only does its job sometimes'], unbacked: ['', 'Tagged with a theme its text doesn\'t really do'],
  untapped: ['Enters untapped', 'Enters tapped'], landQuality: ['Good land', 'Weak land'], mdfcLand: ['Can also be played as a land', ''],
};
export const signalWords = (k: string, up: boolean) => SIGNAL_WORDS[k]?.[up ? 0 : 1] || k;

/** Each signal's share of the score (value × weight, after the Quality and Fit gates), biggest first. */
export function contributions(s: Scored, deck: Deck): [string, number][] {
  const w: Record<string, number> = { ...tuning.weights, ...spiceOf(deck).weights };
  const gated = tuning.quality.on && !!s.grades;
  const roleCard = s.roles.some((r) => tuning.phasing.stapleRoles.includes(r));
  const fGate = gated && !roleCard ? s.grades!.fGate : 1;
  return Object.entries(s.signals)
    .map(([k, v]) => [k, gatedPart(k, v * (w[k] ?? 0), gated ? s.grades : undefined, fGate)] as [string, number])
    .filter(([k, c]) => Math.abs(c) >= 0.05 && k !== 'jitter')
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
}

/** Why the feed picked this card, as a sentence. */
export function pickSentence(why: PickWhy | undefined, spiceName: string): string {
  switch (why?.reason) {
    case 'top': return 'It\'s one of the best matches for your deck right now.';
    case 'wildcard': return `A wildcard from further down the list, to keep things varied (your spice is ${spiceName}).`;
    case 'roleGap': return `Your deck is short on ${roleName(why.detail || '')}, so this slot went to the best ${roleName(why.detail || '')} card.`;
    case 'signature': return 'Every few cards, one is a card this commander\'s decks play far more than other decks do.';
    case 'dryRun': return 'You passed on a lot in a row, so this slot went to one of the strongest cards for your deck\'s themes.';
    case 'sideTheme': return `Every few cards, one comes from a side theme you keep picking: ${label(why.detail || '')}.`;
    case 'goalTurn': return `Part of your goal you haven't seen in a while: ${label(why.detail || '')}.`;
    case 'offGoal': return 'Every few cards, one comes from outside your goal, so you can find a side theme.';
    case 'probe': return `Checking which part of your last pick you liked: ${label(why.detail || '')}.`;
    case 'maybe': return 'Back from your Maybe pile, since the deck is nearly done.';
    case 'list': return `It's on ${why.detail || 'the list'}, where this commander came from.`;
    case 'landSlot': return 'This was a land slot. Every so often the feed shows a land.';
    case 'mdfcSlot': return 'This was a land slot, and this card can be played as a land.';
    case 'fallback': return 'Nothing better was left to show.';
    default: return '';
  }
}

const qualityWords = (q: number) => (q >= 8 ? 'A strong, widely played card' : q >= 5 ? 'A decent card' : q >= 3 ? 'Not played much' : 'Rarely played');
const fitWords = (f: number | undefined) => (f === undefined ? 'Your deck has no themes yet to match' : f >= 7 ? 'Right on your deck\'s themes'
  : f >= 4 ? 'Loosely on your deck\'s themes' : 'Doesn\'t match your deck\'s themes');

/** What the log can look at to name specifics: your recent swipes' pull and your deck's trait counts. */
export interface ExplainCtx { momentum?: Momentum | null; deckFeatures?: Map<string, number>; spiceName?: string }

const pct = (c: number, total: number) => (total > 0 ? ` · ${Math.max(1, Math.round((100 * Math.abs(c)) / total))}%` : '');
const names = (fs: string[], n = 3) => [...new Set(fs.map(label))].slice(0, n);

/** One signal, said with its specifics: which picks, which shared traits, which goal theme. */
export function explainSignal(k: string, c: number, s: Scored, deck: Deck, x: ExplainCtx): string {
  const card = s.card, up = c > 0;
  const feats = featuresOf(card);
  if (k === 'steer' && x.momentum) {
    const mine = new Set(steerFeatures(card));
    if (up) {
      const by = x.momentum.accepts
        .map((a) => ({ a, shared: [...mine].filter((f) => a.feats.has(f)).sort((p, q) => x.momentum!.idf(q) - x.momentum!.idf(p)) }))
        .filter((r) => r.shared.length).sort((p, q) => q.a.w * q.shared.length - p.a.w * p.shared.length).slice(0, 2);
      if (by.length) return `Like your recent picks: ${list(by.map((r) => `${r.a.name} (${names(r.shared, 2).join(', ')})`))}`;
    } else {
      const neg = [...mine].filter((f) => (x.momentum!.pull.get(f) ?? 0) < 0);
      if (neg.length) return `Like cards you just skipped: ${list(names(neg))}`;
    }
  }
  if (k === 'mechanicOverlap' && x.deckFeatures) {
    const shared = feats.filter((f) => isMechanic(f) && backsFeature(card, f) && (x.deckFeatures!.get(f) ?? 0) >= 2)
      .sort((p, q) => (x.deckFeatures!.get(q) ?? 0) - (x.deckFeatures!.get(p) ?? 0)).slice(0, 3);
    if (shared.length) return `Shares traits with your deck: ${list(shared.map((f) => `${label(f)} (${x.deckFeatures!.get(f)} of your cards)`))}`;
  }
  if (k === 'affinity') {
    const top = feats.map((f) => [f, deck.affinity[f] || 0] as const).filter(([, v]) => (up ? v > 0.05 : v < -0.05))
      .sort((p, q) => (up ? q[1] - p[1] : p[1] - q[1])).map(([f]) => f);
    if (top.length) return `${up ? 'You\'ve been adding' : 'You\'ve been skipping'} cards with: ${list(names(top))}`;
  }
  if (k === 'spice.deepcut') return up
    ? `Rarely played${card.edhrecRank ? ` (EDHREC #${card.edhrecRank.toLocaleString()})` : ''}, and your spice (${x.spiceName ?? 'Medium'}) rewards deep cuts`
    : 'Very well known, and your spice level wants deeper cuts';
  if (k === 'noRole') return 'Not ramp, removal, card draw or another job every deck needs';
  if (k === 'goal' || k === 'vision' || k === 'visionPerfect') {
    const v = deck.vision;
    const pool = k === 'goal' ? v?.goalFeatures : k === 'vision' ? v?.features : v?.starred;
    const hits = feats.filter((f) => pool?.includes(f));
    if (hits.length) return `${signalWords(k, up)}: ${list(names(hits))}`;
  }
  if (k === 'roleGap') { const r = s.reasons.find((y) => y.startsWith('Fills ')); if (r) return `Your deck is short on ${r.slice(6)}`; }
  return signalWords(k, up);
}

/** Why the card now on screen came up, in plain words, naming the picks and traits behind it. */
export function describeShown(s: Scored, deck: Deck, ranked: Scored[], why: PickWhy | undefined, extra: string[], x: ExplainCtx = {}): Omit<LogEntry, 'at'> {
  const pos = ranked.findIndex((r) => r.card.name === s.card.name);
  const n = ranked.length;
  const band = pos < 0 ? '' : pos < Math.max(3, n * 0.1) ? 'A top match' : pos < n * 0.5 ? 'A middling match' : 'A weak match';
  x = { spiceName: spiceOf(deck).label, ...x };
  const how = pickSentence(why, x.spiceName!);
  const rows: LogRow[] = [];
  const whyNow = [how, ...extra].filter(Boolean);
  if (whyNow.length) rows.push({ label: 'Why now', text: whyNow.join(' ') });
  if (n < tuning.steerLog.fewLeft) rows.push({ label: 'Running low', text: `Only ${n} cards are left that the app could show you. It loads more as you swipe.` });
  if (s.grades) rows.push({ label: 'The card', text: `${qualityWords(s.grades.quality)}. ${fitWords(s.grades.fit)}.` });
  // Themes side by side, so "doesn't match" says what it doesn't match.
  const mineT = cardThemes(s.card).map(label);
  const deckT = [...deckThemes(deck).keys.keys()].map((k) => keyLabel(k)).filter(Boolean).slice(0, 5);
  if (!s.card.isLand) rows.push({ label: 'Themes', text: `This card: ${mineT.length ? list(mineT) : 'none'}. Your deck: ${deckT.length ? list(deckT) : 'none yet'}.` });
  const parts = contributions(s, deck);
  const upParts = parts.filter(([, c]) => c > 0), downParts = parts.filter(([, c]) => c < 0);
  const upSum = upParts.reduce((a, [, c]) => a + c, 0), downSum = -downParts.reduce((a, [, c]) => a + c, 0);
  const say = (arr: [string, number][], total: number, tone: 'up' | 'down') =>
    arr.slice(0, tuning.steerLog.signals).map(([k, c]) => ({ name: explainSignal(k, c, s, deck, x) + pct(c, total), tone }));
  if (upParts.length) rows.push({ label: 'Helping it', items: say(upParts, upSum, 'up') });
  if (downParts.length) rows.push({ label: 'Holding it back', items: say(downParts, downSum, 'down') });
  const more: LogRow[] = [];
  const top = ranked.slice(0, tuning.steerLog.top).map((r) => r.card.name).filter((y) => y !== s.card.name);
  if (top.length) more.push({ label: 'Best matches now', text: list(top) });
  const tech = [`rank ${pos + 1}/${n}`, `score ${s.score.toFixed(1)}`, `pick ${why?.reason ?? '?'}${why?.detail ? ':' + why.detail : ''}`,
    ...(s.grades ? [`Q ${s.grades.quality.toFixed(1)} F ${s.grades.fit?.toFixed(1) ?? '-'} qGate ${s.grades.qGate.toFixed(2)} fGate ${s.grades.fGate.toFixed(2)}`] : []),
    parts.slice(0, 10).map(([k, c]) => `${k} ${c.toFixed(1)}`).join(', '),
    'features: ' + featuresOf(s.card).slice(0, 20).join(' '),
    'top: ' + ranked.slice(0, tuning.steerLog.top).map((r) => `${r.card.name} ${r.score.toFixed(1)}`).join(', ')];
  return { deck: deck.id, kind: 'show', title: `Showing ${s.card.name}`, card: s.card.name, summary: pos >= 0 ? `${band}: ${ordinal(pos + 1)} of ${n} cards it could show you.` : undefined, rows, more, tech };
}

const ordinal = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

const SWIPE_TITLE: Record<SwipeDir, [string, string]> = { left: ['You skipped', 'You said never'], right: ['You added', 'You loved'], up: ['Maybe:', 'Maybe:'] };

/** What one swipe changed underneath, in plain words. */
export function describeSwipe(card: Card | undefined, name: string, dir: SwipeDir, strong: boolean, before: Deck, after: Deck,
  settingsBefore: Settings, settingsAfter: Settings, m?: Momentum | null): Omit<LogEntry, 'at'> {
  const rows: LogRow[] = [];
  const act = after.history[after.history.length - 1];
  const sw = act?.kind === 'swipe' && act.name === name ? act : undefined;
  let summary: string | undefined;
  if (dir === 'left') {
    summary = sw?.blame === 'quality'
      ? 'The app reads this as "not a strong enough card", not "wrong theme". It keeps showing the theme, just better cards.'
      : sw?.blame === 'fit'
        ? 'The app reads this as "not what this deck is about", so it shows fewer cards like it.'
        : 'The app shows fewer cards like this one.';
  } else if (dir === 'right') summary = strong ? 'Added, and its themes became top priority for this deck.' : 'Added. The app shows more cards like it.';
  else summary = 'Saved to your Maybe pile. It nudges the feed a little toward cards like it.';
  // Taste on this card's traits (everything else fades a little each swipe).
  const taste = (sw?.features ?? [])
    .map((f) => [f, (after.affinity[f] || 0) - (before.affinity[f] || 0)] as const)
    .filter(([, d]) => Math.abs(d) >= tuning.steerLog.minChange)
    .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))
    .slice(0, tuning.steerLog.signals);
  const liked = taste.filter(([, d]) => d > 0).map(([f]) => label(f)), disliked = taste.filter(([, d]) => d < 0).map(([f]) => label(f));
  if (liked.length) rows.push({ label: 'Noted you like', items: liked.map((x) => ({ name: x, tone: 'up' })) });
  if (disliked.length) rows.push({ label: 'Noted you don\'t want', items: disliked.map((x) => ({ name: x, tone: 'down' })) });
  const stricter = Object.keys({ ...before.qualityBars, ...after.qualityBars }).filter((k) => (after.qualityBars?.[k] ?? 0) - (before.qualityBars?.[k] ?? 0) > 0.01);
  const looser = Object.keys({ ...before.qualityBars, ...after.qualityBars }).filter((k) => (after.qualityBars?.[k] ?? 0) - (before.qualityBars?.[k] ?? 0) < -0.01);
  if (stricter.length) rows.push({ label: 'Pickier about', text: `Only stronger ${list(stricter.map((k) => keyLabel(k)))} cards from now on.` });
  if (looser.length) rows.push({ label: 'Less picky about', text: `Less-played ${list(looser.map((k) => keyLabel(k)))} cards are OK too.` });
  const starred = (after.vision?.starred || []).filter((f) => !(before.vision?.starred || []).includes(f));
  if (starred.length) rows.push({ label: 'Top priority now', items: starred.map((f) => ({ name: label(f), tone: 'up' })) });
  if (dir === 'left') {
    const n = after.skips?.[name]?.n ?? 1;
    const ra = settingsAfter.rejected?.[name]?.decks.length ?? 0, rb = settingsBefore.rejected?.[name]?.decks.length ?? 0;
    rows.push({ label: 'This card', text: (n >= 2 ? 'Won\'t show up in this deck again.' : `Takes a break for ${tuning.feed.resurfaceAfter} swipes, then may come back once.`)
      + (ra !== rb && ra >= 2 ? ` You've now skipped it in ${ra} decks, so it ranks lower in every deck.` : '') });
  }
  const more: LogRow[] = [];
  const tech: string[] = [];
  if (m) {
    const pull = [...m.pull].filter(([, v]) => Math.abs(v) >= 0.1).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, tuning.steerLog.signals);
    const toward = pull.filter(([, v]) => v > 0).map(([f]) => label(f)), away = pull.filter(([, v]) => v < 0).map(([f]) => label(f));
    if (toward.length) rows.push({ label: 'Feed now leans toward', items: toward.map((x) => ({ name: x, tone: 'up' })) });
    if (away.length) rows.push({ label: 'And away from', items: away.map((x) => ({ name: x, tone: 'down' })) });
    const want = [...(m.contrast?.want ?? [])].filter(([, v]) => v > 0.05).map(([f]) => label(f));
    const decoy = [...(m.contrast?.decoy ?? [])].filter(([, v]) => v > 0.05).map(([f]) => label(f));
    if (want.length) more.push({ label: 'Worked out you want', text: `${list(want)}: your skips had the rest of what your picks share, but not this.` });
    if (decoy.length) more.push({ label: 'Not enough alone', text: `${list(decoy)}: your picks have it, but you skip cards that only have that.` });
    if (m.tribes?.size) more.push({ label: 'Creature types it follows', text: list([...m.tribes].map(label)) });
    tech.push('pull: ' + pull.map(([f, v]) => `${f} ${v.toFixed(2)}`).join(', '));
  }
  if (sw?.blame) tech.push(`blame ${sw.blame}${sw.learnScale !== undefined ? ` x${sw.learnScale.toFixed(2)}` : ''}`);
  if (taste.length) tech.push('taste: ' + taste.map(([f, d]) => `${f} ${d > 0 ? '+' : ''}${d.toFixed(2)}`).join(', '));
  if (!card) rows.push({ label: 'Note', text: 'The card hadn\'t loaded yet, so the app couldn\'t tell what it does.' });
  return { deck: after.id, kind: 'swipe', title: `${SWIPE_TITLE[dir][strong ? 1 : 0]} ${name}`, card: name, summary, rows, more, tech };
}
