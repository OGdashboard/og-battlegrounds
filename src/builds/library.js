/** Every winning match this app knows: yours (kept on this PC), and the shared ones that come signed from our site. */
import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { readJson, writeJson } from "../app/disk.js";
import { LogGuard } from "../log/guard.js";
import { open, sha } from "../pack/format.js";
import { group } from "./comps.js";
import { Games } from "./games.js";
import { HeroStats, Lobbies } from "./heroes.js";
import { cleanRun } from "./run.js";

const MAX = 300, HOUR = 3600e3;

export class Library {
  constructor({ dir, base, keys, seed = [], fetch: f = fetch }) {
    Object.assign(this, { base, keys, fetch: f, file: path.join(dir, "wins.json"), cache: path.join(dir, "builds.json") });
    const own = readJson(this.file); this.mine = (own.runs ?? []).map((r) => cleanRun(r)).filter(Boolean); this.sent = own.sent ?? [];
    // Logs read before the hero averages existed are read once more, for the places of everyone in them.
    this.read = own.v === 3 ? own.read ?? {} : {}; this.games = new Games(dir); this.lobbies = new Lobbies(dir); this.heroes = new HeroStats({ dir, base, keys, fetch: f });
    const c = readJson(this.cache); this.seq = c.seq ?? 0; this.shared = (c.runs ?? seed).map((r) => cleanRun(r)).filter(Boolean);
  }
  save() { writeJson(this.file, { v: 3, runs: this.mine, sent: this.sent, read: this.read }); }
  add(run) { if (!run || this.mine.some((r) => r.id === run.id)) return false; this.mine = [run, ...this.mine].slice(0, MAX); this.memo = null; this.save(); return true; }
  /** The builds, from everyone's wins or only your own. Your matches are never counted twice. */
  comps(pack, who = "all") {
    const key = `${who} ${pack.build} ${pack.made} ${this.mine.length} ${this.seq}`;
    if (this.memo?.[key]) return this.memo[key];
    const ids = new Set(this.mine.map((r) => r.id)), runs = [...this.mine.map((r) => ({ ...r, own: true })), ...(who === "mine" ? [] : this.shared.filter((r) => !ids.has(r.id)))];
    const known = runs.filter((r) => cleanRun(r, pack.cards)?.turns.at(-1).b.length);
    return ((this.memo ??= {})[key] = group(known, pack));
  }
  /** New shared builds. Keeps what it has if anything is off. */
  async check() {
    try {
      const get = async (n, max) => { const r = await this.fetch(new URL(n, this.base), { cache: "no-store", signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(String(r.status)); const b = Buffer.from(await r.arrayBuffer()); if (b.length > max) throw new Error("too big"); return b; };
      const note = open("builds", (await get("builds.json", 64e3)).toString(), this.keys);
      if (note.seq <= this.seq || !/^builds-\d+\.gz$/.test(note.file)) return false;
      const b = await get(note.file, 4e6);
      if (sha(b) !== note.sha256) throw new Error("builds do not match their signature");
      const runs = JSON.parse(gunzipSync(b, { maxOutputLength: 20e6 })).map((r) => cleanRun(r)).filter(Boolean);
      this.shared = runs; this.seq = note.seq; this.memo = null; writeJson(this.cache, { seq: note.seq, runs });
      return true;
    } catch { return false; }
  }
  /** Matches Hearthstone already logged on this PC, read once in small bites so nothing stutters. */
  async scan(logs, spec, { busy = () => false } = {}) {
    let found = 0, dirs = [];
    try { dirs = fs.readdirSync(logs).filter((n) => /^Hearthstone_/.test(n)); } catch { return 0; }
    for (const d of dirs) for (const n of ["Power_old.log", "Power.log"]) {
      const file = path.join(logs, d, n), key = `${d}/${n}`; let st;
      try { st = fs.statSync(file); } catch { continue; }
      if (this.read[key] === st.size || Date.now() - st.mtimeMs < HOUR / 6) continue; // read before, or still being written
      try { const got = await readRuns(file, spec, busy); for (const r of got.runs) if (this.add(r)) found++; for (const g of got.games) if (this.games.add(g, g.at ?? st.mtimeMs)) found++; for (const l of got.lobbies) if (this.lobbies.add(l)) found++; this.read[key] = st.size; } catch { /* the next start tries again */ }
    }
    for (const k of Object.keys(this.read)) if (!dirs.includes(k.split("/")[0])) delete this.read[k];
    this.save();
    return found;
  }
}

export async function readRuns(file, spec, busy = () => false) {
  let now = "";
  const runs = [], games = [], lobbies = [], when = clock(file), guard = new LogGuard(spec, { run: (r) => r && runs.push(r), game: (g) => g && games.push({ ...g, at: when(now) }), lobby: (l) => l && lobbies.push(l) }), buf = Buffer.allocUnsafe(1 << 18), dec = new TextDecoder(), fd = fs.openSync(file, "r");
  try {
    for (let pos = 0, rest = "", n; (n = fs.readSync(fd, buf, 0, buf.length, pos)) > 0; ) {
      pos += n;
      const l = (rest + dec.decode(buf.subarray(0, n), { stream: true })).split("\n"); rest = l.pop();
      for (const x of l) { if (x[0] === "D") now = x; guard.feed(x); }
      do await new Promise((r) => setTimeout(r, busy() ? 2000 : 1)); while (busy());
    }
    guard.cutOff();
  } finally { fs.closeSync(fd); }
  return { runs, games, lobbies };
}

/** Log lines carry the time but no date; the folder's name has the date the session began. Past midnight the clock starts over. */
export function clock(file) {
  const m = /Hearthstone_(\d+)_(\d+)_(\d+)_(\d+)_(\d+)_(\d+)/.exec(file)?.slice(1).map(Number);
  return (line) => {
    const t = /^D (\d+):(\d+):(\d+)/.exec(line)?.slice(1).map(Number);
    if (!m || !t) return null;
    const start = new Date(m[0], m[1] - 1, m[2], m[3], m[4], m[5]), at = new Date(m[0], m[1] - 1, m[2], ...t);
    if (start - at > 60e3) at.setDate(at.getDate() + 1);
    return +at;
  };
}
