/**
 * Everyday words in a deck goal that say nothing about mechanics. Anything else the goal reader has no match for
 * counts as "unread", and the goal step looks it up or offers a "Did you mean?" (engine/goalGuess.ts).
 */
export const FILLER = new Set((
  'a an the and or but so if then than that this these those there here when whenever while until before after once again also just only even still really very super pretty quite too '
  + 'i me my mine we us our you your he him his she her it its they them their who whom whose what which where why how one ones two three four five six seven eight nine ten '
  + 'is are was were be been being am do does did done doing have has had having can could will would should may might must shall let lets get gets getting got give gives giving '
  + 'want wants wanted wanna need needs needed like likes liked love loves prefer try trying go goes going gonna come comes coming make makes making made put puts putting take takes taking '
  + 'use uses used using play plays played playing run runs running build builds building built keep keeps keeping turn turns turning set sets start starts end ends win wins winning lose '
  + 'look looks looking feel feels think know see say call called work works working help helps allow allows able around about based focus focused focusing focuses centered lean leans leaning '
  + 'to of in on at by for from with without into onto out over under up down off through across between against as per via plus every each all any some many much more most less least few lot lots ton tons bunch pile '
  + 'little bit touch splash light lightly minor slight small big large huge heavy heavily main mainly mostly maybe perhaps possibly probably both either neither other others another same different '
  + 'good great best better nice cool fun strong powerful solid decent bad worst new old fast slow quick early late mid long short high low full whole entire extra additional multiple single double '
  + 'deck decks card cards game games table player players opponent opponents people everyone everybody anybody someone nobody friend friends enemy enemies thing things stuff piece pieces way ways kind kinds sort type types '
  + 'theme themes strategy strategies plan style idea synergy synergies synergistic synergize payoff payoffs payoffs engine engines enabler enablers effect effects ability abilities trigger triggers triggered mechanic mechanics support value '
  + 'commander commanders general creature creatures spell spells permanent permanents board battlefield field hand library mana color colors cost costs free cheap cheaply effective efficient time times point part side top bottom back '
  + 'cast casting enter enters entering leave leaves activate activated return returns returning gain gains add adds adding have include includes including need finish finisher finishers close closing threat threats lead leads create creates '
  + 'please also etc ok okay yes no not dont doesnt wont cant isnt im id ive youre theyre lets versus vs instead rather because since though although however always never often usually sometimes ever '
  + 'first second third last next right left able hard easy enough else such own per amount number numbers level levels body bodies attackers blockers attacker blocker power interaction interactive generic target targets targeting '
  + 'day days night nights year years bracket casual competitive cedh edh magic mtg precon pod playgroup budget upgrade upgraded ish style vibe flavor '
  + 'possible drop drops matter matters anything everything something nothing chill dumb silly guy guys dude dudes hoard hoarding subtheme overall random approach plays '
  + 'overwhelm crush outvalue snowball explode explosive grow grows growing bigger biggest stay alive survive safe protect protects protecting protected pressure tempo midrange combo combos'
).split(' '));

/** "a little blink", "some light ETB stuff": that part of the goal gets a gentler push (tuning.goal.feed.lightShare). */
export const LIGHT = /\b(?:a (?:little|tiny|small)(?: bit| amount)?(?: of)?|a bit(?: of)?|(?:a |the )?(?:touch|splash|dash|hint|sprinkle|pinch)(?: of)|slight|light|lightly|slightly|minor|sub-?theme|side theme|secondary|on the side)\b(?!-)/;
/** The ones that come before what they soften, so "voltron with a bit of protection" is Voltron, plus a little protection. */
export const LIGHT_START = /\b(?:(?:with|plus|having) )?(?:(?:maybe |also )?(?:a (?:little|tiny|small)(?: bit| amount)?(?: of)?|a bit of|(?:a |the )?(?:touch|splash|dash|hint|sprinkle|pinch) of|slight|minor))\b(?!-)/g;
/** "some" and "a few" only say "light" at the front of their part: "also some blink", not "reanimate some big creatures". */
export const LIGHT_LEAD = /^(?:(?:and|also|with|plus|needs?|wants?|have|has|add|maybe|include|run|i|we|it|then)\s+)*(?:some|a few)\b/;

/** Ways of pointing at what the commander does ("my commander's abilities"). Read after apostrophes are gone. */
export const ABILITY_WORD = '(?:abilit(?:y|ies)|triggers?|triggered|effects?|mechanics?|text|keywords?|themes?|strategy|game ?plan|thing|deal|gimmick)';

/**
 * Keyword abilities a goal can name ("haste", "delve"): matched as whole words, for cards with that keyword. Ones that are a
 * theme's own mechanic (Landfall, Cascade) come from config/themes.ts. Left out: keywords that are everyday words in a
 * goal (reach, fear, escape, exploit, station).
 */
export const GOAL_KEYWORDS = ['haste', 'trample', 'vigilance', 'deathtouch', 'menace', 'first strike', 'double strike', 'hexproof', 'indestructible',
  'affinity', 'annihilator', 'amass', 'bestow', 'blitz', 'casualty', 'changeling', 'connive', 'convoke', 'delve', 'demonstrate', 'dredge',
  'embalm', 'emerge', 'encore', 'enrage', 'eternalize', 'evoke', 'explore', 'extort', 'fabricate', 'heroic', 'hideaway', 'improvise', 'incubate',
  'investigate', 'jump-start', 'miracle', 'offspring', 'overload', 'persist', 'rebound', 'retrace', 'scry', 'soulbond',
  'surveil', 'sunburst', 'transmute', 'undying', 'unearth'];
