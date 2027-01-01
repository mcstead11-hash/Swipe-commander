import { describe, it, expect } from 'vitest';
import { challengeChip, chipInGoal, goalIsChips, toggleGoalChip } from '../src/engine/goal';
import { tuning } from '../src/config/tuning';

describe('challenge theme chip', () => {
  it('lands on the matching archetype chip', () => {
    expect(challengeChip('Landfall')).toBe('Landfall');
    expect(challengeChip('Lifegain and drain')).toBe('Lifegain & Drain');
    expect(challengeChip('Blink and ETBs')).toBe('Blink & ETB');
    expect(challengeChip('Go-wide tokens')).toBe('Tokens');
    expect(challengeChip('Sacrifice / aristocrats')).toBe('Aristocrats');
    expect(challengeChip('+1/+1 counters')).toBe('+1/+1 Counters');
  });
  it('keeps a theme with no matching chip as its own chip, never a looser one', () => {
    expect(challengeChip('Artifact tokens')).toBe('Artifact tokens');
    expect(challengeChip('Dragons')).toBe('Dragons');
    expect(challengeChip('Only commons')).toBe('Only commons');
    expect(challengeChip('Lands matter')).toBe('Lands matter');
  });
  it('every challenge theme shows as picked in its own goal text', () => {
    for (const t of tuning.challenge.themes) {
      const chip = challengeChip(t);
      const goal = `Build around ${chip}`;
      expect(chipInGoal(goal, chip, [t]), t).toBe(true);
      const others = tuning.goal.chips.filter((c) => c !== chip && chipInGoal(goal, c));
      expect(others, t).toEqual([]);
    }
  });
  it('old challenge goals still light the chip through the theme name', () => {
    expect(chipInGoal('Build around Go-wide tokens', 'Tokens', ['Go-wide tokens'])).toBe(true);
  });
});

describe('tapping goal chips', () => {
  it('never duplicates a theme already in the goal', () => {
    expect(toggleGoalChip('Build around Landfall, Artifacts', 'Landfall')).toBe('Artifacts');
    expect(toggleGoalChip('Build around Landfall', 'Artifacts')).toBe('Build around Landfall, Artifacts');
    expect(toggleGoalChip('lifegain and drain', 'Lifegain & Drain')).toBe('');
    expect(toggleGoalChip('Tokens, tokens', 'Tokens')).toBe('');
    expect(toggleGoalChip('', 'Voltron')).toBe('Voltron');
  });
});

describe('a goal that is only ideas', () => {
  const chips = tuning.goal.chips;
  it('needs no Looking For', () => {
    for (const g of ['Reanimator', 'reanimator', 'Tokens, Lifegain and drain', 'Build around Landfall', ...chips]) expect(goalIsChips(g, chips), g).toBe(true);
  });
  it('does once it says anything else', () => {
    for (const g of ['', 'Reanimator with big demons', 'Tokens, a little burn', 'no tokens']) expect(goalIsChips(g, chips), g).toBe(false);
  });
  it('still looks for what the idea brings along', async () => {
    const { goalFeatures } = await import('../src/engine/goal');
    expect(goalFeatures('Reanimator').length).toBeGreaterThan(1);
  });
});

describe('goal labels', () => {
  it('shows each label once', async () => {
    const { featureLabels } = await import('../src/engine/score');
    const { goalFeatures } = await import('../src/engine/goal');
    const labels = featureLabels(goalFeatures('Build around Lands matter'));
    expect(new Set(labels).size).toBe(labels.length);
  });
});
