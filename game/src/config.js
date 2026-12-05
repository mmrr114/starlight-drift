// Every tuning number and colour in one place. The playfield is a fixed 960x540 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 960, height: 540 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Expedition length, in stardates. Warps and landings spend stardates. */
export const STARDATE_MAX = 90;
export const BEACONS_NEEDED = 3;

export const SHIP = {
  radius: 14,
  thrust: 150,
  thrustPerEngine: 45,
  drag: 0.35,
  maxSpeed: 260,
  maxSpeedPerEngine: 40,
};

export const ECONOMY = {
  startCredits: 60,
  startFuel: 100,
  startHull: 100,
  warpFuel: 8,
  warpStardates: 4,
  landingFuel: 2,
  landingStardates: 1,
  thrustFuelPerSecond: 1.0,
  scanRange: 170,
  scanRangePerLevel: 70,
  landRange: 46,
  dataPrice: 3,
  refuelPricePerUnit: 0.5,
  repairPricePerUnit: 0.8,
};

export const UPGRADES = {
  engine: { name: 'Ion Engine Mk.II', base: 120, mult: 1.6, max: 3, desc: '+45 thrust, +40 top speed' },
  scanner: { name: 'Deep Scanner Array', base: 100, mult: 1.6, max: 3, desc: '+70 scan range' },
  tanks: { name: 'Aux Fuel Tanks', base: 90, mult: 1.6, max: 3, desc: '+30 max fuel' },
  shields: { name: 'Ablative Shielding', base: 110, mult: 1.6, max: 3, desc: '+30 max hull, repair 30' },
};

export const PLANET_TYPES = {
  terran: { name: 'Terran', color: '#5fb87a', data: 30, desc: 'Blue-green world, breathable air.' },
  desert: { name: 'Desert', color: '#d9a05b', data: 22, desc: 'Endless dunes, buried ruins.' },
  ocean: { name: 'Ocean', color: '#4f8fd0', data: 28, desc: 'A world with no dry land at all.' },
  ice: { name: 'Ice', color: '#bfe3ea', data: 20, desc: 'Frozen seas under a pale sun.' },
  gas: { name: 'Gas Giant', color: '#d8b48a', data: 18, desc: 'Storm bands wider than moons.' },
  volcanic: { name: 'Volcanic', color: '#d05b3a', data: 26, desc: 'Rivers of lava, ash skies.' },
  barren: { name: 'Barren', color: '#9a938a', data: 12, desc: 'Airless rock, cratered and still.' },
  toxic: { name: 'Toxic', color: '#8fc25b', data: 24, desc: 'Beautiful clouds. Do not breathe them.' },
};

export const ANOMALIES = [
  'Derelict Ark Signal',
  'Ancient Monolith',
  'Crystalline Forest',
  'Subsurface Ocean',
  'Ruined Outpost',
  'Quantum Storm',
  'Singing Caverns',
  'Fossil Reef',
];

export const CREW = [
  {
    id: 'aurora',
    name: 'Capt. Aurora Vane',
    role: 'Captain',
    color: '#e8b64c',
    hair: '#2e2a26',
    skin: '#f2c9a4',
    uniform: '#1d2f57',
    trim: '#e8b64c',
    quote: 'The sector is ours to chart, ladies. Steady as she goes.',
  },
  {
    id: 'selene',
    name: 'Lt. Selene Kurosawa',
    role: 'Navigator',
    color: '#7fb3e8',
    hair: '#1c2733',
    skin: '#f6d7bd',
    uniform: '#24344d',
    trim: '#7fb3e8',
    quote: 'Every star has a lane. I simply refuse to get lost.',
  },
  {
    id: 'mira',
    name: 'Chief Mira Okafor',
    role: 'Engineer',
    color: '#e87f7f',
    hair: '#3a2a1e',
    skin: '#8a5a3b',
    uniform: '#33241f',
    trim: '#e87f7f',
    quote: 'She will hold together. I built her that way, Captain.',
  },
  {
    id: 'ilya',
    name: 'Dr. Ilya Sorren',
    role: 'Xenologist',
    color: '#a98fe8',
    hair: '#e8e2d5',
    skin: '#f2c9a4',
    uniform: '#2c2140',
    trim: '#a98fe8',
    quote: 'Something out here is calling. Science demands we answer.',
  },
];

export const PALETTE = {
  backdrop: '#05070f',
  panel: '#10182b',
  panelEdge: '#2a3d5f',
  text: '#eef1f5',
  muted: '#93a3bd',
  accent: '#e8b64c',
  cyan: '#7fd4e8',
  good: '#7fd48a',
  bad: '#e87f7f',
  fuel: '#e8b64c',
  hull: '#7fd48a',
  data: '#7fb3e8',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'starlight-drift.best';
