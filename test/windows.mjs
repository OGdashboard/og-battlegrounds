/**
 * The whole life of the app on a real Windows PC: install, first start, a match, an update, a tampered update, a rollback,
 * a version that will not start. Uses its own keys, and a web server on this machine in place of GitHub and the website.
 * Changes files in this folder while it runs, so it belongs on a throwaway machine: .github/workflows/try.yml.
 */
import assert from "node:assert/strict"; import { execFileSync, execSync, spawn } from "node:child_process"; import fs from "node:fs"; import http from "node:http"; import os from "node:os"; import path from "node:path";
import { newKeys, seal, sha } from "../src/pack/format.js"; import { everyone, launch, mark, shepherd } from "../src/update/release.js";
if (!process.env.CI) throw new Error("Only for the build machine");

const PORT = 8099, base = `http://127.0.0.1:${PORT}/`, k = newKeys(), out = fs.mkdtempSync(path.join(os.tmpdir(), "og-")), files = {}, got = [], wins = [], asked = [];
http.createServer((q, r) => { asked.push(q.url); if (q.method === "POST") { let b = ""; q.on("data", (d) => (b += d)); return q.on("end", () => { (q.url === "/wins" ? wins : got).push(JSON.parse(b)); r.end("{}"); }); } const f = files[q.url.slice(1).split("?")[0]]; r.statusCode = f ? 200 : 404; r.end(f ?? "no"); }).listen(PORT, "127.0.0.1");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), say = (t) => console.log(`\n== ${t}`), ok = (t) => console.log(`   ok: ${t}`);
const until = async (what, f, secs = 90) => { for (const end = Date.now() + secs * 1000; Date.now() < end; await sleep(500)) { try { const v = await f(); if (v) { ok(what); return v; } } catch { /* not yet */ } } throw new Error(`Never happened: ${what}`); };
process.on("uncaughtException", (e) => { console.log(e, { boot: json("boot.json"), pref: json("prefs.json"), asked: asked.slice(-15), got }); process.exit(1); });

// ---- three installers: two good ones and one whose window code is broken
const read = (f) => fs.readFileSync(f, "utf8"), keep = Object.fromEntries(["package.json", "src/app/config.json", "src/app/shell.js"].map((f) => [f, read(f)]));
fs.mkdirSync("build", { recursive: true }); fs.copyFileSync("live/current.json.gz", "build/bundled.json.gz");
fs.writeFileSync("src/app/config.json", JSON.stringify({ base, download: base, health: base + "health", wins: base + "wins", seconds: { settle: 8, update: 4, again: 10, release: 10 }, keys: [k.pub] }));
const build = (v) => { fs.writeFileSync("package.json", JSON.stringify({ ...JSON.parse(keep["package.json"]), version: v })); execSync("npx electron-builder --win nsis --publish never", { stdio: ["ignore", "ignore", "inherit"] }); const b = fs.readFileSync("dist/OG-Battlegrounds-Setup.exe"); fs.writeFileSync(path.join(out, `${v}.exe`), b); fs.rmSync("dist", { recursive: true, force: true }); files[`${v}.exe`] = b; return { url: `${base}${v}.exe`, sha256: sha(b), size: b.length }; };
say("Building three versions");
const v1 = build("1.0.1"), v2 = build("1.0.2"); fs.writeFileSync("src/app/shell.js", 'throw new Error("broken on purpose");\n'); const v3 = build("1.0.3");
for (const [f, t] of Object.entries(keep)) fs.writeFileSync(f, t);
let note; const publish = (n) => { note = { ...n, since: new Date().toISOString() }; files["release.json"] = Buffer.from(seal("release", note, k.priv)); };

