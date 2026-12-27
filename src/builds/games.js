/**
 * The game log: every Battlegrounds match on this PC, won or lost, grouped by the evening it was played in.
 * It stays on this PC. Only wins and purchases can be shared, each only by share.js after its own yes.
 * { id, at, hero, place, duos, ended, from, turn, tier, record: [won, tied, lost], b: [[card, attack, health, golden]], buys: [[turn, card]] }
 */
import { createHash } from "node:crypto";
import path from "node:path";
import { readJson, writeJson } from "../app/disk.js";
import { nameOf, tribeOf } from "./comps.js";

const MAX = 1000, GAP = 3 * 3600e3; // this long without a game starts a new session

/** What the recorder saw of one match, as a line in the log. Null when it never got to a fight, or was another mode. */
export function entry({ turns, results, seed, buys }, { place = null, hero, type, ended = false }) {
  const last = turns.at(-1);
  if (!last || (type && !/BATTLEGROUNDS/.test(type))) return null;
  const n = (r) => results.filter((x) => x === r).length, duos = /DUO/.test(type ?? "");
  const id = createHash("sha256").update(seed ? `game:${seed}` : JSON.stringify(turns.slice(0, 2))).digest("hex").slice(0, 16);
  return { id, hero: hero || turns[0].hero, place: duos ? null : place, duos, ended, from: turns[0].t, turn: last.t, tier: last.tier, record: [n("win"), n("tie"), n("loss")], b: last.b, ...(buys?.length && { buys }) };
}

export class Games {
  constructor(dir) { this.file = path.join(dir, "games.json"); const l = readJson(this.file).games; this.list = Array.isArray(l) ? l.filter((g) => g?.id && g.at && Array.isArray(g.b) && Array.isArray(g.record)) : []; }
  /** The same match can be seen twice: live and in the old log, or cut in two by a restart of Hearthstone. The fuller view stays. */
  add(g, at = Date.now()) {
    if (!g) return false;
    const old = this.list.find((x) => x.id === g.id), full = (x) => (x.ended ? 1000 : 0) + x.turn;
    // A match written down before purchases were kept: they are added to what is there.
    if (old && !old.buys && g.buys && old.from === g.from && full(old) === full(g)) { old.buys = g.buys; writeJson(this.file, { games: this.list }); return true; }
    if (old && full(old) >= full(g)) return false;
    // Cut in two: the fights before the restart still count.
    if (old && g.from > old.turn) g = { ...g, from: old.from, record: g.record.map((n, i) => n + old.record[i]), buys: [...(old.buys ?? []), ...(g.buys ?? [])] };
    this.list = [{ ...g, at: old?.ended ? old.at : at }, ...this.list.filter((x) => x !== old)].sort((a, b) => b.at - a.at).slice(0, MAX);
    writeJson(this.file, { games: this.list });
    return true;
  }
}

/** Newest session first, each with its totals. Names instead of card ids, for the window. */
export function sessions(list, pack, now = Date.now()) {
  const out = [], name = (id) => pack.cards[id]?.name ?? "Unknown card";
  for (const g of list) {
    const s = out.at(-1);
    if (s && s.from - g.at < GAP) { s.games.push(g); s.from = g.at; } else out.push({ at: g.at, from: g.at, games: [g] });
  }
  return out.map((s, i) => {
    const l = s.games.filter((g) => g.place), n = l.length;
    return { at: s.at, current: i === 0 && now - s.at < GAP, count: s.games.length, placed: n, avg: n ? l.reduce((a, g) => a + g.place, 0) / n : null, top4: l.filter((g) => g.place <= 4).length, first: l.filter((g) => g.place === 1).length,
      games: s.games.map((g) => ({ id: g.id, at: g.at, hero: pack.cards[g.hero]?.name ?? "Unknown hero", place: g.place, duos: g.duos, ended: g.ended, turn: g.turn, tier: g.tier, record: g.record, build: g.b.length ? nameOf(tribeOf(g.b.map((m) => m[0]), pack)) : null, board: g.b.map(([c, atk, hp, gold]) => ({ name: name(c), atk, hp: Math.max(0, hp), gold: !!gold })) })) };
  });
}
