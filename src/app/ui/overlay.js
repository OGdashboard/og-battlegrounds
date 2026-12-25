const $ = (q) => document.querySelector(q), put = (q, t) => { const e = $(q); e.textContent = t ?? ""; e.hidden = !t; };
const STAGE = { next: "Next fight", start: "This fight", live: "Live" };
og.onView((v) => {
  const o = v.odds, w = o && o.text;
  $("#b").hidden = !o && !v.notice;
  $("#o").hidden = $("#k").hidden = !o;
  put("#s", o && STAGE[o.stage]);
  if (o) {
    put("#o .w", "Win " + w.win); put("#o .t", "Tie " + w.tie); put("#o .l", "Lose " + w.lose);
    put("#k .w", w.kill === null ? "Ghost, can't be killed" : "You kill " + w.kill); put("#k .l", "You die " + w.die);
  }
  put("#n", o ? w.note || v.notice : v.notice);
});
