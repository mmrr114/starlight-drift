// Headless mechanics test for Starlight Drift. Runs in plain node, no browser, no DOM:
// it imports the same world/sector/shots modules the game uses and exercises generation
// determinism, scanning, landing resolution, economy, win/lose paths and shot staging.
// Run: node test/mechanics.test.mjs   (exit 0 = all green)
import { createRandom } from '../game/src/random.js';
import { generateSector, planetPosition } from '../game/src/sector.js';
import { createGame, SCREEN_EVENT, SCREEN_FLIGHT, SCREEN_RESULTS, SCREEN_TITLE } from '../game/src/world.js';
import { stageShot } from '../game/src/shots.js';
import { ECONOMY, STEP } from '../game/src/config.js';

let passed = 0;
let failed = 0;
function check(name, cond, extra) {
  if (cond) {
    passed += 1;
    console.log(`ok   ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL ${name}${extra ? ` — ${extra}` : ''}`);
  }
}

function flyShipTo(game, x, y) {
  game.state.ship.x = x;
  game.state.ship.y = y;
  game.state.ship.vx = 0;
  game.state.ship.vy = 0;
}

function planetPos(game, planet) {
  return planetPosition(game.currentSystem(), planet, game.state.time);
}

// --- 1. Generation determinism ---------------------------------------------
{
  const a = generateSector(createRandom(1));
  const b = generateSector(createRandom(1));
  check('sector: same seed gives identical sector', JSON.stringify(a) === JSON.stringify(b));
  const c = generateSector(createRandom(2));
  check('sector: different seed gives a different sector', JSON.stringify(a) !== JSON.stringify(c));
  check('sector: 9 systems', a.systems.length === 9);
  check('sector: home system is Solara', a.systems[0].name === 'Solara' && a.systems[0].isHome);
  const beacons = a.systems.flatMap((s) => s.planets.filter((p) => p.beacon));
  check('sector: exactly 3 beacon planets', beacons.length === 3, `found ${beacons.length}`);
  check('sector: beacons only in deep systems', beacons.every((p) => p.system >= 6));
}

// --- 2. Two games from the same seed play identically -----------------------
{
  const g1 = createGame(7);
  const g2 = createGame(7);
  g1.warpTo(3);
  g2.warpTo(3);
  const p1 = g1.currentSystem().planets[0];
  const pos = planetPos(g1, p1);
  flyShipTo(g1, pos.x, pos.y);
  flyShipTo(g2, pos.x, pos.y);
  g1.scanPlanet();
  g2.scanPlanet();
  const snap = (g) => JSON.stringify([g.state.data, g.state.scanned, g.state.codex, g.state.fuel]);
  check('game: same seed, same actions, same state', snap(g1) === snap(g2));
}

// --- 3. Scanning ------------------------------------------------------------
{
  const game = createGame(1);
  flyShipTo(game, 30, 30);
  const before = game.scanPlanet();
  check('scan: refused when no planet in range', before.ok === false);
  game.warpTo(1);
  const planet = game.currentSystem().planets[0];
  const pos = planetPos(game, planet);
  flyShipTo(game, pos.x, pos.y);
  const dataBefore = game.state.data;
  const res = game.scanPlanet();
  check('scan: succeeds in range', res.ok === true, res.message);
  check('scan: data increases by planet value', game.state.data === dataBefore + planet.data);
  check('scan: planet recorded as scanned', game.state.scanned.includes(planet.id));
  check('scan: codex gains the planet entry', game.state.codex.some((e) => e.kind === 'planet'));
  const again = game.scanPlanet();
  check('scan: re-scan refused', again.ok === false);
}

