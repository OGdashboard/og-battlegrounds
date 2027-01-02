/**
 * Keeps the app's data fresh by itself.
 *  - looks at launch and every few hours; silent unless asked
 *  - never swaps data during a match: a new pack waits until the game is over
 *  - keeps the last pack that worked, and the one the app was installed with, for offline use or rollback
 */
import fs from "node:fs";
import path from "node:path";
import { open, unpack } from "../pack/format.js";
import { judge } from "../sim/judge.js";

export const HOURS = 3600e3;

export class PackStore {
  constructor({ dir, base, keys, bundled, fetch: f = fetch, busy = () => false, log = () => {} }) {
    Object.assign(this, { dir, base, keys, bundled, fetch: f, busy, log });
    try { fs.mkdirSync(dir, { recursive: true }); } catch { /* without a folder it still works, it just can't keep anything */ }
    this.state = this.readState();
  }
  readState() { try { return JSON.parse(fs.readFileSync(path.join(this.dir, "state.json"), "utf8")); } catch { return {}; } }
  save() { try { this.write("state.json", JSON.stringify(this.state)); } catch (e) { this.log(`not kept: ${e.message}`); } }
  /** Written beside and then renamed, so a power cut never leaves half a file. */
  write(name, data) { const p = path.join(this.dir, name); fs.writeFileSync(p + ".tmp", data); fs.renameSync(p + ".tmp", p); }
  read(slot) {
    const note = open("pack", fs.readFileSync(path.join(this.dir, `${slot}.note`), "utf8"), this.keys);
    return { note, pack: unpack(fs.readFileSync(path.join(this.dir, `${slot}.pack`)), note) };
  }
  /** Best pack on this computer. Checks the signature again on every start. */
  load() {
    for (const slot of ["current", "previous"]) {
      try { const r = this.read(slot); selfTest(r.pack); this.pack = r.pack; this.note = r.note; this.from = slot; return this.pack; }
      catch (e) { if (fs.existsSync(path.join(this.dir, `${slot}.note`))) this.log(`${slot} pack set aside: ${e.message}`); }
    }
    this.pack = this.bundled(); this.note = { seq: 0, build: this.pack.build }; this.from = "installed";
    return this.pack;
  }
  async get(name, max) {
    const r = await this.fetch(new URL(name, this.base), { signal: AbortSignal.timeout?.(30000), cache: "no-store" });
    if (!r.ok) throw new Error(`download failed (${r.status})`);
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length > max) throw new Error("download is too big");
    return b;
  }
  /** Returns "current", "ready" (waiting for the match to end), "updated" or "kept" (problem: old pack stays). */
  async check() {
    this.asked = Date.now();
    try {
      const text = (await this.get("latest.json", 64e3)).toString(), note = open("pack", text, this.keys);
      this.checked = Date.now(); // the source answered and is ours
      // The number only ever goes up, so an old pack can't be replayed. A real rollback is published under a new number.
      if (note.seq <= Math.max(this.note?.seq ?? 0, this.state.refused ?? 0)) return "current";
      if (!/^[\w.-]+\.pack$/.test(note.file)) throw new Error("bad file name");
      const file = await this.get(note.file, 8e6), pack = unpack(file, note);
      selfTest(pack);
      this.ready = { text, note, file, pack };
    } catch (e) { this.lastError = e.message; this.log(`update skipped, keeping build ${this.pack?.build}: ${e.message}`); return "kept"; }
    return this.apply() ? "updated" : "ready";
  }
  /** Call again when a match ends. */
  apply() {
    if (this.busy()) return false;
    if (!this.ready) { if (this.bad) this.back(this.bad); return false; }
    const { text, note, file, pack } = this.ready;
    // A full disk or a virus scanner holding a file must not stop the match or the app: the new data is then used without being kept.
    try {
    if (this.from === "current" && !this.bad) for (const x of ["pack", "note"]) this.write(`previous.${x}`, fs.readFileSync(path.join(this.dir, `current.${x}`)));
    this.write("current.pack", file); this.write("current.note", text);
    } catch (e) { this.log(`new data not kept on disk: ${e.message}`); }
    this.pack = pack; this.note = note; this.from = "current"; this.ready = null; this.lastError = null; this.errors = 0; this.bad = null;
    this.onChange?.(pack);
    return true;
  }
  /** Too many fight errors with this pack: step back to the last good one and don't take this one again. */
  problem(e) {
    this.errors = (this.errors ?? 0) + 1;
    if (this.errors < 3 || this.from !== "current") return false;
    if (this.busy()) { this.bad = e; return false; } // fights go wrong during a match, so this is nearly always settled when it ends
    return this.back(e);
  }
  back(e) {
    this.bad = null;
    this.state.refused = this.note.seq; this.save();
    for (const x of ["pack", "note"]) try { fs.rmSync(path.join(this.dir, `current.${x}`), { force: true }); } catch { /* held by another program; it is refused by number too */ }
    this.log(`stepped back from build ${this.note.build}: ${e.message}`);
    this.load(); this.errors = 0; this.onChange?.(this.pack);
    return true;
  }
  start(every = 3 * HOURS) { this.check(); this.timer = setInterval(() => this.check(), every); this.timer.unref?.(); }
  stop() { clearInterval(this.timer); }
}

/** A pack must be able to play a plain fight before it is trusted. */
export function selfTest(pack) {
  const m = Object.values(pack.cards).filter((c) => c.type === "minion" && c.pool && c.atk > 0).slice(0, 4).map((c, i) => ({ id: i, card: c.id, atk: c.atk, hp: c.hp }));
  const j = judge({ sides: [{ minions: m }, { minions: m }] }, pack, { n: 20 });
  if (!(Math.abs(j.win + j.tie + j.loss - 1) < 1e-6)) throw new Error("pack failed its self-test");
}
