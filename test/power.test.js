import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import { gunzipSync } from "node:zlib";
import { Book, begin, skips, spikes } from "../src/sim/heroes.js"; import { coach, facts } from "../src/sim/coach.js"; import { decide, goldAt, next, spots } from "../src/sim/plan.js";
import { forecast } from "../src/sim/forecast.js"; import { blend, judge, span, words } from "../src/sim/judge.js"; import { purse } from "../src/log/fights.js";
const pack = JSON.parse(gunzipSync(fs.readFileSync(new URL("../live/current.json.gz", import.meta.url)))), hero = (name) => pack.heroes.find((id) => pack.cards[id]?.name === name);
const base = [5, 7, 8, 11, 11], m = (card, atk, hp, x = {}) => ({ card, atk, hp, ...x });

test("every answer spends all Gold, in every spot a match can reach", () => {
  for (const [turn, t] of Object.entries(spots(base))) for (const [tier, l] of Object.entries(t)) for (const price of l.length ? l : [null]) for (const s of decide({ turn: +turn, tier: +tier, price }, base)) { assert.equal(goldAt(+turn) + s.sell, s.cost + 3 * s.buy + s.roll + (s.dig ?? 0)); next({ turn: +turn, tier: +tier, price }, s.to, base); }
});
test("hero powers: turns they skip and turns they grow come from their own text", () => {
  assert.equal(skips(hero("A. F. Kay"), pack), 2); assert.equal(skips(hero("Eternus"), pack), 1); assert.deepEqual(spikes(hero("Buttons"), pack), [8]); assert.deepEqual(spikes(hero("Tickatus"), pack, 12), [4, 8, 12]); assert.deepEqual(spikes("nobody", pack), []);
  const b = { minions: [m("BG20_100", 2, 1), m("BG20_100", 9, 1)] }, drek = { ...b, hero: hero("Drek'Thar") };
  assert.equal(begin([b, drek], 6, pack)[1].minions.length, 2); assert.equal(begin([b, drek], 7, pack)[1].minions[2].atk, 9);
  assert.deepEqual(begin([b, { ...b, hero: hero("Deathwing") }], 2, pack).map((s) => s.minions[0].atk), [4, 4]);
});
test("a hero that sits out its first turns is an empty board", () => {
  const f = (name) => forecast({ turn: 2, cap: 5, sides: [{ life: 40, tier: 1, minions: [m("BG20_100", 3, 3)] }, { life: 40, tier: 1, minions: [], hero: hero(name) }] }, pack, { n: 200 });
  assert.equal(f("A. F. Kay").win, 1); assert.equal(f("A. F. Kay").power[1], 0); assert.ok(f("Buttons").win < 1);
});
test("damage is a range, and batches add up", () => {
  assert.deepEqual(span({ 3: 0.1, 5: 0.6, 9: 0.1 }), { low: 3, mid: 5, high: 9 }); assert.equal(span({}), null);
  const f = { cap: null, sides: [{ life: 30, tier: 4, minions: [m("BG20_100", 9, 9), m("BG20_100", 9, 9)] }, { life: 30, tier: 1, minions: [] }] }, j = judge(f, pack, { n: 50 });
  assert.equal(words(j).dealt, "6"); assert.equal(words(j).taken, null); assert.equal(words(j).mine, "36"); assert.ok(Math.abs(blend(j, judge(f, pack, { n: 50 })).hits[0][6] - 1) < 1e-9);
});
test("the hero book stays shut on chance, and opens on a real difference", () => {
  const rnd = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(7), noise = () => (rnd() + rnd() + rnd() - 1.5) * 0.8, make = (gap) => { const b = new Book(); for (let g = 0; g < 60; g++) for (let t = 3; t < 11; t++) { const h = Math.floor(rnd() * 6); b.add(`g${g}`, `H${h}`, t, 100 * Math.exp((h < 3 ? gap : -gap) + noise()), 100); } return b; };
  assert.equal(make(0).factor("H0"), 1); const b = make(0.7); assert.ok(b.factor("H0") > 1.3 && b.factor("H5") < 0.8); assert.equal(b.factor("H9"), 1); assert.equal(b.add("g0", "H0", b.rows[0][2], 1, 1) && b.rows[0][1] === "H0", false);
  assert.equal(new Book("junk").factor("x"), 1);
});
const at = (x) => ({ turn: 2, tier: 1, gold: 4, price: 4, hero: "x", life: 40, cap: 5, lost: 0, board: [m("BG20_100", 2, 1)], hand: [], shop: [m("BG31_330", 2, 1)], ...x });
test("the Gold line: what to do, then what is left", () => {
  assert.equal(coach(at(), pack).text, "4 Gold: upgrade to 2"); assert.match(coach(at({ shop: [m("BG20_100", 2, 1)] }), pack).text, /^4 Gold: stay on 1, buy 1, a 1-Gold spell/);
  const t3 = at({ turn: 3, tier: 2, gold: 5, price: 6, shop: [m("BG31_330", 1, 1)] }), first = coach(t3, pack); assert.match(first.text, /^5 Gold: sell your weakest, upgrade to 3/);
  assert.equal(coach({ ...t3, gold: 6 }, pack, first.plan).text, "6 Gold left: upgrade to 3"); assert.equal(coach({ ...t3, tier: 3, gold: 0, price: 7 }, pack, first.plan).text, "All Gold used");
  assert.match(coach({ ...t3, gold: 2 }, pack, { ...first.plan, to: 2 }).text, /^2 Gold left: buy a 2-Gold spell/); assert.match(coach({ ...t3, gold: 1 }, pack, first.plan).text, /^1 Gold left: buy a 1-Gold/);
  const four = Object.values(pack.cards).find((c) => c.pool && c.type === "minion" && c.tier === 4 && !c.golden).id, t8 = at({ turn: 8, tier: 4, gold: 10, price: 9, cap: 15, life: 40, board: [m(four, 9, 9)] });
  assert.match(coach(t8, pack).text, /upgrade to 5.*steady/); assert.match(coach({ ...t8, board: [m(four, 9, 9), m(four, 9, 9)] }, pack).text, /4 Gold on refreshes.*short of a triple/);
  assert.match(coach({ ...t8, lost: 1, life: 30 }, pack).text, /stay on 4.*safer/); assert.match(coach({ ...t8, life: 15 }, pack).text, /stay on 4.*stronger/); assert.match(coach({ ...t8, price: 10 }, pack).text, /stay on 4.*first turn/);
  assert.equal(coach(at({ price: undefined }), pack), null); assert.equal(coach(at({ hero: hero("A. F. Kay") }), pack), null);
  assert.ok(facts(at({ turn: 6, lost: 2 }), pack).weak && facts(at({ hand: [m("BG20_100_G", 4, 2, { PREMIUM: 1 })] }), pack).triple);
});
test("Gold, price and shop are read from the log, and left out when it doesn't say", () => {
  const e = (id, cardId, tags) => [id, { id, cardId, tags: { ZONE: "PLAY", ...tags } }], p = (tags, more = []) => ({ players: [{ id: 2, pid: 1 }], ents: new Map([e(2, "", tags), e(9, "A", { CARDTYPE: "MINION", CONTROLLER: 9, ATK: 2, HEALTH: 3 }), e(10, "B", { CARDTYPE: "MINION", CONTROLLER: 1 }), ...more]) });
  assert.deepEqual(purse(p({ RESOURCES: 6, RESOURCES_USED: 4, TEMP_RESOURCES: 1 }, [e(11, "TB_BaconShopTechUp03_Button", { COST: 5 })])), { price: 5, gold: 3, shop: [{ card: "A", atk: 2, hp: 3 }] }); assert.deepEqual(Object.keys(purse(p({}))), ["shop"]);
});
