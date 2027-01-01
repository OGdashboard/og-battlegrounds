import assert from "node:assert/strict"; import test from "node:test"; import { spot } from "../src/app/spot.js";
// Middles of the eight portraits, measured on a real 3840x2400 screenshot, as shares of its height.
const Y = [0.195, 0.28, 0.368, 0.445, 0.547, 0.635, 0.725, 0.813], X = -0.619;
for (const [name, r] of Object.entries({ "1080p": [0, 0, 1920, 1080], "16:10": [0, 0, 3840, 2400], ultrawide: [0, 0, 3440, 1440], "4:3": [0, 0, 1024, 768], "second screen": [-2560, 200, 2560, 1440] }))
  test(`leaderboard: every portrait is found, ${name}`, () => { const [x, y, width, height] = r, b = { x, y, width, height }; assert.deepEqual(Y.map((h) => spot({ x: x + width / 2 + X * height, y: y + h * height }, b)), [1, 2, 3, 4, 5, 6, 7, 8]); });
test("leaderboard: nowhere else", () => { const b = { x: 0, y: 0, width: 1920, height: 1080 }; for (const [x, y] of [[960, 540], [290, 100], [290, 1000], [100, 540], [450, 540]]) assert.equal(spot({ x, y }, b), null); });
