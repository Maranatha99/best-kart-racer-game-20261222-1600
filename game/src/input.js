// input.js — keyboard (WASD/arrows, Shift drift, Space item, P pause,
// R restart, M mute, Enter start) and mouse clicks mapped to canvas space.

export function createInput(canvas, viewW, viewH) {
  const keys = new Set();
  const pressed = new Set(); // edge-triggered, consumed each frame
  let click = null;

  const GAME_KEYS = new Set([
    'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ',
    'w', 'a', 's', 'd', 'shift', 'p', 'r', 'm', 'enter', 'e',
  ]);

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (GAME_KEYS.has(key)) event.preventDefault();
    if (!event.repeat) pressed.add(key);
    keys.add(key);
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.key.toLowerCase());
  });
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    click = {
      x: (event.clientX - rect.left) / rect.width * viewW,
      y: (event.clientY - rect.top) / rect.height * viewH,
    };
  });

  return {
    // Driving controls for the player kart, read every physics step.
    driveControls() {
      const up = keys.has('w') || keys.has('arrowup');
      const down = keys.has('s') || keys.has('arrowdown');
      const left = keys.has('a') || keys.has('arrowleft');
      const right = keys.has('d') || keys.has('arrowright');
      return {
        throttle: up ? 1 : down ? -1 : 0,
        steer: (right ? 1 : 0) - (left ? 1 : 0),
        drift: keys.has('shift'),
      };
    },
    wasPressed(key) { return pressed.has(key); },
    takeClick() { const c = click; click = null; return c; },
    endFrame() { pressed.clear(); },
  };
}

export function pointInRect(point, rect) {
  return point && point.x >= rect.x && point.x <= rect.x + rect.w &&
    point.y >= rect.y && point.y <= rect.y + rect.h;
}
