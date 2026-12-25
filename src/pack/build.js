/** Card data in, checked pack out. Also says in plain words what changed. */
import { parseCardDefs } from "./cards.js";
import { SCHEMA, checkShape } from "./format.js";
import { compileAll } from "../sim/compile.js";
import { scoreboard, verify } from "../sim/verify.js";
import { typicalBoards } from "../sim/forecast.js";
import { LOG } from "../log/patterns.js";

export function buildPack({ xml, fights, log = LOG, guides = [], overrides = {}, distrust = [], now = new Date() }) {
  const { build, cards } = parseCardDefs(xml);
  const fx = compileAll(cards);
  // A hand- or AI-written effect starts untrusted, under its own name. Real fights have to confirm it like any other.
  for (const [id, o] of Object.entries(overrides)) if (cards[id]) fx[id] = { fx: o.fx ?? [], t: [`card:${id}`], ...(o.listens && { listens: o.listens }) };
  for (const id of distrust) fx[id] = { unknown: "being checked after the patch" };
  const live = Object.values(cards).filter((c) => c.pool && c.type === "minion");
  const pack = {
    schema: SCHEMA, build, made: now.toISOString(), cards, fx,
    tiers: [...new Set(live.map((c) => c.tier))].sort((a, b) => a - b),
    tribes: [...new Set(live.flatMap((c) => c.races ?? []))].filter((r) => r !== "All").sort(),
    heroes: Object.values(cards).filter((c) => c.draft).map((c) => c.id),
    trinkets: Object.values(cards).filter((c) => c.trinket).map((c) => c.id),
    guides, log, typical: typicalBoards(fights),
  };
  pack.verified = verify(fights, pack);
  return pack;
}

/** Every gate a pack must pass before it may publish by itself. Empty list = safe. */
export function gates(pack, fights, prev) {
  const bad = [], add = (code, text, cards) => bad.push({ code, text, ...(cards && { cards }) });
  try { checkShape(pack); } catch (e) { add("shape", e.message); return bad; }
  const live = (p) => Object.values(p.cards).filter((c) => c.pool && c.type === "minion");
  const now = live(pack);
  if (now.length < 120) add("pool", `Only ${now.length} minions in the tavern; expected at least 120.`);
  if (now.some((c) => !c.name || !(c.tier >= 1 && c.tier <= 7))) add("cards", "Some minions have no name or tier.");
  if (pack.tribes.length < 8) add("tribes", `Only ${pack.tribes.length} tribes found.`);
  if (pack.heroes.length < 50) add("heroes", `Only ${pack.heroes.length} heroes found.`);
  if (prev) {
    const a = Object.keys(prev.cards).length, b = Object.keys(pack.cards).length;
    if (b < a * 0.85) add("shrunk", `The card list shrank from ${a} to ${b}.`);
    if (+pack.build < +prev.build) add("older", `Build ${pack.build} is older than ${prev.build}.`);
  }
  const s = scoreboard(fights, pack, 1000);
  if (s.sure.missed.length) add("replays", `${s.sure.missed.length} past fight(s) ended in a way we would have called nearly impossible.`, [...new Set(fights.filter((f) => s.sure.missed.includes(f.id)).flatMap((f) => f.sides.flatMap((x) => x.minions.map((m) => m.card))))].filter((id) => pack.fx[id]?.fx));
  if (s.sure.n >= 10 && s.sure.brier > 0.15) add("odds", `Odds shown as certain are off (score ${s.sure.brier}, must be 0.15 or less).`);
  bad.score = s;
  return bad;
}

/**
 * Builds, and if a gate fails tries the known repairs in order before giving up:
 *   1. stop trusting the exact card effects behind a failed replay (those fights become estimates)
 *   2. stop trusting every effect the patch changed
 */
export function buildWithRepair(input, prev) {
  const tried = [], go = (why, distrust) => {
    const pack = buildPack({ ...input, distrust }), bad = gates(pack, input.fights, prev);
    tried.push({ why, failed: bad.map((b) => b.text) });
    return { pack, bad };
  };
  let r = go("normal build", []);
  if (r.bad.length && r.bad.every((b) => b.cards)) r = go("stopped trusting the cards behind the failed fights", r.bad.flatMap((b) => b.cards));
  if (r.bad.length && r.bad.every((b) => ["replays", "odds"].includes(b.code)) && prev) {
    const d = diff(prev, r.pack);
    r = go("stopped trusting every card the patch changed", [...d.added, ...d.changed].map((c) => c.id));
  }
  return { ...r, ok: !r.bad.length, tried, repaired: !r.bad.length && tried.length > 1 };
}

export function diff(prev, pack) {
  const shown = (c) => c && (c.type === "minion" ? c.pool : c.type === "hero" ? c.draft : c.type === "spell" ? c.pool : c.trinket) && !c.golden && c.name;
  const out = { from: prev.build, to: pack.build, added: [], removed: [], changed: [] };
  for (const c of Object.values(pack.cards)) {
    const o = prev.cards[c.id];
    if (shown(c) && !shown(o)) out.added.push(row(c));
    else if (shown(c)) {
      const w = [];
      for (const [k, n] of [["atk", "Attack"], ["hp", "Health"], ["tier", "Tier"], ["cost", "Cost"], ["armor", "Armor"]]) if (c[k] !== o[k] && (c[k] !== undefined || o[k] !== undefined)) w.push(`${n} ${o[k] ?? 0} to ${c[k] ?? 0}`);
      if (fill(c) !== fill(o)) w.push("new text");
      if (w.length) out.changed.push({ ...row(c), what: w });
    }
  }
  for (const o of Object.values(prev.cards)) if (shown(o) && !shown(pack.cards[o.id])) out.removed.push(row(o));
  return out;
}
const fill = (c) => (c.text ?? "").replace(/\{(\d)\}/g, (_, i) => c.n?.[i] ?? "?");
const row = (c) => ({ id: c.id, name: c.name, type: c.trinket ? "trinket" : c.type });