// ---- a stand-in for Hearthstone, in a folder with an awkward name, with settings of its own
const game = "C:\\OG Test\\Spiele & Söhne\\Hearthstone", logs = path.join(game, "Logs"); fs.mkdirSync(logs, { recursive: true });
fs.writeFileSync(path.join(game, "Hearthstone.exe"), ""); fs.writeFileSync(path.join(game, "client.config"), "[Aurora]\r\nVersion.Int=1\r\n");
fs.mkdirSync(path.join(process.env.ProgramData, "Battle.net/Agent"), { recursive: true }); fs.writeFileSync(path.join(process.env.ProgramData, "Battle.net/Agent/product.db"), Buffer.from(`\n\u0004wtcg\u0012\u0020${game.replace(/\\/g, "/")}\u0012\u0002us\u0000`));
const data = path.join(process.env.APPDATA, "OG Battlegrounds"), json = (f) => { try { return JSON.parse(read(path.join(data, f))); } catch { return null; } };
const running = () => /OG Battlegrounds\.exe/.test(execFileSync("tasklist", ["/FI", "IMAGENAME eq OG Battlegrounds.exe", "/FO", "CSV", "/NH"], { encoding: "utf8" }));
const on = (v) => () => json("boot.json")?.version === v && json("boot.json").settled && running();

say("Install and first start");
publish(launch(null, "1.0.1", v1));
execFileSync(path.join(out, "1.0.1.exe"), ["/S"]);
const find = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.name === "OG Battlegrounds.exe") return p; if (e.isDirectory()) { const r = find(p); if (r) return r; } } return null; };
const exe = find(path.join(process.env.LOCALAPPDATA, "Programs")); assert.ok(exe, "not installed"); ok(exe);
spawn(exe, ["--remote-debugging-port=9333"], { detached: true, stdio: "ignore" }).unref();
await until("it starts and stays up", on("1.0.1"));
assert.equal(json("prefs.json").game, game); ok("it found Hearthstone from Battle.net's own list");
assert.equal(read(path.join(game, "client.config")), "[Aurora]\r\nVersion.Int=1\r\n[Log]\r\nFileSizeLimit.Int=-1\r\n"); ok("the log limit is lifted and the other setting is untouched");
assert.match(read(path.join(process.env.LOCALAPPDATA, "Blizzard/Hearthstone/log.config")), /\[Power\][\s\S]*FilePrinting=true[\s\S]*Verbose=true/); ok("the log is switched on");

