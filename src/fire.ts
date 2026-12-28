// Fire that eats a tile from the bottom up, in chunky pixels. Turbulent noise
// scrolling upwards shapes the flames; each pixel then picks from a few colors.

import { bloom, GRID, gridImage, SCALE, type Rgb } from "./pixels";

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (a: number, b: number, v: number) => {
  const k = clamp((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};

// ── Noise ───────────────────────────────────────────────────────────

const LATTICE = Float32Array.from({ length: 65536 }, (_, i) => {
  const v = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
  return v - Math.floor(v);
});

/** Smooth 2D value noise in 0..1. */
function noise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const at = (i: number, j: number) => LATTICE[((i & 255) << 8) | (j & 255)];
  const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * u;
  const bottom = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * u;
  return top + (bottom - top) * v;
}

/** Layered noise: big slow shapes carrying smaller, faster detail. */
function turbulence(x: number, y: number, octaves: number): number {
  let sum = 0;
  let weight = 0.5;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, y) * weight;
    total += weight;
    x = x * 2.03 + 17.3;
    y = y * 2.03 + 9.1;
    weight *= 0.5;
  }
  return sum / total;
}

// ── Shape of the burn ───────────────────────────────────────────────

/** Height of the burning edge at `x`: ragged, and climbing unevenly. */
function burnEdge(x: number, t: number): number {
  const climb = clamp((t - 0.1) / 3.6);
  const ragged =
    (noise(x * 0.028 + 3, t * 0.22) - 0.5) * 34 +
    (noise(x * 0.09 + 40, t * 0.35) - 0.5) * 11 +
    (noise(x * 0.33 + 80, 7) - 0.5) * 3.5;
  return 162 - climb ** 1.12 * 190 + ragged * Math.min(1, climb * 6);
}

// ── Drawing ─────────────────────────────────────────────────────────

/** Flame colors from cool to hot, and the heat where each takes over. */
const PALETTE: Array<[number, Rgb]> = [
  [0.1, [116, 14, 6]],
  [0.22, [196, 34, 6]],
  [0.36, [246, 82, 10]],
  [0.54, [255, 126, 18]],
  [0.76, [255, 172, 40]],
  [1.02, [255, 218, 120]]
];
const CHAR: Rgb = [7, 5, 5];

/** Per-pixel randomness that changes every frame. */
const speckle = (x: number, y: number, tick: number) =>
  LATTICE[(x * 197 + y * 3571 + tick * 7919) & 65535];

