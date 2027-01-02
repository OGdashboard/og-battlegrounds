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
import { present, presentBuys } from "../builds/view.js";
import { lookup } from "../builds/comps.js";
import { presentGuide, record } from "../builds/guide.js";
import { sessions } from "../builds/games.js";
import { share, shareBuys, shareLobbies } from "../builds/share.js";
import { report } from "./health.js";
import { appUpdate, hand, skips, tried } from "./updater.js";
import { spot } from "./spot.js";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "../.."), MIN = 60e3;
const TALL = 860; // room for every opponent and their last board under the odds
const seed = () => { try { return JSON.parse(fs.readFileSync(path.join(root, "builds/seed.json"), "utf8")); } catch { return []; } };
const comps = () => { try { return JSON.parse(fs.readFileSync(path.join(root, "guides/comps.json"), "utf8")); } catch { return null; } };
const strategies = () => { try { return JSON.parse(fs.readFileSync(path.join(root, "guides/heroes.json"), "utf8")); } catch { return null; } };
const locked = { contextIsolation: true, sandbox: true, nodeIntegration: false };

export async function open({ cfg, dir, files, version, boot, keep, end }) {
  const pref = { install: randomUUID(), reports: false, share: null, buys: null, heroes: null, follow: null, strip: true, side: true, peek: true, ...readJson(files.pref) }, save = () => writeJson(files.pref, pref);
  if (pref.tries?.to === version) delete pref.tries; // the update worked
  if (pref.heroes === null && pref.buys === false) pref.heroes = false; // who shares no buys shares no hero results either
  save();
  // Old installers. The one that just started us may still be closing, and Windows then won't let go of it: the next start gets it.
  try { for (const f of fs.readdirSync(dir)) if (/^setup-.*\.exe(\.tmp)?$/.test(f)) try { fs.rmSync(path.join(dir, f), { force: true }); } catch { /* in use */ } } catch { /* unreadable */ }

  const core = new Core({ logs: process.env.OGBG_LOGS ?? null, dir: path.join(dir, "data"), base: cfg.base, keys: cfg.keys, alive: isRunning, follow: pref.follow, seed: seed(), comps: comps(), heroes: strategies(), bundled: () => JSON.parse(gunzipSync(fs.readFileSync(path.join(root, "build/bundled.json.gz")))) });

  // ---- the strip: always on top, never takes a click or the keyboard
  const strip = new BrowserWindow({ width: 640, height: TALL, frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true, show: false, title: "OG Battlegrounds odds", webPreferences: { ...locked, preload: path.join(here, "preload.cjs") } });
  strip.setAlwaysOnTop(true, "screen-saver"); strip.setIgnoreMouseEvents(true);
  const display = () => (screen.getAllDisplays().find((x) => x.id === pref.screen) ?? screen.getPrimaryDisplay()).bounds;
  const place = () => { const { x, y, width, height } = display(); strip.setBounds({ x: Math.round(x + width / 2 - 320), y, width: 640, height: Math.min(TALL, height) }); };
  place();
  for (const e of ["display-added", "display-removed", "display-metrics-changed"]) screen.on(e, () => { place(); placeSide(); tell(); });
  let point = null; // the place on the leaderboard of the opponent the mouse is on
  const show = (v) => {
    if (strip.isDestroyed()) return; // the app is closing
    strip.webContents.send("view", { ...v, peek: pref.peek, point });
    const on = !!point || pref.strip && !!(v.odds || v.notice || v.plan || v.heroes?.length || (pref.peek && v.phase === "tavern" && v.foes.some((f) => f.next && !f.out && f.seen?.board.length)));
    if (on && !strip.isVisible()) { place(); strip.showInactive(); strip.moveTop(); } else if (!on && strip.isVisible()) strip.hide();
  };
  // The strip lets every click through to the game, so it can't feel the mouse itself. It is told where the mouse is.
  let over = false;
  setInterval(() => {
    const on = pref.peek && core.inMatch && !core.duos && core.view.foes.length ? spot(screen.getCursorScreenPoint(), display()) : null, foe = core.view.foes.some((f) => f.place === on) ? on : null;
    if (foe !== point) { point = foe; show(core.view); }
    if (strip.isDestroyed() || !strip.isVisible()) { over = false; return; }
    const c = screen.getCursorScreenPoint(), b = strip.getBounds(), at = { x: c.x - b.x, y: c.y - b.y }, inside = at.x >= 0 && at.y >= 0 && at.x < b.width && at.y < b.height;
    if (inside || over) strip.webContents.send("mouse", inside ? at : null);
    over = inside;
  }, 120);
  // A strip that dies is a crash to count, but not one to bother the player with: it comes back by itself.
  // Each time within ten minutes it waits longer, so a PC that is out of memory is not kept busy with it.
  const revive = (w) => { let gone = []; w.webContents.on("render-process-gone", (_, d) => { if (d.reason === "clean-exit") return; const t = Date.now(); gone = [...gone.filter((x) => t - x < 10 * MIN), t]; keep({ crash: { version } }); setTimeout(() => !w.isDestroyed() && w.reload(), Math.min(MIN, 1000 * 2 ** (gone.length - 1))); }); };
  revive(strip);
  strip.on("session-end", end); // Windows is shutting down
  strip.webContents.on("did-finish-load", () => show(core.view));
  strip.loadFile(path.join(here, "ui/overlay.html"));

  // ---- the side panel: turn, totals, hero and session, at the right edge. Clicks go through to the game, except on its one button
  const side = new BrowserWindow({ width: 268, height: 900, frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true, show: false, title: "OG Battlegrounds stats", webPreferences: { ...locked, preload: path.join(here, "ui/side.cjs") } });
  side.setAlwaysOnTop(true, "screen-saver"); side.setIgnoreMouseEvents(true);
  const placeSide = () => { const { x, y, width, height } = (screen.getAllDisplays().find((d) => d.id === pref.screen) ?? screen.getPrimaryDisplay()).bounds; side.setBounds({ x: x + width - 268, y: y + Math.round(height * 0.05), width: 268, height: Math.min(900, Math.round(height * 0.9)) }); };
  let ended = 0, hot = null, solid = false;
  const showSide = (v) => {
    if (side.isDestroyed()) return;
    if (v.phase !== "over") ended = 0; else ended ||= Date.now();
    side.webContents.send("side", v.side && { ...v.side, go: v.go });
    // After the match it stays a minute, so the result can be seen in the session.
    const on = pref.side && !!v.side && (!ended || Date.now() - ended < MIN);
    if (on && !side.isVisible()) { placeSide(); side.showInactive(); side.moveTop(); } else if (!on && side.isVisible()) side.hide();
  };
  setInterval(() => { if (ended) showSide(core.view); }, 5000);
  ipcMain.on("hot", (e, r) => { if (!side.isDestroyed() && e.sender === side.webContents) hot = r && ["x", "y", "w", "h"].every((k) => Number.isFinite(r[k])) ? r : null; });
  ipcMain.on("tips", (e) => { const u = core.view.side?.hero?.url; if (!side.isDestroyed() && e.sender === side.webContents && u) shell.openExternal(u); });
  setInterval(() => {
    if (side.isDestroyed()) return;
    const c = screen.getCursorScreenPoint(), b = side.getBounds(), x = c.x - b.x, y = c.y - b.y, on = !!hot && side.isVisible() && x >= hot.x && y >= hot.y && x <= hot.x + hot.w && y <= hot.y + hot.h;
    if (on !== solid) { solid = on; side.setIgnoreMouseEvents(!on); }
  }, 80);
  revive(side);
  side.webContents.on("will-navigate", (e) => e.preventDefault());
  side.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  side.webContents.on("did-finish-load", () => showSide(core.view));
  side.loadFile(path.join(here, "ui/side.html"));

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

  // ---- builds: the boards that won, and how they came together
  let win = null, who = "all";
  const openBuilds = () => {
    if (win) { if (win.isMinimized()) win.restore(); return win.focus(); }
    win = new BrowserWindow({ width: 1080, height: 780, minWidth: 820, minHeight: 560, show: false, title: "OG Battlegrounds builds", icon: path.join(here, "ui/icon.png"), backgroundColor: "#1a0f08", autoHideMenuBar: true, webPreferences: { ...locked, preload: path.join(here, "ui/home.cjs") } });
    win.removeMenu(); revive(win);
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.once("ready-to-show", () => win.show());
    win.webContents.on("did-finish-load", builds);
    win.on("closed", () => { win = null; });
    win.loadFile(path.join(here, "ui/builds.html"));
  };
  const builds = () => { if (win) try { win.webContents.send("state", { who, share: pref.share, follow: pref.follow, ...present(core.lib.comps(core.store.pack, who), core.store.pack, core.fits()) }); } catch (e) { core.emit("note", e.message); } };
  // ---- comps: the tier list, and which of them your cards lean to
  let tiers = null;
  const openComps = () => {
    if (tiers) { if (tiers.isMinimized()) tiers.restore(); return tiers.focus(); }
    tiers = new BrowserWindow({ width: 1080, height: 820, minWidth: 820, minHeight: 480, show: false, title: "OG Battlegrounds comps", icon: path.join(here, "ui/icon.png"), backgroundColor: "#1a0f08", autoHideMenuBar: true, webPreferences: { ...locked, preload: path.join(here, "ui/home.cjs") } });
    tiers.removeMenu(); revive(tiers);
    tiers.webContents.on("will-navigate", (e) => e.preventDefault());
    tiers.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    tiers.once("ready-to-show", () => tiers.show());
    tiers.webContents.on("did-finish-load", compList);
    tiers.on("closed", () => { tiers = null; });
    tiers.loadFile(path.join(here, "ui/comps.html"));
  };
  const compList = () => { if (tiers) try { const g = core.guide(); tiers.webContents.send("state", { follow: pref.follow, ...presentGuide(g.comps, g.from, core.store.pack, core.ways(), record(g.comps, core.lib.games.list, core.store.pack)) }); } catch (e) { core.emit("note", e.message); } };
  let log = null; // the game log's window
  const openGames = () => {
    if (log) { if (log.isMinimized()) log.restore(); return log.focus(); }
    log = new BrowserWindow({ width: 1080, height: 780, minWidth: 980, minHeight: 420, show: false, title: "OG Battlegrounds game log", icon: path.join(here, "ui/icon.png"), backgroundColor: "#1a0f08", autoHideMenuBar: true, webPreferences: { ...locked, preload: path.join(here, "ui/home.cjs") } });
    log.removeMenu(); revive(log);
    log.webContents.on("will-navigate", (e) => e.preventDefault());
    log.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    log.once("ready-to-show", () => log.show());
    log.webContents.on("did-finish-load", () => { games(); match(); });
    log.on("closed", () => { log = null; });
    log.loadFile(path.join(here, "ui/games.html"));
  };
  const games = () => { if (log) try { log.webContents.send("state", { sessions: sessions(core.lib.games.list, core.store.pack) }); } catch (e) { core.emit("note", e.message); } };
  // ---- best time to buy: every card by the turn it was bought
  let buy = null; const ask = { who: null, type: "minion", turn: "best", by: "place" };
  const openBuys = () => {
    if (buy) { if (buy.isMinimized()) buy.restore(); return buy.focus(); }
    buy = new BrowserWindow({ width: 980, height: 780, minWidth: 820, minHeight: 480, show: false, title: "OG Battlegrounds best time to buy", icon: path.join(here, "ui/icon.png"), backgroundColor: "#1a0f08", autoHideMenuBar: true, webPreferences: { ...locked, preload: path.join(here, "ui/home.cjs") } });
    buy.removeMenu(); revive(buy);
    buy.webContents.on("will-navigate", (e) => e.preventDefault());
    buy.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    buy.once("ready-to-show", () => buy.show());
    buy.webContents.on("did-finish-load", buys);
    buy.on("closed", () => { buy = null; });
    buy.loadFile(path.join(here, "ui/buys.html"));
  };
  const buys = () => {
    if (buy) try {
      const q = { ...ask, who: ask.who ?? (core.lib.buysAll?.games ? "all" : "mine") }; // your own games until there are shared ones
      buy.webContents.send("state", { ...q, ...presentBuys(core.lib.buys(core.store.pack, q.who), core.store.pack, q) });
    } catch (e) { core.emit("note", e.message); }
  };
  const give = async () => {
    try { await share({ pref, lib: core.lib, url: cfg.wins }); } catch { /* next hour */ }
    try { await shareBuys({ pref, lib: core.lib, url: cfg.buys, base: lookup(core.store.pack) }); } catch { /* next hour */ }
    try { await shareLobbies({ pref, box: core.lib.lobbies, url: cfg.heroes }); } catch { /* next hour */ }
  };
  /** Every opponent of the match being played, for the top of the game log. */
  const match = () => { if (log) log.webContents.send("state", { foes: core.view.foes }); };

  // ---- the small window: is it working, and the few things to choose
  let home = null;
  const openHome = () => {
    if (home) { if (home.isMinimized()) home.restore(); return home.focus(); }
    home = new BrowserWindow({ width: 560, height: 895, resizable: false, maximizable: false, fullscreenable: false, show: false, title: "OG Battlegrounds", icon: path.join(here, "ui/icon.png"), backgroundColor: "#1a0f08", autoHideMenuBar: true, webPreferences: { ...locked, preload: path.join(here, "ui/home.cjs") } });
    home.removeMenu(); revive(home);
    home.webContents.on("will-navigate", (e) => e.preventDefault());
    home.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    home.once("ready-to-show", () => home.show());
    home.webContents.on("did-finish-load", () => { tell(); if (pref.buys === null && !pref.told) { pref.told = Date.now(); save(); } if (pref.heroes === null && !pref.toldHeroes) { pref.toldHeroes = Date.now(); save(); } }); // sharing starts once this window has said so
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
    if (home) home.webContents.send("state", { version, build: core.store.pack.build, tone, text, action, strip: pref.strip, side: pref.side, peek: pref.peek, reports: pref.reports, share: pref.share === true, buysShare: pref.buys !== false, news: pref.buys === null ? "all" : pref.heroes === null ? "heroes" : null, heroes: pref.heroes !== false, start: autostart(), screens: all.length > 1 ? all.map((d, i) => ({ id: d.id, name: `Screen ${i + 1}${d.id === screen.getPrimaryDisplay().id ? " (main)" : ""}` })) : [], screen: all.some((d) => d.id === pref.screen) ? pref.screen : screen.getPrimaryDisplay().id });
  };
  const DO = {
    strip: (v) => { pref.strip = v === true; save(); show(core.view); menu(); },
    side: (v) => { pref.side = v === true; save(); showSide(core.view); },
    peek: (v) => { pref.peek = v === true; save(); show(core.view); },
    reports: (v) => { pref.reports = v === true; save(); if (pref.reports) count(); },
    share: (v) => { pref.share = v === true; save(); builds(); if (pref.share) give(); },
    buysShare: (v) => { pref.buys = v === true; save(); if (pref.buys) give(); },
    /** The note about sharing was answered. A choice made before stays as it is. */
    news: (v) => { if (pref.buys === null) pref.buys = v === true; if (pref.heroes === null) pref.heroes = v === true; save(); if (v === true) give(); },
    heroes: (v) => { pref.heroes = v === true; save(); if (pref.heroes) give(); },
    buys: openBuys,
    buysWho: (v) => { ask.who = v === "mine" ? "mine" : "all"; buys(); },
    buysType: (v) => { ask.type = v === "spell" ? "spell" : "minion"; buys(); },
    buysTurn: (v) => { ask.turn = Number.isInteger(v) && v >= 1 && v <= 15 ? v : "best"; buys(); },
    buysBy: (v) => { ask.by = v === "use" ? "use" : "place"; buys(); },
    comps: openComps,
    builds: openBuilds,
    games: openGames,
    who: (v) => { who = v === "mine" ? "mine" : "all"; builds(); },
    follow: (v) => { pref.follow = core.follow = typeof v === "string" ? v.slice(0, 40) : null; save(); core.advise(); builds(); compList(); },
    start: (v) => app.setLoginItemSettings({ openAtLogin: v === true, args: ["--hidden"] }),
    screen: (v) => { pref.screen = Number(v); save(); place(); placeSide(); core.set({ notice: "Your odds show here" }); },
    pick: async () => {
      const at = home; if (!at) return;
      const r = await dialog.showOpenDialog(at, { title: "Choose your Hearthstone folder", properties: ["openDirectory"] }), d = r.filePaths[0] && nearGame(r.filePaths[0]);
      if (r.canceled) return;
      if (!d) return void (at.isDestroyed() || dialog.showMessageBox(at, { type: "info", message: "Hearthstone isn't in that folder", detail: "Choose the folder that holds Hearthstone.exe." }));
      pref.game = d; save(); await setup();
    },
    site: () => shell.openExternal("https://ogdashboard.com/battlegrounds/add-on"),
  };
  ipcMain.on("do", async (e, what, v) => { if ([home, win, buy, tiers].some((w) => w && e.sender === w.webContents) && Object.hasOwn(DO, what)) { await DO[what](v); tell(); } });

  // ---- tray
  const tray = new Tray(nativeImage.createFromPath(path.join(here, "ui/icon.png")).resize({ width: 32, height: 32 }));
  const menu = () => tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open OG Battlegrounds", click: openHome },
    { label: "Comps", click: openComps },
    { label: "Builds", click: openBuilds },
    { label: "Best time to buy", click: openBuys },
    { label: "Game log", click: openGames },
    { label: "Show odds", type: "checkbox", checked: pref.strip, click: (i) => { DO.strip(i.checked); tell(); } },
    { type: "separator" },
    { label: "Quit", click: () => app.quit() },
  ]));
  menu(); tray.on("click", openHome);
  app.on("second-instance", () => { openHome(); setTimeout(setup, 1500); });
  app.on("window-all-closed", () => {}); // closing the window leaves the app running next to the clock

  // ---- updates and counts
  let ready = null, busy = false, handing = false, wait = 0;
  const update = async () => {
    if (busy || ready || Date.now() < wait || !app.isPackaged) return change();
    busy = true;
    try { const r = await appUpdate({ ...cfg, install: pref.install, version, dir, seen: pref.seen ?? 0, skip: skips(pref) }); if (r?.seen) { pref.seen = r.seen; save(); } ready = r?.file ? r : null; } catch (e) { if (/does not match/.test(e.message)) wait = Date.now() + cfg.seconds.again * 1000; /* a bad file is not fetched again every few minutes; anything else is simply tried again */ }
    busy = false;
    await change();
  };
  const change = async () => {
    if (!ready || core.inMatch || handing) return;
    const r = ready; ready = null; handing = true; tried(pref, r.to); save();
    end(); // the installer may close us before we get to say goodbye
    if (await hand(r)) return app.quit();
    handing = false; wait = Date.now() + cfg.seconds.again * 1000; keep({ ended: false });
  };
  setTimeout(update, cfg.seconds.update * 1000); setInterval(update, cfg.seconds.release * 1000);
  const count = async () => { const s = await report({ pref, save, counts: core.counts, boot, version, url: cfg.health }); if (s.some((x) => x.crashes)) keep({ crash: null }); };
  setTimeout(count, 30e3); setInterval(count, 60 * MIN);

  // ---- your wins: the ones Hearthstone already logged on this PC, and every new one
  const scan = async () => { if (core.logs && (await core.lib.scan(core.logs, core.store.pack.log, { busy: () => core.inMatch }))) { builds(); games(); buys(); give(); } };
  setTimeout(scan, 20e3); setInterval(scan, 60 * MIN); setTimeout(give, 60e3); setInterval(give, 60 * MIN);
  core.on("game", () => { compList(); games(); buys(); give(); });
  core.on("lobby", give);
  core.on("shared", () => { builds(); buys(); tell(); });
  core.on("win", () => { builds(); give(); });

  let phase, plan, foes, go;
  core.on("view", (v) => { show(v); showSide(v); if (v.foes !== foes) { foes = v.foes; match(); } if (v.go !== go || v.phase !== phase) { go = v.go; compList(); } if (v.phase !== phase || v.plan !== plan) { plan = v.plan; builds(); } if (v.phase !== phase) { phase = v.phase; tell(); if (ready && !core.inMatch) change(); } });
  for (const e of ["pack", "broken"]) core.on(e, () => { tell(); compList(); builds(); games(); buys(); });
  core.start(cfg.seconds.again * 1000);
  await setup();
  // Started by a person: show that it works. Started by Windows, an update or a repair: stay quiet, unless there is something they have to know first.
  if (!pref.met || (pref.buys === null && !pref.told) || (pref.heroes === null && !pref.toldHeroes) || !process.argv.some((a) => a === "--hidden" || a === "--updated")) openHome();
  pref.met = true; save();
}
