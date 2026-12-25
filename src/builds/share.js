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
