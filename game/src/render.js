// Drawing only: the world's state and the current screen in, pixels out. The 960x540
// playfield is scaled to fit the window and centred. All art is code-drawn: layered
// parallax starfields with nebula clouds and galaxies, textured planets with
// terminators and atmosphere rims, a detailed multi-part survey ship, ion storms,
// derelict wrecks, and sculpted portraits of the Astraea's six officers in
// fully-covering dress uniforms. Clickable buttons are reported through `hotspots`.
import { CREW, DERELICT, ECONOMY, FIELD, FONT, GUARDIAN, PALETTE, PLANET_TYPES, SLINGSHOT, STORM, SYSTEM_THEMES, UPGRADES } from './config.js';
import { createRandom } from './random.js';
import { derelictPosition, planetPosition, SHOWPIECE_LABELS, stormPosition } from './sector.js';
import {
  SCREEN_CODEX, SCREEN_EVENT, SCREEN_FLIGHT, SCREEN_RESULTS, SCREEN_STARMAP, SCREEN_STATION, SCREEN_TITLE,
} from './world.js';

// --- colour helpers ----------------------------------------------------------
function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(hexA, hexB, t) {
  const a = hexRgb(hexA);
  const b = hexRgb(hexB);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  // Return hex so the result also works inside rgba().
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function rgba(hex, alpha) {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

// --- seeded backdrop art -----------------------------------------------------
const STAR_LAYERS = (() => {
  const layers = [];
  const defs = [
    { count: 130, size: [0.5, 1.0], alpha: [0.25, 0.6], drift: 2 },
    { count: 80, size: [0.8, 1.6], alpha: [0.4, 0.85], drift: 5 },
    { count: 34, size: [1.4, 2.4], alpha: [0.6, 1], drift: 10 },
  ];
  defs.forEach((def, li) => {
    const rng = createRandom(99 + li * 17);
    const stars = [];
    for (let i = 0; i < def.count; i += 1) {
      stars.push({
        x: rng() * FIELD.width,
        y: rng() * FIELD.height,
        r: def.size[0] + rng() * (def.size[1] - def.size[0]),
        a: def.alpha[0] + rng() * (def.alpha[1] - def.alpha[0]),
        tw: rng() * 6.28,
        tint: rng() < 0.2 ? '#ffd9a0' : rng() < 0.4 ? '#a0c8ff' : '#dfe8ff',
      });
    }
    layers.push({ stars, drift: def.drift });
  });
  return layers;
})();

const NEBULA_CACHE = new Map();
function nebulaFor(themeKey, seedNum) {
  const key = `${themeKey}:${seedNum}`;
  if (NEBULA_CACHE.has(key)) return NEBULA_CACHE.get(key);
  const theme = SYSTEM_THEMES[themeKey] || SYSTEM_THEMES.void;
  const rng = createRandom(seedNum * 31 + 7);
  // Three depth layers: far (wide, faint), mid (mixed with the system glow),
  // near (rich, saturated) — each with its own parallax factor in starfield().
  function layer(count, rMin, rMax, aMin, aMax, glowMix) {
    const blobs = [];
    for (let i = 0; i < count; i += 1) {
      const base = theme.nebula[i % theme.nebula.length];
      blobs.push({
        x: rng() * FIELD.width,
        y: rng() * FIELD.height,
        r: rMin + rng() * (rMax - rMin),
        color: glowMix > 0 ? mix(base, theme.glow, glowMix * rng()) : base,
        a: aMin + rng() * (aMax - aMin),
      });
    }
    return blobs;
  }
  const farBlobs = layer(5, 200, 340, 0.05, 0.10, 0);
  const midBlobs = layer(6, 140, 260, 0.08, 0.16, 0.45);
  const blobs = layer(6, 120, 300, 0.10, 0.22, 0.25);
  // Bright star-forming knots where the near clouds are densest.
  const knots = [];
  for (let i = 0; i < 4; i += 1) {
    const b = blobs[i % blobs.length];
    knots.push({
      x: b.x + (rng() - 0.5) * 80,
      y: b.y + (rng() - 0.5) * 80,
      r: 8 + rng() * 14,
      color: theme.glow,
    });
  }
  // Distant galaxies: small spiral smudges.
  const galaxies = [];
  for (let i = 0; i < 3; i += 1) {
    galaxies.push({
      x: 80 + rng() * (FIELD.width - 160),
      y: 60 + rng() * (FIELD.height - 120),
      r: 16 + rng() * 14,
      rot: rng() * Math.PI,
      color: theme.nebula[(i + 1) % theme.nebula.length],
    });
  }
  const out = { blobs, midBlobs, farBlobs, knots, galaxies };
  NEBULA_CACHE.set(key, out);
  return out;
}

function crewById(id) {
  return CREW.find((c) => c.id === id) || CREW[0];
}

// --- ambient flight density: drifting debris and distant traffic -------------
const DRESSING_CACHE = new Map();
function fieldDressing(seedNum, sysIndex) {
  const key = `${seedNum}:${sysIndex}`;
  if (DRESSING_CACHE.has(key)) return DRESSING_CACHE.get(key);
  const rng = createRandom(seedNum * 7 + sysIndex * 131 + 5);
  const debris = [];
  for (let i = 0; i < 26; i += 1) {
    debris.push({
      x: rng() * FIELD.width,
      y: rng() * FIELD.height,
      r: 1 + rng() * 2.5,
      rot: rng() * Math.PI * 2,
      drift: 2 + rng() * 6,
      phase: rng() * Math.PI * 2,
      shade: 0.25 + rng() * 0.35,
    });
  }
  // Distant traffic: tiny survey and freighter silhouettes on slow lanes.
  const traffic = [];
  for (let i = 0; i < 3; i += 1) {
    traffic.push({
      y: 70 + rng() * 400,
      x0: rng() * 1100,
      speed: (10 + rng() * 18) * (rng() < 0.5 ? 1 : -1),
      scale: 0.28 + rng() * 0.14,
    });
  }
  const out = { debris, traffic };
  DRESSING_CACHE.set(key, out);
  return out;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const hotspots = [];
  const fonts = new Map();
  // Engine-trail particles, visual only, keyed by frame time.
  const trail = [];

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
    // Ornate gold inner trim, carried through HUD, codex, station and events.
    context.strokeStyle = 'rgba(232,182,76,0.4)';
    context.lineWidth = 1;
    context.strokeRect(x + 3.5, y + 3.5, w - 7, h - 7);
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

  /** Layered parallax starfield, nebula clouds and distant galaxies. */
  function starfield(state, themeKey) {
    const theme = SYSTEM_THEMES[themeKey] || SYSTEM_THEMES.void;
    const time = state.time;
    context.fillStyle = theme.sky;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const neb = nebulaFor(themeKey, state.sector ? state.sector.seed || 1 : 1);
    const px = state.ship ? (state.ship.x - 480) * 0.03 : 0;
    const py = state.ship ? (state.ship.y - 270) * 0.03 : 0;
    // Nebula depth layers: far, mid, near — each drifting against the ship at
    // its own parallax, so the clouds feel deep instead of painted on. Each layer
    // breathes slowly, so the sky itself is alive.
    const nebLayers = [
      { list: neb.farBlobs, par: 0.15, breathe: 0.10 },
      { list: neb.midBlobs, par: 0.4, breathe: 0.16 },
      { list: neb.blobs, par: 0.8, breathe: 0.22 },
    ];
    for (const layer of nebLayers) {
      for (let bi = 0; bi < layer.list.length; bi += 1) {
        const b = layer.list[bi];
        const bx = b.x - px * layer.par * 10;
        const by = b.y - py * layer.par * 10;
        const breathe = 1 + layer.breathe * Math.sin(time * 0.35 + bi * 1.7 + layer.par * 9);
        const g = context.createRadialGradient(bx, by, 0, bx, by, b.r * breathe);
        g.addColorStop(0, rgba(b.color, b.a * breathe));
        g.addColorStop(1, rgba(b.color, 0));
        context.fillStyle = g;
        context.fillRect(bx - b.r * breathe, by - b.r * breathe, b.r * 2 * breathe, b.r * 2 * breathe);
      }
    }
    // Star-forming knots: bright cores inside the near clouds.
    for (const k of neb.knots) {
      const kg = context.createRadialGradient(k.x, k.y, 0, k.x, k.y, k.r * 2.4);
      kg.addColorStop(0, rgba(k.color, 0.5));
      kg.addColorStop(1, rgba(k.color, 0));
      context.fillStyle = kg;
      context.fillRect(k.x - k.r * 2.4, k.y - k.r * 2.4, k.r * 4.8, k.r * 4.8);
      context.fillStyle = rgba('#ffffff', 0.55);
      context.beginPath();
      context.arc(k.x, k.y, Math.max(1, k.r * 0.18), 0, Math.PI * 2);
      context.fill();
    }
    for (const gal of neb.galaxies) {
      context.save();
      context.translate(gal.x, gal.y);
      context.rotate(gal.rot);
      context.globalAlpha = 0.16;
      context.fillStyle = gal.color;
      for (let i = 0; i < 3; i += 1) {
        context.beginPath();
        context.ellipse(0, 0, gal.r - i * 5, (gal.r - i * 5) * 0.36, 0, 0, Math.PI * 2);
        context.fill();
      }
      context.restore();
    }
    context.globalAlpha = 1;
    STAR_LAYERS.forEach((layer, li) => {
      const off = (time * layer.drift) % FIELD.width;
      const par = (li + 1) * 0.5;
      for (const s of layer.stars) {
        const tw = 0.6 + 0.4 * Math.sin(time * 1.5 + s.tw);
        let sx = s.x - off - px * par;
        sx = ((sx % FIELD.width) + FIELD.width) % FIELD.width;
        const sy = ((s.y - py * par) % FIELD.height + FIELD.height) % FIELD.height;
        context.globalAlpha = s.a * tw;
        context.fillStyle = s.tint;
        context.beginPath();
        context.arc(sx, sy, s.r, 0, Math.PI * 2);
        context.fill();
        if (li === 2 && s.r > 2) {
          // Cross sparkle on the brightest near stars.
          context.globalAlpha = s.a * tw * 0.5;
          context.fillRect(sx - s.r * 3, sy - 0.5, s.r * 6, 1);
          context.fillRect(sx - 0.5, sy - s.r * 3, 1, s.r * 6);
        }
      }
    });
    // Shooting stars: seeded streaks that cross the sky on their own slow
    // cycles, and one rare comet with a glowing tail, all pure functions of time.
    context.globalAlpha = 1;
    const SHOOTERS = [
      { x0: 120, y0: 60, dx: 0.8, dy: 0.45, period: 11, len: 70 },
      { x0: 700, y0: 40, dx: -0.7, dy: 0.5, period: 17, len: 90 },
      { x0: 420, y0: 20, dx: 0.9, dy: 0.35, period: 23, len: 60 },
      { x0: 900, y0: 150, dx: -0.85, dy: 0.4, period: 29, len: 80 },
    ];
    for (const s of SHOOTERS) {
      const phase = (time % s.period) / s.period;
      if (phase > 0.12) continue; // the streak only lives in the first slice of its cycle
      const prog = phase / 0.12;
      const hx = s.x0 + s.dx * prog * 420;
      const hy = s.y0 + s.dy * prog * 420;
      const fade = Math.sin(prog * Math.PI);
      const tail = context.createLinearGradient(hx, hy, hx - s.dx * s.len, hy - s.dy * s.len);
      tail.addColorStop(0, `rgba(255,255,255,${0.9 * fade})`);
      tail.addColorStop(1, 'rgba(255,255,255,0)');
      context.strokeStyle = tail;
      context.lineWidth = 1.6;
      context.beginPath();
      context.moveTo(hx, hy);
      context.lineTo(hx - s.dx * s.len, hy - s.dy * s.len);
      context.stroke();
      context.fillStyle = `rgba(255,255,255,${0.9 * fade})`;
      context.beginPath();
      context.arc(hx, hy, 1.8, 0, Math.PI * 2);
      context.fill();
    }
    // The comet: one slow diagonal crossing every 47 seconds, head glowing
    // blue-white with a long fading tail.
    {
      const period = 47;
      const phase = (time % period) / period;
      if (phase < 0.55 && phase > 0.02) {
        const prog = (phase - 0.02) / 0.53;
        const hx = -60 + prog * 1080;
        const hy = 470 - prog * 380;
        const fade = Math.sin(prog * Math.PI);
        const cg = context.createRadialGradient(hx, hy, 0, hx, hy, 26);
        cg.addColorStop(0, `rgba(190,225,255,${0.55 * fade})`);
        cg.addColorStop(1, 'rgba(190,225,255,0)');
        context.fillStyle = cg;
        context.beginPath();
        context.arc(hx, hy, 26, 0, Math.PI * 2);
        context.fill();
        const ctail = context.createLinearGradient(hx, hy, hx - 150, hy + 55);
        ctail.addColorStop(0, `rgba(160,200,255,${0.7 * fade})`);
        ctail.addColorStop(1, 'rgba(160,200,255,0)');
        context.strokeStyle = ctail;
        context.lineWidth = 5;
        context.beginPath();
        context.moveTo(hx, hy);
        context.lineTo(hx - 150, hy + 55);
        context.stroke();
        context.fillStyle = `rgba(255,255,255,${0.95 * fade})`;
        context.beginPath();
        context.arc(hx, hy, 3.2, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.globalAlpha = 1;
  }
  function drawPlanetAt(x, y, radius, planet, time, lightAngle) {
    const type = PLANET_TYPES[planet.type] || PLANET_TYPES.barren;
    const r = radius;
    const rng = createRandom(planet.surfaceSeed || 1);
    const lx = Math.cos(lightAngle);
    const ly = Math.sin(lightAngle);
    context.save();
    context.translate(x, y);
    // Atmosphere rim glow.
    context.beginPath();
    context.arc(0, 0, r + 2.5, 0, Math.PI * 2);
    context.strokeStyle = rgba(type.color, 0.55);
    context.lineWidth = 2.5;
    context.stroke();
    context.beginPath();
    context.arc(0, 0, r + 5, 0, Math.PI * 2);
    context.strokeStyle = rgba(type.color, 0.18);
    context.lineWidth = 4;
    context.stroke();
    // Base disc with a light-side gradient.
    const base = context.createRadialGradient(-lx * r * 0.5, -ly * r * 0.5, r * 0.1, 0, 0, r * 1.15);
    base.addColorStop(0, mix(type.color, '#ffffff', 0.45));
    base.addColorStop(0.55, type.color);
    base.addColorStop(1, mix(type.color, '#000000', 0.55));
    context.fillStyle = base;
    context.beginPath();
    context.arc(0, 0, r, 0, Math.PI * 2);
    context.fill();
    // Clip surface detail to the disc.
    context.save();
    context.beginPath();
    context.arc(0, 0, r, 0, Math.PI * 2);
    context.clip();
    if (planet.type === 'gas') {
      // Storm bands.
      for (let i = 0; i < 7; i += 1) {
        const by = -r + (i * 2 * r) / 7 + rng() * 4;
        context.fillStyle = rgba(rng() < 0.5 ? '#ffffff' : '#7a4a28', 0.16 + rng() * 0.14);
        context.fillRect(-r, by, r * 2, r * 0.24 + rng() * 3);
      }
      // Great storm spot.
      context.fillStyle = 'rgba(255,120,70,0.5)';
      context.beginPath();
      context.ellipse(r * 0.25, r * 0.3, r * 0.34, r * 0.18, 0, 0, Math.PI * 2);
      context.fill();
    } else if (planet.type === 'ice') {
      // Ice caps and cracks.
      context.fillStyle = 'rgba(255,255,255,0.75)';
      context.beginPath();
      context.ellipse(0, -r * 0.78, r * 0.95, r * 0.34, 0, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.ellipse(0, r * 0.8, r * 0.9, r * 0.3, 0, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = 'rgba(140,190,220,0.5)';
      context.lineWidth = 1;
      for (let i = 0; i < 4; i += 1) {
        context.beginPath();
        context.moveTo(-r + rng() * r, -r * 0.3 + rng() * r * 0.6);
        context.lineTo(rng() * r, -r * 0.3 + rng() * r * 0.6);
        context.stroke();
      }
      // Aurora curtains shimmering over the poles, rippling with time.
      for (let c = 0; c < 2; c += 1) {
        const poleY = c === 0 ? -r * 0.72 : r * 0.72;
        const hue = c === 0 ? '120,255,170' : '170,140,255';
        const wave = 0.5 + 0.5 * Math.sin(time * 1.4 + c * 2.1);
        context.strokeStyle = `rgba(${hue},${0.28 + wave * 0.22})`;
        context.lineWidth = 3.5;
        context.beginPath();
        for (let x = -r * 0.9; x <= r * 0.9; x += 4) {
          const y = poleY + Math.sin(x * 0.12 + time * 1.8 + c * 3) * r * 0.09;
          if (x === -r * 0.9) context.moveTo(x, y);
          else context.lineTo(x, y);
        }
        context.stroke();
        context.strokeStyle = `rgba(${hue},${0.12 + wave * 0.1})`;
        context.lineWidth = 8;
        context.beginPath();
        for (let x = -r * 0.9; x <= r * 0.9; x += 4) {
          const y = poleY + Math.sin(x * 0.12 + time * 1.8 + c * 3) * r * 0.09;
          if (x === -r * 0.9) context.moveTo(x, y);
          else context.lineTo(x, y);
        }
        context.stroke();
      }
    } else if (planet.type === 'volcanic') {
      // Glowing lava cracks, pulsing with the planet's heat.
      const pulse = 0.65 + 0.35 * Math.sin(time * 2.2 + (planet.surfaceSeed || 1) % 10);
      context.strokeStyle = `rgba(255,110,30,${0.85 * pulse + 0.15})`;
      context.lineWidth = 1.6;
      for (let i = 0; i < 5; i += 1) {
        context.beginPath();
        const sx = -r + rng() * r * 2;
        const sy = -r + rng() * r * 2;
        context.moveTo(sx, sy);
        context.lineTo(sx + (rng() - 0.5) * r, sy + (rng() - 0.5) * r * 0.6);
        context.stroke();
      }
      context.fillStyle = `rgba(255,80,20,${0.35 * pulse + 0.1})`;
      context.beginPath();
      context.arc(r * 0.3, r * 0.25, r * 0.2, 0, Math.PI * 2);
      context.fill();
      // Rising ember particles, seeded, cycling upward forever.
      for (let i = 0; i < 9; i += 1) {
        const ex = -r * 0.8 + rng() * r * 1.6;
        const rise = ((time * (6 + (i % 3) * 3) + i * 23) % (r * 2.4)) - r * 0.4;
        const ey = r * 0.9 - rise;
        if (Math.abs(ex) > r || ey < -r || ey > r) continue;
        const ea = Math.max(0, 0.9 - rise / (r * 2.4));
        context.fillStyle = `rgba(255,${140 + (i % 3) * 30},40,${ea})`;
        context.beginPath();
        context.arc(ex, ey, 1 + (i % 2) * 0.8, 0, Math.PI * 2);
        context.fill();
      }
    } else if (planet.type === 'terran' || planet.type === 'ocean') {
      // Continents / cloud swirls.
      for (let i = 0; i < 5; i += 1) {
        context.fillStyle = planet.type === 'terran' ? 'rgba(70,140,80,0.55)' : 'rgba(40,90,160,0.5)';
        context.beginPath();
        context.ellipse(-r * 0.6 + rng() * r * 1.2, -r * 0.6 + rng() * r * 1.2, r * (0.2 + rng() * 0.25), r * (0.12 + rng() * 0.16), rng() * 3, 0, Math.PI * 2);
        context.fill();
      }
      context.fillStyle = 'rgba(255,255,255,0.35)';
      for (let i = 0; i < 3; i += 1) {
        context.beginPath();
        context.ellipse(-r * 0.5 + rng() * r, -r * 0.5 + rng() * r, r * 0.4, r * 0.08, rng() * 3, 0, Math.PI * 2);
        context.fill();
      }
      if (planet.type === 'ocean') {
        // Moving specular shimmer: a sun-glint that slides across the water.
        const gx = -r * 0.7 + ((time * r * 0.12) % (r * 1.4));
        const glint = context.createRadialGradient(gx, -r * 0.25, 1, gx, -r * 0.25, r * 0.55);
        glint.addColorStop(0, 'rgba(255,255,255,0.5)');
        glint.addColorStop(1, 'rgba(255,255,255,0)');
        context.fillStyle = glint;
        context.beginPath();
        context.ellipse(gx, -r * 0.25, r * 0.55, r * 0.2, 0, 0, Math.PI * 2);
        context.fill();
        for (let i = 0; i < 4; i += 1) {
          const sx = -r * 0.8 + rng() * r * 1.6;
          const sy = -r * 0.5 + rng() * r;
          context.fillStyle = `rgba(255,255,255,${0.25 + 0.35 * Math.abs(Math.sin(time * 2 + i * 1.9))})`;
          context.beginPath();
          context.arc(sx, sy, 1.2, 0, Math.PI * 2);
          context.fill();
        }
      }
    } else {
      // Craters for barren, desert, toxic worlds.
      for (let i = 0; i < 6; i += 1) {
        const cx = -r * 0.7 + rng() * r * 1.4;
        const cy = -r * 0.7 + rng() * r * 1.4;
        const cr = r * (0.08 + rng() * 0.14);
        context.fillStyle = 'rgba(0,0,0,0.22)';
        context.beginPath();
        context.arc(cx, cy, cr, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = 'rgba(255,255,255,0.18)';
        context.lineWidth = 1;
        context.beginPath();
        context.arc(cx, cy, cr, Math.PI * 0.9, Math.PI * 1.7);
        context.stroke();
      }
    }
    // Faceted gem clusters on crystalline worlds, catching the light.
    if (planet.anomaly === 'Crystalline Forest') {
      for (let i = 0; i < 5; i += 1) {
        const gx = -r * 0.7 + rng() * r * 1.4;
        const gy = -r * 0.6 + rng() * r * 1.2;
        const gs = r * (0.1 + rng() * 0.12);
        const sparkle = 0.55 + 0.45 * Math.sin(time * 2.4 + i * 1.3 + (planet.surfaceSeed || 1) % 7);
        context.fillStyle = `rgba(190,225,255,${0.75 * sparkle})`;
        context.beginPath();
        context.moveTo(gx, gy - gs);
        context.lineTo(gx + gs * 0.55, gy);
        context.lineTo(gx, gy + gs * 0.4);
        context.lineTo(gx - gs * 0.55, gy);
        context.closePath();
        context.fill();
        context.fillStyle = `rgba(255,255,255,${0.9 * sparkle})`;
        context.beginPath();
        context.moveTo(gx, gy - gs);
        context.lineTo(gx + gs * 0.55, gy);
        context.lineTo(gx, gy);
        context.closePath();
        context.fill();
      }
    }
    // Terminator: the night side away from the star.
    const term = context.createLinearGradient(-lx * r, -ly * r, lx * r, ly * r);
    term.addColorStop(0, 'rgba(0,0,10,0)');
    term.addColorStop(0.62, 'rgba(0,0,10,0.08)');
    term.addColorStop(1, 'rgba(0,0,10,0.55)');
    context.fillStyle = term;
    context.fillRect(-r, -r, r * 2, r * 2);
    context.restore();
    // Rings: a grand multi-band system, with the ring's shadow cast on the disc.
    if (planet.ring) {
      context.save();
      context.beginPath();
      context.arc(0, 0, r, 0, Math.PI * 2);
      context.clip();
      context.save();
      context.rotate(-0.35);
      context.fillStyle = 'rgba(0,0,0,0.30)';
      context.fillRect(-r * 2, -r * 0.02, r * 4, r * 0.13);
      context.restore();
      context.restore();
      context.save();
      context.rotate(-0.35);
      const bands = [
        { rx: 1.45, alpha: 0.65, w: 2.5 },
        { rx: 1.62, alpha: 0.4, w: 4 },
        { rx: 1.82, alpha: 0.55, w: 2 },
        { rx: 2.0, alpha: 0.22, w: 5 },
      ];
      for (const b of bands) {
        context.strokeStyle = `rgba(225,205,165,${b.alpha})`;
        context.lineWidth = b.w;
        context.beginPath();
        context.ellipse(0, 0, r * b.rx, r * b.rx * 0.26, 0, 0, Math.PI * 2);
        context.stroke();
      }
      context.restore();
    }
    // Moons.
    if (planet.moons) {
      const mrng = createRandom(planet.moonSeed || 3);
      const mAngles = [mrng() * 6.28, mrng() * 6.28];
      for (let i = 0; i < planet.moons; i += 1) {
        const ma = mAngles[i] + time * (0.12 + i * 0.05);
        const mx = Math.cos(ma) * r * 1.9;
        const my = Math.sin(ma) * r * 1.9 * 0.7;
        context.fillStyle = '#c8ccd4';
        context.beginPath();
        context.arc(mx, my, Math.max(2, r * 0.09), 0, Math.PI * 2);
        context.fill();
      }
    }
    context.restore();
  }

  /** The Astraea: a detailed multi-part ship sprite with engine glow and nav lights. */
  function drawShip(x, y, angle, thrusting, scale, time) {
    const s = scale || 1;
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.scale(s, s);
    // Engine trail particles (visual only): layered glow, hot core, sparks.
    if (thrusting) {
      trail.push({ x: -20, y: 0, life: 1, hue: Math.random() < 0.5 ? '#ffb347' : '#7fd4e8', spark: Math.random() < 0.3 });
      if (trail.length > 34) trail.shift();
    }
    for (const p of trail) {
      p.life -= 0.045;
      p.x -= 2.4;
      if (p.life > 0) {
        const a = Math.max(0, p.life);
        const py = p.y + Math.sin(p.life * 20) * 2.5;
        // Soft outer glow.
        context.globalAlpha = a * 0.35;
        context.fillStyle = p.hue;
        context.beginPath();
        context.arc(p.x, py, (2.4 * a + 0.6) * 2.4, 0, Math.PI * 2);
        context.fill();
        // Hot core.
        context.globalAlpha = a * 0.9;
        context.fillStyle = '#fff3c4';
        context.beginPath();
        context.arc(p.x, py, 1.4 * a + 0.4, 0, Math.PI * 2);
        context.fill();
        // Spark cross on the brightest motes.
        if (p.spark) {
          context.globalAlpha = a * 0.8;
          context.fillStyle = '#ffffff';
          const s = 3.5 * a + 1;
          context.fillRect(p.x - s, py - 0.5, s * 2, 1);
          context.fillRect(p.x - 0.5, py - s, 1, s * 2);
        }
      }
    }
    context.globalAlpha = 1;
    // Engine flare.
    if (thrusting) {
      const flick = 1 + Math.sin(time * 31) * 0.18 + Math.random() * 0.12;
      const flare = context.createLinearGradient(-14, 0, -34 * flick, 0);
      flare.addColorStop(0, 'rgba(255,200,90,0.95)');
      flare.addColorStop(0.5, 'rgba(255,120,40,0.6)');
      flare.addColorStop(1, 'rgba(255,80,20,0)');
      context.fillStyle = flare;
      context.beginPath();
      context.moveTo(-14, -6);
      context.lineTo(-34 * flick, 0);
      context.lineTo(-14, 6);
      context.closePath();
      context.fill();
      // Engine glow.
      context.fillStyle = 'rgba(255,180,80,0.5)';
      context.beginPath();
      context.arc(-15, 0, 6, 0, Math.PI * 2);
      context.fill();
    }
    // Rear wings.
    context.fillStyle = '#8fa3bd';
    context.beginPath();
    context.moveTo(-8, -8);
    context.lineTo(-18, -16);
    context.lineTo(-14, -6);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(-8, 8);
    context.lineTo(-18, 16);
    context.lineTo(-14, 6);
    context.closePath();
    context.fill();
    // Hull with shading.
    const hull = context.createLinearGradient(0, -10, 0, 10);
    hull.addColorStop(0, '#f4f8ff');
    hull.addColorStop(0.5, '#dfe8f2');
    hull.addColorStop(1, '#9fb0c4');
    context.fillStyle = hull;
    context.beginPath();
    context.moveTo(19, 0);
    context.lineTo(8, -7);
    context.lineTo(-10, -10);
    context.lineTo(-17, -5);
    context.lineTo(-17, 5);
    context.lineTo(-10, 10);
    context.lineTo(8, 7);
    context.closePath();
    context.fill();
    // Gold spine stripe.
    context.fillStyle = PALETTE.accent;
    context.fillRect(-14, -1.6, 24, 3.2);
    // Cockpit glass.
    const glass = context.createRadialGradient(6, -2, 0.5, 6, 0, 5);
    glass.addColorStop(0, '#d8f4ff');
    glass.addColorStop(0.6, '#5fb8d8');
    glass.addColorStop(1, '#1d5a78');
    context.fillStyle = glass;
    context.beginPath();
    context.ellipse(6, 0, 5.5, 4, 0, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.7)';
    context.lineWidth = 1;
    context.beginPath();
    context.ellipse(6, 0, 5.5, 4, 0, Math.PI * 1.1, Math.PI * 1.6);
    context.stroke();
    // Sensor dish and antenna.
    context.fillStyle = '#c8d4e8';
    context.beginPath();
    context.arc(-6, -8, 2.2, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#c8d4e8';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(-12, -6);
    context.lineTo(-16, -12);
    context.stroke();
    // Blinking nav lights: red port, green starboard.
    const blink = Math.sin(time * 4) > 0;
    context.fillStyle = blink ? '#ff5a5a' : 'rgba(255,90,90,0.25)';
    context.beginPath();
    context.arc(-10, -10, 1.8, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = blink ? '#5aff8a' : 'rgba(90,255,138,0.25)';
    context.beginPath();
    context.arc(-10, 10, 1.8, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  /** A sculpted bust portrait: cel-shaded face, strand-built hair, three-tone eyes. */
  function drawPortrait(crew, x, y, size) {
    const s = size / 120;
    context.save();
    context.translate(x, y);
    context.scale(s, s);
    // Backdrop disc.
    const bg = context.createRadialGradient(60, 48, 6, 60, 60, 58);
    bg.addColorStop(0, mix(crew.uniform, '#ffffff', 0.16));
    bg.addColorStop(1, '#0d1526');
    context.fillStyle = bg;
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
    const hairLight = mix(crew.hair, '#ffffff', 0.35);
    const hairDark = mix(crew.hair, '#000000', 0.35);
    // Cat ears (Momo) behind the hair.
    if (crew.id === 'momo') {
      context.fillStyle = crew.hair;
      context.beginPath();
      context.moveTo(38, 30);
      context.lineTo(32, 8);
      context.lineTo(52, 22);
      context.closePath();
      context.fill();
      context.beginPath();
      context.moveTo(82, 30);
      context.lineTo(88, 8);
      context.lineTo(68, 22);
      context.closePath();
      context.fill();
      context.fillStyle = '#f2a0c8';
      context.beginPath();
      context.moveTo(40, 26);
      context.lineTo(37, 13);
      context.lineTo(48, 22);
      context.closePath();
      context.fill();
      context.beginPath();
      context.moveTo(80, 26);
      context.lineTo(83, 13);
      context.lineTo(72, 22);
      context.closePath();
      context.fill();
    }
    // Elf ears (Lyra) at the sides of the face.
    if (crew.id === 'lyra') {
      context.fillStyle = crew.skin;
      context.beginPath();
      context.moveTo(41, 42);
      context.lineTo(22, 34);
      context.lineTo(40, 52);
      context.closePath();
      context.fill();
      context.beginPath();
      context.moveTo(79, 42);
      context.lineTo(98, 34);
      context.lineTo(80, 52);
      context.closePath();
      context.fill();
      context.fillStyle = 'rgba(180,120,90,0.4)';
      context.beginPath();
      context.moveTo(39, 43);
      context.lineTo(28, 37);
      context.lineTo(38, 49);
      context.closePath();
      context.fill();
      context.beginPath();
      context.moveTo(81, 43);
      context.lineTo(92, 37);
      context.lineTo(82, 49);
      context.closePath();
      context.fill();
    }
    // Uniform shoulders, high collar, gold trim, insignia.
    context.fillStyle = crew.uniform;
    context.beginPath();
    context.moveTo(4, 118);
    context.quadraticCurveTo(20, 84, 44, 80);
    context.lineTo(76, 80);
    context.quadraticCurveTo(100, 84, 116, 118);
    context.closePath();
    context.fill();
    // Shoulder shading.
    context.fillStyle = 'rgba(0,0,0,0.18)';
    context.beginPath();
    context.moveTo(4, 118);
    context.quadraticCurveTo(20, 84, 44, 80);
    context.lineTo(44, 118);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(116, 118);
    context.quadraticCurveTo(100, 84, 76, 80);
    context.lineTo(76, 118);
    context.closePath();
    context.fill();
    // Epaulettes.
    context.fillStyle = crew.trim;
    context.fillRect(18, 88, 16, 3);
    context.fillRect(86, 88, 16, 3);
    // Collar and chest insignia.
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
    context.fillRect(20, 96, 12, 2);
    context.fillRect(88, 96, 12, 2);
    // Neck with jaw shadow.
    context.fillStyle = crew.skin;
    context.fillRect(53, 62, 14, 22);
    context.fillStyle = 'rgba(120,60,40,0.28)';
    context.fillRect(53, 62, 14, 7);
    // Face: cel-shaded ellipse with cheek and jaw planes.
    const face = context.createRadialGradient(54, 38, 4, 60, 46, 26);
    face.addColorStop(0, mix(crew.skin, '#ffffff', 0.14));
    face.addColorStop(0.7, crew.skin);
    face.addColorStop(1, mix(crew.skin, '#8a5a3b', 0.22));
    context.fillStyle = face;
    context.beginPath();
    context.ellipse(60, 46, 20, 24, 0, 0, Math.PI * 2);
    context.fill();
    // Cheek shading planes.
    context.fillStyle = 'rgba(150,70,50,0.10)';
    context.beginPath();
    context.ellipse(44, 52, 5, 9, 0.25, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.ellipse(76, 52, 5, 9, -0.25, 0, Math.PI * 2);
    context.fill();
    // Blush.
    context.fillStyle = 'rgba(240,120,140,0.20)';
    context.beginPath();
    context.ellipse(48, 55, 4.5, 2.6, 0, 0, Math.PI * 2);
    context.ellipse(72, 55, 4.5, 2.6, 0, 0, Math.PI * 2);
    context.fill();
    // Hair by character, strand-built.
    context.fillStyle = crew.hair;
    context.strokeStyle = hairLight;
    context.lineWidth = 2;
    function strand(x1, y1, cx, cy, x2, y2) {
      context.beginPath();
      context.moveTo(x1, y1);
      context.quadraticCurveTo(cx, cy, x2, y2);
      context.stroke();
    }
    if (crew.id === 'aurora') {
      // Sleek dark bob with a gold pin and side strands.
      context.beginPath();
      context.ellipse(60, 32, 23, 16, 0, Math.PI, 0);
      context.fill();
      context.fillRect(37, 32, 9, 28);
      context.fillRect(74, 32, 9, 28);
      context.fillStyle = hairDark;
      context.beginPath();
      context.ellipse(60, 26, 18, 9, 0, Math.PI, 0);
      context.fill();
      strand(46, 30, 42, 44, 44, 58);
      strand(74, 30, 78, 44, 76, 58);
      strand(56, 20, 52, 28, 54, 34);
      // Gold pin.
      context.fillStyle = PALETTE.accent;
      context.beginPath();
      context.arc(80, 28, 3, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = PALETTE.accent;
      context.lineWidth = 1.4;
      context.beginPath();
      context.arc(60, 24, 20, Math.PI * 1.15, Math.PI * 1.85);
      context.stroke();
    } else if (crew.id === 'selene') {
      // Long straight black hair, side part, blue hairpin.
      context.beginPath();
      context.ellipse(60, 30, 23, 15, 0, Math.PI, 0);
      context.fill();
      context.fillRect(36, 28, 9, 60);
      context.fillRect(75, 28, 9, 60);
      context.fillStyle = hairDark;
      context.fillRect(36, 28, 4, 60);
      strand(44, 32, 40, 52, 42, 74);
      strand(76, 32, 80, 52, 78, 74);
      strand(58, 18, 54, 26, 56, 32);
      // Blue hairpin.
      context.fillStyle = crew.trim;
      context.fillRect(50, 19, 20, 3);
      context.beginPath();
      context.arc(70, 20, 2.6, 0, Math.PI * 2);
      context.fill();
    } else if (crew.id === 'mira') {
      // Dark curls in a high bun with gold beads.
      context.beginPath();
      context.arc(60, 16, 11, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.accent;
      context.beginPath();
      context.arc(52, 12, 2, 0, Math.PI * 2);
      context.arc(60, 8, 2, 0, Math.PI * 2);
      context.arc(68, 12, 2, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = crew.hair;
      context.beginPath();
      context.ellipse(60, 32, 22, 14, 0, Math.PI, 0);
      context.fill();
      context.beginPath();
      context.arc(40, 44, 7, 0, Math.PI * 2);
      context.arc(80, 44, 7, 0, Math.PI * 2);
      context.fill();
      strand(48, 30, 44, 40, 46, 50);
      strand(72, 30, 76, 40, 74, 50);
      // Gold earring.
      context.fillStyle = PALETTE.accent;
      context.beginPath();
      context.arc(41, 52, 1.8, 0, Math.PI * 2);
      context.fill();
    } else if (crew.id === 'ilya') {
      // Silver-white long hair, centre part, violet gem circlet.
      context.beginPath();
      context.ellipse(60, 30, 23, 15, 0, Math.PI, 0);
      context.fill();
      context.fillRect(35, 28, 10, 64);
      context.fillRect(75, 28, 10, 64);
      strand(43, 30, 39, 50, 41, 72);
      strand(77, 30, 81, 50, 79, 72);
      strand(55, 18, 51, 26, 53, 33);
      strand(65, 18, 69, 26, 67, 33);
      // Circlet with violet gem.
      context.strokeStyle = '#d8c8f0';
      context.lineWidth = 1.6;
      context.beginPath();
      context.arc(60, 30, 20, Math.PI * 1.2, Math.PI * 1.8);
      context.stroke();
      context.fillStyle = crew.trim;
      context.beginPath();
      context.arc(60, 20, 3.2, 0, Math.PI * 2);
      context.fill();
    } else if (crew.id === 'lyra') {
      // Silver alien hair, long strands, teal circlet.
      context.beginPath();
      context.ellipse(60, 30, 23, 15, 0, Math.PI, 0);
      context.fill();
      context.fillRect(35, 28, 10, 66);
      context.fillRect(75, 28, 10, 66);
      strand(43, 30, 38, 52, 41, 76);
      strand(77, 30, 82, 52, 79, 76);
      strand(54, 18, 50, 28, 53, 36);
      strand(66, 18, 70, 28, 67, 36);
      // Teal circlet with a star gem.
      context.strokeStyle = '#c8f0e8';
      context.lineWidth = 1.6;
      context.beginPath();
      context.arc(60, 30, 20, Math.PI * 1.2, Math.PI * 1.8);
      context.stroke();
      context.fillStyle = crew.trim;
      context.beginPath();
      context.moveTo(60, 14);
      context.lineTo(63, 20);
      context.lineTo(60, 24);
      context.lineTo(57, 20);
      context.closePath();
      context.fill();
    } else {
      // Momo: orange twintails with pink ribbons and a comms headset.
      context.beginPath();
      context.ellipse(60, 30, 22, 15, 0, Math.PI, 0);
      context.fill();
      context.beginPath();
      context.arc(33, 52, 11, 0, Math.PI * 2);
      context.arc(87, 52, 11, 0, Math.PI * 2);
      context.fill();
      context.fillRect(36, 28, 8, 34);
      context.fillRect(76, 28, 8, 34);
      strand(44, 32, 40, 46, 42, 60);
      strand(76, 32, 80, 46, 78, 60);
      // Pink ribbons.
      context.fillStyle = crew.trim;
      context.beginPath();
      context.moveTo(36, 44);
      context.lineTo(28, 40);
      context.lineTo(28, 50);
      context.closePath();
      context.fill();
      context.beginPath();
      context.moveTo(84, 44);
      context.lineTo(92, 40);
      context.lineTo(92, 50);
      context.closePath();
      context.fill();
      // Headset band and mic.
      context.strokeStyle = '#2a2f3a';
      context.lineWidth = 2.4;
      context.beginPath();
      context.arc(60, 34, 21, Math.PI * 1.08, Math.PI * 1.92);
      context.stroke();
      context.strokeStyle = '#2a2f3a';
      context.lineWidth = 1.6;
      context.beginPath();
      context.moveTo(81, 40);
      context.quadraticCurveTo(84, 56, 74, 60);
      context.stroke();
      context.fillStyle = crew.trim;
      context.beginPath();
      context.arc(74, 60, 2.2, 0, Math.PI * 2);
      context.fill();
    }
    // Eyes: three-tone gradient iris with catchlights.
    for (const ex of [52, 68]) {
      const iris = context.createRadialGradient(ex, 45, 0.5, ex, 46, 5);
      iris.addColorStop(0, '#ffffff');
      iris.addColorStop(0.35, mix(crew.color, '#ffffff', 0.35));
      iris.addColorStop(0.75, crew.color);
      iris.addColorStop(1, mix(crew.color, '#000000', 0.5));
      context.fillStyle = iris;
      context.beginPath();
      context.ellipse(ex, 46, 4.4, 5.2, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#14161c';
      context.beginPath();
      context.arc(ex, 46, 2.1, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(ex + 1.4, 43.8, 1.2, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(ex - 1.2, 48, 0.6, 0, Math.PI * 2);
      context.fill();
      // Upper lash line.
      context.strokeStyle = '#20242e';
      context.lineWidth = 1.6;
      context.beginPath();
      context.moveTo(ex - 4.4, 43);
      context.quadraticCurveTo(ex, 40.4, ex + 4.4, 43);
      context.stroke();
    }
    // Brows, nose hint, lips.
    context.strokeStyle = crew.hair;
    context.lineWidth = 1.6;
    context.beginPath();
    context.moveTo(47, 39);
    context.lineTo(56, 38);
    context.moveTo(64, 38);
    context.lineTo(73, 39);
    context.stroke();
    context.strokeStyle = 'rgba(150,90,60,0.5)';
    context.lineWidth = 1.2;
    context.beginPath();
    context.moveTo(60, 50);
    context.lineTo(59, 55);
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

  /** Mini portrait icon for the HUD ability bar, with a cooldown sweep. */
  function drawAbilityIcon(crew, x, y, size, cooldown, ready) {
    drawPortrait(crew, x, y, size);
    if (cooldown > 0) {
      context.fillStyle = 'rgba(5,8,15,0.72)';
      context.beginPath();
      context.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
      context.fill();
      text(String(Math.ceil(cooldown)), x + size / 2, y + size / 2 + 6, 15, PALETTE.text, 'center', 'bold');
    } else if (!ready) {
      context.fillStyle = 'rgba(5,8,15,0.45)';
      context.beginPath();
      context.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawHud(state) {
    panel(0, 0, FIELD.width, 40, 'rgba(13,21,38,0.92)');
    context.fillStyle = 'rgba(232,182,76,0.65)';
    context.fillRect(0, 40, FIELD.width, 1);
    text(`FUEL ${Math.ceil(state.fuel)}/${state.maxFuel}`, 14, 26, 16, PALETTE.fuel, 'left', 'bold');
    text(`HULL ${Math.ceil(state.hull)}/${state.maxHull}`, 150, 26, 16, PALETTE.hull, 'left', 'bold');
    text(`DATA ${state.data}`, 290, 26, 16, PALETTE.data, 'left', 'bold');
    text(`CREDITS ${state.credits}`, 400, 26, 16, PALETTE.accent, 'left', 'bold');
    text(`STARDATE ${state.stardate}/${state.stardateMax}`, 560, 26, 16, PALETTE.text, 'left', 'bold');
    text(`BEACONS ${state.beacons}/${state.beaconsNeeded}`, 740, 26, 16, state.beacons > 0 ? PALETTE.good : PALETTE.muted, 'left', 'bold');
    if (state.message && state.messageT > 0) {
      context.globalAlpha = Math.min(1, state.messageT);
      text(state.message, FIELD.width / 2, 470, 15, PALETTE.text, 'center');
      context.globalAlpha = 1;
    }
  }

  /** Bottom-left ability bar: officer portraits, keys 1–6, cooldowns. */
  function drawAbilities(state) {
    const size = 34;
    const gap = 8;
    let x = 10;
    const y = FIELD.height - size - 8;
    for (let i = 0; i < CREW.length; i += 1) {
      const crew = CREW[i];
      const cd = state.abilities[crew.id] || 0;
      drawAbilityIcon(crew, x, y, size, cd, true);
      context.fillStyle = 'rgba(13,21,38,0.85)';
      context.fillRect(x + size - 12, y + size - 12, 12, 12);
      text(String(i + 1), x + size - 6, y + size - 2, 10, PALETTE.text, 'center', 'bold');
      x += size + gap;
    }
    text('CREW ABILITIES', 10, y - 6, 10, PALETTE.muted, 'left', 'bold');
    // Ready ability names under the icons, first ready one highlighted.
    const ready = CREW.find((c) => (state.abilities[c.id] || 0) <= 0);
    if (ready) text(`${ready.name} — ${ready.ability.name} ready (press ${ready.ability.key})`, 260, FIELD.height - 16, 12, ready.trim, 'left');
    else text('All abilities recharging…', 260, FIELD.height - 16, 12, PALETTE.muted, 'left');
  }

  /** Big discovery banner across the middle of the screen. */
  function drawBanner(state) {
    const fx = state.fx;
    if (!fx.banner || fx.bannerT <= 0) return;
    const alpha = Math.min(1, fx.bannerT / 0.6);
    const pop = 1 + Math.max(0, fx.bannerT - 1.9) * 0.4;
    context.save();
    context.globalAlpha = alpha;
    context.translate(FIELD.width / 2, 150);
    context.scale(pop, pop);
    context.fillStyle = 'rgba(10,14,26,0.82)';
    context.font = `bold 22px ${FONT}`;
    const w = Math.ceil(context.measureText(fx.banner).width) + 36;
    context.fillRect(-w / 2, -22, w, 44);
    // Light sweep: a bright diagonal band gliding across the banner.
    context.save();
    context.beginPath();
    context.rect(-w / 2, -22, w, 44);
    context.clip();
    const sweepX = -w / 2 + ((state.time * 160) % (w + 120)) - 60;
    const sweep = context.createLinearGradient(sweepX - 30, 0, sweepX + 30, 0);
    sweep.addColorStop(0, 'rgba(255,240,200,0)');
    sweep.addColorStop(0.5, 'rgba(255,240,200,0.28)');
    sweep.addColorStop(1, 'rgba(255,240,200,0)');
    context.fillStyle = sweep;
    context.save();
    context.translate(sweepX, 0);
    context.rotate(0.35);
    context.fillRect(-30, -40, 60, 80);
    context.restore();
    context.restore();
    context.strokeStyle = PALETTE.accent;
    context.lineWidth = 2;
    context.strokeRect(-w / 2 + 0.5, -21.5, w - 1, 43);
    text(fx.banner, 0, 8, 22, PALETTE.accent, 'center', 'bold');
    context.restore();
  }

  /** Warp flash: streaks bursting from the centre, a light bloom, plus a white wash. */
  function drawWarpFlash(state) {
    const f = state.fx.warpFlash;
    if (f <= 0) return;
    context.save();
    context.globalAlpha = Math.min(1, f);
    context.strokeStyle = '#cfe8ff';
    context.lineWidth = 2;
    for (let i = 0; i < 32; i += 1) {
      const a = (i / 32) * Math.PI * 2 + state.time * 0.4;
      const r0 = 60 + (1 - f) * 260;
      const r1 = r0 + 40 + f * 120;
      context.globalAlpha = Math.min(1, f) * 0.7;
      context.beginPath();
      context.moveTo(480 + Math.cos(a) * r0, 270 + Math.sin(a) * r0);
      context.lineTo(480 + Math.cos(a) * r1, 270 + Math.sin(a) * r1);
      context.stroke();
    }
    // Warp-in light bloom at the arrival point.
    const bloom = context.createRadialGradient(480, 270, 4, 480, 270, 220);
    bloom.addColorStop(0, `rgba(255,255,255,${0.65 * f})`);
    bloom.addColorStop(0.5, `rgba(160,200,255,${0.25 * f})`);
    bloom.addColorStop(1, 'rgba(160,200,255,0)');
    context.globalAlpha = 1;
    context.fillStyle = bloom;
    context.beginPath();
    context.arc(480, 270, 220, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = f * 0.35;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.restore();
  }

  function drawTitle(state, best) {
    starfield(state, 'void');
    // Hero ship gliding on a slow arc across the title, engine burning.
    const shipX = 480 + Math.sin(state.time * 0.16) * 330;
    const shipY = 222 + Math.sin(state.time * 0.4) * 10;
    context.fillStyle = 'rgba(127,212,232,0.12)';
    context.beginPath();
    context.arc(shipX, shipY, 110, 0, Math.PI * 2);
    context.fill();
    drawShip(shipX, shipY, -0.55, true, 3.4, state.time);
    text('STARLIGHT DRIFT', 480, 88, 54, PALETTE.text, 'center', 'bold');
    text('A S T R A E A   S U R V E Y', 480, 120, 20, PALETTE.accent, 'center');
    text('Six officers. Gravity slingshots. Ion storms. Derelict ships. The Ark Guardian awaits.', 480, 150, 15, PALETTE.cyan, 'center');
    text('Chart the sector. Recover the three Lost Ark beacons.', 480, 312, 17, PALETTE.muted, 'center');
    text('Fly with WASD / arrows.  F scan.  L land.  X board wrecks.  1–6 crew abilities.  M map.  C codex.  B dock.', 480, 338, 14, PALETTE.muted, 'center');
    // Six-officer crew row, gently bobbing, each portrait rim-lit in her colour.
    const crewX = [100, 252, 404, 556, 708, 860];
    for (let i = 0; i < CREW.length; i += 1) {
      const bob = Math.sin(state.time * 1.2 + i * 0.9) * 3;
      drawPortrait(CREW[i], crewX[i] - 46, 372 + bob, 92);
      const rim = 0.35 + 0.3 * Math.sin(state.time * 2 + i * 1.1);
      context.strokeStyle = rgba(CREW[i].trim, rim);
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(crewX[i], 372 + bob + 46, 47, Math.PI * 0.9, Math.PI * 1.7);
      context.stroke();
      text(CREW[i].name, crewX[i], 486 + bob, 12, PALETTE.text, 'center');
      text(CREW[i].role, crewX[i], 503 + bob, 11, PALETTE.muted, 'center');
    }
    button(380, 256, 200, 40, 'Begin Expedition', true, 'start');
    if (best > 0) text(`Best score ${best}`, 946, 30, 15, PALETTE.accent, 'right', 'bold');
  }

  function drawStarmap(state) {
    starfield(state, state.sector.systems[state.systemIndex].theme);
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
      const sysTheme = SYSTEM_THEMES[sys.theme];
      // Theme halo.
      context.fillStyle = rgba(sysTheme.glow, 0.16);
      context.beginPath();
      context.arc(sys.map.x, sys.map.y, 26, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = sys.starColor;
      context.beginPath();
      context.arc(sys.map.x, sys.map.y, selected ? 15 : 11, 0, Math.PI * 2);
      context.fill();
      // Showpiece systems wear a coloured halo and a wonder label.
      if (sys.showpiece) {
        const sp = SHOWPIECE_LABELS[sys.showpiece];
        context.strokeStyle = sp.color;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(sys.map.x, sys.map.y, 30, 0, Math.PI * 2);
        context.stroke();
        context.strokeStyle = rgba(sp.color, 0.35);
        context.beginPath();
        context.arc(sys.map.x, sys.map.y, 35, state.time * 0.3, state.time * 0.3 + 1.4);
        context.stroke();
        text(`◆ ${sp.short}`, sys.map.x, sys.map.y + 62, 10, sp.color, 'center', 'bold');
      }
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
      if (sys.storms.length > 0) {
        text('⚡', sys.map.x + 18, sys.map.y - 14, 12, '#b48fe8', 'center');
      }
      if (sys.derelicts.length > 0) {
        text('✦', sys.map.x - 18, sys.map.y - 14, 12, PALETTE.muted, 'center');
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
    const selTheme = SYSTEM_THEMES[sel.theme];
    const selSp = sel.showpiece ? SHOWPIECE_LABELS[sel.showpiece] : null;
    panel(20, 440, 560, 84, 'rgba(16,24,43,0.95)');
    text(`${sel.name} system — ${sel.planets.length} planets — ${selTheme.name} sector${sel.isHome ? ' — home of Astraea Station' : ''}${sel.isBeaconSystem ? ' — beacon signal detected' : ''}${selSp ? ` — ◆ ${selSp.name}` : ''}`, 36, 468, 15, PALETTE.text, 'left');
    text(sel.planets.map((p) => `${p.name} (${PLANET_TYPES[p.type].name})`).join('   '), 36, 492, 13, PALETTE.muted, 'left');
    text(`⚡ ${sel.storms.length} ion storm${sel.storms.length === 1 ? '' : 's'}   ✦ ${sel.derelicts.length} derelict${sel.derelicts.length === 1 ? '' : 's'} — click a system, then warp. Esc returns to flight.`, 36, 512, 12, selTheme.accent, 'left');
    button(620, 452, 150, 36, state.selectedSystem === state.systemIndex ? 'Already Here' : 'Warp Here', state.selectedSystem !== state.systemIndex, 'warp');
    button(790, 452, 150, 36, 'Back to Flight', true, 'back');
  }

  /** The Ark Guardian (or pirate ambush fleet): construct, volleys, mines. */
  function drawGuardian(state) {
    const g = state.guardian;
    if (!g || g.systemIndex !== state.systemIndex) return;
    if (g.phase === 'choice') return; // the choice event covers the screen
    const dormant = g.phase === 'dormant';
    const pulse = 0.7 + 0.3 * Math.sin(state.time * 3);
    // Letterbox first, so the encounter's labels sit on top of the bars.
    if (g.phase === 'fight' || g.phase === 'evade') {
      context.fillStyle = '#000000';
      context.fillRect(0, 0, FIELD.width, 34);
      context.fillRect(0, FIELD.height - 34, FIELD.width, 34);
    }
    context.save();
    if (dormant) context.globalAlpha = 0.45;
    if (g.kind === 'guardian') {
      // Menace glow.
      const glow = context.createRadialGradient(g.x, g.y, 10, g.x, g.y, 120);
      glow.addColorStop(0, rgba('#ffb347', dormant ? 0.06 : 0.22 * pulse));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(g.x, g.y, 120, 0, Math.PI * 2);
      context.fill();
      // Rotating outer ring.
      context.save();
      context.translate(g.x, g.y);
      context.rotate(state.time * 0.15);
      context.strokeStyle = 'rgba(200,180,140,0.6)';
      context.lineWidth = 3;
      context.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        const hx = Math.cos(a) * 64;
        const hy = Math.sin(a) * 64;
        if (i === 0) context.moveTo(hx, hy);
        else context.lineTo(hx, hy);
      }
      context.closePath();
      context.stroke();
      context.restore();
      // Hexagonal war-hull with gold trim.
      context.save();
      context.translate(g.x, g.y);
      context.fillStyle = '#3a3a46';
      context.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const hx = Math.cos(a) * 52;
        const hy = Math.sin(a) * 52;
        if (i === 0) context.moveTo(hx, hy);
        else context.lineTo(hx, hy);
      }
      context.closePath();
      context.fill();
      context.strokeStyle = PALETTE.accent;
      context.lineWidth = 2;
      context.stroke();
      // Gun barrels.
      context.strokeStyle = '#8a8a9a';
      context.lineWidth = 4;
      for (const ba of [-0.5, 0.5, Math.PI]) {
        context.beginPath();
        context.moveTo(Math.cos(ba) * 40, Math.sin(ba) * 40);
        context.lineTo(Math.cos(ba) * 66, Math.sin(ba) * 66);
        context.stroke();
      }
      // The exposed core: burning gold while open, sullen red while closed.
      const coreR = g.coreExposed ? 17 + Math.sin(state.time * 9) * 3 : 13;
      const coreGlow = context.createRadialGradient(0, 0, 2, 0, 0, coreR + 16);
      coreGlow.addColorStop(0, g.coreExposed ? 'rgba(255,190,80,0.95)' : 'rgba(255,70,50,0.55)');
      coreGlow.addColorStop(1, 'rgba(0,0,0,0)');
      context.fillStyle = coreGlow;
      context.beginPath();
      context.arc(0, 0, coreR + 16, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = g.coreExposed ? '#ffd27f' : '#a03028';
      context.beginPath();
      context.arc(0, 0, coreR, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#fff3c4';
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(0, 0, coreR, 0, Math.PI * 2);
      context.stroke();
      // Core pulse: expanding rings while the core is exposed.
      if (g.coreExposed) {
        for (let i = 0; i < 2; i += 1) {
          const pr = ((state.time * 55 + i * 32) % 64) + coreR + 4;
          context.strokeStyle = `rgba(255,190,80,${0.55 * (1 - (pr - coreR - 4) / 64)})`;
          context.lineWidth = 2;
          context.beginPath();
          context.arc(0, 0, pr, 0, Math.PI * 2);
          context.stroke();
        }
      }
      context.restore();
    } else {
      // Pirate ambush: the captain's raider, circled by two escorts.
      const cx = g.x;
      const cy = g.y;
      for (let i = 0; i < 2; i += 1) {
        const a = state.time * 0.3 + i * Math.PI;
        const ex = cx + Math.cos(a) * 72;
        const ey = cy + Math.sin(a) * 72 * 0.8;
        context.save();
        context.translate(ex, ey);
        context.rotate(a + Math.PI / 2);
        context.fillStyle = '#5a2028';
        context.beginPath();
        context.moveTo(16, 0);
        context.lineTo(-11, -8);
        context.lineTo(-7, 0);
        context.lineTo(-11, 8);
        context.closePath();
        context.fill();
        context.fillStyle = '#e8b64c';
        context.beginPath();
        context.arc(2, 0, 2.5, 0, Math.PI * 2);
        context.fill();
        context.restore();
      }
      context.save();
      context.translate(cx, cy);
      context.rotate(Math.sin(state.time * 0.4) * 0.15);
      const cg = context.createRadialGradient(0, 0, 4, 0, 0, 60);
      cg.addColorStop(0, rgba('#ff5a5a', dormant ? 0.05 : 0.25 * pulse));
      cg.addColorStop(1, 'rgba(0,0,0,0)');
      context.fillStyle = cg;
      context.beginPath();
      context.arc(0, 0, 60, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#6e2430';
      context.beginPath();
      context.moveTo(36, 0);
      context.lineTo(-19, -19);
      context.lineTo(-30, -7);
      context.lineTo(-30, 7);
      context.lineTo(-19, 19);
      context.closePath();
      context.fill();
      context.strokeStyle = '#e8b64c';
      context.lineWidth = 2;
      context.stroke();
      context.fillStyle = '#ffd27f';
      context.beginPath();
      context.arc(8, 0, 7, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    context.restore();
    // Annotations over everything: name above, core pips and the exposed-core
    // call stacked clear of the construct (above it when it sits low).
    const low = g.y + 82 > 498;
    const labelColor = g.kind === 'guardian' ? '#ffb347' : '#ff8a8a';
    text(g.name.toUpperCase(), g.x, low ? g.y - 118 : g.y - 82, 14, labelColor, 'center', 'bold');
    const pipY = low ? g.y - 96 : g.y + 82;
    for (let i = 0; i < GUARDIAN.hp; i += 1) {
      const filled = i < g.hp;
      context.fillStyle = filled ? (g.kind === 'guardian' ? '#ffb347' : '#ff5a5a') : 'rgba(255,179,71,0.2)';
      context.save();
      context.translate(g.x - 22 + i * 22, pipY);
      context.rotate(Math.PI / 4);
      context.fillRect(-6, -6, 12, 12);
      context.restore();
    }
    if (g.coreExposed) text('CORE EXPOSED — STRIKE NOW', g.x, low ? g.y - 74 : g.y + 102, 13, '#ffd27f', 'center', 'bold');
    if (dormant) {
      text('DORMANT — repair above 60 hull to re-engage', g.x, low ? g.y - 74 : g.y + 102, 12, PALETTE.muted, 'center', 'bold');
    }
    // Volley projectiles: burning orbs with long glow trails.
    for (const p of g.volley) {
      const trailGrad = context.createLinearGradient(p.x - p.vx * 0.14, p.y - p.vy * 0.14, p.x, p.y);
      trailGrad.addColorStop(0, 'rgba(255,120,40,0)');
      trailGrad.addColorStop(1, 'rgba(255,180,80,0.85)');
      context.strokeStyle = trailGrad;
      context.lineWidth = 3.5;
      context.beginPath();
      context.moveTo(p.x - p.vx * 0.14, p.y - p.vy * 0.14);
      context.lineTo(p.x, p.y);
      context.stroke();
      const pg = context.createRadialGradient(p.x, p.y, 1, p.x, p.y, 14);
      pg.addColorStop(0, 'rgba(255,220,140,0.95)');
      pg.addColorStop(0.4, 'rgba(255,120,40,0.7)');
      pg.addColorStop(1, 'rgba(255,80,20,0)');
      context.fillStyle = pg;
      context.beginPath();
      context.arc(p.x, p.y, 14, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#fff3c4';
      context.beginPath();
      context.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
      context.fill();
    }
    // Mines, while the evade run is on.
    if (g.phase === 'evade') {
      for (const m of g.mines) {
        const blink = Math.sin(state.time * 5 + m.x) > 0;
        context.save();
        context.translate(m.x, m.y);
        context.rotate(state.time * 0.6 + m.y);
        context.strokeStyle = blink ? '#ff5a5a' : 'rgba(255,90,90,0.5)';
        context.lineWidth = 2;
        for (let i = 0; i < 4; i += 1) {
          const a = (i / 4) * Math.PI;
          context.beginPath();
          context.moveTo(Math.cos(a) * -8, Math.sin(a) * -8);
          context.lineTo(Math.cos(a) * 8, Math.sin(a) * 8);
          context.stroke();
        }
        context.fillStyle = '#3a2a2e';
        context.beginPath();
        context.arc(0, 0, 7, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = blink ? '#ff5a5a' : 'rgba(255,90,90,0.4)';
        context.beginPath();
        context.arc(0, 0, 2.5, 0, Math.PI * 2);
        context.fill();
        context.restore();
      }
      text(`ESCAPE — ${Math.ceil(g.evadeT)}s — THREAD THE MINES`, 480, 100, 15, '#ff8a8a', 'center', 'bold');
    }
  }

  /** Planet-surface landing panorama: horizon, landed Astraea, officer cut-in. */
  function drawSurface(state) {
    const s = state.surface;
    const planet = s.planet;
    const type = PLANET_TYPES[planet.type] || PLANET_TYPES.barren;
    const ev = state.event;
    const crew = ev ? crewById(ev.speaker) : CREW[0];
    const rng = createRandom(planet.surfaceSeed || 1);
    // Sky in the planet's palette.
    const sky = context.createLinearGradient(0, 0, 0, FIELD.height);
    sky.addColorStop(0, mix(type.color, '#0a0a18', 0.2));
    sky.addColorStop(0.55, mix(type.color, '#141428', 0.5));
    sky.addColorStop(1, '#0a0a18');
    context.fillStyle = sky;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Sun and faint high stars.
    const sunX = 740;
    const sunY = 92;
    const sg = context.createRadialGradient(sunX, sunY, 4, sunX, sunY, 70);
    sg.addColorStop(0, '#fff8e0');
    sg.addColorStop(0.4, mix(type.color, '#ffffff', 0.55));
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = sg;
    context.beginPath();
    context.arc(sunX, sunY, 70, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 24; i += 1) {
      const sx = rng() * FIELD.width;
      const sy = rng() * 150;
      context.globalAlpha = 0.25 + rng() * 0.4;
      context.fillRect(sx, sy, 1.4, 1.4);
    }
    context.globalAlpha = 1;
    // Layered horizon ridges, seeded per planet.
    function ridge(baseY, amp, color, phase) {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(0, FIELD.height);
      for (let x = 0; x <= FIELD.width; x += 16) {
        const y = baseY + Math.sin(x * 0.011 + phase) * amp + Math.sin(x * 0.027 + phase * 2) * amp * 0.45;
        context.lineTo(x, y);
      }
      context.lineTo(FIELD.width, FIELD.height);
      context.closePath();
      context.fill();
    }
    ridge(330, 26, mix(type.color, '#000000', 0.62), 1.3);
    ridge(392, 20, mix(type.color, '#000000', 0.42), 4.1);
    ridge(448, 14, mix(type.color, '#000000', 0.18), 2.6);
    // Ground texture: pebbles and crystals in the planet palette.
    for (let i = 0; i < 40; i += 1) {
      const gx = rng() * FIELD.width;
      const gy = 452 + rng() * 80;
      context.fillStyle = rng() < 0.3 ? rgba(type.color, 0.7) : 'rgba(0,0,0,0.3)';
      context.beginPath();
      context.arc(gx, gy, 1.5 + rng() * 3, 0, Math.PI * 2);
      context.fill();
    }
    // A few crystal spires catching the sun.
    for (let i = 0; i < 5; i += 1) {
      const cx = 90 + rng() * 780;
      const ch = 18 + rng() * 26;
      context.fillStyle = rgba(mix(type.color, '#ffffff', 0.35), 0.85);
      context.beginPath();
      context.moveTo(cx - 7, 470);
      context.lineTo(cx, 470 - ch);
      context.lineTo(cx + 7, 470);
      context.closePath();
      context.fill();
    }
    // Animated life, per planet type: aurora over ice, ember fall over lava,
    // drifting clouds everywhere, spores over living worlds.
    const sTime = state.time;
    if (planet.type === 'ice') {
      for (let c = 0; c < 2; c += 1) {
        const hue = c === 0 ? '120,255,170' : '170,140,255';
        context.strokeStyle = `rgba(${hue},${0.3 + 0.15 * Math.sin(sTime * 1.3 + c * 2)})`;
        context.lineWidth = 6;
        context.beginPath();
        for (let x = 0; x <= FIELD.width; x += 8) {
          const y = 90 + c * 46 + Math.sin(x * 0.012 + sTime * 0.9 + c * 3) * 22;
          if (x === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        }
        context.stroke();
      }
    }
    if (planet.type === 'volcanic') {
      const erng = createRandom((planet.surfaceSeed || 1) * 3 + 11);
      for (let i = 0; i < 26; i += 1) {
        const ex = erng() * FIELD.width;
        const ey = (sTime * (14 + (i % 4) * 6) + i * 47) % 540;
        context.fillStyle = `rgba(255,${120 + (i % 3) * 40},40,0.75)`;
        context.beginPath();
        context.arc(ex + Math.sin(sTime + i) * 8, ey, 1.6, 0, Math.PI * 2);
        context.fill();
      }
    }
    for (let i = 0; i < 5; i += 1) {
      const cx = ((i * 211 + sTime * (6 + i * 2)) % 1100) - 70;
      const cy = 60 + i * 42;
      context.fillStyle = 'rgba(255,255,255,0.07)';
      context.beginPath();
      context.ellipse(cx, cy, 90 + i * 12, 12 + (i % 3) * 4, 0, 0, Math.PI * 2);
      context.fill();
    }
    if (planet.type === 'terran' || planet.type === 'ocean') {
      const frng = createRandom((planet.surfaceSeed || 1) * 5 + 3);
      for (let i = 0; i < 16; i += 1) {
        const fx = frng() * FIELD.width;
        const fy = 380 + frng() * 120;
        const fa = 0.3 + 0.5 * Math.abs(Math.sin(sTime * 1.6 + i * 1.7));
        context.fillStyle = `rgba(200,255,170,${fa})`;
        context.beginPath();
        context.arc(fx + Math.sin(sTime * 0.7 + i * 2) * 10, fy + Math.cos(sTime * 0.5 + i) * 6, 1.8, 0, Math.PI * 2);
        context.fill();
      }
    }
    // The Astraea, landed on the near ridge, ramp down.
    const groundY = 448 + Math.sin(480 * 0.011 + 2.6) * 14 + Math.sin(480 * 0.027 + 5.2) * 14 * 0.45;
    context.save();
    context.translate(480, groundY);
    context.strokeStyle = '#8fa3bd';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(-10, -26);
    context.lineTo(-16, 0);
    context.moveTo(10, -26);
    context.lineTo(16, 0);
    context.stroke();
    context.restore();
    drawShip(480, groundY - 30, 0, false, 2.4, state.time);
    // Officer cut-in with the landing line, haloed in her own colour.
    context.fillStyle = '#000000';
    context.fillRect(0, 0, FIELD.width, 34);
    context.fillRect(0, FIELD.height - 34, FIELD.width, 34);
    const pg = context.createRadialGradient(823, 171, 6, 823, 171, 110);
    pg.addColorStop(0, rgba(crew.trim, 0.3));
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = pg;
    context.fillRect(713, 61, 220, 220);
    drawPortrait(crew, 748, 96, 150);
    context.fillStyle = 'rgba(10,14,26,0.85)';
    context.fillRect(748, 246, 150, 20);
    text(crew.name, 823, 260, 11, crew.trim, 'center');
    text(`TOUCHDOWN — ${planet.name}`, 480, 62, 24, PALETTE.accent, 'center', 'bold');
    const line = (ev && ev.quote) || crew.quote;
    const words = line.split(' ');
    let lline = '';
    let ly = 92;
    const llines = [];
    for (const w of words) {
      if ((lline + ' ' + w).trim().length > 52) {
        llines.push(lline.trim());
        lline = w;
      } else lline += ' ' + w;
    }
    if (lline.trim()) llines.push(lline.trim());
    for (const l of llines.slice(0, 2)) {
      text(`"${l}${l === llines[llines.length - 1] ? '"' : ''}`, 480, ly, 15, crew.trim, 'center');
      ly += 20;
    }
    drawBanner(state);
    button(380, 464, 200, 36, 'Touchdown — Continue', true, 'surface');
  }

  /** A bond scene: two portraits and their lines, letterboxed. */
  function drawBondEvent(state) {
    const ev = state.event;
    starfield(state, 'void');
    drawHud(state);
    context.fillStyle = '#000000';
    context.fillRect(0, 0, FIELD.width, 34);
    context.fillRect(0, FIELD.height - 34, FIELD.width, 34);
    text(ev.title, 480, 66, 24, '#f2a0c8', 'center', 'bold');
    const left = crewById(ev.pair[0]);
    const right = crewById(ev.pair[1]);
    for (const [officer, px] of [[left, 305], [right, 655]]) {
      const bg = context.createRadialGradient(px, 157, 6, px, 157, 100);
      bg.addColorStop(0, rgba(officer.trim, 0.28));
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      context.fillStyle = bg;
      context.fillRect(px - 100, 57, 200, 200);
    }
    drawPortrait(left, 240, 92, 130);
    drawPortrait(right, 590, 92, 130);
    text(left.name, 305, 240, 13, PALETTE.text, 'center');
    text(left.role, 305, 258, 12, left.trim, 'center');
    text(right.name, 655, 240, 13, PALETTE.text, 'center');
    text(right.role, 655, 258, 12, right.trim, 'center');
    let y = 292;
    for (const line of ev.lines) {
      const who = crewById(line.who);
      const words = line.text.split(' ');
      let lline = '';
      const llines = [];
      for (const w of words) {
        if ((lline + ' ' + w).trim().length > 74) {
          llines.push(lline.trim());
          lline = w;
        } else lline += ' ' + w;
      }
      if (lline.trim()) llines.push(lline.trim());
      for (const l of llines) {
        text(`${who.name.split(' ').slice(-1)[0]}: ${l}`, 120, y, 14, who.trim, 'left');
        y += 20;
      }
      y += 4;
    }
    if (ev.result) {
      text(ev.result, 480, y + 8, 13, PALETTE.good, 'center');
      button(380, 470, 200, 36, 'Continue', true, 'continue');
    } else {
      button(380, 470, 200, 36, 'Continue', true, 'option:0');
    }
  }

  /** The Nyx black hole: event horizon, glowing accretion disk, bent starlight ring, infall. */
  function drawBlackHole(state, sys) {
    const cx = 480;
    const cy = 270;
    const time = state.time;
    // Deep gravitational glow.
    const glow = context.createRadialGradient(cx, cy, 10, cx, cy, sys.starRadius + 150);
    glow.addColorStop(0, 'rgba(255,180,90,0.5)');
    glow.addColorStop(0.45, 'rgba(180,90,220,0.22)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    context.globalAlpha = 0.85;
    context.fillStyle = glow;
    context.beginPath();
    context.arc(cx, cy, sys.starRadius + 150, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
    // Light-bent starfield ring: bright points bent around the horizon.
    for (let i = 0; i < 26; i += 1) {
      const a = (i / 26) * Math.PI * 2 + time * 0.05;
      const rr = sys.starRadius + 62 + Math.sin(i * 2.7) * 8;
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(time * 1.5 + i));
      context.globalAlpha = tw * 0.9;
      context.fillStyle = i % 3 === 0 ? '#ffd27f' : '#dfe8ff';
      context.beginPath();
      context.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.9, 1.6, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    // Accretion disk: glowing spiral bands, tilted, slowly turning.
    context.save();
    context.translate(cx, cy);
    context.rotate(-0.28 + time * 0.02);
    context.globalCompositeOperation = 'lighter';
    const bands = [
      { rx: 52, c: '#fff3c4', a: 0.95, w: 7 },
      { rx: 66, c: '#ffd27f', a: 0.85, w: 10 },
      { rx: 84, c: '#ff9d3c', a: 0.7, w: 12 },
      { rx: 104, c: '#ff5a2a', a: 0.45, w: 14 },
      { rx: 124, c: '#b45a8a', a: 0.28, w: 16 },
    ];
    for (const b of bands) {
      context.strokeStyle = rgba(b.c, b.a);
      context.lineWidth = b.w;
      context.beginPath();
      context.ellipse(0, 0, b.rx, b.rx * 0.3, 0, 0, Math.PI * 2);
      context.stroke();
    }
    // Doppler-brightened near side: the approaching edge burns brighter.
    context.strokeStyle = 'rgba(255,240,200,0.9)';
    context.lineWidth = 5;
    context.beginPath();
    context.ellipse(0, 0, 66, 66 * 0.3, 0, Math.PI * 0.15, Math.PI * 0.85);
    context.stroke();
    context.restore();
    context.globalCompositeOperation = 'source-over';
    // Infall particles spiralling into the horizon.
    const irng = createRandom(4242 + sys.index * 77);
    for (let i = 0; i < 22; i += 1) {
      const a0 = irng() * Math.PI * 2;
      const speed = 6 + irng() * 10;
      const rr = 130 - ((time * speed + irng() * 90) % 95);
      const a = a0 + time * 0.25;
      const fade = Math.max(0, (rr - sys.starRadius - 4) / 60);
      context.globalAlpha = 0.75 * fade;
      context.fillStyle = irng() < 0.5 ? '#ffd27f' : '#cfe8ff';
      context.beginPath();
      context.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.32, 1.5, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    // The event horizon itself: perfect black, ringed by the photon sphere.
    context.fillStyle = '#000000';
    context.beginPath();
    context.arc(cx, cy, sys.starRadius, 0, Math.PI * 2);
    context.fill();
    const photon = 0.7 + 0.3 * Math.sin(time * 2.4);
    context.strokeStyle = `rgba(255,220,150,${photon})`;
    context.lineWidth = 2.5;
    context.beginPath();
    context.arc(cx, cy, sys.starRadius + 2, 0, Math.PI * 2);
    context.stroke();
  }

  /** The Kestrel supernova remnant: expanding coloured gas shells, bright core, debris arcs. */
  function drawSupernovaShells(state, sys) {
    const cx = 480;
    const cy = 270;
    const time = state.time;
    const shellColors = ['#ff5a3c', '#ff9d5c', '#c48fff', '#ff7fbf'];
    for (let i = 0; i < 4; i += 1) {
      const rr = sys.starRadius + 46 + i * 34 + Math.sin(time * 0.5 + i * 1.3) * 7;
      const g = context.createRadialGradient(cx, cy, rr - 14, cx, cy, rr + 14);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.5, rgba(shellColors[i], 0.30 - i * 0.04));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      context.fillStyle = g;
      context.beginPath();
      context.arc(cx, cy, rr + 14, 0, Math.PI * 2);
      context.fill();
    }
    // Drifting debris arcs, slowly wheeling around the remnant.
    context.strokeStyle = 'rgba(255,220,180,0.5)';
    context.lineWidth = 2;
    for (let i = 0; i < 5; i += 1) {
      const rr = sys.starRadius + 70 + i * 22;
      const a0 = time * (0.08 + i * 0.03) + i * 1.4;
      context.beginPath();
      context.arc(cx, cy, rr, a0, a0 + 0.9);
      context.stroke();
    }
    // The remnant's heart: a fierce white-hot pulse.
    const pulse = 0.55 + 0.3 * Math.sin(time * 2.8);
    const core = context.createRadialGradient(cx, cy, 2, cx, cy, sys.starRadius + 26);
    core.addColorStop(0, `rgba(255,255,255,${pulse})`);
    core.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = core;
    context.beginPath();
    context.arc(cx, cy, sys.starRadius + 26, 0, Math.PI * 2);
    context.fill();
  }

  function drawFlight(state) {
    const sys = state.sector.systems[state.systemIndex];
    const theme = SYSTEM_THEMES[sys.theme] || SYSTEM_THEMES.void;
    starfield(state, sys.theme);
    // The system's heart: a black hole, a supernova remnant, or a plain star.
    if (sys.showpiece === 'blackhole') {
      drawBlackHole(state, sys);
    } else {
      // Star glow, layered, in the system theme.
      const glow = context.createRadialGradient(480, 270, 10, 480, 270, sys.starRadius + 110);
      glow.addColorStop(0, sys.starColor);
      glow.addColorStop(0.5, rgba(theme.glow, 0.35));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      context.globalAlpha = 0.6;
      context.fillStyle = glow;
      context.beginPath();
      context.arc(480, 270, sys.starRadius + 110, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
      // Star core with corona rays.
      const core = context.createRadialGradient(480 - 6, 270 - 6, 2, 480, 270, sys.starRadius);
      core.addColorStop(0, '#ffffff');
      core.addColorStop(0.5, sys.starColor);
      core.addColorStop(1, mix(sys.starColor, '#000000', 0.3));
      context.fillStyle = core;
      context.beginPath();
      context.arc(480, 270, sys.starRadius, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = rgba(sys.starColor, 0.5);
      context.lineWidth = 1.5;
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2 + state.time * 0.15;
        context.beginPath();
        context.moveTo(480 + Math.cos(a) * (sys.starRadius + 2), 270 + Math.sin(a) * (sys.starRadius + 2));
        context.lineTo(480 + Math.cos(a) * (sys.starRadius + 14 + Math.sin(state.time * 2 + i) * 4), 270 + Math.sin(a) * (sys.starRadius + 14 + Math.sin(state.time * 2 + i) * 4));
        context.stroke();
      }
      if (sys.showpiece === 'supernova') drawSupernovaShells(state, sys);
    }
    // Ambient density: drifting debris shards and distant traffic on slow lanes.
    const dressing = fieldDressing(state.sector.seed || 1, sys.index);
    for (let i = 0; i < dressing.debris.length; i += 1) {
      const d = dressing.debris[i];
      const dx = d.x + Math.sin(state.time * 0.05 * d.drift + d.phase) * 10;
      const dy = d.y + Math.cos(state.time * 0.04 * d.drift + d.phase) * 8;
      context.save();
      context.translate(dx, dy);
      context.rotate(d.rot + state.time * 0.02 * d.drift);
      context.globalAlpha = d.shade;
      context.fillStyle = '#9aa5b5';
      context.fillRect(-d.r, -d.r * 0.6, d.r * 2, d.r * 1.2);
      context.restore();
    }
    context.globalAlpha = 1;
    for (const t of dressing.traffic) {
      let tx = (t.x0 + state.time * t.speed) % 1100;
      if (tx < 0) tx += 1100;
      tx -= 70;
      context.save();
      context.globalAlpha = 0.5;
      context.translate(tx, t.y);
      context.rotate(t.speed > 0 ? 0 : Math.PI);
      context.scale(t.scale, t.scale);
      context.fillStyle = '#7e8ba0';
      context.beginPath();
      context.moveTo(20, 0);
      context.lineTo(-12, -8);
      context.lineTo(-16, 0);
      context.lineTo(-12, 8);
      context.closePath();
      context.fill();
      context.fillStyle = 'rgba(255,200,90,0.8)';
      context.beginPath();
      context.arc(-16, 0, 2, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    context.globalAlpha = 1;
    // Slingshot ring: dashed charge circle around the star.
    context.save();
    context.setLineDash([6, 8]);
    context.strokeStyle = 'rgba(232,182,76,0.35)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(480, 270, SLINGSHOT.outer, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
    const charge = state.slingshot.charge;
    if (charge > 0.02) {
      context.strokeStyle = PALETTE.accent;
      context.lineWidth = 4;
      context.beginPath();
      context.arc(480, 270, SLINGSHOT.outer, -Math.PI / 2, -Math.PI / 2 + charge * Math.PI * 2);
      context.stroke();
      text(`SLINGSHOT ${Math.round(charge * 100)}%`, 480, 270 - SLINGSHOT.outer - 10, 13, PALETTE.accent, 'center', 'bold');
    }
    context.restore();
    text(sys.name, 480, 270 + sys.starRadius + 18, 13, PALETTE.muted, 'center');
    // Showpiece systems wear their wonder under the star's name.
    if (sys.showpiece) {
      const sp = SHOWPIECE_LABELS[sys.showpiece];
      text(`◆ ${sp.short} ◆`, 480, 270 + sys.starRadius + 36, 12, sp.color, 'center', 'bold');
    }
    // Station in the home system.
    if (sys.isHome) {
      const sx = 480;
      const sy = 270 - 120;
      // Solar wings.
      context.fillStyle = '#3a5a8a';
      context.fillRect(sx - 62, sy - 4, 34, 8);
      context.fillRect(sx + 28, sy - 4, 34, 8);
      context.strokeStyle = '#7fb3e8';
      context.lineWidth = 1;
      context.strokeRect(sx - 62, sy - 4, 34, 8);
      context.strokeRect(sx + 28, sy - 4, 34, 8);
      // Ring hull.
      context.strokeStyle = '#c8d4e8';
      context.lineWidth = 6;
      context.beginPath();
      context.arc(sx, sy, 20, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = '#1d2f57';
      context.beginPath();
      context.arc(sx, sy, 14, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.accent;
      context.beginPath();
      context.arc(sx, sy, 5, 0, Math.PI * 2);
      context.fill();
      // Blinking dock light.
      context.fillStyle = Math.sin(state.time * 3) > 0 ? '#7fd48a' : 'rgba(127,212,138,0.25)';
      context.beginPath();
      context.arc(sx + 20, sy - 14, 2.5, 0, Math.PI * 2);
      context.fill();
      // Docked shuttles and extra running lights on the ring.
      drawShip(sx - 44, sy + 30, 0.5, false, 0.5, state.time);
      drawShip(sx + 44, sy + 30, -0.5, false, 0.5, state.time);
      for (let i = 0; i < 3; i += 1) {
        const la = (i / 3) * Math.PI * 2 + state.time * 0.2;
        context.fillStyle = Math.sin(state.time * 4 + i * 2) > 0 ? '#ffd27f' : 'rgba(255,210,127,0.2)';
        context.beginPath();
        context.arc(sx + Math.cos(la) * 20, sy + Math.sin(la) * 20, 2, 0, Math.PI * 2);
        context.fill();
      }
      // Approach lane: a dashed guide while the ship closes in.
      const sd = state.stationDistance();
      if (sd <= 260) {
        context.save();
        context.setLineDash([8, 8]);
        context.strokeStyle = 'rgba(127,212,138,0.55)';
        context.lineWidth = 1.5;
        context.beginPath();
        context.moveTo(state.ship.x, state.ship.y);
        context.lineTo(sx, sy);
        context.stroke();
        context.restore();
        text('APPROACH LANE', (state.ship.x + sx) / 2, (state.ship.y + sy) / 2 - 10, 11, PALETTE.good, 'center', 'bold');
      }
      text('ASTRAEA STATION', sx, sy - 34, 11, PALETTE.text, 'center', 'bold');
      if (state.stationDistance() <= 90) {
        text('Press B to dock', sx, sy + 40, 13, PALETTE.accent, 'center', 'bold');
      }
    }
    // Ion storms.
    for (const storm of sys.storms) {
      const sp = stormPosition(sys, storm, state.time);
      const swirl = context.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, storm.radius);
      swirl.addColorStop(0, 'rgba(180,143,232,0.10)');
      swirl.addColorStop(0.7, 'rgba(140,90,220,0.30)');
      swirl.addColorStop(1, 'rgba(140,90,220,0)');
      context.fillStyle = swirl;
      context.beginPath();
      context.arc(sp.x, sp.y, storm.radius, 0, Math.PI * 2);
      context.fill();
      // Swirl arcs.
      context.strokeStyle = 'rgba(200,170,255,0.55)';
      context.lineWidth = 2;
      for (let i = 0; i < 3; i += 1) {
        const a0 = state.time * (0.6 + i * 0.2) + (i * Math.PI * 2) / 3;
        context.beginPath();
        context.arc(sp.x, sp.y, storm.radius * (0.4 + i * 0.25), a0, a0 + 1.9);
        context.stroke();
      }
      // Calm core with the cache glow.
      if (!storm.coreTaken) {
        const cg = context.createRadialGradient(sp.x, sp.y, 1, sp.x, sp.y, STORM.coreRadius + 10);
        cg.addColorStop(0, 'rgba(232,182,76,0.8)');
        cg.addColorStop(1, 'rgba(232,182,76,0)');
        context.fillStyle = cg;
        context.beginPath();
        context.arc(sp.x, sp.y, STORM.coreRadius + 10, 0, Math.PI * 2);
        context.fill();
        text('◆ CACHE', sp.x, Math.max(84, sp.y - STORM.coreRadius - 6), 10, PALETTE.accent, 'center', 'bold');
      }
      text('ION STORM', sp.x, Math.min(528, sp.y + storm.radius + 14), 11, '#b48fe8', 'center', 'bold');
    }
    // Derelict ships.
    for (const derelict of sys.derelicts) {
      if (derelict.boarded) continue;
      const dp = derelictPosition(sys, derelict, state.time);
      context.save();
      context.translate(dp.x, dp.y);
      context.rotate(Math.sin(state.time * 0.1) * 0.2 - 0.4);
      context.fillStyle = '#4a4a55';
      context.beginPath();
      context.moveTo(16, 0);
      context.lineTo(-8, -7);
      context.lineTo(-14, -3);
      context.lineTo(-14, 3);
      context.lineTo(-8, 7);
      context.closePath();
      context.fill();
      context.fillStyle = '#2e2e38';
      context.fillRect(-14, -8, 6, 4);
      context.fillStyle = Math.sin(state.time * 2) > 0 ? '#ff5a5a' : 'rgba(255,90,90,0.2)';
      context.beginPath();
      context.arc(4, 0, 2, 0, Math.PI * 2);
      context.fill();
      context.restore();
      text('DERELICT', dp.x, Math.max(84, dp.y - 22), 11, PALETTE.muted, 'center', 'bold');
      const d = Math.hypot(state.ship.x - dp.x, state.ship.y - dp.y);
      if (d <= DERELICT.dockRange + 30) {
        text('Press X to board', dp.x, Math.min(528, dp.y + 24), 12, PALETTE.accent, 'center', 'bold');
      }
    }
    // Planets on their orbits.
    for (const planet of sys.planets) {
      const pos = planetPosition(sys, planet, state.time);
      context.strokeStyle = 'rgba(147,163,189,0.25)';
      context.beginPath();
      context.ellipse(480, 270, planet.orbit, planet.orbit * 0.82, 0, 0, Math.PI * 2);
      context.stroke();
      const lightAngle = Math.atan2(270 - pos.y, 480 - pos.x);
      drawPlanetAt(pos.x, pos.y, planet.radius, planet, state.time, lightAngle);
      const scanned = state.scanned.includes(planet.id);
      text(planet.name, pos.x, Math.max(84, pos.y - planet.radius - 8), 12, scanned ? PALETTE.good : PALETTE.text, 'center');
      if (planet.beacon && scanned) text('◆ LOST ARK BEACON ◆', pos.x, Math.min(528, pos.y + planet.radius + 16), 11, PALETTE.accent, 'center', 'bold');
      else if (planet.anomaly && scanned) text(`Anomaly: ${planet.anomaly}`, pos.x, Math.min(528, pos.y + planet.radius + 16), 11, PALETTE.muted, 'center');
      else if (!scanned) text('Unscanned', pos.x, Math.min(528, pos.y + planet.radius + 16), 11, PALETTE.muted, 'center');
    }
    // The Ark Guardian encounter, when it is live in this system.
    drawGuardian(state);
    // Scan pulse rings, the outer one edged in a travelling rainbow shimmer.
    if (state.fx.scanPulse) {
      const p = state.fx.scanPulse;
      const pr = p.r + p.t * 240;
      context.globalAlpha = Math.max(0, 0.8 - p.t * 0.7);
      context.strokeStyle = PALETTE.cyan;
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(p.x, p.y, pr, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = Math.max(0, 0.5 - p.t * 0.45);
      context.beginPath();
      context.arc(p.x, p.y, pr * 0.7, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = Math.max(0, 0.9 - p.t * 0.8);
      context.strokeStyle = `hsl(${(state.time * 140 + p.t * 360) % 360}, 95%, 68%)`;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(p.x, p.y, pr + 5, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = 1;
    }
    // Discovery firework burst in the scanned planet's palette.
    if (state.fx.firework) {
      const f = state.fx.firework;
      const frng = createRandom(f.seed * 13 + 5);
      const fa = Math.max(0, 1 - f.t / 1.4);
      for (let i = 0; i < 26; i += 1) {
        const a = (i / 26) * Math.PI * 2 + frng() * 0.2;
        const dist = f.t * (90 + frng() * 120);
        context.globalAlpha = fa;
        context.fillStyle = i % 3 === 0 ? '#ffffff' : f.color;
        context.beginPath();
        context.arc(f.x + Math.cos(a) * dist, f.y + Math.sin(a) * dist, 2.6 * fa + 0.8, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
    }
    const ship = state.ship;
    drawShip(ship.x, ship.y, ship.angle, ship.thrusting, 1, state.time);
    drawHud(state);
    drawAbilities(state);
    drawBanner(state);
    drawWarpFlash(state);
    // Portrait cut-in at event moments (assist, storm cache): bottom right,
    // sliding down into a soft glow backdrop, then fading.
    if (state.fx.cutIn && state.fx.cutInT > 0 && state.screen === SCREEN_FLIGHT) {
      const a = Math.min(1, state.fx.cutInT / 0.5);
      const slide = Math.max(0, Math.min(1, (state.fx.cutInT - 1.4) * 2));
      const cutY = 396 - 18 * slide;
      const cutCrew = crewById(state.fx.cutIn);
      const cg = context.createRadialGradient(898, cutY + 60, 6, 898, cutY + 60, 95);
      cg.addColorStop(0, rgba(cutCrew.trim, 0.32 * a));
      cg.addColorStop(1, 'rgba(0,0,0,0)');
      context.fillStyle = cg;
      context.fillRect(803, cutY - 35, 190, 190);
      context.globalAlpha = a;
      drawPortrait(cutCrew, 838, cutY, 120);
      context.fillStyle = 'rgba(10,14,26,0.85)';
      context.fillRect(838, 516, 120, 18);
      text(cutCrew.name, 898, 530, 11, cutCrew.trim, 'center');
      context.globalAlpha = 1;
    }
    text(`${sys.name} system — ${theme.name} sector — F scan · L land · X board · 1–6 abilities · M map · C codex${sys.isHome ? ' · B dock near station' : ''}`, 480, 62, 14, PALETTE.muted, 'center');
    if (state.accordT > 0) text(`STARLIGHT ACCORD — storms calm ${Math.ceil(state.accordT)}s`, 480, 84, 13, '#8fe8d8', 'center', 'bold');
    if (state.decipherArmed) text('DECIPHER ARMED — next anomaly scan pays double', 480, 84, 13, '#a98fe8', 'center', 'bold');
  }

  function drawStation(state) {
    starfield(state, 'void');
    drawHud(state);
    text('ASTRAEA STATION', 480, 70, 26, PALETTE.text, 'center', 'bold');
    text('Home port of the Survey Corps — refuel, repair, sell data, buy upgrades.', 480, 96, 14, PALETTE.muted, 'center');
    drawPortrait(CREW[0], 60, 130, 150);
    text('Capt. Aurora Vane', 135, 300, 14, PALETTE.text, 'center');
    text('"Quartermaster says the coffee is', 135, 330, 13, PALETTE.muted, 'center');
    text('still terrible. The ship, however,', 135, 348, 13, PALETTE.muted, 'center');
    text('is yours to make ready."', 135, 366, 13, PALETTE.muted, 'center');
    // Rotating officer line at the bottom: the crew talks while you shop.
    const talker = CREW[Math.floor(state.time / 6) % CREW.length];
    text(`${talker.name}: "${talker.quote}"`, 480, 516, 13, talker.trim, 'center');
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
    text('Upgrades are bought with credits earned from survey data', 480, 428, 13, PALETTE.muted, 'left');
    text('and resource harvests. Warp onward when ready — the beacons wait.', 480, 448, 13, PALETTE.muted, 'left');
  }

  function drawCodex(state) {
    starfield(state, 'void');
    drawHud(state);
    text('DISCOVERY CODEX', 480, 70, 26, PALETTE.text, 'center', 'bold');
    text(`${state.codex.length} entries logged — every world, anomaly and note the Corps has recorded. Bonds forged: ${state.bonds.length} of 10.`, 480, 96, 14, PALETTE.muted, 'center');
    const entries = state.codex;
    const perCol = 12;
    for (let i = 0; i < Math.min(entries.length, 24); i += 1) {
      const e = entries[i];
      const col = i < perCol ? 0 : 1;
      const row = i % perCol;
      const x = 40 + col * 470;
      const y = 120 + row * 32;
      const color = e.kind === 'beacon' ? PALETTE.accent : e.kind === 'anomaly' ? PALETTE.data : e.kind === 'planet' ? PALETTE.good : e.kind === 'derelict' ? '#b48fe8' : e.kind === 'guardian' ? '#ffb347' : e.kind === 'bond' ? '#f2a0c8' : PALETTE.muted;
      text(`[${e.kind.toUpperCase()}]`, x, y, 12, color, 'left', 'bold');
      text(e.name, x + 82, y, 13, PALETTE.text, 'left', 'bold');
      text(e.detail, x + 82, y + 14, 11, PALETTE.muted, 'left');
    }
    if (entries.length > 24) text(`…and ${entries.length - 24} more entries.`, 480, 512, 13, PALETTE.muted, 'center');
    else {
      const wonders = state.sector.systems.filter((s) => s.showpiece)
        .map((s) => `${s.name} — ${SHOWPIECE_LABELS[s.showpiece].name}`).join('   ·   ');
      if (wonders) text(`SECTOR WONDERS:  ${wonders}`, 480, 530, 12, PALETTE.accent, 'center');
    }
    button(380, 470, 200, 36, 'Back', true, 'back');
  }

  function drawEvent(state) {
    const ev = state.event;
    // A bond scene plays as its own dialogue cut-in.
    if (ev && ev.bond) {
      drawBondEvent(state);
      return;
    }
    // The surface panorama plays first; the event choices wait behind it.
    if (state.surface && state.surface.t > 0) {
      drawSurface(state);
      return;
    }
    starfield(state, 'void');
    drawHud(state);
    panel(40, 90, 880, 360);
    const crew = crewById(ev.speaker);
    drawPortrait(crew, 70, 120, 150);
    text(crew.name, 145, 300, 14, PALETTE.text, 'center');
    text(crew.role, 145, 318, 12, crew.trim, 'center');
    // Landing cut-in: the planet art, large, at the top right of the panel.
    // (Hidden while the portrait cut-in is up; it takes over once that fades.)
    if (ev.planetType && PLANET_TYPES[ev.planetType] && !(state.fx.cutIn && state.fx.cutInT > 0)) {
      const sys = state.sector.systems[state.systemIndex];
      const planet = sys.planets.find((p) => p.id === ev.planetId);
      if (planet) {
        drawPlanetAt(838, 158, 52, planet, state.time, Math.atan2(270 - 158, 480 - 838));
        text(planet.name, 838, 224, 12, PALETTE.text, 'center');
      }
    } else if (ev.planetType === 'derelict' && !(state.fx.cutIn && state.fx.cutInT > 0)) {
      context.fillStyle = '#4a4a55';
      context.beginPath();
      context.moveTo(886, 158);
      context.lineTo(806, 138);
      context.lineTo(790, 150);
      context.lineTo(790, 166);
      context.lineTo(806, 178);
      context.closePath();
      context.fill();
      context.fillStyle = Math.sin(state.time * 2) > 0 ? '#ff5a5a' : 'rgba(255,90,90,0.2)';
      context.beginPath();
      context.arc(852, 158, 4, 0, Math.PI * 2);
      context.fill();
      text('DERELICT', 838, 224, 12, PALETTE.muted, 'center');
    }
    text(ev.title, 250, 140, 26, PALETTE.accent, 'left', 'bold');
    // Speaker's line, wrapped so it never runs under the cut-in portrait.
    let textY = 178;
    if (ev.quote) {
      const qwords = ev.quote.split(' ');
      let qline = '';
      let qy = 166;
      const qlines = [];
      for (const w of qwords) {
        if ((qline + ' ' + w).trim().length > 58) {
          qlines.push(qline.trim());
          qline = w;
        } else qline += ' ' + w;
      }
      if (qline.trim()) qlines.push(qline.trim());
      for (const l of qlines.slice(0, 2)) {
        text(`"${l}${l === qlines[qlines.length - 1] ? '"' : ''}`, 250, qy, 13, crew.trim, 'left');
        qy += 18;
      }
      textY = qy + 14;
    }
    // Wrap the event text.
    const words = ev.text.split(' ');
    let line = '';
    let y = textY;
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
    // Letterbox + portrait cut-in while the moment is fresh: glowing, sliding in.
    if (state.fx.cutIn && state.fx.cutInT > 0) {
      const a = Math.min(1, state.fx.cutInT / 0.5);
      const slide = Math.max(0, Math.min(1, (state.fx.cutInT - 1.4) * 2));
      const cutCrew = crewById(state.fx.cutIn);
      const cutY = 96 - 18 * slide;
      const eg = context.createRadialGradient(823, cutY + 75, 6, 823, cutY + 75, 110);
      eg.addColorStop(0, rgba(cutCrew.trim, 0.3 * a));
      eg.addColorStop(1, 'rgba(0,0,0,0)');
      context.fillStyle = eg;
      context.fillRect(713, cutY - 35, 220, 220);
      context.globalAlpha = a;
      context.fillStyle = '#000000';
      context.fillRect(0, 0, FIELD.width, 34);
      context.fillRect(0, FIELD.height - 34, FIELD.width, 34);
      drawPortrait(cutCrew, 748, cutY, 150);
      context.globalAlpha = 1;
    }
  }

  function drawResults(state) {
    starfield(state, 'void');
    const res = state.result;
    const score = res.score;
    const win = res.win;
    panel(180, 40, 600, 470);
    text(win ? 'EXPEDITION COMPLETE' : 'EXPEDITION FAILED', 480, 92, 30, win ? PALETTE.good : PALETTE.bad, 'center', 'bold');
    // Wrap the reason line so it stays inside the panel.
    const rwords = res.reason.split(' ');
    let rline = '';
    let ry = 122;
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
    if (score.assistPoints > 0) rows.push(['Gravity assists', `${state.stats.assists} × 10`, score.assistPoints]);
    if (score.cachePoints > 0) rows.push(['Storm caches', `${state.stats.caches} × 15`, score.cachePoints]);
    if (score.derelictPoints > 0) rows.push(['Derelicts boarded', `${state.stats.derelicts} × 20`, score.derelictPoints]);
    if (score.guardianPoints > 0) rows.push(['Guardian encounter', `${state.stats.guardians} × 150`, score.guardianPoints]);
    if (score.bondPoints > 0) rows.push(['Bonds forged', `${state.bonds.length} × 10`, score.bondPoints]);
    if (win) rows.push(['Expedition bonus', '', score.winBonus]);
    // Bottom-anchor the rows so the footer block never moves.
    let y = 168 + (8 - rows.length) * 11;
    for (const [label, detail, pts] of rows) {
      text(label, 240, y, 15, PALETTE.text, 'left');
      text(detail, 560, y, 15, PALETTE.muted, 'center');
      text(String(pts), 700, y, 15, PALETTE.text, 'right');
      y += 22;
    }
    context.strokeStyle = PALETTE.panelEdge;
    context.beginPath();
    context.moveTo(240, 352);
    context.lineTo(720, 352);
    context.stroke();
    text('FINAL SCORE', 240, 378, 18, PALETTE.accent, 'left', 'bold');
    text(String(score.total), 700, 378, 24, PALETTE.text, 'right', 'bold');
    text('Scans: ' + state.stats.scans + '   Landings: ' + state.stats.landings + '   Warps: ' + state.stats.warps + '   Assists: ' + state.stats.assists + '   Stardate: ' + state.stardate + '/' + state.stardateMax, 480, 404, 13, PALETTE.muted, 'center');
    // The six officers, saluting the result.
    const crewX = [270, 348, 426, 504, 582, 660];
    for (let i = 0; i < CREW.length; i += 1) {
      drawPortrait(CREW[i], crewX[i] - 20, 416, 40);
    }
    button(280, 464, 180, 36, 'New Expedition', true, 'new');
    button(500, 464, 180, 36, 'Title Screen', true, 'title');
  }

  // Screen-change transition: a short fade with star-streaks sweeping across.
  // (First paint sets the baseline, so staged screenshots never catch the fade.)
  let lastScreen = null;
  let screenChangeT = -10;

  function draw(state, screen, best) {
    hotspots.length = 0;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    // Screen shake on hull impacts and storm hits.
    const shake = state.fx ? state.fx.shake || 0 : 0;
    const ox = shake > 0 ? Math.sin(state.time * 61) * shake * 9 : 0;
    const oy = shake > 0 ? Math.cos(state.time * 53) * shake * 9 : 0;
    context.setTransform(view.scale, 0, 0, view.scale, view.x + ox * view.scale, view.y + oy * view.scale);
    context.textBaseline = 'alphabetic';
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_STARMAP) drawStarmap(state);
    else if (screen === SCREEN_FLIGHT) drawFlight(state);
    else if (screen === SCREEN_STATION) drawStation(state);
    else if (screen === SCREEN_CODEX) drawCodex(state);
    else if (screen === SCREEN_EVENT) drawEvent(state);
    else if (screen === SCREEN_RESULTS) drawResults(state);
    if (screen !== lastScreen) {
      if (lastScreen !== null) screenChangeT = state.time;
      lastScreen = screen;
    }
    const fadeAge = state.time - screenChangeT;
    if (fadeAge >= 0 && fadeAge < 0.4) {
      const fa = 1 - fadeAge / 0.4;
      context.fillStyle = `rgba(5,7,15,${fa * 0.85})`;
      context.fillRect(0, 0, FIELD.width, FIELD.height);
      context.strokeStyle = `rgba(207,232,255,${fa * 0.7})`;
      context.lineWidth = 1.5;
      for (let i = 0; i < 14; i += 1) {
        const sy = 30 + i * 36;
        const sx = ((i * 137 + fadeAge * 2400) % 1100) - 70;
        context.beginPath();
        context.moveTo(sx, sy);
        context.lineTo(sx + 60 + fa * 40, sy);
        context.stroke();
      }
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, hotspots, view };
}
