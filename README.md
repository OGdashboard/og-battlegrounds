# OG Battlegrounds

A free, self-updating Hearthstone Battlegrounds helper by Original Gamers LLC. It reads the log Hearthstone writes, plays the fight out thousands of times, and shows your odds. Not made or endorsed by Blizzard Entertainment. Card data: HearthSim (hsdata, HearthstoneJSON).

## How it stays current
| Piece | Where |
|---|---|
| Card data, effects, log patterns, guides | Signed packs in `live/site`, served by GitHub Pages |
| New patches | `.github/workflows/watch.yml`, hourly |
| App versions | `.github/workflows/release.yml`, then 5%, 25%, 100% by the hourly job |
| AI-written effects | `.github/workflows/effects.yml`, off while `aiMonthlyCapUSD` in `ops.json` is 0 |
| Kill switch | Actions tab, Patch watcher, Disable workflow. Players keep the last good data |

## What the player sees
| When | What | Based on |
|---|---|---|
| Shopping | "Next fight" forecast | Your board now, against their last seen board grown for the turns since, mixed with real boards of that turn |
| A few seconds before the first swing | "This fight" odds | Both real boards |
| After every swing | "Live" odds | What is on screen. The log already holds the result by then; the app never reads it early, and a test proves it |

Each shows win, tie and lose, plus the chance you kill them and the chance you die (tavern tier + tiers left standing, against health + armor, with the early-game damage limit).

## Trust
An effect counts as confirmed only after it matched at least 3 moments in recorded real fights, with no contradiction. Until then the fight says "Estimate" and names the card. More recorded games (`replays/`) mean fewer estimates.

## First release, once
1. Create the public repo `OGdashboard/og-battlegrounds` and push this folder.
2. `npm run keys`. Put `SIGNING_KEY` in Settings > Environments > `release` (allow only the `main` branch). Store the spare offline. Delete the text file. Commit `src/app/config.json`.
3. Settings > Pages > Source: GitHub Actions. Settings > Actions > allow Actions to create pull requests. Add the label `needs-you`.
4. Set `firstReleaseApproved` to `true` in `ops.json`. Run "Patch watcher", then "App release".

`npm test` runs the tests. `npm run drills -- <old CardDefs> <new CardDefs> <Power.log>` runs the failure drills.
