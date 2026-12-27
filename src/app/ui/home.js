const $ = (id) => document.getElementById(id);
for (const id of ["strip", "start", "reports", "share", "buysShare"]) $(id).onchange = (e) => og.do(id, e.target.checked);
$("screen").onchange = (e) => og.do("screen", e.target.value);
for (const id of ["pick", "site", "buys", "builds", "games"]) $(id).onclick = () => og.do(id);
og.onState((s) => {
  $("v").textContent = `Version ${s.version} · card data ${s.build}`;
  $("s").dataset.tone = s.tone; $("t").textContent = s.text; $("pick").hidden = s.action !== "pick";
  for (const id of ["strip", "start", "reports", "share", "buysShare"]) $(id).checked = s[id];
  $("where").hidden = !s.screens.length;
  $("screen").replaceChildren(...s.screens.map((d) => new Option(d.name, d.id, false, d.id === s.screen)));
});
