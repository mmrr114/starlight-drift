// The game's rules and state, with no drawing and no browser in it: sector, flight physics,
// scanning, landing events, economy, upgrades, codex, win/lose. stepFlight() advances one
// fixed step and returns what happened as bit flags, so the caller can react without the
// world knowing about screens or sound.
import {
  BEACONS_NEEDED, CREW, DERELICT, ECONOMY, PLANET_TYPES, SHIP, SLINGSHOT, STARDATE_MAX, STORM, UPGRADES,
} from './config.js';
import { createRandom, int, pick } from './random.js';
import { derelictPosition, generateSector, planetPosition, stormPosition } from './sector.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_STARMAP = 'starmap';
export const SCREEN_FLIGHT = 'flight';
export const SCREEN_STATION = 'station';
export const SCREEN_CODEX = 'codex';
export const SCREEN_EVENT = 'event';
export const SCREEN_RESULTS = 'results';

export const EVENT_SCAN = 1;
export const EVENT_LAND = 2;
export const EVENT_HIT = 4;
export const EVENT_OVER = 8;
export const EVENT_BEACON = 16;
export const EVENT_WARP = 32;

const CREW_IDS = CREW.map((c) => c.id);

/** Boarding event for a derelict ship: salvage, hazard, or a survivor with lore. */
function buildDerelictEvent(game, derelict) {
  const rng = game.rng;
  const speaker = 'lyra';
  const survivor = pick(rng, [
    'a cryo-pod survivor from the lost freighter Meridian Dawn',
    'a lone cartographer who has drifted for eleven years',
    'an engineer who kept the wreck alive on spit and prayer',
  ]);
  return {
    planetId: null,
    planetName: 'Derelict Ship',
    planetType: 'derelict',
    speaker,
    result: null,
    title: 'Derelict Ship',
    text: `The wreck drifts dead ahead, hull scorched, running lights dark. Ambassador Veylara studies the transponder. "Pre-Corps registry. Someone is — was — aboard. We should look."`,
    options: [
      {
        label: 'Salvage the wreck',
        detail: `Strip what is useful. +${DERELICT.salvageCredits} credits, +${DERELICT.salvageData} data.`,
        apply() {
          derelict.boarded = true;
          game.state.credits += DERELICT.salvageCredits;
          game.state.data += DERELICT.salvageData;
          game.state.stats.derelicts += 1;
          game.addCodex('derelict', 'Salvaged Wreck', 'Stripped a pre-Corps freighter for parts and records.');
          game.setBanner('DERELICT SALVAGED');
          return `The crew strips the wreck clean: +${DERELICT.salvageCredits} credits, +${DERELICT.salvageData} survey data.`;
        },
      },
      {
        label: 'Board and search for survivors',
        detail: 'Risky. Someone may still be alive in there.',
        apply() {
          derelict.boarded = true;
          game.state.stats.derelicts += 1;
          if (rng() < 0.6) {
            game.state.data += 10;
            game.addCodex('derelict', 'Rescued Survivor', `Recovered ${survivor}; their charts fill a gap in the sector map.`);
            game.setBanner('SURVIVOR RESCUED');
            return `Inside the dark hull: ${survivor}. Their charts are worth +10 survey data — and a story the Corps will retell.`;
          }
          game.state.hull = Math.max(0, game.state.hull - 12);
          game.addCodex('derelict', 'Wreck Hazard', 'A boarding search ended in a reactor leak. The crew got out in time.');
          game.setBanner('BOARDING HAZARD');
          return 'A reactor leak floods the boarding party with radiation. They retreat, shaken: -12 hull.';
        },
      },
      {
        label: 'Leave it drifting',
        detail: 'No cost, no gain.',
        apply() {
          return 'The wreck keeps its silence as the Astraea pulls away. Some ghosts are best left alone.';
        },
      },
    ],
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Landing-event templates, one per planet type family. Options resolve with the seeded RNG. */
function buildEvent(game, planet) {
  const rng = game.rng;
  const type = PLANET_TYPES[planet.type];
  const speaker = pick(rng, CREW_IDS);
  const speakerCrew = CREW.find((c) => c.id === speaker);
  const quote = speakerCrew && speakerCrew.lines ? pick(rng, speakerCrew.lines) : '';
  const base = {
    planetId: planet.id,
    planetName: planet.name,
    planetType: planet.type,
    speaker,
    quote,
    result: null,
  };
  if (planet.beacon && !game.state.beaconsRecovered.includes(planet.id)) {
    return {
      ...base,
      title: 'Lost Ark Beacon',
      text: `Beneath the ${type.name.toLowerCase()} dust, a pre-human beacon pulses with a slow golden light. Dr. Sorren is already out of her seat. "This is one of the three Lost Arks. We take it home."`,
      options: [
        {
          label: 'Recover the beacon',
          detail: 'Careful extraction. -5 fuel, beacon secured.',
          apply() {
            game.state.beacons += 1;
            game.state.beaconsRecovered.push(planet.id);
            game.state.fuel = Math.max(0, game.state.fuel - 5);
            game.state.data += 60;
            game.addCodex('beacon', 'Lost Ark Beacon', `Recovered from ${planet.name}. ${game.state.beacons} of ${BEACONS_NEEDED} secured.`);
            game.setBanner('LOST ARK BEACON SECURED');
            return `Beacon secured. ${game.state.beacons} of ${BEACONS_NEEDED} Lost Arks recovered. The Astraea hums with new purpose.`;
          },
        },
        {
          label: 'Scan it first, then decide',
          detail: 'Thorough, slow. +25 survey data.',
          apply() {
            game.state.data += 25;
            game.state.stardate += 1;
            return 'The beacon sings in a dead language. Sorren records every note: +25 survey data. It will still be here when we return.';
          },
        },
        {
          label: 'Leave it and move on',
          detail: 'No cost, no gain.',
          apply() {
            return 'The beacon keeps pulsing behind you as the Astraea lifts off. It will wait. The expedition may not.';
          },
        },
      ],
    };
  }
  const templates = [
    {
      title: `${type.name} Survey`,
      text: `The lander touches down on ${planet.name}. ${planet.anomaly ? `Sensors flag an anomaly: ${planet.anomaly}. ` : ''}The air smells of ${planet.type === 'toxic' ? 'copper and rain' : planet.type === 'ice' ? 'nothing at all' : 'hot stone and ozone'}.`,
      options: [
        {
          label: 'Collect samples',
          detail: 'Methodical survey work.',
          apply() {
            const gain = 10 + int(rng, 0, 15);
            game.state.data += gain;
            if (rng() < 0.25) {
              game.state.hull = Math.max(0, game.state.hull - 6);
              return `Samples secured (+${gain} data), but a rockfall clips the lander: -6 hull.`;
            }
            return `Rich samples, cleanly taken. +${gain} survey data.`;
          },
        },
        {
          label: 'Follow the anomaly',
          detail: 'High risk, high reward.',
          apply() {
            if (rng() < 0.5) {
              const gain = 25 + int(rng, 0, 20);
              game.state.data += gain;
              if (planet.anomaly) game.addCodex('anomaly', planet.anomaly, `Found on ${planet.name}.`);
              return `The trail ends at something wonderful: +${gain} survey data.`;
            }
            game.state.hull = Math.max(0, game.state.hull - 10);
            game.state.fuel = Math.max(0, game.state.fuel - 4);
            return 'A dead end in a dust storm. The lander limps back: -10 hull, -4 fuel.';
          },
        },
        {
          label: 'Take readings and lift off',
          detail: 'Safe, modest gain.',
          apply() {
            game.state.data += 8;
            return 'Clean orbital-grade readings from the surface. +8 survey data. No drama, no damage.';
          },
        },
      ],
    },
    {
      title: `First Footfall: ${planet.name}`,
      text: `No human has stood here before. The crew watches the landing feed in silence as the ramp lowers onto ${planet.name}, a ${type.name.toLowerCase()} world rich in ${planet.resources.toLowerCase()}.`,
      options: [
        {
          label: 'Plant the survey flag',
          detail: 'Claim it for the Corps.',
          apply() {
            const gain = 12 + int(rng, 0, 10);
            game.state.data += gain;
            game.addCodex('note', `Flag on ${planet.name}`, 'First footfall claimed for the Astraea Survey Corps.');
            return `The gold-and-blue flag snaps in alien wind. +${gain} survey data, and a world with our name on it.`;
          },
        },
        {
          label: 'Harvest resources',
          detail: 'Trade goods for the station.',
          apply() {
            const gain = 15 + int(rng, 0, 25);
            game.state.credits += gain;
            if (rng() < 0.2) {
              game.state.hull = Math.max(0, game.state.hull - 5);
              return `A rich haul (+${gain} credits), but the extractor jams and scores the hull: -5 hull.`;
            }
            return `Holds full of ${planet.resources.toLowerCase()}: +${gain} credits at market value.`;
          },
        },
        {
          label: 'Photograph everything',
          detail: 'For the archives back home.',
          apply() {
            game.state.data += 14;
            return 'Every ridge and river, archived in perfect light. +14 survey data. The Corps will love these.';
          },
        },
      ],
    },
  ];
  const tpl = pick(rng, templates);
  return { ...base, title: tpl.title, text: tpl.text, options: tpl.options };
}

export function createGame(seed) {
  const rng = createRandom(seed);
  const sector = generateSector(rng);
  sector.seed = seed;

  const state = {
    seed,
    screen: SCREEN_TITLE,
    prevScreen: SCREEN_TITLE,
    sector,
    systemIndex: 0,
    time: 0,
    ship: { x: 480, y: 90, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false },
    fuel: ECONOMY.startFuel,
    maxFuel: ECONOMY.startFuel,
    hull: ECONOMY.startHull,
    maxHull: ECONOMY.startHull,
    data: 0,
    credits: ECONOMY.startCredits,
    stardate: 0,
    stardateMax: STARDATE_MAX,
    beacons: 0,
    beaconsNeeded: BEACONS_NEEDED,
    beaconsRecovered: [],
    upgrades: { engine: 0, scanner: 0, tanks: 0, shields: 0 },
    scanned: [],
    codex: [],
    log: ['Expedition launched from Astraea Station. Chart the sector. Find the three Lost Arks.'],
    event: null,
    result: null,
    invulnerable: 0,
    stats: { scans: 0, landings: 0, warps: 0, soldData: 0, earned: 0, assists: 0, caches: 0, derelicts: 0, abilitiesUsed: 0 },
    selectedSystem: 0,
    message: '',
    messageT: 0,
    // Crew abilities: seconds left on each officer's cooldown (0 = ready).
    abilities: { aurora: 0, selene: 0, mira: 0, ilya: 0, lyra: 0, momo: 0 },
    decipherArmed: false, // Dr. Sorren's Decipher: next anomaly scan pays double data.
    accordT: 0, // Ambassador Veylara's Starlight Accord: storms harmless while > 0.
    slingshot: { charge: 0, cooldown: 0, burstT: 0 },
    // Visual-effect state the renderer reads (banner, shake, flash, pulses, cut-ins).
    fx: { banner: '', bannerT: 0, shake: 0, warpFlash: 0, scanPulse: null, cutIn: null, cutInT: 0 },
  };

  const game = { state, rng };

  /** Show a big discovery banner for `seconds` (renderer draws and fades it). */
  game.setBanner = function setBanner(text, seconds) {
    state.fx.banner = text;
    state.fx.bannerT = seconds || 2.2;
  };

  /** Decay short-lived visual effects by `dt` seconds. */
  game.tickFx = function tickFx(dt) {
    const fx = state.fx;
    if (fx.bannerT > 0) fx.bannerT = Math.max(0, fx.bannerT - dt);
    if (fx.shake > 0) fx.shake = Math.max(0, fx.shake - dt);
    if (fx.warpFlash > 0) fx.warpFlash = Math.max(0, fx.warpFlash - dt);
    if (fx.cutInT > 0) fx.cutInT = Math.max(0, fx.cutInT - dt);
    if (fx.scanPulse) {
      fx.scanPulse.t += dt;
      if (fx.scanPulse.t > 1.2) fx.scanPulse = null;
    }
  };

  game.addCodex = function addCodex(kind, name, detail) {
    if (!state.codex.some((e) => e.kind === kind && e.name === name)) {
      state.codex.push({ kind, name, detail });
    }
  };

  game.say = function say(text) {
    state.message = text;
    state.messageT = 3;
    state.log.push(text);
    if (state.log.length > 40) state.log.shift();
  };

  game.currentSystem = function currentSystem() {
    return state.sector.systems[state.systemIndex];
  };

  game.scanRange = function scanRange() {
    return ECONOMY.scanRange + ECONOMY.scanRangePerLevel * state.upgrades.scanner;
  };

  game.maxFuel = function maxFuel() {
    return ECONOMY.startFuel + 30 * state.upgrades.tanks;
  };

  game.maxHull = function maxHull() {
    return ECONOMY.startHull + 30 * state.upgrades.shields;
  };

  game.computeScore = function computeScore() {
    const discoveries = state.codex.length;
    const winBonus = state.result && state.result.win ? 1000 : 0;
    const assistPoints = state.stats.assists * 10;
    const cachePoints = state.stats.caches * 15;
    const derelictPoints = state.stats.derelicts * 20;
    return {
      discoveries,
      discoveryPoints: discoveries * 25,
      beacons: state.beacons,
      beaconPoints: state.beacons * 500,
      data: state.data,
      dataPoints: state.data * 2,
      credits: state.credits,
      assistPoints,
      cachePoints,
      derelictPoints,
      winBonus,
      total: discoveries * 25 + state.beacons * 500 + state.data * 2 + state.credits + assistPoints + cachePoints + derelictPoints + winBonus,
    };
  };

  game.finish = function finish(win, reason) {
    if (state.result) return;
    state.result = { win, reason, score: null };
    state.result.score = game.computeScore();
    state.prevScreen = state.screen;
    state.screen = SCREEN_RESULTS;
    game.say(win ? 'Expedition complete.' : `Expedition failed: ${reason}`);
  };

  game.checkEnd = function checkEnd() {
    if (state.result) return true;
    if (state.beacons >= BEACONS_NEEDED) {
      game.finish(true, 'All three Lost Ark beacons recovered. The sector is charted; the Corps goes home in triumph.');
      return true;
    }
    if (state.hull <= 0) {
      game.finish(false, 'Hull integrity lost. The Astraea breaks apart among the stars.');
      return true;
    }
    if (state.fuel <= 0) {
      game.finish(false, 'Fuel exhausted, adrift between the stars. No rescue in range.');
      return true;
    }
    if (state.stardate >= state.stardateMax) {
      game.finish(false, 'The expedition window closed. The Corps recalls the Astraea with the sector half-charted.');
      return true;
    }
    return false;
  };

  game.newExpedition = function newExpedition() {
    const fresh = createGame(state.seed);
    // Keep the same object identity for the renderer: copy fresh state over.
    for (const key of Object.keys(state)) delete state[key];
    Object.assign(state, fresh.state);
    state.screen = SCREEN_STARMAP;
    game.say('New expedition. The sector awaits, Captain.');
  };

  game.warpTo = function warpTo(index, free) {
    if (state.result) return { ok: false, message: 'Expedition over.' };
    if (index === state.systemIndex) return { ok: false, message: 'Already in this system.' };
    if (!free && state.fuel < ECONOMY.warpFuel) return { ok: false, message: 'Not enough fuel to warp.' };
    if (!free && state.stardate + ECONOMY.warpStardates > state.stardateMax) {
      return { ok: false, message: 'Not enough expedition time left for a warp.' };
    }
    if (!free) {
      state.fuel -= ECONOMY.warpFuel;
      state.stardate += ECONOMY.warpStardates;
    }
    state.systemIndex = index;
    state.ship = { x: 480, y: 90, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false };
    state.slingshot = { charge: 0, cooldown: 0, burstT: 0 };
    state.fx.warpFlash = 0.9;
    state.stats.warps += 1;
    state.screen = SCREEN_FLIGHT;
    const sys = game.currentSystem();
    game.say(`Warp complete: ${sys.name} system.${sys.isBeaconSystem ? ' Beacon signal detected here.' : ''}`);
    game.checkEnd();
    return { ok: true, message: `Warped to ${sys.name}.` };
  };

  game.nearestPlanet = function nearestPlanet() {
    const sys = game.currentSystem();
    let best = null;
    let bestD = Infinity;
    for (const planet of sys.planets) {
      const pos = planetPosition(sys, planet, state.time);
      const d = dist(state.ship.x, state.ship.y, pos.x, pos.y);
      if (d < bestD) {
        bestD = d;
        best = { planet, pos, distance: d };
      }
    }
    return best;
  };

  /** Scan the nearest planet in range, or `target` when one is given. */
  game.scanPlanet = function scanPlanet(target) {
    if (state.result) return { ok: false, message: 'Expedition over.' };
    let near = null;
    if (target) {
      const sys = game.currentSystem();
      const pos = planetPosition(sys, target, state.time);
      near = { planet: target, pos, distance: dist(state.ship.x, state.ship.y, pos.x, pos.y) };
    } else {
      near = game.nearestPlanet();
    }
    if (!near || near.distance > game.scanRange() + near.planet.radius) {
      return { ok: false, message: 'No planet in scan range. Fly closer.' };
    }
    const planet = near.planet;
    if (state.scanned.includes(planet.id)) {
      return { ok: false, message: `${planet.name} is already fully scanned.` };
    }
    state.scanned.push(planet.id);
    let gain = planet.data;
    if (state.decipherArmed && planet.anomaly) {
      gain = planet.data * 2;
      state.decipherArmed = false;
      game.setBanner(`DECIPHERED — +${gain} DATA`);
    }
    state.data += gain;
    state.stats.scans += 1;
    state.fx.scanPulse = { x: near.pos.x, y: near.pos.y, r: planet.radius, t: 0 };
    const type = PLANET_TYPES[planet.type];
    game.addCodex('planet', `${type.name} world`, `${planet.name}: ${type.desc} Resources: ${planet.resources}.`);
    if (planet.anomaly) game.addCodex('anomaly', planet.anomaly, `Detected on ${planet.name} (${type.name} world).`);
    game.say(`Scanned ${planet.name} (${type.name})${planet.anomaly ? ` — anomaly: ${planet.anomaly}` : ''}. +${gain} survey data.`);
    game.checkEnd();
    return { ok: true, message: `Scanned ${planet.name}.`, event: EVENT_SCAN };
  };

  game.landPlanet = function landPlanet() {
    if (state.result) return { ok: false, message: 'Expedition over.' };
    const near = game.nearestPlanet();
    if (!near || near.distance > ECONOMY.landRange + near.planet.radius) {
      return { ok: false, message: 'No planet close enough to land on. Fly closer.' };
    }
    const planet = near.planet;
    if (!state.scanned.includes(planet.id)) {
      return { ok: false, message: 'Scan the planet before landing.' };
    }
    if (state.fuel < ECONOMY.landingFuel) return { ok: false, message: 'Not enough fuel to land.' };
    state.fuel -= ECONOMY.landingFuel;
    state.stardate += ECONOMY.landingStardates;
    state.stats.landings += 1;
    state.event = buildEvent(game, planet);
    state.fx.cutIn = state.event.speaker;
    state.fx.cutInT = 1.2;
    state.prevScreen = SCREEN_FLIGHT;
    state.screen = SCREEN_EVENT;
    game.say(`Landing on ${planet.name}.`);
    game.checkEnd();
    return { ok: true, message: `Landed on ${planet.name}.`, event: EVENT_LAND };
  };

  /** Nearest unboarded derelict in the current system, if any. */
  game.nearestDerelict = function nearestDerelict() {
    const sys = game.currentSystem();
    let best = null;
    let bestD = Infinity;
    for (const derelict of sys.derelicts) {
      if (derelict.boarded) continue;
      const pos = derelictPosition(sys, derelict, state.time);
      const d = dist(state.ship.x, state.ship.y, pos.x, pos.y);
      if (d < bestD) {
        bestD = d;
        best = { derelict, pos, distance: d };
      }
    }
    return best;
  };

  /** Board the nearest derelict in range: opens its choice-driven event. */
  game.boardDerelict = function boardDerelict() {
    if (state.result) return { ok: false, message: 'Expedition over.' };
    const near = game.nearestDerelict();
    if (!near || near.distance > DERELICT.dockRange) {
      return { ok: false, message: 'No derelict in boarding range. Fly closer.' };
    }
    state.event = buildDerelictEvent(game, near.derelict);
    state.fx.cutIn = state.event.speaker;
    state.fx.cutInT = 1.2;
    state.prevScreen = SCREEN_FLIGHT;
    state.screen = SCREEN_EVENT;
    game.say('Boarding the derelict.');
    return { ok: true, message: 'Boarding the derelict.' };
  };

  /** Fire an officer's ability (keys 1–6 in flight). Cooldowns tick in stepFlight. */
  game.useAbility = function useAbility(id) {
    if (state.result) return { ok: false, message: 'Expedition over.' };
    const crew = CREW.find((c) => c.id === id);
    if (!crew) return { ok: false, message: 'No such officer.' };
    if (state.abilities[id] > 0) {
      return { ok: false, message: `${crew.ability.name} is recharging (${Math.ceil(state.abilities[id])}s).` };
    }
    const sys = game.currentSystem();
    if (id === 'aurora') {
      let gained = 0;
      let count = 0;
      for (const planet of sys.planets) {
        if (state.scanned.includes(planet.id)) continue;
        state.scanned.push(planet.id);
        gained += planet.data;
        count += 1;
        const type = PLANET_TYPES[planet.type];
        game.addCodex('planet', `${type.name} world`, `${planet.name}: ${type.desc} Resources: ${planet.resources}.`);
        if (planet.anomaly) game.addCodex('anomaly', planet.anomaly, `Detected on ${planet.name} (${type.name} world).`);
      }
      state.data += gained;
      state.stats.scans += count;
      game.setBanner(`INSPIRE — ${count} PLANETS SCANNED`);
      game.say(`Captain Vane inspires the crew: the whole ${sys.name} system is scanned at once. +${gained} survey data.`);
    } else if (id === 'selene') {
      if (state.selectedSystem === state.systemIndex) {
        return { ok: false, message: 'Select a different system on the star map first (M, then click a system).' };
      }
      const res = game.warpTo(state.selectedSystem, true);
      if (!res.ok) return res;
      game.setBanner('STAR CHART — FREE WARP');
    } else if (id === 'mira') {
      if (state.hull >= game.maxHull()) return { ok: false, message: 'Hull already at full integrity.' };
      state.hull = Math.min(game.maxHull(), state.hull + 30);
      game.setBanner('PATCH — HULL +30');
      game.say('Chief Okafor patches the hull in a blur of welding sparks. +30 hull.');
    } else if (id === 'ilya') {
      state.decipherArmed = true;
      game.setBanner('DECIPHER ARMED');
      game.say('Dr. Sorren tunes the decoders: the next anomaly scan pays double data.');
    } else if (id === 'lyra') {
      state.accordT = 25;
      game.setBanner('STARLIGHT ACCORD — STORMS CALM');
      game.say('Ambassador Veylara sings the storm into stillness. Ion storms are harmless for 25 seconds.');
    } else if (id === 'momo') {
      state.data += 30;
      game.setBanner('SIGNAL BOOST — +30 DATA');
      game.say('Lt. Tachibana sweeps every frequency at once: +30 survey data from the comms net.');
    }
    state.abilities[id] = crew.ability.cooldown;
    state.stats.abilitiesUsed += 1;
    game.checkEnd();
    return { ok: true, message: `${crew.ability.name} used.` };
  };

  game.chooseEventOption = function chooseEventOption(index) {
    const ev = state.event;
    if (!ev || index < 0 || index >= ev.options.length) return { ok: false, message: 'No such choice.' };
    const outcome = ev.options[index].apply();
    ev.result = outcome;
    game.say(outcome);
    game.checkEnd();
    return { ok: true, message: outcome, event: ev.planetId && state.beaconsRecovered.includes(ev.planetId) ? EVENT_BEACON : 0 };
  };

  game.closeEvent = function closeEvent() {
    state.event = null;
    if (!state.result) state.screen = SCREEN_FLIGHT;
  };

  game.sellData = function sellData() {
    if (state.data <= 0) return { ok: false, message: 'No survey data to sell.' };
    const gain = state.data * ECONOMY.dataPrice;
    state.credits += gain;
    state.stats.soldData += state.data;
    state.stats.earned += gain;
    game.say(`Sold ${state.data} survey data for ${gain} credits.`);
    state.data = 0;
    return { ok: true, message: `Sold data for ${gain} credits.` };
  };

  game.buyUpgrade = function buyUpgrade(id) {
    const def = UPGRADES[id];
    if (!def) return { ok: false, message: 'No such upgrade.' };
    const level = state.upgrades[id];
    if (level >= def.max) return { ok: false, message: `${def.name} is already at maximum.` };
    const cost = Math.round(def.base * def.mult ** level);
    if (state.credits < cost) return { ok: false, message: `Need ${cost} credits for ${def.name}.` };
    state.credits -= cost;
    state.upgrades[id] = level + 1;
    if (id === 'tanks') state.maxFuel = game.maxFuel();
    if (id === 'shields') {
      state.maxHull = game.maxHull();
      state.hull = Math.min(state.maxHull, state.hull + 30);
    }
    game.say(`Installed ${def.name} (level ${level + 1}).`);
    return { ok: true, message: `Installed ${def.name}.` };
  };

  game.refuel = function refuel() {
    const missing = game.maxFuel() - state.fuel;
    if (missing <= 0) return { ok: false, message: 'Fuel tanks already full.' };
    const affordable = Math.floor(state.credits / ECONOMY.refuelPricePerUnit);
    const amount = Math.min(missing, affordable);
    if (amount <= 0) return { ok: false, message: 'Not enough credits to refuel.' };
    const cost = Math.ceil(amount * ECONOMY.refuelPricePerUnit);
    state.credits -= cost;
    state.fuel += amount;
    game.say(`Refuelled ${amount} fuel for ${cost} credits.`);
    return { ok: true, message: `Refuelled ${amount} fuel.` };
  };

  game.repair = function repair() {
    const missing = game.maxHull() - state.hull;
    if (missing <= 0) return { ok: false, message: 'Hull already at full integrity.' };
    const affordable = Math.floor(state.credits / ECONOMY.repairPricePerUnit);
    const amount = Math.min(missing, affordable);
    if (amount <= 0) return { ok: false, message: 'Not enough credits for repairs.' };
    const cost = Math.ceil(amount * ECONOMY.repairPricePerUnit);
    state.credits -= cost;
    state.hull += amount;
    game.say(`Repaired ${amount} hull for ${cost} credits.`);
    return { ok: true, message: `Repaired ${amount} hull.` };
  };

  /** One fixed flight step. `input` is {up, down, left, right} booleans. Returns event flags. */
  game.stepFlight = function stepFlight(dt, input) {
    let events = 0;
    if (state.result) return events;
    state.time += dt;
    if (state.messageT > 0) state.messageT = Math.max(0, state.messageT - dt);
    if (state.invulnerable > 0) state.invulnerable = Math.max(0, state.invulnerable - dt);
    game.tickFx(dt);
    for (const id of Object.keys(state.abilities)) {
      if (state.abilities[id] > 0) state.abilities[id] = Math.max(0, state.abilities[id] - dt);
    }
    if (state.accordT > 0) state.accordT = Math.max(0, state.accordT - dt);
    const sling = state.slingshot;
    if (sling.cooldown > 0) sling.cooldown = Math.max(0, sling.cooldown - dt);
    if (sling.burstT > 0) sling.burstT = Math.max(0, sling.burstT - dt);

    const ship = state.ship;
    const sys = game.currentSystem();
    const thrust = SHIP.thrust + SHIP.thrustPerEngine * state.upgrades.engine;
    const maxSpeed = sling.burstT > 0
      ? SLINGSHOT.burstCap
      : SHIP.maxSpeed + SHIP.maxSpeedPerEngine * state.upgrades.engine;
    let ax = 0;
    let ay = 0;
    ship.thrusting = false;
    if (input.up) { ay -= thrust; ship.thrusting = true; }
    if (input.down) { ay += thrust; ship.thrusting = true; }
    if (input.left) { ax -= thrust; ship.thrusting = true; }
    if (input.right) { ax += thrust; ship.thrusting = true; }
    if (ship.thrusting) {
      if (state.fuel <= 0) {
        ship.thrusting = false;
      } else {
        state.fuel = Math.max(0, state.fuel - ECONOMY.thrustFuelPerSecond * dt);
      }
    }
    // Gentle pull from the star (a gravity well to fly around, not into).
    const dx = 480 - ship.x;
    const dy = 270 - ship.y;
    const r = Math.max(60, Math.hypot(dx, dy));
    const g = 9000 / (r * r);
    ax += (dx / r) * g;
    ay += (dy / r) * g;

    // Gravity slingshot: skimming the star builds charge; leaving the ring (or
    // filling it) releases a burst plus bonus survey data.
    const starDist = Math.hypot(dx, dy);
    const inRing = starDist < SLINGSHOT.outer && starDist > sys.starRadius + 24;
    if (inRing && sling.cooldown <= 0) {
      sling.charge = Math.min(1, sling.charge + SLINGSHOT.chargeRate * dt);
      if (sling.charge >= 1) {
        releaseSlingshot(1);
      }
    } else if (!inRing) {
      if (sling.charge >= 0.25 && sling.cooldown <= 0) releaseSlingshot(sling.charge);
      else sling.charge = Math.max(0, sling.charge - SLINGSHOT.decayRate * dt);
    }

    function releaseSlingshot(power) {
      const mult = 1 + (SLINGSHOT.burstMult - 1) * power;
      const speed = Math.hypot(ship.vx, ship.vy);
      if (speed > 20) {
        ship.vx = (ship.vx / speed) * Math.min(SLINGSHOT.burstCap, speed * mult);
        ship.vy = (ship.vy / speed) * Math.min(SLINGSHOT.burstCap, speed * mult);
      } else {
        // Barely moving: fling the ship along its facing.
        ship.vx = Math.cos(ship.angle) * 300 * power;
        ship.vy = Math.sin(ship.angle) * 300 * power;
      }
      const bonus = Math.round(SLINGSHOT.dataBonus * power);
      state.data += bonus;
      state.stats.assists += 1;
      sling.charge = 0;
      sling.cooldown = SLINGSHOT.cooldown;
      sling.burstT = 1.4;
      state.fx.shake = Math.max(state.fx.shake, 0.25);
      state.fx.cutIn = 'aurora';
      state.fx.cutInT = 1.2;
      game.setBanner(`GRAVITY ASSIST! +${bonus} DATA`);
      game.say(`Gravity assist! The star flings the Astraea onward. +${bonus} survey data.`);
    }

    // Ion storms: moving hazard zones — damage and drift inside, but a calm core
    // hides a rich data cache (risk/reward). The Accord suspends the danger.
    const inAccord = state.accordT > 0;
    for (const storm of sys.storms) {
      const sp = stormPosition(sys, storm, state.time);
      const d = dist(ship.x, ship.y, sp.x, sp.y);
      if (d < storm.radius) {
        if (d < STORM.coreRadius && !storm.coreTaken) {
          storm.coreTaken = true;
          state.data += STORM.cacheData;
          state.stats.caches += 1;
          game.addCodex('anomaly', 'Ion Storm Core', `A calm eye inside an ion storm in the ${sys.name} system, rich with trapped transmissions.`);
          state.fx.cutIn = 'lyra';
          state.fx.cutInT = 1.2;
          game.setBanner(`STORM CACHE SECURED +${STORM.cacheData} DATA`);
          game.say(`Storm core reached! A cache of trapped transmissions: +${STORM.cacheData} survey data.`);
        }
        if (!inAccord) {
          state.hull = Math.max(0, state.hull - STORM.damagePerSecond * dt);
          // Deterministic wobble (a function of time, never the RNG stream).
          ax += Math.sin(state.time * 2.3) * STORM.drift;
          ay += Math.cos(state.time * 1.9) * STORM.drift;
          if (state.fx.shake < 0.12) state.fx.shake = 0.12;
        }
      }
    }

    ship.vx += ax * dt;
    ship.vy += ay * dt;
    // Drag keeps speeds sane.
    ship.vx *= 1 - SHIP.drag * dt;
    ship.vy *= 1 - SHIP.drag * dt;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > maxSpeed) {
      ship.vx = (ship.vx / speed) * maxSpeed;
      ship.vy = (ship.vy / speed) * maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    if (Math.hypot(ship.vx, ship.vy) > 4) ship.angle = Math.atan2(ship.vy, ship.vx);
    // Soft walls: bounce off the edge of the system view.
    if (ship.x < 20) { ship.x = 20; ship.vx = Math.abs(ship.vx) * 0.5; }
    if (ship.x > 940) { ship.x = 940; ship.vx = -Math.abs(ship.vx) * 0.5; }
    if (ship.y < 20) { ship.y = 20; ship.vy = Math.abs(ship.vy) * 0.5; }
    if (ship.y > 520) { ship.y = 520; ship.vy = -Math.abs(ship.vy) * 0.5; }

    // Collisions: the star burns, planets bruise.
    const starR = sys.starRadius;
    if (dist(ship.x, ship.y, 480, 270) < starR + SHIP.radius && state.invulnerable === 0) {
      state.hull = Math.max(0, state.hull - 18);
      state.invulnerable = 1;
      ship.vx = -ship.vx * 0.6;
      ship.vy = -ship.vy * 0.6;
      state.fx.shake = 0.5;
      events |= EVENT_HIT;
      game.say('Too close to the star! Hull scorched: -18.');
    }
    for (const planet of sys.planets) {
      const pos = planetPosition(sys, planet, state.time);
      if (dist(ship.x, ship.y, pos.x, pos.y) < planet.radius + SHIP.radius && state.invulnerable === 0) {
        state.hull = Math.max(0, state.hull - 8);
        state.invulnerable = 1;
        ship.vx = -ship.vx * 0.5;
        ship.vy = -ship.vy * 0.5;
        state.fx.shake = 0.4;
        events |= EVENT_HIT;
        game.say(`Clipped ${planet.name}: -8 hull.`);
      }
    }
    // Slow stardate burn while flying.
    if (Math.floor(state.time) !== Math.floor(state.time - dt)) {
      if (Math.floor(state.time) % 30 === 0) state.stardate += 1;
    }
    if (game.checkEnd()) events |= EVENT_OVER;
    return events;
  };

  /** Distance from the ship to Astraea Station (system 0, parked beside the star). */
  game.stationDistance = function stationDistance() {
    return dist(state.ship.x, state.ship.y, 480, 270 - 120);
  };

  game.dock = function dock() {
    if (state.systemIndex !== 0) return { ok: false, message: 'Astraea Station is in the Solara system.' };
    if (game.stationDistance() > 90) return { ok: false, message: 'Fly closer to Astraea Station to dock.' };
    state.prevScreen = SCREEN_FLIGHT;
    state.screen = SCREEN_STATION;
    game.say('Docked at Astraea Station. The crew stretches; the quartermaster waves you in.');
    return { ok: true, message: 'Docked.' };
  };

  game.toStarmap = function toStarmap() {
    if (state.result) return;
    state.prevScreen = state.screen;
    state.screen = SCREEN_STARMAP;
    state.selectedSystem = state.systemIndex;
  };

  game.toCodex = function toCodex() {
    if (state.result) return;
    state.prevScreen = state.screen;
    state.screen = SCREEN_CODEX;
  };

  game.backFromOverlay = function backFromOverlay() {
    state.screen = state.prevScreen === SCREEN_EVENT ? SCREEN_FLIGHT : state.prevScreen;
    if (state.screen === SCREEN_EVENT) state.screen = SCREEN_FLIGHT;
  };

  // Seed the codex with the expedition brief.
  game.addCodex('note', 'Expedition Brief', 'Chart the sector. Recover the three Lost Ark beacons at the sector heart. Return before stardate 90.');
  game.addCodex('note', 'Astraea Survey Corps', 'An all-women survey corps. Captain Aurora Vane commands; Lt. Kurosawa navigates; Chief Okafor keeps the ship whole; Dr. Sorren reads the dead languages; Ambassador Veylara speaks for the starfaring peoples; Lt. Tachibana keeps every frequency singing.');
  game.addCodex('note', 'Gravity Assist', 'Skim a star to charge a slingshot, then ride the burst out — the Corps pays bonus data for a well-flown assist.');
  game.addCodex('note', 'Ion Storms', 'Moving storms chew hulls and scatter controls — but their calm cores hide rich caches of trapped transmissions.');
  game.addCodex('note', 'Derelict Ships', 'Pre-Corps wrecks drift the sector. Board them: salvage, search for survivors, or leave them to their ghosts.');

  return game;
}