// --- 4. Landing events ------------------------------------------------------
{
  const game = createGame(1);
  game.warpTo(1);
  const planet = game.currentSystem().planets[0];
  const pos = planetPos(game, planet);
  flyShipTo(game, pos.x, pos.y);
  const unscanned = game.landPlanet();
  check('land: refused before scanning', unscanned.ok === false);
  game.scanPlanet();
  const fuelBefore = game.state.fuel;
  const stardateBefore = game.state.stardate;
  const landed = game.landPlanet();
  check('land: succeeds after scan', landed.ok === true, landed.message);
  check('land: costs fuel and a stardate', game.state.fuel === fuelBefore - ECONOMY.landingFuel && game.state.stardate === stardateBefore + ECONOMY.landingStardates);
  check('land: opens an event screen', game.state.screen === SCREEN_EVENT && game.state.event !== null);
  check('land: event has 3 options', game.state.event.options.length === 3);
  const dataBefore = game.state.data;
  const chosen = game.chooseEventOption(0);
  check('land: choosing an option resolves', chosen.ok === true && game.state.event.result !== null);
  check('land: option changed the game state', game.state.data !== dataBefore || game.state.hull < 100 || game.state.credits !== 60);
  game.closeEvent();
  check('land: closing the event opens a queued bond scene', game.state.screen === SCREEN_EVENT && game.state.event !== null && game.state.event.bond === true);
  game.chooseEventOption(0);
  game.closeEvent();
  check('land: closing the bond scene returns to flight', game.state.screen === SCREEN_FLIGHT && game.state.event === null);
  check('land: bond scene recorded', game.state.bonds.length === 1);
}

// --- 5. Economy -------------------------------------------------------------
{
  const game = createGame(1);
  check('economy: selling with no data refused', game.sellData().ok === false);
  game.state.data = 20;
  const creditsBefore = game.state.credits;
  const sold = game.sellData();
  check('economy: sell data pays 3 credits per unit', sold.ok && game.state.credits === creditsBefore + 60 && game.state.data === 0);
  game.state.credits = 50;
  const broke = game.buyUpgrade('engine');
  check('economy: upgrade refused when broke', broke.ok === false);
  game.state.credits = 500;
  const bought = game.buyUpgrade('engine');
  check('economy: upgrade installs and charges', bought.ok && game.state.upgrades.engine === 1 && game.state.credits === 500 - 120);
  const boughtAgain = game.buyUpgrade('engine');
  check('economy: second level costs more', boughtAgain.ok && game.state.credits === 500 - 120 - 192);
  game.state.fuel = 10;
  game.state.credits = 100;
  const refuelled = game.refuel();
  check('economy: refuel tops up fuel and charges', refuelled.ok && game.state.fuel === game.maxFuel() && game.state.credits < 100);
  game.state.hull = 50;
  const repaired = game.repair();
  check('economy: repair restores hull', repaired.ok && game.state.hull === game.maxHull());
  game.state.credits = 0;
  game.state.fuel = 50;
  check('economy: refuel refused when broke', game.refuel().ok === false);
}

// --- 6. Warp rules ----------------------------------------------------------
{
  const game = createGame(1);
  check('warp: same-system warp refused', game.warpTo(0).ok === false);
  game.state.fuel = 5;
  check('warp: warp refused without fuel', game.warpTo(2).ok === false);
  game.state.fuel = 100;
  const fuelBefore = game.state.fuel;
  const stardateBefore = game.state.stardate;
  const res = game.warpTo(2);
  check('warp: succeeds with fuel', res.ok === true);
  check('warp: costs 8 fuel and 4 stardates', game.state.fuel === fuelBefore - 8 && game.state.stardate === stardateBefore + 4);
  check('warp: arrives in the target system', game.state.systemIndex === 2);
  check('warp: flight screen after warp', game.state.screen === SCREEN_FLIGHT);
}

// --- 7. Flight physics ------------------------------------------------------
{
  const game = createGame(1);
  game.state.screen = SCREEN_FLIGHT;
  const x0 = game.state.ship.x;
  const fuel0 = game.state.fuel;
  for (let i = 0; i < 60; i += 1) game.stepFlight(STEP, { up: true, down: false, left: false, right: false });
  check('flight: thrust moves the ship up', game.state.ship.y < x0 - 10 || game.state.ship.y < 90);
  check('flight: thrust burns fuel', game.state.fuel < fuel0);
  const speed = Math.hypot(game.state.ship.vx, game.state.ship.vy);
  check('flight: speed stays capped', speed <= 261, `speed ${speed}`);
  // Drifting with no thrust decays speed.
  const vBefore = Math.hypot(game.state.ship.vx, game.state.ship.vy);
  for (let i = 0; i < 600; i += 1) game.stepFlight(STEP, { up: false, down: false, left: false, right: false });
  const vAfter = Math.hypot(game.state.ship.vx, game.state.ship.vy);
  check('flight: drag slows a drifting ship', vAfter < vBefore);
}

