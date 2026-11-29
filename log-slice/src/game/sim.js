// Core simulation. No DOM, no canvas, no timers: everything advances through
// step(dt) so tests and the browser run the identical code path.

import { CONFIG } from '../data/config.js';
import { ROOMS, isSolid } from '../data/rooms.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const len = (x, y) => Math.hypot(x, y) || 1;
const DIRS = [
  { x: 0, y: 1, key: 'down' },
  { x: 0, y: -1, key: 'up' },
  { x: 1, y: 0, key: 'right' },
  { x: -1, y: 0, key: 'left' },
];

function mkFighter(x, y, stats) {
  return {
    x, y, vx: 0, vy: 0,
    facing: { x: 0, y: 1 },
    hp: stats.hp, maxHp: stats.hp,
    ki: stats.ki, maxKi: stats.ki,
    atk: stats.atk, def: stats.def, spd: stats.spd,
    level: 1, exp: 0, expNext: CONFIG.growth.expFor(1),
    ...stats.extra,
  };
}

function playerStats(level = 1) {
  const g = CONFIG.growth;
  const p = CONFIG.player;
  return {
    hp: Math.round(40 + g.hp * (level - 1)),
    ki: Math.round(30 + g.ki * (level - 1)),
    atk: 6 + g.atk * (level - 1),
    def: 2 + g.def * (level - 1),
    spd: (p.vx + g.spd * (level - 1)) / p.vx,
  };
}

function spawnEnemy(def, room) {
  const base = CONFIG.enemies[def.kind];
  const lvl = Math.max(1, (room.spawn?.level ?? 3) - 2);
  return {
    kind: def.kind,
    x: def.x, y: def.y, vx: 0, vy: 0,
    facing: { x: -1, y: 0 },
    hp: Math.round(base.hp * (1 + (lvl - 1) * 0.12)),
    maxHp: Math.round(base.hp * (1 + (lvl - 1) * 0.12)),
    atk: base.atk, def: base.def, spd: base.spd,
    exp: base.exp, reach: base.reach, aggro: base.aggro,
    windup: base.windup, recover: base.recover, kbResist: base.kbResist,
    state: 'idle', timer: 0, alive: true, telegraph: 0, flash: 0, anim: 0, deadT: 0,
    homeX: def.x, homeY: def.y,
  };
}

function spawnBoss(room) {
  const b = CONFIG.boss;
  return {
    x: room.boss.x, y: room.boss.y, vx: 0, vy: 0,
    facing: { x: -1, y: 0 },
    hp: b.hp, maxHp: b.hp, atk: b.atk, def: b.def, exp: b.exp,
    phase: 1, alive: true,
    state: 'idle', timer: 0, telegraph: 0, telegraphKind: '',
    flash: 0, anim: 0, pattern: 0, shots: 0, deadT: 0,
  };
}

/** Advance a fighter with tile collision, resolving both axes independently. */
function moveWithCollision(w, f, w2, h2, nx, ny) {
  const room = w.room;
  const tile = CONFIG.tile;
  const solidAt = (px, py) => isSolid(room.grid.tiles, Math.floor(px / tile), Math.floor(py / tile));

  const testX = (x) => {
    const x0 = x - w2, x1 = x + w2;
    return solidAt(x0, ny - h2) || solidAt(x1, ny - h2) || solidAt(x0, ny + h2) || solidAt(x1, ny + h2);
  };
  const testY = (y) => {
    const y0 = y - h2, y1 = y + h2;
    return solidAt(nx - w2, y0) || solidAt(nx + w2, y0) || solidAt(nx - w2, y1) || solidAt(nx + w2, y1);
  };

  let x = f.x, y = f.y;
  if (!testX(nx)) x = nx;
  if (!testY(ny)) y = ny;
  f.x = x; f.y = y;
  f.insideSolid = solidAt(x, y);
  return { x, y };
}

