const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); return e; };
const place = (n) => `${n}${["th", "st", "nd", "rd"][n] ?? "th"}`, time = (t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), day = (t) => new Date(t).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
const open = new Set(), fact = (n, t) => el("span", "", el("b", "", String(n)), ` ${t}`);
const tile = (m) => { const d = el("div", m.gold ? "m g" : "m", m.name, el("span", "", `${m.atk.toLocaleString("en-US")}/${m.hp.toLocaleString("en-US")}`)); if (m.gold) d.title = "Golden"; return d; };

function game(g) {
  const [w, t, l] = g.record, how = g.place ? place(g.place) : g.duos ? "Duos" : g.ended ? "Left early" : "Not finished";
  const d = el("details", "", el("summary", "",
    el("span", g.place ? `pl ${g.place <= 4 ? "top" : "low"}` : "q", how), el("span", "h", g.hero), el("span", "", g.build ?? ""), el("span", "q", `Turn ${g.turn}`),
    el("span", "q", `Fights ${w}-${l}${t ? `-${t}` : ""}`), el("span", "q r", time(g.at))),
  el("div", "board", ...(g.board.length ? g.board.map(tile) : [el("span", "q", "Empty board")])));
  d.querySelector(".q:nth-child(5)")?.setAttribute("title", `${w} won, ${l} lost, ${t} tied`);
  d.open = open.has(g.id); d.ontoggle = () => (d.open ? open.add(g.id) : open.delete(g.id));
  return d;
}
const session = (s) => el("section", s.current ? "now" : "", el("h2", "", s.current ? "This session" : day(s.at)),
  el("div", "sum", fact(s.count, s.count === 1 ? "game" : "games"), s.placed > 0 && fact(s.avg.toFixed(1), "average place"), s.placed > 0 && fact(s.top4, "in the top 4"), s.first > 0 && fact(s.first, s.first === 1 ? "first place" : "first places")), ...s.games.map(game));
og.onState((s) => document.getElementById("l").replaceChildren(...(s.sessions.length ? s.sessions.map(session) : [el("p", "none", "No games yet. Every match you play shows up here when it ends.")])));
