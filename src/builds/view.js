/** Builds as the Builds window shows them: names instead of card ids, nothing the window has to work out. */
import { ENOUGH, rank, rate } from "./buys.js";
import { lookup, turningPoint } from "./comps.js";

export function present(comps, pack, fits = []) {
  const base = lookup(pack), name = (id) => pack.cards[id]?.name ?? "Unknown card";
  const row = (g) => ({ name: name(g.card), tier: pack.cards[g.card]?.tier ?? null, turn: g.turn, final: g.final, early: g.early });
  const game = (r) => {
    const p = turningPoint(r, base);
    return { id: r.id, place: r.place, own: !!r.own, hero: name(r.hero), extras: r.x.map(name),
      point: p && { turn: p.t, times: p.x, cards: [...new Set(p.cards.map(name))].filter((n) => n !== "Unknown card") },
      turns: r.turns.map((q) => ({ t: q.t, tier: q.tier, life: q.life, board: q.b.map(([c, atk, hp, g]) => ({ name: name(c), atk, hp: Math.max(0, hp), gold: !!g, tier: pack.cards[base(c)]?.tier ?? null })), played: [...new Set(q.p.map((c) => name(base(c))))] })) };
  };
  return { fits, comps: comps.map((c) => ({ id: c.id, name: c.name, n: c.n, first: c.first, own: c.own, tiers: c.tiers, core: c.core.map(row), early: c.early.map(row), games: c.runs.slice(0, 12).map(game) })) };
}

/** The list for the Best time to buy window: minions and spells each ranked among themselves, names instead of ids. Cards that left the game drop out. */
export function presentBuys(table, pack, { who = "all", type = "minion", turn = "best", by = "place" } = {}) {
  if (!table?.games) return { games: 0, reached: 0, min: ENOUGH[who], rows: [] };
  const cards = pack.cards, known = { ...table, cards: Object.fromEntries(Object.entries(table.cards).filter(([id]) => cards[id] && (cards[id].type === "minion") === (type === "minion"))) };
  const rows = rank(rate(known, who), turn, by).map((r) => {
    const c = cards[r.card];
    return { id: r.card, name: c.name, tier: c.tier ?? null, kind: c.type === "minion" ? (c.races ?? []).join(", ") || "No type" : `${c.cost ?? 0} Gold`, turn: r.turn, best: r.best, place: r.place, gain: r.gain, use: r.use, n: r.n, sure: r.sure, turns: r.turns.map(({ turn: t, n, place, use, sure }) => ({ turn: t, n, place, use, sure })) };
  });
  return { games: table.games, reached: turn === "best" ? table.games : table.turns[turn]?.[0] ?? 0, min: ENOUGH[who], rows };
}
