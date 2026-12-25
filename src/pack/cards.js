/** Reads HearthSim's CardDefs XML into the small card table a pack carries. No dependencies. */
const LANG = "enUS";
const RACE = { 14: "Murloc", 15: "Demon", 17: "Mech", 18: "Elemental", 20: "Beast", 23: "Pirate", 24: "Dragon", 26: "All", 43: "Quilboar", 92: "Naga", 11: "Undead", 126: "Aberration" };
const TYPE = { 3: "hero", 4: "minion", 5: "spell", 6: "enchantment", 10: "heropower", 40: "quest", 42: "spell", 44: "trinket" };
const KW = { DIVINE_SHIELD: "ds", TAUNT: "taunt", REBORN: "reborn", WINDFURY: "wf", POISONOUS: "poison", VENOMOUS: "venom", STEALTH: "stealth", MAGNETIC: "magnetic", DEATHRATTLE: "dr", BACON_RALLY: "rally", START_OF_COMBAT: "soc", AVENGE: "avenge", BATTLECRY: "bc", END_OF_TURN_TRIGGER: "eot" };
const SUBSET = /^BACON_SUBSET_(\w+)$/;
const un = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, "&");

/** Card text as a person reads it. `alt` is the second wording some cards switch to. */
export const plain = (t) => un(t ?? "").replace(/<[^>]*>/g, "").replace(/\[x\]/g, "").replace(/[_\u00a0\s]+/g, " ").trim();

export function parseCardDefs(xml) {
  const build = /<CardDefs build="(\d+)"/.exec(xml)?.[1];
  if (!build) throw new Error("card data has no build number");
  const cards = {}, byDbf = {};
  const reE = /<Entity ([^>]*)>([\s\S]*?)<\/Entity>/g;
  let m;
  while ((m = reE.exec(xml))) {
    const [, head, body] = m;
    const id = /CardID="([^"]+)"/.exec(head)?.[1], dbf = / ID="(\d+)"/.exec(head)?.[1];
    if (!id || !dbf) throw new Error("card data has an entry with no id");
    const t = {}, reT = /<Tag (?:cardID="[^"]*" )?enumID="(\d+)" name="([^"]*)" type="(\w+)"(?: value="([^"]*)")?[^>]*?(?:\/>|>([\s\S]*?)<\/Tag>)/g;
    let q;
    while ((q = reT.exec(body))) {
      const k = q[2] === "1" || q[2] === "100" ? q[1] : q[2];
      t[k] = q[3] === "LocString" ? new RegExp(`<${LANG}>([\\s\\S]*?)</${LANG}>`).exec(q[5] ?? "")?.[1] ?? "" : q[3] === "String" ? q[5] ?? "" : +q[4];
    }
    const type = TYPE[t.CARDTYPE] ?? "other";
    const c = { id, dbf: +dbf, name: un(t.CARDNAME ?? ""), type };
    // "@" either separates two wordings or stands for a live number, as in "(@ left!)".
    const text = plain(t.CARDTEXT).split(/@(?=[A-Z])|@$/);
    if (text[0]) c.text = text[0].replace(/@/g, "{0}").trim();
    if (text[1]) c.alt = text[1].trim();
    if (type === "minion" || type === "hero") { c.atk = t.ATK ?? 0; c.hp = t.HEALTH ?? 0; }
    if (t.TECH_LEVEL) c.tier = t.TECH_LEVEL;
    if (t.COST !== undefined && type !== "minion") c.cost = t.COST;
    if (t.ARMOR) c.armor = t.ARMOR;
    const races = new Set();
    if (RACE[t.CARDRACE]) races.add(RACE[t.CARDRACE]);
    for (const k of Object.keys(t)) { const s = SUBSET.exec(k); if (s) races.add(NAMES[s[1]] ?? title(s[1])); }
    if (races.size) c.races = [...races].sort();
    const kw = Object.keys(KW).filter((k) => t[k]).map((k) => KW[k]);
    if (kw.length) c.kw = kw;
    const n = [t.TAG_SCRIPT_DATA_NUM_1, t.TAG_SCRIPT_DATA_NUM_2, t.TAG_SCRIPT_DATA_NUM_3, t.TAG_SCRIPT_DATA_NUM_4];
    if (n.some((x) => x !== undefined)) c.n = n.map((x) => x ?? 0);
    if (t.IS_BACON_POOL_MINION || t.IS_BACON_POOL_SPELL) c.pool = 1;
    if (t.BACON_HERO_CAN_BE_DRAFTED) c.draft = 1;
    if (t.IS_BACON_DUOS_EXCLUSIVE) c.duos = 1;
    if (t.PREMIUM || t.BACON_TRIPLED_BASE_MINION_ID) c.golden = 1;
    if (t.BACON_TRIPLED_BASE_MINION_ID) c.base = t.BACON_TRIPLED_BASE_MINION_ID;
    if (t.BACON_TRINKET || type === "trinket") c.trinket = 1;
    if (t.HERO_POWER) c.power = t.HERO_POWER;
    if (t.BACON_SKIN) c.skin = 1;
    if (t.AVENGE) c.av = t.AVENGE;
    cards[id] = c;
    byDbf[c.dbf] = id;
  }
  const seen = (xml.match(/<Entity /g) ?? []).length;
  if (Object.keys(cards).length !== seen) throw new Error(`read ${Object.keys(cards).length} of ${seen} cards`);
  if (seen < 1000) throw new Error("card data looks cut short");
  return { build, cards, byDbf };
}
const title = (s) => s[0] + s.slice(1).toLowerCase();
const NAMES = { MECH: "Mech", ELEMENTALS: "Elemental", QUILLBOAR: "Quilboar" };