// --- 8. Win path through the real rules (shot staging) ----------------------
{
  const game = createGame(1);
  const start = stageShot('start', game);
  check('shot start: title screen staged', start.screen === SCREEN_TITLE);
  const playGame = createGame(1);
  const play = stageShot('play', playGame);
  check('shot play: flight screen staged', play.screen === SCREEN_FLIGHT);
  check('shot play: autopilot scanned at least one planet', playGame.state.stats.scans >= 1, `scans ${playGame.state.stats.scans}`);
  check('shot play: fuel remains after the staged flight', playGame.state.fuel > 0 && !playGame.state.result);
  const endGame = createGame(1);
  const end = stageShot('end', endGame);
  check('shot end: surface panorama staged on the final beacon', end.screen === SCREEN_EVENT && endGame.state.surface !== null, `screen ${end.screen}`);
  check('shot end: expedition won with 3 beacons', endGame.state.result && endGame.state.result.win && endGame.state.beacons === 3, `beacons ${endGame.state.beacons}`);
  check('shot end: final score is positive', endGame.state.result && endGame.state.result.score.total > 1500, `score ${endGame.state.result && endGame.state.result.score.total}`);
}

// --- 9. Lose paths ----------------------------------------------------------
{
  const gHull = createGame(1);
  gHull.state.hull = 0;
  gHull.checkEnd();
  check('lose: hull 0 ends the expedition', gHull.state.result && !gHull.state.result.win && gHull.state.screen === SCREEN_RESULTS);
  const gFuel = createGame(1);
  gFuel.state.fuel = 0;
  gFuel.checkEnd();
  check('lose: fuel 0 strands the ship', gFuel.state.result && !gFuel.state.result.win);
  const gTime = createGame(1);
  gTime.state.stardate = 90;
  gTime.checkEnd();
  check('lose: stardate limit ends the expedition', gTime.state.result && !gTime.state.result.win);
  const gWin = createGame(1);
  gWin.state.beacons = 3;
  gWin.checkEnd();
  check('win: 3 beacons wins immediately', gWin.state.result && gWin.state.result.win);
}

// --- 10. Score --------------------------------------------------------------
{
  const game = createGame(1);
  game.state.codex.length = 0;
  game.addCodex('planet', 'Terran world', 'test');
  game.state.data = 10;
  game.state.credits = 40;
  const score = game.computeScore();
  check('score: discoveries + data + credits tally', score.total === 25 + 20 + 40, `total ${score.total}`);
}

// --- 11. Crew roster: six officers with abilities -----------------------------
{
  const { CREW } = await import('../game/src/config.js');
  check('crew: six officers', CREW.length === 6, `found ${CREW.length}`);
  check('crew: lyra and momo join the roster', CREW.some((c) => c.id === 'lyra') && CREW.some((c) => c.id === 'momo'));
  check('crew: every officer has an ability with a cooldown', CREW.every((c) => c.ability && c.ability.cooldown > 0 && c.ability.name));
  check('crew: ability keys are 1-6', CREW.map((c) => c.ability.key).join('') === '123456');
  check('crew: every officer has dialogue lines', CREW.every((c) => c.lines && c.lines.length >= 2));
}

// --- 12. Sector: themes, storms, derelicts ------------------------------------
{
  const a = generateSector(createRandom(1));
  const b = generateSector(createRandom(1));
  check('sector v2: same seed gives identical storms and derelicts', JSON.stringify(a) === JSON.stringify(b));
  check('sector v2: every system has a theme', a.systems.every((s) => ['ember', 'ice', 'verdant', 'void'].includes(s.theme)));
  const stormCount = a.systems.reduce((n, s) => n + s.storms.length, 0);
  check('sector v2: ion storms exist', stormCount >= 3, `found ${stormCount}`);
  const wreckCount = a.systems.reduce((n, s) => n + s.derelicts.length, 0);
  check('sector v2: derelict ships exist', wreckCount >= 1, `found ${wreckCount}`);
  check('sector v2: home system has no storms or wrecks', a.systems[0].storms.length === 0 && a.systems[0].derelicts.length === 0);
  check('sector v2: planets carry surface and ring data', a.systems.every((s) => s.planets.every((p) => typeof p.surfaceSeed === 'number' && typeof p.ring === 'boolean')));
}

