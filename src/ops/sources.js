/** Where new card data comes from. HearthstoneJSON says a build exists; HearthSim's hsdata carries the full card file for it. */
export const HSJSON = "https://api.hearthstonejson.com/v1/";
export const HSDATA = "https://raw.githubusercontent.com/HearthSim/hsdata";
const get = async (f, url, opt) => { const r = await f(url, { signal: AbortSignal.timeout?.(120000), ...opt }); if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`); return r; };

/** HearthstoneJSON keeps one folder per build and lists them all on one page. */
const newest = (page) => { const l = [...page.matchAll(/(?:href="[^"]*?|>)(\d{5,7})\/?(?=["<])/g)].map((m) => +m[1]); return l.length ? Math.max(...l) : undefined; };

/** Newest build either source knows. One being down is fine; both being down is an error. */
export async function latestBuild(f = fetch) {
  const found = {}, errors = [];
  try { const r = await get(f, HSJSON); const b = /\/v1\/(\d+)\//.exec(r.url)?.[1] ?? newest(await r.text()); if (b) found.hsjson = +b; else errors.push("HearthstoneJSON did not name a build"); } catch (e) { errors.push(e.message); }
  try { const r = await get(f, `${HSDATA}/master/CardDefs.Bacon.xml`, { headers: { Range: "bytes=0-200" } }); const b = /build="(\d+)"/.exec((await r.text()).slice(0, 400))?.[1]; if (b) found.hsdata = +b; else errors.push("hsdata did not name a build"); } catch (e) { errors.push(e.message); }
  if (!Object.keys(found).length) throw new Error(errors.join("; "));
  return { build: Math.max(...Object.values(found)), found, errors };
}
/** The card file for a build. Null = the build is out but its card file is not there yet: try again next hour. */
export async function cardFile(build, f = fetch) {
  for (const ref of [build, "master"]) {
    try { const xml = await (await get(f, `${HSDATA}/${ref}/CardDefs.Bacon.xml`)).text(); if (new RegExp(`<CardDefs build="${build}"`).test(xml.slice(0, 400)) && xml.trimEnd().endsWith("</CardDefs>")) return xml; } catch { /* next place */ }
  }
  return null;
}
