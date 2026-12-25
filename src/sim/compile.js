/**
 * Card text -> fight effect, using fixed templates.
 *
 * Text is only ever matched against the patterns below. It is never run, never sent anywhere as an
 * instruction, and anything that does not match in full comes back as "unknown", which is what puts
 * the "estimate" label on a fight. Guessing is not an option here.
 *
 * Result: { fx: [effect...] , t: [template names used], unknown?: "why", listens?: [...] }
 */
const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const num = (s) => NUM[s] ?? +s;
const RACES = { Beasts: "Beast", Beast: "Beast", Mechs: "Mech", Mech: "Mech", Murlocs: "Murloc", Murloc: "Murloc", Demons: "Demon", Demon: "Demon", Dragons: "Dragon", Dragon: "Dragon", Elementals: "Elemental", Elemental: "Elemental", Pirates: "Pirate", Pirate: "Pirate", Undead: "Undead", Quilboar: "Quilboar", Naga: "Naga", Aberrations: "Aberration", Aberration: "Aberration", minions: "", minion: "" };
const R = Object.keys(RACES).join("|");
const KW = { Taunt: "taunt", Reborn: "reborn", "Divine Shield": "ds", Windfury: "wf", Venomous: "venom", Poisonous: "poison", Stealth: "stealth", Resilient: "resil" };
const K = Object.keys(KW).join("|");
const A = "(\\{\\d\\}|\\d+)"; // a number, or a slot filled from the card's own live numbers
const n = (s) => (s === undefined ? 0 : s[0] === "{" ? "$" + s[1] : +s);

/** Actions. Each is [name, pattern, build]. The pattern must match the WHOLE sentence. */
const ACTIONS = [
  ["summon", `Summon (a|an|one|two|three|four|five|six) ${A}/${A} ([A-Z][\\w'\\- ]+?)(?: with (${K}))?`, (m, c) => {
    const tok = c.token(m[4], m[2], m[3]);
    return tok && { op: "summon", n: num(m[1]), card: tok.id, atk: n(m[2]), hp: n(m[3]), ...(m[5] && { kw: [KW[m[5]]] }) };
  }],
  ["gems", `This plays (a|\\d+|\\{\\d\\})(?: permanent)? Blood (?:Gems?|\\|4\\(Gem,Gems\\)) on (itself|all your other minions|all your (${R}))`, (m) => ({ op: "gems", n: m[1] === "a" ? 1 : n(m[1]), who: m[2] === "itself" ? "self" : "team", other: /other/.test(m[2]), race: RACES[m[3]] ?? "", emits: "spell" })],
  ["handCopy", `If this minion is in your hand, summon a copy of it( with double stats)?`, (m) => ({ op: "handCopy", x: m[1] ? 2 : 1, hand: true })],
  ["buffTeam", `Give your (other )?(${R}) \\+${A}(?:/\\+${A}| (Attack|Health))?(?: and (${K}))?`, (m) => ({ op: "buff", who: "team", other: !!m[1], race: RACES[m[2]], ...stat(m, 3), ...(m[6] && { kw: KW[m[6]] }) })],
  ["raceAura", `Your (${R}) have \\+${A}(?:/\\+${A}| (Attack|Health))?(?: this game)?`, (m) => ({ op: "aura", race: RACES[m[1]], ...stat(m, 2) })],
  ["buffOne", `Give (?:a|another)(?: (different))? friendly (${R}) \\+${A}(?:/\\+${A}| (Attack|Health))?(?: and (${K}))?`, (m) => ({ op: "buff", who: "random", other: true, race: RACES[m[2]], ...stat(m, 3), ...(m[6] && { kw: KW[m[6]] }) })],
  ["giveKeyword", `Give a different friendly (${R}) (${K})`, (m) => ({ op: "buff", who: "random", other: true, lacks: true, race: RACES[m[1]], atk: 0, hp: 0, kw: KW[m[2]] })],
  ["buffSelf", `[Gg]ain \\+${A}(?:/\\+${A}| (Attack|Health))(?: and (${K}))?(?: permanently)?`, (m) => ({ op: "buff", who: "self", ...stat(m, 1), ...(m[4] && { kw: KW[m[4]] }) })],
  ["leftKeywords", `Give your left-most minion Windfury, Divine Shield, and Taunt`, () => ({ op: "leftKeywords", kw: ["wf", "ds", "taunt"] })],
  ["aoe", `Deal ${A} damage to all other minions`, (m) => ({ op: "aoe", n: n(m[1]) })],
  ["snipe", `Deal (?:damage equal to this minion's Attack|this minion's Attack) to the highest-Health enemy minion(, twice)?`, (m) => ({ op: "snipe", times: m[1] ? 2 : 1 })],
  ["revenge", `Destroy the minion that killed this`, () => ({ op: "revenge" })],
  ["triggerLeft", `Trigger your left-most Deathrattle( twice)? \\(except this minion's\\)`, (m) => ({ op: "triggerLeft", times: m[1] ? 2 : 1 })],
  ["targetAttack", `Gain the target's Attack`, () => ({ op: "targetAttack" })],
  ["stripTarget", `Remove Taunt, Reborn, and Resilient from the target`, () => ({ op: "strip", kw: ["taunt", "reborn", "resil"] })],
  // Things that pay off back in the tavern. They change nothing about this fight.
  ["later", `(?:Get|Discover) .+`, () => ({ op: "later", emits: "card" })],
  ["later", `(?:Your|After the Tavern is Refreshed this game, give) (?:Blood Gems|Tavern spells|a random minion in it) ?(?:give an extra|\\+).+`, () => null],
  ["later", `(?:Add a Fodder|Reduce the [Cc]ost|You and your teammate|Your teammate|Increase your|Give minions in the Tavern|Minions in your).+`, () => null],
];
function stat(m, i) {
  const x = n(m[i]);
  if (m[i + 1] !== undefined) return { atk: x, hp: n(m[i + 1]) };
  return m[i + 2] === "Health" ? { atk: 0, hp: x } : { atk: x, hp: 0 };
}
const actions = ACTIONS.map(([name, p, f]) => [name, new RegExp(`^${p}$`), f]);

