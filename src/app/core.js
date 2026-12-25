/** The app without its window: follows the log, keeps the odds and the data fresh. */
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { LogGuard } from "../log/guard.js";
import { doubts, judge, words } from "../sim/judge.js";
import { forecast } from "../sim/forecast.js";
import { HOURS, PackStore } from "../update/packs.js";

const SEC = 1000, MIN = 60 * SEC;

export class Core extends EventEmitter {
  /** logs = Hearthstone's Logs folder (may come later); alive = async, is the game still open? */
  constructor({ logs = null, dir, base, keys, bundled, fetch: f, sims = 3000, alive = async () => true }) {
    super();
    Object.assign(this, { logs, sims, alive, inMatch: false, last: Date.now() });
    this.view = { phase: "waiting", turn: 0, odds: null, notice: null };
    this.counts = { simErrors: 0, logBroken: 0 };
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
        if (p === "over") { this.duos = false; this.store.apply(); }
      },
      turn: (turn) => this.set({ turn }),
      // The log shows both boards a few seconds before the first swing. That is the earliest anyone can know them.
      fight: (f) => { this.fightOn = true; this.began = Date.now(); this.carry = doubts(f, this.store.pack).filter((d) => d.id === "BG_OldGod"); this.line("start", f); },
      live: (f) => this.line("live", { ...f, carry: this.carry }),
      tavern: (f) => { if (!this.fightOn) this.line("next", f); },
      broken: (b) => { this.counts.logBroken++; if (!b.quiet) { this.updating = b.message; this.set({ notice: b.message, odds: null }); } this.emit("broken", b); this.store.check(); },
      repaired: () => { this.updating = null; this.set({ notice: null }); },
    });
  }
  /** Queues the newest situation. Two-player fights bring in a second board nobody can see yet, so those get no odds at all. */
  line(stage, f) {
    if (/DUO/.test(f.type ?? "")) { this.next = null; if (!this.duos) { this.duos = true; this.set({ odds: null, notice: "No odds in Duos yet" }); } return; }
    this.next = [stage, { ...f, ahead: this.ahead(f.build) }];
  }
  /**
   * Is the game newer than our card data? Then any card may have changed, so everything is an estimate until the new pack lands.
   * If days pass and no new pack comes although we can reach the source, the patch changed no cards.
   */
  ahead(build) {
    if (!(+build > +this.store.pack.build)) return false;
    const st = this.store.state;
    if (st.ahead?.build !== build) { st.ahead = { build, since: Date.now() }; this.store.save(); }
    if (Date.now() - (this.store.asked ?? 0) > 15 * MIN) this.store.check();
    return Date.now() - st.ahead.since < 96 * HOURS || Date.now() - (this.store.checked ?? 0) > 24 * HOURS;
  }
  usePack(p) {
    // New log patterns get a fresh start; same patterns keep the running game going.
    if (JSON.stringify(p.log) !== JSON.stringify(this.guard.spec)) { this.guard = this.makeGuard(p.log); this.updating = null; this.set({ notice: null }); }
    this.emit("pack", p.build);
  }
  /** Works out only the newest situation, so catching up on a long log costs nothing. */
  answer() {
    this.guard.flush();
    // Without the on-screen stream there is no "fight over" to wait for, so the starting odds simply fade.
    if (!this.guard.features.live && this.view.odds && Date.now() - this.began > 20 * SEC) { this.fightOn = false; this.set({ odds: null }); }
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
  /** A notice is a passing remark: it goes away by itself. What stays true is in `updating` and `cut`, for the app's own window. */
  set(x) { if (x.notice) this.said = Date.now(); Object.assign(this.view, x); this.emit("view", this.view); }
  /** Newest Hearthstone session folder. The game makes a new one each launch. */
  newest() {
    try {
      const d = fs.readdirSync(this.logs).filter((n) => /^Hearthstone_/.test(n)).sort().pop();
      const p = d && path.join(this.logs, d, "Power.log");
      return p && fs.existsSync(p) ? p : null;
    } catch { return null; }
  }
  /** The file stays open while it is the newest: Windows reports an open file's true size only that way. */
  openLog(p) {
    const fd = fs.openSync(p, "r");
    if (this.fd !== undefined) fs.closeSync(this.fd);
    if (this.inMatch || this.view.odds) this.leave(); // the game was closed mid-match and started again
    this.fd = fd;
    // A log that was there before us may be from last night. It means nothing until it grows.
    this.asleep = this.settled ? 0 : fs.fstatSync(this.fd).size;
    Object.assign(this, { file: p, pos: 0, rest: "", tail: new TextDecoder(), inMatch: false, cut: false, told: false, last: Date.now() });
  }
  /** Reads whatever is new. Cheap to call often. */
  poll() {
    if (this.view.notice && Date.now() - this.said > 20 * SEC) this.set({ notice: null });
    if (Date.now() - (this.looked ?? 0) > SEC || !this.file) {
      this.looked = Date.now();
      const p = this.logs && this.newest();
      if (p && p !== this.file) this.openLog(p);
      this.settled ||= !!this.logs; // any log that turns up from now on is a new session
    }
    if (this.fd === undefined) return;
    const size = fs.fstatSync(this.fd).size;
    if (size < this.pos) { this.pos = 0; this.rest = ""; this.tail = new TextDecoder(); } // Hearthstone started the file over
    if (this.asleep) { if (size <= this.asleep) return; this.asleep = 0; this.pos = lastGame(this.fd, size); }
    if (size === this.pos) { this.hush(); return this.answer(); }
    this.last = Date.now();
    const buf = (this.buf ??= Buffer.allocUnsafe(1 << 20));
    for (let n; (n = fs.readSync(this.fd, buf, 0, buf.length, this.pos)) > 0; ) {
      this.pos += n;
      const l = (this.rest + this.tail.decode(buf.subarray(0, n), { stream: true })).split("\n");
      this.rest = l.pop();
      for (const x of l) { this.guard.feed(x); if (x.length > 1) this.cut = x.includes("Truncating log"); }
      if (!this.cut) this.told = false;
    }
    this.answer();
  }
  /** Nothing new. Fine for a while, but odds left standing over a closed game are not. */
  hush() {
    const quiet = Date.now() - this.last;
    if (this.cut && quiet > 30 * SEC && !this.told) { this.told = true; this.set({ odds: null, notice: "Hearthstone stopped its log. Restart Hearthstone to get your odds back" }); }
    if (!this.inMatch && !this.view.odds) return;
    if (quiet > 4 * MIN) return this.leave();
    if (quiet < 20 * SEC || Date.now() - (this.wondered ?? 0) < 20 * SEC) return;
    this.wondered = Date.now();
    this.alive().then((on) => { if (!on && Date.now() - this.last > 20 * SEC) this.leave(); }, () => {});
  }
  leave() { this.inMatch = this.fightOn = this.duos = false; this.next = null; this.set({ phase: "waiting", odds: null, notice: null }); this.store.apply(); }
  start(every) { this.store.start(every); this.timer = setInterval(() => { try { this.poll(); } catch (e) { this.emit("note", e.message); } }, 150); }
  stop() { clearInterval(this.timer); this.store.stop(); if (this.fd !== undefined) { fs.closeSync(this.fd); this.fd = undefined; } }
}

/** Where the newest match begins, so a whole evening's log is not read from the top. */
export function lastGame(fd, size, step = 4 << 20) {
  const over = 400, buf = Buffer.allocUnsafe(step + over);
  for (let end = size; end > 0; end -= step) {
    const from = Math.max(0, end - step), n = fs.readSync(fd, buf, 0, Math.min(end - from + over, size - from), from);
    for (let i = n; (i = buf.subarray(0, i).lastIndexOf("CREATE_GAME")) >= 0; ) {
      const s = buf.subarray(0, i).lastIndexOf(10) + 1;
      if ((s > 0 || from === 0) && buf.toString("latin1", s, i).includes("GameState")) return from + s;
    }
  }
  return 0;
}
