/** The hourly patch watcher. Pure logic; the workflow hands it files, keys and a way to email. */
import { buildWithRepair } from "../pack/build.js";
import { sha } from "../pack/format.js";
import { LOG } from "../log/patterns.js";
import { cardFile, latestBuild } from "./sources.js";
import { publishPack } from "./publish.js";

export async function watch({ state, prev, fights, extras, priv, write, approved, changelog, notify, fetch: f = fetch, now = new Date() }) {
  const s = { failures: 0, seq: 0, ...state, checked: now.toISOString() };
  let latest;
  try { latest = await latestBuild(f); }
  catch (e) {
    s.failures++;
    // Card sites have short outages. A full day of them is worth a mail; one per outage.
    if (s.failures === 24) await notify({ title: "Battlegrounds app: card data has been unreachable for a day", problem: `The two sites that announce new Hearthstone patches have not answered for 24 hours (${e.message}). Players keep the last good data, so nothing is broken for them.`, action: "Wait one more day. If a second day passes, open hearthstonejson.com in a browser; if it is gone for good, ask Claude to point the watcher at a new source." });
    return { state: s, did: `no answer (${s.failures} in a row)` };
  }
  s.failures = 0;
  // Our own ingredients (effects, guides, replays, log patterns) can change without a patch. That is worth a new pack too.
  const mix = sha(JSON.stringify([extras, LOG, fights.map((x) => x.id)])).slice(0, 16), same = prev && latest.build <= +prev.build;
  // Nothing published yet: the first approved run must publish, new patch or not.
  const first = approved && !s.seq;
  if (same && !first && (s.mix === mix || !s.mix)) { s.mix = mix; return { state: s, did: "up to date" }; }
  if (same) latest.build = +prev.build;
  const xml = await cardFile(latest.build, f);
  if (!xml) {
    s.waiting = s.waiting?.build === latest.build ? s.waiting : { build: latest.build, since: now.toISOString() };
    if (now - Date.parse(s.waiting.since) > 72 * 3600e3 && !s.waiting.told) { s.waiting.told = true; await notify({ title: `Battlegrounds app: patch ${latest.build} has no card file after 3 days`, problem: "Hearthstone patched, but the site that publishes full card data has not posted it. Players still see the previous patch's cards.", action: "Check github.com/HearthSim/hsdata for a note about delays. No change is needed on your side unless they have stopped for good." }); }
    return { state: s, did: `build ${latest.build} announced, waiting for its card file` };
  }
  delete s.waiting;
  let r;
  try { r = buildWithRepair({ xml, fights, ...extras, now }, prev); } catch (e) { r = { ok: false, bad: [{ text: e.message }], tried: [{ why: "normal build", failed: [e.message] }] }; }
  if (!r.ok) {
    if (s.failedBuild !== latest.build) await notify({ title: `Battlegrounds app: patch ${latest.build} needs a look`, problem: `The new patch did not pass the safety checks, even after ${r.tried.length} automatic ${r.tried.length === 1 ? "try" : "tries"}. Players keep the last good data. What failed: ${r.bad.map((b) => b.text).join(" ")}`, action: `Open Claude and say: "Fix the og-battlegrounds pack for build ${latest.build}."` });
    s.failedBuild = latest.build;
    return { state: s, did: "failed checks, nothing published", result: r };
  }
  delete s.failedBuild;
  if (!approved) return { state: s, did: `build ${latest.build} passed every check; waiting for the first release to be approved`, result: r };
  s.seq++;
  const pub = publishPack({ pack: r.pack, prev, priv, seq: s.seq, write, changelog, now, note: r.repaired ? "Some odds are marked as estimates while this patch is being checked." : "" });
  s.build = r.pack.build; s.mix = mix;
  return { state: s, did: `published build ${s.build}${r.repaired ? " after a repair" : ""}`, result: r, published: pub };
}
