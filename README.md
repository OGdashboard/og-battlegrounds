# OG Battlegrounds

A free, self-updating Hearthstone Battlegrounds helper by Original Gamers LLC. It reads the log Hearthstone writes, plays the fight out thousands of times, and shows your odds. Not made or endorsed by Blizzard Entertainment. Card data: HearthSim (hsdata, HearthstoneJSON).

## How it stays current
| Piece | Where |
|---|---|
| Card data, effects, log patterns, guides | Signed packs in `live/site`, served by GitHub Pages |
| New patches | `.github/workflows/watch.yml`, hourly |
| App versions | `.github/workflows/release.yml` tests one, sends it to the owner's PC and then starts `.github/workflows/everyone.yml`, which sends it to everyone |
| AI-written effects | `.github/workflows/effects.yml`, off while `aiMonthlyCapUSD` in `ops.json` is 0 |
| Proof on Windows | `test/windows.mjs`, run before every release: install, a match, an update, a tampered update, a rollback, a version that won't start |
| Kill switch | Actions tab, Patch watcher, Disable workflow. Players keep the last good data |

## What the player sees
| When | What | Based on |
|---|---|---|
| Choosing a hero | A tip for each hero, your own average, and everyone's average place once there are 20 shared games | The website's hero tips; matches players shared |
| Shopping | "Next fight" forecast | Your board now, against their last seen board grown for the turns since, mixed with real boards of that turn |
| A few seconds before the first swing | "This fight" odds | Both real boards |
| After every swing | "Live" odds | What is on screen. The log already holds the result by then; the app never reads it early, and a test proves it |

**Power** is attack plus health of a whole board, yours against theirs (`~` = a guess). **Deal** and **Take** are the damage if you win or lose: eight in ten such fights fall in that range.

