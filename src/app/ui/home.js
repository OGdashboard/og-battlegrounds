const $ = (id) => document.getElementById(id);
for (const id of ["strip", "start", "reports", "share", "heroes"]) $(id).onchange = (e) => og.do(id, e.target.checked);
$("screen").onchange = (e) => og.do("screen", e.target.value);
for (const id of ["pick", "site", "builds", "games"]) $(id).onclick = () => og.do(id);
$("yes").onclick = () => og.do("heroes", true); $("no").onclick = () => og.do("heroes", false);
og.onState((s) => {
  $("v").textContent = `Version ${s.version} · card data ${s.build}`;
  $("s").dataset.tone = s.tone; $("t").textContent = s.text; $("pick").hidden = s.action !== "pick";
  for (const id of ["strip", "start", "reports", "share", "heroes"]) $(id).checked = s[id];
  $("ask").hidden = !s.ask; $("how").hidden = $("results").hidden = s.ask;
  $("where").hidden = !s.screens.length;
  $("screen").replaceChildren(...s.screens.map((d) => new Option(d.name, d.id, false, d.id === s.screen)));
});
