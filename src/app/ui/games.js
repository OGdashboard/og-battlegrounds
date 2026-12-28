const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); return e; };
const place = (n) => `${n}${["th", "st", "nd", "rd"][n] ?? "th"}`, time = (t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), day = (t) => new Date(t).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
const open = new Set(), fact = (n, t) => el("span", "", el("b", "", String(n)), ` ${t}`);
const tile = (m) => { const d = el("div", m.gold ? "m g" : "m", m.name, el("span", "", `${m.atk.toLocaleString("en-US")}/${m.hp.toLocaleString("en-US")}`)); if (m.gold) d.title = "Golden"; return d; };
const board = (l) => el("div", "board", ...(l.length ? l.map(tile) : [el("span", "q", "Empty board")]));
const foe = (hero, a, b, l) => el("div", "f", el("div", "", el("b", "", hero), el("small", "", a), el("small", "", b)), l ? board(l) : el("span", "q", "Not fought yet"));

function game(g) {
  const [w, t, l] = g.record, how = g.place ? place(g.place) : g.duos ? "Duos" : g.ended ? "Left early" : "Not finished";
  const d = el("details", "", el("summary", "",
    el("span", g.place ? `pl ${g.place <= 4 ? "top" : "low"}` : "q", how), el("span", "h", g.hero), el("span", "", g.build ?? ""), el("span", "q", `Turn ${g.turn}`),
    el("span", "q", `Fights ${w}-${l}${t ? `-${t}` : ""}`), el("span", "q r", time(g.at))),
  el("div", ""));
  d.querySelector(".q:nth-child(5)")?.setAttribute("title", `${w} won, ${l} lost, ${t} tied`);
  // Filled only when opened: a long log would otherwise be tens of thousands of cards.
  const fill = () => d.lastChild.replaceChildren(...[el("h3", "", "Your final board"), board(g.board), g.foes.length > 0 && el("h3", "", "Opponents, last time you fought"), ...g.foes.map((f) => foe(f.hero, `Turn ${f.turn}`, `Tavern ${f.tier}`, f.board))].filter(Boolean));
  d.open = open.has(g.id); if (d.open) fill();
  d.ontoggle = () => { if (d.open) { open.add(g.id); if (!d.lastChild.childElementCount) fill(); } else open.delete(g.id); };
  return d;
}
const session = (s) => el("section", s.current ? "now" : "", el("h2", "", s.current ? "This session" : day(s.at)),
  el("div", "sum", fact(s.count, s.count === 1 ? "game" : "games"), s.placed > 0 && fact(s.avg.toFixed(1), "average place"), s.placed > 0 && fact(s.top4, "in the top 4"), s.first > 0 && fact(s.first, s.first === 1 ? "first place" : "first places")), ...s.games.map(game));
let first = true;
og.onState((s) => {
  // The match you are in: every opponent, with the board they had the last time you fought them.
  if (s.foes) document.getElementById("m").replaceChildren(...(s.foes.length ? [el("section", "now", el("h2", "", "This match"), ...s.foes.map((r) => foe(r.name, r.out ? "Out" : `Tavern ${r.tier} · ${r.life} health`, r.seen ? `Fought turn ${r.seen.turn}` : "", r.seen?.board)))] : []));
  if (!s.sessions) return;
  if (first && s.sessions.length) { first = false; open.add(s.sessions[0].games[0].id); } // the last game is open from the start
  document.getElementById("l").replaceChildren(...(s.sessions.length ? s.sessions.map(session) : [el("p", "none", "No games yet. Every match you play shows up here when it ends.")]));
});
