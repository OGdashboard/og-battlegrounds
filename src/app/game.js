/** Finds Hearthstone and gets it to write its log. Touches two small settings files, never the game itself. */
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const has = (d) => { try { return !!d && fs.existsSync(path.join(d, "Hearthstone.exe")); } catch { return false; } };
const ask = (cmd, args) => new Promise((ok) => execFile(cmd, args, { windowsHide: true, timeout: 10000 }, (e, out) => ok(e ? null : String(out))));

/** True, false, or true when Windows won't say: hiding odds from someone mid-match is the worse mistake. */
export const isRunning = async () => { const t = await ask("tasklist", ["/FI", "IMAGENAME eq Hearthstone.exe", "/FO", "CSV", "/NH"]); return t === null || /hearthstone\.exe/i.test(t); };

/** A folder the player picked: the game's own, or one just above or below it. */
export const nearGame = (d) => [d, path.join(d, "Hearthstone"), path.dirname(d)].find(has) ?? null;

/** Where Hearthstone is installed, or null. Asks Windows first, then Battle.net's own list, then looks in the usual places. */
export async function findGame(saved, { look = has, ask: q = ask, data = process.env.ProgramData } = {}) {
  if (look(saved)) return saved;
  for (const root of ["HKLM\\SOFTWARE\\WOW6432Node", "HKLM\\SOFTWARE", "HKCU\\SOFTWARE"]) {
    const d = /InstallLocation\s+REG_SZ\s+(.+?)[\\/]?\s*$/m.exec((await q("reg", ["query", `${root}\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Hearthstone`, "/v", "InstallLocation"])) ?? "")?.[1];
    if (look(d)) return d;
  }
  try { for (const d of listed(fs.readFileSync(path.join(data, "Battle.net/Agent/product.db"), "utf8"))) if (look(d)) return d; } catch { /* no Battle.net list */ }
  for (const drive of "CDEFGHIJKLMNOPQRSTUVWXYZ") for (const d of ["Program Files (x86)", "Program Files", "", "Games", "Battle.net", "Blizzard", "Program Files (x86)\\Battle.net"]) { const p = path.win32.join(`${drive}:\\`, d, "Hearthstone"); if (look(p)) return p; }
  return null;
}
/** Folders named in Battle.net's list of installed games. */
export const listed = (t) => [...new Set([...t.matchAll(/[A-Za-z]:[\\/][^\u0000-\u001f"*?<>|\ufffd]{0,200}?Hearthstone(?![^\u0000-\u001f"*?<>|\ufffd]*[\\/])/g)].map((m) => m[0].replace(/\//g, "\\")))];

/** Hearthstone only writes this log when asked to. Adds what is missing and leaves everything else alone. Returns true if something changed. */
export function enableLog(file) {
  const want = "[Power]\nLogLevel=1\nFilePrinting=true\nConsolePrinting=false\nScreenPrinting=false\nVerbose=true\n";
  let t = "";
  try { t = fs.readFileSync(file, "utf8"); } catch { /* first time */ }
  const part = /\[Power\][^[]*/.exec(t);
  if (part && /FilePrinting\s*=\s*true/i.test(part[0]) && /Verbose\s*=\s*(true|1)/i.test(part[0])) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, (part ? t.replace(part[0], () => want) : t + (t && !t.endsWith("\n") ? "\n" : "") + want));
  return true;
}

/** The same settings text, with Hearthstone's 10 MB limit per log lifted. One match can write more than that. */
export function unlimited(t) {
  const nl = /\r\n/.test(t) ? "\r\n" : "\n", line = "FileSizeLimit.Int=-1", l = t.split(/\r?\n/);
  const head = l.findIndex((x) => /^\uFEFF?\s*\[Log\]\s*$/i.test(x));
  if (head < 0) return t + (t && !/\n$/.test(t) ? nl : "") + `[Log]${nl}${line}${nl}`;
  let end = l.findIndex((x, i) => i > head && /^\s*\[/.test(x)); if (end < 0) end = l.length;
  const at = l.findIndex((x, i) => i > head && i < end && /^\s*FileSizeLimit\.\w+\s*=/i.test(x));
  if (at >= 0 && /^\s*FileSizeLimit\.Int\s*=\s*-1\s*$/i.test(l[at])) return t;
  if (at >= 0) l[at] = line; else l.splice(head + 1, 0, line);
  return l.join(nl);
}
/** Returns "fine", "changed" (Hearthstone reads it at its next start) or "locked" (Windows won't let us write there). */
export function liftLimit(dir) {
  const file = path.join(dir, "client.config"); let t = "";
  try { t = fs.readFileSync(file, "utf8"); } catch (e) { if (e.code !== "ENOENT") return "locked"; }
  const next = unlimited(t);
  if (next === t) return "fine";
  try { fs.writeFileSync(file, next); return "changed"; } catch { return "locked"; }
}
