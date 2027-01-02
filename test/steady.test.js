/** Nothing that goes wrong around a match may stop the app, or the odds of the next one. */
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { Core } from "../src/app/core.js"; import { livePack } from "../src/ops/files.js"; import { newKeys, packUp, seal } from "../src/pack/format.js"; import { PackStore } from "../src/update/packs.js"; import { judge } from "../src/sim/judge.js"; import { forecast } from "../src/sim/forecast.js"; import { rng } from "../src/sim/engine.js";

const pack = livePack(), tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "steady-"));
const both = (l) => ["GameState", "PowerTaskList"].flatMap((w) => l.map((x) => `D 01:00:00.0000000 ${w}.DebugPrintPower() - ${x}`)), mode = (t) => `D 01:00:00.0000000 GameState.DebugPrintGame() - GameType=${t}`;
const ent = (id, card, type, ctrl, x) => [`FULL_ENTITY - Updating [entityName=x id=${id} zone=PLAY] CardID=${card}`, ...Object.entries({ CARDTYPE: type, CONTROLLER: ctrl, ZONE: "PLAY", ...x }).map(([a, b]) => `    tag=${a} value=${b}`)];
const head = (turn) => ["CREATE_GAME", "    GameEntity EntityID=1", "    tag=CARDTYPE value=GAME", ...(turn ? [`    tag=TURN value=${turn}`] : []), "    Player EntityID=2 PlayerID=1", "    Player EntityID=3 PlayerID=9", ...ent(10, "TB_BaconShop_HERO_94", "HERO", 1, { HEALTH: 30, PLAYER_TECH_LEVEL: 2, PLAYER_ID: 1, NEXT_OPPONENT_PLAYER_ID: 4 }), ...ent(11, "BG26_HERO_104", "HERO", 9, { HEALTH: 30, PLAYER_TECH_LEVEL: 1, PLAYER_ID: 4, PLAYER_LEADERBOARD_PLACE: 2 }), ...ent(20, "BG20_101", "MINION", 1, { ATK: 5, HEALTH: 5, ZONE_POSITION: 1 }), ...ent(30, "BG20_101", "MINION", 9, { ATK: 3, HEALTH: 4, ZONE_POSITION: 1 })];
const turn = (t) => both([`TAG_CHANGE Entity=GameEntity tag=TURN value=${t}`, "TAG_CHANGE Entity=GameEntity tag=STEP value=MAIN_ACTION"]), BG = "GT_BATTLEGROUNDS";
const app = () => {
  const d = tmp(), dir = path.join(d, "Logs/Hearthstone_2026_01_01_00_00_00"), file = path.join(dir, "Power.log"); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, "");
  const core = new Core({ logs: path.join(d, "Logs"), dir: path.join(d, "data"), base: "http://127.0.0.1:1/", keys: [], bundled: () => pack, sims: 200 }); core.poll();
  return { core, write: (l) => { fs.appendFileSync(file, l.join("\n") + "\n"); core.poll(); } };
};

