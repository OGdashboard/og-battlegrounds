/** The comp tier list: which comps are strongest now, and which one the board in front of you leans to. The list itself is data (guides/comps.json) and comes with the card data. */
import { lookup } from "./comps.js";

export const TIERS = ["S", "A", "B", "C", "D"];
const FROM = [["S", 3.1], ["A", 2.6], ["B", 1.6], ["C", 1]], top = (x) => Math.min(4, Math.max(0, x));

/**
 * Our own rating, 0 to 4. 75%: where boards like this finish (average 3.2 or better is full marks, 3.9 none), held closer to the middle when there are few games.
 * 25%: how easy it is to get going, from today's cards: fewer cards, from lower tavern tiers, with a stand-in. Nobody's opinion is in it.
 */
export function score(c, pack) {
  const n = c.games ?? 0, place = c.place && n ? (n * c.place + 5000 * 3.5) / (n + 5000) : null;
  const work = c.commit.reduce((t, s) => t + Math.min(...s.map((id) => pack.cards[id].tier)) / Math.sqrt(s.length), 0);
  return 0.75 * (place ? top(((3.9 - place) / 0.7) * 4) : 0) + 0.25 * top((18 - work) / 3);
}
/** Without games behind it a comp stays at D, however easy it looks. */
export const tierOf = (c, pack) => { const s = score(c, pack); return (c.place && FROM.find(([, n]) => s >= n)?.[0]) || "D"; };

/** The tribe a comp is known by. */
const typeOf = (c) => c.tribes[0] ?? "Mixed";

/** The newest list there is: the one in the card data, or the one the app came with. */
export const newest = (...l) => l.filter((g) => g?.kind === "comps" && Array.isArray(g.comps)).sort((a, b) => (a.at < b.at ? 1 : -1))[0] ?? null;

/** Ready to use with today's cards, best first. A card that left the tavern drops out; a comp that can't be started without it goes too. */
export function guide(g, pack) {
  const live = (l) => (Array.isArray(l) ? l : []).filter((id) => pack.cards[id]?.pool && pack.cards[id].type === "minion");
  return (g?.comps ?? []).filter((c) => typeof c?.id === "string" && typeof c.name === "string" && Array.isArray(c.commit) && c.commit.length).map((c) => ({
    id: c.id, name: c.name, tribes: c.tribes ?? [], how: c.how ?? "", place: c.place ?? null, top4: c.top4 ?? null, games: c.games ?? 0,
    commit: c.commit.map(live), core: live(c.core), add: live(c.add), start: live(c.start),
  })).filter((c) => c.commit.every((s) => s.length) && c.tribes.every((t) => pack.tribes.includes(t))).map((c) => ({ ...c, tier: tierOf(c, pack), score: score(c, pack) })).sort((a, b) => b.score - a.score);
}

/**
 * Where a board can go, best direction first. A card only one comp wants says more than one that fits everywhere.
 * `cards` = board and hand, `shop` = what Bob offers now, `lobby` = the tribes in this match, or null while unknown.
 */
export function directions(list, { cards, shop = [], lobby = null }, pack) {
  const base = lookup(pack), have = new Set(cards.map(base)), offer = new Set(shop.map(base)), uses = new Map();
  for (const c of list) for (const id of new Set([...c.core, ...c.start])) uses.set(id, (uses.get(id) ?? 0) + 1);
  const worth = (id) => 1 / Math.sqrt(uses.get(id) ?? 1), sum = (l) => l.reduce((n, id) => n + worth(id), 0);
  return list.map((c) => {
    const open = c.commit.filter((s) => !s.some((id) => have.has(id))), must = new Set(c.commit.flat()), signs = new Set([...must, ...c.start]);
    const filled = c.commit.filter((s) => s.some((id) => have.has(id))).map((s) => s.find((id) => have.has(id)));
    const other = [...new Set([...c.core, ...c.start])].filter((id) => have.has(id) && !filled.includes(id));
    // What opens the comp first, then the rest of its core.
    const rest = c.core.filter((id) => !have.has(id) && !must.has(id)), next = (open.length ? open : rest.map((id) => [id]));
    const buy = [...new Set([...open.flat(), ...rest, ...(open.length ? c.start : [])])].filter((id) => offer.has(id) && !have.has(id));
    const fits = 3 * sum(filled) + sum(other) + 0.3 * c.add.filter((id) => have.has(id)).length + (open.length ? 0 : 2);
    return { id: c.id, name: c.name, type: typeOf(c), tier: c.tier, ready: !open.length, have: c.core.filter((id) => have.has(id)).length, of: c.core.length, next, buy, out: !!lobby && c.tribes.some((t) => !lobby.has(t)), sign: [...signs].some((id) => have.has(id)), fits: fits + c.score / 4 };
  }).sort((a, b) => a.out - b.out || b.fits - a.fits);
}
/** The few worth showing: something of theirs is already yours, and the match has their tribes. */
export const best = (all, n = 3) => all.filter((d) => d.sign && !d.out).slice(0, n);

/** The one thing to do next for a comp, in as few words as it takes. `at` = your tavern tier: a card from above it is named with its own. */
export function step(d, pack, at = 7) {
  const name = (id) => pack.cards[id].name.replace(/,.*/, "");
  if (d.buy.length) return `Buy ${name(d.buy[0])} now`;
  return d.next.length ? `Find ${d.next[0].map((id) => name(id) + (pack.cards[id].tier > at ? ` (tier ${pack.cards[id].tier})` : "")).join(" or ")}` : "All core cards in";
}
export const say = (d, pack, at) => `${d.tier} · ${d.name} (${d.type})${d.ready ? " · Commit" : ""} · ${step(d, pack, at)}${d.out ? " · Tribe not in this match" : ""}`;

/** Your own record with each comp, from the final boards in your game log. */
export function record(list, games, pack) {
  const out = {};
  for (const g of games) {
    if (!g.place || g.duos || !g.b?.length) continue;
    const d = directions(list, { cards: g.b.map((m) => m[0]) }, pack).find((x) => x.ready);
    if (d) { const r = (out[d.id] ??= { games: 0, sum: 0 }); r.games++; r.sum += g.place; }
  }
  return Object.fromEntries(Object.entries(out).map(([id, r]) => [id, { games: r.games, avg: r.sum / r.games }]));
}

/** The list as the Comps window shows it. */
export function presentGuide(list, g, pack, found = [], yours = {}) {
  const at = Object.fromEntries(found.map((d) => [d.id, d])), card = (id) => ({ id, name: pack.cards[id].name, tier: pack.cards[id].tier });
  return {
    at: g?.at ?? null, go: best(found).map((d) => d.id), old: !!g && +pack.build > +g.build,
    comps: list.map((c) => { const d = at[c.id]; return { id: c.id, name: c.name, type: c.tribes.join(" and ") || "Mixed", tier: c.tier, how: c.how, place: c.place, top4: c.top4, you: yours[c.id] ?? null, start: c.start.map(card), commit: c.commit.map((s) => s.map(card)), core: c.core.map(card), add: c.add.map(card), now: d ? { have: d.have, of: d.of, ready: d.ready, out: d.out, fits: d.sign && !d.out, step: step(d, pack) } : null }; }),
  };
}
