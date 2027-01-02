/** Command line for the workflows: node src/ops/run.js <watch|shepherd|launch|everyone|download|builds|heroes|heartbeat|behind|check-live|budget|gate|check-patch|brief> */
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { at, fights, json, livePack, put } from "./files.js";
import { collect, collectBuys } from "./builds.js";
import { heroes } from "./heroes.js";
import { watch } from "./watch.js";
import { notifier } from "./notify.js";
import { allowance, allowed, brief, charge } from "./budget.js";
import { gates } from "../pack/build.js";
import { verify } from "../sim/verify.js";
import { download, everyone, launch, shepherd } from "../update/release.js";
import { open, seal, sha, unpack } from "../pack/format.js";
import { selfTest } from "../update/packs.js";

const ops = json("ops.json"), [cmd, ...arg] = process.argv.slice(2);
const out = (k, v) => { console.log(`${k}: ${v}`); if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${String(v).replace(/\n/g, " ")}\n`); };
const notify = process.env.GH_TOKEN ? notifier(ops.owner) : async (m) => console.log("MAIL", m);
const extras = { overrides: json("effects/overrides.json"), guides: [...json("guides/turns.json"), json("guides/comps.json"), json("guides/heroes.json")] };
const setNote = (n) => { put("live/release.json", n); put("live/site/release.json", seal("release", n, need("SIGNING_KEY"))); };
const need = (k) => { if (!process.env[k]) throw new Error(`${k} is not set`); return process.env[k]; };

if (cmd === "watch") {
  const r = await watch({ state: json("live/state.json", {}), prev: livePack(), fights: fights(), extras, priv: process.env.SIGNING_KEY, write: put, approved: ops.firstReleaseApproved && !!process.env.SIGNING_KEY, changelog: json("live/site/changelog.json", []), notify });
  // "Last checked" alone is not worth a commit every hour.
  const bare = ({ checked, ...x }) => JSON.stringify(x);
  if (bare(r.state) !== bare(json("live/state.json", {}))) put("live/state.json", r.state);
  if (r.result?.tried) console.log(JSON.stringify(r.result.tried, null, 1));
  out("did", r.did); out("published", !!r.published);
} else if (cmd === "shepherd") {
  const note = json("live/release.json", null);
  let health = null;
  try { const q = await fetch(ops.healthUrl, { signal: AbortSignal.timeout(20000) }); if (q.ok) health = (await q.json()).versions; } catch { /* hold */ }
  const r = shepherd(note, health);
  if (r.moved || r.stopped) setNote(r.note);
  if (r.stopped) await notify({ title: `Battlegrounds app: version ${note.version} was pulled back`, problem: `${r.did}. Players are already back on the version that worked.`, action: `Open Claude and say: "Find out why og-battlegrounds ${note.version} was rolled back and fix it."` });
  out("did", r.did); out("published", !!(r.moved || r.stopped));
} else if (cmd === "launch") {
  if (!ops.firstReleaseApproved) throw new Error("The first public release has not been approved in ops.json.");
  if (!ops.first?.length) throw new Error("ops.json names no PC to go first.");
  const [version, file, url] = arg, b = fs.readFileSync(file);
  setNote(launch(json("live/release.json", null), version, { url, sha256: sha(b), size: b.length }, { first: ops.first }));
  out("published", true);
} else if (cmd === "everyone") {
  const n = json("live/release.json", null), next = everyone(n);
  if (next !== n) setNote(next);
  out("did", next === n ? "nothing to do: everyone has it already, or it was pulled back" : `everyone gets ${next.version}`); out("published", next !== n);
} else if (cmd === "download") {
  const n = json("live/release.json", null), next = download(n);
  if (next !== n) setNote(next);
  out("did", next === n ? "nothing to do: the website has it already, or it was pulled back" : `the website hands out ${next.version}`); out("published", next !== n);
} else if (cmd === "builds") {
  const r = await collect({ url: ops.winsUrl, seed: json("builds/seed.json", []), pack: livePack(), state: json("live/builds.json", {}), priv: need("SIGNING_KEY"), write: put, drop: (p) => fs.rmSync(at(p), { force: true }) });
  put("live/builds.json", r.state); out("did", r.did);
  const b = await collectBuys({ url: ops.buysUrl, pack: livePack(), state: json("live/buys.json", {}), priv: need("SIGNING_KEY"), write: put, drop: (p) => fs.rmSync(at(p), { force: true }) });
  put("live/buys.json", b.state); out("buys", b.did); out("published", !!(r.published || b.published));
} else if (cmd === "heroes") {
  const r = await heroes({ url: ops.heroesUrl, pack: livePack(), state: json("live/heroes.json", {}), priv: need("SIGNING_KEY"), write: put });
  if (r.published) put("live/heroes.json", r.state);
  out("did", r.did); out("published", !!r.published);
} else if (cmd === "heartbeat") {
  // One small public note a day. The website mails you if it ever stops changing.
  const age = (Date.now() - Date.parse(json("live/site/status.json", {}).alive)) / 3600e3, due = !(age < 23);
  if (due) put("live/site/status.json", { alive: new Date().toISOString(), build: json("live/state.json", {}).build ?? null });
  out("due", due);
} else if (cmd === "behind") {
  // Is what players get still what this repository says? If a publish got lost on the way, the next hour notices here and sends it again.
  const { base } = json("src/app/config.json"), dir = at("live/site"), list = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
  const same = await Promise.all(list.map(async (f) => { try { const r = await fetch(new URL(`${f}?${Date.now()}`, base), { cache: "no-store", signal: AbortSignal.timeout(30000) }); return r.ok && sha(Buffer.from(await r.arrayBuffer())) === sha(fs.readFileSync(`${dir}/${f}`)); } catch { return false; } }));
  out("go", same.includes(false));
} else if (cmd === "check-live") {
  // What players' apps will get: fetched from the real address and checked with the app's own keys. GitHub needs a few minutes to pass a change on.
  const { base, keys } = json("src/app/config.json"), get = async (u) => { const r = await fetch(new URL(u, base), { cache: "no-store", signal: AbortSignal.timeout(300000) }); if (!r.ok) throw new Error(`${u}: ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
  const seq = json("live/state.json", {}).seq, want = json("live/release.json", null);
  for (const end = Date.now() + 10 * 60e3; ; await new Promise((r) => setTimeout(r, 20000))) try {
    const p = open("pack", String(await get(`latest.json?${Date.now()}`)), keys);
    if (p.seq !== seq) throw new Error(`card data is still number ${p.seq}, not ${seq}`);
    selfTest(unpack(await get(p.file), p)); console.log(`card data: build ${p.build}, number ${p.seq}, good`);
    if (want) {
      const n = open("release", String(await get(`release.json?${Date.now()}`)), keys);
      if (n.since !== want.since || n.door !== want.door) throw new Error("the app release note is still the old one");
      console.log(`app: stable ${n.stable}, newest ${n.version} for ${n.percent >= 100 ? "everyone" : "the owner only"}, new downloads get ${n.door ?? n.stable}`);
      if (arg[0] === "installer") { const f = n.files[n.version], b = await get(f.url); if (b.length !== f.size || sha(b) !== f.sha256) throw new Error("the installer does not match its note"); console.log(`installer ${n.version}: ${b.length} bytes, good`); }
    }
    break;
  } catch (e) { if (Date.now() > end) throw e; console.log(`not yet: ${e.message}`); }
} else if (cmd === "gate") {
  const p = livePack();
  if (!p) out("ok", true); else {
    const f = fights(), fx = { ...p.fx };
    for (const [id, o] of Object.entries(extras.overrides)) if (p.cards[id]) fx[id] = { fx: o.fx ?? [], t: [`card:${id}`] };
    const q = { ...p, fx }; q.verified = verify(f, q);
    const b = gates(q, f, null); console.log(b.map((x) => x.text).join("\n") || "every gate passed"); process.exitCode = b.length ? 1 : 0; }
} else if (cmd === "budget") {
  const l = json("effects/ai-ledger.json");
  if (arg[0] === "charge") put("effects/ai-ledger.json", charge(l, +arg[1] || 0)); else { const a = allowance(ops, l); out("job", a.job); out("left", a.left); }
} else if (cmd === "check-patch") {
  const files = execFileSync("git", ["status", "--porcelain", "-uall"], { encoding: "utf8" }).split("\n").filter(Boolean).map((l) => l.slice(3));
  if (!allowed(files)) { console.error("Patch touches files it may not:", files); process.exit(1); }
} else if (cmd === "brief") {
  const p = livePack(); if (!p) { out("cards", 0); process.exit(0); }
  const l = Object.values(p.cards).filter((c) => c.pool && c.type === "minion" && p.fx[c.id]?.unknown).slice(0, 5);
  put("build/cards.json", brief(l)); out("cards", l.length);
} else { console.error("unknown command"); process.exit(1); }
