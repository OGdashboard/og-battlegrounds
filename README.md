# OG Battlegrounds

A free, self-updating Hearthstone Battlegrounds helper by Original Gamers LLC. It reads the log Hearthstone writes, plays the fight out thousands of times, and shows your odds. Not made or endorsed by Blizzard Entertainment. Card data: HearthSim (hsdata, HearthstoneJSON).

## How it stays current
| Piece | Where |
|---|---|
| Card data, effects, log patterns, guides | Signed packs in `live/site`, served by GitHub Pages |
| New patches | `.github/workflows/watch.yml`, hourly |
| App versions | `.github/workflows/release.yml`, then 5%, 25%, 100% by the hourly job |
| AI-written effects | `.github/workflows/effects.yml`, off while `aiMonthlyCapUSD` in `ops.json` is 0 |
| Proof on Windows | `test/windows.mjs`, run before every release: install, a match, an update, a tampered update, a rollback, a version that won't start |
| Kill switch | Actions tab, Patch watcher, Disable workflow. Players keep the last good data |

## What the player sees
| When | What | Based on |
|---|---|---|
| Shopping | "Next fight" forecast | Your board now, against their last seen board grown for the turns since, mixed with real boards of that turn |
| A few seconds before the first swing | "This fight" odds | Both real boards |
| After every swing | "Live" odds | What is on screen. The log already holds the result by then; the app never reads it early, and a test proves it |

**Power** is attack plus health of a whole board, yours against theirs (`~` = a guess). **Deal** and **Take** are the damage if you win or lose: eight in ten such fights fall in that range.

**Gold line** (`src/sim/coach.js`): what to do with this turn's Gold, then what is still unspent. The rules are those of the site's Progression page (`src/sim/plan.js`, made from the site's `plan.ts`). Gold, upgrade price and shop are read from the log.

**Heroes** (`src/sim/heroes.js`): turns a hero skips and fixed start-of-fight powers are played out, and the strip warns a turn before a hero gets its big thing. How strong a hero is beyond that is learned from the fights on this PC (`heroes.json`, never sent). It stays out of the odds until, tested on matches left out, it makes them better: with nine matches it made them worse.

Point at the strip for every opponent's tavern tier, health and last board you saw.

Each shows win, tie and lose, plus the chance you kill them and the chance you die (tavern tier + tiers left standing, against health + armor, with the early-game damage limit).

## On the player's PC
| Situation | What the app does |
|---|---|
| First start | Finds Hearthstone, switches on its log, lifts the 10 MB limit on that log (`client.config`), says if the game needs one restart |
| Duos | Shows no odds. Two-player fights are not worked out |
| The game was patched and the new card data is not out yet | Every fight is an estimate |
| A version that dies twice within a minute of starting | The next start runs only the updater, which goes back to the last good version |
| An update that can't be installed | Tried twice, then left alone for a week |
| Error counts | Off until ticked. Then a version number and yes/no answers, at most once a day |

## Builds
Every top 4 finish is kept on the player's PC as a short record: board per turn, cards played, place (`src/builds`). The Builds window groups them by tribe and shows early cards, final cards, tavern timing and the turn the board took off. Matches already in Hearthstone's log folder are read once. Players who say yes send their records to the website; the hourly job checks them, once a day, and publishes them signed as `live/site/builds.json`. `builds/seed.json` ships with the app.

## The hourly clock
GitHub's timer (`schedule`) can be hours late on a new repository, or stay silent. So every Patch watcher run leaves one job waiting in the `hourly` environment, and that job starts the next run. This needs one setting, once: Settings, Environments, hourly, Wait timer 60, Save. Without it only GitHub's timer runs. If both stop, ogdashboard.com notices from outside and mails the owner.

## Game log
Every match, won or lost, goes in `games.json` on the player's PC: place, hero, final board, fights won, lost and tied. Games less than three hours apart are one session. Matches still in Hearthstone's own logs are added too. The log is never sent anywhere.

## Trust
An effect counts as confirmed only after it matched at least 3 moments in recorded real fights, with no contradiction. Until then the fight says "Estimate" and names the card. More recorded games (`replays/`) mean fewer estimates.

## Releasing the app
Actions tab, App release, Run workflow. It proves the app on Windows first and starts at 5% of players. If the version on the download button has a fault, run Patch watcher with its box ticked: new downloads then get the newest version right away, and people who have the app still get it in steps.

`npm test` runs the tests. `npm run drills -- <old CardDefs> <new CardDefs> <Power.log>` runs the failure drills.