// --- 13. Gravity slingshot -----------------------------------------------------
{
  const game = createGame(1);
  game.state.screen = SCREEN_FLIGHT;
  flyShipTo(game, 480 + 100, 270);
  const dataBefore = game.state.data;
  for (let i = 0; i < 180; i += 1) game.stepFlight(STEP, { up: false, down: false, left: false, right: false });
  check('slingshot: charge in the ring triggers an assist', game.state.stats.assists >= 1, `assists ${game.state.stats.assists}`);
  check('slingshot: assist pays bonus survey data', game.state.data >= dataBefore + 15, `data ${game.state.data}`);
  check('slingshot: assist starts a cooldown', game.state.slingshot.cooldown > 0);
}

// --- 14. Ion storms ------------------------------------------------------------
{
  const game = createGame(1);
  const sys = game.state.sector.systems.find((s) => s.storms.length > 0);
  game.warpTo(sys.index);
  const storm = sys.storms[0];
  const { stormPosition } = await import('../game/src/sector.js');
  const sp = stormPosition(sys, storm, game.state.time);
  // Park just inside the storm but outside the calm core: hull should fall.
  flyShipTo(game, sp.x + storm.radius * 0.7, sp.y);
  const hullBefore = game.state.hull;
  for (let i = 0; i < 60; i += 1) game.stepFlight(STEP, { up: false, down: false, left: false, right: false });
  check('storm: hull drains inside a storm', game.state.hull < hullBefore, `hull ${game.state.hull}`);
  // The calm core hides a cache, collected once.
  const game2 = createGame(1);
  const sys2 = game2.state.sector.systems.find((s) => s.storms.length > 0);
  game2.warpTo(sys2.index);
  const storm2 = sys2.storms[0];
  const sp2 = stormPosition(sys2, storm2, game2.state.time);
  flyShipTo(game2, sp2.x, sp2.y);
  const dataBefore = game2.state.data;
  game2.stepFlight(STEP, { up: false, down: false, left: false, right: false });
  check('storm: core cache pays +40 data once', game2.state.data === dataBefore + 40 && storm2.coreTaken, `data ${game2.state.data}`);
  // Ambassador Veylara's Accord suspends storm damage.
  const game3 = createGame(1);
  const sys3 = game3.state.sector.systems.find((s) => s.storms.length > 0);
  game3.warpTo(sys3.index);
  game3.useAbility('lyra');
  const storm3 = sys3.storms[0];
  const sp3 = stormPosition(sys3, storm3, game3.state.time);
  flyShipTo(game3, sp3.x + storm3.radius * 0.7, sp3.y);
  const hull3 = game3.state.hull;
  for (let i = 0; i < 60; i += 1) game3.stepFlight(STEP, { up: false, down: false, left: false, right: false });
  check('storm: Starlight Accord blocks storm damage', game3.state.hull === hull3, `hull ${game3.state.hull}`);
}

// --- 15. Derelict boarding ------------------------------------------------------
{
  const game = createGame(1);
  const sys = game.state.sector.systems.find((s) => s.derelicts.length > 0);
  game.warpTo(sys.index);
  const { derelictPosition } = await import('../game/src/sector.js');
  const wreck = sys.derelicts[0];
  const dp = derelictPosition(sys, wreck, game.state.time);
  flyShipTo(game, dp.x, dp.y);
  const boarded = game.boardDerelict();
  check('derelict: boarding opens an event', boarded.ok === true && game.state.screen === SCREEN_EVENT && game.state.event !== null);
  check('derelict: boarding event has 3 options', game.state.event.options.length === 3);
  const creditsBefore = game.state.credits;
  const dataBefore = game.state.data;
  game.chooseEventOption(0);
  check('derelict: salvage pays credits and data', game.state.credits === creditsBefore + 30 && game.state.data === dataBefore + 25, `credits ${game.state.credits} data ${game.state.data}`);
  check('derelict: wreck marked boarded', wreck.boarded === true);
  game.closeEvent();
  check('derelict: closing returns to flight', game.state.screen === SCREEN_FLIGHT);
  check('derelict: a boarded wreck cannot be boarded again', game.boardDerelict().ok === false);
}

