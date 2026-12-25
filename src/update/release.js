/** App updates: who gets one, and when a release is stopped. Pure decisions, no downloads here. */
import { createHash } from "node:crypto";

export const STAGES = [5, 25, 100];
const H = 3600e3;
export const RULES = { holdHours: 24, quietHours: 72, enough: 30, worst: 0.02, times: 2, silent: 15 };

/** 0-99, fixed for this computer and version, so the same people aren't always first. */
export const bucket = (install, version) => createHash("sha256").update(`${install}:${version}`).digest().readUInt32BE(0) % 100;

/**
 * What this computer should do about a signed release note.
 * `skip` = versions that already failed here. `rescue` = this version won't start, so any version that is not known bad beats staying.
 */
export function decide({ install, version, skip = [], rescue = false }, note) {
  const off = (v) => v === version || skip.includes(v) || note.pulled?.includes(v);
  if (note.pulled?.includes(version)) return off(note.stable) ? null : { to: note.stable, why: "rollback" };
  if (rescue && !off(note.stable)) return { to: note.stable, why: "rescue" };
  if (newer(note.version, version) && !off(note.version) && (rescue || bucket(install, note.version) < note.percent)) return { to: note.version, why: "update" };
  if (newer(note.stable, version) && !off(note.stable)) return { to: note.stable, why: "update" };
  return null;
}
export const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false; };

const rate = (h, k) => (h?.sessions ? h[k] / h.sessions : 0);
/**
 * The hourly shepherd. `health` = opt-in counts per version: { sessions, crashes, simErrors, recent }. `recent` = sessions in the last 3 days.
 * Returns the next note, or the same one to hold.
 */
export function shepherd(note, health, now = Date.now()) {
  if (!note || note.version === note.stable || note.pulled?.includes(note.version)) return { note, did: "nothing to do" };
  if (!health) return { note, did: "holding: no health numbers right now" };
  const h = health[note.version] ?? { sessions: 0, crashes: 0, simErrors: 0 }, base = health[note.stable];
  const { door, ...bare } = note;
  const pull = (why) => ({ note: { ...(door === note.version ? bare : note), percent: 0, pulled: [...(note.pulled ?? []), note.version] }, did: `stopped ${note.version}: ${why}. Everyone goes back to ${note.stable}`, stopped: true });
  for (const [k, name] of [["crashes", "crashes"], ["simErrors", "simulation errors"]]) {
    const limit = Math.max(RULES.worst, rate(base, k) * RULES.times);
    // Early on, a handful of failures is already enough to stop.
    if ((h.sessions >= RULES.enough && rate(h, k) > limit) || (h.sessions < RULES.enough && h[k] >= 3)) {
      return pull(`${h[k]} ${name} in ${h.sessions} sessions`);
    }
  }
  const held = (now - Date.parse(note.since)) / H, share = Math.min(0.9, note.percent / 100);
  // Silence is not good news. If enough PCs should be running it by now and not one has said so, it does not start.
  if (held >= RULES.quietHours && !h.sessions && ((base?.recent ?? 0) * share) / (1 - share) >= RULES.silent) return pull(`no sign of life from ${note.version} after ${Math.round(held / 24)} days`);
  // With few users the numbers may never reach "enough"; three quiet days then count instead.
  if (held < RULES.holdHours || (h.sessions < RULES.enough && held < RULES.quietHours)) return { note, did: `holding at ${note.percent}%` };
  const next = STAGES.find((s) => s > note.percent);
  const since = new Date(now).toISOString();
  return next ? { note: { ...note, percent: next, since }, did: `moved to ${next}%`, moved: true } : { note: { ...bare, stable: note.version, since }, did: `${note.version} is now the stable version`, moved: true };
}
/** Starts a release. Only the files anyone can still be sent to are kept: the stable version, the new one, and the one on the download button. */
export function launch(prev, version, file, now = Date.now()) {
  const stable = prev?.stable ?? version, door = prev?.door, files = { [version]: file };
  for (const v of [stable, door]) if (prev?.files?.[v]) files[v] ??= prev.files[v];
  return { version, stable, percent: prev?.stable ? STAGES[0] : 100, since: new Date(now).toISOString(), pulled: (prev?.pulled ?? []).slice(-50), files, ...(files[door] && { door }) };
}
/**
 * Puts the newest version on the download button, for when the stable one there has a fault.
 * Only new downloads change. Everyone who already has the app still gets it in steps, on the same clock.
 */
export const front = (note) => ([note.stable, note.door, ...(note.pulled ?? [])].includes(note.version) ? note : { ...note, door: note.version });