say("Its window and the odds strip");
const cdp = async (name) => { const p = (await (await fetch("http://127.0.0.1:9333/json")).json()).find((x) => x.url.includes(name)), ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const wait = new Map(); ws.onmessage = (m) => { const x = JSON.parse(m.data); wait.get(x.id)?.(x.result); }; const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); }); return { js: async (e) => (await send("Runtime.evaluate", { expression: e, returnByValue: true })).result.value, shot: async () => (await Promise.race([send("Page.captureScreenshot", { format: "jpeg", quality: 60 }), sleep(5000)]))?.data }; };
const home = await cdp("home.html"), strip = await cdp("overlay.html"), picture = (name, b) => b?.match(/.{1,3000}/g).forEach((x) => console.log(`PIC ${name} ${x}`));
assert.match(await home.js("document.body.innerText"), /Ready\. Start Hearthstone/); ok("the window says it is ready");
picture("window", await home.shot());
await home.js("document.getElementById('reports').click()"); await until("error counts can be switched on", () => json("prefs.json").reports === true, 10);
const line = (who, l) => l.map((x) => `D 01:00:00.0000000 ${who}.DebugPrintPower() - ${x}`), ent = (id, card, type, ctrl, x) => [`FULL_ENTITY - Updating [entityName=x id=${id} zone=PLAY] CardID=${card}`, ...Object.entries({ CARDTYPE: type, CONTROLLER: ctrl, ZONE: "PLAY", ...x }).map(([a, b]) => `    tag=${a} value=${b}`)];
const head = ["CREATE_GAME", "    GameEntity EntityID=1", "    tag=CARDTYPE value=GAME", "    Player EntityID=2 PlayerID=1", "    Player EntityID=3 PlayerID=9", ...ent(10, "HERO_A", "HERO", 1, { HEALTH: 30, PLAYER_TECH_LEVEL: 2, PLAYER_ID: 1 }), ...ent(11, "HERO_B", "HERO", 9, { HEALTH: 30, PLAYER_TECH_LEVEL: 1, PLAYER_ID: 4, PLAYER_LEADERBOARD_PLACE: 2 }), ...ent(20, "BG20_101", "MINION", 1, { ATK: 5, HEALTH: 5, ZONE_POSITION: 1 }), ...ent(30, "BG20_101", "MINION", 9, { ATK: 3, HEALTH: 4, ZONE_POSITION: 1 }), "TAG_CHANGE Entity=GameEntity tag=TURN value=1", "TAG_CHANGE Entity=GameEntity tag=STEP value=MAIN_ACTION"];
const fight = ["TAG_CHANGE Entity=GameEntity tag=TURN value=2", "TAG_CHANGE Entity=GameEntity tag=2022 value=1", "TAG_CHANGE Entity=GameEntity tag=STEP value=MAIN_START"];
const dir = path.join(logs, "Hearthstone_2026_12_25_00_00_00"), file = path.join(dir, "Power.log"); fs.mkdirSync(dir, { recursive: true });
const pick = ["CREATE_GAME", "    GameEntity EntityID=1", "    tag=CARDTYPE value=GAME", "    Player EntityID=2 PlayerID=1", "    Player EntityID=3 PlayerID=9", "TAG_CHANGE Entity=GameEntity tag=STEP value=BEGIN_MULLIGAN", ...ent(10, "TB_BaconShop_HERO_12", "HERO", 1, { ZONE: "HAND", ZONE_POSITION: 1 }), ...ent(11, "TB_BaconShop_HERO_44_SKIN_A", "HERO", 1, { ZONE: "HAND", ZONE_POSITION: 2 })];
fs.writeFileSync(file, ["D 01:00:00.0000000 GameState.DebugPrintGame() - GameType=GT_BATTLEGROUNDS", ...line("PowerTaskList", pick)].join("\r\n") + "\r\n");
await until("the strip shows the heroes on offer", async () => /Pick a hero[\s\S]*The Rat King[\s\S]*Sylvanas Windrunner/.test(await strip.js("document.body.innerText")), 15); picture("heroes", await strip.shot());
fs.appendFileSync(file, [...line("GameState", head), "D 01:00:00.0000000 GameState.DebugPrintGame() - GameType=GT_BATTLEGROUNDS", ...line("PowerTaskList", head)].join("\r\n") + "\r\n"); await sleep(1500);
fs.appendFileSync(file, line("GameState", fight).join("\r\n") + "\r\n");
await until("the strip shows the odds of the fight", async () => /This fight[\s\S]*Win [<>]?\d+\.\d%/.test(await strip.js("document.body.innerText")) && (await strip.js("document.visibilityState")) === "visible", 15);
console.log("   " + (await strip.js("document.body.innerText")).replace(/\n+/g, " | ")); picture("strip", await strip.shot());
const mouse = (x, y) => execFileSync("powershell", ["-NoProfile", "-Command", `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${x},${y}); [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width`], { encoding: "utf8" });
const wide = +mouse(5, 500).trim(), listed = () => strip.js("!document.getElementById('f').hidden");
assert.equal(await listed(), false); mouse(wide >> 1, 25);
await until("the mouse on the strip opens the list of opponents", listed, 10); assert.match(await strip.js("document.getElementById('f').innerText"), /Tavern 1[\s\S]*Not fought yet/); ok("the log already holds the fight, but nothing is told before the screen shows it");
mouse(5, 500); await until("and it closes again", async () => !(await listed()), 10);
fs.appendFileSync(file, line("PowerTaskList", fight).join("\r\n") + "\r\n"); mouse(wide >> 1, 25);
await until("once the fight is on screen, the list shows the opponent's board", async () => (await listed()) && (await strip.js("!!document.querySelector('#f .mn[aria-label*=\" 3/4\"]')")), 15); picture("foes", await strip.shot()); mouse(5, 500);
const tall = +execFileSync("powershell", ["-NoProfile", "-Command", "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Height"], { encoding: "utf8" }).trim(), pointed = () => strip.js("document.getElementById('b').classList.contains('at')");
mouse(Math.round(wide / 2 - 0.61 * tall), Math.round(0.281 * tall)); // second place on the game's leaderboard: the opponent
await until("pointing at an opponent in the game shows that opponent's board alone", async () => (await pointed()) && (await strip.js("!!document.querySelector('#e .mn[aria-label*=\" 3/4\"]') && getComputedStyle(document.getElementById('o')).display === 'none'")), 10); picture("pointed", await strip.shot());
mouse(Math.round(wide / 2 - 0.61 * tall), Math.round(0.194 * tall)); await until("pointing at yourself shows nothing extra", async () => !(await pointed()), 10); mouse(5, 500);
fs.appendFileSync(file, line("PowerTaskList", ["TAG_CHANGE Entity=GameEntity tag=STEP value=MAIN_END", "TAG_CHANGE Entity=GameEntity tag=STEP value=FINAL_GAMEOVER"]).join("\r\n") + "\r\n");
await until("and it is gone after the match", async () => (await strip.js("document.visibilityState")) === "hidden", 15);

