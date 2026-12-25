/** Windows shell: a click-through strip over Hearthstone, and a tray icon. Everything clever lives in core.js. */
import { app, BrowserWindow, Menu, Tray, nativeImage, screen } from "electron";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { Core, enableLog } from "./core.js";
import { appUpdate } from "./updater.js";
import { HOURS } from "../update/packs.js";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "../..");
const cfg = JSON.parse(fs.readFileSync(path.join(here, "config.json"), "utf8"));
if (!app.requestSingleInstanceLock()) app.quit();

app.whenReady().then(() => {
  const dir = app.getPath("userData"), prefFile = path.join(dir, "prefs.json");
  let pref = {}; try { pref = JSON.parse(fs.readFileSync(prefFile, "utf8")); } catch { /* new */ }
  pref = { install: randomUUID(), reports: false, ...pref };
  const save = () => fs.writeFileSync(prefFile, JSON.stringify(pref)); save();
  const game = pref.game ?? "C:\\Program Files (x86)\\Hearthstone";
  const restart = process.platform === "win32" && enableLog(path.join(process.env.LOCALAPPDATA, "Blizzard/Hearthstone/log.config"));

  const core = new Core({ logs: process.env.OGBG_LOGS ?? path.join(game, "Logs"), dir: path.join(dir, "data"), base: cfg.base, keys: cfg.keys, bundled: () => JSON.parse(gunzipSync(fs.readFileSync(path.join(root, "build/bundled.json.gz")))) });
  const { width } = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({ width: 640, height: 132, x: Math.round(width / 2 - 320), y: 0, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: path.join(here, "preload.cjs") } });
  win.setAlwaysOnTop(true, "screen-saver"); win.setIgnoreMouseEvents(true);
  win.loadFile(path.join(here, "ui/overlay.html"));
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  const show = (v) => { win.webContents.send("view", v); const on = !!(v.odds || v.notice); if (on && !win.isVisible()) win.showInactive(); else if (!on && win.isVisible()) win.hide(); };
  win.webContents.on("did-finish-load", () => { if (restart) core.set({ notice: "Restart Hearthstone once to finish setup" }); show(core.view); });
  core.on("view", show);
  core.start();

  let ready = null;
  const update = async () => {
    try { const r = await appUpdate({ base: cfg.base, keys: cfg.keys, install: pref.install, version: app.getVersion(), dir, seen: pref.seen ?? 0 }); if (r?.seen) { pref.seen = r.seen; save(); } if (r?.file) ready = r; } catch { /* next time */ }
    if (ready && !core.inMatch) { spawn(ready.file, ["/S", "--updated", "--force-run"], { detached: true, stdio: "ignore" }).unref(); app.quit(); }
  };
  if (app.isPackaged) { setTimeout(update, 60e3); setInterval(update, 3 * HOURS); core.on("view", (v) => { if (ready && v.phase === "over") update(); }); }

  // Off unless the player ticks the box. Counts only: no names, no cards, no log lines, no lasting id.
  const report = () => { if (!pref.reports) return; const b = core.counts; core.counts = { sessions: 0, crashes: 0, simErrors: 0, logBroken: 0 }; fetch(cfg.health, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version: app.getVersion(), ...b }) }).catch(() => {}); };
  if (pref.running) core.counts.crashes = 1; // last time ended without saying goodbye
  pref.running = true; save();
  setTimeout(report, 30e3); setInterval(report, 6 * HOURS);
  app.on("before-quit", () => { pref.running = false; save(); });

  const tray = new Tray(nativeImage.createFromPath(path.join(here, "ui/icon.png")));
  const menu = () => tray.setContextMenu(Menu.buildFromTemplate([
    { label: `OG Battlegrounds ${app.getVersion()}`, enabled: false },
    { label: `Card data: build ${core.store.pack.build}`, enabled: false },
    { type: "separator" },
    { label: "Send anonymous error counts", type: "checkbox", checked: pref.reports, click: (i) => { pref.reports = i.checked; save(); } },
    { label: "Start with Windows", type: "checkbox", checked: app.getLoginItemSettings().openAtLogin, click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked }) },
    { label: "Quit", click: () => app.quit() },
  ]));
  menu(); core.on("pack", menu);
  tray.setToolTip("OG Battlegrounds");
});
app.on("window-all-closed", () => {});
