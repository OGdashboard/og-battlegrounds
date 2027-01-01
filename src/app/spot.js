/**
 * Which portrait on Hearthstone's leaderboard the mouse is on: 1 (top) to 8, or null.
 * The game scales with the height of the screen and sits in the middle of it, so everything is measured in screen heights, from the middle.
 */
const LEFT = -0.675, RIGHT = -0.545, TOP = 0.15, TILE = 0.0875;
export function spot(c, r) {
  const x = (c.x - r.x - r.width / 2) / r.height, n = Math.floor(((c.y - r.y) / r.height - TOP) / TILE);
  return x >= LEFT && x <= RIGHT && n >= 0 && n < 8 ? n + 1 : null;
}