export function createWorld(opts = {}) {
  const room = ROOMS[0];
  const w = {
    room,
    phase: 'play', // play | dialogue | victory | gameover
    time: 0,
    hitstop: 0,
    shake: 0,
    rng: opts.rng ?? Math.random,
    input: { down: new Set(), pressed: new Set() },
    ui: { toast: '', toastT: 0, dialogue: null, banner: { text: '', t: 0 } },
    projectiles: [],
    particles: [],
    popups: [],
    events: [],
    boss: spawnBoss(room),
    enemies: room.enemies.map((d) => spawnEnemy(d, room)),
  };

  const st = playerStats(room.spawn.level ?? 1);
  w.player = mkFighter(room.spawn.x, room.spawn.y, {
    ...st,
    extra: {
      level: room.spawn.level ?? 1,
      expNext: CONFIG.growth.expFor(room.spawn.level ?? 1),
      comboStage: 0, comboAtkTimer: 0, comboWindowT: 0,
      attack: null, dashT: 0, dashCd: 0, iframe: 0, hurtT: 0, charging: false,
      anim: 0, animT: 0, state: 'idle', facingName: 'down',
      maxHp: st.hp, maxKi: st.ki, hp: st.hp, ki: st.ki,
      level: 1,
    },
  });
  w.player.exp = 0;
  // the slice starts at the level the room says, with the stats that implies
  const startLevel = room.spawn.level ?? 1;
  Object.assign(w.player, playerStats(startLevel));
  w.player.hp = w.player.maxHp; w.player.ki = w.player.maxKi;
  w.player.level = startLevel;
  w.player.expNext = CONFIG.growth.expFor(startLevel);

  w.step = (dt) => stepWorld(w, dt);
  w.serialize = () => serialize(w);
  w.deserialize = (data) => deserialize(w, data);
  w.toast = (text) => { w.ui.toast = text; w.ui.toastT = 2.6; };
  w.emit = (name, data) => w.events.push({ name, data });
  return w;
}

function gainExp(w, amount) {
  const p = w.player;
  p.exp += amount;
  while (p.exp >= p.expNext) {
    p.exp -= p.expNext;
    p.level++;
    p.expNext = CONFIG.growth.expFor(p.level);
    const next = playerStats(p.level);
    // LoG2 style: stats are distributed automatically, hp/ki heal on level up
    p.maxHp = next.hp; p.maxKi = next.ki;
    p.atk = next.atk; p.def = next.def; p.spd = next.spd;
    p.hp = p.maxHp; p.ki = p.maxKi;
    w.ui.banner = { text: `LEVEL ${p.level}`, t: 1.8 };
    w.emit('levelup', { level: p.level });
  }
}

function damageFighter(w, target, dmg, kbx, kby, opts = {}) {
  const applied = Math.max(1, Math.round(dmg - (target.def ?? 0) * 0.5));
  target.hp -= applied;
  target.flash = 0.12;
  target.vx = kbx;
  target.vy = kby;
  w.popups.push({ x: target.x, y: target.y - 26, text: String(applied), t: 0.6, crit: applied > 10 });
  w.particles.push({ kind: 'hitspark', x: target.x, y: target.y - 14, t: 0, life: 0.16, dir: 1 });
  w.shake = Math.max(w.shake, opts.shake ?? 1.6);
  return applied;
}

function playerAttackHitbox(w) {
  const a = w.player.attack;
  if (!a || a.phase !== 'active') return null;
  const def = CONFIG.player.combo[a.stage - 1];
  const p = w.player;
  const fx = p.facing.x, fy = p.facing.y;
  const cx = p.x + fx * (def.reach * 0.5 + 4);
  const cy = p.y - 10 + fy * (def.reach * 0.5 + 4);
  return { x: cx, y: cy, rx: fx ? def.reach * 0.5 + 4 : def.h * 0.8, ry: fy ? def.reach * 0.5 + 4 : def.h * 0.8, def, fx, fy };
}

