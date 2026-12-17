import { gameChangerGroups, gameChangersRemoved } from '../config/gameChangers';

/* Game Changer checks by name, from the official list in config/gameChangers.ts. */

const key = (n: string) => n.split(' // ')[0].trim().toLowerCase();
const ON = new Set(Object.values(gameChangerGroups).flat().map(key));
const OFF = new Set(gameChangersRemoved.map(key));
const FAST = new Set(gameChangerGroups.fastMana.map(key));

/** Is this a Game Changer? The official list wins; otherwise Scryfall's flag stands. */
export const gameChangerFlag = (name: string, scryfall: boolean) => (ON.has(key(name)) ? true : OFF.has(key(name)) ? false : scryfall);

/** A Permanent Fast Mana Game Changer (none allowed at bracket 3, up to 3 at bracket 4). */
export const isFastManaGameChanger = (name: string) => FAST.has(key(name));
