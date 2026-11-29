// Canvas renderer. Reads the sim, never mutates it.

import { CONFIG } from './data/config.js';
import { T } from './data/rooms.js';

const TILE_NAMES = ['grass', 'grass_tall', 'path', 'sand', 'stone', 'water', 'water_a', 'water_b',
  'rock', 'tree', 'wall', 'roof', 'window', 'flower', 'pad', 'lava'];

const HERO_SHEET = { goku: 'hero_goku', piccolo: 'hero_piccolo' };

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`failed to load ${src}`));
    img.src = src;
  });
}

export async function loadAssets(base = './assets/') {
  const res = await fetch(`${base}assets.json`);
  if (!res.ok) throw new Error('assets.json missing');
  const manifest = await res.json();
  const names = new Set([manifest.tiles.file, manifest.fx.file, manifest.ui.file, manifest.font.file]);
  for (const s of Object.values(manifest.sheets)) names.add(s.file);
  const images = {};
  await Promise.all([...names].map(async (n) => { images[n] = await loadImage(base + n); }));
  return { manifest, images };
}

/** Same as loadAssets, but for Node: the images are decoded by the caller's
 *  canvas implementation and handed in as { name: Image }. */
export function createAssetsFromImages(manifest, images) {
  return { manifest, images };
}

/** The canvas implementation the renderer draws with. In the browser this is
 *  document.createElement('canvas'); in Node it is @napi-rs/canvas. */
export function setSurfaceFactory(fn) { makeCanvas = fn; }
let makeCanvas = () => document.createElement('canvas');

