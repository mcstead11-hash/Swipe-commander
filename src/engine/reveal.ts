import { tuning } from '../config/tuning';
import type { Baseline, Card, Color, Deck } from '../data/types';
import type { Candidate } from '../sources/types';
import type { Combo } from '../sources/spellbook';
import type { CommanderAverage } from '../sources/edhrec';
import { cached, isBasic } from '../data/cards';
import { deckThemes, analyze, type ThemeRow } from './analytics';
import { fmt, roleFits, targets, suggestedLands, type DeckStats } from './stats';
import { relevantCombos } from './combos';
import { gamePlan, type PlanLine } from './gamePlan';
import { themeFeaturesOf } from './direction';
import { chipKey } from './score';
import { isThemeKey, themeLabel } from './themes';
import { rolesOf } from './roles';
import { merit, type Grades } from './quality';

/**
 * The finished-deck reveal (Matt 2026-12-14): when a deck you're building reaches 100 cards, one screen
 * sums it up: its game plan in plain words, its strongest cards and combos, and how it stacks up against a
 * typical list for the commander. All rule-based (no AI). Shown once per deck, replayable from Overview.
 */

const R = () => tuning.reveal;

/** Did this deck just reach 100? Build decks only, once per deck, and only on the change (not on opening a done deck). */
export function revealDue(deck: Deck, stats: Pick<DeckStats, 'size'>, prevSize: number | undefined): boolean {
  if (!R().on || deck.mode !== 'build' || deck.revealSeen) return false;
  return stats.size === 100 && prevSize !== undefined && prevSize !== 100;
}

/** "Atraxa" from "Atraxa, Praetors' Voice"; partners joined with &. */
export const shortName = (commanders: string[]) =>
  commanders.map((n) => n.split(' // ')[0].split(',')[0].trim()).join(' & ');