// --- 16. Crew abilities ----------------------------------------------------------
{
  // Captain: Inspire scans the whole system at once.
  const gAurora = createGame(1);
  gAurora.warpTo(1);
  const unscanned = gAurora.currentSystem().planets.length;
  const resA = gAurora.useAbility('aurora');
  check('ability: Inspire scans the whole system', resA.ok && gAurora.state.scanned.length >= unscanned, `scanned ${gAurora.state.scanned.length}`);
  check('ability: cooldown blocks an immediate reuse', gAurora.useAbility('aurora').ok === false);
  // Engineer: Patch restores hull.
  const gMira = createGame(1);
  gMira.state.hull = 50;
  const resM = gMira.useAbility('mira');
  check('ability: Patch restores 30 hull', resM.ok && gMira.state.hull === 80, `hull ${gMira.state.hull}`);
  // Comms: Signal Boost pays data at once.
  const gMomo = createGame(1);
  const resMo = gMomo.useAbility('momo');
  check('ability: Signal Boost pays +30 data', resMo.ok && gMomo.state.data === 30);
  // Xenologist: Decipher doubles the next anomaly scan.
  const gIlya = createGame(1);
  let anomalyPlanet = null;
  let anomalySys = null;
  for (const s of gIlya.state.sector.systems) {
    const p = s.planets.find((pl) => pl.anomaly);
    if (p) { anomalyPlanet = p; anomalySys = s; break; }
  }
  gIlya.warpTo(anomalySys.index);
  const pos = planetPos(gIlya, anomalyPlanet);
  flyShipTo(gIlya, pos.x, pos.y);
  gIlya.useAbility('ilya');
  const dataBefore = gIlya.state.data;
  gIlya.scanPlanet();
  check('ability: Decipher doubles anomaly scan data', gIlya.state.data === dataBefore + anomalyPlanet.data * 2, `data ${gIlya.state.data}`);
  // Navigator: Star Chart warps for free.
  const gSelene = createGame(1);
  gSelene.state.selectedSystem = 2;
  const fuelBefore = gSelene.state.fuel;
  const resS = gSelene.useAbility('selene');
  check('ability: Star Chart warps free', resS.ok && gSelene.state.systemIndex === 2 && gSelene.state.fuel === fuelBefore);
  // Cooldowns tick down in flight.
  const gCd = createGame(1);
  gCd.useAbility('momo');
  check('ability: cooldown starts at 45s', gCd.state.abilities.momo === 45);
  for (let i = 0; i < 600; i += 1) gCd.stepFlight(STEP, { up: false, down: false, left: false, right: false });
  check('ability: cooldown ticks down in flight', gCd.state.abilities.momo < 45 && gCd.state.abilities.momo > 30, `cooldown ${gCd.state.abilities.momo}`);
}

// --- 17. v4 shot staging: the play shot is the Nyx black hole ------------------
{
  const playGame = createGame(1);
  const play = stageShot('play', playGame);
  check('shot play v4: flight screen staged', play.screen === SCREEN_FLIGHT);
  check('shot play v4: black hole system staged', playGame.state.systemIndex === 4 && playGame.currentSystem().showpiece === 'blackhole', `system ${playGame.state.systemIndex}`);
  check('shot play v4: autopilot scanned a planet', playGame.state.stats.scans >= 1, `scans ${playGame.state.stats.scans}`);
  check('shot play v4: scan pulse frozen mid-bloom', playGame.state.fx.scanPulse !== null && playGame.state.fx.scanPulse.t === 0.45, `pulse ${playGame.state.fx.scanPulse && playGame.state.fx.scanPulse.t}`);
  check('shot play v4: discovery firework frozen mid-burst', playGame.state.fx.firework !== null && playGame.state.fx.firework.t === 0.5, `firework ${playGame.state.fx.firework && playGame.state.fx.firework.t}`);
  check('shot play v4: showpiece banner staged', playGame.state.fx.banner === 'EVENT HORIZON — NYX BLACK HOLE', `banner ${playGame.state.fx.banner}`);
  check('shot play v4: officer cut-in staged', playGame.state.fx.cutIn === 'ilya');
  check('shot play v4: expedition still alive', playGame.state.fuel > 0 && !playGame.state.result);
}

