/** App updates: who gets one, and when a release is stopped. Pure decisions, no downloads here. */
import { createHash } from "node:crypto";

const H = 3600e3;
export const RULES = { holdHours: 24, quietHours: 72, enough: 30, worst: 0.02, times: 2, silent: 15 };

/** How the owner's PC is named in a public note: a fingerprint of its random id, which gives nothing away. */
export const mark = (install) => createHash("sha256").update(`first:${install}`).digest("hex");

/**
 * What this computer should do about a signed release note.
 * `skip` = versions that already failed here. `rescue` = this version won't start, so any released version that is not known bad beats staying.
 * A new version goes to the owner's PCs (`note.first`) and to nobody else until `percent` is 100. Apps up to 1.0.6 only know `percent`, so 0 keeps them out too.
 */
export function decide({ install, version, skip = [], rescue = false }, note) {
  const off = (v) => v === version || skip.includes(v) || note.pulled?.includes(v);
  if (note.pulled?.includes(version)) return off(note.stable) ? null : { to: note.stable, why: "rollback" };
  if (rescue && !off(note.stable)) return { to: note.stable, why: "rescue" };
  if (newer(note.version, version) && !off(note.version) && (note.percent >= 100 || note.first?.includes(mark(install)))) return { to: note.version, why: "update" };
  if (newer(note.stable, version) && !off(note.stable)) return { to: note.stable, why: "update" };
  return null;
}
export const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false; };

const rate = (h, k) => (h?.sessions ? h[k] / h.sessions : 0);
/**
 * The hourly shepherd. `health` = opt-in counts per version: { sessions, crashes, simErrors, recent }. `recent` = sessions in the last 3 days.
 * It stops a bad version at any point, and makes a good one the stable version. It never sends one to everyone: only the owner does (`everyone`).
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
  const held = (now - Date.parse(note.since)) / H;
  if (note.percent < 100) return { note, did: `${note.version} is on the owner's PC only, until the owner sends it to everyone` };
  // Silence is not good news. If enough PCs should be running it by now and not one has said so, it does not start.
  if (held >= RULES.quietHours && !h.sessions && (base?.recent ?? 0) >= RULES.silent) return pull(`no sign of life from ${note.version} after ${Math.round(held / 24)} days`);
  // With few users the numbers may never reach "enough"; three quiet days then count instead.
  if (held < RULES.holdHours || (h.sessions < RULES.enough && held < RULES.quietHours)) return { note, did: `watching ${note.version}, everyone has it` };
  const since = new Date(now).toISOString();
  return { note: { ...bare, stable: note.version, since }, did: `${note.version} is now the stable version`, moved: true };
}
/** Starts a release, on the owner's PCs only (`first` = their marks). Only the files anyone can still be sent to are kept: the stable version, the new one, and the one on the download button. */
export function launch(prev, version, file, { first = [], now = Date.now() } = {}) {
  // A version the owner already sent to everyone stays on offer to everyone while the next one is being tried.
  const out = prev?.percent >= 100 && !prev.pulled?.includes(prev.version), stable = (out ? prev.version : prev?.stable) ?? version, door = prev?.door, files = { [version]: file };
  for (const v of [stable, door]) if (prev?.files?.[v]) files[v] ??= prev.files[v];
  return { version, stable, percent: prev?.stable ? 0 : 100, first, since: new Date(now).toISOString(), pulled: (prev?.pulled ?? []).slice(-50), files, ...(files[door] && { door }) };
}
/** The owner says yes: everyone who has the app gets the newest version, and so do new downloads. */
export const everyone = (note, now = Date.now()) => (note.version === note.stable || note.percent >= 100 || note.pulled?.includes(note.version) ? note : { ...note, percent: 100, door: note.version, since: new Date(now).toISOString() });
/** The owner wants the website to hand out the newest version already. Nobody who has the app is updated by this. */
export const download = (note) => (note.pulled?.includes(note.version) || note.door === note.version ? note : { ...note, door: note.version });