function enemyAABB(e, w2 = 8, h2 = 12) {
  return { x0: e.x - w2, x1: e.x + w2, y0: e.y - h2 - 6, y1: e.y + 4 };
}

function overlapCircleBox(c, b) {
  const nx = clamp(c.x, b.x0, b.x1);
  const ny = clamp(c.y, b.y0, b.y1);
  return (c.x - nx) ** 2 + (c.y - ny) ** 2 <= c.r * c.r;
}

function stepWorld(w, dt) {
  if (w.phase === 'victory') {
    w.time += dt;
    w.player.anim += dt;
    if (w.ui.banner.t > 0) w.ui.banner.t -= dt;
    return;
  }
  if (w.phase === 'gameover') { w.time += dt; return; }
  // Edge detection lives in the sim so any caller (browser or test) only has to
  // report which keys are held down this frame.
  const pressed = new Set(w.input.pressed ?? []);
  for (const k of w.input.down) if (!(w.input.prevDown ?? new Set()).has(k)) pressed.add(k);
  w.input.prevDown = new Set(w.input.down);

  if (w.ui.dialogue) {
    // A dialogue box stops time: the community confirmed this is how the games
    // behave ("When you are in a dialogue box, the game stop the time").
    if (pressed.has('interact') || pressed.has('attack')) advanceDialogue(w);
    return;
  }

  if (w.hitstop > 0) {
    w.hitstop -= dt;
    return;
  }

  w.time += dt;
  const p = w.player;
  const inp = w.input.down;
  // Edge detection lives in the sim so any caller (browser or test) only has to
  // report which keys are held down this frame.
  w.input.pressed = new Set();

  // ---------------------------------------------------------------- player
  p.iframe = Math.max(0, p.iframe - dt);
  p.dashCd = Math.max(0, p.dashCd - dt);
  p.comboWindowT = Math.max(0, p.comboWindowT - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);
  if (!p.attack && p.comboWindowT === 0) p.comboStage = 0;

  const moving = inp.has('left') || inp.has('right') || inp.has('up') || inp.has('down');
  const busy = !!p.attack || p.dashT > 0;
  p.charging = inp.has('charge') && !busy;

  if (!busy && !p.hurtT) {
    let dx = (inp.has('right') ? 1 : 0) - (inp.has('left') ? 1 : 0);
    let dy = (inp.has('down') ? 1 : 0) - (inp.has('up') ? 1 : 0);
    if (dx || dy) {
      // axis-aligned facing: the games have no diagonal facing, and no
      // diagonal knockback (fan-game-chat, 6 May 2026)
      p.facing = Math.abs(dx) >= Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
      const sp = CONFIG.player.vx * p.spd;
      const n = len(dx, dy);
      p.vx = (dx / n) * sp;
      p.vy = (dy / n) * sp * (CONFIG.player.vy / CONFIG.player.vx);
      if (p.charging) { p.vx *= 0.2; p.vy *= 0.2; }
    } else {
      p.vx *= Math.pow(0.0001, dt);
      p.vy *= Math.pow(0.0001, dt);
      if (p.charging) p.vx = p.vy = 0;
    }
  }

  // dash
  if (pressed.has('dash') && p.dashCd === 0 && !p.attack) {
    p.dashT = CONFIG.player.dashTime;
    p.dashCd = CONFIG.player.dashCooldown;
    p.dashDir = { ...p.facing };
    p.iframe = Math.max(p.iframe, CONFIG.player.dashTime * 0.8);
    w.particles.push({ kind: 'dust', x: p.x, y: p.y, t: 0, life: 0.24, dir: 1 });
  }
  if (p.dashT > 0) {
    p.dashT -= dt;
    p.vx = p.dashDir.x * CONFIG.player.dashSpeed;
    p.vy = p.dashDir.y * CONFIG.player.dashSpeed;
    if ((p.dashT * 60) % 4 < 1) w.particles.push({ kind: 'dust', x: p.x, y: p.y, t: 0, life: 0.2, dir: 1 });
  }

  if (p.charging) {
    p.ki = Math.min(p.maxKi, p.ki + CONFIG.player.chargeRate * dt);
    p.anim += dt * 0.6;
    if (Math.random() < dt * 30) {
      w.particles.push({ kind: 'aura', x: p.x, y: p.y - 16, t: 0, life: 0.25, dir: 1 });
    }
  } else {
    p.ki = Math.min(p.maxKi, p.ki + CONFIG.player.kiRegenIdle * dt);
  }

  // attack
  if (pressed.has('attack') && !p.attack && p.dashT <= 0 && !p.hurtT) {
    const stage = p.comboWindowT > 0 ? Math.min(3, p.comboStage + 1) : 1;
    p.comboStage = stage;
    p.comboWindowT = 0;
    p.attack = { stage, phase: 'windup', t: 0, hit: new Set() };
    p.vx *= 0.2; p.vy *= 0.2;
    w.emit('melee', { stage });
  }
  if (p.attack) {
    const a = p.attack;
    const def = CONFIG.player.combo[a.stage - 1];
    a.t += dt;
    if (a.phase === 'windup' && a.t >= def.windup) { a.phase = 'active'; a.t = 0; }
    else if (a.phase === 'active' && a.t >= def.active) { a.phase = 'recover'; a.t = 0; }
    else if (a.phase === 'recover' && a.t >= def.recover) {
      p.attack = null;
      p.comboWindowT = CONFIG.player.comboWindow;
      if (p.comboStage === 3) { p.comboStage = 0; p.comboWindowT = 0; }
    }
    // active hitbox
    const box = playerAttackHitbox(w);
    if (box) {
      for (const e of w.enemies) {
        if (!e.alive || a.hit.has(e)) continue;
        const b = enemyAABB(e);
        if (overlapCircleBox({ x: box.x, y: box.y - 4, r: Math.max(box.rx, box.ry) }, b)) {
          a.hit.add(e);
          const dmg = box.def.dmg * p.atk * 1.1;
          damageFighter(w, e, dmg, box.fx * (box.def.kb / 60) * 10, box.fy * (box.def.kb / 60) * 10,
            { shake: a.stage === 3 ? 3 : 1.5 });
          w.hitstop = CONFIG.player.hitstop * (a.stage === 3 ? 1.6 : 1);
          if (e.hp <= 0) killEnemy(w, e);
          else { e.state = 'hurt'; e.timer = 0.24; }
        }
      }
      // boss
      if (w.boss.alive && !a.hit.has(w.boss)) {
        const b = { x0: w.boss.x - 16, x1: w.boss.x + 16, y0: w.boss.y - 40, y1: w.boss.y + 6 };
        if (overlapCircleBox({ x: box.x, y: box.y - 4, r: Math.max(box.rx, box.ry) }, b)) {
          a.hit.add(w.boss);
          damageFighter(w, w.boss, box.def.dmg * p.atk * 0.85, 0, 0, { shake: 2 });
          w.hitstop = CONFIG.player.hitstop;
          if (w.boss.hp <= 0) killBoss(w);
        }
      }
    }
  }

  // ki blast
  if (pressed.has('ki') && !p.attack && !p.hurtT && p.ki >= CONFIG.player.kiCost) {
    p.ki -= CONFIG.player.kiCost;
    const fx = p.facing.x || 0, fy = p.facing.y || 0;
    w.projectiles.push({
      kind: 'kiblast', x: p.x + fx * 10, y: p.y - 12 + fy * 10,
      vx: fx * 190, vy: fy * 190, t: 0, hostile: false,
      dmg: 6 + p.atk * 0.8, r: 5, alive: true,
    });
    p.animT = 0.12;
    w.emit('kiblast', {});
  }

  // interact (save pad)
  if (pressed.has('interact')) {
    for (const pad of w.room.pads) {
      if (Math.hypot(p.x - pad.x, p.y - pad.y) < 20) {
        p.hp = p.maxHp; p.ki = p.maxKi;
        w.toast('SAVED. HP AND KI RESTORED.');
        w.emit('save', { pad });
        w.particles.push({ kind: 'heal', x: p.x, y: p.y - 14, t: 0, life: 0.4, dir: 1 });
        break;
      }
    }
  }

  // gate collision (the bridge gate needs the player to be at its level)
  for (const gate of w.room.gates) {
    const dx = p.x - gate.x, dy = p.y - gate.y;
    if (Math.abs(dx) < 12 && Math.abs(dy) < 24) {
      if (p.level < gate.level) {
        p.x += Math.sign(dx || -1) * 90 * dt * 3;
        if (!w.ui.toast || w.ui.toastT <= 0) w.toast(`LEVEL ${gate.level} REQUIRED`);
      }
    }
  }

  // movement integration
  const nx = p.x + p.vx * dt;
  const ny = p.y + p.vy * dt;
  const before = { x: p.x, y: p.y };
  moveWithCollision(w, p, CONFIG.player.w * 0.5, CONFIG.player.h * 0.5, nx, ny);
  // knockback decay handled through vx/vy damping above via input branch
  if (p.hurtT > 0) {
    p.vx *= Math.pow(0.001, dt * 2);
    p.vy *= Math.pow(0.001, dt * 2);
    const k = moveWithCollision(w, p, CONFIG.player.w * 0.5, CONFIG.player.h * 0.5, p.x + p.vx * dt, p.y + p.vy * dt);
    void k;
  }
  const moved = Math.hypot(p.x - before.x, p.y - before.y);
  p.animT += dt;
  if (moved > 0.02) p.state = 'walk';
  else if (p.charging) p.state = 'charge';
  else p.state = 'stand';
  if (p.attack) p.state = 'attack';
  p.anim = (p.anim ?? 0) + dt * (moved > 2 ? 11 : 5);

  // --------------------------------------------------------------- enemies
  for (const e of w.enemies) {
    if (!e.alive) { e.deadT += dt; continue; }
    e.hurtT = Math.max(0, (e.hurtT ?? 0) - dt);
    e.flash = Math.max(0, e.flash - dt);
    e.anim += dt * 6;
    const dx = p.x - e.x, dy = p.y - e.y;
    const dist = Math.hypot(dx, dy);

    if (e.state === 'hurt') {
      e.timer -= dt;
      if (e.timer <= 0) e.state = 'idle';
    }

    if (e.state === 'windup') {
      e.timer -= dt;
      e.telegraph = 1 - e.timer / e.windup;
      if (e.timer <= 0) { e.state = 'strike'; e.timer = 0.12; }
    } else if (e.state === 'strike') {
      e.timer -= dt;
      if (dist < e.reach + 12 && p.hurtT <= 0 && p.iframe <= 0) {
        p.hp -= Math.max(1, Math.round(e.atk - p.def * 0.5));
        p.hurtT = 0.3;
        p.iframe = CONFIG.player.iframes;
        const d = len(dx, dy);
        p.vx = (dx / d) * 120; p.vy = (dy / d) * 120;
        w.shake = 2.2;
        w.popups.push({ x: p.x, y: p.y - 30, text: String(Math.max(1, Math.round(e.atk - p.def * 0.5))), t: 0.6, hurt: true });
        w.emit('playerHurt', {});
        if (p.hp <= 0) { p.hp = 0; w.phase = 'gameover'; w.emit('gameover', {}); }
      }
      if (e.timer <= 0) { e.state = 'recover'; e.timer = e.recover; }
    } else if (e.state === 'recover') {
      e.timer -= dt;
      if (e.timer <= 0) { e.state = 'idle'; e.telegraph = 0; }
    } else if (e.state !== 'hurt' && e.hurtT <= 0) {
      e.telegraph = 0;
      if (dist < e.aggro) {
        if (dist <= e.reach + 8) {
          e.state = 'windup';
          e.timer = e.windup;
          e.facing = { x: Math.sign(dx), y: 0 };
        } else {
          const d = len(dx, dy);
          e.vx = (dx / d) * e.spd;
          e.vy = (dy / d) * e.spd;
          if (Math.abs(dx) > 2) e.facing = { x: Math.sign(dx), y: 0 };
          if (e.vx !== 0) void 0;
          e.state = 'walk';
        }
      } else if (Math.hypot(e.x - e.homeX, e.y - e.homeY) > 8) {
        const hx = e.homeX - e.x, hy = e.homeY - e.y, d = len(hx, hy);
        e.vx = (hx / d) * e.spd * 0.5; e.vy = (hy / d) * e.spd * 0.5;
        e.state = 'walk';
      } else {
        e.vx = 0; e.vy = 0; e.state = 'idle';
      }
      moveWithCollision(w, e, 7, 6, e.x + e.vx * dt, e.y + e.vy * dt);
    }
  }

  // ------------------------------------------------------------------ boss
  stepBoss(w, dt);

  // ------------------------------------------------------------ projectiles
  for (const pr of w.projectiles) {
    if (!pr.alive) continue;
    pr.t += dt;
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;
    if (pr.t > 1.6) pr.alive = false;
    const tx = Math.floor(pr.x / CONFIG.tile), ty = Math.floor(pr.y / CONFIG.tile);
    if (isSolid(w.room.grid.tiles, tx, ty)) {
      pr.alive = false;
      w.particles.push({ kind: 'explosion', x: pr.x, y: pr.y, t: 0, life: 0.3, dir: 1 });
      continue;
    }
    if (!pr.hostile) {
      for (const e of w.enemies) {
        if (!e.alive) continue;
        const b = enemyAABB(e);
        if (pr.x > b.x0 && pr.x < b.x1 && pr.y > b.y0 && pr.y < b.y1) {
          pr.alive = false;
          damageFighter(w, e, pr.dmg, pr.vx * 0.06, 0, { shake: 1.2 });
          w.hitstop = 0.03;
          w.particles.push({ kind: 'explosion', x: pr.x, y: pr.y, t: 0, life: 0.3, dir: 1 });
          if (e.hp <= 0) killEnemy(w, e);
          break;
        }
      }
      if (pr.alive && w.boss.alive) {
        const b = { x0: w.boss.x - 16, x1: w.boss.x + 16, y0: w.boss.y - 40, y1: w.boss.y + 6 };
        if (pr.x > b.x0 && pr.x < b.x1 && pr.y > b.y0 && pr.y < b.y1) {
          pr.alive = false;
          damageFighter(w, w.boss, pr.dmg * 0.8, 0, 0);
          if (w.boss.hp <= 0) killBoss(w);
        }
      }
    } else {
      if (p.iframe <= 0 && Math.hypot(pr.x - p.x, pr.y - (p.y - 10)) < pr.r + 8) {
        pr.alive = false;
        p.hp -= Math.max(1, Math.round(pr.dmg - p.def * 0.5));
        p.hurtT = 0.3; p.iframe = CONFIG.player.iframes;
        w.shake = 2;
        w.particles.push({ kind: 'explosion', x: pr.x, y: pr.y, t: 0, life: 0.3, dir: 1 });
        if (p.hp <= 0) { p.hp = 0; w.phase = 'gameover'; w.emit('gameover', {}); }
      }
    }
  }
  w.projectiles = w.projectiles.filter((pr) => pr.alive);

  // -------------------------------------------------------------- particles
  for (const pa of w.particles) pa.t += dt;
  w.particles = w.particles.filter((pa) => pa.t < pa.life);
  for (const po of w.popups) { po.t -= dt; po.y -= 26 * dt; }
  w.popups = w.popups.filter((po) => po.t > 0);
  w.shake = Math.max(0, w.shake - dt * 12);
  if (w.ui.toastT > 0) w.ui.toastT -= dt;
  if (w.ui.banner.t > 0) w.ui.banner.t -= dt;

}

