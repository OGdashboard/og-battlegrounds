const $ = (q) => document.querySelector(q), put = (q, t) => { $(q).textContent = t; }, el = (tag, t, c) => { const e = document.createElement(tag); e.textContent = t; if (c) e.className = c; return e; };
$("#tips").onclick = () => og.tips();
og.onSide((s) => {
  $("#b").hidden = !s;
  if (s) {
    put("#t span:first-child", `Turn ${s.turn}`); put("#t span:last-child", `Tavern ${s.tier}`);
    $("#h").hidden = !s.hero;
    if (s.hero) { put("#h span", s.hero.name); put("#h small", s.hero.games ? `Your average: ${s.hero.avg.toFixed(1)} in ${s.hero.games} ${s.hero.games === 1 ? "game" : "games"}` : "No logged games yet"); }
    const p = s.plan, w = s.warp; $("#k").hidden = !p && !w;
    put("#k>b", p?.now ? `Turn ${s.turn}: ${p.now}` : ""); $("#k>b").hidden = !p?.now;
    $("#k>div").replaceChildren(...(p?.power ?? []).map(([k, v]) => { const e = el("p", ""); e.append(el("i", `${k}: `), v); return e; }));
    $("#k ul").replaceChildren(...(p?.cards ?? []).map((c) => { const e = el("li", "", c.now ? "now" : ""); e.append(el("b", c.now ? `Buy ${c.name}` : c.name)); if (c.why) e.append(el("small", c.why)); return e; }));
    put("#k .wp", w ? `Turn ${w.turn} Timewarps: ${w.names.join(", ")}` : ""); $("#k .wp").hidden = !w;
    $("#n").hidden = !s.rows.length; $("#n").replaceChildren(...s.rows.flatMap(([k, v]) => [el("dt", k), el("dd", v)]));
    $("#r").hidden = !s.tribes; put("#r", s.tribes ? s.tribes.join(", ") : "");
    const c = s.go ?? []; $("#c").hidden = !c.length;
    $("#c").replaceChildren(...c.flatMap((d) => [el("i", d.tier, d.tier), el("b", `${d.name} · ${d.type}`), el("span", d.ready ? "Commit" : `${d.have}/${d.of}`), el("small", d.step, d.buy ? "buy" : "")]));
    const g = s.session; $("#g").hidden = !g;
    if (g) {
      put("#g span", `Session: ${g.count} ${g.count === 1 ? "game" : "games"}`);
      put("#g small", g.avg === null ? "" : `Average ${g.avg.toFixed(1)} · Top 4: ${g.top4}`);
      $("#g div").replaceChildren(...g.last.map((x) => el("i", x.place ?? "–", x.place ? (x.place <= 4 ? "w" : "l") : "")));
    }
  }
  // The window lets clicks through to the game. It has to be told where its button is.
  const r = s?.hero && $("#tips").getBoundingClientRect();
  og.hot(r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null);
});