/** Always-on abilities. */
const PASSIVES = [
  ["cleave", /^Also damages the enemies next to whomever this attacks$/, () => ({ on: "static", op: "cleave" })],
  ["extraDeathrattle", /^Your Deathrattles trigger (?:an extra time|(two|three) extra times)$/, (m) => ({ on: "static", op: "drExtra", n: m[1] ? num(m[1]) : 1 })],
  ["summonMultiply", new RegExp(`^After you summon a (${R}) in combat, (double|triple) its (Attack|stats)$`), (m) => ({ on: "summoned", race: RACES[m[1]], op: "multiply", x: m[2] === "double" ? 2 : 3, hp: m[3] === "stats" })],
  ["summonBuff", new RegExp(`^(?:After|Whenever) you summon an? (${R}), give it \\+${A}(?:/\\+${A}| (Attack|Health))?$`), (m) => ({ on: "summoned", race: RACES[m[1]], op: "buffIt", ...stat(m, 2) })],
  ["summonSelf", new RegExp(`^Whenever you summon an? (${R})(?: during combat)?, gain \\+${A}(?:/\\+${A}| (Attack|Health))?(?: and (Divine Shield))?$`), (m) => ({ on: "summoned", race: RACES[m[1]], op: "buff", who: "self", ...stat(m, 2), ...(m[5] && { kw: "ds" }) })],
  ["deathrattleDied", new RegExp(`^Whenever a friendly Deathrattle minion dies, your (${R}) have \\+${A} Attack this game$`), (m) => ({ on: "drDied", op: "aura", race: RACES[m[1]], atk: n(m[2]), hp: 0 })],
  ["excess", /^After this attacks and kills a minion, deal excess damage to (an adjacent enemy|both adjacent enemies)$/, (m) => ({ on: "static", op: "excess", both: m[1][0] === "b" })],
  ["shieldLost", new RegExp(`^After a friendly minion loses Divine Shield, give your (${R}) \\+${A}/\\+${A}$`), (m) => ({ on: "shieldLost", op: "buff", who: "team", race: RACES[m[1]], atk: n(m[2]), hp: n(m[3]) })],
  ["perDeath", new RegExp(`^Has \\+${A} Attack for each friendly minion that died this combat$`), (m) => ({ on: "ally died", op: "buff", who: "self", atk: n(m[1]), hp: 0 })],
];