function killEnemy(w, e) {
  e.alive = false;
  e.deadT = 0;
  e.hp = 0;
  w.particles.push({ kind: 'explosion', x: e.x, y: e.y - 12, t: 0, life: 0.35, dir: 1 });
  gainExp(w, e.exp);
  w.emit('kill', { kind: e.kind });
}

function killBoss(w) {
  w.boss.alive = false;
  w.boss.hp = 0;
  w.boss.deadT = 0;
  w.shake = 6;
  w.particles.push({ kind: 'explosion', x: w.boss.x, y: w.boss.y - 20, t: 0, life: 0.5, dir: 1 });
  w.ui.dialogue = {
    lines: [
      'FROSTREIGN: IMPRESSIVE. NO ONE HAS EVER BROKEN MY FORM BEFORE.',
      'THE VALLEY IS YOURS, SAIYAN. THE ROAD AHEAD IS NOT.',
      '--- VERTICAL SLICE COMPLETE ---',
    ],
    i: 0, chars: 0,
  };
  w.emit('victory', {});
}

function stepBoss(w, dt) {
  const b = w.boss;
  if (!b.alive) { b.deadT += dt; return; }
  const p = w.player;
  const d = Math.hypot(p.x - b.x, p.y - b.y);
  if (d > 260) return; // dormant until you get close
  b.active = true;
  b.anim += dt * 5;
  b.flash = Math.max(0, b.flash - dt);
  b.facing = { x: Math.sign(p.x - b.x) || 1, y: 0 };
  const cfg = CONFIG.boss;
  const phase2 = b.hp / b.maxHp <= cfg.phase2At;
  b.phase = phase2 ? 2 : 1;
  const speedUp = phase2 ? 0.62 : 1;

  if (b.state === 'idle') {
    b.timer -= dt;
    if (b.timer <= 0) {
      // cycle patterns; phase 2 unlocks the slam
      const pool = phase2 ? ['dash', 'volley', 'slam'] : ['dash', 'volley'];
      b.next = pool[Math.floor(w.rng() * pool.length) % pool.length];
      b.state = 'telegraph';
      b.telegraphKind = b.next;
      b.timer = cfg.patterns[b.next].windup * speedUp;
      b.telegraph = 0;
    }
  } else if (b.state === 'telegraph') {
    b.timer -= dt;
    b.telegraph = 1 - b.timer / (cfg.patterns[b.telegraphKind].windup * speedUp);
    if (b.timer <= 0) {
      b.state = 'active';
      b.timer = cfg.patterns[b.telegraphKind].active;
      b.telegraph = 0;
      b.shots = 0;
      b.hitPlayer = false;
      if (b.telegraphKind === 'dash') {
        b.dashDir = { x: Math.sign(p.x - b.x) || 1, y: Math.sign(p.y - b.y) };
      }
      if (b.telegraphKind === 'slam') {
        b.slamX = b.x; b.slamY = b.y - 6;
      }
    }
  } else if (b.state === 'active') {
    b.timer -= dt;
    const pat = cfg.patterns[b.telegraphKind];
    if (b.telegraphKind === 'dash') {
      b.x += b.dashDir.x * pat.speed * (phase2 ? 1.25 : 1) * dt;
      b.y += b.dashDir.y * pat.speed * (phase2 ? 1.25 : 1) * dt;
      b.x = clamp(b.x, 16, w.room.w * CONFIG.tile - 16);
      b.y = clamp(b.y, 16, w.room.h * CONFIG.tile - 16);
      if (!b.hitPlayer && Math.hypot(p.x - b.x, p.y - b.y) < 26) {
        b.hitPlayer = true;
        hurtPlayer(w, pat.dmg);
      }
    } else if (b.telegraphKind === 'volley') {
      const shotIdx = Math.floor((pat.active - b.timer) / pat.gap);
      if (shotIdx > b.shots) {
        b.shots = shotIdx;
        const dx = p.x - b.x, dy = p.y - (b.y - 16);
        const dl = len(dx, dy);
        w.projectiles.push({
          kind: 'ki', x: b.x, y: b.y - 16, vx: (dx / dl) * 140, vy: (dy / dl) * 140,
          t: 0, hostile: true, dmg: pat.dmg, r: 6, alive: true,
        });
      }
    } else if (b.telegraphKind === 'slam') {
      if (!b.slammed) {
        b.slammed = true;
        w.shake = 5;
        w.particles.push({ kind: 'explosion', x: b.slamX, y: b.slamY + 10, t: 0, life: 0.4, dir: 1 });
        w.particles.push({ kind: 'explosion', x: b.slamX - 24, y: b.slamY + 4, t: 0, life: 0.35, dir: 1 });
        w.particles.push({ kind: 'explosion', x: b.slamX + 24, y: b.slamY + 4, t: 0, life: 0.35, dir: 1 });
        if (Math.hypot(p.x - b.slamX, p.y - b.slamY) < pat.radius) hurtPlayer(w, pat.dmg);
      }
    }
    if (b.timer <= 0) {
      b.state = 'recover';
      b.timer = cfg.patterns[b.telegraphKind].recover * speedUp;
      b.slammed = false;
    }
  } else if (b.state === 'recover') {
    b.timer -= dt;
    if (b.timer <= 0) {
      b.state = 'idle';
      b.timer = cfg.patternCooldown * speedUp;
      b.telegraphKind = '';
    }
  }
  b.telegraph = b.state === 'telegraph' ? b.telegraph : 0;
}

