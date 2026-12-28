// The chunky pixel grid shared by the alert animations.

import { pngDataUri } from "./png";

export const GRID = 72; // simulated pixels per side
export const SCALE = 2; // screen pixels per simulated pixel

export type Rgb = readonly [number, number, number];

/** Spread RGB light into neighbouring pixels, for a soft glow around hot ones. */
export function bloom(source: Float32Array, radius: number): Float32Array {
  const pass = (input: Float32Array, stride: number, cross: number) => {
    const out = new Float32Array(input.length);
    for (let line = 0; line < GRID; line++) {
      for (let i = 0; i < GRID; i++) {
        for (let k = Math.max(0, i - radius); k <= Math.min(GRID - 1, i + radius); k++) {
          const weight = (radius + 1 - Math.abs(k - i)) / (radius + 1) ** 2;
          for (let c = 0; c < 3; c++) {
            out[(line * cross + i * stride) * 3 + c] +=
              input[(line * cross + k * stride) * 3 + c] * weight;
          }
        }
      }
    }
    return out;
  };
  return pass(pass(source, 1, GRID), GRID, 1);
}

/** Scale the grid up with hard edges and encode it. `color` returns 0-255 RGBA. */
export function gridImage(color: (index: number) => readonly number[]): string {
  const size = GRID * SCALE;
  const rgba = new Uint8Array(size * size * 4);
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      const value = color(gy * GRID + gx);
      for (let sy = 0; sy < SCALE; sy++) {
        for (let sx = 0; sx < SCALE; sx++) {
          rgba.set(value, ((gy * SCALE + sy) * size + gx * SCALE + sx) * 4);
        }
      }
    }
  }
  return pngDataUri(size, size, rgba);
}
