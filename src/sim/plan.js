// The rules of ogdashboard.com/battlegrounds/progression, made from lib/battlegrounds/plan.ts in the ogdashboard repository. Change them there first.
export const LAST = 10;
export const goldAt = (turn) => Math.min(10, turn + 2);
/** The most damage a lost fight can do. */
export const capAt = (turn) => (turn < 4 ? 5 : turn < 8 ? 10 : 15);
/** The tier to be on when the turn ends. */
const pace = (turn) => Math.min(6, 1 + Math.floor(turn / 2));
/** Every answer spends all of the turn's Gold: it doesn't carry over. */
export function decide({ turn, tier, price, gold = goldAt(turn), minion = 3 }, base) {
    const step = (when, ups, o = {}) => {
        const cost = ups === 0 || price === null ? 0 : price + (ups === 2 ? base[tier] : 0);
        let left = gold - cost, sell = 0;
        // Looking for one card: two minions' worth to buy, the rest to find it.
        if (when === "need" && left > 2 * minion)
            return { when, to: tier, sell, buy: 2, roll: 0, cost, dig: left - 2 * minion };
        if (left < 0 || o.sell) {
            left++;
            sell = 1;
        }
        // Upgrading on turn 3 or 4, one Gold short of a minion: the first minion you bought pays for a better one.
        else if (left % minion === minion - 1 && ups > 0 && (turn === 3 || turn === 4)) {
            left++;
            sell = 1;
        }
        return { when, to: tier + ups, sell, buy: Math.floor(left / minion), roll: left % minion, cost };
    };
    if (price === null)
        return [step("always", 0)];
    if (turn === 1)
        return [step("token", 0), step("else", 0)];
    if (price > gold + 1)
        return [step("always", 0)];
    if (turn === 2)
        return [step("pair", 0), step("else", 1)];
    if (turn === 3)
        return tier === 1 ? [step("pairs", 0, { sell: true }), step("else", 1)] : [step("two", 0, { sell: true }), step("none", 1), step("else", 0)];
    if (turn === 4 && tier === 1)
        return [step("pairs", 0), step("else", 1)];
    // Up on turn 2: six Gold is two minions, and turn 5 pays for the upgrade and a third. Up on turn 3 (Jeef): six Gold is the upgrade.
    if (turn === 4 && tier === 2)
        return price < gold ? [step("none", 1), step("else", 0)] : [step("weak", 0), step("else", 1)];
    if (turn === 4)
        return [step("none", 1), step("else", 0)];
    // From tier 4 the turn no longer decides, the board does. The first turn on a tier is for buying from it; after that:
    // health first, then what is still missing on this tier, and only a steady board goes up.
    if (tier >= 4)
        return price === base[tier - 1] - 1 ? [step("triple", 1), step("fresh", 0)] : [step("weak", 0), step("triple", 1), step("need", 0), step("shaky", 0), step("steady", 1)];
    const twice = tier <= pace(turn) - 2 && price + base[tier] <= gold + 1;
    if (twice)
        return [...(turn === 5 && tier === 1 ? [step("pairs", 0)] : []), step("weak", price <= gold - minion ? 1 : 0), step("else", 2)];
    // The upgrade costs no minion, or still leaves two: take it.
    if (gold - price >= 2 * minion || price <= gold && Math.floor((gold - price) / minion) === Math.floor(gold / minion))
        return [step("always", 1)];
    const start = [step("weak", 0), step("triple", 1)];
    // Jeef goes on to tier 4 with all of turn 5's Gold.
    if (turn === 5 && tier === 3 && price === gold)
        return [...start, step("else", 1)];
    // Standard on turn 6: a good shop is worth one more turn on tier 3.
    if (turn === 6 && tier === 3 && price === gold - 1)
        return [...start, step("two", 0), step("else", 1)];
    return tier < pace(turn) ? [...start, step("else", 1)] : [...start, step("none", 1), step("else", 0)];
}
/** Where a choice leaves you at the start of the next turn. */
export function next(s, to, base) {
    const turn = Math.min(LAST, s.turn + 1);
    return { turn, tier: to, price: to > 5 ? null : Math.max(0, (to === s.tier ? s.price : base[to - 1]) - 1) };
}
/** Every tier and price you can start a turn with, selling at most one minion a turn. The last entry stands for turn 10 and later. */
export function spots(base) {
    const out = {};
    let now = [{ turn: 1, tier: 1, price: base[0] }];
    const note = (l) => l.forEach(({ turn, tier, price }) => { const p = ((out[turn] ??= {})[tier] ??= []); if (price !== null && !p.includes(price))
        p.push(price); });
    for (let turn = 1; turn < 24; turn++) {
        note(now);
        const seen = new Map();
        for (const s of now) {
            const add = (to) => { const n = next(s, to, base); seen.set(`${n.tier}/${n.price}`, n); };
            add(s.tier);
            if (s.price === null || s.price > goldAt(s.turn) + 1)
                continue;
            add(s.tier + 1);
            if (s.tier < 5 && s.price + base[s.tier] <= goldAt(s.turn) + 1)
                add(s.tier + 2);
        }
        now = Array.from(seen.values());
    }
    for (const t of Object.values(out))
        for (const p of Object.values(t))
            p.sort((a, b) => a - b);
    return out;
}
/** The tier you start a turn on in the Standard opening. */
export const onPace = (turn) => [1, 1, 2, 2, 2, 3, 4, 4, 5, 5][turn - 1];
/** The price if you upgraded on pace, or the nearest one that can happen. */
export function usual(turn, tier, base, prices) {
    if (!prices.length)
        return null;
    const want = tier === 1 ? base[0] - (turn - 1) : base[tier - 1] - (turn - [2, 5, 6, 8, 10][tier - 2]);
    return prices.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
}
/** The known openings, played out with the rules above: what sets each off, and the tier at the end of turns 1 to 7. They end on tier 4. */
const OPENINGS = [["Standard", {}], ["Slow Standard", { 6: "two" }], ["Jeef", { 2: "pair" }], ["Warrior", { 2: "pair", 3: "pairs", 4: "pairs" }], ["3 on 3", { 3: "none" }], ["4 on 4", { 3: "none", 4: "none" }]];
export const openings = (base) => OPENINGS.map(([name, picks]) => {
    let s = { turn: 1, tier: 1, price: base[0] };
    const tiers = Array.from({ length: 7 }, () => {
        const all = decide(s, base), pick = s.tier > 3 ? { to: s.tier } : all.find((x) => x.when === picks[s.turn]) ?? all[all.length - 1];
        s = next(s, pick.to, base);
        return pick.to;
    });
    return { name, picks: Object.entries(picks).map(([turn, when]) => ({ turn: +turn, when })), tiers };
});
/**
 * The turn after: what its Gold goes on if nothing special happens, and what to do now about Gold that won't fit then.
 * One Gold can be carried by Tavern Coin, two by Careful Investment, each for one of the Gold this turn has to spare.
 * No advice to freeze a spell for it: that costs a fresh shop, and after an upgrade the first look at the new tier.
 */
export function ahead(s, now, base) {
    const spot = next(s, now.to, base), all = decide(spot, base), step = all[all.length - 1], short = step.roll ? 3 - step.roll : 0;
    const carry = now.roll && !step.sell && (short === 1 || (short === 2 && s.tier >= 3)) ? short : 0;
    return { spot, gold: goldAt(spot.turn), step, carry };
}
