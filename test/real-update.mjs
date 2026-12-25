/** Installs an older published version on this machine and waits for it to become the current one by itself, from the real addresses. */
import { execFileSync, spawn } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { open, sha } from "../src/pack/format.js";
if (!process.env.CI) throw new Error("Only for the build machine");
const from = process.argv[2], { base, download, keys } = JSON.parse(fs.readFileSync("src/app/config.json", "utf8")), note = open("release", await (await fetch(`${base}release.json?${Date.now()}`)).text(), keys);
if (!/^\d+\.\d+\.\d+$/.test(from ?? "") || from === note.stable) throw new Error(`Give an older version than ${note.stable}`);
const setup = path.join(os.tmpdir(), "old.exe"), b = Buffer.from(await (await fetch(`${download}v${from}/OG-Battlegrounds-Setup.exe`)).arrayBuffer()); fs.writeFileSync(setup, b); console.log(`installing ${from}, ${b.length} bytes, ${sha(b).slice(0, 12)}`);
execFileSync(setup, ["/S"]);
const exe = path.join(process.env.LOCALAPPDATA, "Programs/og-battlegrounds/OG Battlegrounds.exe"), boot = path.join(process.env.APPDATA, "OG Battlegrounds/boot.json"), read = () => { try { return JSON.parse(fs.readFileSync(boot, "utf8")); } catch { return {}; } };
spawn(exe, { detached: true, stdio: "ignore" }).unref(); const t = Date.now();
for (let last = ""; ; await new Promise((r) => setTimeout(r, 2000))) {
  const s = read(), now = JSON.stringify(s); if (now !== last) console.log(`${Math.round((Date.now() - t) / 1000)}s ${(last = now)}`);
  if (s.version === note.stable && s.settled && !s.ended) break;
  if (Date.now() - t > 10 * 60e3) throw new Error(`Still not on ${note.stable}`);
}
console.log(`${from} became ${note.stable} by itself in ${Math.round((Date.now() - t) / 1000)} seconds`); process.exit(0);
