/** Builds as the Builds window shows them: names instead of card ids, nothing the window has to work out. */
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
