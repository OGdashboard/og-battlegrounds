/** Signed data packs: how they are packed, signed and checked. Ed25519 and SHA-256 from Node itself, nothing added. */
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

export const SCHEMA = 1;
const MAX_BYTES = 20e6;
export const sha = (b) => createHash("sha256").update(b).digest("hex");

export function newKeys() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return { pub: publicKey.export({ type: "spki", format: "der" }).toString("base64"), priv: privateKey.export({ type: "pkcs8", format: "der" }).toString("base64") };
}
const pubKey = (s) => createPublicKey({ key: Buffer.from(s, "base64"), format: "der", type: "spki" });

/** Signs any small note (the pack pointer, the app release note). The kind is inside, so one can't pass for the other. */
export function seal(kind, note, priv) {
  const body = Buffer.from(JSON.stringify({ kind, ...note }));
  return JSON.stringify({ body: body.toString("base64"), sig: sign(null, body, createPrivateKey({ key: Buffer.from(priv, "base64"), format: "der", type: "pkcs8" })).toString("base64") });
}
export function open(kind, text, pubs) {
  if (text.length > 64e3) throw new Error("note is too big");
  const { body, sig } = JSON.parse(text), b = Buffer.from(body, "base64");
  if (!pubs.some((p) => verify(null, b, pubKey(p), Buffer.from(sig, "base64")))) throw new Error("bad signature");
  const note = JSON.parse(b);
  if (note.kind !== kind) throw new Error("wrong kind of note");
  return note;
}

export function packUp(pack) {
  const file = gzipSync(Buffer.from(JSON.stringify(pack)), { level: 9, mtime: 0 });
  return { file, sha256: sha(file), size: file.length };
}
/** Opens a downloaded pack. Throws unless it is byte for byte what was signed, and complete. */
export function unpack(file, note) {
  if (file.length !== note.size) throw new Error("pack is incomplete");
  if (sha(file) !== note.sha256) throw new Error("pack does not match its signature");
  const p = JSON.parse(gunzipSync(file, { maxOutputLength: MAX_BYTES }));
  checkShape(p);
  return p;
}
export function checkShape(p) {
  const want = (ok, why) => { if (!ok) throw new Error(`bad pack: ${why}`); };
  want(p?.schema === SCHEMA, "made for another app version");
  want(/^\d+$/.test(p.build), "no game build");
  want(p.cards && Object.keys(p.cards).length > 1000, "too few cards");
  want(p.fx && p.verified && Array.isArray(p.tribes) && Array.isArray(p.tiers) && Array.isArray(p.guides), "a section is missing");
  want(p.log?.line && p.log?.fightTag, "no log patterns");
  for (const [k, v] of Object.entries(p.log)) if (typeof v === "string" && !["fightTag", "bgType"].includes(k)) { want(v.length < 400, "log pattern too long"); new RegExp(v); }
}
