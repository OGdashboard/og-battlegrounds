/** The app without its window: follows the log, keeps the odds and the data fresh. */
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { LogGuard } from "../log/guard.js";
import { blend, doubts, judge, words } from "../sim/judge.js";
import { fit, nameOf, plan, tribeOf } from "../builds/comps.js";
import { best, directions, guide, newest, say, step } from "../builds/guide.js";
import { named } from "../builds/games.js";
import { Library } from "../builds/library.js";
import { forecast, normal } from "../sim/forecast.js";
import { Book, size, spikes } from "../sim/heroes.js";
import { coach } from "../sim/coach.js";
import { readJson, writeJson } from "./disk.js";
import { entryOf, strategy, warps } from "../builds/heroguide.js";
import { heroOf, rows, sessionOf, tribesOf } from "./side.js";
import { plainHero } from "./side.js";
import { HOURS, PackStore } from "../update/packs.js";

const SEC = 1000, MIN = 60 * SEC;
/** How many batches of played-out fights an answer gets before it is final: enough for the tenths to hold still. */
const BATCHES = 40;

export class Core extends EventEmitter {
  /** logs = Hearthstone's Logs folder (may come later); alive = async, is the game still open? */
  constructor({ logs = null, dir, base, keys, bundled, fetch: f, sims = 3000, alive = async () => true, seed = [], follow = null, comps = null, heroes = null }) {
    super();
    Object.assign(this, { logs, sims, alive, follow, ownComps: comps, ownHeroes: heroes, lobby: new Map(), inMatch: false, last: Date.now() });
    this.view = { phase: "waiting", turn: 0, odds: null, notice: null, foes: [], plan: null, tip: null, go: [], side: null, heroes: [] };
    this.shown = new Set();
    this.heroFile = path.join(dir, "heroes.json"); this.book = new Book(readJson(this.heroFile).rows);
    this.lib = new Library({ dir, base, keys, seed, fetch: f });
    this.counts = { simErrors: 0, logBroken: 0 };
    this.store = new PackStore({ dir, base, keys, bundled, fetch: f, busy: () => this.inMatch, log: (m) => this.emit("note", m) });
    this.store.onChange = (p) => this.usePack(p);
    this.store.load();
    this.guard = this.makeGuard(this.store.pack.log);
  }
  /** A window that stumbles over a view must never stop the log from being read. */
  emit(name, ...x) { try { return super.emit(name, ...x); } catch (e) { if (name !== "note") this.fault(e); return true; } }
  /** Something went wrong in one step. It is noted, and the match goes on. */
  fault(e) { this.emit("note", e?.message ?? String(e)); }
  /** One line of the log. A line we trip over costs that line, never the ones after it. */
  read(x) { try { this.guard.feed(x); } catch (e) { this.fault(e); } }
  makeGuard(spec) {
    return new LogGuard(spec, {
      phase: (p) => {
        if (this.view.phase === "over" && p !== "over") { this.shown.clear(); this.stats = null; this.set({ side: null }); }
        this.inMatch = p !== "over"; this.next = null;
        if (p !== "fight") { this.fightOn = false; this.carry = []; }
        this.work = null;
        this.set({ phase: p, ...(p !== "fight" && { odds: null }), ...(p !== "tavern" && { plan: null, tip: null, go: [] }), ...(p === "over" && { foes: [], heroes: [] }) });
        if (p === "over") { this.board = this.offer = this.own = this.hand = this.buy = this.lifeAt = null; this.lobby.clear(); this.duos = false; this.store.apply(); }
      },
      turn: (turn) => this.set({ turn }),
      // The log shows both boards a few seconds before the first swing. That is the earliest anyone can know them.
      fight: (f) => { this.fightOn = true; this.began = Date.now(); this.carry = doubts(f, this.store.pack).filter((d) => d.id === "BG_OldGod"); this.line("start", f); this.learn(f); },
      live: (f) => this.line("live", { ...f, carry: this.carry }),
      tavern: (f) => { if (this.fightOn) return; this.board = { board: f.sides[0].minions.map((m) => m.card), hand: (f.sides[0].hand ?? []).map((m) => m.card), turn: f.turn, tier: f.sides[0].tier }; this.advise(); this.line("next", f); },
      stats: (s) => { if (s.type && !/BATTLEGROUNDS/.test(s.type)) return; if (s.turn < this.stats?.turn) this.shown.clear(); /* the last match ended without an ending */ this.stats = s; this.beside(); },
      foes: (l) => this.set({ foes: l.map((r) => this.foe(r)) }),
      // Duos has places 1 to 4 and other partners, so the averages say nothing there.
      offer: (l, type) => this.set({ heroes: type === "GT_BATTLEGROUNDS" ? this.choice(l) : [] }),
      shopping: (x) => this.spend(x),
      shop: (card) => { this.shown.add(card); for (const t of this.store.pack.cards[card]?.races ?? []) if (this.store.pack.cards[card].pool) this.lobby.set(t, (this.lobby.get(t) ?? new Set()).add(card)); },
      game: (g) => { if (this.lib.games.add(g)) this.emit("game", g); this.beside(); },
      lobby: (l) => { if (this.lib.lobbies.add(l)) this.emit("lobby", l); },
      run: (r) => { if (this.lib.add(r)) this.emit("win", r); },
      broken: (b) => { this.counts.logBroken++; if (!b.quiet) { this.updating = b.message; this.set({ notice: b.message, odds: null }); } this.emit("broken", b); this.store.check(); },
      repaired: () => { this.updating = null; this.set({ notice: null }); },
    });
  }
  /** One line on what to do with the Gold. The price is read from the button; without it, there is no advice rather than a wrong one. */
  spend(x) {
    if (this.fightOn || this.duos || this.updating) return;
    this.offer = x.shop.map((m) => m.card); this.hand = x.hand.map((m) => m.card); this.own = x.board.map((m) => m.card); this.beside(); this.advise();
    if (!this.lifeAt || x.turn < this.lifeAt.at(-1)?.[0]) this.lifeAt = [];
    if (this.lifeAt.at(-1)?.[0] !== x.turn) this.lifeAt.push([x.turn, x.life]);
    let lost = 0;
    for (let i = this.lifeAt.length - 1; i > 0 && this.lifeAt[i][1] < this.lifeAt[i - 1][1]; i--) lost++;
    let r = null;
    try { r = coach({ ...x, lost }, this.store.pack, this.buy); } catch (e) { this.emit("note", e.message); }
    if (r) this.buy = r.plan;
    if ((r?.text ?? null) !== this.view.tip) this.set({ tip: r?.text ?? null });
  }
  /** Each opponent's board, compared with a normal one of that turn. Stays on this PC. */
  learn(f) {
    const foe = f.sides[1];
    if (/DUO/.test(f.type ?? "") || foe.ghost || !f.seed) return;
    if (this.book.add(String(f.seed), foe.hero, f.turn, size(foe), normal(this.store.pack, f.turn))) writeJson(this.heroFile, { rows: this.book.rows });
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
  /** The side panel. What it holds of the match stays up after the last fight, until the next one begins. */
  beside() {
    if (!this.stats) return;
    try {
      const p = this.store.pack, l = this.lib.games.list, { turn, tier, hero } = this.stats;
      const tribes = tribesOf(this.shown, p);
      const types = tribes ?? (this.tribes() ? [...this.tribes()] : null), g = this.strategies();
      this.set({ side: { turn, tier, plan: this.duos ? null : strategy(g, hero, p, { turn, tier, have: [...(this.own ?? []), ...(this.hand ?? [])], shop: this.offer ?? [], types }), warp: warps(g, turn, types), rows: rows(this.stats), tribes, hero: heroOf(hero, l, p, tribes), session: sessionOf(l, p) } });
    } catch (e) { this.emit("note", e.message); }
  }
  /** An opponent in words: only what the leaderboard and past fights already showed you. */
  foe(r) {
    const c = this.store.pack.cards, tribe = r.seen?.cards.length ? nameOf(tribeOf(r.seen.cards, this.store.pack)) : null;
    return { name: c[r.hero]?.name ?? "Unknown hero", tier: r.tier, life: Math.max(0, r.life), place: r.place, triples: r.triples ?? 0, next: r.next, grows: spikes(r.hero, this.store.pack), out: r.life <= 0, seen: r.seen && { turn: r.seen.turn, tribe, board: named(r.seen.b, this.store.pack) } };
  }
  /** Tribes in this match, once the tavern has shown enough to tell. */
  tribes() { return (this.board?.turn ?? 0) >= 6 && this.lobby.size ? new Set(this.lobby.keys()) : null; }
  fits() { return this.board ? fit(this.lib.comps(this.store.pack), this.board.board, this.store.pack, this.tribes()) : []; }
  /** The comp list that goes with today's cards. Worked out again only when new card data comes in. */
  guide() {
    const p = this.store.pack;
    if (this.list?.pack !== p) { const from = newest(this.ownComps, ...(p.guides ?? [])); this.list = { pack: p, from, comps: guide(from, p) }; }
    return this.list;
  }
  /** The hero strategies that go with today's cards: those in the card data, or the ones the app came with. */
  strategies() { return [this.ownHeroes, ...(this.store.pack.guides ?? [])].filter((g) => g?.kind === "heroes" && g.heroes).sort((a, b) => (a.at < b.at ? 1 : -1))[0] ?? null; }
  /** The heroes you can choose from: everyone's average once there is one, your own, and a tip. */
  choice(l) {
    try {
      const p = this.store.pack, g = this.strategies(), mine = this.lib.games.list;
      return this.lib.heroes.offer(l, p).map((x, i) => { const id = plainHero(l[i].card), own = mine.filter((r) => r.place && plainHero(r.hero) === id); return { ...x, tip: entryOf(g, id, p)?.tip ?? null, own: own.length ? { avg: own.reduce((n, r) => n + r.place, 0) / own.length, n: own.length } : null }; });
    } catch (e) { this.fault(e); return []; }
  }
  /** Every comp against your board, hand and Bob's offers. Nothing outside a match. */
  ways() {
    if (!this.board || this.duos) return [];
    const sure = tribesOf(this.shown, this.store.pack);
    return directions(this.guide().comps, { cards: [...this.board.board, ...this.board.hand], shop: this.offer ?? [], lobby: sure ? new Set(sure) : this.tribes() }, this.store.pack);
  }
  /** The line under the odds in the tavern: the comp or build you follow, or the comp your cards lean to. */
  advise() {
    let text = null, go = [];
    if (this.board && !this.duos) try {
      const p = this.store.pack, ways = this.ways(), top = best(ways), set = ways.find((d) => `comp:${d.id}` === this.follow);
      go = (set ? [set, ...top.filter((d) => d !== set).slice(0, 2)] : top).map((d) => ({ tier: d.tier, name: d.name, type: d.type, ready: d.ready, have: d.have, of: d.of, buy: d.buy.length > 0, step: step(d, p, this.board.tier) }));
      const all = this.lib.comps(this.store.pack), mine = all.find((c) => c.id === this.follow);
      if (mine) text = plan(mine, this.board, this.store.pack) + (this.fits().find((x) => x.id === mine.id)?.out ? ` · No ${mine.name} seen this match` : "");
      else if (set || top[0]) text = say(set ?? top[0], p, this.board.tier);
    } catch (e) { this.emit("note", e.message); }
    if (text !== this.view.plan || JSON.stringify(go) !== JSON.stringify(this.view.go)) this.set({ plan: text, go });
  }
  /** Keeps playing the same fight out while nothing new happens. */
  refine() {
    const w = this.work;
    if (!w || !this.view.odds || w.k >= BATCHES || Date.now() < (this.rested ?? 0)) return;
    const from = Date.now();
    try {
      const opt = { n: this.sims, ms: 60, seed: ++w.k + 1, book: this.book }, j = w.stage === "next" ? forecast(w.f, this.store.pack, opt) : judge(w.f, this.store.pack, opt);
      if (!j) return void (this.work = null);
      w.j = blend(w.j, j);
      this.set({ odds: { ...w.j, stage: w.stage, text: words(w.j) } });
    } catch { this.work = null; }
    this.rested = Date.now() + 2 * (Date.now() - from); // big boards on a slow PC: leave room for the mouse and the log
  }
  /** Works out only the newest situation, so catching up on a long log costs nothing. */
  answer() {
    this.guard.flush();
    // Without the on-screen stream there is no "fight over" to wait for, so the starting odds simply fade.
    if (!this.guard.features.live && this.view.odds && Date.now() - this.began > 20 * SEC) { this.fightOn = false; this.set({ odds: null }); }
    if (!this.next) return this.refine();
    const [stage, f] = this.next, opt = { n: this.sims, ms: 60, book: this.book };
    this.next = null;
    try {
      const j = stage === "next" ? forecast(f, this.store.pack, opt) : judge(f, this.store.pack, opt);
      this.work = j && { stage, f, j, k: 0 };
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
    Object.assign(this, { file: p, pos: 0, rest: "", tail: new TextDecoder(), inMatch: false, away: false, cut: false, told: false, last: Date.now() });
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
      for (const x of l) { this.read(x); if (x.length > 1) this.cut = x.includes("Truncating log"); }
      if (!this.cut) this.told = false;
      if (Date.now() - this.last > 200 && this.pos < size) return; // a long log is caught up with in bites, so nothing freezes
    }
    this.back();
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
  /** The log went quiet for minutes and then went on: still the same match. Without this, an update could start in the middle of it. */
  back() {
    if (!this.away) return;
    this.away = false;
    const ph = this.guard.now();
    if (!this.inMatch && ph && ph !== "over") { this.guard.on.phase(ph); this.guard.again(); }
  }
  leave() { this.away = true; try { this.guard.cutOff(); } catch (e) { this.fault(e); } this.inMatch = this.fightOn = this.duos = false; this.next = this.work = this.board = this.offer = this.own = this.hand = this.buy = this.lifeAt = null; this.lobby.clear(); this.shown.clear(); this.stats = null; this.set({ phase: "waiting", odds: null, notice: null, foes: [], plan: null, tip: null, go: [], side: null, heroes: [] }); this.store.apply(); }
  start(every) { const look = () => this.lib.check().then((got) => got && this.emit("shared")); this.store.start(every); look(); this.libTimer = setInterval(look, every); this.libTimer.unref?.(); this.timer = setInterval(() => { try { this.poll(); } catch (e) { this.emit("note", e.message); } }, 150); }
  stop() { clearInterval(this.timer); clearInterval(this.libTimer); this.store.stop(); if (this.fd !== undefined) { fs.closeSync(this.fd); this.fd = undefined; } }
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
