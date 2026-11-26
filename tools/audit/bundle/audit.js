const tuning = {
  /* ---------- Roles ----------
   * Each role is detected from Scryfall oracle tags (otags) first, then
   * oracle-text patterns as a fallback. `target` is the default count
   * used until you import favorite decks (then your average is used).
   */
  roles: [
    {
      key: "ramp",
      label: "Ramp",
      otags: ["ramp"],
      target: 10,
      patterns: ["add \\{[wubrgc]", "search your library for (a|up to \\w+) (basic )?lands?", "add (one|two|three) mana", "put (a|that) land card onto the battlefield"]
    },
    // excludeOtags: Scryfall tags are hierarchical, so a parent tag pulls in
    // children we don't want counted (otag:tutor includes land tutors like
    // Cultivate and Path to Exile; otag:card-advantage includes recursion;
    // otag:draw includes one-shot cantrips like Opt or Pentarch Ward).
    {
      key: "draw",
      label: "Card Draw",
      otags: ["draw", "impulse-draw"],
      excludeOtags: ["cantrip"],
      target: 10,
      patterns: ["draw (a|two|three|\\w+) cards?", "draws? cards? equal", "exile the top .* you may play"]
    },
    {
      key: "removal",
      label: "Removal",
      otags: ["spot-removal", "removal"],
      excludeOtags: ["board-wipe", "sweeper"],
      target: 8,
      patterns: ["destroy target", "exile target (creature|artifact|enchantment|permanent|nonland)", "deals? \\d+ damage to (any )?target", "return target .* to its owner's hand"]
    },
    {
      key: "wipe",
      label: "Board Wipes",
      otags: ["board-wipe", "sweeper"],
      target: 3,
      patterns: ["destroy all", "exile all (creatures|nonland|permanents)", "all creatures get -\\d", "each creature deals? .* damage"]
    },
    {
      key: "tutor",
      label: "Tutors",
      otags: ["tutor"],
      excludeOtags: ["tutor-land"],
      target: 2,
      patterns: ["search your library for an? (card|creature|artifact|enchantment|instant|sorcery|aura|equipment|planeswalker|legendary)"]
    },
    {
      key: "counter",
      label: "Counterspells",
      otags: ["counterspell"],
      target: 2,
      patterns: ["counter target"]
    },
    {
      key: "protection",
      label: "Protection",
      otags: ["protects-permanent", "hexproof-granter", "indestructible-granter"],
      target: 3,
      patterns: ["gains? (hexproof|indestructible|shroud)", "phase out", "protection from"]
    },
    {
      key: "recursion",
      label: "Recursion",
      otags: ["recursion", "reanimate"],
      target: 3,
      patterns: ["return target .* from your graveyard", "from your graveyard to (the battlefield|your hand)"]
    }
  ],
  // Mass land denial (Commander Brackets: cards that destroy, exile, bounce or
  // keep tapped many lands per player). A flag must be confirmed by the card's
  // own text; loyalty abilities costing −6 or more (ultimates) don't count.
  bracketMld: {
    ignoreUltimatesFrom: 6
  }
};
Promise.resolve();
function promisifyRequest(request) {
  return new Promise((resolve, reject) => {
    request.oncomplete = request.onsuccess = () => resolve(request.result);
    request.onabort = request.onerror = () => reject(request.error);
  });
}
function createStore(dbName, storeName) {
  const request = indexedDB.open(dbName);
  request.onupgradeneeded = () => request.result.createObjectStore(storeName);
  const dbp = promisifyRequest(request);
  return (txMode, callback) => dbp.then((db) => callback(db.transaction(storeName, txMode).objectStore(storeName)));
}
let idbOk = typeof indexedDB !== "undefined";
idbOk ? { cards: createStore("sc-cards", "kv"), meta: createStore("sc-meta", "kv"), app: createStore("sc-app", "kv") } : null;
const mem = /* @__PURE__ */ new Map();
const norm = (name) => name.trim().toLowerCase().replace(/\s+/g, " ");
const frontFace = (name) => name.split(" // ")[0];
function trimCard(c) {
  var _a, _b, _c, _d, _e;
  const faces = c.card_faces || [];
  const front = faces[0] || c;
  const typeLine = c.type_line || faces.map((f) => f.type_line).join(" // ");
  const frontType = front.type_line || typeLine;
  const backType = ((_a = faces[1]) == null ? void 0 : _a.type_line) || "";
  const images = c.image_uris ? [c.image_uris.normal] : faces.map((f) => {
    var _a2;
    return (_a2 = f.image_uris) == null ? void 0 : _a2.normal;
  }).filter(Boolean);
  const oracle = c.oracle_text ?? faces.map((f) => f.oracle_text || "").join("\n//\n");
  const isLand = /\bLand\b/.test(frontType);
  const price = ((_b = c.prices) == null ? void 0 : _b.usd) ?? ((_c = c.prices) == null ? void 0 : _c.usd_foil) ?? ((_d = c.prices) == null ? void 0 : _d.usd_etched);
  return {
    name: c.name,
    id: c.id,
    oracleId: c.oracle_id || front.oracle_id || c.id,
    manaCost: c.mana_cost ?? front.mana_cost ?? "",
    mv: c.cmc ?? 0,
    typeLine,
    oracle,
    colors: c.colors || front.colors || [],
    identity: c.color_identity || [],
    images,
    priceUsd: price != null ? Number(price) : null,
    edhrecRank: c.edhrec_rank ?? null,
    gameChanger: !!c.game_changer,
    keywords: c.keywords || [],
    isLand,
    isMdfcLand: c.layout === "modal_dfc" && !isLand && /\bLand\b/.test(backType),
    producedMana: c.produced_mana || [],
    legalCommander: ((_e = c.legalities) == null ? void 0 : _e.commander) === "legal",
    scryfallUri: c.scryfall_uri || ""
  };
}
function remember(cards) {
  for (const c of cards) {
    mem.set(norm(c.name), c);
    mem.set(norm(frontFace(c.name)), c);
  }
}
function seedCards(cards) {
  remember(cards);
}
const N = "(?:a|an|one|two|three|four|five|x|that many|\\d+)";
const THEMES = [
  {
    key: "gifts",
    label: "Donate",
    otags: ["donate"],
    text: ["(?:an?|target|each) (?:opponent|player) gains control of", "(?:each|target) opponent creates", "under (?:an|target) opponent's control", "exchange control of"],
    query: '(otag:donate or o:"opponent gains control" or o:"opponent creates")'
  },
  {
    key: "theft",
    label: "Theft",
    otags: ["threaten"],
    weakOtags: ["theft"],
    text: ["gain control of (?:target|all|each|up to|another)(?![^.]*\\byou control\\b)", "spells? you don't own", "cards? you don't own", "cast [^.]*(?:from among|exiled with)[^.]*(?:opponent|they don't|you don't own)", "(?:an|target) opponent's library[^.]*(?:you may (?:cast|play)|face down|onto the battlefield under your control)", "exile the top card of each (?:player|opponent)'s library", "(?:from|in) (?:an opponent's|each opponent's|their) graveyards?[^.]*(?:under your control|you may cast)"],
    query: `(otag:theft or otag:threaten or o:"gain control of" or o:"you don't own")`
  },
  {
    key: "group-hug",
    label: "Group Hug",
    weakOtags: ["group-hug"],
    text: ["each player (?:draws|may draw|may put a land|puts? a land|adds|gains)", "each other player (?:draws|may draw)", "that player draws an additional card"],
    query: '(otag:group-hug or o:"each player draws" or o:"each player may")'
  },
  {
    key: "goad",
    label: "Goad",
    otags: ["synergy-goad"],
    keywords: ["Goad"],
    text: ["\\bgoad", "creatures (?:your opponents|target opponent|each opponent) controls? attack each combat if able", "attacks? a player other than you"],
    query: '(keyword:goad or o:goad or o:"attacks each combat if able")'
  },
  {
    key: "politics",
    label: "Politics",
    otags: ["voting", "synergy-vote"],
    keywords: ["Council's dilemma", "Will of the council", "Monarch", "The initiative", "Initiative"],
    text: ["\\bvotes?\\b", "become the monarch", "the monarch", "take the initiative", "each opponent may", "any player may pay"],
    query: '(o:vote or o:monarch or o:initiative or o:"each opponent may")'
  },
  {
    key: "pillowfort",
    label: "Pillowfort",
    otags: ["pillowfort"],
    text: ["can't attack you (?:or |unless)", "creatures can't attack you", "damage that would be dealt to you[^.]*prevent", "attacks? you[^.]*pays? \\{"],
    query: `(otag:pillowfort or o:"can't attack you")`
  },
  {
    key: "stax",
    label: "Stax",
    weakOtags: ["tax"],
    text: ["(?:spells?|abilities) (?:your opponents cast |each opponent casts |players cast )?costs? \\{\\d\\} more", "cost \\{\\d\\} more to (?:cast|activate)", "don't untap during", "can't untap", "players can't (?:cast|search|draw|gain)", "each player can't cast more than", "your opponents can't (?:cast|search|draw|gain|untap)", "can't cast more than one spell", "your opponents control enter (?:the battlefield )?tapped", "opponents control can't be activated", "enters? (?:the battlefield )?tapped(?=[^.]*(?:opponent|each player|creatures your opponents control|nonbasic))"],
    query: `(otag:tax or o:"costs {1} more" or o:"don't untap" or o:"can't cast more than")`
  },
  {
    key: "extra-turns",
    label: "Extra Turns",
    otags: ["extra-turn"],
    text: ["take an extra turn", "takes? an extra turn", "extra turn after this one"],
    query: '(otag:extra-turn or o:"extra turn")'
  },
  {
    key: "extra-combat",
    label: "Extra Combats",
    otags: ["extra-combat"],
    text: ["additional combat phase", "extra combat"],
    query: '(otag:extra-combat or o:"additional combat phase")'
  },
  {
    key: "poison",
    label: "Poison & Infect",
    otags: ["synergy-poison"],
    keywords: ["Infect", "Toxic", "Poisonous"],
    text: ["poison counters?", "\\binfect\\b", "\\btoxic\\b", "\\bcorrupted\\b"],
    query: '(keyword:infect or keyword:toxic or o:"poison counter")'
  },
  {
    key: "superfriends",
    label: "Superfriends",
    weakOtags: ["synergy-planeswalker"],
    types: "\\bPlaneswalker\\b",
    text: ["loyalty (?:counters?|abilit)", "(?<!creature or |creature and/or |artifact or )planeswalkers? (?:you control|spells?|cards?)", "(?<!creature or |creature and/or |artifact or )planeswalker (?:you control|spell|card)", "for each planeswalker", "planeswalkers? (?:get|have|gain)", "another planeswalker"],
    not: ["loyalty counter on it if it's a planeswalker"],
    // Spark Double copying a walker
    query: '(t:planeswalker or o:"loyalty" or o:"planeswalkers you control" or o:"planeswalker spell")'
  },
  {
    key: "landfall",
    label: "Landfall",
    otags: ["landfall", "extra-land"],
    weakOtags: ["lands-matter"],
    keywords: ["Landfall"],
    text: ["\\blandfall\\b", "whenever (?:a|one or more) lands? (?:you control )?enters?", "lands? enters? (?:the battlefield )?under your control", "play an additional land", "play (?:lands|land cards|any number of lands) from", "land cards? from your graveyard", "for each land you control", "number of lands you control", "sacrifice a land:"],
    query: '(otag:landfall or otag:lands-matter or keyword:landfall or o:"land you control enters" or o:"additional land")'
  },
  {
    key: "reanimator",
    label: "Reanimator",
    otags: ["mass-reanimation"],
    weakOtags: ["reanimate"],
    text: ["return (?:target|up to \\w+ target|all|each|any number of target)? ?(?:\\w+ )?(?:creature|permanent) cards? (?:with [^.]+ )?from (?:your|a|any|all) graveyards? (?:to|onto) the battlefield", "put (?:target|a|any number of|all)? ?(?:\\w+ )?creature cards? from (?:a|your|any|all) graveyards? onto the battlefield", "(?:creature|permanent|nonland|artifact|enchantment) cards? [^.]*from your graveyard (?:to|onto) the battlefield", "returns? all creature cards[^.]*to the battlefield", "creature cards? (?:exiled this way|put into [^.]*graveyards?)[^.]*(?:to|onto) the battlefield"],
    query: '(otag:reanimate or o:"from your graveyard to the battlefield" or o:"from a graveyard onto the battlefield")'
  },
  {
    key: "graveyard",
    label: "Graveyard",
    weakOtags: ["self-mill", "recursion"],
    keywords: ["Dredge", "Threshold", "Delirium"],
    // recasting itself (Flashback, Escape, Delve) isn't caring about the graveyard
    text: ["for each [^.]*cards? in your graveyard", "(?:seven|\\w+|\\d+) or more cards in your graveyard", "number of [^.]*cards? in your graveyard", "(?:cast|play) [^.]*from your graveyard", "exile [^.]*cards? from your graveyard:", "your graveyard (?:has|contains)", "(?<!\\b(?:player|opponent|opponents|they|who|controller) )\\bmills? " + N + " cards?", "put the top [^.]* cards? of your library into your graveyard", "whenever [^.]*cards? (?:are|is) put into your graveyard", "leaves? your graveyard"],
    not: ["exile (?:target|each) (?:player|opponent)'s graveyard"],
    query: '(otag:self-mill or o:"from your graveyard" or o:"cards in your graveyard")'
  },
  {
    key: "mill",
    label: "Mill",
    weakOtags: ["synergy-mill", "mill"],
    text: ["(?:target|each) (?:player|opponent) mills", "each opponent mills", "target opponent mills", "puts? the top [^.]* cards? of (?:target|each) (?:player|opponent)'s library into", "into (?:their|his or her) graveyard", "whenever an opponent mills", "opponent would mill", "cards? in (?:each|an) opponent's graveyard"],
    query: '(otag:mill or o:"opponent mills" or o:"target player mills")'
  },
  {
    key: "discard",
    label: "Discard & Wheels",
    otags: ["wheel", "discard-matters", "synergy-discard", "madness"],
    keywords: ["Madness"],
    text: ["each player discards (?:their|his or her) hand", "discards? (?:your|their) hand(?:,)? then draws?", "whenever you discard", "whenever (?:a player|an opponent|one or more players?) discards", "whenever you cycle or discard", "for each card discarded"],
    query: '(otag:wheel or otag:discard-matters or keyword:madness or o:"whenever you discard")'
  },
  {
    key: "sacrifice",
    label: "Sacrifice",
    otags: ["free-sacrifice-outlet", "synergy-sacrifice"],
    weakOtags: ["sacrifice-outlet", "death-trigger"],
    text: ["sacrifice (?:a|another|one or more|x|an?) (?:other )?(?:nontoken )?(?:creatures?|artifacts?|permanents?)[^.]*:", "whenever (?:a|another|one or more) (?:other )?(?:nontoken )?creatures? (?:you control )?(?:dies|die)", "whenever you sacrifice", "you may sacrifice (?:a|another) (?:other )?(?:nontoken )?creature", "sacrifices? another creature", "as an additional cost to cast this spell, sacrifice an? (?:creature|artifact|permanent)", "whenever a creature dies", "whenever [^.]*another creature (?:you control )?dies", "creature dying causes a triggered ability", "creatures? (?:you control )?(?:dies|die) this turn", "\\bexploit\\b", "\\bcasualty\\b"],
    query: '(otag:sacrifice-outlet or otag:death-trigger or o:"whenever you sacrifice")'
  },
  {
    key: "tokens",
    label: "Tokens",
    otags: ["synergy-token", "token-doubler"],
    keywords: ["Populate", "Amass", "Myriad", "Fabricate", "Squad", "Incubate"],
    text: ["create (?:" + N + "|a number of|that many|x)? ?[^.]*creature tokens?", "create [^.]*\\b(?:\\d+|x)/(?:\\d+|x)\\b[^.]*tokens?", "creature tokens? you control", "tokens? you control", "whenever (?:you create|one or more) [^.]*tokens?", "\\bpopulate\\b", "twice that many [^.]*tokens", "for each token"],
    not: ["opponent creates"],
    query: '(otag:synergy-token or o:"create" o:"creature token")'
  },
  {
    key: "artifact-tokens",
    label: "Treasure & Clues",
    otags: ["synergy-treasure", "synergy-food", "synergy-clue"],
    text: ["create[^.]*\\b(?:treasure|clue|food|blood|map|powerstone|gold|junk|incubator)\\b[^.]*tokens?", "\\b(?:treasures?|clues?|foods?) you control", "sacrifice an? (?:treasure|clue|food)", "whenever you sacrifice (?:a|an)? ?(?:treasure|clue|food|artifact)", "\\binvestigate\\b"],
    keywords: ["Investigate"],
    not: ["its controller creates", "opponent creates"],
    query: '(o:"create" (o:treasure or o:clue or o:food or o:blood or o:powerstone))'
  },
  {
    key: "counters",
    label: "+1/+1 Counters",
    otags: ["counter-doubler", "synergy-proliferate"],
    weakOtags: ["counters-matter"],
    keywords: ["Proliferate", "Adapt", "Evolve", "Outlast", "Training", "Backup", "Bolster", "Support", "Modular", "Graft", "Riot"],
    repeat: ["\\+1/\\+1 counters?"],
    text: ["\\+1/\\+1 counters? would be put", "enters? with (?:\\w+ )?(?:additional )?\\+1/\\+1 counters?", "for each \\+1/\\+1 counter", "\\+1/\\+1 counters? on (?:each|all)", "double the number of [^.]*counters", "twice that many [^.]*counters", "\\bproliferate\\b", "counters? on each (?:other )?creature you control", "with (?:one or more |a )?counters on (?:it|them)", "would put one or more counters on"],
    not: ["loyalty counter", "lore counter"],
    query: '(otag:counters-matter or o:"+1/+1 counter" or o:proliferate)'
  },
  {
    key: "lifegain",
    label: "Lifegain",
    otags: ["lifegain-matters", "synergy-lifegain"],
    text: ["whenever you gain life", "if you would gain life", "you've gained [^.]*life this turn", "(?:creatures|other creatures|creature tokens|\\w+s) you control (?:have|has) lifelink", "with lifelink you control", "(?:whenever|at the beginning of)[^.]*you gain \\d+ life", "life total[^.]*(?:greater|more) than your starting", "for each 1 life you gained"],
    query: '(otag:lifegain-matters or o:"whenever you gain life")'
  },
  {
    key: "drain",
    label: "Drain",
    otags: ["life-drain"],
    text: ["each opponent loses \\d+ life", "each opponent loses x life", "target opponent loses \\d+ life and you gain", "whenever an opponent loses life", "each opponent loses life equal", "(?:they|that player) loses? \\d+ life"],
    query: '(otag:life-drain or o:"each opponent loses")'
  },
  {
    key: "burn",
    label: "Burn",
    weakOtags: ["pinger", "punisher"],
    text: ["deals? \\d+ damage to each opponent", "damage to each opponent", "deals? x damage to each opponent", "whenever a source you control deals noncombat damage", "if an? (?:\\w+ )?source you control would deal (?:noncombat )?damage", "if a source would deal damage to an opponent", "damage to each other opponent", "deals damage to an opponent, that source"],
    query: '(o:"damage to each opponent" or otag:pinger)'
  },
  {
    key: "spells",
    label: "Spellslinger",
    weakOtags: ["synergy-instant", "synergy-sorcery"],
    keywords: ["Magecraft", "Prowess", "Storm"],
    text: ["whenever you cast (?:or copy )?an instant or sorcery", "whenever you cast an? (?:instant|sorcery)", "instant (?:or|and) sorcery spells? (?:you cast )?costs?", "instant (?:and|or) sorcery cards? (?:in|from) your", "whenever you cast a noncreature spell", "noncreature spells? you cast", "\\bmagecraft\\b", "\\bstorm\\b", "for each instant (?:and|or) sorcery"],
    query: '(otag:synergy-spellslinger or o:"whenever you cast an instant or sorcery" or keyword:magecraft)'
  },
  {
    key: "copy",
    label: "Copy Spells",
    otags: ["copy-spell"],
    text: ["copy (?:target|that|it|the next|each) [^.]*(?:instant|sorcery|spell)", "copy that spell", "copies? of (?:that|target) spell", "copy it[^.]*(?:spell)"],
    query: '(otag:copy-spell or o:"copy target instant" or o:"copy that spell")'
  },
  {
    key: "clones",
    label: "Clones",
    otags: ["clone", "copy-permanent"],
    weakOtags: ["copy-creature"],
    text: ["enter (?:the battlefield )?as a copy of", "becomes? a copy of", "create a token that's a copy of", "tokens? that are copies of"],
    query: `(otag:clone or o:"as a copy of" or o:"token that's a copy")`
  },
  {
    key: "blink",
    label: "Blink",
    otags: ["blink", "flicker", "flicker-creature"],
    text: ["exile (?:up to (?:one|two|x) )?(?:another )?(?:target )?(?:creatures?|permanents?|nonland permanents?|artifacts?) you (?:control|own)[^.]*,? then return (?:it|them|that card|those cards)", "exile [^.]* you control[^.]*\\. return (?:it|that card|those cards|them) to the battlefield"],
    query: "(otag:blink or otag:flicker-creature)"
  },
  {
    key: "bounce",
    label: "Bounce & Replay",
    text: ["return (?:target |another target |up to (?:one|two) target |a |an |another )?(?:\\w+ )?(?:nonland )?(?:permanents?|creatures?|lands?|artifacts?|enchantments?) you (?:control|own) to (?:its|their) owner's hand", "return [^.]* you control to (?:its owner's|your) hand", "return (?:a|an|another) (?:\\w+ )?(?:land|creature|permanent) you control to its owner's hand"],
    query: `(o:"you control to its owner's hand" or o:"you control to your hand")`
  },
  {
    key: "creature-etb",
    label: "Creatures Entering",
    text: ["whenever (?:another|a|one or more)(?: other)?(?: nontoken)? creatures?(?: tokens?)? (?:you control )?enters?\\b", "whenever (?:another|a) creature enters (?:the battlefield )?under your control", "(?:creatures?|permanents?) entering (?:the battlefield )?(?:causes|cause) a triggered ability"],
    query: '(o:"another creature you control enters" or o:"creature you control enters" or o:"triggers an additional time")'
  },
  {
    key: "artifacts",
    label: "Artifacts",
    otags: ["synergy-artifact"],
    keywords: ["Affinity", "Improvise", "Metalcraft", "Fabricate", "Modular"],
    text: ["artifacts? you control", "artifact creatures? you control", "whenever (?:you cast )?an? (?:other )?artifact (?:spell|you control enters|enters)", "artifact spells? (?:you cast )?costs?", "for each artifact", "number of artifacts", "artifact (?:creature )?cards? (?:from|in) your", "\\bmetalcraft\\b", "\\baffinity for artifacts\\b", "\\bimprovise\\b"],
    query: '(otag:synergy-artifact or o:"artifacts you control" or o:"artifact spell")'
  },
  {
    key: "enchantments",
    label: "Enchantress",
    otags: ["enchantress", "synergy-enchantment"],
    keywords: ["Constellation"],
    text: ["whenever you cast an? (?:aura|enchantment)", "enchantments? you control", "whenever an? (?:other )?enchantment (?:you control )?enters", "enchantment spells? (?:you cast )?costs?", "for each enchantment", "\\bconstellation\\b", "enchantment cards? (?:from|in) your"],
    query: '(otag:enchantress or o:"enchantments you control" or o:"enchantment spell")'
  },
  {
    key: "equipment",
    label: "Equipment",
    otags: ["synergy-equipment"],
    types: "\\bEquipment\\b",
    text: ["equipment (?:you control|spells?|cards?)", "whenever an equipment", "attach (?:target|an|any number of) equipment", "for each equipment", "equipped creatures? you control", "\\bequipment\\b[^.]*\\bcosts?\\b"],
    query: '(t:equipment or otag:synergy-equipment or o:"equipment you control")'
  },
  {
    key: "auras",
    label: "Auras",
    otags: ["synergy-aura"],
    types: "\\bAura\\b",
    typeIf: "enchanted creature (?:gets \\+|has|gains|can't be blocked)|on enchanted creature",
    // a removal or ramp Aura (Imprisoned in the Moon, Utopia Sprawl) isn't an Auras card
    text: ["auras? (?:you control|spells?|cards?)", "whenever an aura", "cast an aura", "enchanted by an aura", "for each aura", "aura spells?"],
    query: '(t:aura or o:"aura spell" or o:"auras you control")'
  },
  {
    key: "voltron",
    label: "Voltron",
    text: ["(?:equipped|enchanted) creature gets \\+\\d+/\\+\\d+", "(?:equipped|enchanted) creature (?:has|gains?) double strike", "commander damage", "for each (?:aura|equipment) attached", "attached to (?:it|a creature you control)"],
    not: ["gets -\\d+/-\\d+", "enchant creature an opponent controls", "can't attack or block"],
    query: '(o:"equipped creature gets" or o:"enchanted creature gets +")'
  },
  {
    key: "vehicles",
    label: "Vehicles",
    otags: ["synergy-vehicle"],
    types: "\\bVehicle\\b",
    keywords: ["Crew"],
    text: ["\\bvehicles?\\b", "\\bcrews?\\b", "\\bcrewed\\b"],
    query: "(t:vehicle or o:vehicle or o:crew)"
  },
  {
    key: "historic",
    label: "Legends & Historic",
    otags: ["synergy-legendary", "synergy-historic"],
    text: ["\\bhistoric\\b", "(?<!non)legendary (?:creatures?|spells?|permanents?|cards?)(?! named)", "for each legendary"],
    query: '(o:historic or o:"legendary spell" or o:"legendary creature you control")'
  },
  {
    key: "sagas",
    label: "Sagas",
    otags: ["synergy-saga"],
    types: "\\bSaga\\b",
    text: ["\\bsagas?\\b", "lore counters?", "chapter abilit"],
    query: '(t:saga or o:"lore counter")'
  },
  {
    key: "cheat",
    label: "Cheat Into Play",
    weakOtags: ["cheat-into-play"],
    text: ["put (?:a|an|that|any number of|up to \\w+) [^.]*(?:creature|permanent|artifact|enchantment|nonland) cards? [^.]*from your hand onto the battlefield", "(?:creature|permanent|nonland) cards? from among them onto the battlefield", "reveal cards from the top of your library until you reveal [^.]*(?:creature|permanent) card[^.]*onto the battlefield"],
    query: '(o:"from your hand onto the battlefield" or o:"from among them onto the battlefield")'
  },
  {
    key: "big",
    label: "Big X Spells",
    cost: "\\{X\\}",
    needsCost: true,
    // X in the cost (1) plus X doing something big (2); an X tutor (Green Sun's Zenith) isn't a big spell.
    text: ["spells? with \\{x\\} in (?:its|their) mana costs?", "deals? x damage", "draws? x cards", "half x", "creates? x ", "\\bx \\+1/\\+1 counters", "(?:gains?|loses?) x life", "\\bx target", "x/x", "put x ", "x is (?:twice|equal to)", "mills? x"],
    query: "(m:{X} -t:land)"
  },
  {
    key: "big-creatures",
    label: "Big Creatures",
    weakOtags: ["power-matters"],
    keywords: ["Ferocious"],
    text: ["creatures? (?:spells? )?with (?:power|mana value) [4-9] or greater", "power [4-9] or greater", "greatest power among", "total power of", "creature spells? (?:you cast )?with power", "ferocious"],
    query: '(o:"power 4 or greater" or o:"greatest power" or o:ferocious)'
  },
  {
    key: "toughness",
    label: "Toughness Matters",
    otags: ["synergy-defender"],
    weakOtags: ["toughness-matters"],
    text: ["damage equal to its toughness", "combat damage equal to (?:its|their) toughness", "assigns combat damage equal to its toughness", "creatures? (?:you control )?with defender", "greatest toughness", "toughness greater than its power"],
    query: '(o:"equal to its toughness" or o:"with defender")'
  },
  {
    key: "overrun",
    label: "Team Pump",
    otags: ["anthem"],
    text: ["creatures you control get \\+\\d+/\\+\\d+", "other creatures you control get \\+", "creatures you control gain trample", "creatures you control gain [^.]*double strike", "creatures you control get \\+x/\\+x", "double the power (?:and toughness )?of each creature you control"],
    query: '(otag:anthem or o:"creatures you control get +")'
  },
  {
    key: "attack",
    label: "Combat Triggers",
    weakOtags: ["attack-trigger"],
    keywords: ["Myriad", "Battle cry", "Melee", "Raid", "Mentor"],
    text: ["whenever (?:you attack|one or more (?:other )?creatures you control attack|a creature you control attacks|another creature you control attacks)", "whenever (?:one or more )?(?:creatures you control|tokens you control) attack", "creature attacking causes a triggered ability", "\\braid\\b", "attacking creatures you control get", "whenever (?:one or more )?(?:other )?(?:creatures you control|a creature you control|another creature you control) deals? combat damage to (?:a player|an opponent)"],
    query: '(o:"whenever you attack" or o:"creatures you control attack")'
  },
  {
    key: "ninjutsu",
    label: "Ninjutsu",
    keywords: ["Ninjutsu", "Commander ninjutsu", "Sneak"],
    text: ["\\bninjutsu\\b", "unblocked (?:attacking )?creature"],
    query: "(keyword:ninjutsu or o:unblocked)"
  },
  {
    key: "flying",
    label: "Flyers",
    otags: ["synergy-flying"],
    text: ["(?:creatures?|permanents?|spells?|cards?) (?:you control )?with flying", "flying creatures", "\\bflyers?\\b"],
    query: '(o:"creatures you control with flying" or o:"flying creatures you control")'
  },
  {
    key: "animate",
    label: "Animate Noncreatures",
    weakOtags: ["animate"],
    text: ["becomes? an? (?:\\d+/\\d+ )?(?:artifact |enchantment )?creature", "(?:artifacts|noncreature artifacts|enchantments|lands) you control (?:are|become)[^.]*creatures", "is an? (?:\\d+/\\d+ )?(?:artifact )?creature in addition"],
    not: ["^\\{t\\}: .*becomes? an? .*creature until end of turn"],
    query: '(o:"becomes an artifact creature" or o:"becomes a creature" or o:"are artifact creatures")'
  },
  {
    key: "exile-cast",
    label: "Cast From Exile",
    weakOtags: ["cast-from-exile"],
    keywords: ["Foretell", "Plot", "Suspend"],
    text: ["whenever you cast a spell from (?:exile|anywhere other than your hand)", "cast (?:spells?|cards?) from exile", "play (?:lands and )?cast spells from among cards? exiled", "\\bforetell\\b", "\\bplot\\b", "cards? you own in exile"],
    query: '(o:"cast a spell from exile" or o:"spells from exile" or keyword:foretell)'
  },
  {
    key: "tribal",
    label: "Tribal",
    text: ["creature type of your choice", "the chosen (?:creature )?type", "chosen creature type", "share a creature type", "every creature type", "creatures? of the chosen type", "each creature type"],
    query: '(o:"chosen type" or o:"creature type of your choice")'
  },
  {
    key: "cascade",
    label: "Cascade",
    keywords: ["Cascade", "Discover"],
    text: ["\\bcascade\\b", "\\bdiscover \\d", "whenever you cascade"],
    query: "(keyword:cascade or keyword:discover)"
  },
  {
    key: "chaos",
    label: "Chaos",
    otags: ["coin-flip", "dice-roll", "synergy-dice"],
    text: ["flip a coin", "roll (?:a|two|one or more) (?:d\\d+|dice|die)", "whenever you roll", "chosen at random", "at random"],
    query: '(otag:coin-flip or o:"flip a coin" or o:"roll a")'
  },
  {
    key: "face-down",
    label: "Face-Down",
    otags: ["synergy-face-down"],
    keywords: ["Morph", "Megamorph", "Disguise", "Manifest", "Cloak", "Manifest dread"],
    text: ["face-down", "turned face up", "\\bmanifest\\b", "\\bcloak\\b"],
    query: "(o:face-down or keyword:morph or keyword:disguise)"
  },
  {
    key: "cycling",
    label: "Cycling",
    otags: ["synergy-cycling"],
    text: ["whenever you cycle", "cycle or discard", "cycling abilities"],
    query: '(o:"whenever you cycle")'
  }
];
const EVERGREEN_KEYWORDS = [
  "flying",
  "haste",
  "vigilance",
  "trample",
  "reach",
  "defender",
  "deathtouch",
  "lifelink",
  "menace",
  "first strike",
  "double strike",
  "hexproof",
  "indestructible",
  "flash",
  "shroud",
  "fear",
  "intimidate",
  "skulk",
  "horsemanship",
  "prowess"
];
const themeTuning = {
  otag: 3,
  // a strong Scryfall tag
  weakOtag: 1,
  // a broad tag (needs another signal)
  text: 2,
  // first text rule that matches
  textMore: 1,
  // a second, different text rule
  weakText: 1,
  // a `repeat` rule on a one-shot line
  keyword: 2.5,
  // the card has the mechanic's keyword
  type: 2,
  // the card's own type (an Equipment is an Equipment card, a planeswalker a Superfriends card)
  cost: 1,
  // its mana cost (an {X} spell): needs text too
  min: 2,
  // score needed to have the theme
  shown: 3,
  // most themes named for a card
  thirdAt: 0.6
  // a 3rd theme only if it scores this share of the card's top theme
};
const compiled = THEMES.map((def) => ({
  def,
  text: (def.text || []).map((p) => new RegExp(p, "im")),
  not: (def.not || []).map((p) => new RegExp(p, "im")),
  repeat: (def.repeat || []).map((p) => new RegExp(p, "i")),
  types: def.types ? new RegExp(def.types, "i") : void 0,
  cost: def.cost ? new RegExp(def.cost, "i") : void 0,
  typeIf: def.typeIf ? new RegExp(def.typeIf, "im") : void 0,
  otags: new Set(def.otags || []),
  weak: new Set(def.weakOtags || []),
  kws: new Set((def.keywords || []).map((k) => k.toLowerCase()))
}));
new Map(THEMES.map((d) => [d.key, d]));
const byOtag = /* @__PURE__ */ new Map();
const byKeyword = /* @__PURE__ */ new Map();
for (const c of compiled) {
  for (const t of [...c.otags, ...c.weak]) if (!byOtag.has(t)) byOtag.set(t, c.def.key);
  for (const k of c.kws) if (!byKeyword.has(k)) byKeyword.set(k, c.def.key);
}
const themeOtags = () => [...byOtag.keys()];
const themeText = (card) => caringText(withoutUltimates(spellText(card)));
const withoutUltimates = (t) => t.split("\n").filter((l) => {
  const m = /^[−-](\d+):/.exec(l.trim());
  return !(m && Number(m[1]) >= tuning.bracketMld.ignoreUltimatesFrom);
}).join("\n");
const REPEATS = /\bwhenever\b|\bat the beginning of\b|^[^"]*:/i;
const cache = /* @__PURE__ */ new WeakMap();
function themeScores(card) {
  const v = indexStamp();
  const hit = cache.get(card);
  if (hit && hit.v === v) return hit.s;
  const s = compute(card);
  cache.set(card, { v, s });
  return s;
}
function compute(card) {
  if (card.isLand) return [];
  const text = themeText(card);
  const tags = new Set(otagsOf(card));
  const kws = new Set(card.keywords.map((k) => k.toLowerCase()));
  const frontTypes = card.isMdfcLand ? card.typeLine.split(" // ")[0] : card.typeLine;
  const out = [];
  compiled.forEach((c, order) => {
    const costHit = !!c.cost && c.cost.test(card.manaCost.split(" // ")[0]);
    if (c.def.needsCost && !costHit) return;
    let score = 0;
    const why = [];
    const tag = [...c.otags].find((t) => tags.has(t));
    if (tag) {
      score += themeTuning.otag;
      why.push("otag:" + tag);
    } else {
      const w = [...c.weak].find((t) => tags.has(t));
      if (w) {
        score += themeTuning.weakOtag;
        why.push("otag:" + w);
      }
    }
    const kw = [...c.kws].find((k) => kws.has(k));
    if (kw) {
      score += themeTuning.keyword;
      why.push("kw:" + kw);
    }
    if (!c.not.some((re) => re.test(text))) {
      const hits = c.text.filter((re) => re.test(text)).length;
      const lines2 = text.split("\n");
      const rep = c.repeat.filter((re) => lines2.some((l) => re.test(l) && REPEATS.test(l))).length;
      const once = !hits && !rep && c.repeat.some((re) => re.test(text));
      if (hits + rep) {
        score += themeTuning.text + (hits + rep > 1 ? themeTuning.textMore : 0);
        why.push("text");
      } else if (once) {
        score += themeTuning.weakText;
        why.push("once");
      }
    }
    if (c.types && c.types.test(frontTypes) && (!c.typeIf || c.typeIf.test(text))) {
      score += themeTuning.type;
      why.push("type");
    }
    if (costHit) {
      score += themeTuning.cost;
      why.push("cost");
    }
    if (score >= themeTuning.min) out.push({ key: c.def.key, score: score - order * 1e-4, why });
  });
  return out.sort((a, b) => b.score - a.score);
}
function definingThemes(card, n = themeTuning.shown) {
  var _a;
  const s = themeScores(card);
  const top = ((_a = s[0]) == null ? void 0 : _a.score) || 0;
  return s.filter((t, i) => i < 2 || t.score >= top * themeTuning.thirdAt).slice(0, n).map((t) => t.key);
}
const cardOtags = /* @__PURE__ */ new Map();
function addCardOtags(name, tags) {
  indexVersion++;
  const n = norm(name);
  if (!cardOtags.has(n)) cardOtags.set(n, /* @__PURE__ */ new Set());
  for (const t of tags) cardOtags.get(n).add(t);
}
function otagsOf(card) {
  return [...cardOtags.get(norm(card.name)) || []];
}
tuning.roles.map((r) => ({ key: r.key, res: r.patterns.map((p) => new RegExp(p, "i")) }));
function spellText(card) {
  const faces = card.oracle.split("\n//\n");
  const types = card.typeLine.split(" // ");
  if (faces.length < 2 || card.isLand) return card.oracle;
  return faces.filter((_, i) => !/\bLand\b/.test(types[i] || "")).join("\n") || faces[0];
}
new Set(EVERGREEN_KEYWORDS.map((k) => "kw:" + k));
let indexVersion = 0;
const indexStamp = () => indexVersion;
const RECIPIENT = "(?:player|opponent|creature|battle|permanent)s?";
const INCIDENTAL = [
  [/\([^)]*\)/g, ""],
  // The card's own evergreen keywords ("Flying, vigilance") say nothing about what the deck does.
  [/^(?:(?:flying|haste|vigilance|trample|reach|defender|deathtouch|lifelink|menace|first strike|double strike|hexproof|indestructible|flash|ward(?: ?\{[^}]*\})*|protection from [a-z ]+)(?:, |$))+$/gim, ""],
  [/\bexcept by creatures with flying( (and|or) reach)?/gi, ""],
  // "you or a planeswalker you control" (attack restrictions, pillowfort)
  [/\byou(?:,| or|, or) (?:an? |one or more )?planeswalkers? you control\b/gi, "you"],
  // "player or planeswalker", "creature, player, or planeswalker", "planeswalker or player"
  [new RegExp(`\\b${RECIPIENT}(?:,? (?:or|and) |, )(?:${RECIPIENT}(?:,? (?:or|and) |, ))*planeswalkers?\\b`, "gi"), "player"],
  [new RegExp(`\\bplaneswalkers?(?:,? (?:or|and) |, )${RECIPIENT}\\b`, "gi"), "player"],
  // Removal / counter clauses that don't target your own stuff
  [/\b(?:destroy|exile|counter)s? (?:up to (?:one|two|three|x|\d+) )?(?:another )?(?:target|all|each|any number of target)\b(?![^.;\n]*\byou (?:control|own)\b)[^.;\n]*/gi, "remove"]
];
function caringText(oracle) {
  let t = oracle;
  for (const [re, to] of INCIDENTAL) t = t.replace(re, to);
  return t;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url);
    if (r.status === 429) {
      await sleep(1e3);
      continue;
    }
    return r.json();
  }
  throw new Error("rate limited");
}
async function collect(pages = 15, log = () => {
}) {
  const cards = [];
  for (let p = 1; p <= pages; p++) {
    const j = await get(`https://api.scryfall.com/cards/search?q=${encodeURIComponent("f:commander")}&order=edhrec&page=${p}`);
    cards.push(...j.data.map(trimCard));
    await sleep(110);
  }
  const cutoff = Math.max(...cards.map((c) => c.edhrecRank ?? 0));
  const tags = {};
  const missing = [];
  for (const t of themeOtags()) {
    const names = [];
    for (let p = 1; p <= 8; p++) {
      const j = await get(`https://api.scryfall.com/cards/search?q=${encodeURIComponent(`otag:${t} f:commander`)}&order=edhrec&page=${p}`);
      await sleep(110);
      if (j.object === "error") {
        missing.push(t);
        break;
      }
      let past = false;
      for (const c of j.data) {
        if ((c.edhrec_rank ?? 1e9) > cutoff) {
          past = true;
          break;
        }
        names.push(c.name);
      }
      if (past || !j.has_more) break;
    }
    tags[t] = names;
    log(t + " " + names.length);
  }
  return { cards, tags, missing, cutoff };
}
function load(d) {
  seedCards(d.cards);
  for (const [t, names] of Object.entries(d.tags)) for (const n of names) addCardOtags(n, [t]);
}
const short = (c) => c.name.split(" // ")[0];
function lines(d, from = 0, to = 100, all = false) {
  return d.cards.filter((c) => !c.isLand).slice(from, to).map((c) => {
    const s = themeScores(c);
    const def = new Set(definingThemes(c));
    const shown = (all ? s : s.filter((x) => def.has(x.key))).map((x) => `${x.key}${def.has(x.key) ? "" : "?"}(${x.score.toFixed(1)}:${x.why.join("+")})`);
    return `${c.edhrecRank} ${short(c)}: ${shown.join(", ") || "-"}`;
  }).join("\n");
}
function summary(d, sample = 6, seed = 1) {
  const spells = d.cards.filter((c) => !c.isLand);
  let r = seed;
  const rnd = () => (r = r * 16807 % 2147483647) / 2147483647;
  const out = [];
  const none = spells.filter((c) => !themeScores(c).length).length;
  out.push(`${spells.length} nonland cards, ${none} with no theme. Missing otags: ${d.missing.join(", ") || "none"}`);
  for (const t of THEMES) {
    const has = spells.filter((c) => themeScores(c).some((x) => x.key === t.key));
    const def = has.filter((c) => definingThemes(c).includes(t.key));
    const pick = [...def].sort(() => rnd() - 0.5).slice(0, sample).map(short);
    out.push(`${t.key} ${has.length}/${def.length}: ${pick.join("; ")}`);
  }
  return out.join("\n");
}
function members(d, key, defining = true, n = 40, skip = 0) {
  return d.cards.filter((c) => !c.isLand && (defining ? definingThemes(c) : themeScores(c).map((x) => x.key)).includes(key)).slice(skip, skip + n).map((c) => `${short(c)} [${themeScores(c).find((x) => x.key === key).why.join("+")}]`).join("; ");
}
const find = (d, name) => d.cards.find((c) => c.name.toLowerCase().startsWith(name.toLowerCase()));
export {
  collect,
  find,
  lines,
  load,
  members,
  summary
};
