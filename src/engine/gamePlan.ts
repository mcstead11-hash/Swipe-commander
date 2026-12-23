import { tuning } from '../config/tuning';
import { PLAYS } from '../config/gamePlan';
import type { Card, Deck } from '../data/types';
import type { Combo } from '../sources/spellbook';
import { goalPlan } from './goal';
import { themeFeaturesOf } from './direction';
import { chipKey, chipLabel } from './score';
import { ownCreatureTypes, tribePlural } from './tribes';

/**
 * The finished deck's game plan (Matt 2026-12-23): what it does each game and how it wins, read from the cards
 * actually in it, with the goal deciding what leads. Rule-based. A theme is only called the win when it can really
 * end a game (config/gamePlan.ts `wins`), and nothing here says what's true of almost every deck.
 */
export interface PlanLine { role: 'engine' | 'win'; text: string; cards: string[]; count: number }
export interface GamePlan { lines: PlanLine[]; notes: string[] }

export interface GamePlanInput {
  deck: Deck;
  commanders: Card[];
  /** Unique nonland cards in the deck, best first (the examples named on each line come from the front). */
  cards: Card[];
  /** Infinite combos in the deck, most played first. */
  combos: Combo[];
}

interface Group { key: string; label: string; sub?: string; cards: Card[]; weight: number; commander?: Card }

const P = () => tuning.reveal.plan;
const WINS_GAME = /\b(?:you win the game|(?:opponents?|players?|they) loses? the game)\b/i;

/** "Sram, Senior Edificer" -> "Sram", "Fire // Ice" -> "Fire". Only a legend's name is cut at the comma. */
const cardName = (c: Card) => {
  const face = c.name.split(' // ')[0];
  return /\bLegendary\b/.test(c.typeLine) ? face.split(',')[0] : face;
};

function groupsOf(cards: Card[], commanders: Card[]): Map<string, Group> {
  const out = new Map<string, Group>();
  const add = (c: Card, commander: boolean) => {
    const seen = new Set<string>();
    for (const f of themeFeaturesOf(c)) {
      const key = chipKey(f);
      if (seen.has(key)) continue;
      seen.add(key);
      const g = out.get(key) ?? { key, label: chipLabel(f), sub: !PLAYS[key] && f.startsWith('sub:') ? f : undefined, cards: [], weight: 0 };
      if (commander) { g.commander ??= c; g.weight += 2; } else { g.cards.push(c); g.weight++; }
      out.set(key, g);
    }
  };
  commanders.forEach((c) => add(c, true));
  cards.forEach((c) => add(c, false));
  return out;
}

const does = (g: Group) => (g.sub ? `Build a team of ${tribePlural(g.sub)}` : PLAYS[g.key]?.does);
const wins = (g: Group) => (g.sub ? `Swing with a board full of ${tribePlural(g.sub)}` : PLAYS[g.key]?.wins);
/** Can lead the plan and end the game too (make tokens, then swing with them). */
const both = (g: Group) => !!g.sub || !!PLAYS[g.key]?.both;

/** How much of `g` the lines already chosen cover (Artifacts in an Equipment deck is the same cards again). */
function covered(g: Group, chosen: Group[]): number {
  const have = new Set(chosen.flatMap((x) => x.cards.map((c) => c.name)));
  return g.cards.filter((c) => have.has(c.name)).length / Math.max(1, g.cards.length);
}

