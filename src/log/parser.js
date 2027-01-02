/** Turns Power.log lines into game events. Knows nothing about the screen or the network. */
const T = { "45": "HEALTH", "47": "ATK", "44": "DAMAGE", "49": "ZONE", "50": "CONTROLLER", "202": "CARDTYPE", "263": "ZONE_POSITION", "292": "ARMOR" };

export class LogParser {
  constructor(spec, on = {}) {
    this.on = on;
    this.setSpec(spec);
    this.reset();
  }
  setSpec(spec) {
    this.spec = spec;
    this.re = {};
    for (const [k, v] of Object.entries(spec)) if (typeof v === "string" && k !== "fightTag" && k !== "bgType") this.re[k] = new RegExp(v);
    this.stats = { power: 0, known: 0, foreign: 0, repaired: [] };
    this.recent = [];
  }
  reset() {
    this.ents = new Map();
    this.names = new Map();
    this.players = [];
    this.blocks = [];
    this.cur = null;
    this.gameId = 0;
    this.turn = 0;
    this.fight = null;
  }
  ref(s) {
    if (/^\d+$/.test(s)) return +s;
    const m = this.re.entityId.exec(s);
    if (m && s[0] === "[") return +m[1];
    if (s === "GameEntity") return this.gameId;
    if (this.names.has(s)) return this.names.get(s);
    return this.alias?.(s) ?? -1;
  }
  ent(id) {
    let e = this.ents.get(id);
    if (!e) this.ents.set(id, (e = { id, cardId: "", tags: {} }));
    return e;
  }
  feed(raw) {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    let m = this.re.line.exec(line);
    if (m) { this.indent = (m[1].length - m[1].trimStart().length) >> 2; return this.power(m[1].trim()); }
    if ((m = this.re.game.exec(line))) return this.meta(m[1].trim());
    // A power line we could not read. Remember it, so a changed format gets noticed and repaired.
    if (/GameState\W*\w*Power(?!List|Task)\w*\W/.test(line)) this.odd(line);
  }
  odd(line) {
    this.stats.foreign++;
    if (this.recent.length < 200) this.recent.push(line);
    this.on.odd?.(this);
  }
  meta(t) {
    let m;
    if ((m = this.re.build.exec(t))) this.build = m[1];
    else if ((m = this.re.gameType.exec(t))) this.gameType = m[1];
    else if ((m = this.re.playerName.exec(t))) {
      const p = this.players.find((x) => x.pid === +m[1]);
      if (p) { p.name = m[2]; this.names.set(m[2], p.id); }
    }
  }
  power(t) {
    const R = this.re, S = this.stats;
    S.power++;
    let m;
    if ((m = R.tag.exec(t))) { S.known++; if (this.cur) { const k = T[m[1]] ?? m[1], v = val(m[2]); this.cur.tags[k] = v; if (k === "TURN" && this.cur.id === this.gameId && v > 0) this.turn = v; /* back after a lost connection */ } return; }
    if ((m = R.change.exec(t))) {
      S.known++;
      const id = this.ref(m[1]), tag = T[m[2]] ?? m[2], v = val(m[3]);
      if (id < 0) return;
      const e = this.ent(id), old = e.tags[tag];
      e.tags[tag] = v;
      if (id === this.gameId) this.gameTag(tag, v);
      this.on.change?.(e, tag, v, old, this);
      return;
    }
    if ((m = R.full.exec(t))) { S.known++; this.cur = this.ent(+(m[1] ?? m[2])); if (m[3]) this.cur.cardId = m[3]; this.on.created?.(this.cur, this); return; }
    if ((m = R.show.exec(t))) { S.known++; const id = this.ref(m[1]); this.cur = id < 0 ? null : this.ent(id); if (this.cur && m[2]) this.cur.cardId = m[2]; return; }
    if ((m = R.block.exec(t))) { S.known++; this.sync(); const b = { type: m[1], id: this.ref(m[2]), key: /TriggerKeyword=(\w+)/.exec(t)?.[1] ?? "", target: +(/ Target=\[.*?\bid=(\d+)\b/.exec(t)?.[1] ?? 0), kids: [] }; this.blocks.push(b); this.cur = null; this.on.blockStart?.(b, this); return; }
    if (R.blockEnd.test(t)) { S.known++; this.sync(1); const b = this.blocks.pop(); this.cur = null; if (b) this.on.blockEnd?.(b, this); return; }
    if (R.create.test(t)) { S.known++; const g = this.on; this.reset(); g.game?.(this); return; }
    if ((m = R.gameEntity.exec(t))) { S.known++; this.gameId = +m[1]; this.cur = this.ent(this.gameId); return; }
    if ((m = R.player.exec(t))) { S.known++; const id = +m[1]; this.players.push({ id, pid: +m[2], name: "" }); this.cur = this.ent(id); return; }
    if (/^(META_DATA|Info\[|HIDE_ENTITY|SUB_SPELL|Source|Targets|SHUFFLE|RESET_GAME|VO_SPELL|CACHED_TAG|SELFDAMAGE|$)/.test(t)) { S.known++; return; }
  }
  /** Long actions are split over several chunks and not always closed. The indentation says how deep we really are. */
  sync(extra = 0) {
    // The on-screen stream prints everything flat, so there depth means nothing and is only kept from growing.
    if (this.flat) { if (this.blocks.length > 40) this.blocks.length = 0; return; }
    if (this.blocks.length > this.indent + extra) this.blocks.length = this.indent + extra;
  }
  gameTag(tag, v) {
    if (tag === "TURN") { this.turn = v; this.on.turn?.(v, this); }
    else if (tag === this.spec.fightTag && v === 1) this.on.fightArm?.(this);
    else if (tag === "STEP") this.on.step?.(v, this);
  }
  /** Minions on the table, by controller, left to right. */
  board(ctrl) {
    const out = [];
    for (const e of this.ents.values())
      if (e.tags.ZONE === "PLAY" && e.tags.CARDTYPE === "MINION" && e.tags.CONTROLLER === ctrl && (e.tags.ZONE_POSITION ?? 0) > 0) out.push(e);
    return out.sort((a, b) => a.tags.ZONE_POSITION - b.tags.ZONE_POSITION);
  }
}
const val = (s) => (/^-?\d+$/.test(s) ? +s : s);
