// Procedural sector generation. Pure functions of a seeded RNG: the same seed always
// builds the same sector — same systems, same planets, same beacons.
import { ANOMALIES, BEACONS_NEEDED, PLANET_TYPES } from './config.js';
import { int, pick } from './random.js';

const SYSTEM_NAMES = [
  'Solara', 'Vesper', 'Kestrel', 'Halcyon', 'Nyx', 'Thalassa', 'Iridia', 'Corvus', 'Aurelia',
];

const STAR_COLORS = ['#ffd27f', '#ffb27f', '#fff3c4', '#ff9d7f', '#cfe8ff', '#ffe9b0', '#ffc47f', '#ffd9a0', '#fff0c0'];

// Map positions for the nine systems (logical 960x540 starmap, margins kept clear).
const MAP_SPOTS = [
  { x: 150, y: 370 }, { x: 300, y: 300 }, { x: 470, y: 380 },
  { x: 610, y: 250 }, { x: 760, y: 380 }, { x: 330, y: 175 },
  { x: 520, y: 140 }, { x: 700, y: 150 }, { x: 830, y: 230 },
];

const SYLLABLES = ['ka', 'ri', 'sel', 'thor', 'vel', 'an', 'dra', 'mir', 'el', 'os', 'ta', 'ly', 'ze', 'pho', 'ny', 'bel'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];

function planetName(random) {
  const a = pick(random, SYLLABLES);
  const b = pick(random, SYLLABLES);
  const name = (a + b).replace(/^./, (c) => c.toUpperCase());
  return `${name} ${pick(random, ROMAN)}`;
}

/**
 * Build the whole sector. `random` is a seeded mulberry32 stream; calling this twice
 * with the same seed returns deep-equal sectors.
 */
export function generateSector(random) {
  const typeKeys = Object.keys(PLANET_TYPES);
  const systems = SYSTEM_NAMES.map((name, index) => {
    const isHome = index === 0;
    const isBeaconSystem = index >= SYSTEM_NAMES.length - BEACONS_NEEDED;
    const planetCount = isHome ? 3 : int(random, 3, 5);
    const planets = [];
    const usedTypes = new Set();
    for (let p = 0; p < planetCount; p += 1) {
      let type = pick(random, typeKeys);
      // Prefer variety inside a system, but allow repeats once types run out.
      if (usedTypes.size < typeKeys.length) {
        let guard = 0;
        while (usedTypes.has(type) && guard < 12) {
          type = pick(random, typeKeys);
          guard += 1;
        }
      }
      usedTypes.add(type);
      const anomaly = random() < 0.28 ? pick(random, ANOMALIES) : null;
      planets.push({
        id: `${index}:${p}`,
        system: index,
        name: planetName(random),
        type,
        data: PLANET_TYPES[type].data + int(random, 0, 12) + (anomaly ? 15 : 0),
        anomaly,
        beacon: false,
        orbit: 110 + p * 62 + int(random, 0, 24),
        angle: random() * Math.PI * 2,
        orbitSpeed: (0.02 + random() * 0.05) * (random() < 0.5 ? 1 : -1),
        radius: type === 'gas' ? 30 : 15 + int(random, 0, 9),
        resources: pick(random, ['Helium-3', 'Titanium', 'Exotic Spores', 'Rare Isotopes', 'Water Ice', 'Crystalline Ore']),
      });
    }
    // One beacon per deep system, on its largest planet.
    if (isBeaconSystem) {
      let best = planets[0];
      for (const planet of planets) if (planet.radius > best.radius) best = planet;
      best.beacon = true;
      best.anomaly = 'Lost Ark Beacon';
      best.data += 40;
    }
    return {
      index,
      name,
      isHome,
      isBeaconSystem,
      starColor: STAR_COLORS[index],
      starRadius: 26 + int(random, 0, 10),
      map: MAP_SPOTS[index],
      planets,
    };
  });
  return { systems, seed: 0 };
}

/** Planet position at flight time `t` (seconds), orbiting its system's star at the centre. */
export function planetPosition(system, planet, t) {
  const a = planet.angle + planet.orbitSpeed * t;
  return {
    x: 480 + Math.cos(a) * planet.orbit,
    y: 270 + Math.sin(a) * planet.orbit * 0.82,
  };
}
