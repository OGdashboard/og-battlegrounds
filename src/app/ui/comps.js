const $ = (id) => document.getElementById(id);
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); return e; };
const pic = (c) => { const i = new Image(); i.src = `https://art.hearthstonejson.com/v1/256x/${c.id}.jpg`; i.alt = ""; i.onerror = () => { i.style.visibility = "hidden"; }; return i; };
const face = (c) => pic(faces.get(c.id)), mine = (c) => `comp:${c.id}` === S.follow;
let S = null, pick = null, faces = new Map();
/** One picture per comp: its first key minion that no comp above it shows already. */
const look = () => { const used = new Set(); faces = new Map(S.comps.map((c) => { const all = c.commit.flat(), x = all.find((m) => !used.has(m.id)) ?? all[0]; used.add(x.id); return [c.id, x]; })); };
og.onState((s) => { S = s; look(); draw(); });

function draw() {
  const now = S.go.map((id) => S.comps.find((c) => c.id === id)).filter(Boolean);
  if (!S.comps.some((c) => c.id === pick)) pick = (S.comps.find(mine) ?? now[0] ?? S.comps[0])?.id ?? null;
  $("now").hidden = !now.length; $("now").style.display = now.length ? "" : "none";
  $("now").replaceChildren(el("h2", "", "Your cards say"), el("div", "l", ...now.map((c) => tile(c, true))));
  $("list").replaceChildren(...["S", "A", "B", "C", "D"].map((t) => [t, S.comps.filter((c) => c.tier === t)]).filter(([, l]) => l.length).map(([t, l]) => el("section", `row ${t}`, el("div", "flag", t), el("div", "l", ...l.map((c) => tile(c))))));
  const c = S.comps.find((x) => x.id === pick), at = $("view").scrollTop, same = $("view").dataset.id === pick;
  $("view").replaceChildren(...(c ? show(c) : [el("div", "in", el("h1", "", "No comps for this patch yet"))])); $("view").dataset.id = pick ?? ""; $("view").scrollTop = same ? at : 0;
}
function tile(c, now) {
  const out = c.now?.out, b = el("button", `c${now ? ` fit ${c.tier}` : out ? " out" : ""}`, face(c), now && el("i", "", c.tier),
    el("span", "", el("b", "", c.name), el("small", "", now ? (c.now.ready ? `Commit. ${c.now.step}` : c.now.step) : mine(c) ? "Following" : out ? "Not in this match" : c.type)));
  b.setAttribute("aria-current", c.id === pick); b.onclick = () => { pick = c.id; draw(); };
  return b;
}
function show(c) {
  const on = mine(c), go = el("button", "go", on ? "Following" : "Follow");
  go.setAttribute("aria-pressed", on); go.onclick = () => og.do("follow", on ? null : `comp:${c.id}`);
  const k = (x) => el("div", "k", pic(x), el("span", "", x.name), el("small", "", `Tier ${x.tier}${x.on ? ` · ${x.on}%` : ""}`)), must = new Set(c.commit.flat().map((x) => x.id)), rest = c.core.filter((x) => !must.has(x.id));
  const stop = (title, done, ...kids) => el("li", done ? "done" : "", el("h3", "", title), ...kids), num = (v, t, cls) => el("div", cls ?? "", el("b", "", v), el("span", "", t));
  return [
    el("div", "hero", face(c), el("div", "", el("h1", "", c.name), el("p", "", c.type))),
    el("div", "in", el("p", "how", c.how),
      (c.rank || c.you) && el("div", "nums", c.rank && num(`#${c.rank}`, "of 10 types"), c.you && num(c.you.avg.toFixed(1), `you, ${c.you.games} ${c.you.games === 1 ? "game" : "games"}`, "you")),
      go,
      el("ol", "road",
        stop("Start with", c.now?.fits, ...c.start.map(k)),
        stop("Commit on", c.now?.ready, ...c.commit.flatMap((s) => s.flatMap((x, i) => (i ? [el("div", "or", "or"), k(x)] : [k(x)])))),
        stop("Finish with", false, ...rest.map(k), c.add.length > 0 && el("p", "add", `Also good: ${c.add.map((x) => x.name).join(", ")}`))),
      el("p", "src", `${S.old ? "Rated before the last patch. " : ""}% = how many top 2 boards have the card. Rated by OG Battlegrounds, ${new Date(`${S.at}T12:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}.${S.source ? ` Results: ${S.source}.` : ""}`)),
  ];
}
