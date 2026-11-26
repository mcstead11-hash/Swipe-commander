/**
 * Fresh win-plan sentences for measuring how well the goal box reads plans.
 * Each step lists mechanics that would count as "understood" (any one is enough);
 * `not` lists mechanics that must NOT be in the goal (negations like "stop their recursion").
 * Wording is deliberately different from the phrase lists in tuning.goal.
 */
export interface GoalCase { text: string; steps: string[][]; not?: string[] }

const TOKENS = ['otag:synergy-token', 'theme:tokens'];
const SAC = ['otag:sacrifice-outlet', 'otag:death-trigger', 'theme:sacrifice'];
const DRAIN = ['otag:life-drain', 'theme:burn', 'otag:punisher'];
const PUMP = ['otag:anthem', 'theme:overrun'];
const ATTACK = ['theme:attack', 'theme:overrun', 'otag:anthem', 'otag:extra-combat'];

export const GOAL_SET: GoalCase[] = [
  { text: 'Churn out an army of 1/1 soldiers, buff them with anthems and attack every turn', steps: [TOKENS, PUMP, ATTACK] },
  { text: 'Feed my creatures to sac outlets and make each opponent lose life whenever something dies', steps: [SAC, DRAIN] },
  { text: 'Ramp hard early and drop enormous eldrazi', steps: [['otag:land-ramp', 'otag:mana-rock', 'otag:mana-dork', 'role:ramp'], ['theme:big', 'theme:cheat']] },
  { text: 'Dump creatures in my yard and reanimate the best one', steps: [['otag:self-mill', 'theme:graveyard', 'otag:discard'], ['otag:reanimate']] },
  { text: "Take control of my opponents' creatures and use them against them", steps: [['otag:theft', 'otag:threaten', 'theme:theft']] },
  { text: 'Hand my opponents cursed permanents that hurt them', steps: [['otag:donate', 'theme:gifts'], ['otag:punisher', 'theme:burn']] },
  { text: 'Cast a ton of cheap instants and sorceries and get value every time I do', steps: [['otag:cast-trigger', 'theme:spells']] },
  { text: 'Flicker my ETB creatures over and over', steps: [['otag:blink', 'otag:flicker-creature', 'theme:blink', 'theme:etb']] },
  { text: 'Deck everyone by milling their libraries', steps: [['otag:mill', 'theme:mill']] },
  { text: 'Stack +1/+1 counters on my team and proliferate', steps: [['otag:counters-matter', 'theme:counters']] },
  { text: 'Gain a bunch of life and punish opponents with it', steps: [['otag:synergy-lifegain', 'otag:lifegain-matters', 'theme:lifegain'], DRAIN] },
  { text: 'Play lots of lands each turn and get triggers off them', steps: [['otag:extra-land', 'otag:lands-matter', 'otag:landfall', 'theme:landfall']] },
  { text: 'Load my commander up with equipment and kill people with commander damage', steps: [['otag:synergy-equipment', 'theme:equipment', 'theme:voltron'], ['theme:voltron']] },
  { text: 'Make treasures and food and sacrifice them for value', steps: [['theme:artifact-tokens', 'otag:synergy-artifact'], ['otag:sacrifice-outlet']] },
  { text: 'Wheel everyone every turn and punish them for drawing', steps: [['otag:wheel', 'theme:discard'], ['otag:punisher', 'theme:burn']] },
  { text: 'Grow a wall of enchantments and draw off every one', steps: [['otag:enchantress', 'otag:synergy-enchantment', 'theme:enchantments']] },
  { text: 'Take extra combat steps with a big board', steps: [['otag:extra-combat']] },
  { text: 'Make the table fight each other so nobody attacks me', steps: [['kw:goad', 'theme:politics', 'otag:goad', 'otag:pillowfort']] },
  { text: 'Copy my big spells and cast them twice', steps: [['otag:copy-spell', 'otag:copy', 'theme:copy']] },
  { text: 'Assemble a pile of planeswalkers and protect them', steps: [['theme:superfriends']] },
  { text: 'Crew a fleet of vehicles and smash face', steps: [['theme:vehicles'], ATTACK] },
  { text: 'Lock out the table with tax effects until I can win with drain', steps: [['otag:tax', 'theme:stax'], DRAIN] },
  { text: 'Make everyone draw extra cards and get bigger together', steps: [['otag:group-hug', 'theme:politics']] },
  // Negations: what the plan does NOT want (or wants to stop) must not be sought.
  { text: 'Stop their recursion and grind them out with card advantage', steps: [['otag:graveyard-hate']], not: ['otag:recursion', 'otag:reanimate', 'theme:graveyard'] },
  { text: 'Go wide with tokens but no sacrifice stuff', steps: [TOKENS], not: ['otag:sacrifice-outlet', 'otag:death-trigger', 'theme:sacrifice'] },
  { text: 'Burn everyone out without any infinite combos or stax', steps: [['theme:burn', 'otag:pinger', 'otag:life-drain']], not: ['otag:tax', 'theme:stax'] },
  { text: "Counter their best spells and keep the board clear, I don't want to attack much", steps: [['otag:counterspell', 'role:counter'], ['role:wipe', 'otag:board-wipe', 'role:removal']], not: ['theme:attack', 'theme:overrun'] },
  { text: 'Hate on graveyard decks and win through flyers', steps: [['otag:graveyard-hate'], ['theme:flying']], not: ['otag:reanimate', 'otag:self-mill', 'theme:graveyard'] },
  { text: 'Reanimate big things, but not by milling myself', steps: [['otag:reanimate']], not: ['otag:self-mill', 'otag:mill'] },
  { text: 'Keep my life total high without lifegain triggers, just big blockers and fogs', steps: [['otag:fog', 'otag:pillowfort']], not: ['otag:synergy-lifegain', 'otag:lifegain-matters'] },
];

export interface GoalScore { steps: number; stepHits: number; full: number; negations: number; negationsOk: number; misses: string[] }

/** Scores one parser over the set. `read` returns the goal's mechanics, in order. */
export async function scoreGoals(read: (text: string) => Promise<string[]> | string[], set = GOAL_SET): Promise<GoalScore> {
  const s: GoalScore = { steps: 0, stepHits: 0, full: 0, negations: 0, negationsOk: 0, misses: [] };
  for (const c of set) {
    const got = await read(c.text);
    const ok = c.steps.map((alts) => alts.some((a) => got.includes(a)));
    const bad = (c.not || []).filter((f) => got.includes(f));
    s.steps += c.steps.length; s.stepHits += ok.filter(Boolean).length;
    if (c.not) { s.negations++; if (!bad.length) s.negationsOk++; }
    if (ok.every(Boolean) && !bad.length) s.full++;
    else s.misses.push(`${c.text}\n   -> ${got.join(' ') || '(nothing)'}${bad.length ? `  [should not have: ${bad.join(' ')}]` : ''}`);
  }
  return s;
}
