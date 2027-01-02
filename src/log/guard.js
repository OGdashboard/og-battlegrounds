/**
 * Stands between the log and the rest of the app. If a patch changes the log, only what depends on it
 * goes quiet; card library and guides carry on. It tries the looser patterns by itself first.
 */
import { FightWatcher } from "./fights.js";
import { LiveWatcher } from "./live.js";
import { lobby } from "../builds/heroes.js";
import { Recorder } from "../builds/run.js";

export const UPDATING = "Updating for the new patch";
const KEEP = 20000;

export class LogGuard {
  constructor(spec, on = {}) { this.on = on; this.use(spec); }
  use(spec) {
    this.spec = spec;
    this.features = { fights: true, turns: true, live: !!spec.shown };
    this.unread = 0;
    this.lines = []; this.repaired = null; this.fights = 0; this.from = 0; this.tried = false;
    this.w = this.watcher(spec);
    this.v = this.screen(spec);
  }
  /** What is on screen right now. Separate from the fight reader, so one can break without the other. */
  screen(spec) {
    if (!spec.shown) return null;
    // Only the other stream says which mode this is and which build of the game is running.
    const on = this.on, about = (f) => (f && typeof f === "object" && !Array.isArray(f) ? { ...f, type: this.w.parser.gameType, build: this.w.parser.build } : f);
    const pass = (k) => (f) => { if (this.features.live) on[k]?.(about(f)); };
    this.shownRe = new RegExp(spec.shown);
    // A new match while the last one never ended: Hearthstone was closed or lost its connection.
    const rec = (this.rec = new Recorder());
    const v = new LiveWatcher(spec, { phase: pass("phase"), game: () => { this.cutOff(); rec.reset(); }, play: (x) => rec.play(x.card, x.turn), buy: (x) => rec.buy(x.card, x.turn), foes: pass("foes"), offer: (l) => { if (this.features.live) on.offer?.(l, this.w.parser.gameType); }, shop: pass("shop"), shopping: pass("shopping"), over: (end) => { const r = rec.done(about(end)); if (this.features.live) { on.game?.(rec.game(about(end))); on.run?.(r); on.lobby?.(lobby(about(end))); } rec.reset(); },
      start: (f) => { rec.fight(about(f)); this.liveStarts = (this.liveStarts ?? 0) + 1; pass("start")(f); }, live: pass("live"), tavern: pass("tavern"), stats: pass("stats") });
    // Players are only introduced by name in the other stream. Without this, nothing written about the player (Gold, spells, Blood Gems) could be read.
    v.parser.alias = (name) => this.w.parser.names.get(name);
    return v;
  }
  /** The match stops here without an ending. What was seen of it still goes in the game log. */
  cutOff() { const g = this.rec?.game(); if (g && this.features.live) this.on.game?.(g); }
  /** Where the match is: "tavern", "fight" or "over". */
  now() { return this.features.live ? this.v?.phase : this.phase; }
  /** Say everything about the tavern once more, as if it were new. */
  again() { const v = this.v; if (v) { v.lastTavern = v.lastFoes = v.lastStats = v.lastShop = ""; v.dirty = true; } }
  /** Caught up with the log: look at the tavern once. */
  flush() { if (this.features.live) this.v?.flush(); }
  watcher(spec) {
    const on = this.on;
    const w = new FightWatcher(spec, {
      phase: (p) => { this.phase = p; if (p === "tavern") this.checkFights(); if (!this.features.live) on.phase?.(p); },
      fight: (f) => { this.fights++; if (this.features.live && this.fights >= 3 && !this.liveStarts) this.off("live", "on-screen lines not followed"); if (this.features.fights) on.fight?.(f); },
      result: (f) => { this.rec?.results.push(f.result); on.result?.(f); },
    });
    w.parser.on.turn = (t) => { this.turn = t; this.from ||= t; if (this.features.turns) on.turn?.(Math.ceil(t / 2)); this.checkFights(); };
    return w;
  }
  feed(line) {
    if (/CREATE_GAME/.test(line) && /DebugPrintPower|Power/.test(line) && !/PowerTaskList/.test(line)) { this.lines = []; 
      // Every match is judged by its own lines. One that could not be read says nothing about the next.
      if (this.tried && !this.features.fights) { this.use(this.spec); this.on.repaired?.(0); }
      this.fights = this.turn = this.from = this.liveStarts = this.unread = 0; Object.assign(this.w.parser.stats, { power: 0, known: 0, foreign: 0 }); this.w.parser.recent = [];
      if (this.missed) { this.missed = false; this.features.fights = true; this.on.repaired?.(0); }
    }
    if (!this.tried && this.lines.length < KEEP) this.lines.push(line);
    this.w.feed(line);
    if (this.features.live && line.includes("PowerTaskList")) {
      this.v.feed(line);
      if (/PowerTaskList\W*\w*Power(?!List)\w*\W/.test(line) && !this.shownRe.test(line.trimEnd()) && ++this.unread === 200) { if (!this.tried) this.repair(); else this.off("live", "on-screen format changed"); return; }
    }
    const s = this.w.parser.stats, unread = s.foreign + (s.power - s.known);
    if (!this.tried && unread >= 200 && unread > 0.1 * (s.power + s.foreign)) this.repair();
  }
  /**
   * Two whole rounds without seeing a single fight means the "fight starts" marker is gone.
   * Counted from the first turn we saw: after a lost connection the log starts over in the middle of a match. Other modes have no fights. The next match gets a new chance.
   */
  checkFights() { const type = this.w?.parser.gameType; if (type && !/BATTLEGROUNDS/.test(type)) return; if (this.features.fights && (this.turn ?? 0) - this.from >= 4 && this.fights === 0) { this.missed = true; this.off("fights", "no fight seen in two rounds"); } }
  repair() {
    this.tried = true;
    const alt = this.spec.alternates ?? {}, max = Math.max(0, ...Object.values(alt).map((l) => l.length));
    for (let i = 0; i < max; i++) {
      const spec = { ...this.spec, ...Object.fromEntries(Object.entries(alt).filter(([, l]) => l[i]).map(([k, l]) => [k, l[i]])) };
      const quiet = new FightWatcher(spec);
      for (const l of this.lines) quiet.feed(l);
      const s = quiet.parser.stats;
      if (s.power >= 100 && s.known / s.power > 0.98 && s.foreign < 0.02 * s.power) {
        this.w = this.watcher(spec); this.v = this.screen(spec); this.unread = 0;
        const lines = this.lines; this.lines = [];
        for (const l of lines) { this.w.feed(l); this.v?.feed(l); }
        this.repaired = i + 1;
        this.on.repaired?.(this.repaired);
        return true;
      }
    }
    this.off("fights", "log format changed"); this.off("turns", "log format changed"); this.off("live", "log format changed");
    return false;
  }
  off(name, why) {
    if (!this.features[name]) return;
    this.features[name] = false;
    // Losing the on-screen stream alone still leaves odds at the start of each fight, so no notice is needed.
    this.on.broken?.({ quiet: name === "live", feature: name, message: UPDATING, why, shape: shape(this.w.parser.recent) });
  }
}
/** The outline of lines we could not read, with every name, number and card blanked. Safe to report. */
export const shape = (lines) => [...new Set(lines.slice(0, 200).map((l) => l.replace(/\[[^\]]*\]/g, "[..]").replace(/(Entity|Name|name)=.*?(?= \w+=|$)/g, "$1=*").replace(/\d+/g, "0").replace(/value=\S+/g, "value=*").replace(/[^\x20-\x7e]/g, "?").slice(0, 120)))].slice(0, 5);
