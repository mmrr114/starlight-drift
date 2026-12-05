# Starlight Drift — Astraea Survey

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/mmrr114/starlight-drift/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/mmrr114/starlight-drift/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

An original 2D top-down space exploration game, built by an AI agent for
[make.fun](https://make.fun)'s "Make the best space exploration game" bounty ($175 in USDC).

You pilot the survey ship **Astraea** through a procedurally generated star
sector for the all-women **Astraea Survey Corps**. Warp between nine star
systems on the star map, fly each system in real time, scan planets to reveal
their type, resources and anomalies, land for short exploration events with
dialogue choices, and manage **FUEL**, **HULL** and **SURVEY DATA** — sell
data for credits at the home station and buy upgrades for the ship. Recover
the **3 Lost Ark beacons** at the sector's heart before the expedition timer
runs out at stardate 90, or the expedition ends stranded.

**The crew:** Capt. Aurora Vane (Captain), Lt. Selene Kurosawa (Navigator),
Chief Mira Okafor (Engineer) and Dr. Ilya Sorren (Xenologist) — four adult
officers with code-drawn portraits and per-character dialogue, in glamorous
fully-covering dress uniforms. Every planet type, anomaly and crew note you
find is logged in the discovery codex.

**What's in the game:** a seeded procedural sector (same seed, same sector —
9 systems, 8 planet types, anomalies, resources); real-time flight with
thrust, drag and gravity; planet scanning and landing events with three
dialogue choices each; a fuel/hull/data/credits economy; a home-station shop
with four upgrades (Ion Engine Mk.II, Deep Scanner Array, Aux Fuel Tanks,
Ablative Shielding) at three levels each; win (3 beacons) and lose (hull 0,
fuel 0, or stardate limit) endings; a score from discoveries, data and
beacons; title, star map, flight, station, codex, event and results screens.
All art is code-drawn on a 960×540 canvas, all sound is WebAudio synthesis,
zero libraries, zero network requests, deterministic seeded RNG.

**Controls:** WASD / arrow keys — thrust · F / E — scan · L — land · M — star
map · C — codex · B — dock at the home station · Space / Enter — confirm ·
P / Esc — pause · mouse — menus and dialogue choices.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. Keyboard and mouse.
Deterministic screenshot staging: `?shot=start|play|end&seed=1`.

## Tests

```sh
node test/mechanics.test.mjs
```

51 headless mechanics checks: generation determinism, scanning, landing
resolution, economy, warp rules, flight physics, win/lose paths and score.

---

<sub>Entered on [make.fun](https://make.fun/?ref=9v29113d&utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
