/** The app without its window: finds the log, follows it, keeps the odds and the data fresh. */
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { LogGuard } from "../log/guard.js";
import { doubts, judge, words } from "../sim/judge.js";
import { forecast } from "../sim/forecast.js";
import { PackStore } from "../update/packs.js";

export class Core extends EventEmitter {
  constructor({ logs, dir, base, keys, bundled, fetch: f, sims = 3000 }) {
    super();
    Object.assign(this, { logs, sims, inMatch: false });
    this.view = { phase: "waiting", turn: 0, odds: null, notice: null };
    this.counts = { sessions: 1, crashes: 0, simErrors: 0, logBroken: 0 };
    this.store = new PackStore({ dir, base, keys, bundled, fetch: f, busy: () => this.inMatch, log: (m) => this.emit("note", m) });
    this.store.onChange = (p) => this.usePack(p);
    this.store.load();
    this.guard = this.makeGuard(this.store.pack.log);
  }
  makeGuard(spec) {
    return new LogGuard(spec, {
      phase: (p) => {
        this.inMatch = p !== "over"; this.next = null;
        if (p !== "fight") { this.fightOn = false; this.carry = []; }
        this.set({ phase: p, ...(p !== "fight" && { odds: null }) });
        if (p === "over") this.store.apply();
      },
      turn: (turn) => this.set({ turn }),
      // The log shows both boards a few seconds before the first swing. That is the earliest anyone can know them.
      fight: (f) => { this.fightOn = true; this.began = Date.now(); this.carry = doubts(f, this.store.pack).filter((d) => d.id === "BG_OldGod"); this.next = ["start", f]; },
      live: (f) => { this.next = ["live", { ...f, carry: this.carry }]; },
      tavern: (f) => { if (!this.fightOn) this.next = ["next", f]; },
      broken: (b) => { this.counts.logBroken++; if (!b.quiet) this.set({ notice: b.message, odds: null }); this.emit("broken", b); this.store.check(); },
      repaired: () => this.set({ notice: null }),
    });
  }
  usePack(p) {
    // New log patterns get a fresh start; same patterns keep the running game going.
    if (JSON.stringify(p.log) !== JSON.stringify(this.guard.spec)) { this.guard = this.makeGuard(p.log); this.set({ notice: null }); }
    this.emit("pack", p.build);
  }
  /** Works out only the newest situation, so catching up on a long log costs nothing. */
  answer() {
    this.guard.flush();
    // Without the on-screen stream there is no "fight over" to wait for, so the starting odds simply fade.
    if (!this.guard.features.live && this.view.odds && Date.now() - this.began > 20000) { this.fightOn = false; this.set({ odds: null }); }
    if (!this.next) return;
    const [stage, f] = this.next, opt = { n: this.sims, ms: 60 };
    this.next = null;
    try {
      const j = stage === "next" ? forecast(f, this.store.pack, opt) : judge(f, this.store.pack, opt);
      this.set({ odds: j && { ...j, stage, text: words(j) } });
    } catch (e) {
      // No number is better than a wrong one.
      this.counts.simErrors++; this.set({ odds: null, notice: "Odds are off for this fight" }); this.emit("note", e.message);
      this.store.problem(e);
    }
  }
  set(x) { Object.assign(this.view, x); this.emit("view", this.view); }
  /** Newest Hearthstone session folder. The game makes a new one each launch. */
  newest() {
    try {
      const d = fs.readdirSync(this.logs).filter((n) => /^Hearthstone_/.test(n)).sort().pop();
      const p = d && path.join(this.logs, d, "Power.log");
      return p && fs.existsSync(p) ? p : null;
    } catch { return null; }
  }
  /** Reads whatever is new. Cheap to call often. */
  poll() {
    const p = this.newest();
    if (!p) return;
    if (p !== this.file) { this.file = p; this.pos = 0; this.rest = ""; this.inMatch = false; }
    const size = fs.statSync(p).size;
    if (size < this.pos) { this.pos = 0; this.rest = ""; }
    if (size === this.pos) return this.answer();
    const fd = fs.openSync(p, "r");
    try {
      const buf = Buffer.allocUnsafe(1 << 20);
      this.tail ??= new TextDecoder();
      for (let n; (n = fs.readSync(fd, buf, 0, buf.length, this.pos)) > 0; ) {
        this.pos += n;
        const l = (this.rest + this.tail.decode(buf.subarray(0, n), { stream: true })).split("\n");
        this.rest = l.pop();
        for (const x of l) this.guard.feed(x);
      }
    } finally { fs.closeSync(fd); }
    this.answer();
  }
  start() { this.store.start(); this.timer = setInterval(() => { try { this.poll(); } catch (e) { this.emit("note", e.message); } }, 150); }
  stop() { clearInterval(this.timer); this.store.stop(); }
}

/** Hearthstone only writes this log when asked to. Adds what is missing and leaves everything else alone. Returns true if the game must restart. */
export function enableLog(file) {
  const want = "[Power]\nLogLevel=1\nFilePrinting=true\nConsolePrinting=false\nScreenPrinting=false\nVerbose=true\n";
  let t = "";
  try { t = fs.readFileSync(file, "utf8"); } catch { /* first time */ }
  const part = /\[Power\][^[]*/.exec(t);
  if (part && /FilePrinting\s*=\s*true/i.test(part[0]) && /Verbose\s*=\s*(true|1)/i.test(part[0])) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, (part ? t.replace(part[0], want) : t + (t && !t.endsWith("\n") ? "\n" : "") + want));
  return true;
}
