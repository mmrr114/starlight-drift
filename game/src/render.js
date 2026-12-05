// Drawing only: the world's state and the current screen in, pixels out. The 960x540
// playfield is scaled to fit the window and centred. All art is code-drawn: starfields,
// planets, the survey ship, and sculpted portraits of the Astraea's officers in
// fully-covering dress uniforms. Clickable buttons are reported through `hotspots`.
import { CREW, ECONOMY, FIELD, FONT, PALETTE, PLANET_TYPES, UPGRADES } from './config.js';
import { createRandom } from './random.js';
import { planetPosition } from './sector.js';
import {
  SCREEN_CODEX, SCREEN_EVENT, SCREEN_FLIGHT, SCREEN_RESULTS, SCREEN_STARMAP, SCREEN_STATION, SCREEN_TITLE,
} from './world.js';

const STARFIELD = (() => {
  const rng = createRandom(99);
  const stars = [];
  for (let i = 0; i < 220; i += 1) {
    stars.push({ x: rng() * FIELD.width, y: rng() * FIELD.height, r: 0.5 + rng() * 1.4, a: 0.25 + rng() * 0.75, tw: rng() * 6.28 });
  }
  return stars;
})();

function crewById(id) {
  return CREW.find((c) => c.id === id) || CREW[0];
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const hotspots = [];
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || ''} ${size}px ${FONT}`.trim());
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  function panel(x, y, w, h, fill) {
    context.fillStyle = fill || PALETTE.panel;
    context.fillRect(x, y, w, h);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  function button(x, y, w, h, label, enabled, action) {
    context.fillStyle = enabled === false ? '#1a2233' : '#1d2f57';
    context.fillRect(x, y, w, h);
    context.strokeStyle = enabled === false ? '#2a3d5f' : PALETTE.accent;
    context.lineWidth = 1;
    context.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    text(label, x + w / 2, y + h / 2 + 5, 15, enabled === false ? PALETTE.muted : PALETTE.text, 'center');
    if (enabled !== false) hotspots.push({ x, y, w, h, action: action || label });
    return { x, y, w, h };
  }

  function starfield(time) {
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    for (const s of STARFIELD) {
      const tw = 0.6 + 0.4 * Math.sin(time * 1.5 + s.tw);
      context.globalAlpha = s.a * tw;
      context.fillStyle = '#dfe8ff';
      context.beginPath();
      context.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawShip(x, y, angle, thrusting, scale) {
    const s = scale || 1;
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.scale(s, s);
    if (thrusting) {
      context.fillStyle = '#ffb347';
      context.beginPath();
      context.moveTo(-14, -5);
      context.lineTo(-24 - Math.random() * 6, 0);
      context.lineTo(-14, 5);
      context.closePath();
      context.fill();
    }
    context.fillStyle = '#dfe8f2';
    context.beginPath();
    context.moveTo(18, 0);
    context.lineTo(-10, -10);
    context.lineTo(-16, -4);
    context.lineTo(-16, 4);
    context.lineTo(-10, 10);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.accent;
    context.fillRect(-14, -2, 20, 4);
    context.fillStyle = '#7fd4e8';
    context.beginPath();
    context.arc(4, 0, 4, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  /** A sculpted bust portrait: face, hairstyle, and a high-collared dress uniform. */
  function drawPortrait(crew, x, y, size) {
    const s = size / 120;
    context.save();
    context.translate(x, y);
    context.scale(s, s);
    // Backdrop disc.
    context.fillStyle = '#0d1526';
    context.beginPath();
    context.arc(60, 60, 58, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = crew.trim;
    context.lineWidth = 2;
    context.stroke();
    context.save();
    context.beginPath();
    context.arc(60, 60, 56, 0, Math.PI * 2);
    context.clip();
    // Uniform shoulders.
    context.fillStyle = crew.uniform;
    context.beginPath();
    context.moveTo(4, 118);
    context.quadraticCurveTo(20, 84, 44, 80);
    context.lineTo(76, 80);
    context.quadraticCurveTo(100, 84, 116, 118);
    context.closePath();
    context.fill();
    // Gold trim, collar, insignia.
    context.strokeStyle = crew.trim;
    context.lineWidth = 2.5;
    context.beginPath();
    context.moveTo(44, 82);
    context.lineTo(60, 96);
    context.lineTo(76, 82);
    context.stroke();
    context.fillStyle = crew.trim;
    context.beginPath();
    context.arc(60, 104, 4, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = crew.trim;
    context.fillRect(20, 92, 14, 2);
    context.fillRect(86, 92, 14, 2);
    // Neck and face.
    context.fillStyle = crew.skin;
    context.fillRect(53, 62, 14, 22);
    context.beginPath();
    context.ellipse(60, 46, 20, 24, 0, 0, Math.PI * 2);
    context.fill();
    // Hair by character.
    context.fillStyle = crew.hair;
    if (crew.id === 'aurora') {
      // Sleek dark bob with a gold pin.
      context.beginPath();
      context.ellipse(60, 34, 22, 16, 0, Math.PI, 0);
      context.fill();
      context.fillRect(38, 34, 8, 26);
      context.fillRect(74, 34, 8, 26);
      context.fillStyle = PALETTE.accent;
      context.beginPath();
      context.arc(80, 30, 3, 0, Math.PI * 2);
      context.fill();
    } else if (crew.id === 'selene') {
      // Long straight black hair, side part.
      context.beginPath();
      context.ellipse(60, 30, 23, 15, 0, Math.PI, 0);
      context.fill();
      context.fillRect(36, 28, 9, 58);
      context.fillRect(75, 28, 9, 58);
      context.fillStyle = crew.trim;
      context.fillRect(52, 20, 16, 3);
    } else if (crew.id === 'mira') {
      // Dark curls in a high bun.
      context.beginPath();
      context.arc(60, 18, 11, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.ellipse(60, 32, 22, 14, 0, Math.PI, 0);
      context.fill();
      context.beginPath();
      context.arc(40, 44, 7, 0, Math.PI * 2);
      context.arc(80, 44, 7, 0, Math.PI * 2);
      context.fill();
    } else {
      // Silver-white long hair, centre part.
      context.beginPath();
      context.ellipse(60, 30, 23, 15, 0, Math.PI, 0);
      context.fill();
      context.fillRect(35, 28, 10, 62);
      context.fillRect(75, 28, 10, 62);
      context.fillStyle = crew.trim;
      context.beginPath();
      context.arc(60, 22, 3, 0, Math.PI * 2);
      context.fill();
    }
    // Eyes, brows, lips.
    context.fillStyle = '#20242e';
    context.beginPath();
    context.ellipse(52, 46, 3.2, 4, 0, 0, Math.PI * 2);
    context.ellipse(68, 46, 3.2, 4, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(53, 44.5, 1.1, 0, Math.PI * 2);
    context.arc(69, 44.5, 1.1, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = crew.hair;
    context.lineWidth = 1.6;
    context.beginPath();
    context.moveTo(48, 39);
    context.lineTo(56, 38);
    context.moveTo(64, 38);
    context.lineTo(72, 39);
    context.stroke();
    context.strokeStyle = '#b25a6b';
    context.lineWidth = 1.6;
    context.beginPath();
    context.moveTo(55, 62);
    context.quadraticCurveTo(60, 64.5, 65, 62);
    context.stroke();
    context.restore();
    context.restore();
  }

  function drawHud(state) {
    panel(0, 0, FIELD.width, 40, 'rgba(13,21,38,0.92)');
    text(`FUEL ${Math.ceil(state.fuel)}/${state.maxFuel}`, 14, 26, 16, PALETTE.fuel, 'left', 'bold');
    text(`HULL ${Math.ceil(state.hull)}/${state.maxHull}`, 150, 26, 16, PALETTE.hull, 'left', 'bold');
    text(`DATA ${state.data}`, 290, 26, 16, PALETTE.data, 'left', 'bold');
    text(`CREDITS ${state.credits}`, 400, 26, 16, PALETTE.accent, 'left', 'bold');
    text(`STARDATE ${state.stardate}/${state.stardateMax}`, 560, 26, 16, PALETTE.text, 'left', 'bold');
    text(`BEACONS ${state.beacons}/${state.beaconsNeeded}`, 740, 26, 16, state.beacons > 0 ? PALETTE.good : PALETTE.muted, 'left', 'bold');
    if (state.message && state.messageT > 0) {
      context.globalAlpha = Math.min(1, state.messageT);
      text(state.message, FIELD.width / 2, 528, 15, PALETTE.text, 'center');
      context.globalAlpha = 1;
    }
  }

  function drawTitle(state, best) {
    starfield(state.time);
    // Hero ship, large, flying up-right clear of the button and the tagline.
    drawShip(255, 215, -0.55, true, 4.4);
    context.fillStyle = 'rgba(127,212,232,0.15)';
    context.beginPath();
    context.arc(255, 215, 110, 0, Math.PI * 2);
    context.fill();
    text('STARLIGHT DRIFT', 480, 120, 54, PALETTE.text, 'center', 'bold');
    text('A S T R A E A   S U R V E Y', 480, 152, 20, PALETTE.accent, 'center');
    text('Chart the sector. Recover the three Lost Ark beacons.', 480, 330, 17, PALETTE.muted, 'center');
    text('Fly with WASD / arrows.  F scan.  L land.  M star map.  C codex.  B dock.', 480, 356, 15, PALETTE.muted, 'center');
    // Crew row.
    const crewX = [300, 420, 540, 660];
    for (let i = 0; i < CREW.length; i += 1) {
      drawPortrait(CREW[i], crewX[i] - 50, 396, 100);
      text(CREW[i].name, crewX[i], 512, 13, PALETTE.text, 'center');
      text(CREW[i].role, crewX[i], 530, 12, PALETTE.muted, 'center');
    }
    button(380, 268, 200, 40, 'Begin Expedition', true, 'start');
    if (best > 0) text(`Best score ${best}`, 480, 250, 15, PALETTE.accent, 'center');
  }

  function drawStarmap(state) {
    starfield(state.time);
    drawHud(state);
    text('STAR MAP — choose a system to warp to', 480, 68, 20, PALETTE.text, 'center', 'bold');
    text('Warp costs 8 fuel and 4 stardates. Gold diamonds hide the Lost Ark beacons.', 480, 92, 14, PALETTE.muted, 'center');
    const systems = state.sector.systems;
    // Lanes.
    context.strokeStyle = 'rgba(127,180,232,0.25)';
    context.lineWidth = 1;
    for (let i = 0; i < systems.length; i += 1) {
      for (let j = i + 1; j < systems.length; j += 1) {
        const a = systems[i].map;
        const b = systems[j].map;
        if (Math.hypot(a.x - b.x, a.y - b.y) < 260) {
          context.beginPath();
          context.moveTo(a.x, a.y);
          context.lineTo(b.x, b.y);
          context.stroke();
        }
      }
    }
    for (const sys of systems) {
      const selected = state.selectedSystem === sys.index;
      const here = state.systemIndex === sys.index;
      context.fillStyle = sys.starColor;
      context.beginPath();
      context.arc(sys.map.x, sys.map.y, selected ? 15 : 11, 0, Math.PI * 2);
      context.fill();
      if (sys.isBeaconSystem) {
        context.strokeStyle = PALETTE.accent;
        context.lineWidth = 2;
        context.beginPath();
        context.moveTo(sys.map.x, sys.map.y - 24);
        context.lineTo(sys.map.x + 7, sys.map.y - 17);
        context.lineTo(sys.map.x, sys.map.y - 10);
        context.lineTo(sys.map.x - 7, sys.map.y - 17);
        context.closePath();
        context.stroke();
      }
      if (here) {
        context.strokeStyle = PALETTE.good;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(sys.map.x, sys.map.y, 20, 0, Math.PI * 2);
        context.stroke();
        text('YOU ARE HERE', sys.map.x, sys.map.y + 34, 11, PALETTE.good, 'center', 'bold');
      }
      if (selected) {
        context.strokeStyle = PALETTE.accent;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(sys.map.x, sys.map.y, 24, 0, Math.PI * 2);
        context.stroke();
      }
      text(sys.name, sys.map.x, sys.map.y + 48, 13, PALETTE.text, 'center');
      hotspots.push({ x: sys.map.x - 26, y: sys.map.y - 26, w: 52, h: 52, action: `system:${sys.index}` });
    }
    const sel = systems[state.selectedSystem];
    panel(20, 440, 560, 84, 'rgba(16,24,43,0.95)');
    text(`${sel.name} system — ${sel.planets.length} planets${sel.isHome ? ' — home of Astraea Station' : ''}${sel.isBeaconSystem ? ' — beacon signal detected' : ''}`, 36, 468, 15, PALETTE.text, 'left');
    text(sel.planets.map((p) => `${p.name} (${PLANET_TYPES[p.type].name})`).join('   '), 36, 492, 13, PALETTE.muted, 'left');
    text('Click a system to select it, then warp. Esc returns to flight.', 36, 512, 12, PALETTE.muted, 'left');
    button(620, 452, 150, 36, state.selectedSystem === state.systemIndex ? 'Already Here' : 'Warp Here', state.selectedSystem !== state.systemIndex, 'warp');
    button(790, 452, 150, 36, 'Back to Flight', true, 'back');
  }

  function drawFlight(state) {
    starfield(state.time);
    const sys = state.sector.systems[state.systemIndex];
    // Star glow.
    const glow = context.createRadialGradient(480, 270, 10, 480, 270, sys.starRadius + 90);
    glow.addColorStop(0, sys.starColor);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    context.globalAlpha = 0.5;
    context.fillStyle = glow;
    context.beginPath();
    context.arc(480, 270, sys.starRadius + 90, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
    context.fillStyle = sys.starColor;
    context.beginPath();
    context.arc(480, 270, sys.starRadius, 0, Math.PI * 2);
    context.fill();
    text(sys.name, 480, 270 + sys.starRadius + 18, 13, PALETTE.muted, 'center');
    // Station in the home system.
    if (sys.isHome) {
      const sx = 480;
      const sy = 270 - 120;
      context.fillStyle = '#c8d4e8';
      context.fillRect(sx - 26, sy - 8, 52, 16);
      context.fillStyle = PALETTE.accent;
      context.fillRect(sx - 8, sy - 16, 16, 8);
      context.fillStyle = '#7fd4e8';
      context.fillRect(sx - 26, sy + 12, 52, 3);
      text('ASTRAEA STATION', sx, sy - 24, 11, PALETTE.text, 'center', 'bold');
      if (state.stationDistance() <= 90) {
        text('Press B to dock', sx, sy + 32, 13, PALETTE.accent, 'center', 'bold');
      }
    }
    // Planets on their orbits.
    for (const planet of sys.planets) {
      const pos = planetPosition(sys, planet, state.time);
      context.strokeStyle = 'rgba(147,163,189,0.25)';
      context.beginPath();
      context.ellipse(480, 270, planet.orbit, planet.orbit * 0.82, 0, 0, Math.PI * 2);
      context.stroke();
      const type = PLANET_TYPES[planet.type];
      context.fillStyle = type.color;
      context.beginPath();
      context.arc(pos.x, pos.y, planet.radius, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(0,0,0,0.25)';
      context.beginPath();
      context.arc(pos.x - planet.radius * 0.3, pos.y - planet.radius * 0.3, planet.radius * 0.55, 0, Math.PI * 2);
      context.fill();
      const scanned = state.scanned.includes(planet.id);
      text(planet.name, pos.x, pos.y - planet.radius - 8, 12, scanned ? PALETTE.good : PALETTE.text, 'center');
      if (planet.beacon && scanned) text('◆ LOST ARK BEACON ◆', pos.x, pos.y + planet.radius + 16, 11, PALETTE.accent, 'center', 'bold');
      else if (planet.anomaly && scanned) text(`Anomaly: ${planet.anomaly}`, pos.x, pos.y + planet.radius + 16, 11, PALETTE.muted, 'center');
      else if (!scanned) text('Unscanned', pos.x, pos.y + planet.radius + 16, 11, PALETTE.muted, 'center');
    }
    const ship = state.ship;
    drawShip(ship.x, ship.y, ship.angle, ship.thrusting, 1);
    drawHud(state);
    text(`${sys.name} system — F scan · L land · M star map · C codex${sys.isHome ? ' · B dock near station' : ''}`, 480, 62, 14, PALETTE.muted, 'center');
  }

  function drawStation(state) {
    starfield(state.time);
    drawHud(state);
    text('ASTRAEA STATION', 480, 70, 26, PALETTE.text, 'center', 'bold');
    text('Home port of the Survey Corps — refuel, repair, sell data, buy upgrades.', 480, 96, 14, PALETTE.muted, 'center');
    drawPortrait(CREW[0], 60, 130, 150);
    text('Capt. Aurora Vane', 135, 300, 14, PALETTE.text, 'center');
    text('"Quartermaster says the coffee is', 135, 330, 13, PALETTE.muted, 'center');
    text('still terrible. The ship, however,', 135, 348, 13, PALETTE.muted, 'center');
    text('is yours to make ready."', 135, 366, 13, PALETTE.muted, 'center');
    // Sell / refuel / repair row.
    button(240, 130, 200, 36, `Sell Data (${state.data} → ${state.data * ECONOMY.dataPrice} cr)`, state.data > 0, 'sell');
    button(240, 176, 200, 36, state.fuel >= state.maxFuel ? 'Refuel (tanks full)' : `Refuel (${Math.ceil((state.maxFuel - state.fuel) * ECONOMY.refuelPricePerUnit)} cr)`, state.fuel < state.maxFuel && state.credits > 0, 'refuel');
    button(240, 222, 200, 36, state.hull >= state.maxHull ? 'Repair Hull (intact)' : `Repair Hull (${Math.ceil((state.maxHull - state.hull) * ECONOMY.repairPricePerUnit)} cr)`, state.hull < state.maxHull && state.credits > 0, 'repair');
    button(240, 268, 200, 36, 'Return to Flight', true, 'back');
    // Upgrades.
    text('SHIP UPGRADES', 480, 150, 18, PALETTE.accent, 'left', 'bold');
    const ids = Object.keys(UPGRADES);
    ids.forEach((id, i) => {
      const def = UPGRADES[id];
      const level = state.upgrades[id];
      const cost = Math.round(def.base * def.mult ** level);
      const y = 176 + i * 62;
      panel(480, y, 440, 54);
      text(`${def.name}  —  Lv ${level}/${def.max}`, 496, y + 22, 15, PALETTE.text, 'left', 'bold');
      text(def.desc, 496, y + 42, 12, PALETTE.muted, 'left');
      if (level < def.max) button(800, y + 10, 104, 34, `Buy ${cost} cr`, state.credits >= cost, `buy:${id}`);
      else text('MAX', 852, y + 32, 14, PALETTE.good, 'center', 'bold');
    });
    text('Upgrades are bought with credits earned from survey data', 480, 440, 13, PALETTE.muted, 'left');
    text('and resource harvests. Warp onward when ready — the beacons wait.', 480, 462, 13, PALETTE.muted, 'left');
  }

  function drawCodex(state) {
    starfield(state.time);
    drawHud(state);
    text('DISCOVERY CODEX', 480, 70, 26, PALETTE.text, 'center', 'bold');
    text(`${state.codex.length} entries logged — every world, anomaly and note the Corps has recorded.`, 480, 96, 14, PALETTE.muted, 'center');
    const entries = state.codex;
    const perCol = 12;
    for (let i = 0; i < Math.min(entries.length, 24); i += 1) {
      const e = entries[i];
      const col = i < perCol ? 0 : 1;
      const row = i % perCol;
      const x = 40 + col * 470;
      const y = 120 + row * 32;
      const color = e.kind === 'beacon' ? PALETTE.accent : e.kind === 'anomaly' ? PALETTE.data : e.kind === 'planet' ? PALETTE.good : PALETTE.muted;
      text(`[${e.kind.toUpperCase()}]`, x, y, 12, color, 'left', 'bold');
      text(e.name, x + 82, y, 13, PALETTE.text, 'left', 'bold');
      text(e.detail, x + 82, y + 14, 11, PALETTE.muted, 'left');
    }
    if (entries.length > 24) text(`…and ${entries.length - 24} more entries.`, 480, 512, 13, PALETTE.muted, 'center');
    button(380, 470, 200, 36, 'Back', true, 'back');
  }

  function drawEvent(state) {
    starfield(state.time);
    const ev = state.event;
    drawHud(state);
    panel(40, 90, 880, 360);
    const crew = crewById(ev.speaker);
    drawPortrait(crew, 70, 120, 150);
    text(crew.name, 145, 300, 14, PALETTE.text, 'center');
    text(crew.role, 145, 318, 12, crew.trim, 'center');
    text(ev.title, 250, 140, 26, PALETTE.accent, 'left', 'bold');
    // Wrap the event text.
    const words = ev.text.split(' ');
    let line = '';
    let y = 178;
    const lines = [];
    for (const w of words) {
      if ((line + ' ' + w).trim().length > 62) {
        lines.push(line.trim());
        line = w;
      } else line += ' ' + w;
    }
    if (line.trim()) lines.push(line.trim());
    for (const l of lines) {
      text(l, 250, y, 15, PALETTE.text, 'left');
      y += 22;
    }
    if (ev.result) {
      const rwords = ev.result.split(' ');
      let rline = '';
      let ry = y + 16;
      const rlines = [];
      for (const w of rwords) {
        if ((rline + ' ' + w).trim().length > 62) {
          rlines.push(rline.trim());
          rline = w;
        } else rline += ' ' + w;
      }
      if (rline.trim()) rlines.push(rline.trim());
      for (const l of rlines) {
        text(l, 250, ry, 15, PALETTE.good, 'left');
        ry += 22;
      }
      button(380, 396, 200, 36, 'Continue', true, 'continue');
    } else {
      ev.options.forEach((opt, i) => {
        const oy = 300 + i * 44;
        button(250, oy, 640, 36, `${i + 1}. ${opt.label} — ${opt.detail}`, true, `option:${i}`);
      });
    }
  }

  function drawResults(state) {
    starfield(state.time);
    const res = state.result;
    const score = res.score;
    const win = res.win;
    panel(180, 40, 600, 460);
    text(win ? 'EXPEDITION COMPLETE' : 'EXPEDITION FAILED', 480, 96, 30, win ? PALETTE.good : PALETTE.bad, 'center', 'bold');
    // Wrap the reason line so it stays inside the panel.
    const rwords = res.reason.split(' ');
    let rline = '';
    let ry = 128;
    const rlines = [];
    for (const w of rwords) {
      if ((rline + ' ' + w).trim().length > 66) {
        rlines.push(rline.trim());
        rline = w;
      } else rline += ' ' + w;
    }
    if (rline.trim()) rlines.push(rline.trim());
    for (const l of rlines) {
      text(l, 480, ry, 14, PALETTE.muted, 'center');
      ry += 20;
    }
    const rows = [
      ['Discoveries logged', `${score.discoveries} × 25`, score.discoveryPoints],
      ['Lost Ark beacons', `${score.beacons} × 500`, score.beaconPoints],
      ['Survey data held', `${score.data} × 2`, score.dataPoints],
      ['Credits', `${score.credits}`, score.credits],
    ];
    if (win) rows.push(['Expedition bonus', '', score.winBonus]);
    let y = 196;
    for (const [label, detail, pts] of rows) {
      text(label, 240, y, 16, PALETTE.text, 'left');
      text(detail, 560, y, 16, PALETTE.muted, 'center');
      text(String(pts), 700, y, 16, PALETTE.text, 'right');
      y += 30;
    }
    context.strokeStyle = PALETTE.panelEdge;
    context.beginPath();
    context.moveTo(240, y);
    context.lineTo(720, y);
    context.stroke();
    y += 34;
    text('FINAL SCORE', 240, y, 18, PALETTE.accent, 'left', 'bold');
    text(String(score.total), 700, y, 24, PALETTE.text, 'right', 'bold');
    text('Scans: ' + state.stats.scans + '   Landings: ' + state.stats.landings + '   Warps: ' + state.stats.warps + '   Stardate: ' + state.stardate + '/' + state.stardateMax, 480, y + 34, 13, PALETTE.muted, 'center');
    button(280, 448, 180, 36, 'New Expedition', true, 'new');
    button(500, 448, 180, 36, 'Title Screen', true, 'title');
  }

  function draw(state, screen, best) {
    hotspots.length = 0;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    context.textBaseline = 'alphabetic';
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_STARMAP) drawStarmap(state);
    else if (screen === SCREEN_FLIGHT) drawFlight(state);
    else if (screen === SCREEN_STATION) drawStation(state);
    else if (screen === SCREEN_CODEX) drawCodex(state);
    else if (screen === SCREEN_EVENT) drawEvent(state);
    else if (screen === SCREEN_RESULTS) drawResults(state);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, hotspots, view };
}
