/**
 * Starts the app, and gets a broken version back on its feet. Small on purpose: this file must never be what breaks.
 *
 * Two starts in a row that die within a minute mean this version does not work on this PC. The next start then runs
 * only the updater, which goes back to the last good version. Nobody has to press anything.
 */
import { app, crashReporter, dialog } from "electron";
import fs from "node:fs";
import path from "node:path";
import { readJson, writeJson } from "./disk.js";
import { liftLimit } from "./game.js";

const cfg = JSON.parse(fs.readFileSync(new URL("config.json", import.meta.url), "utf8"));
const dir = app.getPath("userData"), version = app.getVersion(), files = { boot: path.join(dir, "boot.json"), pref: path.join(dir, "prefs.json") };
// Windows-level crashes leave a small file on this PC, so the next start knows. Nothing is uploaded.
crashReporter.start({ uploadToServer: false });

if (app.requestSingleInstanceLock()) start();
else {
  // Already running: that copy shows its window. If this one was started as administrator, it can write where the other could not.
  const { game } = readJson(files.pref);
  if (game) liftLimit(game);
  app.quit();
}

async function start() {
  const boot = readJson(files.boot), keep = (x) => writeJson(files.boot, Object.assign(boot, x));
  const cut = boot.version && boot.ended === false, young = cut && !boot.settled, dumped = dumps();
  // Real evidence only: gone in the first minute, or Windows wrote a crash file. A PC being switched off is not a crash.
  if (young || (cut && dumped)) boot.crash = { version: boot.version };
  const died = young && boot.version === version ? (boot.died ?? 0) + 1 : 0;
  keep({ version, at: Date.now(), ended: false, settled: false, died });
  setTimeout(() => keep({ settled: true, died: 0 }), cfg.seconds.settle * 1000);
  const end = () => keep({ ended: true, settled: true, died: 0 });
  app.on("before-quit", end);

  // Hearthstone and the graphics driver can take the app's drawing process down with them. It may come back as often as it needs to,
  // and a PC where that keeps happening gets plain drawing from the next start on.
  app.commandLine.appendSwitch("disable-gpu-process-crash-limit");
  if (boot.gpu?.version === version && boot.gpu.n >= 3) app.disableHardwareAcceleration();
  app.on("child-process-gone", (_, d) => { if (d.type === "GPU" && !["clean-exit", "killed"].includes(d.reason)) keep({ gpu: { version, n: (boot.gpu?.version === version ? boot.gpu.n : 0) + 1 } }); });

  let up = false, failing = false, slips = [];
  const fail = (e) => {
    if (failing) return;
    if (up) {
      // One thing went wrong in an app that runs: write it down and carry on. Starting again in the middle of a match is for when it won't stop.
      const t = Date.now(); slips = [...slips.filter((x) => t - x < 60e3), t];
      if (slips.length === 1) keep({ crash: { version }, why: String(e?.stack ?? e).slice(0, 800) });
      if (slips.length < 20 || (boot.falls ?? []).filter((x) => t - x < 3600e3).length >= 5) return;
    }
    failing = true;
    const now = Date.now(), falls = (boot.falls ?? []).filter((t) => now - t < 3600e3);
    keep({ falls: [...falls, now], crash: { version }, why: String(e?.stack ?? e).slice(0, 800) });
    // A short breath before starting again, so a quick crash does not turn into a flicker.
    if (falls.length < 5) return void setTimeout(() => { app.relaunch({ args: ["--hidden"] }); app.exit(1); }, 2000);
    failing = false;
    dialog.showErrorBox("OG Battlegrounds", "The app can't start right now. It looks for a repair by itself the next time you open it. You can also download it again at ogdashboard.com.");
    app.exit(1);
  };
  process.on("uncaughtException", fail);
  try {
    await app.whenReady();
    if (died >= 2) {
      const { rescue } = await import("./updater.js");
      if (await rescue({ cfg, dir, files, version }).catch(() => false)) return app.quit(); // the installer is waiting for us to close
      keep({ died: 1 }); // nothing better on offer yet, so give this version another try
    }
    const { open } = await import("./shell.js");
    await open({ cfg, dir, files, version, boot, keep, end });
    up = true;
  } catch (e) { fail(e); }
}

/** Crash files Windows left since last time. They are read by nobody, so they are counted and deleted. */
function dumps() {
  let n = 0;
  try {
    const d = app.getPath("crashDumps");
    for (const f of fs.readdirSync(d, { recursive: true })) if (String(f).endsWith(".dmp")) { n++; fs.rmSync(path.join(d, String(f)), { force: true }); }
  } catch { /* none */ }
  return n;
}
