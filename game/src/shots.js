// The screenshot scenes behind ?shot=start|play|end (with &seed=N). Each one plays the
// real rules forward from a fresh game for a fixed number of steps, steered by a simple
// autopilot (thrust toward the nearest unscanned planet, brake on approach, then scan and
// land), so the frame is what a short game really looks like and the same seed always
// gives the same frame. DOM-free: it takes a game and returns the screen to draw.
import { ECONOMY, STEP } from './config.js';
import { planetPosition } from './sector.js';
import { SCREEN_CODEX, SCREEN_EVENT, SCREEN_FLIGHT, SCREEN_RESULTS, SCREEN_STARMAP, SCREEN_STATION, SCREEN_TITLE } from './world.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 40;
const STEP_LIMIT = 60 * 240;

/** Steer the ship toward (tx, ty): thrust along the gap, brake when closing too fast. */
function steerTo(game, tx, ty) {
  const ship = game.state.ship;
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) return { up: false, down: false, left: false, right: false };
  // Desired velocity toward the target, capped by distance.
  const want = Math.min(200, d * 1.2);
  const wvx = (dx / d) * want;
  const wvy = (dy / d) * want;
  const ax = wvx - ship.vx;
  const ay = wvy - ship.vy;
  return {
    up: ay < -12,
    down: ay > 12,
    left: ax < -12,
    right: ax > 12,
  };
}

/** Fly toward the nearest unscanned planet in the current system and scan it. */
function scanNearest(game) {
  const state = game.state;
  for (let step = 0; step < STEP_LIMIT; step += 1) {
    if (state.result) return false;
    const near = game.nearestPlanet();
    if (!near) return false;
    const scanned = state.scanned.includes(near.planet.id);
    if (scanned) return true;
    const inRange = near.distance <= game.scanRange() + near.planet.radius;
    if (inRange) {
      game.scanPlanet();
      return true;
    }
    const pos = planetPosition(game.currentSystem(), near.planet, state.time);
    game.stepFlight(STEP, steerTo(game, pos.x, pos.y));
  }
  return false;
}

/** Steer toward `planet` until within `range` of it (planet keeps orbiting). */
function flyTo(game, planet, range) {
  const state = game.state;
  const sys = game.currentSystem();
  for (let step = 0; step < STEP_LIMIT; step += 1) {
    if (state.result) return false;
    const pos = planetPosition(sys, planet, state.time);
    const d = Math.hypot(state.ship.x - pos.x, state.ship.y - pos.y);
    if (d <= range + planet.radius) return true;
    game.stepFlight(STEP, steerTo(game, pos.x, pos.y));
  }
  return false;
}

/** Fly to a planet, scan it, land on it, resolving the event by picking `optionIndex`. */
function landOn(game, systemIndex, planetId, optionIndex) {
  const state = game.state;
  const sys = state.sector.systems[systemIndex];
  const planet = sys.planets.find((p) => p.id === planetId);
  if (!planet) return false;
  if (!state.scanned.includes(planet.id)) {
    if (!flyTo(game, planet, game.scanRange())) return false;
    game.scanPlanet(planet);
    if (!state.scanned.includes(planet.id)) return false;
  }
  if (!flyTo(game, planet, ECONOMY.landRange)) return false;
  const landed = game.landPlanet();
  if (!landed.ok) return false;
  if (state.event) {
    game.chooseEventOption(optionIndex);
    game.closeEvent();
  }
  return true;
}

/**
 * Set `game` to the named scene (start, play or end; any other name is start) and return
 * the screen to draw over it and the best score to show.
 */
export function stageShot(name, game) {
  const state = game.state;
  if (name === 'play') {
    state.screen = SCREEN_FLIGHT;
    // Pick the richest system: one with an ion storm, so the frame shows the storm,
    // the slingshot ring and the ship mid-survey all at once.
    const stormSys = state.sector.systems.find((s) => s.index > 0 && s.storms.length > 0);
    game.warpTo(stormSys ? stormSys.index : 1);
    scanNearest(game);
    // Fly in toward the star and hold in the slingshot ring until the charge is high.
    const ringPoint = { x: 480 + 105, y: 270 };
    for (let i = 0; i < 30 / STEP; i += 1) {
      if (state.slingshot.charge >= 0.75 || state.result) break;
      // Keep clear of the star itself: the ring point sits just outside the burn zone.
      game.stepFlight(STEP, steerTo(game, ringPoint.x, ringPoint.y));
      if (state.ship.y > 270 && Math.hypot(state.ship.x - 480, state.ship.y - 270) < 70) break;
    }
    // Stage the moment: charge held, a fresh scan pulse, a banner and a cut-in
    // from the new communications officer.
    state.fx.banner = 'GRAVITY ASSIST CHARGING';
    state.fx.bannerT = 3;
    state.fx.cutIn = 'momo';
    state.fx.cutInT = 2;
    state.screen = SCREEN_FLIGHT;
    return { screen: SCREEN_FLIGHT, best: game.computeScore().total };
  }
  if (name === 'starmap') {
    state.screen = SCREEN_STARMAP;
    state.selectedSystem = 6;
    return { screen: SCREEN_STARMAP, best: 0 };
  }
  if (name === 'station') {
    state.screen = SCREEN_FLIGHT;
    game.state.data = 40;
    game.state.credits = 260;
    game.dock();
    return { screen: SCREEN_STATION, best: 0 };
  }
  if (name === 'codex') {
    state.screen = SCREEN_FLIGHT;
    game.warpTo(1);
    scanNearest(game);
    game.warpTo(2);
    scanNearest(game);
    state.screen = SCREEN_CODEX;
    return { screen: SCREEN_CODEX, best: game.computeScore().total };
  }
  if (name === 'event') {
    state.screen = SCREEN_FLIGHT;
    game.warpTo(1);
    const planet = game.currentSystem().planets[0];
    if (flyTo(game, planet, game.scanRange())) game.scanPlanet(planet);
    if (flyTo(game, planet, ECONOMY.landRange)) game.landPlanet();
    if (state.event) return { screen: SCREEN_EVENT, best: game.computeScore().total };
    return { screen: SCREEN_FLIGHT, best: game.computeScore().total };
  }
  // end: recover all three beacons through the real rules, then show the results screen.
  if (name === 'end') {
    state.screen = SCREEN_FLIGHT;
    for (const sys of state.sector.systems) {
      if (!sys.isBeaconSystem) continue;
      if (state.systemIndex !== sys.index) game.warpTo(sys.index);
      const beacon = sys.planets.find((p) => p.beacon);
      if (beacon) landOn(game, sys.index, beacon.id, 0);
      if (state.result) break;
    }
    if (!state.result) {
      // The autopilot fell short: finish the expedition the honest way the rules allow —
      // a win is only declared by the rules, so report the staged state as it stands.
      game.state.screen = SCREEN_FLIGHT;
      return { screen: SCREEN_FLIGHT, best: game.computeScore().total };
    }
    return { screen: SCREEN_RESULTS, best: state.result.score.total };
  }
  // start (and any unknown name): the title screen over a drifting backdrop.
  for (let i = 0; i < START_SECONDS / STEP; i += 1) game.stepFlight(STEP, { up: false, down: false, left: false, right: false });
  state.screen = SCREEN_TITLE;
  return { screen: SCREEN_TITLE, best: 0 };
}
