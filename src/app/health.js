/**
 * Opt-in, anonymous error counts. Off until the player ticks the box.
 * What is sent: a version number and yes/no answers to "did it run", "did it crash", "did the odds fail", "was the log unreadable",
 * each at most once a day. No name, no id, no cards, no log lines.
 */
export async function report({ pref, save, counts, boot = {}, version, url, fetch: f = fetch, day = new Date().toISOString().slice(0, 10) }) {
  if (!pref.reports) return [];
  if (pref.sent?.day !== day) pref.sent = { day };
  const by = {}, add = (v, k) => { if (!pref.sent[`${k} ${v}`]) (by[v] ??= {})[k] = 1; };
  add(version, "sessions");
  if (boot.crash) add(boot.crash.version, "crashes"); // may be an older version: the one this PC was rescued from
  if (counts.simErrors) add(version, "simErrors");
  if (counts.logBroken) add(version, "logBroken");
  const sent = [];
  for (const [v, x] of Object.entries(by)) try {
    const r = await f(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version: v, sessions: 0, crashes: 0, simErrors: 0, logBroken: 0, ...x }), signal: AbortSignal.timeout(15000) });
    if (r.ok) { for (const k in x) pref.sent[`${k} ${v}`] = 1; sent.push({ version: v, ...x }); }
  } catch { /* the next hour tries again */ }
  if (sent.length) save();
  return sent;
}
