/** What the side panel says: the turn, your totals, your hero and this session. Plain words and numbers, ready to show. */
import { lookup } from "../builds/comps.js";
import { sessions } from "../builds/games.js";

export const HEROES = "https://ogdashboard.com/battlegrounds/heroes";
/** A skin is the same hero with another picture. */
export const plainHero = (id) => id.replace(/_SKIN_\w+$/, "");
const plus = (v) => v && v.map((n) => `+${n.toLocaleString("en-US")}`).join("/");

/** Tribes in this match. A minion of two tribes proves neither, so only those of a single tribe count. Null until all five have shown up. */
export function tribesOf(cards, pack) {
  const out = new Set();
  for (const id of cards) { const c = pack.cards[id]; if (c?.pool && c.races?.length === 1 && c.races[0] !== "All") out.add(c.races[0]); }
  return out.size === 5 ? [...out].sort() : null;
}

/** The totals worth a line right now. What you don't have is left out. */
export function rows(s) {
  return [
    ["Blood Gems", plus(s.gem)],
    ["Tavern spells", plus(s.spell)],
    ["Spells cast", s.cast ? `${s.cast}${s.castNow ? ` (${s.castNow} this turn)` : ""}` : null],
    ["Gold next turn", s.extra ? `+${s.extra}` : null],
    ["Tavern minions", plus(s.shop)],
    ["Beasts", plus(s.beasts)],
    ["Undead Attack", plus(s.undead)],
    ["Elementals", plus(s.elementals)],
    ["Pirates", plus(s.pirates)],
  ].filter(([, v]) => v);
}

/** Your hero, how you did with it before, and the page with its tips. With the types of this match, that page shows only cards you can be offered. */
export function heroOf(id, games, pack, types = null) {
  const hero = plainHero(id), c = pack.cards[hero];
  if (!c?.draft) return null; // still choosing
  const l = games.filter((g) => g.place && plainHero(g.hero) === hero);
  return { id: hero, name: c.name, url: `${HEROES}?hero=${encodeURIComponent(hero)}${types ? `&types=${types.map(encodeURIComponent).join(",")}` : ""}`, games: l.length, avg: l.length ? l.reduce((n, g) => n + g.place, 0) / l.length : null };
}

/** This session in one glance: average place and the last places, newest first. Null before the first game. */
export function sessionOf(list, pack, now) {
  const s = sessions(list.slice(0, 60), pack, now)[0];
  if (!s?.current) return null;
  return { count: s.count, avg: s.avg, top4: s.top4, first: s.first, last: s.games.slice(0, 5).map((g) => ({ place: g.place, hero: g.hero })) };
}

/** The picture of a card. A golden copy has the picture of the card it is a copy of. */
export const artOf = (id, pack) => `https://art.hearthstonejson.com/v1/256x/${lookupOnce(pack)(id)}.jpg`;
let memo = null;
const lookupOnce = (pack) => (memo?.pack === pack ? memo : (memo = { pack, f: lookup(pack) })).f;
