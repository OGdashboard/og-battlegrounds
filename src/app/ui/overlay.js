const $ = (q) => document.querySelector(q), put = (q, t) => { const e = $(q); e.textContent = t ?? ""; e.hidden = !t; };
let foes = [], over = false, peek = false, point = null, drawn = "", now = 0;
const cell = (t, c) => { const d = document.createElement("td"); d.textContent = t; if (c) d.className = c; return d; };
/** Opponents: tavern tier and health, as the leaderboard shows them, plus the last board you saw. Shown while the mouse is on the strip. */
const list = () => {
  preview();
  $("#f").hidden = !over || !foes.length;
  if ($("#f").hidden) return;
  $("#f table").replaceChildren(...foes.flatMap((r) => {
    const tr = document.createElement("tr"); tr.className = r.out ? "out" : r.next ? "next" : "";
    tr.append(cell(r.name + (r.next && !r.out ? " (next)" : "")), cell(r.out ? "Out" : `Tavern ${r.tier}`), cell(r.out ? "" : `${r.life} health`, "n"), cell(r.triples ? `${r.triples} ${r.triples === 1 ? "triple" : "triples"}` : "", "x"), cell(r.seen ? `${r.seen.tribe ? r.seen.tribe + ", " : ""}seen ${ago(r.seen.turn)}` : "Not fought yet", "x"));
    if (!r.seen?.board.length) return [tr];
    const b = document.createElement("tr"), d = cell("", ""); b.className = r.out ? "b out" : "b"; d.colSpan = 5;
    d.append(Minion.board(r.seen.board));
    b.append(d);
    return [tr, b];
  }));
};
const ago = (t) => { const n = now - t; return n === 0 ? "this turn" : n === 1 ? "last turn" : n > 1 ? `${n} turns ago` : `turn ${t}`; };
/**
 * The board an opponent had the last time you fought. The one you point at on the game's leaderboard, in place of everything else;
 * otherwise your next one, in the tavern only, and out of the way while the full list is open.
 */
const preview = () => {
  const at = point && foes.find((x) => x.place === point), r = at || (peek && !over && foes.find((x) => x.next && !x.out && x.seen?.board.length)), key = r ? JSON.stringify([!!at, r.name, r.tier, r.life, r.seen, now]) : "";
  $("#b").classList.toggle("at", !!at);
  $("#e").hidden = !r;
  if (!r || key === drawn) return;
  drawn = key;
  put("#e b", at && `${r.name} · ${r.out ? "Out" : `Tavern ${r.tier} · ${r.life} health`}`);
  $("#e span").textContent = !r.seen ? "Not fought yet" : `${r.seen.board.length ? "Seen" : "Empty board,"} ${ago(r.seen.turn)}${r.seen.tribe ? ` · ${r.seen.tribe}` : ""}`;
  $("#e .bd").replaceWith(Minion.board(r.seen?.board ?? []));
};
og.onMouse((p) => { const b = $("#b").getBoundingClientRect(), on = !!p && !$("#b").hidden && p.x >= b.left && p.x <= b.right && p.y <= b.bottom; if (on !== over) { over = on; list(); } });
/** The heroes on offer, in the order they stand on screen. */
const choice = (l) => {
  $("#c").hidden = !l.length;
  $("#c").replaceChildren(...l.map((x) => {
    const d = document.createElement("div"), add = (tag, t) => { const e = document.createElement(tag); e.textContent = t; d.append(e); };
    d.className = x.locked ? "off" : x.best ? "best" : "";
    add("b", x.name); if (x.avg) { add("i", x.avg); add("small", `${x.n.toLocaleString("en-US")} games`); }
    if (x.own) add("small", `You: ${x.own.avg.toFixed(1)} in ${x.own.n} ${x.own.n === 1 ? "game" : "games"}`);
    if (x.tip) add("p", x.tip);
    return d;
  }));
};
const STAGE = { next: "Next fight", start: "This fight", live: "Live" };
og.onView((v) => {
  const o = v.odds, w = o && o.text;
  $("#o").hidden = $("#k").hidden = $("#d").hidden = !o;
  const pick = v.heroes ?? []; choice(pick);
  const next = (v.foes ?? []).find((r) => r.next && !r.out);
  put("#s", pick.length ? (pick.some((x) => x.avg) ? "Average place" : "Pick a hero") : o && STAGE[o.stage] + (o.stage === "next" && next ? ` · ${next.name} · Tavern ${next.tier} · ${next.life} health` : ""));
  put("#p", v.plan); put("#g", v.tip);
  // The turn a hero gets its big thing: said on that turn and the one before.
  const soon = next && o?.stage === "next" ? (next.grows ?? []).find((t) => t === v.turn || t === v.turn + 1) : null;
  put("#h", soon ? `${next.name} gets stronger ${soon === v.turn ? "this turn" : "next turn"}` : null);
  foes = v.foes ?? []; now = v.turn ?? 0; peek = v.peek === true && v.phase === "tavern"; point = v.point ?? null; list();
  $("#b").hidden = !o && !v.notice && !v.plan && !v.tip && !pick.length && $("#e").hidden;
  if (o) {
    put("#o .w", "Win " + w.win); put("#o .t", "Tie " + w.tie); put("#o .l", "Lose " + w.lose);
    put("#d .m", w.mine && `Power ${w.mine} vs ${w.foes}`); put("#d .w", w.dealt && `Deal ${w.dealt}`); put("#d .l", w.taken && `Take ${w.taken}`);
    put("#k .w", w.kill === null ? "Ghost, can't be killed" : "You kill " + w.kill); put("#k .l", "You die " + w.die);
  }
  put("#n", o ? w.note || v.notice : v.notice);
});
