import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ago, COMMENT_MAX, newsPill, readBuilder, readComment, readComments, readFollowing, readModComments, readMyComments, readNews, socialError } from '../src/engine/social';

const row = { id: 7, body: ' Nice deck ', at: 5, by: 'rat_king', mine: false, owner: true };

describe('comments', () => {
  it('reads a comment and drops malformed ones', () => {
    expect(readComment({ ...row, avatar: 'https://evil.example/x.png' })).toEqual({ id: 7, body: 'Nice deck', at: 5, by: 'rat_king', avatar: undefined, mine: false, owner: true });
    expect(readComment({ ...row, by: 'Not A Name' })).toBeUndefined();
    expect(readComment({ ...row, body: '  ' })).toBeUndefined();
    expect(readComment({ ...row, id: 'x' })).toBeUndefined();
    expect(readComment({ ...row, body: 'a\n\n\n\n\nb' })?.body).toBe('a\n\nb');
    expect(readComment({ ...row, body: 'x'.repeat(9000) })?.body).toHaveLength(COMMENT_MAX);
  });

  it('reads a page, and tells an unpublished deck from an empty one', () => {
    expect(readComments(null)).toBeUndefined();
    expect(readComments({ off: false, total: 0, comments: [] })).toEqual({ off: false, total: 0, comments: [] });
    expect(readComments({ total: 2, comments: [row, 'x'] })?.comments).toHaveLength(1);
  });

  it('reads comments with their deck, and the report queue', () => {
    expect(readMyComments([{ ...row, deck: 'abcDEF12', deckName: 'Rats', myDeck: true }, { ...row, deck: 'bad' }])).toHaveLength(1);
    expect(readModComments(null)).toBeUndefined();
    expect(readModComments({ reports: [{ ...row, deck: 'abcDEF12', reports: 3, hidden: true }], muted: ['bad_one', 'No Good'] })).toMatchObject({ reports: [{ reports: 3, hidden: true }], muted: ['bad_one'] });
  });

  it('allows the same length as the server', () => {
    const sql = readFileSync(new URL('../supabase/migrations/20261226_comments_follows.sql', import.meta.url), 'utf8');
    expect(sql).toContain(`char_length(body) between 1 and ${COMMENT_MAX}`);
  });
});

describe('following', () => {
  it('reads builder state and followed decks', () => {
    expect(readBuilder(null)).toBeUndefined();
    expect(readBuilder({ followers: 3, following: true })).toEqual({ followers: 3, following: true });
    expect(readFollowing({ following: 2, decks: [{ id: 'abcDEF12', commanders: ['X'] }, 1] })).toMatchObject({ following: 2, decks: [{ id: 'abcDEF12' }] });
  });

  it('says the most important news on Home', () => {
    const n = (x: object) => newsPill(readNews(x));
    expect(n({})).toBeUndefined();
    expect(n({ decks: 1 })).toEqual({ text: '1 new deck', tab: 'following' });
    expect(n({ decks: 4, comments: 2 })).toEqual({ text: '2 new comments', tab: 'comments' });
    expect(newsPill(readNews({ comments: 2 }), 1)).toEqual({ text: '1 report', tab: 'reports' });
    expect(newsPill(undefined, 2)?.tab).toBe('reports'); // comments still loading
    expect(n({ comments: 250 })?.text).toBe('99+ new comments');
  });

  it('puts server refusals in plain words', () => {
    expect(socialError(new Error('no links'))).toMatch(/Links/);
    expect(socialError(new Error('too many comments'))).toMatch(/minutes/);
    expect(socialError(new Error('Failed to fetch'))).toMatch(/server/);
  });

  it('shortens times', () => {
    const now = Date.UTC(2026, 11, 24);
    expect([10_000, 5 * 60_000, 3 * 3_600_000, 2 * 86_400_000].map((d) => ago(now - d, now))).toEqual(['just now', '5m', '3h', '2d']);
  });
});
