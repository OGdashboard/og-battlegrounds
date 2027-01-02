/**
 * The hero strategies of the website, packed for the app: node src/ops/site-guides.js <folder of the ogdashboard site>
 * Writes guides/heroes.json. Run it again after the website's hero guides change. What no longer fits today's cards stays out.
 */
import path from "node:path"; import { pathToFileURL } from "node:url";
import { livePack, put } from "./files.js"; import { mark } from "../builds/heroguide.js"; import { powerOf } from "../sim/heroes.js";
const site = path.resolve(process.argv[2] ?? "../ogdashboard", "lib/battlegrounds"), load = (f) => import(pathToFileURL(path.join(site, `${f}.ts`)).href);
const [{ GUIDES, WHY, WINS }, { STARTS }, { tipFor }, { WARPS }, { warpTurn }] = await Promise.all(["hero-guides", "hero-cards", "hero-tips", "season", "warp"].map(load)), pack = livePack();
/** The website marks texts after filling in their numbers (wording() in its lib/battlegrounds-cards.ts). */
const filled = (c) => (c.text ?? "").replace(/\s*\([^()]*\{\d\}[^()]*\bleft!?\)/g, "").replace(/\{(\d)\}/g, (_, i) => String(c.n?.[+i] || "X")).replace(/(\S+)( [^|]*?)?\|4\(([^,()]+), ?([^()]+)\)/g, (_, a, b, one, many) => `${a}${b ?? ""}${/^1$/.test(a) ? one : many}`).trim();
const fits = (id) => !WHY[id] || (pack.cards[id] && WHY[id][0] === mark(filled(pack.cards[id]))), turns = (s) => s.steps.filter(([w]) => /^Turn/.test(w)).length * 2 >= s.steps.length;
const heroes = {}, out = [];
for (const id of pack.heroes) {
  const p = powerOf(id, pack), tip = p && tipFor(id, filled(p)), l = STARTS[id] ?? GUIDES[id];
  if (!tip || !l) { out.push(pack.cards[id]?.name ?? id); continue; }
  // "Your power" can speak of turns too; the turn-by-turn plan is the other one.
  const steps = l.filter((s) => s.steps), level = steps.find((s) => s.title === "Leveling") ?? steps.find((s) => s.title !== "Your power" && turns(s)), power = steps.find((s) => s !== level && !(s.title !== "Your power" && turns(s)));
  const cards = l.flatMap((s) => s.cards).filter((x) => x.cards.every((c) => pack.cards[c]?.pool)).map((x) => [x.cards, x.cards.every(fits) ? x.why ?? WHY[x.cards[0]]?.[1] ?? "" : ""]);
  heroes[id] = { m: mark(p.text ?? ""), tip, ...(power && { power: power.steps }), ...(level && { level: level.steps }), cards: cards.filter((x, i) => cards.findIndex((y) => y[0].join() === x[0].join()) === i), wins: WINS[id] ?? [] };
}
put("guides/heroes.json", JSON.stringify({ kind: "heroes", at: new Date().toISOString().slice(0, 10), build: pack.build, heroes, warps: WARPS.flatMap(([id, name, place, races]) => (warpTurn(id) && pack.cards[id] ? [[warpTurn(id), name, place, races]] : [])) }).replace(/"(BG\w+_HERO_\w+|TB_\w+)":\{/g, '\n"$1":{') + "\n");
console.log(Object.keys(heroes).length, "heroes", out.length ? `left out: ${out.join(", ")}` : "");
