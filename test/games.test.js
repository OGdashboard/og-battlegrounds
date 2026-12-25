import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { Games, entry, sessions } from "../src/builds/games.js"; import { clock } from "../src/builds/library.js"; import { Recorder } from "../src/builds/run.js"; import { livePack } from "../src/ops/files.js";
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
