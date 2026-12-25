/** Small settings files on the player's PC. */
import fs from "node:fs";
import path from "node:path";
export const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")) ?? {}; } catch { return {}; } };
/** Written beside and then renamed, so a power cut never leaves half a file. */
export const writeJson = (file, x) => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + ".tmp", JSON.stringify(x)); fs.renameSync(file + ".tmp", file); return true; } catch { return false; } };
