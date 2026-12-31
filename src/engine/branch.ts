import { tuning } from '../config/tuning';
import type { Baseline, Card, Color, Deck, Settings } from '../data/types';
import { cached, searchChecked } from '../data/cards';
import type { Candidate } from '../sources/types';
import { hasTraits, ownTraits, partnerTraits, readTraits, thingsMade, traitOf, traitQuery } from './branchTraits';
import { plainToScryfall } from './freeSwipe';
import { formatQuery } from './pauper';
import { peerIndexNow } from './quality';
import { caresAboutType, caringText } from './roles';
import { colorQuery } from './rulebreaker';
import { excluded, scoreCard } from './score';
import type { DeckStats } from './stats';
import { ownCreatureTypes } from './tribes';

/**
 * Branch Off (Matt 2026-12-30): from any card, say exactly what you want more of ("Equipment" + "Enters Trigger"),
 * swipe a few cards that do all of it, then go back. The traits are in engine/branchTraits.ts; a card has to have every
 * one picked, so a branch never drifts back to general theme cards.
 */
export interface Ask {
  from: string; // the card it started at
  keys: string[]; // traits picked, all needed
  rest: string; // typed words no trait covers, searched as Free Swipe would
}

/** The chips for a card: what it does itself, and what goes with it. */
export function branchChips(card: Card): { own: string[]; partners: string[] } {
  const own = ownTraits(card);
  if (!card.isLand && card.mv >= 1 && card.mv <= tuning.branch.cheapMv) own.push(`mv:${Math.max(2, Math.round(card.mv))}`);
  const noTokens: Card = { ...card, oracle: card.oracle.replace(/create[^.\n]*tokens?/gi, '') };
  const tribes = ownCreatureTypes(card).filter((f) => caresAboutType(noTokens, f));
  return { own, partners: partnerTraits(card, caringText(card.oracle), tribes) };
}

/**
 * The best guesses at what "more like this" means, closest first; the first with enough cards is swiped right away
 * (Matt 2026-12-31). A card that rewards a kind of card (Equipment) means that kind; else what it does when it does it.
 */
export function branchGuesses(card: Card): string[][] {
  const { own, partners } = branchChips(card);
  const kinds = partners.filter((k) => k.startsWith('is:') || k.startsWith('sub:'));
  const rank = (keys: string[], first: string[]) => [...keys].sort((a, b) => (first.indexOf(a) + 1 || 99) - (first.indexOf(b) + 1 || 99));
  const whens = rank(own.filter((k) => k.startsWith('when:')), tuning.branch.guessWhen);
  const dos = rank(own.filter((k) => k.startsWith('do:')), tuning.branch.guessDo);
  const gear = own.filter((k) => /^is:(equipment|vehicle|aura|saga)$/.test(k)).slice(0, 1);
  const out: string[][] = [];
  for (const k of kinds) if (partners.includes('when:enters')) out.push([k, 'when:enters']);
  // Half the cards in a deck are artifacts or creatures: on its own that says less than what the card does.
  const broad = (k: string) => /^is:(artifact|enchantment|creature|legendary)$/.test(k);
  for (const k of kinds) if (!broad(k)) out.push([k]);
  for (const w of whens) for (const d of dos) if (hasTraits(card, [w, d])) out.push([w, d]);
  for (const k of kinds) out.push([k]);
  if (gear.length) for (const d of dos) out.push([...gear, d]);
  for (const d of dos) out.push([d]);
  for (const w of whens) out.push([w]);
  for (const k of [...partners, ...own]) out.push([k]);
  const seen = new Set<string>();
  const list = out.filter((g) => !seen.has(g.join()) && !!seen.add(g.join()));
  return list.length ? list.slice(0, tuning.branch.guesses) : [[card.isLand ? 'do:landramp' : 'is:creature']];
}
/** The ask with one chip tapped. */
export const toggled = (a: Ask, key: string): Ask => ({ ...a, keys: a.keys.includes(key) ? a.keys.filter((k) => k !== key) : [...a.keys, key] });

