/** The website's strategy for the hero you play, cut down to what matters this turn. The data is guides/heroes.json and comes with the card data. */
import { lookup } from "./comps.js";
import { powerOf } from "../sim/heroes.js";

const plain = (id) => String(id ?? "").replace(/_SKIN_\w+$/, "");
/** A mark of a text: when a patch changes a hero power, its strategy no longer fits and stops showing until it is written again. */
export const mark = (text) => { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0; return h.toString(36); };
export const entryOf = (g, id, pack) => { const e = g?.heroes?.[plain(id)], p = e && powerOf(plain(id), pack); return p && e.m === mark(p.text ?? "") ? e : null; };
/** The step for this turn: "Turn 4", or "Turn 6 on". */
export const stepOf = (level, turn) => level?.find(([w]) => w === `Turn ${turn}`)?.[1] ?? level?.findLast(([w]) => { const m = /^Turn (\d+) on$/.exec(w); return m && turn >= +m[1]; })?.[1] ?? null;

/** In the match: this turn's step, how to use the power, and the best cards you can find now. Bob's come first. */
export function strategy(g, id, pack, { turn, tier, have = [], shop = [], types = null }) {
  const e = entryOf(g, id, pack);
  if (!e) return null;
  const base = lookup(pack), own = new Set(have.map(base)), offer = new Set(shop.map(base)), c = pack.cards;
  const can = (x) => c[x]?.pool && c[x].tier <= tier + 1 && (!types || !c[x].races?.length || c[x].races.some((r) => r === "All" || types.includes(r)));
  const cards = e.cards.filter(([l]) => l.every(can) && !l.every((x) => own.has(x))).map(([l, why]) => ({ name: l.map((x) => c[x].name).join(" + "), why, now: l.some((x) => offer.has(x) && !own.has(x)), up: l.some((x) => c[x].tier > tier) }));
  return { now: stepOf(e.level, turn), power: e.power?.filter(([, t]) => !/another hero/i.test(t)).slice(0, 3) ?? [["Power", e.tip]], cards: cards.sort((a, b) => b.now - a.now || a.up - b.up).slice(0, 3) };
}
/** The best Timewarped cards, on the turn they can be bought and the one before. */
export function warps(g, turn, types = null, n = 3) {
  const at = [6, 9].find((t) => turn === t || turn === t - 1), l = at && (g?.warps ?? []).filter(([t, , , races]) => t === at && (!types || !races.length || races.some((r) => r === "All" || types.includes(r)))).sort((a, b) => a[2] - b[2]).slice(0, n);
  return l?.length ? { turn: at, names: l.map((x) => x[1]) } : null;
}
