// Keyboard + touch -> the sim's abstract action set.
// Actions: up, down, left, right, attack, ki, charge, dash, interact, pause, confirm

const MAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  KeyJ: 'attack', Space: 'attack',
  KeyK: 'ki', KeyX: 'ki',
  KeyL: 'charge', KeyC: 'charge',
  ShiftLeft: 'dash', ShiftRight: 'dash', KeyZ: 'dash',
  KeyE: 'interact', Enter: 'confirm',
  Escape: 'pause', KeyP: 'pause',
};

export function createInput(target = window) {
  const down = new Set();
  const touch = new Set();
  const listeners = new Set();

  const emit = (kind, action) => { for (const fn of listeners) fn(kind, action); };

  const onKey = (e, isDown) => {
    const action = MAP[e.code];
    if (!action) return;
    if (isDown) {
      if (e.repeat) return;
      down.add(action);
      emit('press', action);
    } else {
      down.delete(action);
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  };

  target.addEventListener('keydown', (e) => onKey(e, true));
  target.addEventListener('keyup', (e) => onKey(e, false));
  target.addEventListener('blur', () => { down.clear(); touch.clear(); });

  return {
    get() {
      const set = new Set(down);
      for (const a of touch) set.add(a);
      return set;
    },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    press(a) { emit('press', a); },
    setTouch(action, isDown) {
      if (isDown) {
        if (!touch.has(action)) emit('press', action);
        touch.add(action);
      } else touch.delete(action);
    },
    clear() { down.clear(); touch.clear(); },
  };
}

/** Wires the on-screen pad. Returns a teardown function. */
export function bindTouch(root, input) {
  const buttons = root.querySelectorAll('[data-action]');
  const handlers = [];
  buttons.forEach((btn) => {
    const action = btn.dataset.action;
    const start = (e) => { e.preventDefault(); btn.classList.add('held'); input.setTouch(action, true); };
    const end = (e) => { e.preventDefault(); btn.classList.remove('held'); input.setTouch(action, false); };
    btn.addEventListener('pointerdown', start);
    btn.addEventListener('pointerup', end);
    btn.addEventListener('pointercancel', end);
    btn.addEventListener('pointerleave', end);
    handlers.push([btn, { start, end }]);
  });
  return () => {
    for (const [btn, h] of handlers) {
      btn.removeEventListener('pointerdown', h.start);
      btn.removeEventListener('pointerup', h.end);
      btn.removeEventListener('pointercancel', h.end);
      btn.removeEventListener('pointerleave', h.end);
    }
  };
}
