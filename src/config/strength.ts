/**
 * What a card's own text is worth (engine/strength.ts), in rough "mana's worth" points. This is SwipeForge's own
 * opinion of a card: no play data in here. Every number is a judgement call, checked against tests/strength.test.ts.
 * `v` is one use of the effect; how often it happens (`often`) multiplies it.
 */
export interface Effect { re: RegExp; v: number; per?: number; label: string }

export const strength = {
  // Quality = this much play data (EDHREC and your favorites) and the rest what the card does. Matt 2026-12-23:
  // "I want there to be more behind best or worst cards than just what is on EDHREC".
  playShare: 0.4,
  noPlayShare: 0.05, // no play data at all
  newDays: 365, // cards first printed under this long ago haven't had time to be played: play data counts less...
  newPlayFloor: 0.25, // ...down to this share of playShare on release day
  sureFloor: 0.35, // text the reader mostly can't make sense of still counts this much (play data fills in)

  baseCost: 1, // a card in hand is worth this...
  perMana: 0.85, // ...and each mana this: what a card has to do to be a fair deal
  xMana: 3, // what you usually pay for {X}
  slope: 2.3, // how sharply over- and under-paying shows (on a log scale)
  center: 0.04, // log ratio that reads as 5/10

  body: 0.2, // per point of power + toughness
  starBody: 9, // power + toughness when it's * (grows with your board)
  unread: 1.1, // a line no rule matched
  scaling: 3.5, // what X, "for each" and "that many" usually come to
  landScaling: 6, // ...when it counts your lands
  scalingMax: 6, // a counted effect never counts for more than this many

  often: {
    cast: 4, // whenever you cast / something enters / an opponent does
    dies: 3.2,
    upkeep: 3, // once each turn cycle
    eachTurn: 4, // every player's turn
    entersOrAttacks: 2.4,
    attack: 1.7, // whenever it attacks
    combatDamage: 1.5,
    pump: 1.5, // a one-creature boost until end of turn, however often it triggers: at most this
    blocked: 0.3,
    targeted: 1,
    tapped: 1.3,
    enters: 1.2, // a body comes with it, and it can be blinked or brought back
    leaves: 0.7,
    activated: 3, // free ability; less for each mana it costs
    activatedMana: 0.6,
    sacrificeSelf: 0.85,
    plus: 2.5, minus: 1, ultimate: 0.35, // planeswalkers
    chapter: 0.8,
  },
  condition: 0.75, // "if you control six or more lands", "as long as"
  rareCondition: 0.55, // "if this is the second time"
  upgrade: 0.15, // "If you have 5 or less life, create five instead": the better version of a line already counted
  oncePerTurn: 0.75,
  mayPay: 0.55, // "you may pay {4}{R}{R}. If you do"
  modal: 0.25, // each choice past the best adds this share of its worth
  equipCost: 0.12, // off an Equipment for each mana of its equip cost

  /** Cards this deck needs to have for the text to matter ("whenever you cast an enchantment spell", "Other Elves"). */
  support: {
    minSpells: 20, // judged once the deck has this many spells
    share: 0.12, // of its spells: enough
    floor: 0.25, // worth left with none of them
    bonus: 0.2, // extra at twice enough
  },

  keywords: { flying: 0.5, trample: 0.3, haste: 0.5, vigilance: 0.2, deathtouch: 0.5, lifelink: 0.5, reach: 0.15, menace: 0.25, 'first strike': 0.25, 'double strike': 1,
    hexproof: 0.7, shroud: 0.6, indestructible: 0.9, ward: 0.5, flash: 0.6, prowess: 0.3, infect: 0.8, cascade: 2.5, annihilator: 3, storm: 1.5, affinity: 1.2, convoke: 1,
    buyback: 2, flashback: 1, backup: 0.8, toxic: 0.3, defender: -0.6, cycling: 0.5, unblockable: 0.6, delve: 1, improvise: 1, changeling: 0.2 } as Record<string, number>,

  drawbacks: [
    { re: /you lose the game|cumulative upkeep|skip your/i, v: -2 },
    { re: /attacks each (?:combat|turn) if able|can't (?:attack|block)(?: or block)?(?: unless|\.|$)/i, v: -0.4 },
    { re: /as an additional cost to cast this spell, (?:sacrifice|discard|tap|exile|return)/i, v: -0.9 },
    { re: /~ enters tapped|doesn't untap during your/i, v: -0.4 },
    { re: /sacrifice ~ unless|sacrifice (?:it|~) at the beginning/i, v: -1.2 },
  ] as { re: RegExp; v: number }[],

  /**
   * Effects, best first within a kind. `per`: worth of each one counted ("draw two cards"); the count is capture group 1.
   * A line can match several kinds; within `label`, only the first match counts.
   */
  effects: [
    // Rules changers
    { re: /take an extra turn/i, v: 5, label: 'an extra turn' },
    { re: /additional combat phase/i, v: 3, label: 'extra combats' },
    { re: /twice that many|tokens? (?:with flying )?are created instead/i, v: 6, label: 'doubling' },
    { re: /triggers? an additional time/i, v: 6, label: 'doubling' },
    { re: /double the (?:number|power)/i, v: 2, label: 'doubling' },
    { re: /can't attack you unless/i, v: 4.5, label: 'keeping attackers off you' },
    { re: /(?:opponents?|each player|players?)[^.]* (?:can't|cost \{?\d+\}? more|enter tapped)/i, v: 3.5, label: 'slowing opponents down' },
    { re: /gain control of (?:target|all|that)/i, v: 3.5, label: 'stealing' },
    { re: /put that card onto the battlefield under your control/i, v: 2.5, label: 'stealing' },
    { re: /(?:permanents|creatures|enchantments) you control (?:gain|have) [^.]*(?:hexproof|indestructible|shroud)/i, v: 3.4, label: 'protection' },
    // Removal
    { re: /(?:destroy|exile) (?:all|each)|return all [^.]* to (?:their|its) owner/i, v: 6, label: 'a board wipe' },
    { re: /creatures your opponents control get -/i, v: 6, label: 'a board wipe' },
    { re: /(?:all|each) creatures? gets? -|damage to each creature/i, v: 4, label: 'a board wipe' },
    { re: /(?:exile|destroy) (?:up to \w+ )?(?:other )?target (?:nonland )?permanent/i, v: 3.9, label: 'removal' },
    { re: /exile (?:up to \w+ )?(?:other )?target (?!card|player)(?![^.]*you (?:control|own))/i, v: 3.4, label: 'removal' },
    { re: /destroy (?:up to \w+ )?(?:other )?target/i, v: 2.9, label: 'removal' },
    { re: /damage (?:equal [^.]* )?(?:divided [^.]* )?(?:to|among) (?:any (?:target|number of targets|other target)|[^.]*targets|(?:up to \w+ )?target (?:creature|attacking))/i, v: 1, label: 'removal' }, // sized by its damage (engine)
    { re: /target permanent shuffles/i, v: 3.3, label: 'removal' },
    { re: /counter target/i, v: 3.2, label: 'a counterspell' },
    { re: /(?:each opponent|target (?:player|opponent)|each player) sacrifices/i, v: 2, label: 'removal' },
    { re: /return (?:up to \w+ )?target [^.]*to (?:its|their) owner's hand/i, v: 1.5, label: 'bounce' },
    { re: /\bfights?\b/i, v: 1.5, label: 'removal' },
    { re: /\bgoad\b/i, v: 1, label: 'goading' },
    { re: /doesn't untap|tap (?:up to \w+ )?target/i, v: 0.4, label: 'tapping things down' },
    // Cards
    { re: /(?:each player|target opponent each|each) draws? (\w+) cards?/i, v: 0, per: 0.4, label: 'cards for everyone' },
    { re: /\bdraws? (a card for each|cards equal|x cards|that many)/i, v: 4.2, label: 'card draw' },
    { re: /\bdraws? (an?|one|two|three|four|five|six|seven|\d+) (?:additional )?cards?/i, v: 0, per: 1.3, label: 'card draw' },
    { re: /cast (?:any number of )?spells? [^.]*without paying|without paying (?:its|their) mana cost/i, v: 3, label: 'free spells' },
    { re: /exile the top [^.]*\. (?:until[^.]*, )?you may (?:play|cast)/i, v: 1.25, label: 'extra cards' },
    { re: /(?:play|cast) [^."]*from (?:the top of your library|your graveyard)/i, v: 3.2, label: 'extra cards' },
    { re: /return (?:this card|~) from your graveyard/i, v: 0.8, label: 'coming back' },
    { re: /cards? [^.]*from your graveyard to the battlefield/i, v: 2.6, label: 'bringing cards back' },
    { re: /return (?:up to \w+ )?target card from your graveyard to your hand/i, v: 2.2, label: 'bringing cards back' },
    { re: /return [^.]*from your graveyard to your hand/i, v: 1.2, label: 'bringing cards back' },
    { re: /reveal|look at the top/i, v: 0.8, label: 'digging for cards' },
    // Mana
    { re: /search your library for (?:up to )?(?:x|two|three|that many)[^.]*lands?[^.]*battlefield/i, v: 3.4, label: 'ramp' },
    { re: /search your library for[^.]*(?:lands?|forest|plains|island|swamp|mountain)[^.]*battlefield/i, v: 1.9, label: 'ramp' },
    { re: /search your library for (?:up to )?[^.]*\blands?\b/i, v: 1, label: 'fixing' },
    { re: /search your library for a card\b/i, v: 4, label: 'a tutor' },
    { re: /search your library for/i, v: 2.6, label: 'a tutor' },
    { re: /play (?:an|two|\w+) additional lands? on each/i, v: 3.2, label: 'extra land drops' },
    { re: /play an additional land this turn/i, v: 0.9, label: 'extra land drops' },
    { re: /put (?:all|up to two|two|any number of) [^.]*lands?[^.]*onto the battlefield/i, v: 3, label: 'ramp' },
    { re: /put (?:a|an|one|up to one) land card[^.]*onto the battlefield/i, v: 1.4, label: 'ramp' },
    { re: /untap all lands/i, v: 3, label: 'ramp' },
    { re: /\badd [^."]*for each|add x mana/i, v: 2.2, label: 'mana' },
    { re: /\badd (?:\{[^}]+\}){2,}|add (?:two|three) mana/i, v: 1.5, label: 'mana' },
    { re: /add one mana of any/i, v: 1, label: 'mana' },
    { re: /\badd \{|add one mana/i, v: 0.85, label: 'mana' },
    { re: /spells? [^.]*costs? (?:\{\w\}|up to)[^.]* less to cast/i, v: 3, label: 'cheaper spells' },
    // Boards
    { re: /creates? [^.]*tokens? for each|creates? (?:x|that many)|for each (?:creature |land |\w+ )*(?:token )?you control, create/i, v: 1, label: 'tokens' }, // sized by the token (engine)
    { re: /creates? [^.]*tokens?|\bpopulate\b/i, v: 1, label: 'tokens' }, // sized by the token (engine)
    { re: /\bamass\b|\binvestigate\b/i, v: 0.8, label: 'tokens' },
    { re: /creatures you control (?:gain [^.]*)?(?:get|gets) \+x/i, v: 7, label: 'a team pump' },
    { re: /(?:creatures|elves|elf creatures|[a-z]+s|[a-z]+ creatures|tokens) you control (?:have|gain|get)[^.]*until end of turn/i, v: 2, label: 'a team pump' },
    { re: /(?:creatures?|tokens?|other [^.]*) you control (?:gets?|have|has) \+(\d)/i, v: 0.6, per: 1.9, label: 'a team pump' },
    { re: /\+1\/\+1 counters? on each/i, v: 1.8, label: 'growing your team' },
    { re: /equipped creature has [^.]*(?:hexproof|shroud|indestructible|protection from)/i, v: 3, label: 'protection' },
    { re: /(?:gains?|have|has) [^.]*(?:hexproof|indestructible|protection from)/i, v: 1.2, label: 'protection' },
    { re: /can't be (?:countered)/i, v: 0.7, label: 'protection' },
    { re: /can't be blocked/i, v: 0.6, label: 'evasion' },
    { re: /enters with (?:x|a number of) \+1\/\+1 counters/i, v: 2.6, label: 'a body as big as you pay for' },
    { re: /\+1\/\+1 counters? on/i, v: 0.55, label: 'a small pump' },
    { re: /(?:equipped|enchanted) creature (?:gets|has)[^.]*lands? you control/i, v: 4.5, label: 'a big pump' },
    { re: /(?:equipped|enchanted) creature (?:gets|has)[^.]*(?:for each|equal to)/i, v: 2.6, label: 'a big pump' },
    { re: /(?:equipped|enchanted) creature gets \+(\d+)/i, v: 0.4, per: 0.45, label: 'a pump' },
    { re: /gets? \+(?:\d+|x)\/\+(?:\d+|x)[^.]*until end of turn|double target creature's power|\bgets? \+\d+\/\+\d+/i, v: 0.35, label: 'a small pump' },
    { re: /\bproliferate\b/i, v: 1.1, label: 'proliferate' },
    { re: /\bexile\b[^.]*you (?:control|own)[^.]*(?:return|\. return)/i, v: 1.3, label: 'blinking' },
    { re: /\bcopy (?:it|that|target)|copy of/i, v: 2, label: 'copying' },
    // Players
    { re: /(?:each opponent|opponents) (?:loses?|discards?) (\w+)/i, v: 0.1, per: 0.35, label: 'draining opponents' },
    { re: /(\w+) damage to each opponent/i, v: 0.1, per: 0.3, label: 'burning opponents' },
    { re: /loses? life equal|damage equal to [^.]* to (?:target|each) (?:player|opponent)/i, v: 1.8, label: 'draining opponents' },
    { re: /that player loses|target (?:opponent|player) loses|damage to target (?:player|opponent)/i, v: 0.7, label: 'draining opponents' },
    { re: /\bdiscards?\b/i, v: 0.3, label: 'discard' },
    { re: /gains? (\w+) life/i, v: 0.05, per: 0.12, label: 'life' },
    { re: /\bmills?\b|\bscry\b|\bsurveil\b/i, v: 0.4, label: 'card selection' },
    { re: /prevent [^.]*damage/i, v: 0.4, label: 'damage prevention' },
  ] as Effect[],
};
