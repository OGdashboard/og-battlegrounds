/** Finished matches in, builds out: which cards the winners ended with, what they had early, and the turn it took off. Counts only, no opinions. */
const EARLY = 7;
const mid = (l) => [...l].sort((a, b) => a - b)[(l.length - 1) >> 1];
const stats = (b) => b.reduce((n, m) => n + m[1] + Math.max(0, m[2]), 0);
const PLURAL = { Undead: "Undead", Murloc: "Murlocs", Naga: "Naga" };

/** Golden copies count as the card they are copies of. */
export function lookup(pack) {
  const byDbf = new Map(Object.values(pack.cards).map((c) => [c.dbf, c.id]));
  return (id) => { const c = pack.cards[id]; return (c?.base && byDbf.get(c.base)) || id; };
}
/** The picture of a card. A golden copy has the picture of the card it is a copy of. */
export const artOf = (id, pack) => `https://art.hearthstonejson.com/v1/256x/${lookupOnce(pack)(id)}.jpg`;
let memo = null;
const lookupOnce = (pack) => (memo?.pack === pack ? memo : (memo = { pack, f: lookup(pack) })).f;
/** Minions you can go looking for; tokens made by other cards are not a goal. */
const wanted = (c) => c?.type === "minion" && !!c.tier && !!c.name && (!!c.pool || /^BG34_Giant/.test(c.id));

/** The tribe a board is built around, or null when no tribe fills at least half of it. */
export function tribeOf(cards, pack) {
  const n = {}, all = cards.map((id) => pack.cards[id]?.races ?? []);
  for (const r of all) for (const x of r) if (x !== "All") n[x] = (n[x] ?? 0) + 1;
  const top = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  return top && top[1] >= 2 && (top[1] + all.filter((r) => r.includes("All")).length) * 2 >= cards.length ? top[0] : null;
}
export const nameOf = (t) => (t ? PLURAL[t] ?? `${t}s` : "Mixed");

/** The turn the board grew the most, and what was new on it. */
export function turningPoint(run, base) {
  let best = null;
  for (let i = 1; i < run.turns.length; i++) {
    const a = run.turns[i - 1], b = run.turns[i], from = stats(a.b), to = stats(b.b);
    if (b.t < 4 || b.t !== a.t + 1 || from < 15 || (best && to / from <= best.x)) continue;
    const had = new Set(a.b.map((m) => base(m[0])));
    best = { t: b.t, x: to / from, from, to, cards: [...new Set([...b.b.map((m) => base(m[0])).filter((c) => !had.has(c)), ...b.p.map(base)])] };
  }
  return best && best.x >= 1.5 ? best : null;
}

export function group(runs, pack) {
  const base = lookup(pack), by = new Map();
  for (const r of runs) { const t = tribeOf(r.turns.at(-1).b.map((m) => m[0]), pack), k = t ?? "Mixed"; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  return [...by].map(([id, l]) => comp(id, l, pack, base)).sort((a, b) => b.first - a.first || b.n - a.n);
}

function comp(id, runs, pack, base) {
  // Your own best game leads; then first places, then the newest game data.
  runs = [...runs].sort((a, b) => a.place - b.place || (b.own ? 1 : 0) - (a.own ? 1 : 0) || +b.build - +a.build);
  const n = runs.length, seen = new Map(), look = (c) => { if (!seen.has(c)) seen.set(c, { card: c, final: 0, early: 0, at: [] }); return seen.get(c); };
  for (const r of runs) {
    const last = new Set(r.turns.at(-1).b.map((m) => base(m[0]))), first = new Map();
    for (const q of r.turns) for (const c of [...q.b.map((m) => m[0]), ...q.p].map(base)) if (!first.has(c)) first.set(c, q.t);
    for (const [c, t] of first) { if (!wanted(pack.cards[c])) continue; const s = look(c); s.at.push(t); if (last.has(c)) s.final++; if (t <= EARLY) s.early++; }
  }
  const row = (s) => ({ card: s.card, turn: mid(s.at), final: s.final, early: s.early }), all = [...seen.values()];
  const often = (k) => k >= Math.max(1, n >= 3 ? Math.ceil(n * 0.34) : 1);
  const tiers = {}; for (let t = 2; t <= 6; t++) { const l = runs.map((r) => r.turns.find((q) => q.tier >= t)?.t).filter(Boolean); if (l.length * 2 >= n) tiers[t] = mid(l); }
  return {
    id, name: nameOf(id === "Mixed" ? null : id), n, first: runs.filter((r) => r.place === 1).length, own: runs.filter((r) => r.own).length,
    core: all.filter((s) => often(s.final)).sort((a, b) => b.final - a.final || mid(a.at) - mid(b.at)).slice(0, 8).map(row),
    // Early cards: those that stayed to the end come first, then those most winners had.
    early: all.filter((s) => often(s.early)).sort((a, b) => b.final - a.final || b.early - a.early || mid(a.at) - mid(b.at)).slice(0, 6).map(row).sort((a, b) => a.turn - b.turn),
    tiers, runs,
  };
}

/** How well each build fits the board in front of you. `lobby` = tribes seen in this match's tavern. */
export function fit(comps, board, pack, lobby) {
  const base = lookup(pack), have = new Set(board.map(base));
  return comps.map((c) => ({ id: c.id, name: c.name, have: goals(c).filter((g) => have.has(g.card)).length, out: !!lobby && c.id !== "Mixed" && !lobby.has(c.id) })).sort((a, b) => a.out - b.out || b.have - a.have);
}
const goals = (c) => [...new Map([...c.early, ...c.core].map((g) => [g.card, g])).values()].sort((a, b) => a.turn - b.turn);

/** One line for the tavern: how far along the build you follow is, and what its winners had next. */
export function plan(c, { board, turn, tier }, pack) {
  const base = lookup(pack), have = new Set(board.map(base)), all = goals(c), missing = all.filter((g) => !have.has(g.card));
  // Only what its winners had around this turn, plus final cards that should have come by now. Early cards stop mattering later on.
  const final = new Set(c.core.map((g) => g.card)), now = missing.filter((g) => (pack.cards[g.card].tier ?? 1) <= tier + 1 && g.turn <= turn + 3 && (final.has(g.card) || g.turn >= turn - 1));
  const next = now.sort((a, b) => (b.turn >= turn - 1) - (a.turn >= turn - 1) || a.turn - b.turn).slice(0, 2).map((g) => pack.cards[g.card].name);
  const up = Object.entries(c.tiers).find(([t]) => +t > tier);
  return [`${c.name}: ${all.length - missing.length} of ${all.length} cards`, next.length && `Look for ${next.join(" and ")}`, up && `Tavern ${up[0]} ${up[1] <= turn ? "now" : `by turn ${up[1]}`}`].filter(Boolean).join(" · ");
}
