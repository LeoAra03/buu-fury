// Headless smoke test: runs the real renderer against a Node canvas and writes
// screenshots + a pass/fail summary. Used by CI and by `npm run smoke`.
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'docs/screenshots');
fs.mkdirSync(OUT, { recursive: true });

const { CONFIG } = await import(path.join(ROOT, 'src/data/config.js'));
const { createWorld } = await import(path.join(ROOT, 'src/game/sim.js'));
const render = await import(path.join(ROOT, 'src/render.js'));

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/assets.json'), 'utf8'));
const names = new Set([manifest.tiles.file, manifest.fx.file, manifest.ui.file, manifest.font.file]);
for (const sh of Object.values(manifest.sheets)) names.add(sh.file);
const images = {};
for (const n of names) images[n] = await loadImage(path.join(ROOT, 'public/assets', n));

render.setSurfaceFactory(() => createCanvas(1, 1));
const canvas = createCanvas(CONFIG.view.w, CONFIG.view.h);
const world = createWorld({ rng: () => 0.5 });
const renderer = render.createRenderer(canvas, render.createAssetsFromImages(manifest, images));

const menu = {
  open: false, index: 0,
  items: [
    { id: 'resume', label: 'RESUME' }, { id: 'save', label: 'SAVE', value: '' },
    { id: 'mute', label: 'SOUND', value: 'ON' }, { id: 'reset', label: 'RESET PROGRESS' },
  ],
};

const camera = () => {
  const p = world.player;
  return {
    x: Math.max(0, Math.min(world.room.w * 16 - CONFIG.view.w, p.x - CONFIG.view.w / 2)),
    y: Math.max(0, Math.min(world.room.h * 16 - CONFIG.view.h, p.y - CONFIG.view.h / 2)),
  };
};

const failures = [];
function shot(name) {
  renderer.draw(world, { cam: camera(), menu: menu.open ? menu : null });
  fs.writeFileSync(path.join(OUT, name), canvas.toBuffer('image/png'));
  const s = renderer.stats();
  if (s.tiles === 0) failures.push(`${name}: no tiles drawn`);
  if (s.sprites === 0) failures.push(`${name}: no sprites drawn`);
  return s;
}

function step(seconds, keys = [], action = null, period = 9) {
  const n = Math.round(seconds / CONFIG.step);
  for (let i = 0; i < n; i++) {
    const down = new Set(keys);
    if (action && i % period < 2) down.add(action);
    world.input.down = down;
    world.step(CONFIG.step);
  }
}

const report = [];
report.push(['spawn', shot('01-spawn.png')]);
step(1.6, ['right']);
report.push(['walk', shot('02-walk.png')]);
step(0.1, ['ki'], 'ki', 999);
step(0.15);
report.push(['kiblast', shot('03-kiblast.png')]);
step(2.4, ['right', 'down'], 'attack', 8);
report.push(['combat', shot('04-combat.png')]);
step(0.8, ['charge']);
report.push(['charge', shot('05-charge.png')]);
menu.open = true;
report.push(['pause', shot('06-pause.png')]);
menu.open = false;
world.player.level = 3;
world.player.hp = world.player.maxHp;
world.player.x = world.boss.x - 80;
world.player.y = world.boss.y;
step(1.2);
report.push(['boss-approach', shot('07-boss-approach.png')]);
for (let i = 0; i < 8; i++) {
  world.player.x = world.boss.x - 16;
  world.player.y = world.boss.y;
  world.player.hp = world.player.maxHp;
  step(0.5, [], 'attack', 8);
  if (world.boss.state === 'telegraph') break;
}
report.push(['boss-telegraph', shot('08-boss-telegraph.png')]);
step(4, [], 'attack', 8);
report.push(['bossfight', shot('09-bossfight.png')]);

for (const [name, s] of report) {
  console.log(`${name.padEnd(16)} tiles=${String(s.tiles).padStart(3)} sprites=${String(s.sprites).padStart(2)} fx=${String(s.fx).padStart(2)}`);
}
if (failures.length) {
  console.error('\nFAIL\n' + failures.join('\n'));
  process.exit(1);
}
console.log('\nsmoke ok — screenshots in docs/screenshots/');
