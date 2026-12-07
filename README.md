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

**v3 — the climax and the crew:** recover the second Lost Ark beacon and
**the Ark Guardian** wakes — an ancient war-construct (or, on other seeds, a
pirate ambush fleet led by a named captain) that must be fought or outflown:
strike its exposed core between patterned volleys, or thread a minefield to
escape. Between discoveries, the six officers share **bond scenes** — short
two-officer dialogue cut-ins at landing sites, at the station and after major
finds, recorded in the codex. Landings now open on a **planet-surface
panorama** in the world's own palette, the Astraea down on alien ground, and
every system flies denser: deeper parallax nebulae, drifting debris, distant
traffic on slow lanes and a busier station approach. Losing the Guardian fight
only sends it dormant — repair at the station and re-engage.

**v4 — the visual spectacle pass:** the sky is alive now — breathing nebulae,
shooting stars and a rare comet crossing the sector. Two systems are visual
set-pieces: **Kestrel**, a supernova remnant of expanding coloured gas shells
and drifting debris arcs, and **Nyx**, a black hole with a glowing accretion
disk, a bent-starlight ring and infalling particles — both named on the star
map and in the codex, with the same rules as everywhere else. Planets put on
a show of their own: lava worlds pulse with glowing cracks and rising embers,
ice worlds shimmer with aurora curtains, ocean worlds carry a travelling
sun-glint, crystalline worlds catch the light in faceted gems, and ringed
giants wear grand multi-band rings with their shadow on the disc. The Astraea
flies a richer layered engine trail, warps in through a light bloom, scans
with a rainbow-edged wave and a firework burst in the planet's own colours,
and the Guardian's volleys now burn with glow trails around a pulsing core.
Landings open on animated panoramas — drifting clouds, aurora, ember fall or
firefly spores, by world. The title screen glides the Astraea across a
drifting nebula past six rim-lit, gently bobbing officers; gold trim runs
through every panel, banners sweep with light, and screen changes wipe
through star-streaks. The play screenshot is the Nyx black hole; the Guardian
climax still stages under `?shot=climax`.

**Signature gameplay:** skim a star to charge a **gravity slingshot** and ride
the burst out for bonus survey data; dive **ion storms** for the rich caches
hidden in their calm cores; board rare **derelict ships** for salvage, hazards
or rescued survivors; and fire each officer's **crew ability** on a cooldown
(keys 1–6) — Inspire, Star Chart, Patch, Decipher, Starlight Accord and
Signal Boost.

**The crew:** Capt. Aurora Vane (Captain), Lt. Selene Kurosawa (Navigator),
Chief Mira Okafor (Engineer), Dr. Ilya Sorren (Xenologist), Amb. Lyra
Veylara (Alien Liaison) and Lt. Momo Tachibana (Communications) — six adult
officers with sculpted code-drawn bust portraits and per-character dialogue,
in glamorous fully-covering dress uniforms. Every planet type, anomaly and
crew note you find is logged in the discovery codex.

**What's in the game:** a seeded procedural sector (same seed, same sector —
9 systems, 8 planet types, anomalies, resources, ion storms, derelict ships);
real-time flight with thrust, drag, gravity and slingshot assists; planet
scanning and landing events with three dialogue choices each, opening on a
planet-surface panorama; a fuel/hull/data/credits economy; a home-station shop
with four upgrades (Ion Engine Mk.II, Deep Scanner Array, Aux Fuel Tanks,
Ablative Shielding) at three levels each; six crew abilities on cooldowns;
the Ark Guardian climax after the second beacon (fight or evade, retry after
repair) and ten crew bond scenes between the officers; win (3 beacons) and
lose (hull 0, fuel 0, or stardate limit) endings; a score from discoveries,
data, beacons, assists, storm caches, derelicts, the Guardian encounter and
forged bonds; title, star map, flight, station, codex, event and results
screens. All art is code-drawn on a 960×540 canvas, all
sound is WebAudio synthesis, zero libraries, zero network requests,
deterministic seeded RNG.

**Controls:** WASD / arrow keys — thrust · F / E — scan · L — land · X —
board a derelict · 1–6 — crew abilities · M — star map · C — codex · B — dock
at the home station · Space / Enter — confirm · P / Esc — pause · mouse —
menus and dialogue choices.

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

88 headless mechanics checks: generation determinism, scanning, landing
resolution, economy, warp rules, flight physics, slingshot assists, ion
storms, derelict boarding, all six crew abilities, shot staging, win/lose
paths and score — plus the v3 checks: the Ark Guardian encounter (fight,
evade, dormant-and-retry, determinism), all ten crew bond scenes, the
planet-surface landing moment and the Guardian/bond score lines (125 checks
in total).

---

<sub>Entered on [make.fun](https://make.fun/?ref=9v29113d&utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
