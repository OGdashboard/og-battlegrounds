/**
 * What to do with this turn's Gold, in one line. The rules are in plan.js; this answers their questions from what is on the screen:
 * your board, hand, Health and Gold, and what Bob has on offer.
 */
import { decide, goldAt } from "./plan.js";
import { minionCost, skips } from "./heroes.js";

const prices = (pack) => [2, 3, 4, 5, 6].map((n) => pack.cards[`TB_BaconShopTechUp0${n}_Button`]?.cost);
const value = (m) => m.atk + m.hp;

/** x: { turn, tier, gold, price, hero, life, cap, board, hand, shop, lost }: lost = how many of the last fights in a row. Gold and price may be missing. */
export function facts(x, pack) {
  const plain = (m) => !m.PREMIUM && !pack.cards[m.card]?.golden, mine = [...x.board, ...x.hand.filter((m) => m.atk !== undefined)].filter(plain).map((m) => m.card);
  const count = (l) => l.reduce((o, c) => o.set(c, (o.get(c) ?? 0) + 1), new Map()), own = count(mine), pairs = [...own.values()].filter((n) => n === 2).length;
  // A copy on offer of a minion you have one of makes a new pair.
  const fresh = new Set(x.shop.filter((m) => own.get(m.card) === 1).map((m) => m.card)).size;
  const least = x.board.length ? Math.min(...x.board.map(value)) : 0, better = x.shop.filter((m) => own.has(m.card) || value(m) > least).length;
  return {
    pair: pairs + fresh >= 1, pairs: pairs + Math.min(fresh, 2) >= 2, two: better >= 2, none: better === 0,
    weak: x.lost >= 2 || (x.life != null && x.life <= (x.cap ?? 0)), triple: x.hand.some((m) => m.atk !== undefined && !plain(m)), shaky: x.lost >= 1 && x.life != null && x.life <= 2 * (x.cap ?? 0),
    // One copy short of a triple from this very tier. What a build still needs, only the player knows.
    need: [...own].some(([c, k]) => k === 2 && pack.cards[c]?.tier === x.tier), fresh: true, steady: true,
    else: true, always: true, token: false,
  };
}
const list = (l) => l.filter(Boolean).join(", ");
const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;

/** `plan` = the answer given when the turn began, so buying a minion doesn't turn the advice around. Returns { plan, text } or null. */
export function coach(x, pack, plan) {
  const base = prices(pack), minion = minionCost(x.hero, pack);
  if (base.some((p) => !p) || x.turn <= skips(x.hero, pack) ) return null;
  const price = x.tier >= 6 ? null : x.price, whole = goldAt(x.turn);
  if (price === undefined || Number.isNaN(price)) return null;
  const same = plan?.turn === x.turn, touched = same && (x.gold !== undefined ? x.gold !== plan.gold : x.tier !== plan.tier);
  if (!touched) {
    // A new turn: Bob's minions and the new price arrive a moment later.
    if (!x.shop.length) return null;
    const gold = x.gold ?? whole, f = facts(x, pack), all = decide({ turn: Math.min(10, x.turn), tier: x.tier, price, gold, minion }, base), step = all.find((s) => f[s.when]) ?? all.at(-1);
    const up = step.to > x.tier, why = { weak: "you need a stronger board", triple: "golden minion waiting", none: "nothing better in the shop", two: "two better minions in the shop", pair: "you can make a pair", pairs: "you can have two pairs", need: "one copy short of a triple", shaky: "build a safer board first", fresh: `first turn on ${x.tier}`, steady: "steady board" }[step.when];
    const todo = list([step.sell && `sell your weakest`, up && `upgrade to ${step.to}`, step.buy && `buy ${step.buy}`, step.dig && `${step.dig} Gold on refreshes to find it`, step.roll === 1 && "a 1-Gold spell or a refresh", step.roll > 1 && `a ${step.roll}-Gold spell (or sell your weakest and buy 1 more)`, step.when === "triple" && "then play the golden minion"]);
    return { plan: { turn: x.turn, tier: x.tier, gold: x.gold, to: step.to }, text: `${gold} Gold: ${up ? "" : `stay on ${x.tier}, `}${todo}${why ? ` (${why})` : ""}` };
  }
  const left = x.gold;
  if (left === undefined) return { plan, text: null };
  if (left <= 0) return { plan, text: "All Gold used" };
  const text = plan.to > x.tier && price !== null && price <= left ? `upgrade to ${x.tier + 1}` : left >= minion ? `buy ${Math.floor(left / minion)}` : left === minion - 1 ? `buy a ${left}-Gold spell, or sell your weakest and buy a minion` : "buy a 1-Gold spell or refresh";
  return { plan, text: `${n(left, "Gold", "Gold")} left: ${text}` };
}
