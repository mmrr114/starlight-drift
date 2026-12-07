// The screenshot scenes behind ?shot=start|play|end (with &seed=N). Each one plays the
// real rules forward from a fresh game for a fixed number of steps, steered by a simple
// autopilot (thrust toward the nearest unscanned planet, brake on approach, then scan and
// land), so the frame is what a short game really looks like and the same seed always
// gives the same frame. DOM-free: it takes a game and returns the screen to draw.
import { ECONOMY, PLANET_TYPES, STEP } from './config.js';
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

/** Resolve a pending Guardian choice or bond scene the honest way. */
function settlePending(game, guardianOption) {
  const state = game.state;
  if (state.event && state.event.guardianChoice) {
    game.chooseEventOption(guardianOption === 0 ? 0 : 1);
    game.closeEvent();
  }
  if (state.event && state.event.bond) {
    game.chooseEventOption(0);
    game.closeEvent();
  }
}

/**
 * Set `game` to the named scene (start, play or end; any other name is start) and return
 * the screen to draw over it and the best score to show.
 */
/** Steer toward a fixed point until within `range` of it. */
function flyToPoint(game, x, y, range) {
  const state = game.state;
  for (let step = 0; step < STEP_LIMIT; step += 1) {
    if (state.result) return false;
    const d = Math.hypot(state.ship.x - x, state.ship.y - y);
    if (d <= range) return true;
    game.stepFlight(STEP, steerTo(game, x, y));
  }
  return false;
}

/** Freeze the scan pulse and discovery firework mid-bloom at the nearest scanned planet. */
function freezeDiscoveryFx(game) {
  const state = game.state;
  const sys = game.currentSystem();
  const scanned = sys.planets.filter((p) => state.scanned.includes(p.id));
  if (scanned.length === 0) return;
  let best = null;
  let bestD = Infinity;
  for (const planet of scanned) {
    const pos = planetPosition(sys, planet, state.time);
    const d = Math.hypot(state.ship.x - pos.x, state.ship.y - pos.y);
    if (d < bestD) {
      bestD = d;
      best = { planet, pos };
    }
  }
  if (!best) return;
  state.fx.scanPulse = { x: best.pos.x, y: best.pos.y, r: best.planet.radius, t: 0.45 };
  state.fx.firework = { x: best.pos.x, y: best.pos.y, color: PLANET_TYPES[best.planet.type].color, seed: best.planet.surfaceSeed || 1, t: 0.5 };
}

