/**
 * How heroes do: the average place of each one, counted from matches of players who chose to share them.
 * One match gives a place for all eight heroes, not only yours. A record is { v, id, build, h, in }:
 * h = the eight heroes, best place first; in = how many of them were still playing when you were out, so their order is not known yet.
 * Each of those counts as the middle of the places left. Leaving them out would make every hero look worse than it is.
 */
import { createHash } from "node:crypto";
import path from "node:path";
import { readJson, writeJson } from "../app/disk.js";
import { open } from "../pack/format.js";

/** Fewer games than this say more about luck than about the hero, so no average is shown. */
export const ENOUGH = 20;
const MAX = 500, CARD = /^[A-Za-z0-9_]{1,48}$/;
/** A skin plays like the hero it belongs to, and Queen Azshara stays herself once she has turned into the Naga Queen ("...t"). */
export const plain = (id) => String(id).replace(/_SKIN_\w+$/, "").replace(/t\d*$/, "");
/** Card id to the hero as the game offers it. Some skins carry an older number than their hero: those are matched by hero power. */
export function offered(pack) {
  if (memo?.pack === pack) return memo.of;
  const pool = new Set(pack.heroes), power = new Map(pack.heroes.map((id) => [pack.cards[id]?.power, id])), old = new Map();
  for (const c of Object.values(pack.cards)) if (c.type === "hero" && c.power && !pool.has(plain(c.id)) && power.has(c.power)) old.set(plain(c.id), power.get(c.power));
  const of = (id) => { const p = plain(id); return pool.has(p) ? p : old.get(p) ?? null; };
  memo = { pack, of };
  return of;
}
let memo;

/** The record of a finished match, or null when it was left early, was Duos, or the table is not whole. */
export function lobby(end) {
  if (!end?.place || !end.seed || end.type !== "GT_BATTLEGROUNDS" || end.table?.length !== 8) return null;
  const l = [...end.table].sort((a, b) => a.place - b.place), still = l.filter((r) => !r.out).length;
  if (l.some((r, i) => r.place !== i + 1) || l.slice(0, still).some((r) => r.out)) return null;
  // With one player left there is nothing open: that one has won.
  return cleanLobby({ v: 1, id: createHash("sha256").update(`game:${end.seed}`).digest("hex").slice(0, 16), build: String(end.build ?? ""), h: l.map((r) => plain(r.hero)), in: still > 1 ? still : 0 });
}
export function cleanLobby(r) {
  if (r?.v !== 1 || typeof r.id !== "string" || !/^[0-9a-f]{16}$/.test(r.id) || typeof r.build !== "string" || !/^\d{0,9}$/.test(r.build) || !Array.isArray(r.h) || r.h.length !== 8 || new Set(r.h).size !== 8) return null;
  if (!r.h.every((c) => typeof c === "string" && CARD.test(c)) || !Number.isInteger(r.in) || r.in < 0 || r.in > 7 || r.in === 1) return null;
  return { v: 1, id: r.id, build: r.build, h: [...r.h], in: r.in };
}

/** This PC's own matches waiting to be shared (share.js), each with the time it was played, which stays here. */
export class Lobbies {
  constructor(dir) { this.file = path.join(dir, "lobbies.json"); const f = readJson(this.file); this.list = (Array.isArray(f.list) ? f.list : []).map((r) => { const l = cleanLobby(r); return l && { ...l, at: Number(r.at) || 0 }; }).filter(Boolean); this.sent = Array.isArray(f.sent) ? f.sent : []; }
  save() { writeJson(this.file, { list: this.list, sent: this.sent }); }
  add(r, at = Date.now()) { if (!r || this.list.some((x) => x.id === r.id)) return false; this.list = [{ ...r, at }, ...this.list].slice(0, MAX); this.save(); return true; }
}

/** Everyone's averages, signed, new once a day: { hero: [games, average place, share of first places] }. */
export class HeroStats {
  constructor({ dir, base, keys, fetch: f = fetch }) {
    Object.assign(this, { base, keys, fetch: f, file: path.join(dir, "hero-places.json") });
    const c = readJson(this.file); this.seq = c.seq ?? 0; this.h = c.h ?? {};
  }
  async check() {
    try {
      const r = await this.fetch(new URL("heroes.json", this.base), { cache: "no-store", signal: AbortSignal.timeout(30000) });
      if (!r.ok) return false;
      const n = open("heroes", Buffer.from(await r.arrayBuffer()).toString(), this.keys);
      if (!(n.seq > this.seq) || !n.h || typeof n.h !== "object") return false;
      this.seq = n.seq; this.h = n.h; writeJson(this.file, { seq: n.seq, h: n.h });
      return true;
    } catch { return false; }
  }
  /** The heroes on offer, left to right as on screen. `best` is the lowest average among those you can pick. */
  offer(list, pack) {
    const of = offered(pack), l = list.map(({ card, locked }) => {
      const id = of(card) ?? card, [n = 0, avg = null] = this.h[id] ?? [];
      return { name: pack.cards[id]?.name ?? pack.cards[card]?.name ?? "Unknown hero", locked: !!locked, n, avg: n >= ENOUGH ? avg.toFixed(2) : null, best: false };
    });
    const free = l.filter((x) => x.avg && !x.locked).sort((a, b) => a.avg - b.avg);
    if (free.length > 1) for (const x of free) if (x.avg === free[0].avg) x.best = true;
    return l;
  }
}