say("Side panel");
const beside = await cdp("side.html"); await until("it shows the turn, the hero's tavern and this session", async () => /Turn 1[\s\S]*Tavern 2[\s\S]*Session: 1 game/.test(await beside.js("document.body.innerText")), 15);
assert.equal(await beside.js("document.visibilityState"), "visible"); picture("side", await beside.shot());
await home.js("document.getElementById('side').click()"); await until("and can be switched off", async () => json("prefs.json").side === false && (await beside.js("document.visibilityState")) === "hidden", 10); await home.js("document.getElementById('side').click()");

say("Game log");
await until("the finished match is written down", () => json("data/games.json")?.games?.length === 1, 10);
await home.js("document.getElementById('games').click()"); let logged; await until("its window opens", async () => (logged = await cdp("games.html")), 15);
await until("and shows this session", async () => /This session[\s\S]*1 game/.test(await logged.js("document.body.innerText")), 15); assert.match(await logged.js("document.body.innerText"), /Your final board[\s\S]*Opponents, last time you fought[\s\S]*Turn 1/); assert.ok(await logged.js("!!document.querySelector('.f .mn[aria-label*=\" 3/4\"]')")); ok("with your final board and the opponent's last one"); picture("games", await logged.shot());

say("Comps");
await home.js("document.getElementById('comps').click()"); let ranked; await until("the window opens", async () => (ranked = await cdp("comps.html")), 15);
await until("and ranks the comps", async () => /Commit on/.test(await ranked.js("document.body.innerText")), 15); picture("comps", await ranked.shot());
await ranked.js("document.querySelector('.go').click()"); await until("a comp can be followed", () => /^comp:/.test(json("prefs.json").follow ?? ""), 10);

say("Builds");
await home.js("document.getElementById('builds').click()"); let shown; await until("the window opens", async () => (shown = await cdp("builds.html")), 15);
await until("and shows the winning boards", async () => /Winning board/.test(await shown.js("document.body.innerText")), 15); picture("builds", await shown.shot());
await shown.js("document.querySelector('.head .go').click()"); await until("a build can be followed", () => typeof json("prefs.json").follow === "string", 10);
assert.equal(json("prefs.json").share, null); assert.equal(wins.length, 0); ok("nothing is shared without a yes");

