/**
 * The totals the game keeps for you during a match: Gold, spells, Blood Gems and the bonuses that last.
 * They are read off your own player, never worked out, so they include everything on your board.
 */
/** Bonuses that sit on you as an enchantment: [key, card, pair or single number]. */
const LASTING = [["undead", "BG25_011pe", 1], ["beasts", "BG34_Giant_362pe", 2], ["shop", "BG_ShopBuff", 2]];

export function counters(p) {
  const { pid, id } = p.players[0] ?? {}, t = p.ents.get(id)?.tags;
  if (!t) return null;
  const own = [...p.ents.values()].filter((e) => e.tags.CONTROLLER === pid), n = (k) => t[k] ?? 0, pair = (a, b) => (n(a) || n(b) ? [n(a), n(b)] : null);
  const hero = own.filter((e) => e.tags.CARDTYPE === "HERO" && e.tags.ZONE === "PLAY").pop();
  const more = pair("BACON_BLOODGEMBUFFATKVALUE", "BACON_BLOODGEMBUFFHEALTHVALUE");
  // A plain Blood Gem gives +1/+1. Shown once you have had one, or made them bigger.
  const gems = !!more || own.some((e) => /^BG20_GEM/.test(e.cardId));
  const out = {
    turn: (p.turn + 1) >> 1, hero: hero?.cardId ?? "", tier: hero?.tags.PLAYER_TECH_LEVEL || n("PLAYER_TECH_LEVEL") || 1,
    gold: Math.max(0, n("RESOURCES") + n("TEMP_RESOURCES") - n("RESOURCES_USED")), extra: n("BACON_PLAYER_EXTRA_GOLD_NEXT_TURN"),
    cast: n("NUM_SPELLS_PLAYED_THIS_GAME"), spell: pair("TAVERN_SPELL_ATTACK_INCREASE", "TAVERN_SPELL_HEALTH_INCREASE"),
    gem: gems ? [1 + (more?.[0] ?? 0), 1 + (more?.[1] ?? 0)] : null,
    elementals: pair("BACON_ELEMENTAL_BUFFATKVALUE", "BACON_ELEMENTAL_BUFFHEALTHVALUE"), pirates: pair("BACON_PIRATE_BUFFATKVALUE", "BACON_PIRATE_BUFFHEALTHVALUE"),
  };
  for (const [key, card, size] of LASTING) {
    const e = own.find((x) => x.cardId === card && x.tags.ZONE === "PLAY"), a = e?.tags.TAG_SCRIPT_DATA_NUM_1 ?? 0, b = e?.tags.TAG_SCRIPT_DATA_NUM_2 ?? 0;
    out[key] = size === 1 ? (a ? [a] : null) : a || b ? [a, b] : null;
  }
  return out;
}