// --- 18. The Ark Guardian -------------------------------------------------------
{
  // Drive a game to the second beacon through the real rules, settling any
  // pending bond scenes on the way.
  function recoverBeacons(game, count) {
    for (const sys of game.state.sector.systems) {
      if (!sys.isBeaconSystem) continue;
      if (game.state.beacons >= count) break;
      if (game.state.systemIndex !== sys.index) game.warpTo(sys.index);
      const beacon = sys.planets.find((p) => p.beacon);
      const pos = planetPos(game, beacon);
      flyShipTo(game, pos.x, pos.y);
      game.scanPlanet(beacon);
      flyShipTo(game, pos.x, pos.y);
      game.landPlanet();
      game.chooseEventOption(0);
      game.closeEvent();
      if (game.state.event && game.state.event.bond) {
        game.chooseEventOption(0);
        game.closeEvent();
      }
    }
  }

  const game = createGame(1);
  recoverBeacons(game, 1);
  check('guardian: no encounter after the first beacon', game.state.guardian === null);
  recoverBeacons(game, 2);
  check('guardian: choice opens after the second beacon', game.state.event !== null && game.state.event.guardianChoice === true, `event ${game.state.event && game.state.event.title}`);
  check('guardian: two options — fight or evade', game.state.event.options.length === 2);
  const kind = game.state.guardian.kind;
  check('guardian: kind is guardian or pirates', kind === 'guardian' || kind === 'pirates', `kind ${kind}`);
  check('guardian: 3 core hit points', game.state.guardian.hp === 3);

  // FIGHT: close in on the core and strike it between volleys.
  game.chooseEventOption(0);
  game.closeEvent();
  check('guardian: fight phase after choosing fight', game.state.guardian.phase === 'fight');
  const g = game.state.guardian;
  flyShipTo(game, g.x + 100, g.y);
  let won = false;
  for (let i = 0; i < 60 * 40; i += 1) {
    if (game.state.guardianDone) { won = true; break; }
    if (game.state.result) break;
    game.stepFlight(STEP, { up: false, down: false, left: false, right: false });
    // Hold position near the core (thrust is off; nudge back if drifting).
    if (Math.hypot(game.state.ship.x - g.x, game.state.ship.y - g.y) > 140) flyShipTo(game, g.x + 100, g.y);
  }
  check('guardian: fight is winnable by core strikes', won === true && game.state.guardianDone === true, `done ${game.state.guardianDone}`);
  check('guardian: victory pays data and credits', game.state.data >= 120 && game.state.credits >= 150, `data ${game.state.data} credits ${game.state.credits}`);
  check('guardian: codex records the encounter', game.state.codex.some((e) => e.kind === 'guardian'));
  check('guardian: score counts the victory', game.computeScore().guardianPoints === 150);

  // EVADE: choose to run, survive the minefield, keep the hull whole.
  const game2 = createGame(1);
  recoverBeacons(game2, 2);
  const dataBefore = game2.state.data;
  game2.chooseEventOption(1);
  game2.closeEvent();
  check('guardian: evade phase after choosing evade', game2.state.guardian.phase === 'evade');
  check('guardian: evade costs 20 data up front', game2.state.data === Math.max(0, dataBefore - 20), `data ${game2.state.data}`);
  check('guardian: minefield spawned', game2.state.guardian.mines.length === 12);
  const hullBefore = game2.state.hull;
  // Fly the run properly: flee the nearest mine whenever one closes in.
  for (let i = 0; i < 60 * 20; i += 1) {
    if (game2.state.guardianDone) break;
    const ship = game2.state.ship;
    let nearest = null;
    let bd = Infinity;
    for (const m of game2.state.guardian.mines) {
      const d = Math.hypot(m.x - ship.x, m.y - ship.y);
      if (d < bd) { bd = d; nearest = m; }
    }
    let input = { up: false, down: false, left: false, right: false };
    if (nearest && bd < 110) {
      const dx = ship.x - nearest.x;
      const dy = ship.y - nearest.y;
      const d = Math.hypot(dx, dy) || 1;
      const want = 200;
      const ax = (dx / d) * want - ship.vx;
      const ay = (dy / d) * want - ship.vy;
      input = { up: ay < -12, down: ay > 12, left: ax < -12, right: ax > 12 };
    }
    game2.stepFlight(STEP, input);
  }
  check('guardian: evade run completes', game2.state.guardianDone === true, `done ${game2.state.guardianDone}`);
  check('guardian: clean evade keeps the hull whole', game2.state.hull === hullBefore, `hull ${game2.state.hull}`);

  // DEFEAT is not a death spiral: hull at the floor makes the Guardian go
  // dormant, the expedition lives, and a repaired hull can re-engage.
  const game3 = createGame(1);
  recoverBeacons(game3, 2);
  game3.chooseEventOption(0);
  game3.closeEvent();
  game3.state.hull = 20;
  game3.stepFlight(STEP, { up: false, down: false, left: false, right: false });
  check('guardian: low hull makes it go dormant, not fatal', game3.state.guardian.phase === 'dormant' && !game3.state.result, `phase ${game3.state.guardian.phase}`);
  game3.state.hull = 100;
  const gSys = game3.state.guardian.systemIndex;
  game3.warpTo(0);
  game3.warpTo(gSys);
  check('guardian: warping back with a repaired hull reopens the choice', game3.state.event !== null && game3.state.event.guardianChoice === true, `event ${game3.state.event && game3.state.event.title}`);

  // Determinism: the same seed wakes the same kind of encounter.
  const ga = createGame(1);
  recoverBeacons(ga, 2);
  const gb = createGame(1);
  recoverBeacons(gb, 2);
  check('guardian: same seed, same encounter kind and position', ga.state.guardian.kind === gb.state.guardian.kind && ga.state.guardian.x === gb.state.guardian.x && ga.state.guardian.y === gb.state.guardian.y);
}

