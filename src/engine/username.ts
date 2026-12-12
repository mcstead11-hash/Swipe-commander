/** Usernames (Matt 2026-12-12): unique @handles, 3-20 lowercase letters, numbers or underscores.
 * Same rule as the profiles.username check in supabase/migrations/20261212_usernames.sql. */
export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

/** What the person typed, as it will be saved: lowercase, no @, spaces become underscores. */
export const cleanUsername = (s: string) => s.trim().replace(/^@+/, '').replace(/\s+/g, '_').toLowerCase();

/** A short reason the name can't be used, or undefined when the format is fine. */
export function usernameProblem(s: string): string | undefined {
  const u = cleanUsername(s);
  if (!u) return 'Pick a username.';
  if (u.length < 3) return 'At least 3 characters.';
  if (u.length > 20) return '20 characters at most.';
  if (!USERNAME_RE.test(u)) return 'Letters, numbers and _ only.';
  return undefined;
}
