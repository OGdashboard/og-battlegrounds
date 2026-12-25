/** App updates: who gets one, and when a release is stopped. Pure decisions, no downloads here. */
import { createHash } from "node:crypto";

export const STAGES = [5, 25, 100];
const H = 3600e3;
export const RULES = { holdHours: 24, quietHours: 72, enough: 30, worst: 0.02, times: 2 };

/** 0-99, fixed for this computer and version, so the same people aren't always first. */
export const bucket = (install, version) => createHash("sha256").update(`${install}:${version}`).digest().readUInt32BE(0) % 100;

/** What this computer should do about a signed release note. */
export function decide({ install, version }, note) {
  if (note.pulled?.includes(version)) return version === note.stable ? null : { to: note.stable, why: "rollback" };
  if (newer(note.version, version) && !note.pulled?.includes(note.version) && bucket(install, note.version) < note.percent) return { to: note.version, why: "update" };
  if (newer(note.stable, version)) return { to: note.stable, why: "update" };
  return null;
}
export const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false; };

const rate = (h, k) => (h?.sessions ? h[k] / h.sessions : 0);
/**
 * The hourly shepherd. `health` = opt-in counts per version: { sessions, crashes, simErrors }.
 * Returns the next note, or the same one to hold.
 */
export function shepherd(note, health, now = Date.now()) {
  if (!note || note.version === note.stable || note.pulled?.includes(note.version)) return { note, did: "nothing to do" };
  if (!health) return { note, did: "holding: no health numbers right now" };
  const h = health[note.version] ?? { sessions: 0, crashes: 0, simErrors: 0 }, base = health[note.stable];
  for (const [k, name] of [["crashes", "crashes"], ["simErrors", "simulation errors"]]) {
    const limit = Math.max(RULES.worst, rate(base, k) * RULES.times);
    // Early on, a handful of failures is already enough to stop.
    if ((h.sessions >= RULES.enough && rate(h, k) > limit) || (h.sessions < RULES.enough && h[k] >= 3)) {
      return { note: { ...note, percent: 0, pulled: [...(note.pulled ?? []), note.version] }, did: `stopped ${note.version}: ${h[k]} ${name} in ${h.sessions} sessions. Everyone goes back to ${note.stable}`, stopped: true };
    }
  }
  const held = (now - Date.parse(note.since)) / H;
  // With few users the numbers may never reach "enough"; three quiet days then count instead.
  if (held < RULES.holdHours || (h.sessions < RULES.enough && held < RULES.quietHours)) return { note, did: `holding at ${note.percent}%` };
  const next = STAGES.find((s) => s > note.percent);
  const since = new Date(now).toISOString();
  return next ? { note: { ...note, percent: next, since }, did: `moved to ${next}%`, moved: true } : { note: { ...note, stable: note.version, since }, did: `${note.version} is now the stable version`, moved: true };
}
export const launch = (prev, version, files, now = Date.now()) => ({ version, stable: prev?.stable ?? version, percent: prev?.stable ? STAGES[0] : 100, since: new Date(now).toISOString(), pulled: prev?.pulled ?? [], files: { ...(prev?.files ?? {}), [version]: files } });
