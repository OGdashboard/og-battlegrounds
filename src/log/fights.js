/** Watches a LogParser and hands back each fight: both boards at the start, and who won. No player names are kept. */
import { LogParser } from "./parser.js";

const KEYS = ["DIVINE_SHIELD", "TAUNT", "REBORN", "POISONOUS", "VENOMOUS", "WINDFURY", "MEGA_WINDFURY", "STEALTH", "PREMIUM", "KEYWORD_RESILIENT", "IMMUNE", "CANT_ATTACK", "TAG_SCRIPT_DATA_NUM_1", "TAG_SCRIPT_DATA_NUM_2", "TAG_SCRIPT_DATA_NUM_3", "TAG_SCRIPT_DATA_NUM_4", "CARDRACE", "TECH_LEVEL", "1068", "AVENGE", "DEATHRATTLE", "BACON_RALLY", "TRIGGER_VISUAL"];

const minion = (p, e, enchants) => {
  const m = { id: e.id, card: e.cardId, atk: e.tags.ATK ?? 0, hp: (e.tags.HEALTH ?? 0) - (e.tags.DAMAGE ?? 0) };
  for (const k of KEYS) if (e.tags[k]) m[k] = e.tags[k];
  const en = enchants.get(e.id);
  if (en) m.ench = [...new Set(en)].sort();
  return m;
};

/** The hero a side fights with: how much it can lose, and how hard its tavern hits. */
const heroOf = (own) => own.filter((e) => e.tags.CARDTYPE === "HERO" && e.tags.ZONE === "PLAY").pop();
const life = (e) => (e ? Math.max(0, (e.tags.HEALTH ?? 0) - (e.tags.DAMAGE ?? 0)) + (e.tags.ARMOR ?? 0) : null);
/** Most damage one fight can do right now, or null for no limit. */
export const capOf = (p) => { const g = p.ents.get(p.gameId)?.tags ?? {}; return g.BACON_COMBAT_DAMAGE_CAP_ENABLED ? g.BACON_COMBAT_DAMAGE_CAP ?? null : null; };
/** A player as the leaderboard knows them. */
export function rival(p, pid) {
  const e = [...p.ents.values()].find((x) => x.tags.CARDTYPE === "HERO" && x.tags.PLAYER_ID === pid && x.tags.PLAYER_LEADERBOARD_PLACE);
  return e ? { hero: e.cardId, life: life(e), tier: e.tags.PLAYER_TECH_LEVEL ?? 1 } : null;
}

/** Your Gold, what the upgrade costs, and the minions on offer. Gold and price are left out when the log doesn't say. */
export function purse(p) {
  const me = p.players[0], t = p.ents.get(me?.id)?.tags ?? {}, shop = [], out = {};
  for (const e of p.ents.values()) {
    if (e.tags.ZONE !== "PLAY" || !e.cardId) continue;
    if (e.tags.CARDTYPE === "MINION" && e.tags.CONTROLLER !== me?.pid) shop.push({ card: e.cardId, atk: e.tags.ATK ?? 0, hp: e.tags.HEALTH ?? 0 });
    else if (/^TB_BaconShopTechUp\d+_Button$/.test(e.cardId) && Number.isFinite(e.tags.COST)) out.price = e.tags.COST;
  }
  if (Number.isFinite(t.RESOURCES)) out.gold = Math.max(0, t.RESOURCES + (t.TEMP_RESOURCES ?? 0) - (t.RESOURCES_USED ?? 0));
  return { ...out, shop };
}

/** All opponents on the leaderboard, best place first. `next` marks who you fight next. */
export function rivals(p) {
  const me = p.players[0]?.pid, out = new Map(), own = [...p.ents.values()].find((e) => e.tags.CARDTYPE === "HERO" && e.tags.ZONE === "PLAY" && e.tags.CONTROLLER === me);
  for (const e of p.ents.values()) if (e.tags.CARDTYPE === "HERO" && e.tags.PLAYER_LEADERBOARD_PLACE && e.tags.PLAYER_ID !== me && !out.has(e.tags.PLAYER_ID))
    out.set(e.tags.PLAYER_ID, { id: e.tags.PLAYER_ID, hero: e.cardId, life: life(e), tier: e.tags.PLAYER_TECH_LEVEL ?? 1, place: e.tags.PLAYER_LEADERBOARD_PLACE, triples: e.tags.PLAYER_TRIPLES ?? 0, next: own?.tags.NEXT_OPPONENT_PLAYER_ID === e.tags.PLAYER_ID });
  return [...out.values()].sort((a, b) => a.place - b.place);
}
/**
 * Where you finished. Once you are out, the game gives you a stand-in hero that moves up a place, so the fallen one is asked.
 * First place counts only with everyone else out: leaving early is not a win.
 */
