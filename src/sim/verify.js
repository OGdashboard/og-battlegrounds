/**
 * Decides which effect templates have earned trust, using real recorded fights.
 *  - Seen directly: the log shows what the card did. It must match what we say it does, every time.
 *  - Seen by result: for effects the log does not spell out, fights where it is the only open question
 *    must keep coming out the way we said they could.
 * One clear contradiction is enough to lose trust.
 */
import { judge, doubts } from "./judge.js";

const KEY = { DEATHRATTLE: "dr", BACON_RALLY: "rally", AVENGE: "avenge", TRIGGER_VISUAL: "other" };
const val = (x, l) => (typeof x === "string" ? l[+x[1]] : x);

export function evidence(fights, pack) {
  const ev = {};
  const note = (t, good, what) => { const e = (ev[t] ??= { seen: 0, agree: 0, against: [] }); e.seen++; if (good) e.agree++; else if (e.against.length < 5) e.against.push(what); };
  for (const f of fights) for (const b of f.trace ?? []) {
    const fx = pack.fx[b.src], on = KEY[b.key];
    if (!fx?.fx || fx.unknown || !on) continue;
    const mine = fx.fx.filter((x) => (on === "other" ? ["soc", "drDied", "summoned", "shieldLost", "ally died"].includes(x.on) : x.on === on));
    // Only judge cards doing exactly one thing on this trigger, with nothing stuck onto them.
    if (mine.length !== 1 || f.sides.some((s) => s.minions.some((m) => m.card === b.src && m.ench?.some((e) => pack.fx[e])))) continue;
    const x = mine[0], tpl = (fx.t ?? []).length === 1 ? fx.t[0] : fx.t?.find((t) => (on === "other" ? ON_TEMPLATE[x.on] : TEMPLATE_OF[x.op])?.includes(t));
    if (!tpl) continue;
    const where = `${b.src} in ${f.id}`, buffs = Object.values(b.buff ?? {});
    if (x.op === "summon") { if (b.sum.length) note(tpl, b.sum.length <= x.n && b.sum.every((s) => s[0] === x.card), where); }
    else if (x.op === "leftKeywords") { if (b.shield) note(tpl, b.shield.length === 1 && b.shield[0] === f.sides.find((s) => s.pid === b.ctrl)?.minions[0]?.id, where); }
    else if (x.op === "later") note(tpl, !b.sum.length && !buffs.length, where);
    else if (x.op === "buff" || x.op === "aura") { if (buffs.length) { const A = val(x.atk, b.n), H = val(x.hp, b.n); note(tpl, buffs.every((d) => d[0] === A && d[1] === H), where); } else if (x.kw === "reborn" && b.reborn) note(tpl, b.reborn.length === 1, where); }
    else if (x.op === "gems" && buffs.length) {
      const g = f.sides.find((s) => s.pid === b.ctrl)?.auras?.find((a) => a.card === "BG26_159pe"), k = val(x.n, b.n);
      note(tpl, buffs.every((d) => d[0] >= k * (1 + (g?.n1 ?? 0)) && d[1] >= k * (1 + (g?.n2 ?? 0)) && d[0] % k === 0 && d[1] % k === 0), where);
    }
  }
  return ev;
}
const ON_TEMPLATE = { drDied: ["deathrattleDied"], summoned: ["summonBuff", "summonSelf"], shieldLost: ["shieldLost"], "ally died": ["perDeath"], soc: ["buffTeam", "buffOne", "leftKeywords"] };
const TEMPLATE_OF = { summon: ["summon"], buff: ["buffTeam", "buffOne", "giveKeyword"], aura: ["raceAura"], later: ["later"], gems: ["gems"] };

export function verify(fights, pack) {
  const all = new Set(Object.values(pack.fx).flatMap((f) => f.t ?? [])), out = {};
  const ev = evidence(fights, pack);
  for (const t of all) { const e = ev[t]; out[t] = { ok: !!e && e.seen >= 3 && e.agree === e.seen, how: "seen", seen: e?.seen ?? 0, agree: e?.agree ?? 0, ...(e?.against.length && { against: e.against }) }; }
  // By result, one open question at a time, until nothing new is learned.
  for (let again = true; again; ) {
    again = false;
    for (const t of all) {
      if (out[t].ok || out[t].agree < out[t].seen) continue;
      const trial = { ...pack, verified: { ...out, [t]: { ok: true } } }, now = { ...pack, verified: out };
      const fs = fights.filter((f) => f.sides.some((s) => s.minions.some((m) => pack.fx[m.card]?.t?.includes(t)) || s.extras?.some((e) => pack.fx[e.card]?.t?.includes(t)) || s.hand?.some((h) => pack.fx[h.card]?.t?.includes(t))) && !doubts(f, trial).length && doubts(f, now).length);
      const p = fs.map((f) => judge(f, trial, { n: 1000 })[f.result]);
      const bad = p.filter((x) => x < 0.02).length;
      if (p.length) out[t] = { ok: p.length >= 3 && !bad, how: "result", seen: p.length, agree: p.length - bad };
      if (out[t].ok) again = true;
    }
  }
  return out;
}

/** How the odds did against what really happened. `sure` = fights shown without the estimate label. */
export function scoreboard(fights, pack, n = 2000) {
  const z = () => ({ n: 0, called: 0, brier: 0, missed: [] }), out = { sure: z(), estimate: z() };
  for (const f of fights) {
    const j = judge(f, pack, { n }), s = j.estimate ? out.estimate : out.sure;
    s.n++;
    for (const k of ["win", "tie", "loss"]) s.brier += (j[k] - (f.result === k ? 1 : 0)) ** 2;
    if (["win", "tie", "loss"].sort((a, b) => j[b] - j[a])[0] === f.result) s.called++;
    if (j[f.result] < 0.02) s.missed.push(f.id);
  }
  for (const s of Object.values(out)) s.brier = s.n ? +(s.brier / s.n).toFixed(3) : null;
  return out;
}
