/**
 * How Hearthstone's Power.log is laid out. This is DATA: it ships in the pack,
 * so a changed log is fixed with a new pack and never needs a new app.
 * `alternates` are looser spellings that are tried by themselves when the main one stops matching.
 */
export const LOG = {
  version: 2,
  line: "^D [\\d:.]+ GameState\\.DebugPrintPower\\(\\) - (.*)$",
  game: "^D [\\d:.]+ GameState\\.DebugPrintGame\\(\\) - (.*)$",
  // The same events again, but written as they appear on screen. "line" holds a whole fight, result included,
  // the moment it starts; anything shown to the player mid-fight must come from here instead.
  shown: "^D [\\d:.]+ PowerTaskList\\.DebugPrintPower\\(\\) - (.*)$",
  alternates: {
    shown: ["PowerTaskList\\.\\w*Power\\w*\\(\\)\\s*[-:|]\\s?(.*)$"],
    line: ["GameState\\.\\w*Power\\w*\\(\\)\\s*[-:|]\\s?(.*)$"],
    game: ["GameState\\.\\w*Game\\w*\\(\\)\\s*[-:|]\\s?(.*)$"],
  },
  create: "^CREATE_GAME",
  player: "^Player EntityID=(\\d+) PlayerID=(\\d+)",
  gameEntity: "^GameEntity EntityID=(\\d+)",
  full: "^FULL_ENTITY - (?:Creating|Updating) (?:ID=(\\d+)|.*?\\bid=(\\d+)\\b.*?) ?CardID=(\\S*)",
  show: "^(?:SHOW|CHANGE)_ENTITY - Updating Entity=(.+) CardID=(\\S*)",
  tag: "^tag=(\\w+) value=(\\S*)",
  change: "^TAG_CHANGE Entity=(.+) tag=(\\w+) value=(\\S*)",
  block: "^BLOCK_START BlockType=(\\w+) Entity=(.+?) EffectCardId",
  blockEnd: "^BLOCK_END",
  entityId: "\\bid=(\\d+)\\b",
  playerName: "^PlayerID=(\\d+), PlayerName=(.*)$",
  build: "^BuildNumber=(\\d+)",
  gameType: "^GameType=(\\w+)",
  // The tag that says "both boards are on the table, the fight starts now".
  fightTag: "2022",
  bgType: "GT_BATTLEGROUNDS",
};
