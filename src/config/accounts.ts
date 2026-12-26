/**
 * Sign-in accounts (Supabase, project "swipeforge" in Matt's Supabase org).
 * The url and publishable key are public by design: every table is locked to its owner
 * by row-level security (see supabase/migrations). Never put a secret/service key here.
 *
 * A provider only shows its sign-in button once `ready` is true, which needs its login app
 * set up in the Supabase dashboard (Authentication > Sign In / Providers). With none ready,
 * Profile looks exactly like it did before accounts.
 *
 * Accounts are core (sync is free forever, Fan Content Policy). Supporter extras still go
 * through monetization.perks / hasPerk(); the account only supplies the tier.
 */
export type ProviderId = 'google' | 'discord';

export const accounts = {
  url: 'https://dedbpjqrmpbtzoggmtdp.supabase.co',
  key: 'sb_publishable_ZEpFxDrMFSnB5fLZTveoNw_4dhlI58f',
  providers: [
    { id: 'google', label: 'Google', ready: true },
    { id: 'discord', label: 'Discord', ready: true },
  ] as { id: ProviderId; label: string; ready: boolean }[],
  /** SwipeForge's own accounts: email + password, with emailed codes for confirming, resetting and
   * password-free sign-in. Needs real mail (custom SMTP in Supabase) and the code email templates. */
  email: { ready: true, minPassword: 8 },
  /** Save every visitor's data (Matt 2026-12-12): a guest (anonymous) account starts quietly on the first visit
   * and syncs like a real one; signing in later carries the decks over. Needs "Allow anonymous sign-ins" on in Supabase. */
  guests: true,
  /** "Are you a person?" checks on account calls (Cloudflare Turnstile, engine/captcha.ts). The site key is public;
   * its secret key belongs only in Supabase (Authentication > Attack Protection), never here. Empty = off.
   * Order matters: ship the site key first, then turn the check on in Supabase, or new visitors get no account. */
  captcha: { siteKey: '0x4AAAAAAHDDhqvRgV84pTSW', host: 'https://challenges.cloudflare.com', timeoutMs: 15_000 },
  /** Publish, Browse Decks, likes and @username profiles (supabase/migrations/20261213b_public_decks.sql).
   * Stays off until that migration is applied, so nothing points at server functions that aren't there yet. */
  publicDecks: true,
  /** Comments on published decks and following (supabase/migrations/20261226_comments_follows.sql).
   * Stays off until that migration is applied. */
  social: true,
  /** Decks built here go into Browse when they reach 100 cards, unless Private (Matt 2026-12-24, engine/autoPublish.ts). */
  autoPublish: true,
  /** Wait this long after the last edit before sending changes up. */
  pushDebounceMs: 4000,
  requestTimeoutMs: 20_000, // any account-server request (sync, Browse, profiles, uploads) gives up after this long
  /** Check for changes from other devices when the app comes back to the front, at most this often. */
  pullEveryMs: 30_000,
};

export const accountsOn = (cfg = accounts) => !!cfg.url && !!cfg.key && (cfg.email.ready || cfg.providers.some((p) => p.ready));
