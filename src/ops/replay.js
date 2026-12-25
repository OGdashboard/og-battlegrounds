/** Prints how the odds do against every recorded fight. */
import { readFileSync } from "node:fs";
import { fights } from "./files.js";
import { buildPack } from "../pack/build.js";
import { scoreboard } from "../sim/verify.js";
const f = fights(), pack = process.argv[2] ? buildPack({ xml: readFileSync(process.argv[2], "utf8"), fights: f }) : (await import("./files.js")).livePack();
console.table(pack.verified); console.log(JSON.stringify(scoreboard(f, pack), null, 1));
