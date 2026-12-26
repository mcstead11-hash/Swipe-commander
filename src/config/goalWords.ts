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

/** One word for each thing a goal can copy, so "copy my best artifact" is Clones and "copy my spells" is still Copy Spells. */
const COPIED = '(?:creatures?|artifacts?|permanents?|enchantments?|tokens?|commanders?|lands?|dragons?|legends?)';
const MANY = '(?:more|lots of|loads of|tons of|a ton of|a bunch of|a pile of|piles of|an army of|endless|infinite|so many|as many)';
const EVERYONE = '(?:everyone|everybody|each player|every player|the (?:whole )?table|(?:my |all )?(?:opponents|players)|people|them)';

/**
 * Whole ways of saying things that the word lists would read piece by piece and get wrong, rewritten to words they know.
 * Applied in order, after typos are fixed. Each one is a pattern of speech, never one player's sentence.
 */
export const REWRITES: [RegExp, string][] = [
  // Idioms whose words name a mechanic they don't mean.
  [/\bto death\b/g, ''], // "ping everyone to death" isn't about creatures dying
  [/\bburn(?:ing|s)? through\b/g, 'cast'],
  [/\bnon-?basic lands?\b/g, 'nonbasic'], // punishing them isn't Lands Matter
  // Making everyone draw, before "draw" is read as your own.
  [new RegExp(`\\b(?:make|makes|making|force|forces|forcing) ${EVERYONE} (?:to )?draws?\\b(?: (?:(?:extra|more|some|lots of) )?cards?\\b)?`, 'g'), 'each player draw'],
  [new RegExp(`\\bhelp(?:s|ing)? ${EVERYONE} (?:to )?draws?\\b(?: (?:(?:extra|more|some|lots of) )?cards?\\b)?`, 'g'), 'group hug each player draw'],
  // Drawing cards for yourself, however it's put.
  [/(?<!\b(?:whenever i|when i|each player|everyone|everybody|table|opponents|players) )\bdraw(?:s|ing)?(?: me| us)? (?:a |an |some |more |extra |two |three |so many |lots of |loads of |tons of |a (?:ton|bunch|lot) of )*(?:cards?|tons?|bunch|lots?)\b/g, 'card draw'],
  // Exiling your own things and bringing them back is Blink. Otherwise "bring them back" is from the graveyard.
  [/\bexil(?:e|es|ing) (?:my|your|our)(?: [a-z]+){1,3}(?: and| then|,)+ (?:bring|return|put)(?:ing)? (?:them|it|those) (?:right )?back\b/g, 'blink'],
  [/\b(bring|brings|bringing|get|gets|getting) (?:them|it|those|everything|stuff)(?: all)? back\b(?! to (?:my |the )?hand)/g, 'bring back'],
  // Copying a thing, not a spell.
  [new RegExp(`\\b(?:copy|copies|copying|duplicate|duplicating)(?: of)?(?: (?!spells?\\b|instants?\\b|sorcer|and\\b|or\\b|then\\b|to\\b|with\\b)[a-z]+){0,3} (?=${COPIED}\\b)`, 'g'), 'clone '],
  [/\b(?:into|as|become|becomes|a|are|just) cop(?:y|ies) of\b/g, 'clone'],
  [/\bcopies\b/g, 'copy'],
  // Making a lot of something is tokens, whatever they're called.
  [new RegExp(`\\b(mak(?:e|es|ing)|creat(?:e|es|ing)|churn(?:s|ing)? out|spit(?:s|ting)? out|pump(?:s|ing)? out) (?=${MANY} (?!mana\\b|cards?\\b|treasures?\\b|clues?\\b|foods?\\b|copy\\b|life\\b|damage\\b|counters?\\b))`, 'g'), '$1 tokens '],
  // Taking things.
  [/\b(?:gain|gains|gaining|take|takes|taking|seize|get) control of\b/g, 'steal'],
  // Making things cost more, slowing the table.
  [/\bcosts? (?:them |everyone |my opponents |opponents )?(?:way |a lot |much )?more\b/g, 'stax'],
  [new RegExp(`\\bslow(?:s|ing)? (?:down ${EVERYONE}|${EVERYONE}(?: way)? down)`, 'g'), 'stax'],
  // Spells that go on one creature, and spells cast again from the graveyard. The words are how the cards say it.
  [/\b(?:pump spells?|(?:combat )?tricks?(?! (?:them|people|opponents|my)\b))\b/g, 'onecreaturespell'],
  [/\btarget(?:s|ing)? (?=(?:qqcmdr[a-d]?|my [a-z]+|it|a creature|one creature|creatures?|them) with\b)/g, 'onecreaturespell '],
  // Small creatures, unless they're tokens you make or the ones you kill.
  [/(?<!\b(?:tokens|a|kill|ping|their|opponents|destroy|against) (?:[a-z]+ ){0,4})\b(?:small|little|tiny|cheap|weak|dinky|puny|low power) (?:(?!big|huge|large|bit)[a-z]+ )?(?:creatures|guys|dudes|critters|bodies|dorks)\b|\bween(?:ie|y|ies)\b/g, 'small creatures'],
  [/\b(?:cast|recast|casting|play|flash) (?:them|it|those|(?:my )?(?:instants?|sorcer(?:y|ies)|spells?)(?: and (?:instants?|sorcer(?:y|ies)))?) (?:all )?(?:again |back )?(?:out of|from) (?:my |the )?(?:graveyard|yard|bin)\b/g, 'flashback'],
  // Combat.
  [/\b(?:hit|hits|strike|strikes|swing|swings) twice\b/g, 'double strike'],
  [/\b(?:when|whenever|every time|each time) (?:they|it|one|my [a-z]+) (?:hits?|connects?)\b(?! (?:the (?:table|board|battlefield|graveyard)|play)\b)/g, 'hitsaplayer'],
  [/\b(?:sneaky|(?:sneak|slip|squeeze|get|slide)(?:s|ing)? (?:through|past|by))\b/g, 'evasion'],
  [/\b(?:(?:big|huge|fat|thick|giant) )?butts?\b/g, 'toughness'],
  [/\b(?:gets?|getting|grows?|growing) (?:bigger|larger|huge)\b/g, '+1/+1 counter'],
  [/\b(?:big|huge|giant|massive) (?=(?:[a-z]+ ){0,2}(?:army|armies|board|team|swarm|turns?)\b)/g, ''], // the army is big, not its creatures
  // Hands.
  [/\b(?:hand (?:always )?full|full (?:hand|grip)|lots of cards in hand|(?:big|huge) hand)\b/g, 'hand size'],
  [/\b(?:no|zero|without) cards in (?:my )?hand\b|\b(?:an )?empty hand(?:ed)?\b|\bhellbent\b/g, '"no cards in hand"'],
  [/\bface[- ]up\b/g, 'face down'], // turned face up, so played face down
  [/\buntap(?:s|ping)? (?:all )?(?:of )?(?:my |the )?lands\b/g, 'untap'],
];
/** Words on type lines that are nearly always just words in a goal ("every time", "make it mine"). */
export const NOT_TYPES = new Set(['time', 'lord', 'mine', 'tower', 'plant', 'power-plant', 'case', 'role', 'town']);
/** "power 2 or less": card text says it just like that. */
export const POWER_TEXT = /\bpower (?:of )?(\d) (?:or|and) (less|lower|under|smaller|more|greater|higher|up)\b/g;
