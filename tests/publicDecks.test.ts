import { describe, it, expect } from 'vitest';
import { readTile, readTiles, readMeta, readProfile, readMyShare, primerParagraphs, shortCount, publicRefOf, withoutPublic } from '../src/engine/publicDecks';

const AV = 'https://dedbpjqrmpbtzoggmtdp.supabase.co/storage/v1/object/public/avatars/u/avatar.webp';

describe('public decks', () => {
  it('reads a deck tile and drops anything malformed', () => {
    const t = readTile({ id: 'abcDEF12', name: ' Rats ', commanders: ['Marrow-Gnawer', 5], bracket: 9, themes: ['Rats', ''], count: 51, likes: 3, views: -1, forks: 'x', primer: true, by: 'rat_king', avatar: AV });
    expect(t).toMatchObject({ id: 'abcDEF12', name: 'Rats', commanders: ['Marrow-Gnawer'], bracket: 3, themes: ['Rats'], likes: 3, views: 0, forks: 0, primer: true, by: 'rat_king', avatar: AV });
    expect(readTile({ id: 'bad', commanders: ['X'] })).toBeUndefined();
    expect(readTile({ id: 'abcDEF12', commanders: [] })).toBeUndefined();
    expect(readTiles([{ id: 'abcDEF12', commanders: ['X'] }, null, 'x'])).toHaveLength(1);
  });

  it('only shows avatars from our own bucket and well-formed usernames', () => {
    for (const bad of [AV.replace('dedbpjqrmpbtzoggmtdp', 'someoneelse'), AV.replace('avatars/u', 'avatars/../other')]) expect(readMeta({ listed: true, avatar: bad })?.avatar).toBeUndefined();
    const m = readMeta({ listed: true, by: 'Not A Name', avatar: 'https://evil.example/x.png', likes: 2, liked: true });
    expect(m).toMatchObject({ listed: true, by: undefined, avatar: undefined, likes: 2, liked: true, mine: false });
    expect(readProfile({ username: 'ok_name', decks: [{ id: 'abcDEF12', commanders: ['X'] }] })?.decks).toHaveLength(1);
    expect(readProfile({ username: 'x' })).toBeUndefined();
    expect(readMyShare({ id: 'abcDEF12', listed: true, primer: '  hi ' })).toMatchObject({ listed: true, primer: 'hi' });
  });

  it('splits primers into paragraphs and shortens counts', () => {
    expect(primerParagraphs('One\nline two\n\n\nThree  \n')).toEqual(['One\nline two', 'Three']);
    expect([shortCount(999), shortCount(1200), shortCount(1000), shortCount(25_400)]).toEqual(['999', '1.2k', '1k', '25k']);
  });

  it('reads profile and browse links', () => {
    expect(publicRefOf({ search: '?u=Rat_King' })).toEqual({ user: 'rat_king' });
    expect(publicRefOf({ search: '?u=no way' })).toBeUndefined();
    expect(publicRefOf({ search: '?browse=Marrow-Gnawer' })).toEqual({ browse: 'Marrow-Gnawer' });
    expect(publicRefOf({ search: '?browse' })).toEqual({ browse: '' });
    expect(withoutPublic({ pathname: '/', search: '?u=a_b&x=1', hash: '#h' })).toBe('/?x=1#h');
  });
});