say("Best time to buy");
await home.js("document.getElementById('buys').click()"); let bought; await until("its window opens", async () => (bought = await cdp("buys.html")), 15);
await until("and says what it has", async () => /No shared games|Play a match|game/.test(await bought.js("document.getElementById('note').innerText")), 15);
await bought.js("document.querySelector('#turns button:nth-child(4)').click()"); await until("a turn can be picked", async () => (await bought.js("document.querySelector('#turns button:nth-child(4)').getAttribute('aria-pressed')")) === "true", 10); picture("buys", await bought.shot());
await bought.js("document.getElementById('spell').click()"); await until("spells have their own list", async () => (await bought.js("document.getElementById('spell').getAttribute('aria-pressed')")) === "true", 10);
assert.equal(json("prefs.json").buys, null); assert.ok(json("prefs.json").told > 0); assert.equal(await home.js("document.getElementById('news').hidden"), false); ok("the app says that purchases are shared");
await home.js("document.getElementById('off').click()"); await until("one click turns it off", () => json("prefs.json").buys === false && json("prefs.json").heroes === false, 10); await until("and the note is gone", () => home.js("document.getElementById('news').hidden && !document.getElementById('buysShare').checked && !document.getElementById('heroes').checked"), 10);

say("An update");
publish(launch(note, "1.0.2", v2, { first: [mark("some other PC")] })); await sleep(25000); assert.ok(on("1.0.1")()); ok("a version meant for the owner's PC stays away from this one");
publish(launch({ ...note, percent: 0 }, "1.0.2", v2, { first: [mark(json("prefs.json").install)] }));
await until("the owner's PC gets it: 1.0.2 installs itself and runs", on("1.0.2"), 150); publish(everyone(note)); assert.equal(note.percent, 100);
assert.equal(json("prefs.json").tries, undefined); assert.equal(json("prefs.json").bad, undefined); assert.equal(json("boot.json").falls, undefined); ok("at the first try, without a stumble"); assert.equal(json("prefs.json").reports, true); ok("settings survive");

say("An update that was tampered with");
const bad = Buffer.from(files["1.0.3.exe"]); bad[bad.length >> 1] ^= 1; files["1.0.9.exe"] = bad;
publish({ ...launch({ ...note, stable: "1.0.2", files: { "1.0.2": v2 } }, "1.0.9", { ...v3, url: `${base}1.0.9.exe` }), percent: 100 });
const before = asked.length; await until("it is downloaded", () => asked.slice(before).filter((u) => u === "/1.0.9.exe").length >= 2, 60); await sleep(3000);
assert.ok(on("1.0.2")()); assert.ok(!fs.readdirSync(data).some((f) => /setup-1\.0\.9/.test(f))); ok("and refused: 1.0.2 keeps running and the file is not kept");

say("A release that is pulled back");
const pulled = shepherd({ ...launch({ ...note, percent: 0, stable: "1.0.1", files: { "1.0.1": v1 } }, "1.0.2", v2), percent: 100 }, { "1.0.1": { sessions: 100, crashes: 0, simErrors: 0 }, "1.0.2": { sessions: 40, crashes: 9, simErrors: 0 } }); assert.ok(pulled.stopped);
publish(pulled.note);
await until("the PC goes back to 1.0.1", on("1.0.1"), 150);

say("A release that will not even start");
publish({ ...launch(note, "1.0.3", v3), percent: 100 });
await until("it installs, dies, and the app goes back to 1.0.1 by itself", () => json("prefs.json")?.bad?.includes("1.0.3") && on("1.0.1")(), 240);
await until("the crash is counted for 1.0.3", () => got.some((x) => x.version === "1.0.3" && x.crashes === 1), 60);
const at = json("boot.json").at; await sleep(25000); assert.ok(on("1.0.1")() && json("boot.json").at === at); ok("and it does not take the broken version again");
assert.ok(got.every((x) => Object.keys(x).sort().join() === "crashes,logBroken,sessions,simErrors,version")); ok("counts hold a version and four yes/no answers, nothing else");

say("The next good version");
publish({ ...launch(note, "1.0.4", { ...v2, url: `${base}1.0.2.exe` }), percent: 100 }); // same file under a newer number: only the choice is tested here
await until("is picked up even after a bad one", () => json("prefs.json")?.tries?.to === "1.0.4", 60);
execSync('taskkill /F /IM "OG Battlegrounds.exe"', { stdio: "ignore" });
console.log("\nEvery step passed."); process.exit(0);
