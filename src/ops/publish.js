/** Makes a pack live: signs it, writes the files GitHub Pages serves, and adds to the changelog the website shows. */
import { gzipSync } from "node:zlib";
import { packUp, seal } from "../pack/format.js";
import { diff } from "../pack/build.js";

export function publishPack({ pack, prev, priv, seq, write, changelog = [], now = new Date(), note = "" }) {
  const { file, sha256, size } = packUp(pack), name = `pack-${pack.build}-${seq}.pack`;
  write(`live/site/${name}`, file);
  // The pointer goes last: until it lands, everyone keeps the old pack.
  write("live/site/latest.json", seal("pack", { seq, build: pack.build, file: name, sha256, size, made: now.toISOString() }, priv));
  write("live/current.json.gz", gzipSync(Buffer.from(JSON.stringify(pack)), { mtime: 0 }));
  const d = prev ? diff(prev, pack) : null;
  const open = Object.values(pack.cards).filter((c) => c.pool && c.type === "minion" && (pack.fx[c.id]?.unknown || pack.fx[c.id]?.t?.some((t) => !pack.verified[t]?.ok)));
  const entry = { date: now.toISOString().slice(0, 10), build: pack.build, seq, note, added: d?.added ?? [], changed: d?.changed ?? [], removed: d?.removed ?? [], estimates: open.map((c) => c.name).sort() };
  const log = [entry, ...changelog].slice(0, 100);
  write("live/site/changelog.json", JSON.stringify(log));
  return { seq, name, size, entry, log };
}
