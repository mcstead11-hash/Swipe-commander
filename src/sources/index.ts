import type { CardSource } from './types';
import { edhrecSource } from './edhrec';
import { scryfallSource } from './scryfall';
import { spellbookSource } from './spellbook';
import { userDecksSource } from './userDecks';
import { spiceSource } from './spice';
import { lookingForSource } from './lookingFor';
import { goalSource } from './goal';
import { bracketSource } from './bracket';
import { conceptSource } from './concept';
import { rulesSource } from './rules';
import { rulebreakerSource } from './rulebreaker';

/** Active card sources. Comment one out to disable it, or add your own. */
export const sources: CardSource[] = [edhrecSource, scryfallSource, spellbookSource, userDecksSource, spiceSource, lookingForSource, goalSource, bracketSource, conceptSource, rulesSource, rulebreakerSource];
