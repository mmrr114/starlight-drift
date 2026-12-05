// Keyboard and pointer input. Held keys give a thrust direction; one-shot presses are
// queued as bit flags and taken once by the loop, so a press between two frames is never
// lost and never counted twice. Pointer taps are mapped to logical canvas coordinates
// and reported as a click the screens can answer.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SCAN = 4;
export const ACTION_LAND = 8;
export const ACTION_MAP = 16;
export const ACTION_CODEX = 32;
export const ACTION_DOCK = 64;
export const ACTION_BACK = 128;
export const ACTION_BOARD = 256;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const SCAN = new Set(['KeyF', 'KeyE']);
const LAND = new Set(['KeyL']);
const MAP = new Set(['KeyM']);
const CODEX = new Set(['KeyC']);
const DOCK = new Set(['KeyB']);
const BOARD = new Set(['KeyX']);
const DIGITS = new Set(['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6']);

export function createInput(target, toLogical) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let actions = 0;
  let digit = 0;
  let click = null;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE | ACTION_BACK;
    } else if (SCAN.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SCAN;
    } else if (LAND.has(event.code)) {
      if (!event.repeat) actions |= ACTION_LAND;
    } else if (MAP.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MAP;
    } else if (CODEX.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CODEX;
    } else if (DOCK.has(event.code)) {
      if (!event.repeat) actions |= ACTION_DOCK;
    } else if (BOARD.has(event.code)) {
      if (!event.repeat) actions |= ACTION_BOARD;
    } else if (DIGITS.has(event.code)) {
      if (!event.repeat) digit = Number(event.code.slice(5));
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
  });
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
  });
  target.addEventListener('pointerdown', (event) => {
    const rect = target.getBoundingClientRect();
    click = toLogical(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height);
    actions |= ACTION_CONFIRM;
  });

  return {
    thrust() {
      return { up, down, left, right };
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    takeDigit() {
      const taken = digit;
      digit = 0;
      return taken;
    },
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
  };
}
