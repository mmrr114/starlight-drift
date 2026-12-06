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
    ability: { name: 'Inspire', desc: 'Instantly scan every planet in this system', cooldown: 45, key: '1' },
    lines: [
      'Steady as she goes. The Corps does not rush — it arrives.',
      'A captain is only as good as her crew. Mine are the best in the fleet.',
    ],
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
    ability: { name: 'Star Chart', desc: 'Warp to the selected system for free', cooldown: 60, key: '2' },
    lines: [
      'Every star has a lane. I simply refuse to get lost.',
      'Plot it twice, fly it once. That is the whole secret of navigation.',
    ],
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
    ability: { name: 'Patch', desc: 'Emergency repair: restore 30 hull', cooldown: 40, key: '3' },
    lines: [
      'She will hold together. I built her that way, Captain.',
      'A loose bolt is a promise of trouble. I keep no promises like that.',
    ],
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
    ability: { name: 'Decipher', desc: 'Double survey data from the next anomaly scan', cooldown: 35, key: '4' },
    lines: [
      'Something out here is calling. Science demands we answer.',
      'A dead language is only dead until someone bothers to listen.',
    ],
  },
  {
    id: 'lyra',
    name: 'Amb. Lyra Veylara',
    role: 'Alien Liaison',
    color: '#8fe8d8',
    hair: '#cfd6e8',
    skin: '#f0d0c0',
    uniform: '#17384a',
    trim: '#8fe8d8',
    quote: 'My people have sailed these stars for a thousand years. Allow me to introduce you.',
    ability: { name: 'Starlight Accord', desc: 'Ion storms are harmless for 25 seconds', cooldown: 50, key: '5' },
    lines: [
      'My people have sailed these stars for a thousand years. Allow me to introduce you.',
      'The storms sing, Captain. One only needs to know the harmony.',
    ],
  },
  {
    id: 'momo',
    name: 'Lt. Momo Tachibana',
    role: 'Communications',
    color: '#f2a0c8',
    hair: '#e8a34c',
    skin: '#f6d7bd',
    uniform: '#40203a',
    trim: '#f2a0c8',
    quote: 'Comms are clear, Captain! Every frequency is singing today!',
    ability: { name: 'Signal Boost', desc: 'Comms sweep: gain +30 survey data at once', cooldown: 45, key: '6' },
    lines: [
      'Comms are clear, Captain! Every frequency is singing today!',
      'If it broadcasts, I can hear it. If it whispers, I can hear that too!',
    ],
  },
];

/** One rich palette per system theme, carried through map, flight and UI. */
export const SYSTEM_THEMES = {
  ember: { name: 'Ember', glow: '#ff9d5c', nebula: ['#7a2e1d', '#3d1a2e'], accent: '#ffb27f', sky: '#1a0d12' },
  ice: { name: 'Ice', glow: '#8fd4ff', nebula: ['#1d3a5c', '#14263d'], accent: '#8fd4ff', sky: '#0a1220' },
  verdant: { name: 'Verdant', glow: '#8fe89a', nebula: ['#1d4a2e', '#12303a'], accent: '#8fe89a', sky: '#0a1a12' },
  void: { name: 'Void', glow: '#b48fe8', nebula: ['#2e1d4a', '#1a1030'], accent: '#b48fe8', sky: '#0d0a1a' },
};

/** Tuning for the v2 signature systems. */
export const SLINGSHOT = {
  inner: 62, // charge builds inside this distance from the star centre
  outer: 150, // charge decays beyond this distance
  chargeRate: 0.55, // charge per second while in the ring
  decayRate: 0.8, // charge lost per second outside the ring
  burstMult: 1.9, // velocity multiplier on release
  burstCap: 520, // top speed right after a burst
  dataBonus: 15, // survey data per gravity assist
  cooldown: 6, // seconds before another assist can charge
};

export const STORM = {
  damagePerSecond: 5,
  drift: 26, // sideways drift force inside a storm
  coreRadius: 16, // the calm eye holding the data cache
  cacheData: 40,
};

export const DERELICT = {
  dockRange: 48,
  salvageCredits: 30,
  salvageData: 25,
};

/** Tuning for the v3 signature climax — the Ark Guardian encounter. */
export const GUARDIAN = {
  hp: 3, // core strikes needed to defeat it
  volleyEvery: 2.8, // seconds between patterned volleys
  volleySize: 3, // projectiles per volley, plus 0–1 seeded extra
  volleySpeed: 230,
  volleyDamage: 6,
  coreExposedTime: 2.4, // seconds the core stays exposed after each volley
  strikeRange: 150, // distance from the construct inside which the core can be struck
  strikeEvery: 0.6, // seconds between core strikes while in range
  evadeTime: 18, // seconds the minefield run lasts
  evadeMines: 12,
  evadeDataCost: 20, // data lost for choosing to run
  mineDamage: 8,
  fightRewardData: 120,
  fightRewardCredits: 150,
  evadeRewardData: 60,
  evadeRewardCredits: 80,
  dormantHull: 20, // the fight is lost (Guardian goes dormant) at or below this hull
  reengageHull: 60, // hull needed to re-engage a dormant Guardian
  scorePoints: 150,
};

/** One bond scene is worth this many score points once forged. */
export const BOND_POINTS = 10;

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
