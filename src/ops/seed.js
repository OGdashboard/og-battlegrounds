/** First pack, made on a computer: node src/ops/seed.js <CardDefs.Bacon.xml>. Writes the pack that ships inside the installer. */
import fs from "node:fs"; import { gzipSync } from "node:zlib"; import { buildPack, gates } from "../pack/build.js"; import { fights, json, put } from "./files.js";
const f = fights(), p = buildPack({ xml: fs.readFileSync(process.argv[2], "utf8"), fights: f, overrides: json("effects/overrides.json"), guides: [...json("guides/turns.json"), json("guides/comps.json"), json("guides/heroes.json")] }), b = gates(p, f);
if (b.length) { console.error(b.map((x) => x.text)); process.exit(1); }
put("live/current.json.gz", gzipSync(JSON.stringify(p))); put("build/bundled.json.gz", gzipSync(JSON.stringify(p))); console.log("seeded with build", p.build, JSON.stringify(b.score));
