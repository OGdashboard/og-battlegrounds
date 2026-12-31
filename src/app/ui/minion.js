/**
 * Draws a board the way it stood on the table: oval portraits, left to right, each with its frame, keywords, attack and health.
 * All shapes are drawn here; only the portraits come from outside. Shared by the strip and the game log.
 */
const Minion = (() => {
  const NS = "http://www.w3.org/2000/svg", TELL = { taunt: "Taunt", ds: "Divine Shield", reborn: "Reborn", poison: "Poisonous", venom: "Venomous", wf: "Windfury", stealth: "Stealth", resilient: "Resilient", dr: "Deathrattle", rally: "Rally", trigger: "Triggered effect" };
  const s = (tag, at = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); e.append(...kids.filter(Boolean)); return e; };
  const fade = (id, kind, at, stops) => s(kind, { id, ...at }, ...stops.map(([offset, c, o = 1]) => s("stop", { offset, "stop-color": c, "stop-opacity": o })));
  const down = { x1: 0, y1: 0, x2: 0, y2: 1 }, OVAL = { cx: 60, cy: 68 };
  const PLATE = "M60 3C76 13 94 17 112 17C114 58 113 92 98 116C88 131 74 141 60 148C46 141 32 131 22 116C7 92 6 58 8 17C26 17 44 13 60 3Z";
  const style = document.createElement("style");
  style.textContent = `.bd{display:flex;gap:var(--gap,4px);align-items:flex-start}.mn{display:block;flex:none;width:var(--mw,76px);aspect-ratio:120/152;overflow:visible}
.mn text{font:800 27px "Segoe UI",system-ui,sans-serif;text-anchor:middle;fill:#fff;stroke:#120a04;stroke-width:6px;stroke-linejoin:round;paint-order:stroke;font-variant-numeric:tabular-nums}
.mn text.up{fill:#5dff4a}.mn text.long{font-size:19px}.mn text.nm{font-size:12px;font-weight:600;stroke-width:0;fill:#fff7e6}`;
  document.head.append(style);
  document.body.append(s("svg", { width: 0, height: 0, style: "position:absolute", "aria-hidden": "true" }, s("defs", {},
    s("clipPath", { id: "mn-oval" }, s("ellipse", { ...OVAL, rx: 40, ry: 53 })),
    fade("mn-steel", "linearGradient", down, [[0, "#eef1f4"], [0.45, "#98a2ab"], [1, "#4b545d"]]),
    fade("mn-gold", "linearGradient", down, [[0, "#fff3b0"], [0.45, "#eeb42c"], [1, "#8d5608"]]),
    fade("mn-plate", "linearGradient", down, [[0, "#aab4bd"], [1, "#59636d"]]),
    fade("mn-plate-gold", "linearGradient", down, [[0, "#ffdf73"], [1, "#a86c10"]]),
    fade("mn-shield", "radialGradient", { cx: 0.5, cy: 0.5, r: 0.5 }, [[0, "#fff6b8", 0.2], [0.68, "#ffe14d", 0.38], [0.93, "#ffd21f", 0.8], [1, "#fff2a0", 0.95]]),
    fade("mn-reborn", "radialGradient", { cx: 0.5, cy: 0.5, r: 0.5 }, [[0, "#39c8ff", 0], [0.72, "#39c8ff", 0.12], [1, "#7fe6ff", 0.75]]),
    fade("mn-smoke", "linearGradient", down, [[0, "#1c1430", 0.35], [1, "#0c0718", 0.86]]),
    fade("mn-atk", "radialGradient", { cx: 0.4, cy: 0.35, r: 0.7 }, [[0, "#ffe07a"], [0.55, "#d3921d"], [1, "#6d4106"]]),
    fade("mn-hp", "radialGradient", { cx: 0.4, cy: 0.45, r: 0.7 }, [[0, "#ff7b69"], [0.5, "#cf1f1a"], [1, "#630606"]]))));

  const dark = { stroke: "#1a0f08", "stroke-width": 2, "stroke-linejoin": "round" };
  /** Small signs at the foot of the frame, drawn around 0,0. */
  const SIGN = {
    dr: () => [s("path", { d: "M0-10C7-10 10-5 10 0C10 3 8 5 6 6L6 10L-6 10L-6 6C-8 5-10 3-10 0C-10-5-7-10 0-10Z", fill: "#f1ede2", ...dark }), s("path", { d: "M-6.5 0A2.7 2.9 0 1 0-1.1 0A2.7 2.9 0 1 0-6.5 0M1.1 0A2.7 2.9 0 1 0 6.5 0A2.7 2.9 0 1 0 1.1 0M-2.5 6.5V10M2.5 6.5V10", fill: "#1a0f08", stroke: "#1a0f08", "stroke-width": 1.4 })],
    poison: () => [s("path", { d: "M0-12C5-4 9 0 9 4.5A9 8.5 0 0 1-9 4.5C-9 0-5-4 0-12Z", fill: "#3fd13a", ...dark }), s("circle", { cx: -3, cy: 4, r: 2.4, fill: "#d9ffd0" })],
    // Venomous works once, so its drop is only half full.
    venom: () => [s("path", { d: "M0-12C5-4 9 0 9 4.5A9 8.5 0 0 1-9 4.5C-9 0-5-4 0-12Z", fill: "#16451a", ...dark }), s("path", { d: "M-7.8 3Q-4 0 0 3T7.8 3L7.8 5.5A7.8 7.3 0 0 1-7.8 5.5Z", fill: "#a6f23a" })],
    trigger: () => [s("path", { d: "M3-12L-8 2H-1L-4 12L8-3H1Z", fill: "#ffd93b", ...dark })],
    rally: () => [s("path", { d: "M-7 12V-12", stroke: "#1a0f08", "stroke-width": 5, "stroke-linecap": "round" }), s("path", { d: "M-7 11V-11", stroke: "#e9dcc0", "stroke-width": 2.4, "stroke-linecap": "round" }), s("path", { d: "M-5-11L10-6L-5 1Z", fill: "#ff6a3c", ...dark })],
    resilient: () => [s("path", { d: "M0-11L9-7V1C9 6 5 9 0 12C-5 9-9 6-9 1V-7Z", fill: "#4c9be8", ...dark }), s("path", { d: "M-4 0H4M0-4V4", stroke: "#fff", "stroke-width": 2.6, "stroke-linecap": "round" })],
  };
  const short = (n) => (n < 10000 ? String(n) : n < 1e6 ? `${Math.floor(n / 1000)}k` : `${Math.floor(n / 1e5) / 10}m`);
  const num = (x, n, up) => { const t = short(n); return s("text", { x, y: 125, class: [up && "up", t.length > 3 && "long"].filter(Boolean).join(" ") }, t); };

  const draw = (m) => {
    const has = (k) => m.kw.includes(k), metal = m.gold ? "url(#mn-gold)" : "url(#mn-steel)";
    const tell = [`${m.gold ? "Golden " : ""}${m.name}`, `${m.atk.toLocaleString("en-US")}/${m.hp.toLocaleString("en-US")}`, ...m.kw.map((k) => TELL[k])].join(", ");
    const pic = s("image", { href: m.art, x: -1, y: 11, width: 122, height: 122, preserveAspectRatio: "xMidYMid slice", "clip-path": "url(#mn-oval)" });
    pic.addEventListener("error", () => pic.remove()); // without its picture, the minion shows its name
    const words = m.name.split(" ").slice(0, 4), signs = ["venom", "poison", "dr", "rally", "resilient", "trigger"].filter(has).slice(0, 3);
    return s("svg", { class: "mn", viewBox: "0 0 120 152", role: "img", "aria-label": tell }, s("title", {}, tell),
      has("taunt") && s("path", { d: PLATE, fill: m.gold ? "url(#mn-plate-gold)" : "url(#mn-plate)", stroke: "#1a0f08", "stroke-width": 2 }),
      has("taunt") && s("path", { d: PLATE, fill: "none", stroke: m.gold ? "#fff0a8" : "#e3e9ee", "stroke-width": 2.5, transform: "translate(5.4 6.8) scale(.91)" }),
      s("ellipse", { ...OVAL, rx: 47, ry: 60, fill: "#1a0f08" }), s("ellipse", { ...OVAL, rx: 45, ry: 58, fill: metal }), s("ellipse", { ...OVAL, rx: 40.5, ry: 53.5, fill: "#3a2412", stroke: "#1a0f08", "stroke-width": 1.5 }),
      s("g", { "clip-path": "url(#mn-oval)" }, ...words.map((w, i) => s("text", { x: 60, y: 68 + (i - (words.length - 1) / 2) * 14, class: "nm" }, w))), pic,
      has("reborn") && s("ellipse", { ...OVAL, rx: 41, ry: 54, fill: "url(#mn-reborn)" }), has("reborn") && s("ellipse", { ...OVAL, rx: 48.5, ry: 61.5, fill: "none", stroke: "#56dcff", "stroke-width": 3.5, "stroke-dasharray": "26 7", "stroke-linecap": "round" }),
      has("stealth") && s("ellipse", { ...OVAL, rx: 40, ry: 53, fill: "url(#mn-smoke)" }), has("stealth") && s("path", { d: "M24 84Q38 74 52 84T80 84T97 80M27 98Q42 88 58 98T94 95", fill: "none", stroke: "#b9a8e6", "stroke-opacity": 0.75, "stroke-width": 5, "stroke-linecap": "round" }),
      has("ds") && s("ellipse", { ...OVAL, rx: 53, ry: 66, fill: "url(#mn-shield)", stroke: "#fff3a6", "stroke-width": 2 }), has("ds") && s("path", { d: "M25 43Q33 18 58 13", fill: "none", stroke: "#fff", "stroke-opacity": 0.9, "stroke-width": 5, "stroke-linecap": "round" }),
      has("wf") && s("path", { d: "M14 40Q60 18 106 40M106 40L96 28M106 40L91 44M106 52Q60 30 14 52M14 52L24 40M14 52L29 56", fill: "none", stroke: "#1c3b52", "stroke-width": 7, "stroke-linecap": "round", "stroke-linejoin": "round" }), has("wf") && s("path", { d: "M14 40Q60 18 106 40M106 40L96 28M106 40L91 44M106 52Q60 30 14 52M14 52L24 40M14 52L29 56", fill: "none", stroke: "#d8f4ff", "stroke-width": 3.4, "stroke-linecap": "round", "stroke-linejoin": "round" }),
      ...signs.map((k, i) => s("g", { transform: `translate(${60 + (i - (signs.length - 1) / 2) * 20} 133)` }, ...SIGN[k]())),
      s("circle", { cx: 23, cy: 116, r: 17, fill: "url(#mn-atk)", ...dark, "stroke-width": 2.5 }), s("path", { d: "M97 91C104 102 114 108 114 118A17 17 0 0 1 80 118C80 108 90 102 97 91Z", fill: "url(#mn-hp)", ...dark, "stroke-width": 2.5 }),
      num(23, m.atk, m.up[0]), num(97, m.hp, m.up[1]));
  };
  return { board: (l) => { const d = document.createElement("div"); d.className = "bd"; d.append(...l.map(draw)); return d; } };
})();
