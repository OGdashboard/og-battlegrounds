/** The Windows side of the app: the odds strip over Hearthstone, the small window, the tray icon. What the strip says is decided in core.js. */
import { app, BrowserWindow, Menu, Tray, dialog, ipcMain, nativeImage, screen, shell } from "electron";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { Core } from "./core.js";
import { readJson, writeJson } from "./disk.js";
import { enableLog, findGame, isRunning, liftLimit, nearGame } from "./game.js";
import { report } from "./health.js";
import { appUpdate, hand, skips, tried } from "./updater.js";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "../.."), MIN = 60e3;
const locked = { contextIsolation: true, sandbox: true, nodeIntegration: false };

export async function open({ cfg, dir, files, version, boot, keep, end }) {
  const pref = { install: randomUUID(), reports: false, strip: true, ...readJson(files.pref) }, save = () => writeJson(files.pref, pref);
  if (pref.tries?.to === version) delete pref.tries; // the update worked
  save();
  // Old installers. The one that just started us may still be closing, and Windows then won't let go of it: the next start gets it.
  try { for (const f of fs.readdirSync(dir)) if (/^setup-.*\.exe(\.tmp)?$/.test(f)) try { fs.rmSync(path.join(dir, f), { force: true }); } catch { /* in use */ } } catch { /* unreadable */ }

  const core = new Core({ logs: process.env.OGBG_LOGS ?? null, dir: path.join(dir, "data"), base: cfg.base, keys: cfg.keys, alive: isRunning, bundled: () => JSON.parse(gunzipSync(fs.readFileSync(path.join(root, "build/bundled.json.gz")))) });

  // ---- the strip: always on top, never takes a click or the keyboard
  const strip = new BrowserWindow({ width: 640, height: 140, frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true, show: false, title: "OG Battlegrounds odds", webPreferences: { ...locked, preload: path.join(here, "preload.cjs") } });
  strip.setAlwaysOnTop(true, "screen-saver"); strip.setIgnoreMouseEvents(true);
  const place = () => { const d = screen.getAllDisplays().find((x) => x.id === pref.screen) ?? screen.getPrimaryDisplay(), { x, y, width } = d.bounds; strip.setBounds({ x: Math.round(x + width / 2 - 320), y, width: 640, height: 140 }); };
  place();
  for (const e of ["display-added", "display-removed", "display-metrics-changed"]) screen.on(e, () => { place(); tell(); });
  const show = (v) => {
    strip.webContents.send("view", v);
    const on = pref.strip && !!(v.odds || v.notice);
    if (on && !strip.isVisible()) { place(); strip.showInactive(); strip.moveTop(); } else if (!on && strip.isVisible()) strip.hide();
  };
  // A strip that dies is a crash to count, but not one to bother the player with: it comes back by itself.
  const revive = (w) => w.webContents.on("render-process-gone", (_, d) => { if (d.reason === "clean-exit") return; keep({ crash: { version } }); setTimeout(() => !w.isDestroyed() && w.reload(), 1000); });
  revive(strip);
  strip.on("session-end", end); // Windows is shutting down
  strip.webContents.on("did-finish-load", () => show(core.view));
  strip.loadFile(path.join(here, "ui/overlay.html"));

  // ---- getting Hearthstone to write its log
  let need = null, session; // need: what stands between the player and their odds
  const setup = async () => {
    if (process.platform !== "win32" || process.env.OGBG_LOGS) return;
    const game = await findGame(pref.game);
    if (!game) { need = "nogame"; return tell(); }
    if (pref.game !== game) { pref.game = game; save(); }
    core.logs = path.join(game, "Logs");
    let log = false, size = "locked";
    try { log = enableLog(path.join(process.env.LOCALAPPDATA, "Blizzard/Hearthstone/log.config")); size = liftLimit(game); } catch { /* said below */ }
    if (["nogame", "locked"].includes(need)) need = null;
    if ((log || size === "changed") && (await isRunning())) { need = "restart"; session = core.newest(); core.set({ notice: "Restart Hearthstone once to turn on your odds" }); }
    else if (need !== "restart" && size === "locked") need = "locked";
    tell();
  };
  setInterval(() => { if (need === "nogame") setup(); if (need === "restart" && core.newest() !== session) { need = null; tell(); } }, 15e3);
  setInterval(setup, 60 * MIN);

  // ---- the small window: is it working, and the few things to choose
  let home = null;
  const openHome = () => {
    if (home) { if (home.isMinimized()) home.restore(); return home.focus(); }
    home = new BrowserWindow({ width: 560, height: 610, resizable: false, maximizable: false, fullscreenable: false, show: false, title: "OG Battlegrounds", icon: path.join(here, "ui/icon.png"), backgroundColor: "#1a0f08", autoHideMenuBar: true, webPreferences: { ...locked, preload: path.join(here, "ui/home.cjs") } });
    home.removeMenu(); revive(home);
    home.webContents.on("will-navigate", (e) => e.preventDefault());
    home.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    home.once("ready-to-show", () => home.show());
    home.webContents.on("did-finish-load", tell);
    home.on("closed", () => { home = null; });
    home.loadFile(path.join(here, "ui/home.html"));
  };
  const autostart = () => app.getLoginItemSettings({ args: ["--hidden"] }).openAtLogin;
  const say = () => {
    if (need === "nogame") return ["warn", "Can't find Hearthstone on this PC", "pick"];
    if (need === "restart") return ["warn", "Restart Hearthstone once to turn on your odds"];
    if (core.cut && core.told) return ["warn", "Hearthstone stopped its log. Restart Hearthstone to get your odds back"];
    if (core.updating) return ["warn", core.updating];
    if (need === "locked") return ["warn", "Hearthstone's folder is locked, so odds can stop in a long session. To fix it, right-click OG Battlegrounds and choose Run as administrator, once"];
    return core.inMatch ? ["on", "Watching your match"] : ["on", "Ready. Start Hearthstone and play Battlegrounds"];
  };
  const tell = () => {
    const [tone, text, action] = say(), all = screen.getAllDisplays();
    tray?.setToolTip(`OG Battlegrounds: ${text}`.slice(0, 120));
    if (home) home.webContents.send("state", { version, build: core.store.pack.build, tone, text, action, strip: pref.strip, reports: pref.reports, start: autostart(), screens: all.length > 1 ? all.map((d, i) => ({ id: d.id, name: `Screen ${i + 1}${d.id === screen.getPrimaryDisplay().id ? " (main)" : ""}` })) : [], screen: all.some((d) => d.id === pref.screen) ? pref.screen : screen.getPrimaryDisplay().id });
  };
  const DO = {
    strip: (v) => { pref.strip = v === true; save(); show(core.view); menu(); },
    reports: (v) => { pref.reports = v === true; save(); if (pref.reports) count(); },
    start: (v) => app.setLoginItemSettings({ openAtLogin: v === true, args: ["--hidden"] }),
    screen: (v) => { pref.screen = Number(v); save(); place(); core.set({ notice: "Your odds show here" }); },
    pick: async () => {
      const r = await dialog.showOpenDialog(home, { title: "Choose your Hearthstone folder", properties: ["openDirectory"] }), d = r.filePaths[0] && nearGame(r.filePaths[0]);
      if (r.canceled) return;
      if (!d) return void dialog.showMessageBox(home, { type: "info", message: "Hearthstone isn't in that folder", detail: "Choose the folder that holds Hearthstone.exe." });
      pref.game = d; save(); await setup();
    },
    site: () => shell.openExternal("https://ogdashboard.com/battlegrounds/add-on"),
  };
  ipcMain.on("do", async (e, what, v) => { if (home && e.sender === home.webContents && Object.hasOwn(DO, what)) { await DO[what](v); tell(); } });

  // ---- tray
  const tray = new Tray(nativeImage.createFromPath(path.join(here, "ui/icon.png")).resize({ width: 32, height: 32 }));
  const menu = () => tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open OG Battlegrounds", click: openHome },
    { label: "Show odds", type: "checkbox", checked: pref.strip, click: (i) => { DO.strip(i.checked); tell(); } },
    { type: "separator" },
    { label: "Quit", click: () => app.quit() },
  ]));
  menu(); tray.on("click", openHome);
  app.on("second-instance", () => { openHome(); setTimeout(setup, 1500); });
  app.on("window-all-closed", () => {}); // closing the window leaves the app running next to the clock

  // ---- updates and counts
  let ready = null, busy = false;
  const update = async () => {
    if (busy || !app.isPackaged) return;
    busy = true;
    try { const r = await appUpdate({ ...cfg, install: pref.install, version, dir, seen: pref.seen ?? 0, skip: skips(pref) }); if (r?.seen) { pref.seen = r.seen; save(); } ready = r?.file ? r : null; } catch { /* the next check tries again */ }
    busy = false;
    await change();
  };
  const change = async () => { if (!ready || core.inMatch) return; const r = ready; ready = null; tried(pref, r.to); save(); if (await hand(r)) app.quit(); };
  setTimeout(update, cfg.seconds.update * 1000); setInterval(update, cfg.seconds.again * 1000);
  const count = async () => { const s = await report({ pref, save, counts: core.counts, boot, version, url: cfg.health }); if (s.some((x) => x.crashes)) keep({ crash: null }); };
  setTimeout(count, 30e3); setInterval(count, 60 * MIN);

  let phase;
  core.on("view", (v) => { show(v); if (v.phase !== phase) { phase = v.phase; tell(); if (ready && !core.inMatch) change(); } });
  for (const e of ["pack", "broken"]) core.on(e, tell);
  core.start(cfg.seconds.again * 1000);
  await setup();
  // Started by a person: show that it works. Started by Windows, an update or a repair: stay quiet.
  if (!pref.met || !process.argv.some((a) => a === "--hidden" || a === "--updated")) openHome();
  pref.met = true; save();
}
