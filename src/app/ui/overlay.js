const $ = (q) => document.querySelector(q), put = (q, t) => { const e = $(q); e.textContent = t ?? ""; e.hidden = !t; };
let foes = [], over = false, peek = false, drawn = "";
const cell = (t, c) => { const d = document.createElement("td"); d.textContent = t; if (c) d.className = c; return d; };
/** Opponents: tavern tier and health, as the leaderboard shows them, plus the last board you saw. Shown while the mouse is on the strip. */
const list = () => {
  preview();
  $("#f").hidden = !over || !foes.length;
  if ($("#f").hidden) return;
  $("#f table").replaceChildren(...foes.flatMap((r) => {
    const tr = document.createElement("tr"); tr.className = r.out ? "out" : r.next ? "next" : "";
    tr.append(cell(r.name + (r.next && !r.out ? " (next)" : "")), cell(r.out ? "Out" : `Tavern ${r.tier}`), cell(r.out ? "" : `${r.life} health`, "n"), cell(r.triples ? `${r.triples} ${r.triples === 1 ? "triple" : "triples"}` : "", "x"), cell(r.seen ? `${r.seen.tribe ? r.seen.tribe + ", " : ""}seen turn ${r.seen.turn}` : "Not fought yet", "x"));
    if (!r.seen?.board.length) return [tr];
    const b = document.createElement("tr"), d = cell("", ""); b.className = "b"; d.colSpan = 5;
    r.seen.board.forEach((m, i) => { const e = document.createElement(m.gold ? "i" : "span"); e.textContent = `${m.name} ${m.atk}/${m.hp}`; d.append(i ? " · " : "", e); });
    b.append(d);
    return [tr, b];
  }));
};
const short = (n) => (n < 10000 ? String(n) : n < 1e6 ? `${Math.floor(n / 1000)}k` : `${Math.floor(n / 1e5) / 10}m`);
/** The board your next opponent had the last time you fought. In the tavern only, and out of the way while the full list is open. */
const preview = () => {
  const r = peek && !over && foes.find((x) => x.next && !x.out && x.seen?.board.length), key = r ? JSON.stringify([r.name, r.seen]) : "";
  $("#e").hidden = !r;
  if (!r || key === drawn) return;
  drawn = key;
  $("#e span").textContent = `Last board, turn ${r.seen.turn}${r.seen.tribe ? ` · ${r.seen.tribe}` : ""}`;
  $("#e div").replaceChildren(...r.seen.board.map((m) => {
    const f = document.createElement("figure"), i = document.createElement("img"), b = document.createElement("b"), t = `${short(m.atk)}/${short(m.hp)}`;
    if (m.gold) f.className = "g";
    i.alt = ""; i.src = m.art; i.onerror = () => i.remove(); // without its picture, the card shows its name
    b.textContent = t; if (t.length > 9) b.className = "s";
    f.append(m.name, i, b); return f;
  }));
};
og.onMouse((p) => { const b = $("#b").getBoundingClientRect(), on = !!p && !$("#b").hidden && p.x >= b.left && p.x <= b.right && p.y <= b.bottom; if (on !== over) { over = on; list(); } });
const STAGE = { next: "Next fight", start: "This fight", live: "Live" };
og.onView((v) => {
  const o = v.odds, w = o && o.text;
  $("#o").hidden = $("#k").hidden = !o;
  const next = (v.foes ?? []).find((r) => r.next && !r.out);
  put("#s", o && STAGE[o.stage] + (o.stage === "next" && next ? ` · ${next.name} · Tavern ${next.tier} · ${next.life} health` : ""));
  put("#p", v.plan);
  foes = v.foes ?? []; peek = v.peek === true && v.phase === "tavern"; list();
  $("#b").hidden = !o && !v.notice && !v.plan && $("#e").hidden;
  if (o) {
    put("#o .w", "Win " + w.win); put("#o .t", "Tie " + w.tie); put("#o .l", "Lose " + w.lose);
    put("#k .w", w.kill === null ? "Ghost, can't be killed" : "You kill " + w.kill); put("#k .l", "You die " + w.die);
  }
  put("#n", o ? w.note || v.notice : v.notice);
});
