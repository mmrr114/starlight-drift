// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between screens: title, star map, flight, station, codex, landing
// events and results.
// ?seed=N fixes the sector. ?shot=start|play|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady.
import { BEST_KEY, STEP } from './config.js';
import { createGame, EVENT_BEACON, EVENT_HIT, EVENT_OVER, EVENT_SCAN, SCREEN_CODEX, SCREEN_EVENT, SCREEN_FLIGHT, SCREEN_RESULTS, SCREEN_STARMAP, SCREEN_STATION, SCREEN_TITLE } from './world.js';
import {
  ACTION_BACK, ACTION_BOARD, ACTION_CODEX, ACTION_CONFIRM, ACTION_DOCK, ACTION_LAND, ACTION_MAP, ACTION_SCAN, createInput,
} from './input.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const game = createGame(seed);
const state = game.state;
const audio = createAudio();

function toLogical(clientX, clientY) {
  const dpr = window.devicePixelRatio || 1;
  const view = renderer.view;
  return {
    x: (clientX * dpr - view.x) / view.scale,
    y: (clientY * dpr - view.y) / view.scale,
  };
}

const renderer = createRenderer(canvas);
const input = createInput(canvas, toLogical);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, game);
  let painted = 0;
  function paint() {
    renderer.draw(state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startExpedition() {
    game.newExpedition();
    announce('Expedition launched. Warp to a new system, scan planets, find the beacons.');
  }

  function endCheck(events) {
    if (events & EVENT_OVER) {
      if (state.result) {
        if (state.result.win) audio.win();
        else audio.lose();
        if (state.result.score.total > best) {
          best = state.result.score.total;
          saveBest(best);
        }
        announce(`${state.result.win ? 'Expedition complete' : 'Expedition failed'}. Score ${state.result.score.total}.`);
      }
    } else if (events & EVENT_HIT) audio.hit();
    else if (events & EVENT_SCAN) audio.scan();
    else if (events & EVENT_BEACON) audio.beacon();
  }

  /** Resolve a click on a hotspot action for the current screen. */
  function handleAction(action) {
    if (!action) return;
    if (action === 'start') {
      audio.unlock();
      audio.click();
      startExpedition();
      return;
    }
    if (action === 'new') {
      audio.click();
      startExpedition();
      return;
    }
    if (action === 'title') {
      audio.click();
      state.screen = SCREEN_TITLE;
      return;
    }
    if (action === 'back') {
      audio.click();
      game.backFromOverlay();
      return;
    }
    if (action === 'warp') {
      const res = game.warpTo(state.selectedSystem);
      if (res.ok) audio.warp();
      announce(res.message);
      return;
    }
    if (action.startsWith('system:')) {
      state.selectedSystem = Number(action.slice(7));
      audio.click();
      return;
    }
    if (action === 'sell') {
      const res = game.sellData();
      if (res.ok) audio.coin();
      announce(res.message);
      return;
    }
    if (action === 'refuel') {
      const res = game.refuel();
      if (res.ok) audio.coin();
      announce(res.message);
      return;
    }
    if (action === 'repair') {
      const res = game.repair();
      if (res.ok) audio.coin();
      announce(res.message);
      return;
    }
    if (action.startsWith('buy:')) {
      const res = game.buyUpgrade(action.slice(4));
      if (res.ok) audio.coin();
      announce(res.message);
      return;
    }
    if (action === 'continue') {
      audio.click();
      game.closeEvent();
      return;
    }
    if (action === 'surface') {
      audio.click();
      if (state.surface) state.surface.t = 0;
      return;
    }
    if (action === 'board') {
      const res = game.boardDerelict();
      if (res.ok) audio.land();
      announce(res.message);
      return;
    }
    if (action.startsWith('ability:')) {
      const res = game.useAbility(action.slice(8));
      if (res.ok) audio.scan();
      announce(res.message);
      return;
    }
    if (action.startsWith('option:')) {
      const res = game.chooseEventOption(Number(action.slice(7)));
      if (res.ok) audio.click();
      announce(res.message);
      return;
    }
  }

  function handleClick() {
    const click = input.takeClick();
    if (!click) return;
    for (const hs of renderer.hotspots) {
      if (click.x >= hs.x && click.x <= hs.x + hs.w && click.y >= hs.y && click.y <= hs.y + hs.h) {
        handleAction(hs.action);
        return;
      }
    }
    // A click anywhere on the title screen also starts.
    if (state.screen === SCREEN_TITLE) handleAction('start');
  }

  function handleActions() {
    const actions = input.takeActions();
    const digit = input.takeDigit();
    handleClick();
    if (state.screen === SCREEN_TITLE) {
      if (actions & ACTION_CONFIRM) handleAction('start');
      return;
    }
    if (state.screen === SCREEN_RESULTS) {
      if (actions & ACTION_CONFIRM) handleAction('new');
      return;
    }
    if (state.screen === SCREEN_EVENT) {
      // The surface panorama plays first; any confirm dismisses it.
      if (state.surface && state.surface.t > 0) {
        if (actions & ACTION_CONFIRM) state.surface.t = 0;
        return;
      }
      if (state.event && !state.event.result) {
        if (digit >= 1 && digit <= state.event.options.length) {
          handleAction(`option:${digit - 1}`);
        }
      } else if (actions & ACTION_CONFIRM) handleAction('continue');
      return;
    }
    if (actions & ACTION_MAP) {
      audio.click();
      if (state.screen === SCREEN_STARMAP) game.backFromOverlay();
      else game.toStarmap();
    } else if (actions & ACTION_CODEX) {
      audio.click();
      if (state.screen === SCREEN_CODEX) game.backFromOverlay();
      else game.toCodex();
    } else if (actions & ACTION_BACK) {
      audio.click();
      if (state.screen === SCREEN_STARMAP || state.screen === SCREEN_CODEX || state.screen === SCREEN_STATION) game.backFromOverlay();
    }
    if (state.screen === SCREEN_FLIGHT) {
      if (actions & ACTION_SCAN) {
        const res = game.scanPlanet();
        if (res.ok) audio.scan();
        announce(res.message);
      } else if (actions & ACTION_LAND) {
        const res = game.landPlanet();
        if (res.ok) audio.land();
        announce(res.message);
      } else if (actions & ACTION_DOCK) {
        const res = game.dock();
        if (res.ok) audio.click();
        announce(res.message);
      } else if (actions & ACTION_BOARD) {
        const res = game.boardDerelict();
        if (res.ok) audio.land();
        announce(res.message);
      }
      if (digit >= 1 && digit <= 6) {
        const crew = ['aurora', 'selene', 'mira', 'ilya', 'lyra', 'momo'][digit - 1];
        const res = game.useAbility(crew);
        if (res.ok) audio.scan();
        announce(res.message);
      }
    }
    if (state.screen === SCREEN_STARMAP && digit >= 1 && digit <= 9) {
      state.selectedSystem = digit - 1;
      audio.click();
    }
  }

  function step() {
    if (state.screen === SCREEN_FLIGHT) {
      const events = game.stepFlight(STEP, input.thrust());
      audio.engine(state.ship.thrusting);
      endCheck(events);
    } else {
      audio.engine(false);
      game.tickFx(STEP);
      if (state.messageT > 0) state.messageT = Math.max(0, state.messageT - STEP);
      // The surface panorama fades on its own after a couple of seconds.
      if (state.surface && state.surface.t > 0) state.surface.t = Math.max(0, state.surface.t - STEP);
    }
    // The starfield drifts even on menus.
    state.time += state.screen === SCREEN_FLIGHT ? 0 : STEP;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    while (accumulator >= STEP) {
      step();
      accumulator -= STEP;
    }
    renderer.draw(state, state.screen, best);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.engine(false);
  });

  announce('Starlight Drift. Press Space or click to begin the expedition.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