/** Happens in the tavern, or only answers to something that happens in the tavern. `listens` = what could wake it mid-fight. */
const TAVERN = [
  [/^(?:When|After) (?:you|your team|your teammate) (?:sells?|buys?|plays?|spends?|discovers?|Discovers?|refresh|Magnetizes?|Magnetize|discards?|Pass(?:es)?)\b/, "discard"],
  [/^When you (?:buy|play|cast|sell)/],
  [/^(?:Whenever|After) you (?:play|buy|Magnetize|discard|spend|sell|Discover)\b/],
  [/^At the (?:start|end) of (?:your|each|every)/],
  [/^Your end of turn effects/], [/^Your Battlecries trigger/, "battlecry"], [/^After you trigger a Battlecry/, "battlecry"],
  [/^(?:Whenever|After) you cast\b/, "spell"], [/^(?:Whenever|After) a (?:spell|Blood Gem) is (?:cast|played) on/, "spell"],
  [/^Whenever a friendly minion gains a Bonus Keyword/, "keyword"],
  [/^Whenever a card is added to your hand/, "card"],
  [/^(?:Whenever|After) your hero takes damage/], [/^Your (?:Tavern spells|Blood Gems|Bounties|spells)\b/, "spell"],
  [/^While this is in your hand/], [/^(?:This costs|Two Refreshes|One Pass|The first time|If you lost)/],
  [/^Has \+.+ for each (?:other Ancestral|damage your hero|time your team|of your team's|Tavern spell)/, "count"],
  [/^After (?:the first time )?this is (?:sold|Passed)/], [/^\{\d\} Refreshes/],
  [/^This minion is always Golden/], [/^Can Magnetize/], [/^This permanently keeps/], [/^Adjacent Dragons permanently keep/],
  [/^(?:Improve|Improves|If you already have one|Refresh|Repeat|If it)/],
  [/^After a friendly minion loses Divine Shield, your Tavern spells/],
];
const FIGHTY = /start of combat|deathrattle|rally|avenge|combat|attack|dies|died|die\b|summon|destroy|trigger|deal|damage|lose|kill|reborn|divine shield|awaken/i;

const HEADS = /(Battlecry|Deathrattle|Start of Combat|Rally|Avenge \([^)]*\)|Mission|Activate ?\([^)]*\)|Spellcraft|Passive|Choose One)((?:, (?:and )?| and )(Battlecry|Deathrattle|Start of Combat|Rally))*((?:, (?:and )?| and )(Battlecry|Deathrattle|Start of Combat|Rally))?(?:: | - )/;

