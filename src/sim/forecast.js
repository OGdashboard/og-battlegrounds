/**
 * The next fight, before it starts. Nobody can see the opponent's current board, so this is a forecast:
 * half from real boards recorded at this turn, half from the last board you saw them play, grown for the turns since.
 * Tested on games it had not seen, that mix beat either half alone.
 */
import { judge } from "./judge.js";

const size = (s) => s.minions.reduce((t, m) => t + m.atk + m.hp, 0);
const median = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
const KEEP = ["id", "card", "atk", "hp", "DIVINE_SHIELD", "TAUNT", "REBORN", "POISONOUS", "VENOMOUS", "WINDFURY", "MEGA_WINDFURY", "STEALTH", "KEYWORD_RESILIENT", "TAG_SCRIPT_DATA_NUM_1", "TAG_SCRIPT_DATA_NUM_2"];

/** Opponent boards from recorded fights, by turn. Ships in the pack, so more recorded games mean better forecasts. */
export function typicalBoards(fights) {
  const out = {};
  for (const f of fights) if (f.sides[1].minions.length && !/DUO/.test(f.type ?? "")) (out[f.turn] ??= []).push({ g: f.g, minions: f.sides[1].minions.map((m) => Object.fromEntries(KEEP.filter((k) => m[k] !== undefined).map((k) => [k, m[k]]))) });
  return out;
}
const near = (pack, turn, want, skip) => {
  const all = pack.typical ?? {}, last = Math.max(0, ...Object.keys(all).map(Number)), t = Math.min(turn, last);
  for (let w = 0; w <= 3; w++) { const l = []; for (let k = t - w; k <= t + w; k++) for (const b of all[k] ?? []) if (skip === undefined || b.g !== skip) l.push(b); if (l.length >= want) return l; }
  return [];
};
const grow = (s, f) => ({ ...s, minions: s.minions.map((m) => ({ ...m, atk: Math.max(1, Math.round(m.atk * f)), hp: Math.max(1, Math.round(m.hp * f)) })) });

/** `t` comes from LiveWatcher's tavern event. Null when there is nothing honest to say. */
export function forecast(t, pack, { n = 1500, skip, ms, seed = 0 } = {}) {
  if (/DUO/.test(t.type ?? "")) return null;
  const [me, foe] = t.sides, now = near(pack, t.turn, 12, skip), groups = [];
  if (now.length) groups.push(now.slice(0, 40));
  if (t.from) {
    const a = near(pack, t.turn, 8, skip), b = near(pack, t.from, 8, skip), f = a.length && b.length ? Math.max(1, median(a.map(size)) / Math.max(1, median(b.map(size)))) : 1;
    groups.push([0.45, 0.7, 1, 1.4, 2.2].map((k) => grow(foe, Math.max(1, f * k))));
  }
  if (!groups.length) return null;
  const out = { win: 0, tie: 0, loss: 0, kill: 0, die: 0, dealt: 0, taken: 0 };
  for (const l of groups) for (const [i, s] of l.entries()) {
    const j = judge({ type: t.type, cap: t.cap, sides: [me, { ...s, life: foe.life, tier: foe.tier, ghost: foe.ghost }] }, pack, { n: Math.ceil(n / groups.length / l.length), seed: seed * 1009 + i + 1, ms: ms && ms / groups.length / l.length });
    for (const k in out) out[k] += j[k] / l.length / groups.length;
    out.canKill = j.canKill; out.canDie = j.canDie; out.ghost = j.ghost;
  }
  return { ...out, estimate: true, forecast: true, from: t.from ?? null, turn: t.turn, because: [] };
}
