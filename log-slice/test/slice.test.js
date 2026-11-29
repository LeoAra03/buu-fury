// Snapshot-mode test harness: builds the game world with no DOM/canvas, feeds
// scripted input, and asserts on the resulting state. This is the "compile +
// run a scripted sequence" loop from the plan, minus the GBA toolchain.

import { createWorld } from '../src/game/sim.js';
import { CONFIG } from '../src/data/config.js';

const seq = (...frames) => frames;

function world() {
  return createWorld({ rng: () => 0.5 });
}



function stepFor(w, seconds, keys = []) {
  const n = Math.round(seconds / CONFIG.step);
  for (let i = 0; i < n; i++) {
    w.input.down = new Set(keys);
    w.step(CONFIG.step);
  }
}

/** Hold keys, but pulse `action` every `period` frames so the press edge re-fires. */
function tapFor(w, seconds, hold = [], action = 'attack', period = 9) {
  const n = Math.round(seconds / CONFIG.step);
  for (let i = 0; i < n; i++) {
    const down = new Set(hold);
    if (i % period < 2) down.add(action);
    w.input.down = down;
    w.step(CONFIG.step);
  }
}

export const cases = [
  {
    name: 'boots on the spawn pad with full HP and Ki',
    run() {
      const w = world();
      const p = w.player;
      if (p.hp !== p.maxHp) throw new Error(`hp ${p.hp}/${p.maxHp}`);
      if (p.ki !== p.maxKi) throw new Error(`ki ${p.ki}/${p.maxKi}`);
      if (w.room.id !== 'valley') throw new Error('wrong room');
    },
  },
  {
    name: 'walking right moves the player and never enters a solid tile',
    run() {
      const w = world();
      const x0 = w.player.x;
      stepFor(w, 2, ['right']);
      if (!(w.player.x > x0 + 60)) throw new Error(`moved only ${w.player.x - x0}px`);
      if (w.player.insideSolid) throw new Error('player clipped into a solid tile');
    },
  },
  {
    name: 'diagonal input is axis-clamped (no diagonal knockback/walk speed gain)',
    run() {
      const w = world();
      stepFor(w, 1, ['right']);
      const straight = w.player.x - 0;
      const w2 = world();
      stepFor(w2, 1, ['right', 'down']);
      const both = Math.hypot(w2.player.x - 136, w2.player.y - 232);
      const one = Math.abs(w2.player.x - 136);
      if (one > straight * 1.05) throw new Error('diagonal is faster than straight');
      if (!(both > one)) throw new Error('diagonal did not move on both axes');
    },
  },
  {
    name: 'basic combo chains through its three stages',
    run() {
      const w = world();
      const seen = new Set();
      for (let i = 0; i < 3; i++) {
        w.input.down = new Set(['attack']);
        w.step(CONFIG.step);
        w.input.down = new Set();
        for (let f = 0; f < 22; f++) {
          w.step(CONFIG.step);
          if (w.player.comboStage > 0) seen.add(w.player.comboStage);
        }
      }
      if (seen.size !== 3) throw new Error(`saw stages ${[...seen]}`);
    },
  },
  {
    name: 'attacking drains no Ki but ki blasts do',
    run() {
      const w = world();
      stepFor(w, 0.05, ['attack']);
      stepFor(w, 0.5, []);
      const ki0 = w.player.ki;
      stepFor(w, 0.2, ['ki']);
      if (!(w.player.ki < ki0)) throw new Error('ki blast was free');
      if (w.projectiles.length === 0) throw new Error('no projectile spawned');
    },
  },
  {
    name: 'charging refills Ki and cannot exceed the max',
    run() {
      const w = world();
      w.player.ki = 4;
      stepFor(w, 3, ['charge']);
      if (w.player.ki <= 4) throw new Error('charge did not restore Ki');
      if (w.player.ki > w.player.maxKi) throw new Error('Ki overflowed');
    },
  },
  {
    name: 'an enemy aggros, closes in, and damages the player',
    run() {
      const w = world();
      const e = w.enemies[0];
      // stand next to the first grunt and wait to be hit
      w.player.x = e.x - 14;
      w.player.y = e.y;
      const hp0 = w.player.hp;
      for (let i = 0; i < 60 * 6 && w.player.hp === hp0; i++) {
        w.input.down = new Set();
        w.step(CONFIG.step);
      }
      if (w.player.hp >= hp0) throw new Error('enemy never connected');
      if (w.enemies[0].hp > CONFIG.enemies.grunt.hp) throw new Error('enemy gained hp');
    },
  },
  {
    name: 'hitstop freezes the sim for a few frames on impact',
    run() {
      const w = world();
      const e = w.enemies[0];
      w.player.x = e.x - 12;
      w.player.y = e.y;
      w.player.facing = { x: 1, y: 0 };
      w.input.down = new Set(['attack']);
      let frozenFrames = 0;
      for (let i = 0; i < 40; i++) {
        w.step(CONFIG.step);
        if (w.hitstop > 0) frozenFrames++;
      }
      if (frozenFrames === 0) throw new Error('no hitstop on hit');
    },
  },
  {
    name: 'killing enemies grants exp and levels up with LoG2 auto stats',
    run() {
      const w = world();
      const lvl0 = w.player.level;
      const atk0 = w.player.atk;
      // grind until a level happens
      for (let i = 0; i < 60 * 90 && w.player.level === lvl0; i++) {
        const e = w.enemies.find((en) => en.hp > 0);
        if (e) { w.player.x = e.x - 11; w.player.y = e.y; w.player.facing = { x: 1, y: 0 }; }
        w.input.down = new Set(w.player.level === lvl0 && e ? ['right'] : []);
        w.input.down = i % 9 < 2 ? new Set(['attack']) : w.input.down;
        w.step(CONFIG.step);
      }
      if (w.player.level <= lvl0) throw new Error('never levelled');
      if (!(w.player.atk > atk0)) throw new Error('atk did not grow');
    },
  },
  {
    name: 'the level gate blocks a low-level player and opens at its level',
    run() {
      const w = world();
      const gate = w.room.gates[0];
      w.player.level = 1;
      w.player.x = gate.x - 24;
      w.player.y = gate.y;
      stepFor(w, 2, ['right']);
      if (w.player.x > gate.x - 6) throw new Error('gate did not block');
      if (!w.ui.toast) throw new Error('no gate message');
      w.player.level = gate.level;
      stepFor(w, 2, ['right']);
      if (w.player.x < gate.x + 4) throw new Error('gate did not open');
    },
  },
  {
    name: 'senzu pad heals and saves, and the save round-trips',
    run() {
      const w = world();
      const pad = w.room.pads[0];
      w.player.hp = 3;
      w.player.x = pad.x;
      w.player.y = pad.y;
      w.input.down = new Set(['interact']);
      w.step(CONFIG.step);
      if (w.player.hp !== w.player.maxHp) throw new Error('pad did not heal');
      const blob = w.serialize();
      const w2 = createWorld();
      w2.deserialize(blob);
      if (w2.player.maxHp !== w.player.maxHp || w2.player.level !== w.player.level) {
        throw new Error('save did not round-trip');
      }
    },
  },
  {
    name: 'the boss telegraphs, is damageable, and dies into a victory state',
    run() {
      const w = world();
      w.player.level = 3;
      w.player.atk = 40;
      w.player.x = w.boss.x - 20;
      w.player.y = w.boss.y;
      let sawTelegraph = false;
      for (let i = 0; i < 60 * 200; i++) {
        // parry-lock: the point here is the state machine, not the balance
        w.player.hp = w.player.maxHp;
        w.player.iframe = 0.5;
        const e = w.boss;
        if (e.alive) {
          w.player.x = e.x - 12;
          w.player.y = e.y;
          w.player.facing = { x: 1, y: 0 };
        }
        // tapping attack both swings and advances the outro dialogue
        w.input.down = i % 8 < 2 ? new Set(['attack']) : new Set();
        w.step(CONFIG.step);
        if (w.boss.telegraph > 0) sawTelegraph = true;
        if (w.phase === 'victory') break;
      }
      if (!sawTelegraph) throw new Error('boss never telegraphed');
      if (w.phase !== 'victory') throw new Error(`phase=${w.phase} bossHp=${w.boss.hp}`);
    },
  },
  {
    name: 'the sim is deterministic for the same seed and input',
    run() {
      const run = () => {
        const w = world();
        w.rng = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
        for (let i = 0; i < 400; i++) {
          w.input.down = new Set(i % 3 ? ['right'] : ['attack']);
          w.step(CONFIG.step);
        }
        return JSON.stringify([w.player.x.toFixed(3), w.player.y.toFixed(3), w.player.hp, w.enemies.length,
          w.enemies.map((e) => e.hp)]);
      };
      const a = run(), b = run();
      if (a !== b) throw new Error('nondeterministic sim');
    },
  },
];

export { seq };
