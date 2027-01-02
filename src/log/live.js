/**
 * Follows a game at the speed of the screen.
 *  - in the tavern: your board as it stands, against the last board you saw your next opponent play
 *  - in a fight: both boards after every swing, and whose swing is next
 * It reads only lines written as things are shown. The log knows each result early; this never looks.
 */
import { LogParser } from "./parser.js";
import { capOf, purse, rival, rivals, snapshot, standing } from "./fights.js";
import { slim } from "../builds/run.js";
import { counters } from "./counters.js";

export class LiveWatcher {
  /** on.phase("tavern"|"fight"|"over"), on.start(f), on.live(f), on.tavern(f), on.play({ card, turn }), on.buy({ card, turn }), on.foes(list), on.offer([{ card, locked }]), on.stats(s), on.shopping(x), on.over(end); f.from = the turn their board was last seen */
  constructor(spec, on = {}) {
    this.on = on;
    this.seen = new Map();
    this.parser = new LogParser({ ...spec, line: spec.shown }, {
      game: () => { this.dirty = true; this.seen.clear(); this.armed = false; this.f = null; this.phase = null; this.lastTavern = ""; this.lastFoes = ""; this.lastStats = ""; this.lastShop = ""; this.spells = null; if ((this.lastOffer ?? "[]") !== "[]") this.on.offer?.([]); this.lastOffer = "[]"; this.on.game?.(); this.set("tavern"); },
      fightArm: () => { if (!this.f) this.armed = true; },
      step: (v, p) => {
        if (v === "MAIN_START" && this.armed) this.begin(p);
        else if (v === "MAIN_ACTION" && !this.f) this.tavern(p);
        else if (v === "MAIN_END" && this.f) this.end();
        else if (v === "FINAL_GAMEOVER") { this.f = null; if (this.phase !== "over") this.on.over?.(standing(p)); this.set("over"); }
      },
      blockStart: (b, p) => {
        const e = p.ents.get(b.id);
        if (b.type === "PLAY" && !this.f && e?.cardId && e.tags.CONTROLLER === p.players[0]?.pid && (e.tags.CARDTYPE === "MINION" || e.tags.CARDTYPE === "BATTLEGROUND_SPELL")) this.on.play?.({ card: e.cardId, turn: (p.turn + 1) >> 1 });
        // Buying is dragging a card onto your hero. The game writes that as playing a hidden "Drag To Buy" card at what you bought.
        if (b.type === "PLAY" && !this.f && /^TB_BaconShop_DragBuy/.test(e?.cardId ?? "") && e.tags.CONTROLLER === p.players[0]?.pid) { const card = p.ents.get(b.target)?.cardId; if (card) this.on.buy?.({ card, turn: (p.turn + 1) >> 1 }); }
        if (this.armed && (b.type === "ATTACK" || b.key === "START_OF_COMBAT")) this.begin(p);
        if (!this.f || this.f.done) return;
        // A swing has landed. The fallen are still on the board, so the simulator plays out what their deaths cause.
        if (b.type === "DEATHS" && this.cur) {
          const c = this.cur, up = p.ents.get(c.id), alive = up?.tags.ZONE === "PLAY" && (up.tags.HEALTH ?? 0) > (up.tags.DAMAGE ?? 0);
          this.on.live?.(this.now(p, 1 - c.side, alive && c.n < c.wf ? c.id : null));
        }
        if (b.type !== "ATTACK") return;
        if (e?.tags.CARDTYPE === "HERO") { this.f.done = true; return; }
        if (e?.tags.CARDTYPE !== "MINION") return;
        const side = p.players.findIndex((x) => x.pid === e.tags.CONTROLLER), h = this.hit[side];
        if (side < 0) return;
        // Just before a swing is the only moment everything is settled: deaths, summons and buffs from the last one are done.
        if (this.cur) { const again = this.cur.id === e.id && this.cur.n < this.cur.wf; this.on.live?.(this.now(p, side, again ? e.id : null)); }
        if (this.cur?.id === e.id && this.cur.n < this.cur.wf) this.cur.n++;
        else { if (h.has(e.id)) h.clear(); h.add(e.id); this.cur = { id: e.id, side, n: 1, wf: e.tags.MEGA_WINDFURY ? 4 : e.tags.WINDFURY ? 2 : 1 }; }
      },
      change: (e, tag, v, old, p) => {
        if (!this.f || tag !== "ZONE" || old !== "PLAY" || v !== "GRAVEYARD" || e.tags.CARDTYPE !== "MINION") return;
        for (const m of p.board(e.tags.CONTROLLER)) if (m.id !== e.id) this.deaths.set(m.id, (this.deaths.get(m.id) ?? 0) + 1);
      },
      created: (e, p) => { (this.fresh ??= []).push(e); },
      blockEnd: () => { this.dirty = true; },
    });
    this.parser.flat = true;
  }
  /** Call when caught up with the log: looks at the tavern once, however much was read. */
  flush() {
    this.offer(this.parser);
    // What Bob has on offer says which tribes are in this match. During a fight those minions are the opponent's.
    if (this.fresh && !this.f && !this.armed) { for (const e of this.fresh) if (e.cardId && e.tags.CARDTYPE === "MINION" && e.tags.ZONE === "PLAY" && e.tags.CONTROLLER !== this.parser.players[0]?.pid) this.on.shop?.(e.cardId); this.fresh = null; }
    if (this.dirty) { this.dirty = false; this.tavern(this.parser); }
  }
  /** The heroes you can choose from, left to right. Empty again once you have chosen. A hero you swap for another shows up by itself. */
  offer(p) {
    const me = p.players[0]?.pid, on = this.phase && p.turn < 1 && p.ents.get(p.gameId)?.tags.STEP === "BEGIN_MULLIGAN";
    if (!on && this.lastOffer === "[]") return;
    const l = on ? [...p.ents.values()].filter((e) => e.cardId && e.tags.CARDTYPE === "HERO" && e.tags.ZONE === "HAND" && e.tags.CONTROLLER === me).sort((a, b) => a.tags.ZONE_POSITION - b.tags.ZONE_POSITION).map((e) => ({ card: e.cardId, locked: !!e.tags.BACON_LOCKED_MULLIGAN_HERO })) : [];
    const key = JSON.stringify(l);
    if (key !== this.lastOffer) { this.lastOffer = key; this.on.offer?.(l); }
  }
  feed(line) { if (line.includes("PowerTaskList")) this.parser.feed(line); }
  set(ph) { if (ph !== this.phase) { this.phase = ph; this.on.phase?.(ph); } }
  begin(p) {
    this.armed = false; this.fresh = null;
    if (p.players.length < 2) return; // the log was cut off at the front
    this.hit = [new Set(), new Set()]; this.deaths = new Map(); this.cur = null;
    this.f = { type: p.gameType, seed: p.ents.get(p.gameId)?.tags.GAME_SEED, turn: p.turn / 2, cap: capOf(p), sides: snapshot(p) };
    const foe = this.f.sides[1];
    if (foe.who) this.seen.set(foe.who, { turn: this.f.turn, side: foe });
    this.foes(p);
    this.set("fight");
    this.on.start?.(this.f);
  }
  now(p, turn, again) {
    const sides = snapshot(p);
    for (const s of sides) for (const m of s.minions) m.av = this.deaths.get(m.id) ?? 0;
    return { ...this.f, sides, resume: { turn, again, hit: [...this.hit[0], ...this.hit[1]] } };
  }
  /** Everyone still on the leaderboard, as the game itself shows them, with the last board you saw each one play. */
  foes(p) {
    const l = rivals(p).map((r) => ({ ...r, seen: this.seen.has(r.id) ? { turn: this.seen.get(r.id).turn, cards: this.seen.get(r.id).side.minions.map((m) => m.card), b: this.seen.get(r.id).side.minions.map(slim) } : null }));
    const key = JSON.stringify(l);
    if (key !== this.lastFoes) { this.lastFoes = key; this.on.foes?.(l); }
  }
  /** Your running totals. Only read in the tavern: during a fight the game switches some of them off for a moment. */
  count(p) {
    const s = counters(p); if (!s) return;
    if (this.spells?.turn !== s.turn) this.spells = { turn: s.turn, from: this.spells ? this.spells.now : s.cast };
    this.spells.now = s.cast; s.castNow = s.cast - this.spells.from;
    const key = JSON.stringify(s);
    if (key !== this.lastStats) { this.lastStats = key; this.on.stats?.(s); }
  }
  end() { this.armed = false; this.f = null; this.cur = null; this.set("tavern"); }
  /** Everything a buying decision needs. Apart from the odds, so a refresh doesn't start those over. */
  shop(p, me) {
    if (!this.on.shopping) return;
    const x = { turn: (p.turn + 1) / 2, cap: capOf(p), hero: me.hero, life: me.life, tier: me.tier, board: me.minions, hand: me.hand, ...purse(p) }, key = JSON.stringify(x);
    if (key !== this.lastShop) { this.lastShop = key; this.on.shopping(x); }
  }
  /** Your board now, their board then. Only sent on when something that matters has changed. */
  tavern(p) {
    if (this.f || this.armed || this.phase !== "tavern" || !p.players.length || p.turn < 1 || p.turn % 2 === 0) return;
    this.foes(p); this.count(p);
    const [me] = snapshot(p), heroE = [...p.ents.values()].find((e) => e.tags.CARDTYPE === "HERO" && e.tags.ZONE === "PLAY" && e.tags.CONTROLLER === p.players[0].pid);
    this.shop(p, me);
    const next = heroE?.tags.NEXT_OPPONENT_PLAYER_ID;
    if (!next) return;
    const turn = (p.turn + 1) / 2, old = this.seen.get(next), r = rival(p, next);
    const key = JSON.stringify([next, turn, capOf(p), me.life, me.tier, r, me.minions, me.auras, me.extras]);
    if (key === this.lastTavern) return;
    this.lastTavern = key;
    const foe = { minions: [], ...old?.side, hero: r?.hero ?? old?.side.hero ?? "", ghost: undefined, life: r?.life ?? old?.side.life ?? null, tier: r?.tier || old?.side.tier || me.tier };
    if (r && r.life <= 0) { foe.ghost = true; foe.life = null; }
    this.on.tavern?.({ type: p.gameType, turn, cap: capOf(p), sides: [me, foe], from: old?.turn });
  }
}
