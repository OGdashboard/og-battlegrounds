/** Collects shared wins once a day, throws out anything that can't be real, and publishes the rest signed. */
import { gzipSync } from "node:zlib";
import { cleanTable } from "../builds/buys.js";
import { lookup, tribeOf } from "../builds/comps.js";
import { cleanRun } from "../builds/run.js";
import { seal, sha } from "../pack/format.js";

const PER_BUILD = 40;

/** The matches worth showing: known cards only, each match once, first places first, then the newest game data. */
export function choose(runs, pack) {
  const ids = new Set(), by = new Map(), base = lookup(pack);
  for (const r of runs.map((x) => cleanRun(x, pack.cards)).filter(Boolean).sort((a, b) => a.place - b.place || +b.build - +a.build)) {
    // Tavern tier only goes up, a minion can't be from far above it that early, and a hero has to be a hero.
    const odd = r.turns.some((q, i) => (i && (q.tier < r.turns[i - 1].tier || q.t !== r.turns[i - 1].t + 1)) || (q.t <= 3 && q.tier > 4) || q.b.some((m) => pack.cards[base(m[0])]?.type !== "minion"));
    if (odd || ids.has(r.id) || pack.cards[r.hero]?.type !== "hero") continue;
    ids.add(r.id);
    const k = tribeOf(r.turns.at(-1).b.map((m) => m[0]), pack) ?? "Mixed", l = by.get(k) ?? by.set(k, []).get(k);
    if (l.length < PER_BUILD) l.push(r);
  }
  return [...by.values()].flat().sort((a, b) => (a.id < b.id ? -1 : 1));
}

export async function collect({ url, seed, pack, state, priv, write, drop = () => {}, fetch: f = fetch, now = Date.now() }) {
  if (now - Date.parse(state.at ?? 0) < 20 * 3600e3) return { state, did: "looked today already" };
  let sent;
  try { const r = await f(url, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(String(r.status)); sent = (await r.json()).runs; if (!Array.isArray(sent)) throw new Error("no list"); }
  catch (e) { if (state.seq) return { state, did: `kept what is out there: ${e.message}` }; sent = []; }
  const runs = choose([...seed, ...sent], pack), body = JSON.stringify(runs), mark = sha(body), next = { ...state, at: new Date(now).toISOString() };
  if (mark === state.mark) return { state: next, did: "nothing new" };
  const seq = (state.seq ?? 0) + 1, file = `builds-${seq}.gz`, b = gzipSync(Buffer.from(body), { level: 9, mtime: 0 });
  write(`live/site/${file}`, b);
  write("live/site/builds.json", seal("builds", { seq, file, sha256: sha(b), size: b.length }, priv));
  if (seq > 2) drop(`live/site/builds-${seq - 2}.gz`); // the one before stays for anyone mid-download
  return { state: { ...next, seq, mark }, did: `published ${runs.length} winning games`, published: true };
}

/** The website's totals of what was bought on which turn: checked, cards of this patch only, signed. Once a day. */
export async function collectBuys({ url, pack, state, priv, write, drop = () => {}, fetch: f = fetch, now = Date.now() }) {
  if (!url || now - Date.parse(state.at ?? 0) < 20 * 3600e3) return { state, did: "looked today already" };
  let t;
  try { const r = await f(url, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(String(r.status)); t = cleanTable((await r.json()).table, (id) => !!pack.cards[id] && !pack.cards[id].golden); if (!t) throw new Error("not a table"); }
  catch (e) { return { state, did: `kept what is out there: ${e.message}` }; }
  const body = JSON.stringify(t), mark = sha(body), next = { ...state, at: new Date(now).toISOString() };
  if (!t.games || mark === state.mark) return { state: next, did: "nothing new" };
  const seq = (state.seq ?? 0) + 1, file = `buys-${seq}.gz`, b = gzipSync(Buffer.from(body), { level: 9, mtime: 0 });
  write(`live/site/${file}`, b);
  write("live/site/buys.json", seal("buys", { seq, file, sha256: sha(b), size: b.length }, priv));
  if (seq > 2) drop(`live/site/buys-${seq - 2}.gz`);
  return { state: { ...next, seq, mark }, did: `published ${t.games} games`, published: true };
}
