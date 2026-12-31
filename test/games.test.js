import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { Games, entry, named, sessions } from "../src/builds/games.js"; import { clock } from "../src/builds/library.js"; import { Recorder } from "../src/builds/run.js"; import { livePack } from "../src/ops/files.js";
const pack = livePack(), H = 3600e3, tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "gm-"));
const rec = (a, b, seed = 7, type = "GT_BATTLEGROUNDS") => { const r = new Recorder(); for (let t = a; t <= b; t++) { r.fight({ turn: t, seed, type, sides: [{ hero: "H", tier: 1, life: 30, minions: [{ card: "BG20_100", atk: 1, hp: 1 }] }] }); r.results.push(t % 2 ? "win" : "loss"); } return r; };
const end = (place, seed = 7) => ({ place, hero: "H", seed, type: "GT_BATTLEGROUNDS" });

test("game log: losses count too, with place, turn and fights", () => { const g = rec(1, 9).game(end(7)); assert.equal(g.place, 7); assert.equal(g.turn, 9); assert.deepEqual(g.record, [5, 0, 4]); assert.equal(g.ended, true); assert.equal(rec(1, 9).done(end(7)), null); });
test("game log: other modes and matches without a fight stay out", () => { assert.equal(rec(1, 5).game({ ...end(1), type: "GT_RANKED" }), null); assert.equal(new Recorder().game(end(1)), null); const d = rec(1, 5, 7, "GT_BATTLEGROUNDS_DUO").game({ ...end(1), type: "GT_BATTLEGROUNDS_DUO" }); assert.equal(d.duos, true); assert.equal(d.place, null); });
test("game log: a match cut in two by a restart is one match, however often it is read", () => {
  const dir = tmp(), l = new Games(dir), a = rec(1, 4).game(), b = rec(5, 12).game(end(2));
  assert.equal(a.ended, false); assert.ok(l.add(a, 1)); assert.ok(l.add(b, 2)); assert.equal(l.add(a, 3), false); assert.equal(l.add(b, 3), false);
  assert.equal(l.list.length, 1); assert.equal(l.list[0].place, 2); assert.equal(l.list[0].record.reduce((x, y) => x + y), 12);
  assert.deepEqual(new Games(dir).list, l.list); // still there after a restart of the app
});
test("game log: seen further on from the same start, fights are not counted twice", () => { const l = new Games(tmp()); l.add(rec(1, 4).game(), 1); l.add(rec(1, 9).game(end(3)), 2); assert.equal(l.list[0].record.reduce((x, y) => x + y), 9); });
test("game log: sessions split after three quiet hours, and their totals add up", () => {
  const l = new Games(tmp()), now = Date.UTC(2026, 0, 2, 12); [[1, 30], [4, 29.5], [8, 1], [1, 0.5]].forEach(([p, ago], i) => l.add(rec(1, 6, 10 + i).game(end(p, 10 + i)), now - ago * H));
  const s = sessions(l.list, pack, now); assert.deepEqual(s.map((x) => [x.count, x.avg, x.top4, x.first, x.current]), [[2, 4.5, 1, 1, true], [2, 2.5, 2, 1, false]]);
});
test("game log: a broken file is a fresh start, not a crash", () => { const d = tmp(); fs.writeFileSync(path.join(d, "games.json"), '{"games":[null,{"id":1}]}'); assert.deepEqual(new Games(d).list, []); });
test("old logs: past midnight is the next day", () => { const t = clock("/x/Hearthstone_2026_12_24_23_15_19/Power.log"); assert.equal(t("D 23:40:00.1 x"), +new Date(2026, 11, 24, 23, 40)); assert.equal(t("D 00:05:00.1 x"), +new Date(2026, 11, 25, 0, 5)); });

