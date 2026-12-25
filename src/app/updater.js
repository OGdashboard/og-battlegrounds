/** Fetches and installs app versions. Only ever runs a file whose fingerprint is in a note signed by us. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { open, sha } from "../pack/format.js";
import { decide } from "../update/release.js";
import { readJson, writeJson } from "./disk.js";

const DAY = 864e5;
const matches = (file, want) => { try { return fs.statSync(file).size === want.size && sha(fs.readFileSync(file)) === want.sha256; } catch { return false; } };

/** Null = nothing to say. { seen } = nothing to do. { to, why, file, want, seen } = downloaded, checked and ready to install. */
export async function appUpdate({ base, download, keys, install, version, dir, fetch: f = fetch, seen = 0, skip = [], rescue = false }) {
  const r = await f(new URL("release.json", base), { cache: "no-store", signal: AbortSignal.timeout(30000) });
  if (!r.ok) return null;
  const note = open("release", await r.text(), keys), at = Date.parse(note.since);
  if (at < seen) return null; // an old note replayed
  const go = decide({ install, version, skip, rescue }, note), want = go && note.files[go.to];
  if (!go || !want?.url.startsWith(download)) return { seen: at };
  const file = path.join(dir, `setup-${go.to}.exe`);
  if (!matches(file, want)) {
    const q = await f(want.url, { signal: AbortSignal.timeout(1800e3) });
    if (!q.ok) return { seen: at };
    const b = Buffer.from(await q.arrayBuffer());
    if (b.length !== want.size || sha(b) !== want.sha256) throw new Error("installer does not match its signature");
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file + ".tmp", b); fs.renameSync(file + ".tmp", file);
  }
  return { ...go, file, want, seen: at };
}

/** Versions not to try again for now: ones that would not start on this PC, and one whose installer already failed twice this week. */
export const skips = (pref, now = Date.now()) => [...(pref.bad ?? []), ...(pref.tries?.n >= 2 && now - pref.tries.at < 7 * DAY ? [pref.tries.to] : [])];
export const tried = (pref, to, now = Date.now()) => { pref.tries = { to, n: (pref.tries?.to === to ? pref.tries.n : 0) + 1, at: now }; };

/**
 * Hands over to the installer, which waits for this app to close, replaces it and starts the new one.
 * Only one installer can run at a time, and a second one gives up without a word. So: watch it for a moment, and if it
 * left right away, try again. False if Windows would not run it or it kept giving up: then we simply stay.
 */
export async function hand(r, run = spawn, { tries = 8, watch = 3000, pause = 2500 } = {}) {
  if (!matches(r.file, r.want)) return false;
  for (let i = 0; i < tries; i++) {
    const at = await new Promise((ok) => {
      const p = run(r.file, ["/S", "--updated", "--force-run"], { detached: true, stdio: "ignore" }), t = setTimeout(() => { p.unref(); ok("work"); }, watch);
      const end = (how) => () => { clearTimeout(t); ok(how); };
      p.once("error", end("refused")); p.once("exit", end("gone"));
    });
    if (at !== "gone") return at === "work";
    await new Promise((ok) => setTimeout(ok, pause));
  }
  return false;
}

/** This version keeps dying at the start. Remember that, and move to one that works. True once an installer has taken over. */
export async function rescue({ cfg, dir, files, version, run, fetch, pace }) {
  const pref = readJson(files.pref);
  pref.bad = [...new Set([...(pref.bad ?? []), version])].slice(-20); writeJson(files.pref, pref);
  const r = await appUpdate({ ...cfg, dir, version, install: pref.install ?? "", seen: pref.seen ?? 0, skip: pref.bad, rescue: true, ...(fetch && { fetch }) });
  if (!r?.file) return false;
  tried(pref, r.to); writeJson(files.pref, pref);
  return hand(r, run, pace);
}