export function gamePlan({ deck, commanders, cards, combos }: GamePlanInput): GamePlan {
  const groups = groupsOf(cards, commanders);
  const off = new Set([...(deck.vision?.goalAvoid ?? []), ...(deck.vision?.offThemes ?? [])].map(chipKey));
  const enough = (g?: Group): g is Group => !!g && g.cards.length >= P().minCards && !off.has(g.key) && !!does(g);

  // Creature types named in the goal: every card of the type counts, not just the ones whose text cares.
  const tribes: Group[] = [];
  for (const sub of new Set((deck.vision?.goalFeatures ?? []).filter((f) => f.startsWith('sub:')))) {
    const key = chipKey(sub), caring = new Set(groups.get(key)?.cards ?? []);
    const mine = cards.filter((c) => caring.has(c) || ownCreatureTypes(c).includes(sub));
    if (PLAYS[key] || mine.length < P().minCards) continue;
    const commander = commanders.find((c) => ownCreatureTypes(c).includes(sub));
    const g: Group = { key, label: tribePlural(sub), sub, cards: mine, weight: mine.length + (commander ? 2 : 0), commander };
    groups.set(key, g);
    tribes.push(g);
  }

  // The goal's steps, each as the first of its themes the deck really has.
  const steps = deck.vision?.goal?.trim() ? goalPlan(deck.vision.goal, deck.commanders) : [];
  const goal: { g: Group; finisher: boolean }[] = tribes.map((g) => ({ g, finisher: false }));
  const notes: string[] = [];
  for (const st of steps) {
    const keys = [...new Set(st.features.map(chipKey))].filter((k) => PLAYS[k] && k !== 'tribal');
    const has = keys.map((k) => groups.get(k)).filter(enough);
    // A finishing step is its theme that can end a game ("voltron" is tagged Equipment first).
    const g = (st.role === 'finisher' ? has.find(wins) : undefined) ?? has[0];
    if (g) { if (!goal.some((x) => x.g === g)) goal.push({ g, finisher: st.role === 'finisher' }); }
    // Attacking and big creatures need no theme cards of their own, so a low count there means nothing.
    else if (keys.length && !keys.some((k) => off.has(k) || P().noNote.includes(k))) {
      const n = groups.get(keys[0])?.cards.length ?? 0;
      const label = chipLabel('theme:' + keys[0]);
      notes.push(n ? `Light on ${label} from your goal (${n} card${n > 1 ? 's' : ''}).` : `No ${label} cards yet, though your goal asks for them.`);
    }
  }
  const ranked = [...groups.values()].filter(enough).sort((a, b) => b.weight - a.weight || a.label.localeCompare(b.label));

  // How it wins: what the goal says, then the deck's strongest theme that can end a game.
  const win = goal.filter((x) => x.finisher).map((x) => x.g).reverse().find(wins)
    ?? goal.map((x) => x.g).find(wins)
    ?? ranked.find((g) => wins(g) && g.cards.length >= P().winCards);

  // What it does to get there: the deck's biggest theme and the goal's own steps, in the goal's order.
  const canLead = (g: Group) => g !== win || both(g);
  const engine = goal.map((x) => x.g).filter(canLead);
  const lead = ranked.find(canLead);
  if (lead && !engine.includes(lead) && engine.length < P().maxEngine && engine.every((g) => g.weight < lead.weight) && covered(lead, engine) < P().sameCards) engine.unshift(lead);
  engine.splice(P().maxEngine);
  for (const g of ranked) {
    if (engine.length >= P().minEngine) break;
    if (canLead(g) && !engine.includes(g) && covered(g, engine) < P().sameCards) engine.push(g);
  }

  // Each line names a couple of cards, without repeating one from the line above while others are left.
  const used = new Set<string>();
  const examples = (cs: Card[]) => {
    const fresh = cs.filter((c) => !used.has(c.name));
    const out = (fresh.length ? fresh : cs).slice(0, P().examples);
    out.forEach((c) => used.add(c.name));
    return out.map(cardName);
  };
  const who = (g: Group) => (g.commander ? cardName(g.commander) : 'one creature');
  const line = (role: PlanLine['role'], text: string, cs: Card[], g?: Group): PlanLine =>
    ({ role, text: g ? text.replace('{who}', who(g)) : text, cards: examples(cs), count: cs.length });

  const lines = engine.map((g) => line('engine', does(g)!, g.cards, g));
  if (win) lines.push(line('win', wins(win)!, win.cards, win));
  const alt = cards.filter((c) => WINS_GAME.test(c.oracle.replace(/\([^)]*\)/g, '')));
  const hasWin = () => lines.some((l) => l.role === 'win');
  if (combos.length) lines.push({ role: 'win', text: `${hasWin() ? 'Or go' : 'Go'} infinite with ${combos[0].cards.join(' + ')}`, cards: [], count: 0 });
  else if (alt.length) lines.push(line('win', hasWin() ? 'Or win on the spot' : 'Win on the spot', alt));
  if (!hasWin()) {
    const power = (c: Card) => Number(c.power) || 0;
    const creatures = cards.filter((c) => /\bCreature\b/.test(c.typeLine)).sort((a, b) => power(b) - power(a) || b.mv - a.mv);
    if (creatures.length >= P().combatCreatures) lines.push(line('win', 'Win through combat, led by your biggest creatures', creatures));
    else notes.push('No clear way to win yet.');
  }
  return { lines, notes };
}