// ---- opponents' boards
const foe = (who, t, atk, x = {}) => ({ turn: t, seed: 7, type: "GT_BATTLEGROUNDS", sides: [{ hero: "H", tier: 1, life: 30, minions: [] }, { who, hero: "BG20_100", tier: 3, minions: [{ card: "BG20_100", atk, hp: 2, PREMIUM: 1 }], ...x }] });
const seen = (...l) => { const r = new Recorder(); for (const f of l) r.fight(f); return r; };
test("game log: each opponent's board is the one from the last time you fought them, ghosts left out", () => {
  const l = new Games(tmp()); l.add(seen(foe(4, 1, 10), foe(5, 2, 20), foe(4, 3, 30), foe(5, 4, 99, { ghost: true })).game(end(2)), 1);
  const [g] = sessions(l.list, pack, 2)[0].games; assert.deepEqual(g.foes.map((f) => [f.turn, f.tier, f.board[0].atk, f.board[0].gold]), [[3, 3, 30, true], [2, 3, 20, true]]); assert.equal(g.foes[0].hero, pack.cards.BG20_100.name);
});
test("game log: opponents from before and after a restart of Hearthstone are both kept", () => {
  const l = new Games(tmp()), a = seen(foe(4, 1, 1), foe(5, 2, 2)).game(), b = seen(foe(4, 3, 3), foe(6, 4, 4)).game(end(1)); l.add(a, 1); l.add(b, 2);
  assert.deepEqual(l.list[0].foes.map((f) => [f.who, f.t]).sort(), [[4, 3], [5, 2], [6, 4]]); assert.equal(l.add(a, 3), false); assert.equal(l.add(b, 3), false); assert.equal(l.list.length, 1);
});
test("game log: a match kept before opponents were gets them when its log is read again, and nothing else changes", () => {
  const l = new Games(tmp()), g = seen(foe(4, 1, 1), foe(5, 2, 2)).game(end(3)), { foes, ...old } = g; l.list = [{ ...old, at: 5 }]; assert.equal(sessions(l.list, pack, 6)[0].games[0].foes.length, 0);
  assert.ok(l.add(g, 9)); assert.deepEqual(l.list, [{ ...old, foes, at: 5 }]); assert.equal(l.add(g, 9), false);
});
test("game log: opponents' boards are never part of what is shared", () => assert.equal(JSON.stringify(rec(1, 9).done(end(1))).includes("foes"), false));

// ---- how the minions looked
test("game log: a board keeps its order, and the keywords each minion really had", () => {
  const f = foe(4, 1, 9); f.sides[1].minions = [{ card: "BG_GVG_085", atk: 9, hp: 2, TAUNT: 1, VENOMOUS: 1 }, { card: "BGS_131", atk: 1, hp: 1, DIVINE_SHIELD: 1, REBORN: 1, MEGA_WINDFURY: 1, STEALTH: 0 }];
  const l = new Games(tmp()); l.add(seen(f).game(end(2)), 1); const [b] = sessions(l.list, pack, 2)[0].games[0].foes.map((x) => x.board);
  assert.deepEqual(b.map((m) => [m.name, m.kw, m.up]), [["Annoy-o-Tron", ["taunt", "venom"], [true, false]], ["Deadly Spore", ["ds", "reborn", "wf"], [false, false]]]);
});
test("game log: a board from before keywords were kept shows what is printed on the cards", () => assert.deepEqual(named([["BG_GVG_085", 1, 2, 0]], pack)[0].kw, ["taunt", "ds"]));
test("keeping keywords changes no match's id and nothing that is shared", () => {
  const run = (x) => { const r = new Recorder(); for (let t = 1; t <= 9; t++) r.fight({ turn: t, type: "GT_BATTLEGROUNDS", sides: [{ hero: "H", tier: 1, life: 30, minions: [{ card: "BG20_100", atk: 1, hp: 1, ...x }] }] }); return r; };
  const a = run({}), b = run({ TAUNT: 1 }), e = end(1, undefined); assert.equal(a.game(e).id, b.game(e).id); assert.deepEqual(a.done(e), b.done(e)); assert.equal(b.done(e).turns[0].b[0].length, 4);
});
