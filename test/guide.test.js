import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { best, directions, guide, newest, presentGuide, record, say, score, step, tierOf } from "../src/builds/guide.js"; import { Core } from "../src/app/core.js"; import { livePack } from "../src/ops/files.js";
// A tavern of its own: a real patch may drop any card, and that must never stop the hourly job.
const m = (id, tier, x = {}) => [id, { id, dbf: +id.slice(1), name: `Card ${id}`, type: "minion", tier, races: ["Beast"], pool: 1, ...x }];
const pack = { build: "5", tribes: ["Beast", "Pirate"], cards: Object.fromEntries([m("c1", 5), m("c2", 6), m("c3", 4), m("c4", 3), m("c5", 6), m("c6", 2), ["c1_G", { id: "c1_G", base: 1, name: "Card c1", type: "minion", golden: 1 }]]) };
const g = { kind: "comps", at: "2027-01-01", build: "5", comps: [
  { id: "a", name: "Alpha", tribes: ["Beast"], rank: 1, commit: [["c1"], ["c2", "c3"]], core: ["c1", "c2", "c3", "c4"], add: [], start: ["c4"] },
  { id: "b", name: "Beta", tribes: ["Pirate"], rank: null, commit: [["c5"]], core: ["c5", "c4"], add: ["c6"], start: [] }] };
const list = guide(g, pack), go = (x) => directions(list, { cards: [], ...x }, pack);

test("tiers: results first, then how easy it is; no results stays at D", () => { const c = (x) => ({ commit: [["c1"], ["c3"]], ...x }); assert.equal(tierOf(c({ rank: 1 }), pack), "S"); assert.equal(tierOf(c({ rank: null }), pack), "D"); assert.equal(tierOf(c({ rank: 10 }), pack), "D"); assert.ok(score({ commit: [["c1"], ["c2"], ["c5"]], rank: 3 }, pack) < score(c({ rank: 3 }), pack)); assert.deepEqual(list.map((x) => x.tier), ["S", "D"]); });
test("no other app's numbers: Firestone said no to that", () => assert.ok(!/firestone|"place"|"top4"/i.test(fs.readFileSync(new URL("../guides/comps.json", import.meta.url), "utf8"))));
test("your own record comes from final boards, never from Duos", () => assert.deepEqual(record(list, [{ place: 2, b: [["c1"], ["c3"]] }, { place: 5, b: [["c1_G"], ["c2"]] }, { place: 1, b: [["c6"]] }, { place: 1, duos: true, b: [["c1"], ["c3"]] }], pack), { a: { games: 2, avg: 3.5 } }));
test("direction: commit only when everything that opens the comp is there, golden or not", () => {
  const one = best(go({ cards: ["c1_G"] }))[0]; assert.equal(one.id, "a"); assert.equal(one.ready, false); assert.equal(step(one, pack), "Find Card c2 or Card c3"); assert.equal(step(one, pack, 4), "Find Card c2 (tier 6) or Card c3");
  const two = best(go({ cards: ["c1", "c3"] }))[0]; assert.equal(two.ready, true); assert.match(say(two, pack), /^S · Alpha \(Beast\) · Commit · Find /);
});
test("direction: what Bob has now comes first", () => assert.equal(step(best(go({ cards: ["c1"], shop: ["c3"] }))[0], pack), "Buy Card c3 now"));
test("direction: nothing without a sign of it, and never a tribe that is not in the match", () => { assert.deepEqual(best(go({})), []); assert.deepEqual(best(go({ cards: ["c6"] })), []); assert.deepEqual(best(go({ cards: ["c5"], lobby: new Set(["Beast"]) })), []); assert.equal(best(go({ cards: ["c5"] }))[0].id, "b"); });
test("a card that left the tavern drops out, and takes along only the comps that need it", () => { const { c2, c5, ...cards } = pack.cards, l = guide(g, { ...pack, cards }); assert.deepEqual(l.map((c) => c.id), ["a"]); assert.deepEqual(l[0].commit, [["c1"], ["c3"]]); });
test("the newest list wins, and says when a patch came after it", () => { const later = { ...g, at: "2027-02-01" }; assert.equal(newest(g, later, null, { kind: "x" }), later); assert.equal(newest(), null); assert.equal(presentGuide(list, g, { ...pack, build: "6" }).old, true); assert.equal(presentGuide(list, g, pack).old, false); });
test("the real list: no comp twice, every one with a way in and words", () => { const r = JSON.parse(fs.readFileSync(new URL("../guides/comps.json", import.meta.url))), ids = r.comps.map((c) => c.id); assert.equal(new Set(ids).size, ids.length); for (const c of r.comps) { assert.ok(c.commit.length && c.how && c.start.length, c.id); for (const x of c.commit.flat()) assert.ok(c.core.includes(x), c.id); } });
test("in the tavern: the app points the way, a followed comp comes first", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gd-")), comps = JSON.parse(fs.readFileSync(new URL("../guides/comps.json", import.meta.url))), core = new Core({ dir, base: "http://127.0.0.1:9/", keys: [], bundled: livePack, comps });
  const all = core.guide().comps; if (all.length < 2) return; // a patch so big that the list has to be redone
  const c = all[0], other = all.at(-1); core.board = { board: [c.commit[0][0]], hand: [], turn: 5, tier: 4 }; core.advise();
  assert.ok(core.view.go.some((d) => d.name === c.name)); assert.ok(core.view.plan);
  core.follow = `comp:${other.id}`; core.advise(); assert.equal(core.view.go[0].name, other.name); assert.ok(core.view.plan.includes(other.name));
  core.duos = true; core.advise(); assert.equal(core.view.plan, null); assert.deepEqual(core.view.go, []);
});
