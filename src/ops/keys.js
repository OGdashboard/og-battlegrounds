/** Run once, by the owner. Puts the public halves in the app; shows where the private halves go. Never commit those. */
import fs from "node:fs"; import { at, json, put } from "./files.js"; import { newKeys } from "../pack/format.js";
const c = json("src/app/config.json"); if (c.keys.length) { console.error("Keys already exist. Making new ones would lock out every installed app."); process.exit(1); }
const a = newKeys(), b = newKeys(); put("src/app/config.json", { ...c, keys: [a.pub, b.pub] });
fs.writeFileSync(at("PRIVATE-KEYS-do-not-share.txt"), `SIGNING_KEY (paste into GitHub, Settings > Environments > release):\n${a.priv}\n\nSPARE KEY (keep offline, e.g. in your password manager; it rescues the app if the first is lost or stolen):\n${b.priv}\n`);
console.log("Done. Open PRIVATE-KEYS-do-not-share.txt, store both, then delete the file.");
