/**
 * First-run intro tiles: a few skippable cards that explain the swipes before someone builds a deck.
 * Shown once (settings.introSeen); Profile > Help > Replay the Intro shows them again.
 */
import type { Settings } from '../data/types';

export type IntroTile = 'welcome' | 'swipe' | 'strong' | 'spice' | 'install';

export interface IntroEnv {
  /** iPhone/iPad Safari, where Add to Home Screen lives under the Share button. */
  ios: boolean;
  /** Already opened from the home screen (installed). */
  installed: boolean;
}

/** Only brand-new users get the intro on their own: anyone who already has decks knows the swipes. */
export function shouldShowIntro(settings: Pick<Settings, 'introSeen'>, deckCount: number): boolean {
  return !settings.introSeen && deckCount === 0;
}

/** Get Started replaces Home's hero only for someone who has never made a deck (Matt 2026-12-12), not after deleting or finishing them. */
export function showGetStarted(settings: Pick<Settings, 'startedAt'>, deckCount: number): boolean {
  return !settings.startedAt && deckCount === 0;
}

/** A new visitor gets just the moves (Matt 2026-12-25). Replaying it from Profile shows every tile; the Home Screen tip only on iOS when not installed. */
export function introTiles(env: IntroEnv, replay = false): IntroTile[] {
  if (!replay) return ['swipe', 'strong'];
  const tiles: IntroTile[] = ['welcome', 'swipe', 'strong', 'spice'];
  if (env.ios && !env.installed) tiles.push('install');
  return tiles;
}

export function introEnv(): IntroEnv {
  if (typeof window === 'undefined') return { ios: false, installed: false };
  const ua = navigator.userAgent || '';
  // iPadOS reports itself as a Mac, so also check for touch.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  return { ios, installed };
}
