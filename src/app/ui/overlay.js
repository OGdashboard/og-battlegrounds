const $ = (q) => document.querySelector(q), put = (q, t) => { const e = $(q); e.textContent = t ?? ""; e.hidden = !t; };
let foes = [], over = false;
const cell = (t, c) => { const d = document.createElement("td"); d.textContent = t; if (c) d.className = c; return d; };
/** Opponents: tavern tier and health, as the leaderboard shows them, plus the last board you saw. Shown while the mouse is on the strip. */
const list = () => {
  $("#f").hidden = !over || !foes.length;
  if ($("#f").hidden) return;
  $("#f table").replaceChildren(...foes.map((r) => {
    const tr = document.createElement("tr"); tr.className = r.out ? "out" : r.next ? "next" : "";
    tr.append(cell(r.name + (r.next && !r.out ? " (next)" : "")), cell(r.out ? "Out" : `Tavern ${r.tier}`), cell(r.out ? "" : `${r.life} health`, "n"), cell(r.seen ? `${r.seen.tribe ? r.seen.tribe + ", " : ""}seen turn ${r.seen.turn}` : "Not fought yet", "x"));
    return tr;
  }));
};
og.onMouse((p) => { const b = $("#b").getBoundingClientRect(), on = !!p && !$("#b").hidden && p.x >= b.left && p.x <= b.right && p.y <= b.bottom; if (on !== over) { over = on; list(); } });
/** The heroes on offer, in the order they stand on screen. */
const heroes = (l) => {
  $("#h").hidden = !l.length;
  $("#h").replaceChildren(...l.map((x) => {
    const d = document.createElement("div"), add = (tag, t) => { const e = document.createElement(tag); e.textContent = t; d.append(e); };
    d.className = x.locked ? "off" : x.best ? "best" : "";
    add("b", x.name); add("i", x.avg ?? "–"); add("small", x.avg ? `${x.n.toLocaleString("en")} games` : "Too few games");
    return d;
  }));
};
const STAGE = { next: "Next fight", start: "This fight", live: "Live" };
og.onView((v) => {
  const o = v.odds, w = o && o.text;
  $("#b").hidden = !o && !v.notice && !v.plan && !v.heroes?.length;
  heroes(v.heroes ?? []);
  $("#o").hidden = $("#k").hidden = !o;
  const next = (v.foes ?? []).find((r) => r.next && !r.out);
  put("#s", v.heroes?.length ? "Average place" : o && STAGE[o.stage] + (o.stage === "next" && next ? ` · ${next.name} · Tavern ${next.tier} · ${next.life} health` : ""));
  put("#p", v.plan);
  foes = v.foes ?? []; list();
  if (o) {
    put("#o .w", "Win " + w.win); put("#o .t", "Tie " + w.tie); put("#o .l", "Lose " + w.lose);
    put("#k .w", w.kill === null ? "Ghost, can't be killed" : "You kill " + w.kill); put("#k .l", "You die " + w.die);
  }
  put("#n", o ? w.note || v.notice : v.notice);
});
