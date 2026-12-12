/** Deck nicknames: a deck's name is its nickname, or its commanders when it has none. */
export const NICKNAME_MAX = 40;

/** The name a deck gets when you don't give it one. */
export const commanderName = (commanders: string[]) => commanders.join(' + ');

/** Tidy a typed nickname: trimmed, single spaces, capped. Empty = no nickname. */
export const cleanNickname = (s: string | undefined) => (s || '').replace(/\s+/g, ' ').trim().slice(0, NICKNAME_MAX).trim();

/** The deck name to save: the nickname, else the commanders. */
export const deckName = (nickname: string | undefined, commanders: string[]) => cleanNickname(nickname) || commanderName(commanders);

/** The nickname part of a deck (empty when it's just named after its commanders). */
export const nicknameOf = (d: { name: string; commanders: string[] }) => (d.name && d.name !== commanderName(d.commanders) ? d.name : '');