function hurtPlayer(w, dmg) {
  const p = w.player;
  if (p.iframe > 0) return;
  const applied = Math.max(1, Math.round(dmg - p.def * 0.5));
  p.hp -= applied;
  p.hurtT = 0.35;
  p.iframe = CONFIG.player.iframes;
  const dx = p.x - w.boss.x, dy = p.y - w.boss.y, d = len(dx, dy);
  p.vx = (dx / d) * 160; p.vy = (dy / d) * 160;
  w.shake = 3;
  w.popups.push({ x: p.x, y: p.y - 30, text: String(applied), t: 0.6, hurt: true });
  w.emit('playerHurt', {});
  if (p.hp <= 0) { p.hp = 0; w.phase = 'gameover'; w.emit('gameover', {}); }
}

function advanceDialogue(w) {
  const d = w.ui.dialogue;
  if (d.chars < d.lines[d.i].length) { d.chars = d.lines[d.i].length; return; }
  d.i++;
  d.chars = 0;
  if (d.i >= d.lines.length) {
    w.ui.dialogue = null;
    if (w.phase !== 'victory') w.phase = 'victory';
  }
}

function serialize(w) {
  const p = w.player;
  return {
    v: 1,
    level: p.level, exp: p.exp, hp: p.hp, ki: p.ki,
    room: w.room.id,
    x: w.room.spawn.x, y: w.room.spawn.y,
    killed: w.enemies.filter((e) => !e.alive).length,
    bossDefeated: !w.boss.alive,
  };
}

function deserialize(w, data) {
  if (!data || data.v !== 1) return;
  const p = w.player;
  p.level = data.level;
  const st = playerStats(data.level);
  p.maxHp = st.hp; p.maxKi = st.ki; p.atk = st.atk; p.def = st.def; p.spd = st.spd;
  p.hp = Math.min(data.hp, p.maxHp);
  p.ki = Math.min(data.ki, p.maxKi);
  p.exp = data.exp ?? 0;
  p.expNext = CONFIG.growth.expFor(p.level);
  w.player.x = data.x ?? w.room.spawn.x;
  w.player.y = data.y ?? w.room.spawn.y;
}

export { playerStats, DIRS };
