// Alert animations. Each frame is a pure function of time. Stream Deck's
// SVG renderer has no filters or blur, so the glowing parts are drawn as images.

import { fireworksFrames } from "./fireworks";
import { fireOverlay } from "./fire";
import { escapeXml, fitFont, measureEm, svgToDataUri } from "./render";

export type ReactionKind = "fireworks" | "burn";

/** Elgato asks for at most 10 image updates a second. */
export const FRAME_MS = 110;
export const FRAMES: Record<ReactionKind, number> = { fireworks: 38, burn: 50 };

/** What set the alert off: the asset, and the price level it crossed. */
export type Crossing = { label: string; level: string };

/** One 144x144 frame as an SVG data URI. `tile` is the drawing that burns away. */
export function renderReaction(
  kind: ReactionKind,
  frame: number,
  crossing: Crossing,
  tile = ""
): string {
  const t = (frame * FRAME_MS) / 1000;
  const scene =
    kind === "fireworks"
      ? fireworks(frame, ease(t, 2.4, 3)) + summary(crossing, true, "#1fe07a", ease(t, 2.45, 3))
      : burn(t, tile, ease(t, 3.7, 4.4)) + summary(crossing, false, "#ff8a4a", ease(t, 3.75, 4.5));
  return svgToDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">${scene}</svg>`
  );
}

/** Closing card: ticker over price, with the direction arrow centered beside them. */
function summary({ label, level }: Crossing, up: boolean, color: string, opacity: number): string {
  if (opacity <= 0) {
    return "";
  }
  const arrow = 20;
  const gap = 9;
  const room = 134 - arrow - gap;
  const top = fitFont(label, room, 34, 13);
  const bottom = fitFont(level, room, 30, 12);
  const width = Math.min(room, Math.max(measureEm(label) * top, measureEm(level) * bottom));
  const left = 72 - (arrow + gap + width) / 2;
  const x = left + arrow + gap + width / 2;
  const line = (y: number, size: number, text: string) =>
    `<text x="${n(x)}" y="${n(y)}" font-family="Arial, sans-serif" font-size="${n(size)}" font-weight="700" fill="${color}" text-anchor="middle">${escapeXml(text)}</text>`;
  const [tip, foot] = up ? [63, 81] : [81, 63];
  return `<g opacity="${n(opacity)}">
    <polygon points="${n(left)},${foot} ${n(left + arrow)},${foot} ${n(left + arrow / 2)},${tip}" fill="${color}"/>
    ${line(65, top, label)}${line(98, bottom, level)}
  </g>`;
}

// ── Helpers ─────────────────────────────────────────────────────────

const n = (v: number) => String(Math.round(v * 100) / 100);
const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** 0 → 1 as `t` moves from `a` to `b`, easing out. */
const ease = (t: number, a: number, b: number) => 1 - (1 - clamp((t - a) / (b - a))) ** 3;

// ── Scenes ──────────────────────────────────────────────────────────

/** The sky fades out as `closing` goes to 1, leaving only the closing card. */
function fireworks(frame: number, closing: number): string {
  const image = fireworksFrames(FRAMES.fireworks, FRAME_MS / 1000)[frame];
  return `<image href="${image}" x="0" y="0" width="144" height="144"/>
  <rect width="144" height="144" fill="#020208" opacity="${n(closing)}"/>`;
}

/** The tile with the fire drawn over it, fading to black the same way. */
function burn(t: number, tile: string, closing: number): string {
  return `<rect width="144" height="144" fill="#000000"/>
  ${tile}
  <image href="${fireOverlay(t)}" x="0" y="0" width="144" height="144"/>
  <rect width="144" height="144" fill="#000000" opacity="${n(closing)}"/>`;
}
