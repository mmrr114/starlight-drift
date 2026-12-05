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
  check('land: closing the event returns to flight', game.state.screen === SCREEN_FLIGHT && game.state.event === null);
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
  check('shot end: results screen staged', end.screen === SCREEN_RESULTS, `screen ${end.screen}`);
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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
