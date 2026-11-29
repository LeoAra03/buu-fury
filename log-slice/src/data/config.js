// Balance and feel constants. Every value that came from the community
// archive is annotated with the source, see docs/KNOWLEDGE.md.
export const CONFIG = {
  view: { w: 240, h: 160 },
  tile: 16,

  // Simulation runs at a fixed 60 Hz. Rendering interpolates.
  step: 1 / 60,

  player: {
    w: 12, h: 10,          // hitbox (the 32x64 sprite is mostly padding)
    vx: 62, vy: 52,        // px/s walking
    dashSpeed: 150,
    dashTime: 0.22,
    dashCooldown: 0.55,

    // 3 hit combo, LOG style: forward-only hitboxes, no diagonal knockback.
    // fan-game-chat: "there is no diagonal knockback" / "The hitbox is only
    // where the player face"
    combo: [
      { windup: 0.10, active: 0.07, recover: 0.14, dmg: 1.0, reach: 16, h: 12, kb: 46 },
      { windup: 0.08, active: 0.07, recover: 0.14, dmg: 1.15, reach: 18, h: 12, kb: 52 },
      { windup: 0.14, active: 0.09, recover: 0.26, dmg: 1.7, reach: 22, h: 16, kb: 120 },
    ],
    comboWindow: 0.42,     // seconds after recovery to chain

    kiCost: 8,
    kiRegenIdle: 1.5,      // passive trickle
    chargeRate: 16,        // while holding L

    hitstop: 0.045,
    iframes: 0.5,
    knockbackDecay: 7,
  },

  // LoG2 style automatic stat distribution (fan-game-chat: "LOG2 stats
  // system (auto distribution)" preferred over Buu's Fury manual points,
  // which the thread calls broken).
  growth: {
    hp: 8, ki: 4, atk: 1.6, def: 0.8, spd: 0.2,
    expFor(level) { return Math.round(18 + Math.pow(level, 1.35) * 12); },
  },

  enemies: {
    grunt:  { hp: 22, atk: 5, def: 1, spd: 34, exp: 9,  aggro: 92,  reach: 13, windup: 0.42, recover: 0.5, kbResist: 0 },
    rusher: { hp: 16, atk: 7, def: 0, spd: 50, exp: 11, aggro: 130, reach: 12, windup: 0.28, recover: 0.4, kbResist: 0.2 },
    brute:  { hp: 46, atk: 9, def: 3, spd: 26, exp: 20, aggro: 82,  reach: 16, windup: 0.62, recover: 0.62, kbResist: 0.55 },
  },

  boss: {
    hp: 320, atk: 12, def: 4, exp: 180,
    phase2At: 0.5,
    patternCooldown: 1.1,
    // telegraphs are long on purpose: readable, dodgeable
    patterns: {
      dash:  { windup: 0.6, active: 0.45, recover: 0.7, speed: 150, dmg: 14 },
      volley:{ windup: 0.5, active: 0.9, recover: 0.8, shots: 3, gap: 0.26, dmg: 9 },
      slam:  { windup: 0.75, active: 0.22, recover: 0.9, radius: 44, dmg: 18 },
    },
  },

  gate: { requiredLevel: 3 },

  save: { key: 'log-slice:save:v1' },
};