// --- 19. Crew bond scenes ---------------------------------------------------------
{
  const { BOND_SCENES } = await import('../game/src/bonds.js');
  const { CREW } = await import('../game/src/config.js');
  check('bonds: 10 scenes', BOND_SCENES.length === 10, `found ${BOND_SCENES.length}`);
  check('bonds: every scene has two adult officers and 3–5 lines', BOND_SCENES.every((s) => s.pair.length === 2 && s.pair.every((id) => CREW.some((c) => c.id === id)) && s.lines.length >= 3 && s.lines.length <= 5));
  check('bonds: every line is spoken by one of the pair', BOND_SCENES.every((s) => s.lines.every((l) => s.pair.includes(l.who))));
  check('bonds: triggers cover landing, station, beacon, storm, derelict', ['landing', 'station', 'beacon', 'storm', 'derelict'].every((t) => BOND_SCENES.some((s) => s.trigger === t)));
  check('bonds: no romance or sexual content in the text', BOND_SCENES.every((s) => !/kiss|love|lover|bed|naked|undress/i.test(s.lines.map((l) => l.text).join(' '))));

  const game = createGame(1);
  game.queueBond('landing');
  check('bonds: landing queues the first landing scene', game.state.bondPending === 'chart-and-compass', `pending ${game.state.bondPending}`);
  game.openBond(game.state.bondPending);
  game.state.bondPending = null;
  check('bonds: scene opens as a dialogue event', game.state.event !== null && game.state.event.bond === true && game.state.event.lines.length === 4);
  game.chooseEventOption(0);
  check('bonds: completing the scene records it', game.state.bonds.includes('chart-and-compass'));
  check('bonds: codex gains a bond entry', game.state.codex.some((e) => e.kind === 'bond' && e.name === "A Captain's Chart"));
  check('bonds: score counts forged bonds', game.computeScore().bondPoints === 10);
  game.queueBond('landing');
  check('bonds: a played scene is never queued again', game.state.bondPending === 'static-and-solder', `pending ${game.state.bondPending}`);
}

// --- 20. Planet-surface landing moment ----------------------------------------------
{
  const game = createGame(1);
  game.warpTo(1);
  const planet = game.currentSystem().planets[0];
  const pos = planetPos(game, planet);
  flyShipTo(game, pos.x, pos.y);
  game.scanPlanet();
  const landed = game.landPlanet();
  check('surface: landing stages the panorama', landed.ok === true && game.state.surface !== null && game.state.surface.planet.id === planet.id, `surface ${game.state.surface && game.state.surface.planet.id}`);
  check('surface: event screen still opens behind the panorama', game.state.screen === SCREEN_EVENT && game.state.event !== null);
  game.chooseEventOption(0);
  check('surface: options still resolve under the panorama', game.state.event.result !== null);
  game.closeEvent();
  check('surface: closing the event clears the panorama', game.state.surface === null);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
