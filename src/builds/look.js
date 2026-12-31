/** How a minion looked on the board: its keywords as one number, kept next to its stats. */
export const LOOK = { taunt: ["TAUNT"], ds: ["DIVINE_SHIELD"], reborn: ["REBORN"], poison: ["POISONOUS"], venom: ["VENOMOUS"], wf: ["WINDFURY", "MEGA_WINDFURY"], stealth: ["STEALTH"], resilient: ["KEYWORD_RESILIENT"], dr: ["DEATHRATTLE"], rally: ["BACON_RALLY"], trigger: ["TRIGGER_VISUAL"] };
const names = Object.keys(LOOK);
export const lookOf = (m) => names.reduce((n, k, i) => (LOOK[k].some((t) => m[t] > 0) ? n | (1 << i) : n), 0);
/** Back to keywords. A board kept before looks were has only the card to go by: what is printed on it. */
export const keywords = (look, card) => names.filter((k, i) => (Number.isInteger(look) ? look & (1 << i) : card?.kw?.includes(k)));