/** Transparent overlay holding the scorch, flames, glow and charred area. */
export function fireOverlay(t: number): string {
  const tick = Math.round(t * 1000);
  const cells = GRID * GRID;
  const color = new Float32Array(cells * 3);
  const alpha = new Float32Array(cells);
  const light = new Float32Array(cells * 3);
  const ignite = smoothstep(0, 0.8, t);
  const wind = Math.sin(t * 1.7) * 0.16 + Math.sin(t * 3.1 + 1) * 0.08;

  const put = (gx: number, gy: number, rgb: Rgb, opacity: number, shine = 0) => {
    if (gx < 0 || gy < 0 || gx >= GRID || gy >= GRID) {
      return;
    }
    const i = gy * GRID + gx;
    const total = opacity + alpha[i] * (1 - opacity);
    for (let c = 0; c < 3; c++) {
      const under = color[i * 3 + c] * alpha[i] * (1 - opacity);
      color[i * 3 + c] = total ? (rgb[c] * opacity + under) / total : 0;
      light[i * 3 + c] = Math.max(light[i * 3 + c], (rgb[c] / 255) * shine);
    }
    alpha[i] = total;
  };

  for (let gx = 0; gx < GRID; gx++) {
    const x = gx * SCALE + 1;
    const edge = burnEdge(x, t);
    // Neighbouring flames surge and die down at different times.
    const reach = (20 + 42 * turbulence(x * 0.04 + 9, t * 1.15, 2) ** 1.3) * ignite;

    for (let gy = 0; gy < GRID; gy++) {
      const y = gy * SCALE + 1;
      const grain = speckle(gx, gy, tick);
      // Crumbling pixel by pixel, not along a clean line.
      const above = edge - y + (LATTICE[(gx * 131 + gy * 733) & 65535] - 0.5) * 5;

      if (above <= 0) {
        put(gx, gy, CHAR, 1);
        // Single pixels keep smouldering for a while after the fire passes.
        const fixed = LATTICE[(gx * 977 + gy * 389) & 65535];
        const heat = Math.exp(above / 15) * (0.55 + grain * 0.75);
        if (fixed > 0.8 && heat > 0.16) {
          put(gx, gy, heat > 0.55 ? PALETTE[3][1] : heat > 0.3 ? PALETTE[2][1] : PALETTE[0][1], 1, heat * 0.5);
        }
      } else if (above < 13 && LATTICE[(gx * 53 + gy * 1217) & 65535] > above / 13) {
        put(gx, gy, [26, 9, 4], 0.85); // scorched, about to catch
      }

      if (reach < 1 || above < -3) {
        continue;
      }
      const rise = Math.max(0, above) / reach;
      if (rise > 1.5) {
        continue;
      }
      // Bend the sampling point so tongues curl more the higher they get.
      const curl = (noise(x * 0.045 + 60, y * 0.04 + t * 2.6) - 0.5) * 0.6 + wind;
      const sx = x + curl * Math.max(0, above) * 0.85;
      const body = turbulence(sx * 0.085, y * 0.034 + t * 2.7, 4);
      const wisps = 1 - Math.abs(turbulence(sx * 0.1 + 30, y * 0.03 + t * 3.3, 3) - 0.5) * 3.4;
      const heat =
        1.0 -
        rise * 1.08 +
        (body * 0.72 + wisps * 0.28 - 0.52) * (0.7 + rise * 2.3) +
        // Flicker breaks up the color bands and frays the tips.
        (grain - 0.5) * (0.2 + rise * 0.3);
      for (let k = PALETTE.length - 1; k >= 0; k--) {
        if (heat > PALETTE[k][0]) {
          put(gx, gy, PALETTE[k][1], k === 0 ? 0.8 : 1, 0.35 + k * 0.17);
          break;
        }
      }
    }
  }

  debris(t, put);

  const near = bloom(light, 3);
  const far = bloom(light, 11);
  return gridImage((i) => {
    const at = i * 3;
    const shine = [0, 1, 2].map((c) => near[at + c] * 0.35 + far[at + c] * 0.75);
    // The glow tints whatever is underneath, including the tile itself.
    const glow = 1 - Math.exp(-shine[0] * 1.1);
    const total = glow + alpha[i] * (1 - glow);
    if (total <= 0) {
      return [0, 0, 0, 0];
    }
    const mixed = [0, 1, 2].map((c) => {
      const lit = Math.min(255, color[at + c] + shine[c] * [110, 45, 25][c]);
      const tint = [255, 96, 20][c];
      return (lit * alpha[i] + tint * glow * (1 - alpha[i])) / (alpha[i] + glow * (1 - alpha[i]));
    });
    return [...mixed, total * 255];
  });
}

/** Loose pixels: sparks carried up, burning crumbs falling, and a little ash. */
function debris(
  t: number,
  put: (gx: number, gy: number, rgb: Rgb, opacity: number, shine?: number) => void
): void {
  const pick = (seed: number) => LATTICE[(seed * 613 + 101) & 65535];

  for (let i = 0; i < 70; i++) {
    const age = t - pick(i) * 3.5;
    const life = 0.45 + pick(i + 100) * 0.6;
    if (age < 0 || age > life) {
      continue;
    }
    const x0 = pick(i + 200) * 144;
    const x = x0 + Math.sin(age * 8 + i) * 5 + (pick(i + 300) - 0.5) * 34 * age;
    const y = burnEdge(x0, t - age) - 8 - age * (55 + pick(i + 400) * 60);
    const cool = age / life;
    put(Math.floor(x / SCALE), Math.floor(y / SCALE), PALETTE[cool < 0.35 ? 5 : cool < 0.7 ? 3 : 1][1], 1, 0.9 * (1 - cool));
  }

  for (let i = 0; i < 44; i++) {
    const age = t - 0.5 - pick(i + 500) * 3.1;
    if (age < 0) {
      continue;
    }
    const x0 = pick(i + 600) * 144;
    const x = x0 + (pick(i + 700) - 0.5) * 26 * age;
    const y = burnEdge(x0, t - age) + 95 * age * age;
    const cool = age * 1.3;
    if (cool < 1) {
      put(Math.floor(x / SCALE), Math.floor(y / SCALE), PALETTE[cool < 0.3 ? 4 : cool < 0.6 ? 2 : 1][1], 1, 0.7 * (1 - cool));
    }
  }

  for (let i = 0; i < 12; i++) {
    const age = t - 1.4 - pick(i + 800) * 2.8;
    if (age > 0) {
      const x = pick(i + 900) * 144 + Math.sin(age * 2.6 + i) * 6;
      const y = pick(i + 1000) * 60 - 10 + age * (24 + pick(i + 1100) * 18);
      const grey = 70 + pick(i + 1200) * 60;
      put(Math.floor(x / SCALE), Math.floor(y / SCALE), [grey, grey * 0.95, grey * 0.92], 0.8);
    }
  }
}
