/**
 * What the hero across the table does to a forecast. Only what the hero power's own text settles:
 *  - turns it skips, so the board is empty then
 *  - a fixed change at the start of every fight, played out on their board (and yours)
 *  - the turns it gets stronger, to warn about
 * How strong each hero is on top of that is learned from fights this PC has seen (Book), and stays out until it is proven to help.
 */
const bare = (id) => (id ?? "").replace(/_SKIN_\w+$/, "");
/** The hero power on a hero's card. */
export function powerOf(hero, pack) {
  const at = (pack.powers ??= new Map(Object.values(pack.cards).filter((c) => c.type === "heropower").map((c) => [c.dbf, c])));
  return at.get(pack.cards[hero]?.power ?? pack.cards[bare(hero)]?.power) ?? null;
}
const said = (hero, pack) => powerOf(hero, pack)?.text ?? "";

/** Turns this hero does nothing in. */
export const skips = (hero, pack) => { const m = /^Skip your first (two )?turns?\b/i.exec(said(hero, pack)); return m ? (m[1] ? 2 : 1) : 0; };

/** Turns this hero gets something big, from its own text. */
export function spikes(hero, pack, last = 16) {
  const t = said(hero, pack);
  let m;
  if ((m = /(?:On|Unlocks on|unlocks on) Turn (\d+)/.exec(t))) return [+m[1]];
  if ((m = /[Ee]very (\d+) turns/.exec(t))) return Array.from({ length: Math.floor(last / m[1]) }, (_, i) => (i + 1) * +m[1]);
  const s = skips(hero, pack);
  return s ? [s + 1] : [];
}
/** Gold a minion costs this hero. */
export const minionCost = (hero, pack) => +(/^Minions (?:and Refreshes )?cost \(?(\d)\)?/.exec(said(hero, pack))?.[1] ?? 3);

const mod = (s, f) => ({ ...s, minions: s.minions.map(f) });
const top = (s, k) => [...s.minions].sort((a, b) => b[k] - a[k])[0];
/** Start-of-fight powers whose text leaves nothing open. [pattern, what it does to its own side, to the other side] */
const START = [
  [/^Start of Combat: Your left- and right-most minions gain \+2\/\+1/, (s) => mod(s, (m, i, l) => (i === 0 || i === l.length - 1 ? { ...m, atk: m.atk + 2, hp: m.hp + 1 } : m))],
  [/^Start of Combat: Give ALL minions \+2 Attack/, (s) => mod(s, (m) => ({ ...m, atk: m.atk + 2 })), (s) => mod(s, (m) => ({ ...m, atk: m.atk + 2 }))],
  [/^Once you have space each combat, summon a copy of your highest-(Attack|Health) minion/, (s, m) => { const x = top(s, m[1] === "Attack" ? "atk" : "hp"); return x && s.minions.length < 7 ? { ...s, minions: [...s.minions, { ...x, id: undefined }] } : s; }],
];
/** Both sides as they stand once the hero powers have gone off. `open` = a board that never carried its hero's power (a typical one). */
export function begin(sides, turn, pack, open) {
  let out = sides;
  sides.forEach((side, i) => {
    const p = powerOf(side.hero, pack);
    if (!p || side.ghost || !side.minions.length) return;
    const from = /Unlocks on Turn (\d+)/.exec(p.text ?? "");
    if (from && turn < +from[1]) return;
    for (const [re, own, other] of START) { const m = re.exec(p.text ?? ""); if (m) out = out.map((s, k) => (k === i ? own(s, m) : other ? other(s) : s)); }
    if (i === 1 && open && pack.fx[p.id]?.fx) out = out.map((s, k) => (k === 1 ? { ...s, extras: [...(s.extras ?? []), { card: p.id }] } : s));
  });
  return out;
}

export const size = (s) => s.minions.reduce((t, m) => t + m.atk + m.hp, 0);
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;

/**
 * How each hero's boards compare with a normal board of that turn, from the fights this PC has seen: [match, hero, turn, log of the ratio].
 * On the owner's nine recorded matches this made guesses worse: far too few games per hero. So a hero counts only after three
 * matches, is pulled hard towards "normal", and the whole book stays shut until, tested on matches left out, it beats not using it.
 */
export class Book {
  constructor(rows = []) { this.rows = Array.isArray(rows) ? rows.filter((r) => Array.isArray(r) && r.length === 4 && Number.isFinite(r[3])) : []; }
  add(match, hero, turn, power, normal) {
    hero = bare(hero);
    if (!match || !hero || !(power > 0) || !(normal > 0) || this.rows.some((r) => r[0] === match && r[1] === hero && r[2] === turn)) return false;
    this.rows.push([match, hero, turn, Math.round(Math.log(power / normal) * 1000) / 1000]);
    if (this.rows.length > 6000) this.rows.splice(0, this.rows.length - 6000);
    this.open = undefined;
    return true;
  }
  guess(hero, rows) {
    const by = new Map();
    for (const [g, h, , y] of rows) if (h === hero) (by.get(g) ?? by.set(g, []).get(g)).push(y);
    return by.size < 3 ? 0 : [...by.values()].reduce((t, l) => t + mean(l), 0) / (by.size + 10);
  }
  /** Does knowing the hero help on matches it was not told about? */
  proven() {
    if (this.open !== undefined) return this.open;
    let plain = 0, told = 0, n = 0;
    for (const g of new Set(this.rows.map((r) => r[0]))) {
      const rest = this.rows.filter((r) => r[0] !== g), all = rest.length ? mean(rest.map((r) => r[3])) : 0, known = new Map();
      for (const [, h, , y] of this.rows.filter((r) => r[0] === g)) {
        if (!known.has(h)) known.set(h, this.guess(h, rest));
        if (!known.get(h)) continue;
        plain += Math.min(Math.abs(y), Math.abs(y - all)); told += Math.abs(y - known.get(h)); n++;
      }
    }
    return (this.open = n >= 100 && told < plain * 0.98);
  }
  /** What to multiply a normal board by for this hero. 1 until the book has earned a say. */
  factor(hero) { return this.proven() ? Math.min(2, Math.max(0.5, Math.exp(this.guess(bare(hero), this.rows)))) : 1; }
}
