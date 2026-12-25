/** Plays a real Power.log into the app in time order, as if the game were running, and records what the player would see. */
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { Core } from "../app/core.js"; import { livePack } from "./files.js";
export function playback(file, { onView, only } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "play-")), dir = path.join(tmp, "logs/Hearthstone_2026_01_01_00_00_00"), out = path.join(dir, "Power.log");
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(out, "");
  const pack = livePack(), core = new Core({ logs: path.join(tmp, "logs"), dir: path.join(tmp, "data"), base: "http://127.0.0.1:1/", keys: [], bundled: () => pack, sims: 2000 });
  const seen = []; let now = "", ms = []; core.on("view", (v) => { const o = v.odds; seen.push({ at: now, phase: v.phase, odds: o && { stage: o.stage, ...o.text, raw: [o.win, o.tie, o.loss, o.kill, o.die], sure: !o.estimate }, notice: v.notice }); onView?.(seen.at(-1)); });
  let buf = []; const go = () => { if (!buf.length) return; fs.appendFileSync(out, buf.join("\n") + "\n"); buf = []; const t = performance.now(); core.poll(); ms.push(performance.now() - t); };
  for (const l of fs.readFileSync(file, "utf8").split("\n")) { const t = /^D ([\d:]+\.\d)/.exec(l)?.[1]; if (t && t !== now) { go(); now = t; } if (!only || only.test(l)) buf.push(l.replace(/\r$/, "")); }
  go(); fs.rmSync(tmp, { recursive: true, force: true });
  return { seen, ms: ms.sort((a, b) => a - b), core };
}
