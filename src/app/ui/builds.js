const $ = (id) => document.getElementById(id);
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); return e; };
const big = (n) => n.toLocaleString("en-US"), place = (n) => ["", "1st", "2nd", "3rd", "4th"][n], games = (n) => `${n} ${n === 1 ? "game" : "games"}`;
let S = null, pick = null, run = null;

$("all").onclick = () => og.do("who", "all"); $("mine").onclick = () => og.do("who", "mine");
$("yes").onclick = () => og.do("share", true); $("no").onclick = () => og.do("share", false);
og.onState((s) => { S = s; draw(); });

const tile = (m) => { const d = el("div", m.gold ? "m g" : "m", m.name, el("span", "", `${big(m.atk)}/${big(m.hp)}`)); if (m.gold) d.title = "Golden"; return d; };
const won = (c) => games(c.n) + (c.first ? ` · ${c.first} first ${c.first === 1 ? "place" : "places"}` : " in the top 4");

function draw() {
  for (const k of ["all", "mine"]) $(k).setAttribute("aria-pressed", S.who === k);
  $("ask").hidden = S.share !== null;
  const fit = Object.fromEntries(S.fits.map((f) => [f.id, f])), order = [...S.comps].sort((a, b) => (fit[b.id]?.have ?? 0) * !fit[b.id]?.out - (fit[a.id]?.have ?? 0) * !fit[a.id]?.out);
  if (!S.comps.some((c) => c.id === pick)) pick = S.comps.some((c) => c.id === S.follow) ? S.follow : order[0]?.id ?? null;
  $("list").replaceChildren(...order.map((c) => {
    const f = fit[c.id], b = el("button", "c", el("b", "", c.name), el("span", "", won(c)), f?.out ? el("span", "", "Not seen in this match") : f?.have ? el("span", "fit", `Fits your board: ${f.have} ${f.have === 1 ? "card" : "cards"}`) : null, S.follow === c.id && el("span", "fit", "Following"));
    b.setAttribute("aria-current", c.id === pick); b.onclick = () => { pick = c.id; run = null; draw(); document.querySelector("main").scrollTop = 0; };
    return b;
  }));
  const c = S.comps.find((x) => x.id === pick);
  $("view").replaceChildren(...(c ? show(c) : [el("h2", "", S.who === "mine" ? "No wins yet" : "No builds yet"), el("p", "sub", "Finish a game in the top 4 and its build shows up here by itself.")]));
}

function show(c) {
  const g = c.games.find((x) => x.id === run) ?? c.games[0], on = S.follow === c.id, last = g.turns.at(-1);
  const go = el("button", "go", on ? "Following" : "Follow this build"); go.setAttribute("aria-pressed", on); go.onclick = () => og.do("follow", on ? null : c.id);
  const card = (e, note) => el("li", "", el("i", "", `Turn ${e.turn}`), el("span", "", e.name), el("small", "", note));
  const share = (k) => (c.n === 1 ? "" : `${k} of ${games(c.n)}`), tiers = Object.entries(c.tiers);
  const chips = el("div", "games", ...c.games.map((x) => { const b = el("button", "", `${place(x.place)} · ${x.hero}${x.own ? " · yours" : ""}`); b.setAttribute("aria-pressed", x === g); b.onclick = () => { run = x.id; draw(); }; return b; }));
  return [
    el("div", "head", el("div", "", el("h2", "", c.name), el("p", "sub", won(c) + (c.own ? ` · ${c.own} yours` : ""))), go),
    on && el("p", "sub", "In the tavern, the strip at the top of your screen shows what to look for next."),
    el("div", "two",
      el("section", "", el("h3", "", "Early cards"), el("ul", "e", ...c.early.map((e) => card(e, e.final ? "Kept to the end" : share(e.early))))),
      el("section", "", el("h3", "", "Final cards"), el("ul", "e", ...c.core.map((e) => card(e, share(e.final)))))),
    tiers.length > 0 && el("h3", "", "Tavern tiers"), tiers.length > 0 && el("p", "p", tiers.map(([t, n]) => `Tavern ${t} by turn ${n}`).join(" · ")),
    el("h3", "", "Games"), chips,
    g.point && el("p", "p", el("b", "", `It took off on turn ${g.point.turn}. `), `The board grew ${g.point.times.toFixed(1)} times. New that turn: ${g.point.cards.join(", ") || "no new cards"}.`),
    g.extras.length > 0 && el("p", "p", `Trinkets: ${g.extras.join(", ")}`),
    el("h3", "", "Winning board"), el("div", "board", ...last.board.map(tile)),
    el("h3", "", "Turn by turn"),
    ...g.turns.map((q) => el("div", q.t === g.point?.turn ? "t hot" : "t", el("div", "", el("b", "", `Turn ${q.t}`), el("small", "", `Tavern ${q.tier}`), el("small", "", `${q.life} health`)), el("div", "", el("div", "board", ...q.board.map(tile)), q.played.length > 0 && el("p", "", `Played: ${q.played.join(", ")}`)))),
  ].filter(Boolean);
}
