// World data. Room 0 is the slice: a valley with a spawn, a sentzu pad, a
// level gate (the community argues about these, see KNOWLEDGE.md), and a boss
// arena behind it.

export const T = {
  GRASS: 0, GRASS_TALL: 1, PATH: 2, SAND: 3, STONE: 4, WATER: 5,
  WATER_A: 6, WATER_B: 7, ROCK: 8, TREE: 9, WALL: 10, ROOF: 11,
  WINDOW: 12, FLOWER: 13, PAD: 14, LAVA: 15,
};

const SOLID = new Set([T.WATER, T.WATER_A, T.WATER_B, T.ROCK, T.TREE, T.WALL, T.ROOF, T.WINDOW, T.LAVA]);

export function isSolid(tiles, x, y) {
  if (x < 0 || y < 0 || y >= tiles.length || x >= tiles[0].length) return true;
  return SOLID.has(tiles[y][x]);
}

// 40 x 30 grid = 640 x 480 px, a 20x13 screen valley
const W = 40, H = 30;

function makeRoom() {
  const tiles = [];
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      let t = T.GRASS;
      // river down the middle-east, with a stone bridge at y=14..16
      if (x >= 25 && x <= 27) t = (x + Math.floor(y / 2)) % 2 ? T.WATER_A : T.WATER_B;
      if (x >= 25 && x <= 27 && y >= 14 && y <= 16) t = T.STONE;
      // path from the spawn to the bridge and onward
      if (y === 15 && x >= 8 && x < 25) t = T.PATH;
      if (x === 15 && y >= 15 && y <= 24) t = T.PATH;
      // northern ruins where the gate stands
      if (x >= 18 && x <= 24 && y >= 4 && y <= 6) t = T.STONE;
      // boss arena floor (east bank)
      if (x >= 31 && x <= 37 && y >= 10 && y <= 20) t = (x * 7 + y * 3) % 5 === 0 ? T.SAND : T.STONE;
      row.push(t);
    }
    tiles.push(row);
  }

  const set = (x, y, t) => { tiles[y][x] = t; };
  const rect = (x0, y0, x1, y1, t) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, t);
  };

  // border walls of trees and rocks
  for (let x = 0; x < W; x++) { set(x, 0, T.TREE); set(x, H - 1, T.TREE); }
  for (let y = 0; y < H; y++) { set(0, y, T.TREE); set(W - 1, y, T.TREE); }

  // a little village on the west bank: two huts, a pad, flowers
  rect(5, 19, 11, 22, T.WALL);
  rect(6, 18, 10, 18, T.ROOF);
  set(7, 21, T.WINDOW); set(9, 21, T.WINDOW);
  rect(5, 22, 11, 22, T.WALL);

  rect(3, 6, 8, 9, T.WALL);
  rect(4, 5, 7, 5, T.ROOF);
  set(5, 8, T.WINDOW);

  set(13, 16, T.PAD);
  // respawn pad
  set(9, 14, T.PAD);

  for (const [x, y] of [[3, 12], [4, 12], [12, 6], [13, 6], [16, 10], [17, 11], [20, 20], [21, 21],
    [10, 26], [11, 26], [22, 26], [30, 25], [33, 25], [36, 24], [14, 24], [34, 7], [35, 7]]) {
    if (tiles[y][x] === T.GRASS) set(x, y, T.FLOWER);
  }
  for (const [x, y] of [[2, 4], [11, 12], [13, 24], [22, 12], [24, 22], [29, 8], [29, 24], [37, 27], [2, 26]]) {
    set(x, y, T.TREE);
  }
  for (const [x, y] of [[6, 27], [7, 26], [18, 27], [23, 27], [33, 28], [36, 28], [28, 6], [31, 5]]) {
    set(x, y, T.ROCK);
  }
  // tall grass patches
  rect(2, 16, 4, 18, T.GRASS_TALL);
  rect(18, 16, 21, 19, T.GRASS_TALL);
  rect(31, 22, 35, 24, T.GRASS_TALL);
  // beach along the river
  for (let y = 2; y < 28; y++) { set(24, y, T.SAND); set(28, y, T.SAND); }

  // the gate itself sits on the stone road, blocking the bridge
  return { w: W, h: H, tiles };
}

export const ROOMS = [
  {
    id: 'valley',
    name: 'PEPPER VALLEY',
    // width/height in tiles, mirrored at the top level for the camera and the
    // renderer's culling loop
    get w() { return this.grid.w; },
    get h() { return this.grid.h; },
    grid: makeRoom(),
    spawn: { x: 9 * 16 + 8, y: 14 * 16 + 8, facing: 'down', level: 3 },
    gates: [{ x: 19 * 16 + 8, y: 16 * 16 + 8, level: 3 }],
    pads: [{ x: 9 * 16 + 8, y: 14 * 16 + 8 }, { x: 13 * 16 + 8, y: 16 * 16 + 8 }],
    enemies: [
      { kind: 'grunt', x: 13 * 16 + 8, y: 18 * 16 + 8 },
      { kind: 'grunt', x: 16 * 16 + 8, y: 22 * 16 + 8 },
      { kind: 'grunt', x: 11 * 16 + 8, y: 24 * 16 + 8 },
      { kind: 'rusher', x: 19 * 16 + 8, y: 20 * 16 + 8 },
      { kind: 'rusher', x: 21 * 16 + 8, y: 13 * 16 + 8 },
      { kind: 'brute', x: 14 * 16 + 8, y: 26 * 16 + 8 },
      { kind: 'grunt', x: 33 * 16 + 8, y: 14 * 16 + 8 },
      { kind: 'grunt', x: 34 * 16 + 8, y: 18 * 16 + 8 },
      { kind: 'rusher', x: 32 * 16 + 8, y: 19 * 16 + 8 },
    ],
    boss: { x: 34 * 16 + 8, y: 15 * 16 + 8 },
  },
];

export { SOLID };
