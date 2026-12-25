/** Turns a fight into odds, and says honestly whether those odds can be trusted. */
import { prepare, simulate } from "./engine.js";

/** Hidden counters whose size the log does give: which tribe they lift, and in which numbers. */
const COUNTERS = { BG25_011pe: "Undead", BG34_Giant_362pe: "Beast" };
const GEM = "BG26_159pe";

/** Every card in this fight that we cannot vouch for, with the reason. Empty = odds can be shown as they are. */
export function doubts(fight, pack) {
  const out = new Map(), add = (id, why) => { const c = pack.cards[id]; const name = c?.name || "a card that is new to us"; if (!out.has(name)) out.set(name, { id, name, why }); };
  const ok = (t) => pack.verified?.[t]?.ok;
  const listen = new Map(), emit = new Set();
  const look = (id, side, isAura) => {
    if (!id || id === "?") return;
    if (!pack.cards[id]) return add(id, "new");
    const f = pack.fx[id];
    if (!f) return;
    if (f.unknown) return add(id, "not worked out yet");
    for (const t of f.t ?? []) if (!ok(t)) return add(id, "not yet confirmed in a real fight");
    if (isAura) return;
    for (const l of f.listens ?? []) listen.set(l + side, id);
    for (const x of f.fx ?? []) { if (x.emits) emit.add(x.emits + side); if (x.kw) emit.add("keyword" + side); if (["buff", "aura", "buffIt", "multiply"].includes(x.op)) emit.add("attack" + side); if (x.op === "summon") look(x.card, side); }
  };
  fight.sides.forEach((s, i) => {
    for (const m of s.minions) { look(m.card, i); for (const e of m.ench ?? []) look(e, i); }
    for (const e of s.extras ?? []) look(e.card, i);
    for (const e of s.auras ?? []) look(e.card, i, true);
    for (const h of s.hand ?? []) if (h.atk !== undefined && (pack.fx[h.card]?.fx?.some((f) => f.hand))) look(h.card, i);
    // Any other standing bonus also lands on minions summoned mid-fight, by an amount we cannot read.
    const grows = s.minions.some((m) => pack.fx[m.card]?.fx?.some((f) => f.op === "summon") || m.REBORN);
    if (grows) for (const e of s.auras ?? []) if (!COUNTERS[e.card] && /increased stats for the rest|^give (?:attack|health) to/i.test(pack.cards[e.card]?.text ?? "")) add(e.card, "size not in the log");
    if (/DUO/.test(fight.type ?? "")) add("duos", "two-player fights are not worked out");
    // Every Ancestral Automaton grows by how many came before, so new ones mid-fight have a size we do not track yet.
    if (s.minions.some((m) => pack.fx[m.card]?.fx?.some((f) => /^BG_TTN_401/.test(f.card ?? "")))) add("BG_TTN_401", "grows as it is summoned");
    if ((s.secrets ?? []).includes("BG_OldGod") && s.minions.filter((m) => pack.cards[m.card]?.races?.includes("Aberration")).length) add("BG_OldGod", "Deity");
  });
  for (const [k, id] of listen) if (emit.has(k)) add(id, "can wake up mid-fight");
  // The game was patched after this card data was made: any card may have changed.
  if (fight.ahead) out.set("patch", { id: "patch", name: "This new patch", why: "card data is on its way" });
  return [...out.values()];
}

export function judge(fight, pack, opt = {}) {
  const d = doubts(fight, pack);
  for (const x of fight.carry ?? []) if (!d.some((y) => y.name === x.name)) d.push(x);
  const heroFx = fight.sides.map((s) => (s.extras ?? []).flatMap((e) => (pack.fx[e.card]?.fx ?? []).map((f) => ({ ...f, live: [e.n1 ?? 0, e.n2 ?? 0, 0, 0] }))));
  const odds = simulate(prepare(fight.sides[0], pack), prepare(fight.sides[1], pack), pack, {
    ...opt, heroFx, cap: fight.cap, resume: fight.resume,
    heroes: fight.sides.map((s) => ({ life: s.life ?? null, tier: s.tier ?? 1 })),
    hands: fight.sides.map((s) => prepare((s.hand ?? []).filter((h) => h.atk !== undefined && pack.fx[h.card]?.fx?.some((f) => f.hand)), pack)),
    gems: fight.sides.map((s) => { const g = s.auras?.find((a) => a.card === GEM); return [1 + (g?.n1 ?? 0), 1 + (g?.n2 ?? 0)]; }),
    auras: fight.sides.map((s) => Object.fromEntries((s.auras ?? []).filter((a) => COUNTERS[a.card]).map((a) => [COUNTERS[a.card], [a.n1, a.n2]]))),
  });
  // "Can't happen" is a fact, not an estimate: the damage limit is below what the hero has left.
  const can = (i) => fight.sides[i].life != null && fight.sides[i].life > 0 && (fight.cap == null || fight.cap >= fight.sides[i].life);
  return { ...odds, canKill: can(1), canDie: can(0), ghost: !!fight.sides[1].ghost, estimate: d.length > 0, because: d };
}

/** To the tenth of a percent, as worked out. */
const pct = (x) => (x > 0 && x < 0.0005 ? "<0.1%" : x < 1 && x >= 0.9995 ? ">99.9%" : (x * 100).toFixed(1) + "%");
/** An estimate shows its real number too, but never claims that something is certain. The note next to it says what it rests on. */
const soft = (x) => (x < 0.0005 ? "<0.1%" : x >= 0.9995 ? ">99.9%" : pct(x));
/** Adds another batch of played-out fights to an answer, so its numbers settle. */
export function blend(a, b) {
  const n = a.runs ?? a.n ?? 1, m = b.n ?? 1, out = { ...b, runs: n + m };
  for (const k of ["win", "tie", "loss", "kill", "die"]) out[k] = (a[k] * n + b[k] * m) / (n + m);
  for (const [k, w] of [["dealt", "win"], ["taken", "loss"]]) { const t = a[w] * n + b[w] * m; out[k] = t ? (a[k] * a[w] * n + b[k] * b[w] * m) / t : 0; }
  return out;
}
/** Everything the player reads, as short strings. `kill` is null against a player who is already out (a ghost board). */
export function words(j) {
  const f = j.estimate ? soft : pct;
  const names = (j.because ?? []).map((d) => d.name.replace(/ (?:Player )?Ench(?:ant)?(?:ment)? [\[(]DNT[\])]$/, "").replace("Secret Deity [DNT]", "Deity"));
  const list = names.slice(0, 2).join(", ") + (names.length > 2 ? ` and ${names.length - 2} more` : "");
  const note = j.forecast ? (j.from ? `Forecast. You last saw their board on turn ${j.from}` : `Forecast from typical turn ${j.turn} boards`) : j.estimate ? `Estimate. ${list} not fully worked out` : "";
  // "Can't happen" is a fact even in an estimate, so it stays a plain 0%.
  return { win: f(j.win), tie: f(j.tie), lose: f(j.loss), kill: j.ghost ? null : j.canKill ? f(j.kill) : "0%", die: j.canDie ? f(j.die) : "0%", dealt: j.dealt ? Math.round(j.dealt) : null, taken: j.taken ? Math.round(j.taken) : null, note };
}
/** The same on one line. */
export function label(j) {
  const w = words(j);
  return `${j.estimate ? "Estimate · " : ""}Win ${w.win} · Tie ${w.tie} · Lose ${w.lose}${w.note ? " · " + w.note.replace(/^Estimate\. /, "") : ""}`;
}
