import type { CardSource } from './types';
import { edhrecSource } from './edhrec';
import { scryfallSource } from './scryfall';
import { spellbookSource } from './spellbook';
import { userDecksSource } from './userDecks';

/** Active card sources. Comment one out to disable it, or add your own. */
export const sources: CardSource[] = [edhrecSource, scryfallSource, spellbookSource, userDecksSource];