const list = (xs: string[]) => (xs.length <= 1 ? xs[0] ?? '' : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** One headline from the deck's own top themes. */
export function headline(themes: string[], commanders: string[]): string {
  const who = shortName(commanders);
  if (!themes.length) return `Strong cards that back up ${who}.`;
  if (themes.length === 1) return `${themes[0]} through and through, led by ${who}.`;
  if (themes.length === 2) return `${themes[0]} first, with ${themes[1]} on the side.`;
  return `${themes[0]} first, backed by ${list(themes.slice(1, 3))}.`;
}

/** Curve and interaction, only when the deck stands out: what's true of most decks isn't worth a line (Matt 2026-12-23). */
export function paceLine(avgMv: number): string {
  return avgMv < R().fastBelow ? 'Low curve: it gets going early.' : '';
}

export function interactionLine(count: number, want: number): string {
  if (!want) return '';
  const r = count / want;
  if (r >= R().interaction.plentyAt) return `Plenty of answers (${count} pieces of interaction).`;
  if (r < R().interaction.lightBelow) return `Light on answers (${count}): it races more than it stops things.`;
  return '';
}

/** The themes a finished deck is said to be about: the reveal's chips and the share picture's (engine/share.ts). */
export const topThemes = (deck: Deck): ThemeRow[] => deckThemes(deck).slice(0, R().themes);

export interface StarCard { card: Card; why: string }
export type Diff = 'more' | 'fewer' | 'par';
export interface CompareRow { label: string; yours: string; typical: string; diff: Diff }
export interface Reveal {
  headline: string;
  lines: string[];
  plan: PlanLine[];
  themes: ThemeRow[];
  stars: StarCard[];
  combos: Combo[];
  compare: CompareRow[];
  /** What the typical numbers come from. */
  compareFrom: { edhrecDecks?: number; favorites?: number };
  /** Cards most decks for this commander run, and your own picks (rarely run for it). Only with EDHREC data. */
  edhrec?: { regulars: number; own: number; total: number };
}

export interface RevealInput {
  deck: Deck;
  stats: DeckStats;
  baseline: Baseline;
  identity: Color[];
  combos: Combo[];
  pool?: Map<string, Candidate>;
  grade?: (c: Card) => Grades | undefined;
  avg?: CommanderAverage | null;
  lookup?: (n: string) => Card | undefined;
}

/** Unique main-deck nonland cards other than commanders and basics. */
function spells(deck: Deck, lookup: (n: string) => Card | undefined): Card[] {
  const out = new Map<string, Card>();
  for (const dc of deck.cards) {
    if (dc.board !== 'main' || deck.commanders.includes(dc.name) || isBasic(dc.name)) continue;
    const c = lookup(dc.name);
    if (c && !c.isLand) out.set(c.name, c);
  }
  return [...out.values()];
}

const diffOf = (have: number, want: number, near: number): Diff => (have - want > near ? 'more' : want - have > near ? 'fewer' : 'par');
const countNear = (want: number) => Math.max(R().compare.nearCount, want * R().compare.nearShare);

/** Average mana value of a curve (index = MV, last index = that or more). */
export function curveAvg(curve: number[]): number {
  let n = 0, s = 0;
  curve.forEach((v, i) => { n += v; s += v * i; });
  return n ? s / n : 0;
}

/** The deck's best cards: good (Quality) and on-plan (Fit), with combo pieces and signature cards nudged up. */
export function starCards(cards: Card[], input: Pick<RevealInput, 'deck' | 'pool' | 'grade' | 'combos'>, themes: ThemeRow[], n = R().stars): StarCard[] {
  const pieces = new Set(relevantCombos(input.combos).flatMap((c) => c.cards));
  const top = new Map(themes.slice(0, 3).map((t) => [t.key, t.label]));
  const scored = cards.map((c) => {
    const g = input.grade?.(c);
    const sig = input.pool?.get(c.name)?.signals || {};
    const q = g?.quality ?? merit(c, sig) * 10;
    const f = g?.fit;
    let s = f === undefined ? q : 0.5 * (q + f) + 0.5 * Math.min(q, f);
    const syn = sig['edhrec.synergy'] ?? 0;
    s += Math.max(0, syn) * R().synergyWeight;
    if (pieces.has(c.name)) s += R().comboBonus;
    const themeKey = themeFeaturesOf(c).map(chipKey).find((k) => top.has(k));
    if (themeKey) s += R().themeBonus;
    let why = '';
    if (pieces.has(c.name)) why = '∞ Combo piece';
    else if (g?.fitKey && isThemeKey(g.fitKey) && (g.fitLevel === 'payoff' || g.fitLevel === 'enabler')) why = `${themeLabel(g.fitKey)} ${g.fitLevel === 'payoff' ? 'payoff' : 'engine'}`;
    else if (syn >= R().signatureSynergy) why = `Signature card for ${shortName(input.deck.commanders)}`;
    else if (themeKey) why = top.get(themeKey)!;
    else if (c.gameChanger) why = 'Game Changer';
    else {
      const role = rolesOf(c).map((k) => tuning.roles.find((r) => r.key === k)?.label).find(Boolean);
      why = role || 'Strong card';
    }
    return { card: c, why, s };
  });
  return scored.sort((a, b) => b.s - a.s || (a.card.edhrecRank ?? 1e9) - (b.card.edhrecRank ?? 1e9)).slice(0, n).map(({ card, why }) => ({ card, why }));
}

export function buildReveal(input: RevealInput): Reveal {
  const { deck, stats, baseline, identity, avg } = input;
  const lookup = input.lookup ?? cached;
  const a = analyze(deck, baseline, identity, stats);
  const themes = topThemes(deck);
  const cards = spells(deck, lookup);
  const t = targets(baseline, stats, identity);

  const combos = relevantCombos(input.combos).slice().sort((x, y) => (y.popularity ?? 0) - (x.popularity ?? 0)).slice(0, R().combos);
  const best = starCards(cards, input, themes, cards.length);
  const plan = gamePlan({ deck, commanders: deck.commanders.map(lookup).filter((c): c is Card => !!c), cards: best.map((s) => s.card), combos });
  const wantInter = a.interaction.roles.reduce((s, k) => s + (t.roles[k] || 0), 0);
  const lines = [
    ...plan.notes,
    paceLine(stats.avgMv),
    interactionLine(a.interaction.count, wantInter),
  ].filter(Boolean);

  // Compare: lands, curve and creatures against EDHREC's average deck for this commander; roles against typical counts.
  const compare: CompareRow[] = [];
  const typLands = avg?.lands ?? suggestedLands(stats);
  compare.push({ label: 'Lands', yours: fmt(stats.lands), typical: fmt(typLands), diff: diffOf(stats.lands, typLands, R().compare.nearLands) });
  const typMv = avg && curveAvg(avg.curve) ? curveAvg(avg.curve) : curveAvg(t.curve);
  if (typMv) compare.push({ label: 'Avg Mana Value', yours: stats.avgMv.toFixed(2), typical: typMv.toFixed(2), diff: diffOf(stats.avgMv, typMv, R().compare.nearMv) });
  if (avg?.types.creature !== undefined) {
    const mine = a.types.find((x) => x.label === 'Creature')?.count ?? 0;
    compare.push({ label: 'Creatures', yours: String(mine), typical: String(avg.types.creature), diff: diffOf(mine, avg.types.creature, countNear(avg.types.creature)) });
  }
  for (const k of R().compareRoles) {
    if (!roleFits(k, identity) || !t.roles[k]) continue;
    const label = tuning.roles.find((r) => r.key === k)?.label ?? k;
    const have = stats.roles[k] ?? 0;
    compare.push({ label, yours: fmt(have), typical: String(t.roles[k]), diff: diffOf(have, t.roles[k], countNear(t.roles[k])) });
  }

  // EDHREC: how much of the deck is the usual list for this commander, and how much is yours.
  let edhrec: Reveal['edhrec'];
  const inc = (c: Card) => input.pool?.get(c.name)?.signals['edhrec.inclusion'];
  if (input.pool && [...input.pool.values()].some((c) => c.signals['edhrec.inclusion'] !== undefined)) {
    edhrec = {
      regulars: cards.filter((c) => (inc(c) ?? 0) >= R().regularAt).length,
      own: cards.filter((c) => (inc(c) ?? 0) < R().ownBelow).length,
      total: cards.length,
    };
  }

  return {
    headline: headline(themes.map((x) => x.label), deck.commanders),
    lines,
    plan: plan.lines,
    themes,
    stars: best.slice(0, R().stars),
    combos,
    compare,
    compareFrom: { edhrecDecks: avg?.decks || undefined, favorites: baseline.deckCount || undefined },
    edhrec,
  };
}

/** Short words for a compare row. */
export const diffWord = (d: Diff) => (d === 'more' ? 'More' : d === 'fewer' ? 'Fewer' : 'On Par');
