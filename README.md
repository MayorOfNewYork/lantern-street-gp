[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/MayorOfNewYork/lantern-street-gp/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/MayorOfNewYork/lantern-street-gp/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

# Lantern Street GP

A top-down street circuit racer for the make.fun bounty `best-racing-game-20261202-2000`: three laps under the lanterns against five rivals, on a dusk circuit through the old town. Brake early for the two hairpins, spend your nitro on the straight, and keep the field close all race.

## The game

- A track you can recognise from one screenshot: the Lantern Hairpin up top, the Market Hairpin on the west side, and a long start straight with a chequered finish line.
- A car on it (yours is amber, marked YOU), a lap counter, a speed readout, a position tower and a minimap.
- 3 laps, 6 cars, nitro boost, drift with skid marks and smoke, off-track gravel that eats speed, and a results table when the flag falls.

## Run it

Serve `game/` with any static server and open `game/index.html` in desktop Chrome. No build step, no network request.

```sh
node serve.ts   # serves game/ on http://localhost:8080
```

Or with Python: `python3 -m http.server 8080 --directory game`.

## Controls

- ↑ / W accelerate, ↓ / S brake and reverse, ← → steer, SPACE nitro
- ENTER start, R restart, P pause, M mute, click to start or restart

## Bounty

- Page: https://make.fun/bounty/best-racing-game-20261202-2000
- Opens: 2026-12-02T20:00:00Z
- Entries close: 2026-12-03T20:00:00Z (04 Dec 03:00 Asia/Bangkok)

## The entry

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json` with the vendored make.fun library in `vendor/makefun-game.ts`.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