export function compileCard(card, ctx) {
  const out = { fx: [], t: [] };
  let text = (card.text ?? "").replace(/\s+/g, " ").replace(/(\w)- (?=[A-Z])/g, "$1-").trim();
  if (!text) return out;
  // The game hangs hidden counters on the player. They track things; they do not fight.
  if (card.type === "enchantment" && /[\[(]DNT[\])]/.test(card.name + text)) return out;
  const bad = (why) => { out.unknown ??= why; };
  // Notes in brackets. Any that limit how often something happens are kept, so they fail to match and stay honest.
  text = text.replace(/\((?:Improved by[^)]*!?|\{\d\}(?: Gold)? left!|\{?\d\}? left!|wherever (?:they|this) (?:are|is)|Done!|Unlocks[^)]*|Once per turn|Improves each turn!|Swaps[^)]*|\+\{\d\} if triggered outside combat!)\.?\)/g, "").replace(/,? wherever they are\.?/g, ".").replace(/\s+/g, " ").replace(/ \./g, ".").replace(/\.\./g, ".").trim();
  const kws = new RegExp(`^(?:${K}|Magnetic)(?:, | and |\\. ?| (?=[A-Z])|$)`);
  while (kws.test(text)) text = text.replace(kws, "");
  // Cut into "Head: body" pieces and plain sentences.
  const parts = [];
  let rest = text, m;
  while ((m = HEADS.exec(rest))) {
    if (m.index) parts.push(["", rest.slice(0, m.index)]);
    rest = rest.slice(m.index + m[0].length);
    const next = HEADS.exec(rest);
    parts.push([m[0], next ? rest.slice(0, next.index) : rest]);
    rest = next ? rest.slice(next.index) : "";
  }
  if (rest) parts.push(["", rest]);
  for (const [head, body] of parts) {
    const ss = sentences(body);
    if (!head) { passive(ss); continue; }
    if (/^Mission/.test(head)) { if (!/\b(?:get|gain|Discover|increase)\b/.test(body) || /friendly minions die|, your \w+ have/.test(body)) bad("mission"); else if (/permanently/.test(body) && /gain Divine Shield/.test(body)) out.listens = add(out.listens, "attack"); continue; }
    const trig = [];
    if (/Deathrattle/.test(head)) trig.push({ on: "dr" });
    if (/Start of Combat/.test(head)) trig.push({ on: "soc" });
    if (/Rally/.test(head)) trig.push({ on: "rally" });
    const av = /Avenge \(([^)]*)\)/.exec(head);
    if (av) trig.push({ on: "avenge", every: n(av[1]) });
    if (!trig.length) continue; // Battlecry, Activate, Spellcraft, Choose One, Passive: tavern only.
    for (const s of ss) {
      const hit = action(s);
      if (!hit) { bad(s); continue; }
      out.t.push(hit[0]);
      if (hit[1]) for (const t of trig) out.fx.push({ ...t, ...hit[1] });
    }
  }
  if (!out.t.length) delete out.t;
  return out;

  function passive(ss) {
    for (const s of ss) {
      if (/^(?:Improves? (?:this|permanently)|This|Then)\b.*/.test(s) && !FIGHTY.test(s)) continue;
      const p = PASSIVES.find(([, re]) => re.test(s));
      if (p) { out.t.push(p[0]); out.fx.push(p[2](p[1].exec(s))); continue; }
      const t = TAVERN.find(([re]) => re.test(s));
      if (t) { if (t[1]) out.listens = add(out.listens, t[1]); continue; }
      // Hero powers, quests and trinkets are mostly buttons: harmless unless they talk about fighting.
      if (card.type !== "minion" && !FIGHTY.test(s)) continue;
      if (/^\+?(?:\+\{\d\}|\+\d+)/.test(s) && card.type === "enchantment") continue;
      if (card.type === "enchantment" && new RegExp(`^(?:${K}|Increased stats|Stats set|Taunt removed|Gained Attack|Will gain|This is Golden)`).test(s)) continue;
      if (card.type !== "minion" && /^(?:Discover|Choose|Get|Give|Refresh|Remove|Once per turn|Twice per turn|Skip|Sell|Swap|Steal|Start the game|You only|Trigger a friendly minion's Battlecry)/.test(s) && !/combat/i.test(s)) continue;
      bad(s);
    }
  }
  function action(s) {
    for (const [name, re, f] of actions) { const q = re.exec(s); if (q) { const r = f(q, { token: (nm, a, h) => ctx.token(card, nm, a, h) }); if (r === undefined) return null; return [name, r]; } }
    return null;
  }
}
const add = (l, x) => [...new Set([...(l ?? []), x])];
const sentences = (b) => b.split(/(?<=[^\s.])\.(?:\s+|$)/).map((s) => s.trim().replace(/[!.]$/, "")).filter(Boolean);

/** Finds the token a card summons: same name, preferring ids that start with the card's own. */
export function tokenFinder(cards) {
  const by = new Map();
  for (const c of Object.values(cards)) if (c.type === "minion") (by.get(c.name) ?? by.set(c.name, []).get(c.name)).push(c);
  const one = (s) => [s, s.replace(/ies$/, "y"), s.replace(/s$/, ""), s.replace(/ves$/, "f")];
  return (card, name, atk, hp) => {
    const own = card.id.replace(/_G.*$|t\d*$/, "");
    for (const nm of one(name)) {
      const l = (by.get(nm) ?? []).filter((c) => atk[0] === "{" || (c.atk === +atk && c.hp === +hp));
      if (l.length) return l.find((c) => c.id.startsWith(own) && !!c.golden === !!card.golden) ?? l.find((c) => c.id.startsWith(own)) ?? l.find((c) => !c.golden) ?? l[0];
    }
    // Tokens shared by a whole tribe carry a longer name on the card itself.
    const tail = [...by].filter(([k]) => one(name).some((o) => k.endsWith(" " + o))).flatMap(([, l]) => l).filter((c) => !c.golden && !c.pool && c.atk === +atk && c.hp === +hp && /t\d*$/.test(c.id));
    if (tail.length === 1) return tail[0];
    // Same card family, but named differently on the card than on the token (Sewer Rat's "Turtle" is called Half-Shell).
    const fam = Object.values(cards).filter((c) => c.type === "minion" && c.id !== card.id && c.id.startsWith(own) && /t\d*$/.test(c.id) && c.atk === +atk && c.hp === +hp);
    return fam.length === 1 ? fam[0] : undefined;
  };
}

export function compileAll(cards) {
  const find = tokenFinder(cards), fx = {}, nick = new Map();
  // "a 2/3 Turtle" is really a card called Half-Shell. Once one card tells us that, every card can use it.
  const key = (nm, a, h) => `${nm.replace(/s$/, "")} ${a}/${h}`;
  const token = (c, nm, a, h) => { const t = find(c, nm, a, h); if (t && a[0] !== "{") { const k = key(nm, a, h); if (!nick.has(k) || !t.golden) nick.set(k, t); } return t ?? nick.get(key(nm, a, h)); };
  for (const c of Object.values(cards)) if (c.type === "minion" && /ummon/.test(c.text ?? "")) compileCard(c, { token });
  for (const c of Object.values(cards)) {
    if (!["minion", "heropower", "trinket", "quest", "enchantment", "spell"].includes(c.type)) continue;
    const r = compileCard(c, { token });
    if (r.fx.length || r.unknown || r.listens) { if (!r.fx.length) delete r.fx; fx[c.id] = r; }
  }
  return fx;
}
