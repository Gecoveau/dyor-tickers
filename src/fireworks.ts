// Fireworks as a small falling-pixel simulation: every spark is one chunky
// pixel that flies, cools, falls and fizzles out.

import { bloom, GRID, gridImage, type Rgb } from "./pixels";

const STEPS = 4; // physics steps per frame
const GRAVITY = 54;

const WHITE: Rgb = [1, 0.97, 0.88];
const GOLD: Rgb = [1, 0.56, 0.06];
const GREEN: Rgb = [0.03, 1, 0.3];
const PINK: Rgb = [1, 0.08, 0.42];
const VIOLET: Rgb = [0.42, 0.16, 1];
const BLUE: Rgb = [0.05, 0.42, 1];
const CYAN: Rgb = [0.1, 0.95, 0.9];
const ORANGE: Rgb = [1, 0.25, 0.02];

/** Launch time, start and burst position, blast speed, and colors. */
const SHELLS = [
  { at: 0, from: 30, x: 22, y: 25, power: 52, colors: [GREEN, GOLD] },
  { at: 0.42, from: 44, x: 52, y: 19, power: 48, colors: [PINK, VIOLET] },
  { at: 0.85, from: 36, x: 36, y: 28, power: 70, colors: [GOLD, ORANGE] },
  { at: 1.2, from: 26, x: 15, y: 17, power: 42, colors: [BLUE, CYAN] },
  { at: 1.38, from: 48, x: 58, y: 29, power: 50, colors: [GREEN, GOLD] }
];
const RISE = 0.4;

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  color: Rgb;
  /** Pops into smaller sparks when it dies. */
  crackles: boolean;
};

/** Small seeded generator, so the show is the same every time. */
function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let v = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}

function simulate(frames: number, frameSeconds: number): string[] {
  const rand = random(11);
  const dt = frameSeconds / STEPS;
  const light = new Float32Array(GRID * GRID * 3); // what glows, fading over time
  const burst = new Set<number>();
  let sparks: Spark[] = [];

  const glow = (x: number, y: number, color: Rgb, amount: number) => {
    const px = Math.floor(x);
    const py = Math.floor(y);
    if (px >= 0 && py >= 0 && px < GRID && py < GRID) {
      const i = (py * GRID + px) * 3;
      // Keep the brightest value, so slow sparks don't burn out to white.
      for (let c = 0; c < 3; c++) {
        light[i + c] = Math.max(light[i + c], color[c] * amount);
      }
    }
  };
  const spark = (x: number, y: number, angle: number, speed: number, life: number, color: Rgb, crackles = false) =>
    sparks.push({
      x, y, life, color, crackles,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      age: 0
    });

  const explode = (shell: (typeof SHELLS)[number]) => {
    const { x, y, power, colors } = shell;
    // A ragged fireball of hot pixels...
    const radius = power / 7.5;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const d = Math.hypot(dx, dy) / radius;
        if (d < 0.45 + rand() * 0.6) {
          glow(x + dx, y + dy, d < 0.5 ? WHITE : colors[0], 3.4 - d * 1.6);
        }
      }
    }
    // ...an outer shell, a slower core, and loose debris.
    const rim = Math.round(power * 0.95);
    for (let i = 0; i < rim; i++) {
      spark(x, y, (i / rim) * Math.PI * 2 + rand() * 0.08, power * (0.78 + rand() * 0.34), 0.85 + rand() * 0.6, colors[0], rand() < 0.3);
    }
    for (let i = 0; i < power * 0.7; i++) {
      spark(x, y, rand() * Math.PI * 2, power * (0.15 + rand() * 0.5), 0.6 + rand() * 0.8, colors[1], rand() < 0.15);
    }
    for (let i = 0; i < power * 0.6; i++) {
      spark(x, y, rand() * Math.PI * 2, power * (0.3 + rand() * 0.9), 1.8 + rand() * 1.2, rand() < 0.5 ? GOLD : ORANGE);
    }
  };

  const step = (t: number) => {
    SHELLS.forEach((shell, i) => {
      const flight = (t - shell.at) / RISE;
      if (flight >= 1 && !burst.has(i)) {
        burst.add(i);
        explode(shell);
      } else if (flight >= 0 && flight < 1) {
        const eased = 1 - (1 - flight) ** 2;
        const x = shell.from + (shell.x - shell.from) * eased;
        const y = GRID + (shell.y - GRID) * eased;
        glow(x, y, WHITE, 2.2);
        glow(x, y + 1, GOLD, 1.4);
        spark(x, y + 1, Math.PI / 2 + (rand() - 0.5) * 1.1, 6 + rand() * 12, 0.15 + rand() * 0.3, rand() < 0.5 ? GOLD : ORANGE);
      }
    });

    const alive: Spark[] = [];
    const flying = sparks;
    sparks = alive; // crackles spawned below join the survivors
    for (const s of flying) {
      s.age += dt;
      if (s.age > s.life) {
        if (s.crackles) {
          glow(s.x, s.y, WHITE, 1.9);
          for (let k = 0; k < 4; k++) {
            spark(s.x, s.y, rand() * Math.PI * 2, 16 + rand() * 20, 0.08 + rand() * 0.14, k % 2 ? GOLD : s.color);
          }
        }
        continue;
      }
      const drag = Math.exp(-2.1 * dt);
      s.vx = s.vx * drag + (rand() - 0.5) * 1.6;
      s.vy = s.vy * drag + GRAVITY * dt;
      const reach = Math.max(1, Math.ceil(Math.max(Math.abs(s.vx), Math.abs(s.vy)) * dt));
      const cool = s.age / s.life;
      const brightness = (cool < 0.08 ? 1.9 : 1.3) * (1 - cool ** 3) * (cool > 0.5 && rand() < 0.35 ? 0.35 : 1);
      // Walk pixel by pixel so fast sparks leave unbroken streaks.
      for (let k = 0; k < reach; k++) {
        s.x += (s.vx * dt) / reach;
        s.y += (s.vy * dt) / reach;
        glow(s.x, s.y, cool < 0.05 ? WHITE : s.color, brightness * (0.25 + (0.75 * (k + 1)) / reach));
      }
      if (s.y < GRID) {
        alive.push(s);
      }
    }
  };

  return Array.from({ length: frames }, (_, frame) => {
    for (let i = 0; i < light.length; i++) {
      light[i] *= 0.36;
    }
    for (let k = 0; k < STEPS; k++) {
      step(frame * frameSeconds + k * dt);
    }
    return draw(light);
  });
}

function draw(light: Float32Array): string {
  const near = bloom(light, 3);
  const far = bloom(light, 12);
  const night = [0.012, 0.012, 0.035];
  return gridImage((i) => {
    const channel = (c: number) => {
      const at = i * 3 + c;
      const total = night[c] + light[at] * 1.45 + near[at] * 0.6 + far[at] * 0.65;
      return 255 * (1 - Math.exp(-total * 1.25));
    };
    return [channel(0), channel(1), channel(2), 255];
  });
}

let show: string[] | undefined;

/** Every frame of the show, as PNG data URIs. Simulated once, then reused. */
export function fireworksFrames(frames: number, frameSeconds: number): string[] {
  return (show ??= simulate(frames, frameSeconds));
}