export function standing(p) {
  const me = p.players[0]?.pid, own = [...p.ents.values()].filter((e) => e.tags.CARDTYPE === "HERO" && e.tags.PLAYER_ID === me && e.tags.PLAYER_LEADERBOARD_PLACE);
  const fell = own.find((e) => e.tags.ZONE === "GRAVEYARD" && life(e) <= 0), up = own.find((e) => e.tags.ZONE === "PLAY"), others = rivals(p);
  const place = fell ? fell.tags.PLAYER_LEADERBOARD_PLACE : up?.tags.PLAYER_LEADERBOARD_PLACE === 1 && others.length && others.every((r) => r.life <= 0) ? 1 : null;
  const hero = (fell ?? up)?.cardId ?? "";
  // Everyone's place, for the hero averages. No player names: heroes only.
  const table = place ? [{ hero, place, out: !!fell }, ...others.map((r) => ({ hero: r.hero, place: r.place, out: r.life <= 0 }))] : [];
  return { place, hero, seed: p.ents.get(p.gameId)?.tags.GAME_SEED, table };
}

export function snapshot(p) {
  const enchants = new Map();
  for (const e of p.ents.values()) if (e.tags.CARDTYPE === "ENCHANTMENT" && e.tags.ZONE === "PLAY" && e.tags.ATTACHED && e.cardId) {
    if (!enchants.has(e.tags.ATTACHED)) enchants.set(e.tags.ATTACHED, []);
    enchants.get(e.tags.ATTACHED).push(e.cardId);
  }
  return p.players.map(({ pid, id }) => {
    const own = [...p.ents.values()].filter((e) => e.tags.CONTROLLER === pid);
    const inPlay = own.filter((e) => e.tags.ZONE === "PLAY");
    const pl = p.ents.get(id)?.tags ?? {}, hero = heroOf(own), ghost = /KelThuzad/.test(hero?.cardId ?? "");
    return {
      pid, who: hero?.tags.PLAYER_ID, life: ghost ? null : life(hero), ...(ghost && { ghost }),
      minions: p.board(pid).map((e) => minion(p, e, enchants)),
      hand: own.filter((e) => e.tags.ZONE === "HAND").map((e) => (e.tags.CARDTYPE === "MINION" && e.cardId ? minion(p, e, enchants) : { card: e.cardId || "?" })),
      hero: hero?.cardId ?? "",
      tier: hero?.tags.PLAYER_TECH_LEVEL || pl.PLAYER_TECH_LEVEL || 1,
      extras: inPlay.filter((e) => !["MINION", "HERO", "ENCHANTMENT", "PLAYER", "GAME"].includes(e.tags.CARDTYPE) && e.cardId).map((e) => ({ card: e.cardId, type: e.tags.CARDTYPE, n1: e.tags.TAG_SCRIPT_DATA_NUM_1, n2: e.tags.TAG_SCRIPT_DATA_NUM_2 })),
      secrets: own.filter((e) => e.tags.ZONE === "SECRET" && e.cardId).map((e) => e.cardId),
      auras: own.filter((e) => e.tags.CARDTYPE === "ENCHANTMENT" && e.tags.ATTACHED === id && e.tags.ZONE === "PLAY" && e.cardId).map((e) => ({ card: e.cardId, n1: e.tags.TAG_SCRIPT_DATA_NUM_1 ?? 0, n2: e.tags.TAG_SCRIPT_DATA_NUM_2 ?? 0 })),
    };
  });
}