export function createRenderer(canvas, assets) {
  canvas.width = CONFIG.view.w;
  canvas.height = CONFIG.view.h;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.imageSmoothingEnabled = false;

  const { manifest, images } = assets;
  const U = manifest.ui;
  const F = manifest.font;
  const fontAtlas = tintFont(images[F.file], '#ffffff');
  const tintCache = new Map();

  function tintFont(img, color) {
    const c = makeCanvas();
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  function tinted(color) {
    if (!tintCache.has(color)) tintCache.set(color, tintFont(images[F.file], color));
    return tintCache.get(color);
  }

  function text(str, x, y, color = '#ffffff', opts = {}) {
    const atlas = tinted(color);
    const scale = opts.scale ?? 1;
    const s = String(str).toUpperCase();
    let cx = Math.round(x);
    for (const ch of s) {
      const code = ch.charCodeAt(0);
      if (code < F.first || code >= F.first + F.count) { cx += F.advance * scale; continue; }
      const i = code - F.first;
      const sx = (i % F.cols) * F.charW;
      const sy = Math.floor(i / F.cols) * F.charH;
      ctx.drawImage(atlas, sx, sy, F.charW, F.charH,
        cx, Math.round(y), F.charW * scale, F.charH * scale);
      cx += F.advance * scale;
    }
    return cx - Math.round(x);
  }

  function textWidth(str, scale = 1) {
    return String(str).length * F.advance * scale;
  }

  /** 9-slice panel from ui.png (16x16 source, 6px corners) */
  function panel(x, y, w, h, which = 'panel') {
    const src = U.panels[which];
    const [sx, sy, ss] = src;
    const img = images[U.file];
    const r = U.corner ?? 6;
    const xx = Math.round(x), yy = Math.round(y);
    const ww = Math.max(r * 2, Math.round(w)), hh = Math.max(r * 2, Math.round(h));
    const midW = ww - r * 2, midH = hh - r * 2;
    const smW = ss - r * 2;

    ctx.drawImage(img, sx, sy, r, r, xx, yy, r, r);
    ctx.drawImage(img, sx + ss - r, sy, r, r, xx + ww - r, yy, r, r);
    ctx.drawImage(img, sx, sy + ss - r, r, r, xx, yy + hh - r, r, r);
    ctx.drawImage(img, sx + ss - r, sy + ss - r, r, r, xx + ww - r, yy + hh - r, r, r);

    if (midW > 0) {
      ctx.drawImage(img, sx + r, sy, smW, r, xx + r, yy, midW, r);
      ctx.drawImage(img, sx + r, sy + ss - r, smW, r, xx + r, yy + hh - r, midW, r);
    }
    if (midH > 0) {
      ctx.drawImage(img, sx, sy + r, r, smW, xx, yy + r, r, midH);
      ctx.drawImage(img, sx + ss - r, sy + r, r, smW, xx + ww - r, yy + r, r, midH);
      if (midW > 0) ctx.drawImage(img, sx + r, sy + r, smW, smW, xx + r, yy + r, midW, midH);
    }
  }

  function bar(kind, x, y, w, h, pct) {
    const [sx, sy] = U.bars[kind];
    const [bw, bh] = U.bars.size;
    const img = images[U.file];
    pct = Math.max(0, Math.min(1, pct));
    ctx.drawImage(img, sx, sy, bw, bh, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    if (pct > 0) {
      const fw = Math.max(1, Math.round((w - 2) * pct));
      // fill strip lives at rows +2..+8 of the source bar
      ctx.drawImage(img, sx + 1, sy + 2, bw - 2, bh - 4,
        Math.round(x) + 1, Math.round(y) + 2, fw, Math.max(1, Math.round(h) - 4));
    }
  }

  function icon(name, x, y) {
    const [sx, sy, w, h] = U.icons[name];
    ctx.drawImage(images[U.file], sx, sy, w, h, Math.round(x), Math.round(y), w, h);
  }

  function drawSprite(sheet, state, dir, frame, x, y, flip, extra = {}) {
    const meta = manifest.sheets[sheet];
    if (!meta) return;
    const rows = meta.states ?? meta.dirs;
    let row, col;
    if (meta.states) {
      row = meta.states.indexOf(state);
      if (row < 0) row = 0;
      col = meta.dirs.indexOf(dir);
      if (col < 0) col = 0;
      col = col * meta.frames + (frame % meta.frames);
    } else {
      row = 0; col = 0;
    }
    const [cw, ch] = meta.cell;
    const sx = col * cw, sy = row * ch;
    const dx = Math.round(x - cw / 2), dy = Math.round(y - ch + (extra.yOff ?? 0));
    ctx.save();
    lastFrameStats.sprites++;
    if (extra.alpha !== undefined) ctx.globalAlpha = extra.alpha;
    if (extra.tint) {
      // hit flash: draw the sprite, then a red-tinged copy on top
      ctx.drawImage(images[meta.file], sx, sy, cw, ch, dx, dy, cw, ch);
      ctx.globalAlpha = extra.tint;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(images[meta.file], sx, sy, cw, ch, dx, dy, cw, ch);
      ctx.globalCompositeOperation = 'source-over';
    } else if (flip) {
      ctx.translate(dx + cw, dy);
      ctx.scale(-1, 1);
      ctx.drawImage(images[meta.file], sx, sy, cw, ch, 0, 0, cw, ch);
    } else {
      ctx.drawImage(images[meta.file], sx, sy, cw, ch, dx, dy, cw, ch);
    }
    ctx.restore();
  }

  function drawFx(name, x, y, t, life, opts = {}) {
    const fx = manifest.fx.index[name];
    if (!fx) return;
    const frame = Math.min(fx.frames - 1, Math.floor((t / life) * fx.frames));
    const sx = fx.x + frame * fx.w;
    const scale = opts.scale ?? 1;
    const w = fx.w * scale, h = fx.h * scale;
    ctx.save();
    lastFrameStats.fx++;
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    if (opts.flip) {
      ctx.translate(Math.round(x + w / 2), Math.round(y - h / 2));
      ctx.scale(-1, 1);
      ctx.drawImage(images[manifest.fx.file], sx, 0, fx.w, fx.h, -w / 2, -h / 2, w, h);
    } else {
      ctx.drawImage(images[manifest.fx.file], sx, 0, fx.w, fx.h,
        Math.round(x - w / 2), Math.round(y - h / 2), w, h);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- world draw
  function drawTiles(w, cam) {
    const t = CONFIG.tile;
    const tiles = images[manifest.tiles.file];
    const idx = manifest.tiles.index;
    const cols = manifest.tiles.cols;
    const [tw, th] = manifest.tiles.cell;
    const x0 = Math.max(0, Math.floor(cam.x / t));
    const y0 = Math.max(0, Math.floor(cam.y / t));
    const x1 = Math.min(w.room.w - 1, Math.ceil((cam.x + CONFIG.view.w) / t));
    const y1 = Math.min(w.room.h - 1, Math.ceil((cam.y + CONFIG.view.h) / t));
    const waterFrame = Math.floor(w.time * 3) % 3;

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        let name = TILE_NAMES[w.room.grid.tiles[y][x]] ?? 'grass';
        if (name === 'water') name = ['water', 'water_a', 'water_b'][waterFrame];
        const cell = idx[name];
        if (!cell) continue;
        const sx = (cell.i % cols) * tw;
        const sy = Math.floor(cell.i / cols) * th;
        ctx.drawImage(tiles, sx, sy, tw, th,
          Math.round(x * t - cam.x), Math.round(y * t - cam.y), tw, th);
        lastFrameStats.tiles++;
      }
    }
  }

  function drawGate(w, gate, cam) {
    const x = gate.x - cam.x, y = gate.y - cam.y;
    const open = w.player.level >= gate.level;
    const pulse = 0.5 + 0.5 * Math.sin(w.time * 3);
    ctx.save();
    ctx.globalAlpha = 0.85;
    // two stone pillars and a beam between them
    ctx.fillStyle = '#2b2634';
    ctx.fillRect(x - 26, y - 44, 10, 46);
    ctx.fillRect(x + 16, y - 44, 10, 46);
    ctx.fillStyle = open ? '#7fd8a0' : '#e86a6a';
    ctx.fillRect(x - 22, y - 44, 4, 46);
    ctx.fillRect(x + 18, y - 44, 4, 46);
    ctx.globalAlpha = open ? 0.18 : 0.35 + pulse * 0.25;
    ctx.fillStyle = open ? '#7fd8a0' : '#e86a6a';
    ctx.fillRect(x - 16, y - 44, 32, 46);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#161222';
    ctx.fillRect(x - 30, y - 50, 60, 12);
    ctx.fillStyle = open ? '#9ff0bc' : '#ff9a9a';
    ctx.fillRect(x - 29, y - 49, 58, 10);
    text(`LV ${gate.level}`, x - textWidth(`LV ${gate.level}`) / 2, y - 47,
      open ? '#0f3a22' : '#3a0f14');
    ctx.restore();
  }

  function drawPlayer(w, cam) {
    const p = w.player;
    const sheet = HERO_SHEET[w.character ?? 'goku'];
    let state = p.state;
    if (w.phase === 'gameover') state = 'ko';
    else if (p.hurtT > 0) state = 'hurt';
    else if (p.attack) state = `attack${p.attack.stage}`;
    const dir = p.facing.x !== 0 ? 'side' : (p.facing.y < 0 ? 'back' : 'front');
    const frame = Math.floor(p.anim ?? 0);
    const flip = p.facing.x < 0;
    if (p.charging) drawFx('aura', p.x - cam.x, p.y - cam.y - 12, (w.time * 3) % 0.3, 0.3, { alpha: 0.9 });
    drawSprite(sheet, state, dir, frame, p.x - cam.x, p.y - cam.y + 2, flip, {
      tint: p.flash > 0 ? p.flash * 4 : undefined,
      alpha: p.iframe > 0 && Math.floor(w.time * 30) % 2 ? 0.55 : 1,
    });
  }

  function drawBoss(w, cam) {
    const b = w.boss;
    if (!b.alive && b.deadT > 0.7) return;
    const x = b.x - cam.x, y = b.y - cam.y;
    if (b.alive && b.state === 'telegraph') drawBossTelegraph(w, b, x, y);
    const dir = b.facing.x !== 0 ? 'side' : 'front';
    let state = b.state === 'active' && b.telegraphKind !== 'volley' ? 'attack1' : 'stand';
    if (!b.alive) state = 'ko';
    drawSprite('boss_frostreign', state, dir, Math.floor(b.anim), x, y + 2, b.facing.x < 0, {
      tint: b.flash > 0 ? b.flash * 4 : undefined,
      alpha: !b.alive ? Math.max(0, 1 - b.deadT * 2) : 1,
    });
  }

  function drawBossTelegraph(w, b, x, y) {
    const t = b.telegraph;
    ctx.save();
    ctx.globalAlpha = 0.4 + t * 0.55;
    ctx.lineWidth = 2;
    if (b.telegraphKind === 'slam') {
      ctx.strokeStyle = '#ff9a3c';
      ctx.fillStyle = 'rgba(255,106,60,0.16)';
      ctx.beginPath();
      ctx.arc(x, y, CONFIG.boss.patterns.slam.radius * (0.5 + t * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (b.telegraphKind === 'dash') {
      ctx.strokeStyle = '#ff5a8a';
      const dx = w.player.x - b.x, dy = w.player.y - b.y;
      const d = Math.hypot(dx, dy) || 1;
      ctx.beginPath();
      ctx.moveTo(x, y - 14);
      ctx.lineTo(x + (dx / d) * 150, y - 14 + (dy / d) * 150);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#ff5a8a';
      ctx.beginPath();
      ctx.arc(x, y - 16, 22 + t * 14, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawProjectiles(w, cam) {
    for (const pr of w.projectiles) {
      if (pr.kind === 'kiblast') {
        drawFx('kiblast', pr.x - cam.x, pr.y - cam.y, (pr.t * 4) % 0.2, 0.2, { flip: pr.vx < 0 });
      } else {
        drawFx('explosion', pr.x - cam.x, pr.y - cam.y, (pr.t * 3) % 0.3, 0.3, { scale: 0.7 });
      }
    }
  }

  function drawParticles(w, cam) {
    for (const pa of w.particles) {
      drawFx(pa.kind, pa.x - cam.x, pa.y - cam.y, pa.t, pa.life,
        { alpha: 1 - pa.t / pa.life, scale: pa.kind === 'explosion' ? 1.1 : 1 });
    }
  }

  function drawPopups(w, cam) {
    for (const po of w.popups) {
      const a = Math.min(1, po.t * 3);
      ctx.save();
      ctx.globalAlpha = a;
      const wpx = textWidth(po.text);
      text(po.text, po.x - cam.x - wpx / 2, po.y - cam.y, po.hurt ? '#ff8a8a' : (po.crit ? '#ffe066' : '#ffffff'));
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------- HUD
  function drawHud(w) {
    const p = w.player;
    panel(2, 2, 108, 36, 'panel');
    // portrait
    const [px, py, pw, ph] = U.portrait;
    ctx.drawImage(images[U.file], px, py, pw, ph, 6, 5, 26, 26);
    ctx.save();
    ctx.beginPath(); ctx.rect(6, 5, 26, 26); ctx.clip();
    drawSprite(HERO_SHEET[w.character ?? 'goku'], 'stand',
      p.facing.x < 0 ? 'side' : 'front', 0, 19, 34, false);
    ctx.restore();

    text(`LV ${p.level}`, 36, 6, '#ffe066');
    icon('hp', 36, 14);
    bar('hp', 49, 14, 56, 8, p.hp / p.maxHp);
    icon('ki', 36, 24);
    bar('ki', 49, 24, 56, 8, p.ki / p.maxKi);

    // exp strip along the bottom of the panel
    bar('xp', 4, 34, 104, 4, p.exp / p.expNext);

    // boss bar when engaged: top-right so it never covers the player HUD
    const b = w.boss;
    if (b.alive && b.active) {
      const bw = 104;
      const bx = CONFIG.view.w - bw - 4;
      panel(bx, 2, bw, 22, 'dim');
      text('FROSTREIGN', bx + 5, 5, '#ffd0e4');
      if (b.phase === 2) text('II', bx + bw - 12, 5, '#ff6a8a');
      bar('hp', bx + 4, 13, bw - 8, 8, b.hp / b.maxHp);
    }

    // controls hint (fades after a few seconds)
    if (w.time < 9) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0, (9 - w.time) / 2));
      const hint = 'WASD MOVE  J ATTACK  K KI  L CHARGE  SHIFT DASH  E SAVE';
      panel(2, CONFIG.view.h - 14, 236, 12, 'dim');
      text(hint, 6, CONFIG.view.h - 11, '#b9cdf0');
      ctx.restore();
    }

    if (w.ui.toast && w.ui.toastT > 0) {
      const tw = textWidth(w.ui.toast) + 10;
      panel(CONFIG.view.w / 2 - tw / 2, CONFIG.view.h - 34, tw, 14, 'light');
      text(w.ui.toast, CONFIG.view.w / 2 - tw / 2 + 5, CONFIG.view.h - 31, '#142a4a');
    }

    if (w.ui.banner.t > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, w.ui.banner.t * 2);
      const bw = textWidth(w.ui.banner.text) * 2 + 12;
      panel(CONFIG.view.w / 2 - bw / 2, 40, bw, 20, 'light');
      text(w.ui.banner.text, CONFIG.view.w / 2 - bw / 2 + 6, 45, '#142a4a', { scale: 2 });
      ctx.restore();
    }
  }

  function drawDialogue(w) {
    const d = w.ui.dialogue;
    if (!d) return;
    const h = 46;
    panel(6, CONFIG.view.h - h - 6, CONFIG.view.w - 12, h, 'panel');
    const line = d.lines[d.i] ?? '';
    const shown = line.slice(0, Math.floor(d.chars));
    // simple wrap at 36 chars
    const width = 36;
    const words = shown.split(' ');
    const lines = [];
    let cur = '';
    for (const word of words) {
      if ((cur + ' ' + word).trim().length > width) { lines.push(cur.trim()); cur = word; }
      else cur = (cur + ' ' + word).trim();
    }
    lines.push(cur.trim());
    lines.slice(0, 3).forEach((l, i) => text(l, 12, CONFIG.view.h - h + 1 + i * 10, '#eaf2ff'));
    if (Math.floor(w.time * 3) % 2) {
      const [cx, cy, cw, ch] = U.caret;
      ctx.drawImage(images[U.file], cx, cy, cw, ch,
        CONFIG.view.w - 22, CONFIG.view.h - h + 2, cw, ch);
    }
  }

  function drawOverlay(w) {
    if (w.phase === 'gameover') {
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#0a0612';
      ctx.fillRect(0, 0, CONFIG.view.w, CONFIG.view.h);
      ctx.restore();
      const msg = 'YOU ARE DEAD';
      text(msg, CONFIG.view.w / 2 - textWidth(msg) / 2, 60, '#ff8a8a', { scale: 2 });
      const sub = 'PRESS ENTER TO RETURN TO THE SENZU PAD';
      text(sub, CONFIG.view.w / 2 - textWidth(sub) / 2, 86, '#c9d6f0');
    }
  }

  function drawMenu(w, menu) {
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = '#06040c';
    ctx.fillRect(0, 0, CONFIG.view.w, CONFIG.view.h);
    ctx.restore();
    panel(28, 18, 184, 124, 'panel');
    text('PAUSE', 40, 26, '#ffe066', { scale: 1 });
    const items = menu.items;
    items.forEach((it, i) => {
      const y = 44 + i * 14;
      if (i === menu.index) {
        const [ax, ay, aw, ah] = U.arrow;
        ctx.drawImage(images[U.file], ax, ay, aw, ah, 36, y, aw, ah);
      }
      text(it.label, 46, y, i === menu.index ? '#ffffff' : '#9fb2d4');
      if (it.value) text(it.value, 186 - textWidth(it.value), y, '#8fa3c8');
    });
    const foot = 'J SELECT   P RESUME';
    text(foot, 40, 126, '#6d80a4');
    ctx.restore?.();
  }

  let lastFrameStats = { tiles: 0, sprites: 0, fx: 0 };

  function draw(w, view) {
    const cam = view.cam;
    lastFrameStats = { tiles: 0, sprites: 0, fx: 0 };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#0a0d18';
    ctx.fillRect(0, 0, CONFIG.view.w, CONFIG.view.h);

    ctx.save();
    if (w.shake > 0) {
      const sx = (Math.random() - 0.5) * w.shake * 1.4;
      const sy = (Math.random() - 0.5) * w.shake * 1.4;
      ctx.translate(Math.round(sx), Math.round(sy));
    }

    drawTiles(w, cam);
    for (const gate of w.room.gates) drawGate(w, gate, cam);

    // y-sorted actors
    const actors = [];
    for (const e of w.enemies) if (e.alive || e.deadT < 0.5) actors.push({ y: e.y, draw: () => drawEnemies(w, cam, e) });
    if (w.boss.alive || w.boss.deadT < 0.7) actors.push({ y: w.boss.y, draw: () => drawBoss(w, cam) });
    actors.push({ y: w.player.y, draw: () => drawPlayer(w, cam) });
    actors.sort((a, b) => a.y - b.y);
    for (const a of actors) a.draw();

    drawProjectiles(w, cam);
    drawParticles(w, cam);
    drawPopups(w, cam);
    ctx.restore();

    // screen-space HUD
    drawHud(w);
    drawDialogue(w);
    drawOverlay(w);
    if (view.menu) drawMenu(w, view.menu);
  }

  function drawEnemies(w, cam, e) {
    const sheet = `foe_${e.kind}`;
    const dir = e.facing.x !== 0 ? 'side' : 'front';
    let state = e.state === 'walk' ? 'walk' : 'stand';
    if (e.state === 'windup' || e.state === 'strike') state = 'attack1';
    if (e.state === 'hurt') state = 'hurt';
    if (!e.alive) state = 'ko';
    if (state === 'attack1' && e.telegraph > 0) {
      ctx.save();
      ctx.globalAlpha = 0.3 + e.telegraph * 0.45;
      ctx.fillStyle = '#ff5a5a';
      ctx.beginPath();
      ctx.arc(Math.round(e.x - cam.x), Math.round(e.y - cam.y) + 1, 9 + e.telegraph * 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    drawSprite(sheet, state, dir, Math.floor(e.anim), e.x - cam.x, e.y - cam.y + 2, e.facing.x < 0, {
      tint: e.flash > 0 ? e.flash * 4 : undefined,
      alpha: !e.alive ? Math.max(0, 1 - e.deadT * 2) : 1,
    });
  }
  return { draw, text, textWidth, panel, ctx, stats: () => lastFrameStats,
    canvasSize: () => [canvas.width, canvas.height] };
}