**Gold line** (`src/sim/coach.js`): what to do with this turn's Gold, then what is still unspent. The rules are those of the site's Progression page (`src/sim/plan.js`, made from the site's `plan.ts`). Gold, upgrade price and shop are read from the log.

**Heroes** (`src/sim/heroes.js`): turns a hero skips and fixed start-of-fight powers are played out, and the strip warns a turn before a hero gets its big thing. How strong a hero is beyond that is learned from the fights on this PC (`heroes.json`, never sent). It stays out of the odds until, tested on matches left out, it makes them better: with nine matches it made them worse.

In the tavern the strip also shows the board your next opponent had the last time you fought, with card pictures from `art.hearthstonejson.com`.

Boards are drawn as they stood (`src/app/ui/minion.js`): left to right, golden or not, with Taunt, Divine Shield, Reborn, Venomous and the other keywords each minion had, and its stats, green when above the printed ones. Boards kept before keywords were (`src/builds/look.js`) show the printed ones.

The side panel (`src/log/counters.js`, `src/app/side.js`) shows the turn, your hero with your own average and a button to its tips on the website, your totals (Blood Gems, tavern spells, spells cast, Gold next turn and lasting bonuses), the five tribes, and this session. The totals are the game's own, read off your player, and only in the tavern. Clicks go through to the game, except on the button.

Point at an opponent on the game's own leaderboard (`src/app/spot.js`) and the strip shows that one's last board, in the tavern and in fights. Solo only, and with the game filling the screen.

Point at the strip for every opponent's tavern tier, health and the board they had the last time you fought them.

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

## Comps
The tier list (`guides/comps.json`) comes with the card data, so a new list reaches players without an app update. `src/builds/guide.js` works out each tier and which comp your cards lean to.

| Question | Answer |
|---|---|
| Where does a tier come from? | Our own sum, nobody's opinion: 75% where that type finishes this season, 25% how easy the comp is to start with today's cards |
| Why D? | Weak, or no results to judge it by yet |
| Whose results? | [hsbg.cards](https://hsbg.cards) (HS BG Cards), 11,062 season 15 matches, credited in the window. Its terms welcome community projects. Firestone's are not used: its author has said no to that (Zero-to-Heroes/firestone, issue 1969) |
| And your own? | The window shows your average with each comp, from your game log |
| When does it say Commit? | When every card that opens the comp is on your board or in your hand |
| And after a patch? | A card that left the tavern drops out by itself. Ratings don't change by themselves: update `guides/comps.json`, with its `at` and `build` |

In the tavern the side panel shows the three best directions, and the strip the first one. "Buy" means Bob has it now. Follow a comp in the Comps window to pin it.

## Builds
Every top 4 finish is kept on the player's PC as a short record: board per turn, cards played, place (`src/builds`). The Builds window groups them by tribe and shows early cards, final cards, tavern timing and the turn the board took off. Matches already in Hearthstone's log folder are read once. Players who say yes send their records to the website; the hourly job checks them, once a day, and publishes them signed as `live/site/builds.json`. `builds/seed.json` ships with the app.

## Best time to buy
Every purchase is read from the log with its turn (`src/builds/buys.js`). The window ranks minions and spells in separate lists, each card by turn: average place, how many games bought it then, and its best turn. A card is ranked from 30 games on (5 in "My games").

| Question | Answer |
|---|---|
| Why not just the best average place? | Only players doing well reach the late turns, so late buys always look good. "Best turn" compares with everyone who got to that turn |
| What is shared? | Cards, turns and place, won or lost. On by default: the app says so in its window first, and nothing is sent before that. One click turns it off. The website only adds them up; the hourly job publishes the totals of the last 5 weeks once a day, signed, as `live/site/buys.json` |

## The hourly clock
GitHub's timer (`schedule`) can be hours late on a new repository, or stay silent. So every Patch watcher run leaves one job waiting in the `hourly` environment, and that job starts the next run. This needs one setting, once: Settings, Environments, hourly, Wait timer 60, Save. Without it only GitHub's timer runs. If both stop, ogdashboard.com notices from outside and mails the owner.

## Game log
Every match, won or lost, goes in `games.json` on the player's PC: place, hero, final board, fights won, lost and tied, and every opponent's hero and board from the last time you fought them (no names). During a match its window shows those boards live. Games less than three hours apart are one session. Matches still in Hearthstone's own logs are added too. The log itself is never sent anywhere.

## Hero strategy
The side panel shows the website's strategy for your hero: this turn's step, how to use the power, and the three best cards you can find now ("Buy" means Bob has it). Before turns 6 and 9 it names the best Timewarps. `guides/heroes.json` comes with the card data. After the website's hero guides change: `node src/ops/site-guides.js <site folder>`. A hero whose power a patch changed shows nothing until its guide is written again.

## Hero averages
One match gives a place for all eight heroes. On by default: the app says so in its window first, and nothing is sent before that. One click turns it off, and whoever shares no buys shares no hero results. Sent are those eight heroes in order: no names, no boards, not which hero was theirs (`src/builds/heroes.js`). The website adds up the last 90 days, the hourly job checks that once a day and publishes it signed as `live/site/heroes.json`. An average shows from 20 games.

## When something goes wrong in a match
One bad log line costs that line. An error in the running app is written to `boot.json` and the match goes on; the app starts again only when errors won't stop (20 in a minute). Crashes of the graphics process are survived, and after three the next start draws without the graphics card. Other Hearthstone modes are left alone. `test/steady.test.js` holds all of these.

## Trust
An effect counts as confirmed only after it matched at least 3 moments in recorded real fights, with no contradiction. Until then the fight says "Estimate" and names the card. More recorded games (`replays/`) mean fewer estimates.

## Releasing the app
Actions tab, App release, Run workflow. It proves the app on Windows first, then sends it to the owner's PC and, when every step passed, to everyone.

Send to everyone can also be run by hand. Every player gets it at their app's next check (when it starts and every 3 hours, never during a match), and so do new downloads. If it crashes for people, the hourly job pulls it back.

The owner's PC is listed in `ops.json` under `first`, as a fingerprint of the `install` value in `%APPDATA%\OG Battlegrounds\prefs.json`: `node -e "import('./src/update/release.js').then(r=>console.log(r.mark('<install>')))"`. Add a line for each PC that should go first. An app older than 1.0.7 can't be told apart, so the owner installs 1.0.7 by hand once.

`npm test` runs the tests. `npm run drills -- <old CardDefs> <new CardDefs> <Power.log>` runs the failure drills.
