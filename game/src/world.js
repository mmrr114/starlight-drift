// The game's rules and state, with no drawing and no browser in it: sector, flight physics,
// scanning, landing events, economy, upgrades, codex, win/lose. stepFlight() advances one
// fixed step and returns what happened as bit flags, so the caller can react without the
// world knowing about screens or sound.
import {
  BEACONS_NEEDED, BOND_POINTS, CREW, DERELICT, ECONOMY, GUARDIAN, PLANET_TYPES, SHIP, SLINGSHOT, STARDATE_MAX, STORM, UPGRADES,
} from './config.js';
import { BOND_SCENES } from './bonds.js';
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
            game.queueBond('derelict');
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
            if (game.state.beacons === 1) game.queueBond('beacon');
            if (game.state.beacons === 2 && !game.state.guardian && !game.state.guardianDone) game.state.guardianPending = true;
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
    // The Ark Guardian climax: null until the second beacon wakes it, then the
    // encounter object (see triggerGuardian). guardianDone marks a victory.
    guardian: null,
    guardianPending: false,
    guardianDone: false,
    // Crew bond scenes: unlocked scene ids, and the scene queued to play next.
    bonds: [],
    bondPending: null,
    // Planet-surface landing moment: { planet, t } while the panorama is up.
    surface: null,
    invulnerable: 0,
    stats: { scans: 0, landings: 0, warps: 0, soldData: 0, earned: 0, assists: 0, caches: 0, derelicts: 0, abilitiesUsed: 0, guardians: 0 },
    selectedSystem: 0,
    message: '',
    messageT: 0,
    // Crew abilities: seconds left on each officer's cooldown (0 = ready).
    abilities: { aurora: 0, selene: 0, mira: 0, ilya: 0, lyra: 0, momo: 0 },
    decipherArmed: false, // Dr. Sorren's Decipher: next anomaly scan pays double data.
    accordT: 0, // Ambassador Veylara's Starlight Accord: storms harmless while > 0.
    slingshot: { charge: 0, cooldown: 0, burstT: 0 },
    // Visual-effect state the renderer reads (banner, shake, flash, pulses, cut-ins).
    fx: { banner: '', bannerT: 0, shake: 0, warpFlash: 0, scanPulse: null, cutIn: null, cutInT: 0, firework: null },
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
    if (fx.firework) {
      fx.firework.t += dt;
      if (fx.firework.t > 1.4) fx.firework = null;
    }
  };

  game.addCodex = function addCodex(kind, name, detail) {
    if (!state.codex.some((e) => e.kind === kind && e.name === name)) {
      state.codex.push({ kind, name, detail });
    }
  };

  // --- Crew bond scenes ------------------------------------------------------
  /** Queue the first unplayed scene for `trigger`, if none is already queued. */
  game.queueBond = function queueBond(trigger) {
    if (state.bondPending) return;
    const scene = BOND_SCENES.find((s) => s.trigger === trigger && !state.bonds.includes(s.id));
    if (scene) state.bondPending = scene.id;
  };

  /** Open a bond scene as a dialogue event (two portraits, lines, one Continue). */
  game.openBond = function openBond(sceneId) {
    const scene = BOND_SCENES.find((s) => s.id === sceneId);
    if (!scene) return;
    const pairNames = scene.pair.map((id) => (CREW.find((c) => c.id === id) || {}).name || id);
    state.event = {
      bond: true,
      bondId: scene.id,
      title: scene.title,
      pair: scene.pair,
      lines: scene.lines,
      speaker: scene.pair[0],
      quote: '',
      text: '',
      planetId: null,
      planetName: '',
      planetType: null,
      result: null,
      options: [
        {
          label: 'Continue',
          detail: 'The crew returns to their stations.',
          apply() {
            state.bonds.push(scene.id);
            game.addCodex('bond', scene.title, `${pairNames.join(' & ')} — a quiet moment between duties.`);
            game.setBanner(`BOND FORGED — ${scene.title.toUpperCase()}`);
            return `A quiet moment between ${pairNames.join(' and ')}. The crew feels a little more like family.`;
          },
        },
      ],
    };
    state.fx.cutIn = scene.pair[0];
    state.fx.cutInT = 1.2;
    state.prevScreen = SCREEN_FLIGHT;
    state.screen = SCREEN_EVENT;
  };

  // --- The Ark Guardian ------------------------------------------------------
  /** Wake the encounter: a Guardian construct, or on alternate seeds a pirate ambush. */
  game.triggerGuardian = function triggerGuardian() {
    if (state.guardian) return;
    const kind = game.rng() < 0.5 ? 'guardian' : 'pirates';
    const pirate = pick(game.rng, ['Captain Vex Marrow', 'Captain Rook Halcyon', 'The Widow Kestrel']);
    const angle = game.rng() * Math.PI * 2;
    let gx = clamp(480 + Math.cos(angle) * 250, 140, 820);
    let gy = clamp(270 + Math.sin(angle) * 250 * 0.82, 110, 430);
    // Stage the encounter clear of the centre banner and the cut-in corner:
    // lower half, off-centre, so the fight reads against open space.
    if (gy < 300) gy = 560 - gy;
    gy = clamp(gy, 320, 440);
    if (gx > 300 && gx < 660) gx = gx < 480 ? 250 : 710;
    gx = clamp(gx, 140, 820);
    state.guardian = {
      kind,
      name: kind === 'guardian' ? 'The Ark Guardian' : pirate,
      codexName: kind === 'guardian' ? 'The Ark Guardian' : `Pirate Ambush — ${pirate}`,
      systemIndex: state.systemIndex,
      x: gx,
      y: gy,
      phase: 'choice',
      hp: GUARDIAN.hp,
      volleyT: 1.5,
      coreExposed: false,
      coreT: 0,
      strikeT: 0,
      volley: [],
      evadeT: 0,
      mines: [],
    };
    game.openGuardianChoice();
  };

  /** The fight-or-evade choice event, staged with letterbox and officer cut-ins. */
  game.openGuardianChoice = function openGuardianChoice() {
    const g = state.guardian;
    if (!g) return;
    const isGuardian = g.kind === 'guardian';
    state.event = {
      guardianChoice: true,
      title: isGuardian ? 'THE ARK GUARDIAN' : 'PIRATE AMBUSH',
      speaker: 'aurora',
      quote: isGuardian
        ? 'All hands — that is no wreck. That is a war-construct, and it has noticed us.'
        : 'Three raider signatures, Captain. They want the beacon — and they are not asking nicely.',
      text: isGuardian
        ? 'Something vast stirs in the dark between the stars — a derelict war-construct older than the Corps, its core burning gold. The Ark Guardian wakes, and it stands between the Astraea and the way home. Navigator Kurosawa is already plotting firing solutions; Chief Okafor is holding the engines together with a prayer.'
        : `A pirate ambush fleet led by ${g.name} blooms on the scope, guns hot, broadcasting one demand: hand over the beacon. The Astraea is outgunned — but outflown is another matter. Selene has a minefield on the charts; Mira has the engines screaming.`,
      planetId: null,
      planetName: '',
      planetType: null,
      result: null,
      options: [
        {
          label: 'FIGHT — strike the exposed core',
          detail: `Real hull damage. Win: +${GUARDIAN.fightRewardData} data, +${GUARDIAN.fightRewardCredits} credits.`,
          apply() {
            g.phase = 'fight';
            g.volleyT = 1.2;
            game.setBanner(isGuardian ? 'FIGHT — STRIKE THE CORE BETWEEN VOLLEYS' : 'FIGHT — BREAK THE AMBUSH');
            game.say('Battle stations! Strike the core when it opens — and mind the volleys!');
            return 'The crew takes battle stations. The Guardian opens fire — strike its core between volleys!';
          },
        },
        {
          label: 'EVADE — thread the minefield and run',
          detail: `Lose ${GUARDIAN.evadeDataCost} data now. Fly clean and the hull stays whole.`,
          apply() {
            g.phase = 'evade';
            g.evadeT = GUARDIAN.evadeTime;
            state.data = Math.max(0, state.data - GUARDIAN.evadeDataCost);
            g.mines = [];
            for (let i = 0; i < GUARDIAN.evadeMines; i += 1) {
              // Never spawn a mine on top of the ship: keep a fair berth.
              let mx = 0;
              let my = 0;
              for (let tries = 0; tries < 12; tries += 1) {
                mx = 100 + game.rng() * 760;
                my = 90 + game.rng() * 360;
                if (dist(mx, my, state.ship.x, state.ship.y) > 140) break;
              }
              g.mines.push({
                x: mx,
                y: my,
                vx: (game.rng() - 0.5) * 14,
                vy: (game.rng() - 0.5) * 14,
              });
            }
            game.setBanner('EVADE — THREAD THE MINEFIELD');
            game.say('Full burn! Thread the mines, keep the hull whole, and do not look back!');
            return `The Astraea dumps ${GUARDIAN.evadeDataCost} survey data as a decoy burst and dives for the minefield. Run clean — the hull stays whole.`;
          },
        },
      ],
    };
    state.fx.cutIn = 'aurora';
    state.fx.cutInT = 2;
    state.prevScreen = SCREEN_FLIGHT;
    state.screen = SCREEN_EVENT;
    game.setBanner(isGuardian ? 'THE ARK GUARDIAN AWAKENS' : 'PIRATE AMBUSH!', 3);
  };

  /** Re-engage a dormant Guardian (warp-in with a repaired hull, or X up close). */
  game.reengageGuardian = function reengageGuardian() {
    const g = state.guardian;
    if (!g || g.phase !== 'dormant') return { ok: false, message: 'No dormant Guardian here.' };
    if (state.hull < GUARDIAN.reengageHull) {
      return { ok: false, message: `The Guardian is dormant, but the Astraea is too battered to re-engage (needs ${GUARDIAN.reengageHull} hull).` };
    }
    g.phase = 'choice';
    game.openGuardianChoice();
    return { ok: true, message: 'The Guardian stirs again.' };
  };

  /** Victory: the haul, the codex entry, and the encounter is done for good. */
  game.guardianVictory = function guardianVictory() {
    const g = state.guardian;
    const isGuardian = g && g.kind === 'guardian';
    state.data += GUARDIAN.fightRewardData;
    state.credits += GUARDIAN.fightRewardCredits;
    state.stats.guardians += 1;
    if (g) game.addCodex('guardian', g.codexName, isGuardian
      ? 'An ancient war-construct guarding the Lost Arks. The Astraea struck its core between volleys and left it dark.'
      : `A pirate ambush fleet broken in open flight. ${g.name} will think twice before demanding a beacon again.`);
    state.guardian = null;
    state.guardianDone = true;
    game.setBanner(isGuardian ? 'ARK GUARDIAN DEFEATED' : 'AMBUSH BROKEN');
    state.fx.cutIn = 'aurora';
    state.fx.cutInT = 2;
    game.say(`Victory! +${GUARDIAN.fightRewardData} survey data, +${GUARDIAN.fightRewardCredits} credits — and a story the Corps will retell.`);
  };

  /** Evade success: a smaller haul, no hull lost if flown cleanly. */
  game.guardianEvaded = function guardianEvaded() {
    const g = state.guardian;
    state.data += GUARDIAN.evadeRewardData;
    state.credits += GUARDIAN.evadeRewardCredits;
    state.stats.guardians += 1;
    if (g) game.addCodex('guardian', g.codexName, 'Outflown, not outfought — the Astraea threaded the minefield and left the encounter behind.');
    state.guardian = null;
    state.guardianDone = true;
    game.setBanner('ESCAPED THE GUARDIAN');
    state.fx.cutIn = 'selene';
    state.fx.cutInT = 2;
    game.say(`Clean escape! +${GUARDIAN.evadeRewardData} survey data, +${GUARDIAN.evadeRewardCredits} credits. The encounter is behind us.`);
  };

  /** Defeat in the encounter: heavy damage, the Guardian goes dormant — never a death spiral. */
  game.guardianDormant = function guardianDormant() {
    const g = state.guardian;
    if (!g) return;
    g.phase = 'dormant';
    g.volley = [];
    g.coreExposed = false;
    game.setBanner('THE GUARDIAN GOES DORMANT');
    game.say('The Astraea breaks away, hull screaming. The Guardian goes dormant — repair at Astraea Station, then return with hull above 60 to re-engage.');
  };

  /** One fixed step of the encounter, only while in the Guardian's system. */
  game.updateGuardian = function updateGuardian(dt) {
    const g = state.guardian;
    if (!g || g.systemIndex !== state.systemIndex) return 0;
    if (g.phase !== 'fight' && g.phase !== 'evade') return 0;
    let events = 0;
    const ship = state.ship;
    if (g.phase === 'fight') {
      // Patterned volleys, then the core opens between them.
      g.volleyT -= dt;
      if (g.volleyT <= 0 && !g.coreExposed) {
        const count = GUARDIAN.volleySize + int(game.rng, 0, 1);
        for (let i = 0; i < count; i += 1) {
          const base = Math.atan2(ship.y - g.y, ship.x - g.x);
          const spread = (game.rng() - 0.5) * 0.7;
          const a = base + spread;
          g.volley.push({ x: g.x, y: g.y, vx: Math.cos(a) * GUARDIAN.volleySpeed, vy: Math.sin(a) * GUARDIAN.volleySpeed, life: 4 });
        }
        g.volleyT = GUARDIAN.volleyEvery;
        g.coreExposed = true;
        g.coreT = GUARDIAN.coreExposedTime;
        state.fx.cutIn = 'selene';
        state.fx.cutInT = 1;
      }
      if (g.coreExposed) {
        g.coreT -= dt;
        if (g.coreT <= 0) g.coreExposed = false;
        // Strike the exposed core by closing in with the ship.
        if (dist(ship.x, ship.y, g.x, g.y) < GUARDIAN.strikeRange) {
          g.strikeT += dt;
          if (g.strikeT >= GUARDIAN.strikeEvery) {
            g.strikeT = 0;
            g.hp -= 1;
            state.fx.shake = Math.max(state.fx.shake, 0.35);
            game.setBanner(g.hp > 0 ? `CORE HIT — ${g.hp} REMAIN${g.hp === 1 ? 'S' : ''}` : 'CORE DESTROYED');
            game.say(g.hp > 0 ? `Core strike lands! ${g.hp} core segment${g.hp === 1 ? '' : 's'} remain.` : 'The core shatters!');
            if (g.hp <= 0) {
              game.guardianVictory();
              return events;
            }
          }
        } else {
          g.strikeT = 0;
        }
      }
      // Volley projectiles fly, fade, and hurt on impact.
      for (let i = g.volley.length - 1; i >= 0; i -= 1) {
        const p = g.volley[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
        if (p.life <= 0 || p.x < 0 || p.x > 960 || p.y < 0 || p.y > 540) {
          g.volley.splice(i, 1);
          continue;
        }
        if (dist(p.x, p.y, ship.x, ship.y) < 18 && state.invulnerable === 0) {
          state.hull = Math.max(0, state.hull - GUARDIAN.volleyDamage);
          state.invulnerable = 1;
          state.fx.shake = 0.5;
          events |= EVENT_HIT;
          g.volley.splice(i, 1);
          game.say(`Volley hit! -${GUARDIAN.volleyDamage} hull.`);
        }
      }
      if (state.hull <= GUARDIAN.dormantHull) game.guardianDormant();
    } else if (g.phase === 'evade') {
      g.evadeT -= dt;
      for (const m of g.mines) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.x < 30 || m.x > 930) m.vx = -m.vx;
        if (m.y < 30 || m.y > 510) m.vy = -m.vy;
      }
      for (const m of g.mines) {
        if (dist(m.x, m.y, ship.x, ship.y) < 22 && state.invulnerable === 0) {
          state.hull = Math.max(0, state.hull - GUARDIAN.mineDamage);
          state.invulnerable = 1;
          state.fx.shake = 0.5;
          events |= EVENT_HIT;
          game.say(`Mine strike! -${GUARDIAN.mineDamage} hull.`);
        }
      }
      if (g.evadeT <= 0) {
        game.guardianEvaded();
      } else if (state.hull <= GUARDIAN.dormantHull) {
        game.guardianDormant();
      }
    }
    return events;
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
    const guardianPoints = state.stats.guardians * GUARDIAN.scorePoints;
    const bondPoints = state.bonds.length * BOND_POINTS;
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
      guardianPoints,
      bondPoints,
      winBonus,
      total: discoveries * 25 + state.beacons * 500 + state.data * 2 + state.credits + assistPoints + cachePoints + derelictPoints + guardianPoints + bondPoints + winBonus,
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
    // A dormant Guardian in this system stirs again once the hull is repaired.
    if (state.guardian && state.guardian.phase === 'dormant' && state.guardian.systemIndex === index
      && state.hull >= GUARDIAN.reengageHull) {
      state.guardian.phase = 'choice';
      game.openGuardianChoice();
    }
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
    state.fx.firework = { x: near.pos.x, y: near.pos.y, color: PLANET_TYPES[planet.type].color, seed: planet.surfaceSeed || 1, t: 0 };
    const type = PLANET_TYPES[planet.type];
    game.addCodex('planet', `${type.name} world`, `${planet.name}: ${type.desc} Resources: ${planet.resources}.`);
    if (planet.anomaly) game.addCodex('anomaly', planet.anomaly, `Detected on ${planet.name} (${type.name} world).`);
    game.say(`Scanned ${planet.name} (${type.name})${planet.anomaly ? ` — anomaly: ${planet.anomaly}` : ''}. +${gain} survey data.`);
    game.checkEnd();
    return { ok: true, message: `Scanned ${planet.name}.`, event: EVENT_SCAN };
  };

  game.landPlanet = function landPlanet() {
    if (state.result) return { ok: false, message: 'Expedition over.' };
    if (state.event && state.event.guardianChoice) {
      return { ok: false, message: 'Answer the Guardian first — fight or evade.' };
    }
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
    // The surface panorama plays first; the event choices wait behind it.
    state.surface = { planet, t: 2.2 };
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
    // A dormant Guardian up close can be re-engaged with the board key.
    const g = state.guardian;
    if (g && g.phase === 'dormant' && g.systemIndex === state.systemIndex
      && dist(state.ship.x, state.ship.y, g.x, g.y) < 220) {
      return game.reengageGuardian();
    }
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
    // A quiet moment after an ordinary landing — never on a beacon landing,
    // which has its own bond (first beacon) or the Guardian (second beacon).
    if (ev.planetId && !state.beaconsRecovered.includes(ev.planetId) && !ev.bond && !ev.guardianChoice) {
      game.queueBond('landing');
    }
    game.say(outcome);
    game.checkEnd();
    return { ok: true, message: outcome, event: ev.planetId && state.beaconsRecovered.includes(ev.planetId) ? EVENT_BEACON : 0 };
  };

  game.closeEvent = function closeEvent() {
    state.event = null;
    state.surface = null;
    // Lift off clear of the planet: the lander was sitting on it, and the
    // planet would otherwise keep clipping the ship while it drifts away.
    const near = game.nearestPlanet();
    if (near) {
      const minD = near.planet.radius + SHIP.radius + 8;
      if (near.distance < minD) {
        let dx = state.ship.x - near.pos.x;
        let dy = state.ship.y - near.pos.y;
        if (Math.hypot(dx, dy) < 1) {
          // Dead centre: lift off away from the star instead.
          dx = near.pos.x - 480;
          dy = near.pos.y - 270;
        }
        const len = Math.hypot(dx, dy) || 1;
        state.ship.x = near.pos.x + (dx / len) * minD;
        state.ship.y = near.pos.y + (dy / len) * minD;
        state.ship.vx = 0;
        state.ship.vy = 0;
      }
    }
    // The second beacon wakes the Guardian; its choice comes first.
    if (state.guardianPending) {
      state.guardianPending = false;
      if (!state.guardian) game.triggerGuardian();
      else game.openGuardianChoice();
      return;
    }
    if (state.bondPending) {
      const id = state.bondPending;
      state.bondPending = null;
      game.openBond(id);
      return;
    }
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
          game.queueBond('storm');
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
    // The Ark Guardian encounter, while it is active in this system.
    events |= game.updateGuardian(dt);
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
    game.queueBond('station');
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
    // A station bond scene plays as the crew undocks, if one is queued.
    if (state.screen === SCREEN_STATION && state.bondPending) {
      const id = state.bondPending;
      state.bondPending = null;
      game.openBond(id);
      return;
    }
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
