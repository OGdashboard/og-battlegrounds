import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { gunzipSync } from "node:zlib";
import { cleanTable, rank, rate, tally } from "../src/builds/buys.js"; import { Games } from "../src/builds/games.js"; import { Library } from "../src/builds/library.js"; import { Recorder } from "../src/builds/run.js"; import { shareBuys } from "../src/builds/share.js"; import { presentBuys } from "../src/builds/view.js"; import { LiveWatcher } from "../src/log/live.js"; import { LOG } from "../src/log/patterns.js"; import { collectBuys } from "../src/ops/builds.js"; import { livePack } from "../src/ops/files.js"; import { newKeys } from "../src/pack/format.js";
const pack = livePack(), tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "by-")), A = "BG20_100", B = "BG20_101";
const g = (place, turn, buys, x = {}) => ({ id: "a".repeat(16), hero: "H", at: Date.now(), place, turn, buys, from: 1, ended: true, duos: false, b: [], record: [0, 0, 0], ...x });

test("buys: read from the log as the game writes them, with the turn, only yours, never a sale or a fight", () => {
  const got = [], w = new LiveWatcher(LOG, { buy: (x) => got.push(x) }), say = (...l) => l.forEach((x) => w.feed(`D 01:00:00.0000000 PowerTaskList.DebugPrintPower() - ${x}`));
  const ent = (id, card, type, ctrl) => [`FULL_ENTITY - Updating [entityName=x id=${id} zone=PLAY] CardID=${card}`, `    tag=CARDTYPE value=${type}`, `    tag=CONTROLLER value=${ctrl}`, "    tag=ZONE value=PLAY"];
  const drag = (id, card, at, ctrl = 1) => `BLOCK_START BlockType=PLAY Entity=[entityName=Drag id=${id} zone=PLAY zonePos=0 cardId=${card} player=${ctrl}] EffectCardId=System.Collections.Generic.List\`1[System.String] EffectIndex=0 Target=[entityName=A [odd] name id=${at} zone=PLAY zonePos=2 cardId=x player=9] SubOption=-1 `;
  say("CREATE_GAME", "    GameEntity EntityID=1", "    Player EntityID=2 PlayerID=1", "    Player EntityID=3 PlayerID=9", ...ent(20, A, "MINION", 9), ...ent(21, "BG36_246", "BATTLEGROUND_SPELL", 9), ...ent(40, "TB_BaconShop_DragBuy", "SPELL", 1), ...ent(41, "TB_BaconShop_DragBuy_Spell", "SPELL", 1), ...ent(42, "TB_BaconShop_DragSell", "SPELL", 1), ...ent(43, "TB_BaconShop_DragBuy", "SPELL", 9), "TAG_CHANGE Entity=GameEntity tag=TURN value=5");
  say(drag(40, "TB_BaconShop_DragBuy", 20), drag(40, "TB_BaconShop_DragBuy", 20).replace("BlockType=PLAY", "BlockType=POWER"), drag(41, "TB_BaconShop_DragBuy_Spell", 21), drag(42, "TB_BaconShop_DragSell", 20), drag(43, "TB_BaconShop_DragBuy", 20, 9));
  assert.deepEqual(got, [{ card: A, turn: 3 }, { card: "BG36_246", turn: 3 }]);
});
test("buys: a match counts once per card and turn, and only whole matches count", () => {
  const t = tally([g(2, 6, [[3, A], [3, A], [5, A]]), g(6, 4, [[3, A]]), g(1, 9, []), g(1, 9, [[1, A]], { duos: true }), g(null, 9, [[1, A]]), g(1, 9, [[1, A]], { from: 5 }), g(1, 9, [[1, A]], { ended: false })]);
  assert.equal(t.games, 2); assert.deepEqual(t.cards[A], { 3: [2, 8], 5: [1, 2] }); assert.deepEqual(t.turns[4], [2, 8]); assert.deepEqual(t.turns[5], [1, 2]);
});
test("buys: best turn is not fooled by late turns, which only the good games reach", () => {
  // Bought on 3: place 3.5 where the usual is 4.5. Bought on 10: place 3, where everyone who is still there ends on 2.5.
  const t = { games: 1000, sum: 4500, turns: { 3: [1000, 4500], 10: [400, 1000] }, cards: { [A]: { 3: [200, 700], 10: [200, 600] } } }, r = rate(t)[A];
  assert.equal(r.best.turn, 3); assert.equal(rank(rate(t))[0].turn, 3); assert.equal(rank(rate(t), 10)[0].best, 3);
});
test("buys: a lucky single game is not ranked above a proven card", () => {
  const t = { games: 100, sum: 450, turns: { 3: [100, 450] }, cards: { [A]: { 3: [1, 1] }, [B]: { 3: [60, 240] } } }, l = rank(rate(t), 3);
  assert.deepEqual(l.map((x) => [x.card, x.sure]), [[B, true], [A, false]]); assert.equal(l[0].best, null); assert.equal(l[0].use, 0.6);
});
test("buys: tables from outside are checked", () => {
  assert.equal(cleanTable(null), null); assert.equal(cleanTable({ games: 5, sum: 99 }), null);
  const t = cleanTable({ games: 10, sum: 40, turns: { 3: [10, 40], 99: [1, 1] }, cards: { [A]: { 3: [4, 12], 4: [2, 4] }, "<b>": { 3: [1, 1] }, [B]: { 3: [11, 44] } } });
  assert.deepEqual(t, { games: 10, sum: 40, turns: { 3: [10, 40] }, cards: { [A]: { 3: [4, 12] } } });
});
test("buys: an older match gets its purchases added, and nothing else changes", () => {
  const l = new Games(tmp()), old = g(3, 9, undefined); delete old.buys; l.add(old, 5); assert.ok(l.add({ ...old, record: [9, 9, 9], buys: [[1, A]] }, 9));
  assert.deepEqual(l.list[0], { ...old, at: 5, foes: [], buys: [[1, A]] }); assert.equal(l.add({ ...old, buys: [[1, A]] }), false);
});
test("buys: the recorder keeps them for losses too", () => { const r = new Recorder(); r.buy(A, 1); for (let t = 1; t <= 6; t++) r.fight({ turn: t, seed: 3, sides: [{ hero: "H", tier: 1, life: 9, minions: [] }] }); assert.deepEqual(r.game({ place: 8, hero: "H" }).buys, [[1, A]]); r.reset(); assert.deepEqual(r.buys, []); });
test("buys: sharing waits until the player was told, stops on a no, sends each match once, and only cards, turns and place", async () => {
  const lib = new Library({ dir: tmp(), base: "https://x/", keys: [] }), sent = [], a = { lib, url: "https://x/", fetch: async (_, o) => { sent.push(JSON.parse(o.body)); return { ok: true }; } };
  lib.games.add(g(7, 8, [[1, A]])); lib.games.add(g(7, 8, [[1, A]], { id: "b".repeat(16) }), Date.now() - 60 * 864e5);
  for (const pref of [{ buys: null, share: true }, { buys: false }, { buys: false, told: 1 }, {}, { buys: null, told: Date.now() + 9e5 }]) await shareBuys({ ...a, pref }); assert.equal(sent.length, 0);
  await shareBuys({ ...a, pref: { buys: true } }); await shareBuys({ ...a, pref: { buys: true } });
  lib.buysSent = []; await shareBuys({ ...a, pref: { buys: null, told: 1 } }); assert.equal(sent.length, 2); sent.pop();
  assert.equal(sent.length, 1); assert.deepEqual(Object.keys(sent[0]), ["v", "id", "place", "turn", "buys"]); assert.notEqual(sent[0].id, "a".repeat(16));
});
test("buys: totals go out signed and come back in; a forged list does not", async () => {
  const k = newKeys(), files = {}, write = (n, d) => { files[path.basename(n)] = Buffer.from(d); }, table = { games: 40, sum: 160, turns: { 1: [40, 160] }, cards: { [A]: { 1: [35, 130] }, GONE: { 1: [3, 9] } } };
  const a = { url: "https://x/", pack, priv: k.priv, write, fetch: async () => ({ ok: true, json: async () => ({ table }) }) }, r = await collectBuys({ ...a, state: {} });
  assert.ok(r.published); assert.deepEqual(Object.keys(JSON.parse(gunzipSync(files["buys-1.gz"])).cards), [A]); assert.equal((await collectBuys({ ...a, state: { ...r.state, at: 0 } })).did, "nothing new");
  const get = async (u) => { const b = files[path.basename(u.pathname)]; return { ok: !!b, status: 404, arrayBuffer: async () => b }; }, mk = (keys) => new Library({ dir: tmp(), base: "https://x/", keys, fetch: get });
  const lib = mk([k.pub]); assert.equal(await lib.check(), true); assert.equal(await lib.check(), false); const v = presentBuys(lib.buys(pack, "all"), pack, { turn: 1 }); assert.equal(v.rows[0].name, pack.cards[A].name); assert.ok(v.rows[0].sure);
  const no = mk([newKeys().pub]); assert.equal(await no.check(), false); assert.equal(no.buys(pack, "all"), null);
});
test("buys: minions and spells are ranked in lists of their own", () => {
  const S = "BG28_168", t = { games: 100, sum: 450, turns: { 3: [100, 450], 5: [90, 380] }, cards: { [A]: { 3: [40, 120], 5: [40, 150] }, [S]: { 3: [40, 160], 5: [35, 120] } } };
  const list = (o) => presentBuys(t, pack, o).rows;
  assert.deepEqual(list({ turn: 3 }).map((r) => r.id), [A]); assert.deepEqual(list({ turn: 3, type: "spell" }).map((r) => [r.id, r.kind, r.sure]), [[S, "2 Gold", true]]);
  assert.equal(list({ type: "spell" })[0].best, 5); assert.equal(presentBuys(t, pack, { turn: 3, type: "spell" }).reached, 100);
});
