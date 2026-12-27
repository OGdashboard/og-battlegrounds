const $ = (id) => document.getElementById(id);
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); return e; };
const TURNS = ["best", ...Array.from({ length: 15 }, (_, i) => i + 1)], label = (t) => (t === "best" ? "Best turn" : t === 15 ? "15+" : String(t));
const pct = (x) => (x > 0 && x < 0.01 ? "<1%" : `${Math.round(x * 100)}%`), games = (n) => `${n.toLocaleString("en-US")} ${n === 1 ? "game" : "games"}`;
const tone = (r) => (!r.sure || Math.abs(r.gain) < 0.05 ? "" : r.gain > 0 ? "good" : "low"), gain = (r) => r.sure && Math.abs(r.gain) >= 0.05 && el("small", tone(r), `${r.gain > 0 ? "▲" : "▼"} ${Math.abs(r.gain).toFixed(1)}`);
const open = new Set();
let S = null;

for (const k of ["all", "mine"]) $(k).onclick = () => og.do("buysWho", k);
for (const k of ["place", "use"]) $(k).onclick = () => og.do("buysBy", k);
for (const k of ["minion", "spell"]) $(k).onclick = () => og.do("buysType", k);
$("yes").onclick = () => og.do("buysShare", true); $("no").onclick = () => og.do("buysShare", false);
$("turns").append(...TURNS.map((t) => { const b = el("button", "", label(t)); b.onclick = () => og.do("buysTurn", t); return b; }));
$("q").oninput = () => list();
og.onState((s) => {
  S = s;
  for (const k of ["all", "mine"]) $(k).setAttribute("aria-pressed", s.who === k);
  for (const k of ["place", "use"]) $(k).setAttribute("aria-pressed", s.by === k);
  for (const k of ["minion", "spell"]) $(k).setAttribute("aria-pressed", s.type === k);
  [...$("turns").children].forEach((b, i) => b.setAttribute("aria-pressed", TURNS[i] === s.turn));
  $("ask").hidden = s.share !== null;
  list();
});

/** One card, turn by turn: the taller the bar, the better the place. */
const chart = (r) => el("div", "by", ...r.turns.map((t) => { const i = el("i"); i.style.height = `${6 + (8 - t.place) * 9}px`; const d = el("div", t.turn === r.best ? "hit" : "", el("b", "", t.place.toFixed(1)), i, `Turn ${label(t.turn)}`, el("br"), games(t.n)); return d; }));
function row(r, i) {
  const turn = S.turn === "best" ? r.turn : r.best;
  const b = el("button", r.sure ? "row" : "row faint", el("span", "no", r.sure ? String(i + 1) : ""), el("span", "", el("b", "", r.name), el("small", "", `${r.tier ? `Tavern ${r.tier} · ` : ""}${r.kind}`)),
    el("span", "pl", r.place.toFixed(2), gain(r)), el("span", "", pct(r.use)), el("span", "no", String(r.n)), el("span", "", turn ? `Turn ${label(turn)}` : "–"));
  b.setAttribute("aria-expanded", open.has(r.id)); b.onclick = () => { open.has(r.id) ? open.delete(r.id) : open.add(r.id); list(); };
  return open.has(r.id) ? [b, chart(r)] : [b];
}
function list() {
  if (!S) return;
  const q = $("q").value.trim().toLowerCase(), all = S.rows.map((r, i) => [r, i]).filter(([r]) => !q || `${r.name} ${r.kind}`.toLowerCase().includes(q)), sure = all.filter(([r]) => r.sure), rest = all.filter(([r]) => !r.sure);
  $("note").textContent = !S.games ? (S.who === "mine" ? "Play a match and your buys show up here." : "No shared games yet.") : `${games(S.reached)}${S.turn === "best" ? "" : ` reached turn ${label(S.turn)}`}. ${S.turn === "best" ? "▲ is how many places better than everyone who reached that turn." : "▲ is places better than the rest. Click a card to see every turn."}`;
  const head = el("div", "row hd", ...["", S.type === "spell" ? "Spell" : "Minion", "Average place", "Bought in", "Games", S.turn === "best" ? "Turn" : "Best turn"].map((t) => el("span", "", t)));
  $("l").replaceChildren(...(all.length ? [head] : []), ...sure.flatMap(([r, i]) => row(r, i)),
    ...(rest.length ? [el("h2", "", `Not ranked yet: too few games${S.turn === "best" ? ` (needs two turns with ${S.min})` : ` (needs ${S.min})`}`), ...rest.flatMap(([r, i]) => row(r, i))] : []));
}
