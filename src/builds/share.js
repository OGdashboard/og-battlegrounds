import { createHash } from "node:crypto";
import { counts } from "./buys.js";
import { cleanLobby } from "./heroes.js";

/** Sends the heroes and places of your matches. On unless turned off, and never before the app has said so on screen: until you answer, only matches from then on. Eight heroes in order: no names, no boards, not which one was yours. */
export async function shareLobbies({ pref, box, url, fetch: f = fetch }) {
  const since = pref.heroes === true ? 0 : pref.heroes === false ? null : pref.toldHeroes ?? null;
  if (since === null || !url) return 0;
  let n = 0, done = 0;
  for (const l of box.list.filter((r) => (r.at ?? 0) >= since && !box.sent.includes(r.id)).slice(0, 40)) try {
    const r = await f(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cleanLobby(l)), signal: AbortSignal.timeout(15000) });
    if (!r.ok && r.status !== 400 && r.status !== 413) break; // busy or down: next hour
    box.sent = [...box.sent, l.id].slice(-1000); done++; if (r.ok) n++;
  } catch { break; }
  if (done) box.save();
  return n;
}

/** Sends your winning matches, only after you said yes. A record holds cards, turns and your place: no name, no id of you or your PC. */
export async function share({ pref, lib, url, fetch: f = fetch }) {
  if (pref.share !== true || !url) return 0;
  let n = 0;
  for (const run of lib.mine.filter((r) => !lib.sent.includes(r.id)).slice(0, 20)) try {
    const r = await f(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(run), signal: AbortSignal.timeout(15000) });
    if (!r.ok && r.status !== 400 && r.status !== 413) break; // busy or down: next hour
    lib.sent = [...lib.sent, run.id].slice(-1000); if (r.ok) n++;
  } catch { break; }
  if (n) lib.save();
  return n;
}
/**
 * Sends which cards you bought on which turn and where you finished, won or lost. On unless turned off, and never before the app has said so on screen. Not your hero, not your boards, no name.
 * Older matches stay home: they were played with other cards. The number that keeps a match from being counted twice can't be led back to you.
 */
export async function shareBuys({ pref, lib, url, base = (c) => c, fetch: f = fetch, now = Date.now() }) {
  // Told and no answer yet: only games from then on. A yes covers the recent ones too.
  const since = pref.buys === true ? 0 : pref.buys === false ? null : pref.told ?? null;
  if (since === null || !url) return 0;
  let n = 0;
  // Two app users in one lobby share the match's own number, so the hero goes into the mix.
  const list = lib.games.list.filter((g) => counts(g) && g.at >= since && now - g.at < 35 * 864e5).map((g) => [createHash("sha256").update(`${g.id}:${g.hero}`).digest("hex").slice(0, 16), g]).filter(([id]) => !lib.buysSent.includes(id)).slice(0, 20);
  for (const [id, g] of list) try {
    const r = await f(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ v: 1, id, place: g.place, turn: g.turn, buys: g.buys.map(([t, c]) => [t, base(c)]) }), signal: AbortSignal.timeout(15000) });
    if (!r.ok && r.status !== 400 && r.status !== 413) break; // busy or down: next hour
    lib.buysSent = [...lib.buysSent, id].slice(-1000); if (r.ok) n++;
    lib.save();
  } catch { break; }
  return n;
}
