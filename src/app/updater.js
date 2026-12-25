/** Fetches and installs app versions. Only ever runs a file whose fingerprint is in a note signed by us. */
import fs from "node:fs";
import path from "node:path";
import { open, sha } from "../pack/format.js";
import { decide } from "../update/release.js";

export async function appUpdate({ base, keys, install, version, dir, fetch: f = fetch, seen = 0 }) {
  const r = await f(new URL("release.json", base), { cache: "no-store" });
  if (!r.ok) return null;
  const note = open("release", await r.text(), keys);
  if (Date.parse(note.since) < seen) return null; // an old note replayed
  const go = decide({ install, version }, note);
  if (!go) return { seen: Date.parse(note.since) };
  const want = note.files[go.to];
  if (!want || !want.url.startsWith("https://github.com/")) return null;
  const q = await f(want.url);
  if (!q.ok) return null;
  const b = Buffer.from(await q.arrayBuffer());
  if (b.length !== want.size || sha(b) !== want.sha256) throw new Error("installer does not match its signature");
  const file = path.join(dir, `setup-${go.to}.exe`);
  fs.writeFileSync(file, b);
  return { ...go, file, seen: Date.parse(note.since) };
}