export class FightWatcher {
  /** on.fight(f) at the start (no result yet); on.result(f) once it is over; on.phase("tavern"|"fight"|"over"). */
  constructor(spec, on = {}) {
    this.on = on;
    this.f = null;
    this.armed = false;
    this.parser = new LogParser(spec, {
      game: () => { this.f = null; this.armed = false; this.game = (this.game ?? 0) + 1; on.phase?.("tavern"); },
      fightArm: () => { this.armed = true; },
      step: (v, p) => {
        if (this.armed && v === "MAIN_START") this.begin(p);
        if (this.f && v === "MAIN_END") this.finish(p);
        if (v === "FINAL_GAMEOVER") on.phase?.("over");
      },
      blockStart: (b, p) => {
        const src = p.ents.get(b.id);
        if (this.armed && (b.type === "ATTACK" || b.key === "START_OF_COMBAT")) this.begin(p);
        if (!this.f) return;
        b.src = src?.cardId ?? "";
        b.ctrl = src?.tags.CONTROLLER;
        b.golden = src?.tags.PREMIUM ? 1 : 0;
        b.n = [src?.tags.TAG_SCRIPT_DATA_NUM_1 ?? 0, src?.tags.TAG_SCRIPT_DATA_NUM_2 ?? 0, src?.tags.ATK ?? 0];
        b.sum = []; b.buff = {};
        // The winner's hero swings at the end. That is the only honest sign of who won:
        // by the end of the turn the game has already put the player's own board back.
        if (b.type === "ATTACK" && src?.tags.CARDTYPE === "HERO") { this.f.won = src.tags.CONTROLLER; this.f.left = this.count(p); this.f.tiers = p.players.map(({ pid }) => p.board(pid).filter((e) => (e.tags.HEALTH ?? 0) > (e.tags.DAMAGE ?? 0)).reduce((t, e) => t + (e.tags.TECH_LEVEL ?? 1), 0)); this.f.dmg = src.tags.ATK ?? 0; return; }
        if (b.type === "ATTACK") { b.target = p.ents.get(this.gameDef(p))?.cardId; this.f.trace.push(b); }
        else if (b.type === "TRIGGER" && b.src && !/^TB_|^PET|Bacon/i.test(b.src)) this.f.trace.push(b);
      },
      change: (e, tag, v, old, p) => {
        if (!this.f || !p.blocks.length) return;
        const b = p.blocks[p.blocks.length - 1];
        if (!b.sum) return;
        if (tag === "ZONE" && v === "PLAY" && e.tags.CARDTYPE === "MINION" && old !== "PLAY") b.sum.push([e.cardId, e.tags.CONTROLLER, e.id]);
        if ((tag === "ATK" || tag === "HEALTH") && e.tags.CARDTYPE === "MINION" && e.tags.ZONE === "PLAY") {
          const d = (b.buff[e.id] ??= [0, 0, e.tags.CONTROLLER]);
          d[tag === "ATK" ? 0 : 1] += v - (old ?? 0);
        }
        if (tag === "DIVINE_SHIELD" && v === 1 && e.tags.ZONE === "PLAY") (b.shield ??= []).push(e.id);
        if (tag === "REBORN" && v === 1 && e.tags.ZONE === "PLAY") (b.reborn ??= []).push(e.id);
      },
      created: (e, p) => { if (this.f && p.blocks.length) (p.blocks[p.blocks.length - 1].made ??= []).push(e); },
      blockEnd: (b) => {
        for (const e of b.made ?? []) if (b.sum && e.tags.CARDTYPE === "MINION" && e.tags.ZONE === "PLAY" && !b.sum.some((x) => x[2] === e.id)) b.sum.push([e.cardId, e.tags.CONTROLLER, e.id]);
        delete b.made;
      },
    });
  }
  count(p) { return p.players.map(({ pid }) => p.board(pid).filter((e) => (e.tags.HEALTH ?? 0) > (e.tags.DAMAGE ?? 0)).length); }
  gameDef(p) { return p.ents.get(p.gameId)?.tags.PROPOSED_DEFENDER ?? -1; }
  begin(p) {
    this.armed = false;
    if (p.players.length < 2) return; // the log was cut off at the front
    this.f = { game: this.game, build: p.build, type: p.gameType, seed: p.ents.get(p.gameId)?.tags.GAME_SEED, turn: p.turn / 2, cap: capOf(p), sides: snapshot(p), trace: [] };
    this.on.phase?.("fight");
    this.on.fight?.(this.f);
  }
  finish(p) {
    const f = this.f;
    this.f = null;
    f.result = f.won === undefined ? "tie" : f.won === p.players[0].pid ? "win" : "loss";
    f.left ??= [0, 0];
    this.on.result?.(f);
    this.on.phase?.("tavern");
  }
  feed(line) { this.parser.feed(line); }
}
