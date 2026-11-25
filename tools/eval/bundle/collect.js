const tuning = {
  /* ---------- Deck direction (rounds after picking the commander) ----------
   * Round 1 shows deliberately different directions; later rounds build on
   * your picks and keep `contrastPerRound` card(s) that go somewhere else.
   * Picks aren't added to the deck; their mechanics steer the feed.
   */
  direction: {
    // mechanic chips inferred from your picks
    seedCount: 3,
    // most mechanics a super-like adds to the vision
    perfectMultiplier: 2.5
  },
  /* ---------- "What do you want this deck to do?" ----------
   * Phrases in your answer map to mechanics (same keys as theme chips).
   * Creature types are matched automatically ("elves" -> elf cards).
   * `chips` are the quick picks shown under the question.
   */
  goal: {
    // The goal pulls its own candidates: Scryfall searches for each goal mechanic in your colors.
    feed: {
      searchPages: 2,
      // pages (175 cards each, most-played first) per goal mechanic
      maxMechanics: 4
    },
    keywords: {
      removal: ["role:removal"],
      "kill spell": ["role:removal"],
      interaction: ["role:removal", "role:counter"],
      "more ramp": ["role:ramp"],
      "mana rocks": ["role:ramp"],
      "card draw": ["role:draw"],
      "more cards": ["role:draw"],
      "board wipe": ["role:wipe"],
      wipes: ["role:wipe"],
      wrath: ["role:wipe"],
      counterspell: ["role:counter"],
      tutor: ["role:tutor"],
      protection: ["role:protection"],
      token: ["theme:tokens"],
      "go wide": ["theme:tokens", "theme:attack"],
      wide: ["theme:tokens"],
      steal: ["theme:theft"],
      theft: ["theme:theft"],
      "opponents' stuff": ["theme:theft"],
      control: ["theme:theft"],
      big: ["theme:big"],
      splash: ["theme:big"],
      huge: ["theme:big"],
      ramp: ["theme:big", "theme:landfall"],
      graveyard: ["theme:graveyard"],
      recursion: ["theme:graveyard"],
      reanimat: ["theme:graveyard"],
      grind: ["theme:graveyard"],
      voltron: ["theme:voltron"],
      equipment: ["theme:voltron"],
      aura: ["theme:voltron", "theme:enchantments"],
      spell: ["theme:spells"],
      storm: ["theme:spells", "theme:copy"],
      copy: ["theme:copy"],
      drain: ["theme:lifegain", "theme:burn"],
      lifegain: ["theme:lifegain"],
      life: ["theme:lifegain"],
      burn: ["theme:burn"],
      damage: ["theme:burn"],
      lock: ["theme:stax"],
      stax: ["theme:stax"],
      tax: ["theme:stax"],
      mill: ["theme:mill"],
      blink: ["theme:blink", "theme:etb"],
      flicker: ["theme:blink"],
      etb: ["theme:etb"],
      counter: ["theme:counters"],
      "+1/+1": ["theme:counters"],
      landfall: ["theme:landfall"],
      lands: ["theme:landfall"],
      sacrifice: ["theme:sacrifice"],
      aristocrat: ["theme:sacrifice"],
      artifact: ["theme:artifacts"],
      enchantment: ["theme:enchantments"],
      discard: ["theme:discard"],
      wheel: ["theme:discard", "theme:draw"],
      flying: ["theme:flying"],
      fliers: ["theme:flying"],
      attack: ["theme:attack"],
      combat: ["theme:attack", "theme:big"],
      dragon: ["theme:dragons", "sub:dragon"],
      politic: ["theme:politics"],
      group: ["theme:politics"]
    }
  },
  /* ---------- Spice (1-5, per deck, set on the swipe screen) ----------
   * 1 = close to consensus. 5 = mostly deep cuts and wildcards.
   * Each level's `weights` override the weights above. `explore` is the
   * chance the next card is drawn from further down the ranking, up to
   * `exploreDepth` places. `deepPages` = how many random-order Scryfall
   * pages per deck mechanic to pull in as extra candidates (0 = none).
   */
  spice: {
    default: 2,
    topMechanics: 3,
    // how many of the deck's most common mechanics to search for deep cuts
    levels: {
      1: { label: "Mild", explore: 0.1, exploreDepth: 25, deepPages: 0, weights: {} },
      2: {
        label: "A little",
        explore: 0.15,
        exploreDepth: 40,
        deepPages: 1,
        weights: { "edhrec.inclusion": 1.5, "scryfall.popularity": 0.5, mechanicOverlap: 1.5, affinity: 2, "spice.deepcut": 0.5 }
      },
      3: {
        label: "Medium",
        explore: 0.2,
        exploreDepth: 60,
        deepPages: 1,
        weights: { "edhrec.inclusion": 0, "scryfall.popularity": 0, "edhrec.synergy": 2.5, mechanicOverlap: 2.5, affinity: 2.5, theme: 2.5, "spice.deepcut": 1 }
      },
      4: {
        label: "Hot",
        explore: 0.3,
        exploreDepth: 100,
        deepPages: 2,
        weights: { "edhrec.inclusion": -1.5, "scryfall.popularity": -1.5, "edhrec.synergy": 2, mechanicOverlap: 3, affinity: 3, theme: 3, "spice.deepcut": 2, roleGap: 2, "userDecks.frequency": 1 }
      },
      5: {
        label: "Wild",
        explore: 0.45,
        exploreDepth: 200,
        deepPages: 2,
        weights: { "edhrec.inclusion": -3, "scryfall.popularity": -3, "edhrec.synergy": 1.5, mechanicOverlap: 3.5, affinity: 3, theme: 3, "spice.deepcut": 3, roleGap: 1.5, "userDecks.frequency": 0.5, jitter: 1 }
      }
    },
    // Scryfall query per mechanic, used to find deep cuts that share your deck's mechanics.
    mechanicQueries: {
      "theme:counters": 'o:"+1/+1 counter"',
      "theme:tokens": "o:create o:token",
      "theme:graveyard": "o:graveyard",
      "theme:lifegain": '(o:"gain" o:"life" or keyword:lifelink)',
      "theme:spells": 'o:"instant or sorcery"',
      "theme:artifacts": "o:artifact",
      "theme:enchantments": "o:enchantment",
      "theme:etb": "o:enters",
      "theme:attack": "o:attacks",
      "theme:discard": "o:discard",
      "theme:flying": "keyword:flying",
      "theme:blink": "o:exile o:return o:battlefield",
      "theme:landfall": '(keyword:landfall or o:"land you control enters" or o:"land enters" or o:"lands you control enter" or o:"additional land" or o:"land cards from your graveyard" or o:"for each land you control")',
      "theme:gifts": '(o:"opponent creates" or o:"opponent gains control" or o:"target player creates")',
      "theme:theft": `(o:"gain control of" or o:"you don't own")`,
      "theme:sacrifice": 'o:"sacrifice another"',
      "theme:transform": "(is:transform or is:mdfc o:transform)",
      "theme:sagas": "t:saga",
      "theme:ninjutsu": "(keyword:ninjutsu or o:unblocked)",
      "theme:mill": "o:mill",
      "theme:copy": "o:copy",
      "theme:stax": `(o:"can't" o:"each opponent")`
    }
  },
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
    {
      key: "draw",
      label: "Card draw",
      otags: ["draw", "card-advantage"],
      target: 10,
      patterns: ["draw (a|two|three|\\w+) cards?", "draws? cards? equal", "exile the top .* you may play"]
    },
    {
      key: "removal",
      label: "Removal",
      otags: ["spot-removal", "removal"],
      target: 8,
      patterns: ["destroy target", "exile target (creature|artifact|enchantment|permanent|nonland)", "deals? \\d+ damage to (any )?target", "return target .* to its owner's hand"]
    },
    {
      key: "wipe",
      label: "Board wipes",
      otags: ["board-wipe", "sweeper"],
      target: 3,
      patterns: ["destroy all", "exile all (creatures|nonland|permanents)", "all creatures get -\\d", "each creature deals? .* damage"]
    },
    {
      key: "tutor",
      label: "Tutors",
      otags: ["tutor"],
      target: 2,
      patterns: ["search your library for a (card|creature|artifact|enchantment|instant|sorcery)"]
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
  /* How many Scryfall result pages (175 cards each) to load per role
   * when building the role index for a color identity. */
  roleIndexPages: 2,
  /* ---------- Deck shape defaults (used before you import favorite decks) ---------- */
  defaults: {
    // Target count of nonland cards at each mana value. Index = MV (6 means 6+).
    curve: [1, 11, 14, 13, 9, 6, 7]
  },
  bracketOtags: { massLandDenial: ["mass-land-denial"], extraTurn: ["extra-turn"] },
  /* ---------- Network ---------- */
  network: {
    scryfallDelayMs: 100
  }
};
let scryfallQueue = Promise.resolve();
function scryfallFetch(url, init) {
  const run = scryfallQueue.then(async () => {
    const res = await fetch(url, { ...init, headers: { Accept: "application/json", ...(init == null ? void 0 : init.headers) || {} } });
    await new Promise((r) => setTimeout(r, tuning.network.scryfallDelayMs));
    return res;
  });
  scryfallQueue = run.catch(() => void 0);
  return run;
}
async function getJson(url, init) {
  try {
    const res = await fetch(url, init);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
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
let defaultGetStoreFunc;
function defaultGetStore() {
  if (!defaultGetStoreFunc) {
    defaultGetStoreFunc = createStore("keyval-store", "keyval");
  }
  return defaultGetStoreFunc;
}
function get(key, customStore = defaultGetStore()) {
  return customStore("readonly", (store) => promisifyRequest(store.get(key)));
}
function set(key, value, customStore = defaultGetStore()) {
  return customStore("readwrite", (store) => {
    store.put(value, key);
    return promisifyRequest(store.transaction);
  });
}
function setMany(entries, customStore = defaultGetStore()) {
  return customStore("readwrite", (store) => {
    entries.forEach((entry) => store.put(entry[1], entry[0]));
    return promisifyRequest(store.transaction);
  });
}
function getMany(keys, customStore = defaultGetStore()) {
  return customStore("readonly", (store) => Promise.all(keys.map((key) => promisifyRequest(store.get(key)))));
}
const mem$1 = /* @__PURE__ */ new Map();
let idbOk = typeof indexedDB !== "undefined";
const stores = idbOk ? { cards: createStore("sc-cards", "kv"), meta: createStore("sc-meta", "kv"), app: createStore("sc-app", "kv") } : null;
async function kvGet(store, key) {
  if (stores && idbOk) {
    try {
      return await get(key, stores[store]);
    } catch {
      idbOk = false;
    }
  }
  return mem$1.get(store + ":" + key);
}
async function kvSet(store, key, val) {
  if (stores && idbOk) {
    try {
      return await set(key, val, stores[store]);
    } catch {
      idbOk = false;
    }
  }
  mem$1.set(store + ":" + key, val);
}
async function kvGetMany(store, keys) {
  if (stores && idbOk) {
    try {
      return await getMany(keys, stores[store]);
    } catch {
      idbOk = false;
    }
  }
  return keys.map((k) => mem$1.get(store + ":" + k));
}
async function kvSetMany(store, entries) {
  if (stores && idbOk) {
    try {
      return await setMany(entries, stores[store]);
    } catch {
      idbOk = false;
    }
  }
  for (const [k, v] of entries) mem$1.set(store + ":" + k, v);
}
const BASE = "https://json.edhrec.com/pages/commanders/";
function edhrecSlug(names) {
  const s = (n) => n.split(" // ")[0].toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-");
  return names.map(s).sort().join("-");
}
async function loadPage(path) {
  var _a, _b, _c;
  const key = "edhrec:" + path;
  const hit = await kvGet("meta", key);
  if (hit && Date.now() - hit.at < 3 * 864e5) return hit.page;
  const json = await getJson(BASE + path + ".json");
  if (!json) return null;
  const lists = ((_b = (_a = json.container) == null ? void 0 : _a.json_dict) == null ? void 0 : _b.cardlists) || [];
  const seen = /* @__PURE__ */ new Set();
  const cards = [];
  for (const list of lists) {
    for (const cv of list.cardviews || []) {
      if (seen.has(cv.name)) continue;
      seen.add(cv.name);
      const inclusion = cv.potential_decks ? (cv.num_decks ?? cv.inclusion ?? 0) / cv.potential_decks : 0;
      cards.push({ name: cv.name, synergy: cv.synergy ?? 0, inclusion });
    }
  }
  const themes = (((_c = json.panels) == null ? void 0 : _c.taglinks) || []).map((t) => ({ label: t.value, slug: t.slug }));
  const page = { cards, themes };
  await kvSet("meta", key, { at: Date.now(), page });
  return page;
}
const STOP = /* @__PURE__ */ new Set(["want", "deck", "cards", "card", "that", "this", "with", "into", "more", "less", "lots", "play", "make", "have", "like", "some", "them", "they", "their", "from", "lean", "just", "game", "games", "good", "really", "should", "would", "every", "turn", "turns"]);
function themeMatches(theme, themes) {
  const words = theme.toLowerCase().split(/[^a-z0-9+]+/).filter((w) => w.length > 3 && !STOP.has(w));
  return themes.filter((t) => words.some((w) => t.label.toLowerCase().includes(w) || t.slug.includes(w))).slice(0, 2);
}
const edhrecSource = {
  id: "edhrec",
  label: "EDHREC",
  async gather(ctx) {
    var _a, _b;
    const slug = edhrecSlug(ctx.deck.commanders);
    const main = await loadPage(slug);
    if (!main) return [];
    const out = /* @__PURE__ */ new Map();
    for (const c of main.cards) {
      out.set(c.name, {
        name: c.name,
        signals: { "edhrec.synergy": c.synergy, "edhrec.inclusion": c.inclusion },
        reasons: [`In ${Math.round(c.inclusion * 100)}% of EDHREC decks${c.synergy > 0.1 ? `, +${Math.round(c.synergy * 100)}% synergy` : ""}`]
      });
    }
    const themeText = [ctx.deck.theme, (_a = ctx.deck.vision) == null ? void 0 : _a.goal].filter(Boolean).join(" ");
    if (themeText) {
      for (const t of themeMatches(themeText, main.themes)) {
        const page = await loadPage(`${slug}/${t.slug}`);
        for (const c of (page == null ? void 0 : page.cards) || []) {
          const cand = out.get(c.name) || { name: c.name, signals: {}, reasons: [] };
          cand.signals["edhrec.theme"] = Math.max(cand.signals["edhrec.theme"] || 0, c.inclusion);
          (_b = cand.signals)["edhrec.synergy"] ?? (_b["edhrec.synergy"] = c.synergy);
          cand.reasons.push(`Popular in ${t.label} builds`);
          out.set(c.name, cand);
        }
      }
    }
    if (ctx.deck.budgetCard || ctx.deck.budgetDeck) {
      const page = await loadPage(`${slug}/budget`);
      for (const c of (page == null ? void 0 : page.cards) || []) {
        const cand = out.get(c.name) || { name: c.name, signals: { "edhrec.inclusion": c.inclusion }, reasons: [] };
        cand.signals["edhrec.budget"] = 1;
        cand.reasons.push("On the EDHREC budget list");
        out.set(c.name, cand);
      }
    }
    return [...out.values()];
  }
};
const QUERY = {
  "Lurrus of the Dream-Den": "-(t:permanent mv>2)",
  "Keruga, the Macrosage": "mv>=3",
  "Gyruda, Doom of Depths": "mv:even",
  "Obosh, the Preypiercer": "mv:odd",
  "Kaheera, the Orphanguard": "-(t:creature -t:cat -t:elemental -t:nightmare -t:dinosaur -t:beast)"
};
const companionQuery = (name) => name && QUERY[name] ? " " + QUERY[name] : "";
const API = "https://api.scryfall.com";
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
function cached(name) {
  return mem.get(norm(name));
}
async function getCards(names) {
  const out = /* @__PURE__ */ new Map();
  const want = [...new Set(names.map(norm))];
  let missing = want.filter((n) => !mem.has(n));
  if (missing.length) {
    const fromDb = await kvGetMany("cards", missing);
    remember(fromDb.filter(Boolean));
    missing = missing.filter((n) => !mem.has(n));
  }
  for (let i = 0; i < missing.length; i += 75) {
    const batch = missing.slice(i, i + 75);
    try {
      const res = await scryfallFetch(API + "/cards/collection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifiers: batch.map((name) => ({ name })) })
      });
      if (!res.ok) continue;
      const json = await res.json();
      const cards = (json.data || []).map(trimCard);
      remember(cards);
      await kvSetMany("cards", cards.flatMap((c) => [[norm(c.name), c], [norm(frontFace(c.name)), c]]));
    } catch {
    }
  }
  for (const n of want) {
    const c = mem.get(n);
    if (c) out.set(n, c);
  }
  return out;
}
async function search(query, pages = 1, order = "edhrec") {
  const key = `search:${order}:${pages}:${query}`;
  const hit = await kvGet("meta", key);
  if (hit && Date.now() - hit.at < 864e5) {
    const m = await getCards(hit.names);
    return hit.names.map((n) => m.get(norm(n))).filter(Boolean);
  }
  const out = [];
  let url = `${API}/cards/search?order=${order}&q=${encodeURIComponent(query)}`;
  for (let p = 0; p < pages && url; p++) {
    try {
      const res = await scryfallFetch(url);
      if (!res.ok) break;
      const json = await res.json();
      out.push(...(json.data || []).map(trimCard));
      url = json.has_more ? json.next_page : null;
    } catch {
      break;
    }
  }
  remember(out);
  if (out.length) {
    await kvSetMany("cards", out.map((c) => [norm(c.name), c]));
    await kvSet("meta", key, { at: Date.now(), names: out.map((c) => c.name) });
  }
  return out;
}
const identityQuery = (ci) => ci.length ? ci.join("").toLowerCase() : "c";
const otagIndex = /* @__PURE__ */ new Map();
const flagIndex = /* @__PURE__ */ new Map();
const loadedIdentities = /* @__PURE__ */ new Set();
const cardOtags = /* @__PURE__ */ new Map();
function otagsOf(card) {
  return [...cardOtags.get(norm(card.name)) || []];
}
const compiled = tuning.roles.map((r) => ({ key: r.key, res: r.patterns.map((p) => new RegExp(p, "i")) }));
function spellText(card) {
  const faces = card.oracle.split("\n//\n");
  const types = card.typeLine.split(" // ");
  if (faces.length < 2 || card.isLand) return card.oracle;
  return faces.filter((_, i) => !/\bLand\b/.test(types[i] || "")).join("\n") || faces[0];
}
function heuristicRoles(card) {
  if (card.isLand) return [];
  const text = spellText(card).replace(/\([^)]*\)/g, "");
  return compiled.filter((r) => r.res.some((re) => re.test(text))).map((r) => r.key);
}
function rolesOf(card) {
  const tagged = otagIndex.get(norm(card.name));
  if (tagged && tagged.size) return [...tagged];
  return heuristicRoles(card);
}
function tag(index, name, key) {
  const n = norm(name);
  if (!index.has(n)) index.set(n, /* @__PURE__ */ new Set());
  index.get(n).add(key);
}
async function loadRoleIndex(ci) {
  const key = ci === "all" ? "all" : identityQuery(ci);
  const idq = ci === "all" ? "" : ` id<=${key}`;
  const found = [];
  if (loadedIdentities.has(key)) return found;
  loadedIdentities.add(key);
  for (const role of tuning.roles) {
    const q = `(${role.otags.map((t) => `otag:${t}`).join(" or ")})${idq} f:commander -t:land`;
    const cards = await search(q, tuning.roleIndexPages);
    for (const c of cards) tag(otagIndex, c.name, role.key);
    found.push(...cards);
  }
  for (const [flag, tags] of Object.entries(tuning.bracketOtags)) {
    const q = `(${tags.map((t) => `otag:${t}`).join(" or ")})${idq} f:commander`;
    const cards = await search(q, 1);
    for (const c of cards) tag(flagIndex, c.name, flag);
  }
  return found;
}
function featuresOf(card) {
  const f = [];
  for (const r of rolesOf(card)) f.push("role:" + r);
  const faces = card.typeLine.split(" // ");
  faces.forEach((face, i) => {
    const types = face.split(/\s+—\s+|\s+-\s+/);
    for (const t of (types[0] || "").split(" ")) if (t && t !== "Legendary" && t !== "Basic" && (i === 0 || t !== "Land")) f.push("type:" + t.toLowerCase());
    for (const t of (types[1] || "").split(" ")) if (t) f.push("sub:" + t.toLowerCase());
  });
  if (faces.length > 1 || /\btransform/i.test(card.oracle)) f.push("theme:transform");
  f.push("mv:" + Math.min(6, Math.round(card.mv)));
  for (const k of card.keywords.slice(0, 6)) f.push("kw:" + k.toLowerCase());
  for (const [label, re] of THEME_HINTS) if (re.test(card.oracle)) f.push("theme:" + label);
  for (const t of otagsOf(card)) f.push("otag:" + t);
  return f;
}
const THEME_HINTS = [
  ["counters", /\+1\/\+1 counter/i],
  ["tokens", /create .* token/i],
  ["sacrifice", /sacrifice (a|another)/i],
  ["graveyard", /graveyard/i],
  ["lifegain", /gain .* life|lifelink/i],
  ["spells", /instant or sorcery/i],
  ["artifacts", /artifact/i],
  ["enchantments", /enchantment/i],
  ["etb", /enters( the battlefield)?/i],
  ["attack", /whenever .* attacks/i],
  ["draw", /draw/i],
  ["discard", /discard/i],
  ["flying", /flying/i],
  ["blink", /exile .* return .* to the battlefield/i],
  // Oracle text now reads "Whenever a land you control enters", so match that too.
  ["landfall", /landfall|lands? (you control )?enters?\b|lands? enter (the battlefield )?under your control|play an additional land|play (lands|land cards) from|land cards? from your graveyard|sacrifice a land|lands you control (have|are)|for each land you control/i],
  ["theft", /gain control of|you don't own|cast .* spells? (from among|exiled with)|an opponent's library/i],
  ["mill", /mills?\b|puts? the top .* cards? of (their|his or her) library into/i],
  ["voltron", /\bequip\b|equipped creature|enchanted creature gets/i],
  ["burn", /damage to each opponent|deals? \d+ damage to (each|any|target) (player|opponent)/i],
  ["stax", /can't (cast|attack|untap)|don't untap|cost \{\d\} more|costs? \{\d\} more/i],
  ["copy", /\bcop(y|ies)\b/i],
  ["big", /\{X\}|double (the|its)|extra combat/i],
  ["dragons", /\bdragon\b/i],
  ["politics", /each player|each opponent may|vote|goad/i],
  ["gifts", /(each|target) opponent creates|(target|an|each) (player|opponent) gains control|(target|each) (player|opponent) (draws|creates|puts)|under (an|target) opponent's control/i],
  ["ninjutsu", /ninjutsu|unblocked/i],
  ["sagas", /\bsagas?\b|lore counter|chapter/i]
];
function dumpIndexes() {
  const ser = (m) => Object.fromEntries([...m].map(([k, v]) => [k, [...v]]));
  return { roles: ser(otagIndex), flags: ser(flagIndex), otags: ser(cardOtags) };
}
function toCandidate(c) {
  const pop = c.edhrecRank ? Math.max(0, 1 - Math.log10(c.edhrecRank) / 4.5) : 0;
  return { name: c.name, signals: { "scryfall.popularity": pop }, reasons: [] };
}
const scryfallSource = {
  id: "scryfall",
  label: "Scryfall",
  async gather(ctx) {
    const cards = await loadRoleIndex(ctx.identity);
    return cards.filter((c) => !c.isLand).map(toCandidate);
  },
  async more(ctx, page) {
    const q = `id<=${identityQuery(ctx.identity)} f:commander -t:land${companionQuery(ctx.deck.companion)}`;
    const cards = await search(q, page + 1);
    return cards.slice(page * 175).map(toCandidate);
  }
};
const spiceLevel = (deck) => Math.min(5, Math.max(1, deck.spice ?? tuning.spice.default));
const spiceOf = (deck) => tuning.spice.levels[spiceLevel(deck)];
function deckFeatureCounts(deck, lookup) {
  var _a, _b, _c;
  const m = /* @__PURE__ */ new Map();
  for (const dc of deck.cards) {
    if (dc.board !== "main") continue;
    const c = lookup(dc.name);
    if (!c || c.isLand) continue;
    for (const f of featuresOf(c)) if (isMechanic(f)) m.set(f, (m.get(f) || 0) + dc.qty);
  }
  for (const n of deck.commanders) {
    const c = lookup(n);
    if (c) {
      for (const f of featuresOf(c)) if (isMechanic(f)) m.set(f, (m.get(f) || 0) + 3);
    }
  }
  const starred = new Set(((_a = deck.vision) == null ? void 0 : _a.starred) || []);
  for (const f of [...((_b = deck.vision) == null ? void 0 : _b.features) || [], ...((_c = deck.vision) == null ? void 0 : _c.goalFeatures) || []]) {
    const n = tuning.direction.seedCount * (starred.has(f) ? tuning.direction.perfectMultiplier : 1);
    m.set(f, (m.get(f) || 0) + n);
  }
  return m;
}
const isMechanic = (f) => f.startsWith("sub:") || f.startsWith("kw:") || f.startsWith("theme:") || f.startsWith("otag:");
function mechanicQuery(f) {
  const [kind, v] = f.split(":");
  if (kind === "sub") return `t:${v}`;
  if (kind === "kw") return `keyword:"${v}"`;
  return tuning.spice.mechanicQueries[f] || null;
}
async function deepCuts(ctx) {
  const pages = spiceOf(ctx.deck).deepPages;
  if (!pages) return [];
  const counts = deckFeatureCounts(ctx.deck, cached);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, tuning.spice.topMechanics);
  const out = [];
  for (const [f] of top) {
    const q = mechanicQuery(f);
    if (!q) continue;
    const cards = await search(`${q} id<=${identityQuery(ctx.identity)} f:commander -t:land${companionQuery(ctx.deck.companion)}`, pages, "random");
    for (const c of cards) out.push({ name: c.name, signals: {}, reasons: [] });
  }
  return out;
}
const spiceSource = { id: "spice", label: "Deep cuts", gather: deepCuts, refresh: deepCuts };
function goalQueries(features) {
  return features.filter((f) => !f.startsWith("role:")).map((f) => f.startsWith("otag:") ? `otag:${f.slice(5)}` : mechanicQuery(f)).filter((q) => !!q).slice(0, tuning.goal.feed.maxMechanics);
}
async function gather(ctx) {
  var _a;
  const qs = goalQueries(((_a = ctx.deck.vision) == null ? void 0 : _a.goalFeatures) || []);
  const out = /* @__PURE__ */ new Map();
  for (const q of qs) {
    const cards = await search(`${q} id<=${identityQuery(ctx.identity)} f:commander -t:land${companionQuery(ctx.deck.companion)}`, tuning.goal.feed.searchPages);
    for (const c of cards) if (!out.has(c.name)) out.set(c.name, { name: c.name, signals: {}, reasons: [] });
  }
  return [...out.values()];
}
const goalSource = { id: "goal", label: "Your goal", gather, refresh: gather };
function goalFeatures(text, pool = []) {
  const t = text.toLowerCase();
  if (!t.trim()) return [];
  const out = /* @__PURE__ */ new Set();
  for (const [phrase, feats] of Object.entries(tuning.goal.keywords)) {
    if (t.includes(phrase)) feats.forEach((f) => out.add(f));
  }
  const subs = new Set(pool.flatMap((c) => (c.typeLine.split(" — ")[1] || "").toLowerCase().split(/\s+/).filter(Boolean)));
  for (const raw of t.split(/[^a-z-]+/)) {
    for (const w of singulars(raw)) if (w.length > 2 && subs.has(w)) out.add("sub:" + w);
  }
  return [...out];
}
function singulars(w) {
  const out = [w];
  if (w.endsWith("ves")) out.push(w.slice(0, -3) + "f");
  if (w.endsWith("ies")) out.push(w.slice(0, -3) + "y");
  if (w.endsWith("es")) out.push(w.slice(0, -2));
  if (w.endsWith("s")) out.push(w.slice(0, -1));
  if (w === "men") out.push("man");
  return out;
}
async function collect(opts) {
  const log = opts.log || (() => {
  });
  const db = await getCards(opts.commanders);
  const commanders = opts.commanders.map((n) => db.get(norm(n))).filter(Boolean);
  const identity = [...new Set(commanders.flatMap((c) => c.identity))];
  const gf = goalFeatures(opts.goal || "");
  const deck = {
    id: "eval",
    name: "eval",
    commanders: commanders.map((c) => c.name),
    bracket: 3,
    spice: opts.spice ?? 2,
    theme: "",
    cards: [],
    skipped: [],
    history: [],
    affinity: {},
    mode: "build",
    createdAt: 0,
    updatedAt: 0,
    vision: { picks: [], features: [], goal: opts.goal || "", goalFeatures: gf }
  };
  const ctx = { deck, commanders, identity, baseline: { deckCount: 0, roles: {}, curve: tuning.defaults.curve, lands: 36, cardFrequency: {} }, settings: { collectionOn: false, collection: [], globalAffinity: {}, pickCounts: {} }, favorites: [] };
  const pool = /* @__PURE__ */ new Map();
  const merge = (cands) => {
    for (const c of cands) {
      const prev = pool.get(c.name);
      if (!prev) {
        pool.set(c.name, { ...c, signals: { ...c.signals }, reasons: [...c.reasons] });
        continue;
      }
      for (const [k, v] of Object.entries(c.signals)) prev.signals[k] = Math.max(prev.signals[k] ?? -Infinity, v);
    }
  };
  for (const s of [edhrecSource, scryfallSource, goalSource, spiceSource]) {
    log("source " + s.id);
    merge(await s.gather(ctx).catch(() => []));
  }
  for (let p = 1; p <= 2; p++) {
    log("more " + p);
    merge(await scryfallSource.more(ctx, p));
  }
  await getCards([...pool.keys()]);
  const otagMembers = {};
  const idq = identityQuery(identity);
  for (const t of opts.tags) {
    log("otag " + t);
    const found = await search(`otag:${t} id<=${idq} f:commander -t:land`, opts.tagPages ?? 2);
    otagMembers[t] = found.map((c) => c.name);
  }
  const cards = [.../* @__PURE__ */ new Set([...pool.keys(), ...Object.values(otagMembers).flat()])].map((n) => cached(n)).filter((c) => !!c && c.identity.every((x) => identity.includes(x))).map(({ images: _i, scryfallUri: _u, ...rest }) => rest);
  return { commanders: deck.commanders, identity, goal: opts.goal || "", goalFeatures: gf, cards, candidates: [...pool.values()], indexes: dumpIndexes(), otagMembers };
}
async function pack(snap) {
  const stream = new Blob([JSON.stringify(snap)]).stream().pipeThrough(new CompressionStream("gzip"));
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 32768) s += String.fromCharCode(...buf.subarray(i, i + 32768));
  return btoa(s);
}
export {
  collect,
  pack
};
