/** Once a day: everyone's shared matches, added up per hero by the website, checked here and published signed as live/site/heroes.json. */
import { offered } from "../builds/heroes.js";
import { seal } from "../pack/format.js";

/** Keeps only heroes the game can offer, with numbers that can be real. */
export function table(rows, pack) {
  const of = offered(pack), t = new Map();
  for (const r of rows) {
    const id = of(r?.hero), n = Number(r?.n), sum = Number(r?.sum), first = Number(r?.first);
    if (!id || !Number.isInteger(n) || n < 1 || !(sum >= n && sum <= 8 * n) || !(first >= 0 && first <= n)) continue;
    const x = t.get(id) ?? t.set(id, [0, 0, 0]).get(id); x[0] += n; x[1] += sum; x[2] += first;
  }
  return Object.fromEntries([...t].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, [n, sum, first]]) => [id, [n, Math.round((sum / n) * 100) / 100, Math.round((first / n) * 1000) / 1000]]));
}

export async function heroes({ url, pack, state, priv, write, fetch: f = fetch, now = Date.now() }) {
  if (now - Date.parse(state.at ?? 0) < 20 * 3600e3) return { state, did: "counted today already" };
  let got;
  try { const r = await f(url, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(String(r.status)); got = await r.json(); if (!Array.isArray(got.heroes) || !Number.isInteger(got.games)) throw new Error("no list"); }
  catch (e) { return { state, did: `kept what is out there: ${e.message}` }; }
  const at = new Date(now).toISOString(), seq = (state.seq ?? 0) + 1, h = table(got.heroes, pack);
  // An empty answer after a full one is a fault, not news.
  if (!Object.keys(h).length && state.games) return { state, did: "kept what is out there: the list came back empty" };
  write("live/site/heroes.json", seal("heroes", { seq, at, days: got.days, games: got.games, h }, priv));
  return { state: { seq, at, games: got.games }, did: `published ${Object.keys(h).length} heroes from ${got.games} matches`, published: true };
}
