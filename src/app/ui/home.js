const $ = (id) => document.getElementById(id);
for (const id of ["strip", "peek", "side", "start", "reports", "share", "buysShare"]) $(id).onchange = (e) => og.do(id, e.target.checked);
$("screen").onchange = (e) => og.do("screen", e.target.value);
for (const id of ["pick", "site", "comps", "buys", "builds", "games"]) $(id).onclick = () => og.do(id);
$("ok").onclick = () => og.do("buysShare", true); $("off").onclick = () => og.do("buysShare", false);
og.onState((s) => {
  $("news").hidden = !s.news; $("how").hidden = s.news;
  $("v").textContent = `Version ${s.version} · card data ${s.build}`;
  $("s").dataset.tone = s.tone; $("t").textContent = s.text; $("pick").hidden = s.action !== "pick";
  for (const id of ["strip", "peek", "side", "start", "reports", "share", "buysShare"]) $(id).checked = s[id];
  $("where").hidden = !s.screens.length;
  $("screen").replaceChildren(...s.screens.map((d) => new Option(d.name, d.id, false, d.id === s.screen)));
});
