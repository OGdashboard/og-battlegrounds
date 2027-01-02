import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { ENOUGH, HeroStats, Lobbies, cleanLobby, lobby, offered, plain } from "../src/builds/heroes.js"; import { shareLobbies } from "../src/builds/share.js"; import { heroes, table } from "../src/ops/heroes.js"; import { livePack } from "../src/ops/files.js"; import { LiveWatcher } from "../src/log/live.js"; import { LOG } from "../src/log/patterns.js"; import { newKeys } from "../src/pack/format.js";
const pack = livePack(), H = pack.heroes, tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "hr-"));
const end = (still, x = {}) => ({ place: still + 1, seed: 7, build: "1", type: "GT_BATTLEGROUNDS", table: H.slice(0, 8).map((hero, i) => ({ hero, place: i + 1, out: i >= still })), ...x });

test("heroes: a match gives all eight places, and says how many are still open", () => {
  assert.deepEqual(lobby(end(3)).h, H.slice(0, 8)); assert.equal(lobby(end(3)).in, 3); assert.equal(lobby(end(0)).in, 0); assert.equal(lobby(end(1)).in, 0);
  for (const x of [{ place: null }, { type: "GT_BATTLEGROUNDS_DUO" }, { seed: undefined }, { table: end(3).table.slice(1) }, { table: end(3).table.map((r, i) => ({ ...r, out: i === 0 })) }]) assert.equal(lobby(end(3, x)), null);
});
test("heroes: every skin counts as its hero, older numbers and the Naga Queen too", () => {
  const of = offered(pack), skins = Object.values(pack.cards).filter((c) => c.type === "hero" && /_SKIN_/.test(c.id)); assert.ok(skins.length > 600);
  const lost = [...new Set(skins.filter((c) => !of(c.id)).map((c) => plain(c.id)))]; assert.ok(lost.every((id) => !H.includes(id)), lost.join()); // heroes that are not in the game right now
  assert.equal(of("TB_BaconShop_HERO_16_SKIN_A"), "TB_BaconShop_HERO_16"); assert.equal(pack.cards[of("TB_BaconShop_HERO_44_SKIN_A")].name, "Sylvanas Windrunner"); assert.equal(of("BG22_HERO_007t"), "BG22_HERO_007"); assert.equal(of("NOPE"), null);
  assert.deepEqual(table([{ hero: "TB_BaconShop_HERO_44", n: 1, sum: 1, first: 1 }, { hero: of("TB_BaconShop_HERO_44_SKIN_A"), n: 1, sum: 4, first: 0 }], pack), { [of("TB_BaconShop_HERO_44_SKIN_A")]: [2, 2.5, 0.5] });
});
test("heroes: junk is refused, and nothing extra gets through", () => { const r = lobby(end(3)); for (const x of [null, { ...r, id: "x" }, { ...r, in: 1 }, { ...r, in: 9 }, { ...r, h: r.h.slice(1) }, { ...r, h: r.h.map(() => r.h[0]) }, { ...r, h: ["<b>", ...r.h.slice(1)] }]) assert.equal(cleanLobby(x), null); assert.deepEqual(cleanLobby({ ...r, name: "Bob" }), r); });
test("heroes: sent from the moment the app has said so, never after a no, each match once and without its time", async () => {
  const box = new Lobbies(tmp()), sent = [], a = { box, url: "https://x/", fetch: async (_, o) => { sent.push(JSON.parse(o.body)); return { ok: true }; } }, old = lobby(end(3)), r = lobby(end(3, { seed: 8 })); assert.ok(box.add(old, 100)); assert.ok(box.add(r, 300)); assert.equal(box.add(r), false);
  for (const pref of [{}, { heroes: null }, { heroes: false, toldHeroes: 1 }]) await shareLobbies({ ...a, pref }); assert.equal(sent.length, 0);
  for (let i = 0; i < 2; i++) await shareLobbies({ ...a, pref: { heroes: null, toldHeroes: 200 } }); assert.deepEqual(sent, [r]);
  await shareLobbies({ ...a, pref: { heroes: true } }); assert.deepEqual(sent, [r, old]); assert.equal(new Lobbies(path.dirname(box.file)).list[0].at, 300);
});
test("heroes: counted once a day, signed, and a fault never wipes what is there", async () => {
  const k = newKeys(), files = {}, a = { url: "https://x/", pack, priv: k.priv, write: (n, d) => { files[path.basename(n)] = Buffer.from(d); } }, say = (games, l) => async () => ({ ok: true, json: async () => ({ games, days: 90, heroes: l }) });
  const l = [{ hero: H[0], n: 40, sum: 150, first: 8 }, { hero: H[1], n: 40, sum: 190.5, first: 4 }, { hero: H[2], n: ENOUGH - 1, sum: 40, first: 9 }, { hero: "NOPE", n: 5, sum: 20, first: 0 }];
  const r = await heroes({ ...a, state: {}, fetch: say(50, l) }); assert.ok(r.published); assert.equal((await heroes({ ...a, state: r.state, fetch: say(60, l) })).published, undefined);
  const old = { ...r.state, at: 0 }; for (const f of [say(0, []), async () => ({ ok: false, status: 503 }), async () => { throw new Error("down"); }]) assert.deepEqual((await heroes({ ...a, state: old, fetch: f })).state, old);
  const get = async (u) => ({ ok: true, arrayBuffer: async () => files[path.basename(u.pathname)] }), mk = (keys, dir = tmp()) => new HeroStats({ dir, base: "https://x/", keys, fetch: get });
  assert.equal(await mk([newKeys().pub]).check(), false); const dir = tmp(), s = mk([k.pub], dir); assert.equal(await s.check(), true); assert.equal(await s.check(), false); assert.deepEqual(mk([k.pub], dir).h, s.h); assert.equal(s.h.NOPE, undefined);
  const o = s.offer([{ card: H[1] }, { card: H[0], locked: true }, { card: H[2] }, { card: H[3] }], pack); assert.deepEqual(o.map((x) => x.avg), ["4.76", "3.75", null, null]); assert.ok(o.every((x) => !x.best));
  assert.deepEqual(s.offer([{ card: H[1] }, { card: H[0] }], pack).map((x) => x.best), [false, true]);
});
test("heroes: impossible sums are dropped", () => assert.deepEqual(table([{ hero: H[0], n: 2, sum: 99, first: 0 }, { hero: H[1], n: 0, sum: 0, first: 0 }, { hero: H[2], n: 2, sum: 5, first: 3 }], pack), {}));
test("heroes: the choice shows left to right, follows a swap, and goes away once made", () => {
  const seen = [], w = new LiveWatcher(LOG, { offer: (l) => seen.push(l.map((x) => x.card + (x.locked ? "*" : "")).join()) }), say = (...l) => { for (const x of l) w.feed(`D 01:00:00.0000000 PowerTaskList.DebugPrintPower() - ${x}`); w.flush(); };
  const hero = (id, card, pos, ctrl = 1) => [`FULL_ENTITY - Updating [entityName=x id=${id} zone=HAND] CardID=${card}`, ...Object.entries({ CARDTYPE: "HERO", CONTROLLER: ctrl, ZONE: "HAND", ZONE_POSITION: pos }).map(([a, b]) => `    tag=${a} value=${b}`)];
  say("CREATE_GAME", "    GameEntity EntityID=1", "    tag=CARDTYPE value=GAME", "    Player EntityID=2 PlayerID=1", "    Player EntityID=3 PlayerID=9", "TAG_CHANGE Entity=GameEntity tag=STEP value=BEGIN_MULLIGAN");
  say(...hero(10, "B", 2), ...hero(11, "A", 1), ...hero(12, "X", 1, 9), "TAG_CHANGE Entity=[entityName=x id=10 zone=HAND] tag=BACON_LOCKED_MULLIGAN_HERO value=1"); w.flush();
  say("CHANGE_ENTITY - Updating Entity=[entityName=x id=11 zone=HAND] CardID=C"); say("TAG_CHANGE Entity=[entityName=x id=10 zone=HAND] tag=ZONE value=GRAVEYARD", "TAG_CHANGE Entity=[entityName=x id=11 zone=HAND] tag=ZONE value=PLAY");
  assert.deepEqual(seen, ["A,B*", "C,B*", ""]);
  // Hearthstone closed during the choice and started again: the old heroes must not stay up over the match.
  const start = ["CREATE_GAME", "    GameEntity EntityID=1", "    Player EntityID=2 PlayerID=1", "    Player EntityID=3 PlayerID=9"];
  say(...start, "TAG_CHANGE Entity=GameEntity tag=STEP value=BEGIN_MULLIGAN", ...hero(10, "D", 1)); say(...start, "TAG_CHANGE Entity=GameEntity tag=TURN value=1"); assert.deepEqual(seen.slice(3), ["D", ""]);
});
