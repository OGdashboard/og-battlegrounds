/** Installs an older published version on this machine and waits for it to become the current one by itself, from the real addresses. */
import { execFileSync, spawn } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { randomUUID } from "node:crypto"; import { open, sha } from "../src/pack/format.js"; import { bucket, newer } from "../src/update/release.js";
if (!process.env.CI) throw new Error("Only for the build machine");
const from = process.argv[2], { base, download, keys } = JSON.parse(fs.readFileSync("src/app/config.json", "utf8")), note = open("release", await (await fetch(`${base}release.json?${Date.now()}`)).text(), keys);
if (!/^\d+\.\d+\.\d+$/.test(from ?? "") || !newer(note.version, from) || !note.percent) throw new Error(`Give an older version than ${note.version}, and one that is not on hold`);
// A new version starts with a few PCs. This one plays a PC whose turn it is.
let install; do install = randomUUID(); while (bucket(install, note.version) >= note.percent);
const setup = path.join(os.tmpdir(), "old.exe"), b = Buffer.from(await (await fetch(`${download}v${from}/OG-Battlegrounds-Setup.exe`)).arrayBuffer()); fs.writeFileSync(setup, b); console.log(`installing ${from}, ${b.length} bytes, ${sha(b).slice(0, 12)}`);
execFileSync(setup, ["/S"]);
const home = path.join(process.env.APPDATA, "OG Battlegrounds"); fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(path.join(home, "prefs.json"), JSON.stringify({ install }));
const exe = path.join(process.env.LOCALAPPDATA, "Programs/og-battlegrounds/OG Battlegrounds.exe"), boot = path.join(home, "boot.json"), read = () => { try { return JSON.parse(fs.readFileSync(boot, "utf8")); } catch { return {}; } };
spawn(exe, { detached: true, stdio: "ignore" }).unref(); const t = Date.now();
for (let last = ""; ; await new Promise((r) => setTimeout(r, 2000))) {
  const s = read(), now = JSON.stringify(s); if (now !== last) console.log(`${Math.round((Date.now() - t) / 1000)}s ${(last = now)}`);
  if (s.version === note.version && s.settled && !s.ended) break;
  if (Date.now() - t > 10 * 60e3) throw new Error(`Still not on ${note.version}`);
}
console.log(`${from} became ${note.version} by itself in ${Math.round((Date.now() - t) / 1000)} seconds`); process.exit(0);