export function stageShot(name, game) {
  const state = game.state;
  if (name === 'blackhole' || name === 'play') {
    state.screen = SCREEN_FLIGHT;
    // The Nyx black hole: warp in, scan the nearest world for a firework burst,
    // then hold off the accretion disk so the disk, the ship and the scan
    // pulse all share the frame.
    game.warpTo(4);
    scanNearest(game);
    flyToPoint(game, 715, 215, 30);
    freezeDiscoveryFx(game);
    state.hull = state.maxHull; // the frame is about the wonder, not the wear of getting there
    state.message = '';
    state.messageT = 0;
    state.fx.banner = 'EVENT HORIZON — NYX BLACK HOLE';
    state.fx.bannerT = 1.9; // pop = 1: the banner at its designed size, clear of the ship
    state.fx.cutIn = 'ilya';
    state.fx.cutInT = 2.5;
    state.screen = SCREEN_FLIGHT;
    return { screen: SCREEN_FLIGHT, best: game.computeScore().total };
  }
  if (name === 'supernova') {
    state.screen = SCREEN_FLIGHT;
    // The Kestrel supernova remnant, framed the same way.
    game.warpTo(2);
    scanNearest(game);
    flyToPoint(game, 700, 210, 30);
    freezeDiscoveryFx(game);
    state.hull = state.maxHull; // the frame is about the wonder, not the wear of getting there
    state.message = '';
    state.messageT = 0;
    state.fx.banner = 'SUPERNOVA REMNANT — KESTREL';
    state.fx.bannerT = 1.9; // pop = 1: the banner at its designed size, clear of the ship
    state.fx.cutIn = 'ilya';
    state.fx.cutInT = 2.5;
    state.screen = SCREEN_FLIGHT;
    return { screen: SCREEN_FLIGHT, best: game.computeScore().total };
  }
  if (name === 'climax') {
    state.screen = SCREEN_FLIGHT;
    // Recover the first two beacons through the real rules to wake the Guardian,
    // then take the FIGHT and fly at it until a volley is in flight and the
    // core is exposed — the climax frame.
    for (const sys of state.sector.systems) {
      if (!sys.isBeaconSystem) continue;
      if (state.beacons >= 2) break;
      if (state.systemIndex !== sys.index) game.warpTo(sys.index);
      const beacon = sys.planets.find((p) => p.beacon);
      if (beacon) landOn(game, sys.index, beacon.id, 0);
      if (state.result) break;
      if (state.event && state.event.guardianChoice) {
        game.chooseEventOption(0); // FIGHT
        game.closeEvent();
        // Stage the fight with a fresh hull: the frame is about the encounter,
        // not the wear of the flight that led to it.
        state.hull = state.maxHull;
      } else {
        settlePending(game, 1);
      }
    }
    const g = state.guardian;
    if (g && g.phase === 'fight' && !state.result) {
      // Hold ~180 from the construct — outside core-strike range, close enough
      // that the patterned volleys stay visible in the frame — and wait for a
      // volley to be in flight while the core is exposed.
      const gd = Math.hypot(g.x - 480, g.y - 270) || 1;
      const hold = { x: g.x + ((480 - g.x) / gd) * 180, y: g.y + ((270 - g.y) / gd) * 180 };
      for (let i = 0; i < 60 * 30; i += 1) {
        if (state.result) break;
        const d = Math.hypot(state.ship.x - g.x, state.ship.y - g.y);
        if (g.coreExposed && g.volley.length > 0 && d < 220) break;
        // Weave slightly so the volleys fly past instead of all landing.
        const weave = Math.sin(i / 28) * 40;
        const px = -((hold.y - g.y) / 180);
        const py = (hold.x - g.x) / 180;
        game.stepFlight(STEP, steerTo(game, hold.x + px * weave, hold.y + py * weave));
      }
      state.fx.banner = g.kind === 'guardian' ? 'THE ARK GUARDIAN' : 'PIRATE AMBUSH';
      state.fx.bannerT = 3;
      state.fx.cutIn = 'aurora';
      state.fx.cutInT = 3;
      state.screen = SCREEN_FLIGHT;
      return { screen: SCREEN_FLIGHT, best: game.computeScore().total };
    }
    // Fallback: the old slingshot frame if the Guardian never woke.
    state.screen = SCREEN_FLIGHT;
    const stormSys = state.sector.systems.find((s) => s.index > 0 && s.storms.length > 0);
    game.warpTo(stormSys ? stormSys.index : 1);
    scanNearest(game);
    const ringPoint = { x: 480 + 105, y: 270 };
    for (let i = 0; i < 30 / STEP; i += 1) {
      if (state.slingshot.charge >= 0.75 || state.result) break;
      game.stepFlight(STEP, steerTo(game, ringPoint.x, ringPoint.y));
      if (state.ship.y > 270 && Math.hypot(state.ship.x - 480, state.ship.y - 270) < 70) break;
    }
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
  if (name === 'bond') {
    state.screen = SCREEN_FLIGHT;
    game.warpTo(1);
    const planet = game.currentSystem().planets[0];
    if (flyTo(game, planet, game.scanRange())) game.scanPlanet(planet);
    if (flyTo(game, planet, ECONOMY.landRange)) game.landPlanet();
    if (state.event) game.chooseEventOption(0);
    game.closeEvent(); // opens the queued bond scene
    state.message = '';
    state.messageT = 0;
    if (state.event && state.event.bond) return { screen: SCREEN_EVENT, best: game.computeScore().total };
    return { screen: SCREEN_FLIGHT, best: game.computeScore().total };
  }
  // end: recover all three beacons through the real rules, then show the
  // planet-surface landing panorama of the final beacon recovery.
  if (name === 'end') {
    state.screen = SCREEN_FLIGHT;
    let lastBeacon = null;
    for (const sys of state.sector.systems) {
      if (!sys.isBeaconSystem) continue;
      if (state.systemIndex !== sys.index) game.warpTo(sys.index);
      const beacon = sys.planets.find((p) => p.beacon);
      if (!beacon) continue;
      if (state.beacons === 2) {
        // The final beacon: land and recover, but keep the event open so the
        // surface panorama is the frame.
        if (!flyTo(game, beacon, game.scanRange())) break;
        game.scanPlanet(beacon);
        if (!flyTo(game, beacon, ECONOMY.landRange)) break;
        if (!game.landPlanet().ok) break;
        if (state.event) game.chooseEventOption(0);
        lastBeacon = beacon;
        break;
      }
      landOn(game, sys.index, beacon.id, 0);
      settlePending(game, 1);
      if (state.result) break;
    }
    if (state.result && state.result.win && lastBeacon) {
      state.surface = { planet: lastBeacon, t: 999 };
      state.screen = SCREEN_EVENT;
      state.fx.banner = 'LOST ARK BEACON SECURED';
      state.fx.bannerT = 3;
      state.fx.cutIn = 'aurora';
      state.fx.cutInT = 3;
      return { screen: SCREEN_EVENT, best: state.result.score.total };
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
