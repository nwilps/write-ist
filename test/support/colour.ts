/**
 * Colour arithmetic for the look tests: WCAG 2's contrast ratio, `color-mix()`
 * in sRGB as the stylesheet writes it, and CIELAB distance, with the two
 * commonest kinds of colour blindness simulated (Machado, Oliveira and
 * Fernandes, 2009, at full severity). Only for reading `#rrggbb` tokens.
 */

/** `#rrggbb` as three channels from 0 to 1. */
export function channels(hex: string): [number, number, number] {
  const found = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (found === null) throw new Error(`not a #rrggbb colour: ${hex}`);
  return [found[1]!, found[2]!, found[3]!].map((pair) => parseInt(pair, 16) / 255) as [number, number, number];
}

const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** WCAG 2's relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map(linear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2's contrast ratio, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** HSL's hue, in degrees from 0 to 360. */
export function hue(hex: string): number {
  const [r, g, b] = channels(hex);
  const [high, low] = [Math.max(r, g, b), Math.min(r, g, b)];
  const span = high - low;
  if (span === 0) return 0;
  const sixths = high === r ? ((g - b) / span + 6) % 6 : high === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return sixths * 60;
}

/** HSL's saturation, from 0 to 1. */
export function saturation(hex: string): number {
  const [r, g, b] = channels(hex);
  const [high, low] = [Math.max(r, g, b), Math.min(r, g, b)];
  const lightness = (high + low) / 2;
  return high === low ? 0 : (high - low) / (1 - Math.abs(2 * lightness - 1));
}

/** `color-mix(in srgb, a share, b)`, as `#rrggbb`. */
export function mixHex(a: string, b: string, share: number): string {
  const [x, y] = [channels(a), channels(b)];
  return `#${x.map((c, at) => Math.round((c * share + y[at]! * (1 - share)) * 255).toString(16).padStart(2, "0")).join("")}`;
}

type Lab = readonly [number, number, number];

function lab([r, g, b]: readonly number[]): Lab {
  const x = (r! * 0.4124 + g! * 0.3576 + b! * 0.1805) / 0.95047;
  const y = r! * 0.2126 + g! * 0.7152 + b! * 0.0722;
  const z = (r! * 0.0193 + g! * 0.1192 + b! * 0.9505) / 1.08883;
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** Machado et al.'s matrices at full severity, on linear RGB. */
const VISION = {
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
} as const;

export type Vision = "normal" | keyof typeof VISION;

/** CIE76 ΔE between two colours, as someone with this vision sees them. */
export function distance(a: string, b: string, vision: Vision = "normal"): number {
  const seen = (hex: string): Lab => {
    const rgb = channels(hex).map(linear);
    if (vision === "normal") return lab(rgb);
    return lab(VISION[vision].map((row) => Math.min(1, Math.max(0, row[0] * rgb[0]! + row[1] * rgb[1]! + row[2] * rgb[2]!))));
  };
  const [x, y] = [seen(a), seen(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}
