/**
 * Plays one Battlegrounds fight out, many times, and counts the results.
 * It only knows generic moves (attack, die, summon, buff...). What each card does arrives as data from the pack.
 */
import { custom } from "./custom/index.js";

export const rng = (seed) => () => { // mulberry32: small, fast, repeatable
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const MAX = 7, LIMIT = 600;

/** Log or editor minion -> engine minion. */
export function prepare(side, pack) {
  return (side.map ? side : side.minions).map((m) => {
    const c = pack.cards[m.card] ?? {}, fx = [...(pack.fx[m.card]?.fx ?? [])];
    for (const e of m.ench ?? []) for (const f of pack.fx[e]?.fx ?? []) fx.push(f);
    return {
      id: m.id, avSeen: m.av ?? 0, card: m.card, atk: m.atk, hp: m.hp, tier: c.tier ?? 1, races: c.races ?? [], live: [m.TAG_SCRIPT_DATA_NUM_1, m.TAG_SCRIPT_DATA_NUM_2, m.TAG_SCRIPT_DATA_NUM_3, m.TAG_SCRIPT_DATA_NUM_4].map((x, i) => x ?? c.n?.[i] ?? 0),
      ds: !!m.DIVINE_SHIELD, taunt: !!m.TAUNT, reborn: !!m.REBORN, wf: m.MEGA_WINDFURY ? 4 : m.WINDFURY ? 2 : 1, venom: !!m.VENOMOUS, poison: !!m.POISONOUS, stealth: !!m.STEALTH, resil: !!m.KEYWORD_RESILIENT, fx,
    };
  });
}

class Fight {
  constructor(a, b, pack, rand, opt = {}) {
    this.pack = pack; this.r = rand;
    this.s = [a, b].map((l, i) => ({ i, m: l.map((x) => this.copy(x, i)), aura: {}, turn: 0, fx: opt.heroFx?.[i] ?? [], hand: opt.hands?.[i] ?? [], gem: opt.gems?.[i] ?? [1, 1] }));
    opt.auras?.forEach((a, i) => { for (const [race, v] of Object.entries(a)) this.s[i].aura[race] = [...v]; });
    this.dying = false;
    this.resume = opt.resume;
    if (this.resume) for (const s of this.s) for (const x of s.m) {
      x.hit = this.resume.hit.includes(x.id);
      x.fx.forEach((f, i) => { if (f.on === "avenge") (x.avs ??= {})[i] = x.avSeen % Math.max(1, this.val(f.every, x)); });
    }
  }
  copy(x, side) { return { ...x, side, max: x.max ?? x.hp, hit: false, dead: false, av: 0 }; }
  pick(l) { return l.length ? l[Math.floor(this.r() * l.length)] : undefined; }
  val(x, src) { return typeof x === "string" ? src.live[+x[1]] ?? 0 : x ?? 0; }
  alive(i) { return this.s[i].m.filter((x) => !x.dead && x.hp > 0); }
  is(m, race) { return !race || m.races.includes(race) || m.races.includes("All"); }

  run() {
    let turn;
    if (this.resume) {
      // Picking a fight up half way: what starts a fight has happened already, and we know whose swing is next.
      this.deaths();
      turn = this.resume.turn;
      const m = this.resume.again && [...this.s[0].m, ...this.s[1].m].find((x) => x.id === this.resume.again);
      if (m) this.swing(m, m.wf - 1);
    } else { this.start(); turn = this.first(); }
    for (let k = 0, idle = 0; k < LIMIT && idle < 2; k++) {
      if (!this.alive(0).length || !this.alive(1).length) break;
      const at = this.next(turn);
      if (at) { this.swing(at); idle = 0; } else idle++;
      turn = 1 - turn;
    }
    const [x, y] = [this.alive(0), this.alive(1)];
    const sum = (l) => l.reduce((t, m) => t + m.tier, 0);
    return x.length && !y.length ? sum(x) : y.length && !x.length ? -sum(y) : 0;
  }
  first() { const [a, b] = [this.alive(0).length, this.alive(1).length]; return a === b ? (this.r() < 0.5 ? 0 : 1) : a > b ? 0 : 1; }
  start() {
    const order = this.first() === 0 ? [0, 1] : [1, 0];
    for (const i of order) for (const f of this.s[i].fx) if (f.on === "soc") this.act(f, { side: i, hero: true, live: f.live ?? [0, 0, 0, 0] });
    for (const i of order) for (const h of this.s[i].hand) for (const f of h.fx) if (f.hand && f.on === "soc" && this.alive(i).length < MAX) {
      const y = this.copy({ ...h, atk: h.atk * f.x, hp: h.hp * f.x }, i);
      this.place(y, this.s[i].m.length, true);
    }
    // Both sides take turns, left to right.
    const q = order.map((i) => [...this.s[i].m]);
    while (q[0].length || q[1].length) for (const l of q) { const m = l.shift(); if (m && m.hp > 0 && !m.dead) this.fire(m, "soc"); }
    this.deaths();
  }
  next(i) {
    const s = this.s[i], can = s.m.filter((x) => x.hp > 0 && !x.dead && x.atk > 0);
    if (!can.length) return;
    let m = can.find((x) => !x.hit);
    if (!m) { for (const x of s.m) x.hit = false; m = can[0]; }
    m.hit = true;
    return m;
  }
  swing(m, from = 0) {
    for (let k = from; k < m.wf; k++) {
      if (m.dead || m.hp <= 0) return;
      const foes = this.alive(1 - m.side).filter((x) => !x.stealth);
      const t = this.pick(foes.some((x) => x.taunt) ? foes.filter((x) => x.taunt) : foes);
      if (!t) return;
      m.stealth = false;
      this.target = t;
      this.fire(m, "rally");
      if (m.dead || m.hp <= 0) { this.deaths(); return; }
      const around = m.fx.some((f) => f.op === "cleave") ? this.beside(t) : [];
      const before = t.hp, back = t.atk;
      const hit = m.atk;
      this.hurt(t, hit, m, true);
      for (const x of around) this.hurt(x, hit, m, false);
      if (back > 0) this.hurt(m, back, t, false);
      if (t.hp <= 0) {
        const ex = m.fx.find((f) => f.op === "excess"), over = hit - before;
        if (ex && over > 0) { const n = this.beside(t).filter((x) => x.hp > 0); for (const x of ex.both ? n : [this.pick(n)].filter(Boolean)) this.hurt(x, over, m, false); }
      }
      this.target = null;
      this.deaths();
    }
  }
  beside(t) { const l = this.s[t.side].m, i = l.indexOf(t); return [l[i - 1], l[i + 1]].filter((x) => x && !x.dead); }
  hurt(t, n, src, attacked) {
    if (n <= 0 || t.dead) return;
    if (t.ds) { t.ds = false; for (const x of this.alive(t.side)) this.fire(x, "shieldLost"); return; }
    if (attacked && t.resil) n = Math.ceil(n / 2); // "Takes half damage when attacked", rounded up: seen in real logs.
    t.hp -= n;
    t.by = src;
    if (src?.poison) t.hp = Math.min(t.hp, 0);
    else if (src?.venom) { t.hp = Math.min(t.hp, 0); src.venom = false; }
  }
  deaths() {
    if (this.dying) return;
    this.dying = true;
    for (let guard = 0; guard < 60; guard++) {
      const down = [...this.s[0].m, ...this.s[1].m].filter((x) => x.hp <= 0 && !x.dead);
      if (!down.length) break;
      for (const x of down) x.dead = true;
      for (const x of down) {
        for (const y of this.alive(x.side)) {
          this.fire(y, "ally died");
          if (x.fx.some((f) => f.on === "dr")) this.fire(y, "drDied");
        }
        for (const y of this.alive(x.side)) for (const f of y.fx) if (f.on === "avenge") { const c = (y.avs ??= {}), key = y.fx.indexOf(f); c[key] = (c[key] ?? 0) + 1; if (c[key] >= this.val(f.every, y)) { c[key] = 0; this.act(f, y); } }
      }
      for (const x of down) this.rattle(x);
      for (const x of down) {
        const l = this.s[x.side].m, i = l.indexOf(x);
        if (i < 0) continue;
        l.splice(i, 1);
        if (x.reborn && l.length < MAX) {
          const c = this.pack.cards[x.card] ?? {};
          const y = this.fresh(x.card, x.side, c.atk ?? 1, 1);
          y.reborn = false; y.fx = x.fx; y.live = x.live;
          this.place(y, i);
        }
      }
    }
    this.dying = false;
  }
  rattle(x) {
    if (!x.fx.some((f) => f.on === "dr")) return;
    const extra = this.alive(x.side).reduce((n, y) => Math.max(n, ...y.fx.filter((f) => f.op === "drExtra").map((f) => f.n), 0), 0) + this.s[x.side].fx.filter((f) => f.op === "drExtra").reduce((n, f) => n + f.n, 0);
    for (let k = 0; k <= extra; k++) for (const f of x.fx) if (f.on === "dr") this.act(f, x);
  }
  fire(m, on) { for (const f of m.fx) if (f.on === on) this.act(f, m); }
  fresh(card, side, atk, hp) {
    const c = this.pack.cards[card] ?? {}, k = new Set(c.kw ?? []);
    return this.copy({ card, atk, hp, tier: c.tier ?? 1, races: c.races ?? [], live: c.n ?? [0, 0, 0, 0], ds: k.has("ds"), taunt: k.has("taunt"), reborn: k.has("reborn"), wf: k.has("wf") ? 2 : 1, venom: k.has("venom"), poison: k.has("poison"), stealth: k.has("stealth"), resil: false, fx: this.pack.fx[card]?.fx ?? [] }, side);
  }
  place(y, i, asIs) {
    const s = this.s[y.side];
    s.m.splice(i, 0, y);
    if (!asIs) for (const [race, a] of Object.entries(s.aura)) if (this.is(y, race)) { y.atk += a[0]; y.hp += a[1]; }
    for (const m of this.alive(y.side)) for (const f of m.fx) if (f.on === "summoned" && m !== y && this.is(y, f.race)) this.act(f, m, y);
  }
  give(m, atk, hp, kw) {
    m.atk += atk; m.hp += hp;
    for (const k of [].concat(kw ?? [])) if (k === "wf") m.wf = Math.max(m.wf, 2); else m[k] = true;
  }
  act(f, m, other) {
    const v = (x) => this.val(x, m), mine = () => this.alive(m.side);
    switch (f.op) {
      case "summon": {
        const l = this.s[m.side].m;
        let i = l.indexOf(m) + 1;
        for (let k = 0; k < f.n; k++) {
          // A minion that is on its way out no longer takes up room.
          if (l.filter((x) => !x.dead).length >= MAX) break;
          const y = this.fresh(f.card, m.side, v(f.atk), v(f.hp));
          this.give(y, 0, 0, f.kw);
          this.place(y, i++);
        }
        break;
      }
      case "buff": {
        let l = f.who === "self" ? [m] : mine().filter((x) => this.is(x, f.race) && !(f.other && x === m) && !(f.lacks && x[f.kw]));
        if (f.who === "random") l = [this.pick(l)].filter(Boolean);
        for (const x of l) this.give(x, v(f.atk), v(f.hp), f.kw);
        break;
      }
      case "aura": {
        const a = (this.s[m.side].aura[f.race] ??= [0, 0]);
        a[0] += v(f.atk); a[1] += v(f.hp);
        for (const x of mine()) if (this.is(x, f.race)) this.give(x, v(f.atk), v(f.hp));
        break;
      }
      case "gems": {
        const g = this.s[m.side].gem, k = v(f.n);
        for (const x of f.who === "self" ? [m] : mine().filter((x) => this.is(x, f.race) && !(f.other && x === m))) this.give(x, g[0] * k, g[1] * k);
        break;
      }
      case "handCopy": break; // done in start(), from the hand
      case "leftKeywords": { const x = mine()[0]; if (x) this.give(x, 0, 0, f.kw); break; }
      case "aoe": for (const x of [...this.alive(0), ...this.alive(1)]) if (x !== m) this.hurt(x, v(f.n), m, false); this.deaths(); break;
      case "snipe": for (let k = 0; k < f.times; k++) { const l = this.alive(1 - m.side), h = Math.max(...l.map((x) => x.hp)); const t = this.pick(l.filter((x) => x.hp === h)); if (t) this.hurt(t, m.atk, m, false); } break;
      case "revenge": if (m.by && !m.by.dead) m.by.hp = Math.min(m.by.hp, 0); break;
      case "triggerLeft": { const x = mine().find((y) => y !== m && y.fx.some((g) => g.on === "dr")); if (x) for (let k = 0; k < f.times; k++) this.rattle(x); break; }
      case "targetAttack": if (this.target) m.atk += this.target.atk; break;
      case "strip": if (this.target) for (const k of f.kw) this.target[k] = false; break;
      case "multiply": other.atk *= f.x; if (f.hp) other.hp *= f.x; break;
      case "buffIt": this.give(other, v(f.atk), v(f.hp)); break;
      case "later": case "drExtra": case "cleave": case "excess": break;
      default: custom[f.op]?.(this, f, m, other);
    }
  }
}

/**
 * Runs the fight `n` times. Same seed, same answer.
 * With `heroes` ([{ life, tier }, ...]) it also counts killing blows. Damage is the winner's tavern tier plus the tiers
 * of what is left standing, held to `cap` early in the game.
 */
export function simulate(a, b, pack, { n = 2000, seed = 1, heroes, cap, ms, least = 400, ...opt } = {}) {
  const r = rng(seed), out = { win: 0, tie: 0, loss: 0, kill: 0, die: 0, dealt: 0, taken: 0, n }, hits = [{}, {}]; // how often each amount of damage came up: yours, theirs
  const hit = (left, side) => Math.min(cap ?? Infinity, left + (heroes?.[side]?.tier ?? 0));
  // With a time limit, big boards settle for fewer runs instead of a late answer. Never fewer than `least`.
  const stop = ms ? performance.now() + ms : Infinity;
  for (let k = 0; k < n; k++) {
    if (ms && k >= Math.min(least, n) && k % Math.min(50, least) === 0 && performance.now() > stop) { out.n = n = k; break; }
    const x = new Fight(a, b, pack, r, opt).run();
    if (x > 0) { const d = hit(x, 0); out.win++; out.dealt += d; hits[0][d] = (hits[0][d] ?? 0) + 1; if (heroes?.[1]?.life != null && d >= heroes[1].life) out.kill++; }
    else if (x < 0) { const d = hit(-x, 1); out.loss++; out.taken += d; hits[1][d] = (hits[1][d] ?? 0) + 1; if (heroes?.[0]?.life != null && d >= heroes[0].life) out.die++; }
    else out.tie++;
  }
  out.dealt = out.win ? out.dealt / out.win : 0;
  out.taken = out.loss ? out.taken / out.loss : 0;
  for (const k of ["win", "tie", "loss", "kill", "die"]) out[k] /= n;
  for (const h of hits) for (const d in h) h[d] /= n;
  return { ...out, hits };
}
export { Fight };