test("a normal Hearthstone match is left alone, and Battlegrounds works after it", () => {
  const { core, write } = app(); write([...both(head()), mode("GT_RANKED")]); for (let t = 1; t < 10; t++) write(turn(t));
  assert.equal(core.view.notice, null); assert.equal(core.view.side, null); assert.equal(core.counts.logBroken, 0);
  write([...both(head()), mode(BG)]); write(turn(1)); assert.ok(core.view.side); assert.ok(core.view.odds);
});
test("back after a lost connection: the advice goes on, no false alarm", () => {
  const { core, write } = app(); write([...both(head(9)), mode(BG)]); assert.equal(core.view.side?.turn, 5); write(turn(10)); write(turn(11)); assert.equal(core.updating, undefined);
});
test("really no fights: it says so, and the next match gets a new chance", () => {
  const { core, write } = app(); write([...both(head()), mode(BG)]); for (let t = 1; t < 7; t++) write(turn(t));
  assert.ok(core.updating); write([...both(head()), mode(BG)]); assert.equal(core.updating, null); assert.equal(core.guard.features.fights, true);
});
test("a long pause is still the same match, so no update starts in it", () => {
  const { core, write } = app(); write([...both(head()), mode(BG)]); write(turn(1)); core.leave(); assert.equal(core.inMatch, false);
  write(both(["TAG_CHANGE Entity=10 tag=DAMAGE value=1"])); assert.equal(core.inMatch, true); assert.equal(core.view.phase, "tavern"); assert.ok(core.view.side);
});
test("one error while reading costs one line, not the match", () => {
  const { core, write } = app(); let n = 0; core.on("view", () => { if (n++ < 3) throw new Error("window hiccup"); });
  const feed = core.guard.feed.bind(core.guard); let k = 0; core.guard.feed = (x) => { if (k++ === 2) throw new Error("bad line"); feed(x); };
  write([...both(head()), mode(BG), ...turn(1)]); assert.equal(core.guard.v.parser.players.length, 2); assert.ok(core.view.side);
});
test("a match whose log is unreadable does not spoil the next one", () => {
  const { core, write } = app(); write([...both(head()), mode(BG), ...Array.from({ length: 400 }, (_, i) => `D 01:00:00.0000000 GameState.DebugPrintPower[${i}] damaged`)]); assert.ok(core.updating);
  write([...both(head()), mode(BG)]); write(turn(1)); assert.equal(core.updating, null); assert.ok(core.view.side); assert.ok(core.view.odds);
});
test("a log cut off at the front", () => { const { core, write } = app(), notes = []; core.on("note", (m) => notes.push(m)); write(both(["TAG_CHANGE Entity=GameEntity tag=2022 value=1", "TAG_CHANGE Entity=GameEntity tag=STEP value=MAIN_START", "BLOCK_END"])); assert.deepEqual(notes, []); });

const k = newKeys(), u = packUp({ ...pack, build: "999999" }), note = seal("pack", { seq: 5, build: "999999", file: "x.pack", sha256: u.sha256, size: u.size }, k.priv);
const store = (x) => { const s = new PackStore({ dir: path.join(tmp(), "data"), base: "http://x/", keys: [k.pub], bundled: () => pack, fetch: async (url) => ({ ok: true, arrayBuffer: async () => (/latest/.test(url) ? Buffer.from(note) : u.file) }), ...x }); s.load(); return s; };
test("a disk that refuses to write does not stop new card data", async () => { const s = store(); s.write = () => { throw new Error("EPERM"); }; assert.equal(await s.check(), "updated"); assert.equal(s.pack.build, "999999"); s.save(); });
test("card data that breaks fights during a match is dropped when the match ends", async () => {
  let busy = false; const s = store({ busy: () => busy }); await s.check(); busy = true; for (let i = 0; i < 3; i++) s.problem(new Error("fight")); assert.equal(s.pack.build, "999999");
  busy = false; s.apply(); assert.equal(s.pack.build, pack.build); assert.equal(await s.check(), "current");
});

test("any card in any board: an answer, in time", () => {
  const r = rng(11), pick = (l) => l[Math.floor(r() * l.length)], odd = Object.keys(pack.fx), all = Object.values(pack.cards).filter((c) => c.type === "minion").map((c) => c.id), heroes = Object.values(pack.cards).filter((c) => c.draft).map((c) => c.id); let id = 1;
  const side = () => ({ hero: pick(heroes), life: 20, tier: 5, hand: [], auras: [], extras: [{ card: pick(odd), n1: 2, n2: 2 }], minions: Array.from({ length: Math.floor(r() * 8) }, () => ({ id: id++, card: pick(r() < 0.8 ? odd : all), atk: Math.floor(r() * 900), hp: 1 + Math.floor(r() * 900), ...(r() < 0.3 && { REBORN: 1 }), ...(r() < 0.3 && { DIVINE_SHIELD: 1 }), ...(r() < 0.3 && { ench: [pick(odd)] }) })) });
  const slow = [];
  for (let i = 0; i < 250; i++) { const f = { type: BG, turn: 1 + (i % 16), sides: [side(), side()], ...(i % 2 && i % 16 > 3 && { from: 2 }) }, t = performance.now(), j = (i % 2 ? forecast : judge)(f, pack, { n: 3000, ms: 60 }); slow.push(performance.now() - t); if (j) assert.ok(Math.abs(j.win + j.tie + j.loss - 1) < 1e-6); }
  assert.ok(slow.sort((a, b) => a - b)[200] < 400);
});