export const traitLabel = (key: string) => traitOf(key)?.label ?? key;
/** "Enters Trigger + Equipment" */
export const askLabel = (a: Pick<Ask, 'keys' | 'rest'>) => [...a.keys.map(traitLabel), ...(a.rest ? [`“${a.rest}”`] : [])].join(' + ');
export const emptyAsk = (a: Pick<Ask, 'keys' | 'rest'>) => !a.keys.length && !plainToScryfall(a.rest);

/** Typed words added to the picked chips. */
export function withTyped(keys: string[], typed: string): Pick<Ask, 'keys' | 'rest'> {
  const read = readTraits(typed);
  return { keys: [...new Set([...keys, ...read.keys])], rest: read.rest };
}

export function askQuery(a: Pick<Ask, 'keys' | 'rest'>, deck: Deck, identity: Color[], loose = false): string {
  const rest = plainToScryfall(a.rest);
  return [traitQuery(a.keys, loose), rest && `(${rest})`, colorQuery(identity, deck), formatQuery(deck), '-t:land'].filter(Boolean).join(' ');
}

export interface BranchContext { deck: Deck; stats: DeckStats; baseline: Baseline; settings: Settings; identity: Color[]; pool: Map<string, Candidate>; poolCards: Card[] }

/** Of these cards, the ones that do everything asked and may go in the deck, best for the deck first. */
export function rankBranch(cards: Card[], ask: Pick<Ask, 'keys'>, ctx: BranchContext): Card[] {
  // A signpost you didn't pick is no answer to this: you're asking for something else now.
  const deck = ctx.deck.vision?.passed ? { ...ctx.deck, vision: { ...ctx.deck.vision, passed: undefined } } : ctx.deck;
  const makes = ask.keys.some((k) => k === 'do:many' || k === 'do:tokens' || k === 'do:artifacts' || k === 'do:creatures');
  const sc = { deck, stats: ctx.stats, baseline: ctx.baseline, settings: ctx.settings, identity: ctx.identity, momentum: null, peers: peerIndexNow(ctx.poolCards, ctx.pool) };
  const seen = new Set<string>();
  return cards
    .filter((c) => !c.isLand && !seen.has(c.name) && !!seen.add(c.name) && hasTraits(c, ask.keys) && !excluded(c, deck, ctx.stats, ctx.identity))
    .map((card) => ({ card, v: scoreCard(card, ctx.pool.get(card.name), sc, false).score + (makes ? tuning.branch.perThing * Math.min(tuning.branch.maxThings, thingsMade(card)) : 0) }))
    .sort((a, b) => b.v - a.v)
    .map((x) => x.card);
}

/** The ones already in the deck's pool, with no search: swiping starts on these while Scryfall answers. */
export const poolBranch = (ask: Ask, ctx: BranchContext): Card[] =>
  plainToScryfall(ask.rest) ? [] : rankBranch(ctx.poolCards, ask, ctx).filter((c) => c.name !== ask.from);

/** Everything that answers the ask: Scryfall's search, plus cards already in the deck's pool. `ok` false = Scryfall didn't answer. */
export async function findBranch(ask: Ask, ctx: BranchContext): Promise<{ cards: Card[]; ok: boolean }> {
  let found = await searchChecked(askQuery(ask, ctx.deck, ctx.identity), tuning.branch.pages);
  if (found.dropped) found = await searchChecked(askQuery(ask, ctx.deck, ctx.identity, true), tuning.branch.pages + 1);
  // Typed words are only tested by the search itself.
  const local = plainToScryfall(ask.rest) ? [] : ctx.poolCards;
  return { cards: rankBranch([...found.cards.map((c) => cached(c.name) ?? c), ...local], ask, ctx).filter((c) => c.name !== ask.from), ok: found.ok };
}

/** The deck after a branch you added cards from: the main feed leans toward what's left of it (engine/lean.ts). */
export const leanAfter = (deck: Deck, ask: Ask, left: string[]): Partial<Deck> =>
  ({ lean: { label: askLabel(ask), from: ask.from, at: deck.swipeCount ?? 0, names: left.slice(0, tuning.branch.leanCards) } });
