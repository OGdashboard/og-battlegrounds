/**
 * When a card is worth buying: every purchase by turn, with the place that match ended in. Counts only, no opinions.
 * A table is { games, sum, turns: { turn: [games, places] }, cards: { card: { turn: [games, places] } } }, the places added up.
 * A match counts once per card and turn, however many copies were bought. The website uses this same file.
 */
export const LAST = 15; // turn 15 stands for everything after it
/** Fewer matches than this say more about luck than about the card. */
export const ENOUGH = { all: 30, mine: 5 };
const PULL = { all: 30, mine: 5 }; // how strongly a small number of matches is drawn toward "makes no difference"

const add = (o, k, place) => { const c = (o[k] ??= [0, 0]); c[0]++; c[1] += place; };
/** Finished, from the first turns on, one player, and at least one purchase seen: anything less would bend the averages. */
export const counts = (g) => !!g && !g.duos && g.ended !== false && g.place >= 1 && g.place <= 8 && (g.from ?? 1) <= 2 && g.buys?.length > 0;

export function tally(games, base = (c) => c) {
  const t = { games: 0, sum: 0, turns: {}, cards: {} };
  for (const g of games) {
    if (!counts(g)) continue;
    t.games++; t.sum += g.place;
    for (let n = 1; n <= Math.min(g.turn, LAST); n++) add(t.turns, n, g.place);
    const seen = new Set(g.buys.map(([n, c]) => `${Math.min(n, LAST)} ${base(c)}`));
    for (const k of seen) { const [n, c] = k.split(" "); add((t.cards[c] ??= {}), n, g.place); }
  }
  return t;
}

/** Only shapes and sizes that can be real. For tables that come from outside. */
export function cleanTable(t, known = () => true) {
  const cell = (c) => Array.isArray(c) && c.length === 2 && c.every(Number.isInteger) && c[0] > 0 && c[1] >= c[0] && c[1] <= c[0] * 8;
  const row = (r, most) => Object.fromEntries(Object.entries(r ?? {}).filter(([n, c]) => +n >= 1 && +n <= LAST && Number.isInteger(+n) && cell(c) && c[0] <= (most ? most[n]?.[0] ?? 0 : t.games)));
  if (!t || !(t.games === 0 || cell([t.games, t.sum]))) return null;
  const turns = row(t.turns), cards = {};
  for (const [id, r] of Object.entries(t.cards ?? {})) if (/^[A-Za-z0-9_]{1,48}$/.test(id) && known(id)) { const x = row(r, turns); if (Object.keys(x).length) cards[id] = x; }
  return { games: t.games, sum: t.sum, turns, cards };
}

/**
 * Per card: each turn's average place, how many matches bought it then (use), and `gain`: places better than everyone who got to that turn.
 * Late turns are only reached by those doing well, so late buys always look good on average place alone. `gain` takes that out,
 * and is what "best turn" goes by. It needs two turns with enough matches, or there is nothing to compare.
 */
export function rate(t, who = "all") {
  const min = ENOUGH[who], pull = PULL[who], out = {};
  for (const [card, r] of Object.entries(t.cards)) {
    const turns = Object.entries(r).map(([k, [n, sum]]) => { const [all, places] = t.turns[k], gain = places / all - sum / n; return { turn: +k, n, place: sum / n, use: n / all, gain, score: (gain * n) / (n + pull), sure: n >= min }; }).sort((a, b) => a.turn - b.turn);
    const sure = turns.filter((x) => x.sure), best = sure.length > 1 ? sure.reduce((a, b) => (b.score > a.score ? b : a)) : null;
    out[card] = { card, turns, best, n: turns.reduce((s, x) => s + x.n, 0) };
  }
  return out;
}

/** One row per card for the list. turn = a number, or "best". Ranked rows first; the ones with too few matches after them, most bought first. */
export function rank(rated, turn = "best", by = "place") {
  const rows = Object.values(rated).flatMap((c) => { const x = turn === "best" ? c.best ?? [...c.turns].sort((a, b) => b.n - a.n)[0] : c.turns.find((y) => y.turn === turn); return x ? [{ card: c.card, best: c.best?.turn ?? null, turns: c.turns, ...x, sure: turn === "best" ? !!c.best : x.sure }] : []; });
  const good = turn === "best" ? (a, b) => b.score - a.score : (a, b) => a.place - b.place, used = (a, b) => b.use - a.use || b.n - a.n;
  return rows.sort((a, b) => b.sure - a.sure || (by === "use" || !a.sure ? used(a, b) : good(a, b) || b.n - a.n));
}
