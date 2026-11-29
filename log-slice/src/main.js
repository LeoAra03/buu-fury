import { CONFIG } from './data/config.js';
import { createWorld } from './game/sim.js';
import { createInput, bindTouch } from './input.js';
import { loadAssets, createRenderer } from './render.js';

const canvas = document.getElementById('screen');
const boot = document.getElementById('boot');
const app = document.getElementById('app');

const input = createInput(window);
const world = createWorld();
bindTouch(document.getElementById('pad'), input);

// ---------------------------------------------------------------- persistence
function saveWorld() {
  try {
    const blob = world.serialize();
    localStorage.setItem(CONFIG.save.key, JSON.stringify(blob));
    return blob;
  } catch { return null; }
}

function loadWorld() {
  try {
    const raw = localStorage.getItem(CONFIG.save.key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch { return null; }
}

// ------------------------------------------------------------------ pause menu
const menu = {
  open: false,
  index: 0,
  items: [
    { id: 'resume', label: 'RESUME' },
    { id: 'save', label: 'SAVE', value: '' },
    { id: 'mute', label: 'SOUND', value: 'ON' },
    { id: 'reset', label: 'RESET PROGRESS' },
  ],
};

function toggleMute() {
  audio.muted = !audio.muted;
  menu.items[2].value = audio.muted ? 'OFF' : 'ON';
}

function runMenuAction() {
  const it = menu.items[menu.index];
  if (it.id === 'resume') menu.open = false;
  if (it.id === 'save') {
    const blob = saveWorld();
    it.value = blob ? 'OK' : 'FAILED';
  }
  if (it.id === 'mute') toggleMute();
  if (it.id === 'reset') {
    localStorage.removeItem(CONFIG.save.key);
    it.value = 'CLEARED';
  }
}

input.on((kind, action) => {
  if (kind !== 'press') return;
  if (action === 'pause') {
    menu.open = !menu.open;
    if (menu.open) menu.index = 0;
    return;
  }
  if (!menu.open) return;
  if (action === 'up') menu.index = (menu.index + menu.items.length - 1) % menu.items.length;
  if (action === 'down') menu.index = (menu.index + 1) % menu.items.length;
  if (action === 'attack' || action === 'confirm') runMenuAction();
  if (action === 'ki') menu.open = false;
});

// ----------------------------------------------------------------- tiny audio
// Procedural SFX so the slice has impact sound without shipping ripped audio.
const audio = {
  ctx: null, muted: false, gain: null,
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.gain = this.ctx.createGain();
    this.gain.gain.value = 0.16;
    this.gain.connect(this.ctx.destination);
  },
  blip(freq = 220, dur = 0.07, type = 'square', slide = 0) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.gain);
    o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur = 0.12, freq = 900) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 0.9;
    const g = this.ctx.createGain(); g.gain.value = 0.7;
    src.connect(bp); bp.connect(g); g.connect(this.gain);
    src.start(t);
  },
};

const SFX = {
  melee: (stage) => { audio.blip(stage === 3 ? 150 : 210, 0.06, 'square', -60); },
  kiblast: () => { audio.blip(520, 0.12, 'sawtooth', -300); },
  kill: () => { audio.noise(0.16, 700); audio.blip(120, 0.12, 'triangle', -60); },
  hurt: () => { audio.blip(90, 0.18, 'sawtooth', -40); audio.noise(0.1, 400); },
  levelup: () => { audio.blip(440, 0.1, 'square'); setTimeout(() => audio.blip(660, 0.14, 'square'), 90); },
  save: () => { audio.blip(880, 0.08, 'sine'); setTimeout(() => audio.blip(1320, 0.12, 'sine'), 80); },
  victory: () => { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => audio.blip(f, 0.22, 'square'), i * 140)); },
  gameover: () => { [330, 262, 196, 147].forEach((f, i) => setTimeout(() => audio.blip(f, 0.3, 'triangle'), i * 170)); },
  step: () => audio.blip(70, 0.03, 'triangle'),
};

let lastStepAt = 0;

function pumpEvents() {
  for (const ev of world.events) {
    switch (ev.name) {
      case 'melee': SFX.melee(ev.data.stage); break;
      case 'kiblast': SFX.kiblast(); break;
      case 'kill': SFX.kill(); break;
      case 'playerHurt': SFX.hurt(); break;
      case 'levelup': SFX.levelup(); break;
      case 'save': SFX.save(); break;
      case 'victory': SFX.victory(); break;
      case 'gameover': SFX.gameover(); break;
      default: break;
    }
  }
  world.events.length = 0;
}

// ------------------------------------------------------------------ main loop
const FIXED = CONFIG.step;
let acc = 0;
let fpsEstimate = 60;
let frameCount = 0;
let fpsWindow = 0;
let last = performance.now();
let renderer = null;
let assets = null;

function camera() {
  const p = world.player;
  const halfW = CONFIG.view.w / 2, halfH = CONFIG.view.h / 2;
  const maxX = world.room.w * CONFIG.tile - CONFIG.view.w;
  const maxY = world.room.h * CONFIG.tile - CONFIG.view.h;
  return {
    x: Math.max(0, Math.min(maxX, p.x - halfW)),
    y: Math.max(0, Math.min(maxY, p.y - halfH)),
  };
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  frameCount++;
  fpsWindow += dt;
  if (fpsWindow >= 1) {
    fpsEstimate = Math.round(frameCount / fpsWindow);
    frameCount = 0;
    fpsWindow = 0;
  }

  while (acc >= FIXED) {
    if (!menu.open) {
      world.input.down = input.get();
      world.step(FIXED);
      if (world.player.state === 'walk' && world.time - lastStepAt > 0.29) {
        lastStepAt = world.time;
        SFX.step();
      }
      // handle restart on game over
      if (world.phase === 'gameover' && input.get().has('confirm')) {
        const blob = loadWorld();
        const lvl = world.player.level;
        const next = createWorld();
        next.player.level = lvl;
        if (blob) next.deserialize(blob);
        Object.assign(world, next);
      }
      if (world.phase === 'victory' && input.get().has('confirm') && !world.ui.dialogue) {
        // restart for another run
        const next = createWorld();
        const lvl = world.player.level;
        next.player.level = lvl;
        Object.assign(world, next);
      }
    }
    acc -= FIXED;
  }

  pumpEvents();
  if (renderer) {
    renderer.draw(world, { cam: camera(), menu: menu.open ? menu : null });
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------- boot
(async function start() {
  try {
    assets = await loadAssets('./assets/');
    renderer = createRenderer(canvas, assets);
    const saved = loadWorld();
    if (saved) {
      world.deserialize(saved);
      world.toast('SAVE LOADED');
    }
    // start the audio context on the first gesture (browser policy)
    const unlock = () => { audio.init(); window.removeEventListener('keydown', unlock); window.removeEventListener('pointerdown', unlock); };
    window.addEventListener('keydown', unlock);
    window.addEventListener('pointerdown', unlock);

    boot.classList.add('gone');
    requestAnimationFrame(frame);
  } catch (err) {
    console.error(err);
    const el = boot.querySelector('.boot-load');
    el.textContent = `ERROR: ${err.message}`;
    el.classList.add('err');
  }
})();

app.addEventListener('contextmenu', (e) => e.preventDefault());

// Debug handle for automated smoke tests (tools/smoke.mjs). Read-mostly: the
// smoke test uses it to jump to the boss and read state back out.
window.__LOG_DEBUG__ = {
  world, input, menu, get fps() { return fpsEstimate; },
  character: (c) => { world.character = c; },
};
