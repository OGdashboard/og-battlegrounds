/** Command line for the workflows: node src/ops/run.js <watch|shepherd|launch|heartbeat|budget|gate|check-patch|brief> */
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { fights, json, livePack, put } from "./files.js";
import { watch } from "./watch.js";
import { notifier } from "./notify.js";
import { allowance, allowed, brief, charge } from "./budget.js";
import { gates } from "../pack/build.js";
import { verify } from "../sim/verify.js";
import { launch, shepherd } from "../update/release.js";
import { seal, sha } from "../pack/format.js";

const ops = json("ops.json"), [cmd, ...arg] = process.argv.slice(2);
const out = (k, v) => { console.log(`${k}: ${v}`); if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${String(v).replace(/\n/g, " ")}\n`); };
const notify = process.env.GH_TOKEN ? notifier(ops.owner) : async (m) => console.log("MAIL", m);
const extras = { overrides: json("effects/overrides.json"), guides: json("guides/turns.json") };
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
  const [version, file, url] = arg, b = fs.readFileSync(file);
  setNote(launch(json("live/release.json", null), version, { url, sha256: sha(b), size: b.length }));
  out("published", true);
} else if (cmd === "heartbeat") {
  // One small public note a day. The website mails you if it ever stops changing.
  put("live/site/status.json", { alive: new Date().toISOString(), build: json("live/state.json", {}).build ?? null });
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
