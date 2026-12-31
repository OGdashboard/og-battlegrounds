/**
 * One finished match as a short record: your board every turn, what you played, and where you came. No names, no opponents.
 * { v, id, build, hero, place, turns: [{ t, tier, life, b: [[card, attack, health, golden]], p: [cards played] }], x: [trinkets and quests] }
 */
import { createHash } from "node:crypto";
import { entry } from "./games.js";
import { lookOf } from "./look.js";

export const LIMIT = 4; // top 4 counts as a win in Battlegrounds
/** A minion as it is kept: card, attack, health, golden, and its keywords (look.js). */
export const slim = (m) => [m.card, m.atk, m.hp, m.PREMIUM ? 1 : 0, lookOf(m)];
/** Without the keywords, as boards were kept before. A match's id is made from this, so it stays the same match. */
export const bare = (turns) => turns.map((q) => ({ ...q, b: q.b.map((m) => m.slice(0, 4)) }));
const CARD = /^[A-Za-z0-9_]{1,48}$/, whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

/** Collects a match from LiveWatcher's events. */
export class Recorder {
  constructor() { this.reset(); }
  reset() { this.turns = []; this.results = []; this.seed = this.type = undefined; this.played = new Map(); this.x = new Set(); this.foes = new Map(); this.buys = []; }
  play(card, turn) { if (!this.played.has(turn)) this.played.set(turn, []); this.played.get(turn).push(card); }
  buy(card, turn) { if (this.buys.length < 300) this.buys.push([turn, card]); }
  fight(f) {
    const [s, foe] = f.sides;
    this.seed ??= f.seed; this.type = f.type ?? this.type;
    if (this.turns.at(-1)?.t === f.turn) return;
    // Heroes and boards only. A ghost is nobody's last board.
    if (foe?.who && !foe.ghost) this.foes.set(foe.who, { who: foe.who, hero: foe.hero, t: f.turn, tier: foe.tier, b: foe.minions.map(slim) });
    for (const e of s.extras ?? []) if (/TRINKET|QUEST/.test(e.type)) this.x.add(e.card);
    this.turns.push({ t: f.turn, hero: s.hero, tier: s.tier, life: s.life ?? 0, b: s.minions.map(slim), p: (this.played.get(f.turn) ?? []).slice(0, 40) });
  }
  /** Any match, won or lost, as a line in the game log. Without `end` it was cut off before it was over. */
  game(end) { return entry({ ...this, foes: [...this.foes.values()], seed: end?.seed ?? this.seed }, { type: this.type, ...end, ended: !!end }); }
  /** The record, or null when the match was lost, left early, or not seen from its first turns. */
  done({ place, hero, seed, build, type }) {
    const { turns, x } = this;
    if (!place || place > LIMIT || /DUO/.test(type ?? "") || !(turns[0]?.t <= 2)) return null;
    const id = createHash("sha256").update(`${seed ?? JSON.stringify(bare(turns).map(({ hero: _, ...q }) => q))}:${hero}`).digest("hex").slice(0, 16);
    return cleanRun({ v: 1, id, build: String(build ?? ""), hero, place, turns, x: [...x] });
  }
}

/** Only the fields we know, only in sizes that can be real. Everything from another player's PC goes through here. */
export function cleanRun(r, cards) {
  const ok = (c) => typeof c === "string" && CARD.test(c) && (!cards || !!cards[c]);
  if (r?.v !== 1 || !/^[0-9a-f]{16}$/.test(r.id) || !/^\d{0,9}$/.test(r.build) || !ok(r.hero) || !whole(r.place, 1, LIMIT) || !Array.isArray(r.turns) || r.turns.length < 5 || r.turns.length > 40 || !Array.isArray(r.x) || r.x.length > 12) return null;
  const turns = [];
  for (const q of r.turns) {
    if (!whole(q?.t, 1, 60) || q.t <= (turns.at(-1)?.t ?? 0) || !whole(q.tier, 1, 7) || !whole(q.life, 0, 200) || !Array.isArray(q.b) || q.b.length > 7 || !Array.isArray(q.p) || q.p.length > 40) return null;
    if (!q.b.every((m) => Array.isArray(m) && ok(m[0]) && whole(m[1], 0, 1e9) && whole(m[2], -1e9, 1e9))) return null;
    turns.push({ t: q.t, tier: q.tier, life: q.life, b: q.b.map((m) => [m[0], m[1], m[2], m[3] ? 1 : 0]), p: q.p.filter(ok) });
  }
  if (!turns.at(-1).b.length) return null;
  return { v: 1, id: r.id, build: r.build, hero: r.hero, place: r.place, turns, x: r.x.filter(ok) };
}
