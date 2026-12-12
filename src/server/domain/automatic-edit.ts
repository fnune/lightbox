import { type Edit, toLinear, untouched } from "../../shared/edit.js";
import { clippedShares } from "../../shared/exposure.js";

const middleTone = 0.17;
const clippedShare = 0.02;

export function automaticEdit(rgb: Uint8Array): Edit {
  const pixels = Math.floor(rgb.length / 3);
  if (pixels === 0) return untouched;

  const luminances = new Float64Array(pixels);
  let dark = 0;
  const neutral = { count: 0, red: 0, green: 0, blue: 0 };

  for (let pixel = 0; pixel < pixels; pixel += 1) {
    const [r = 0, g = 0, b = 0] = rgb.subarray(pixel * 3, pixel * 3 + 3);
    const red = toLinear(r / 255);
    const green = toLinear(g / 255);
    const blue = toLinear(b / 255);
    luminances[pixel] = 0.2126 * red + 0.7152 * green + 0.0722 * blue;

    const most = Math.max(r, g, b);
    const least = Math.min(r, g, b);
    if (most < 20) dark += 1;
    if (most > 50 && most < 235 && (most - least) / most < 0.2) {
      neutral.count += 1;
      neutral.red += red;
      neutral.green += green;
      neutral.blue += blue;
    }
  }

  luminances.sort();
  const median = luminances[Math.floor(pixels / 2)] ?? 0;
  const brightShare = clippedShares(rgb, 3).highlights;
  const darkShare = dark / pixels;
  const nightFade = Math.min(1, median / 0.03) ** 2;

  return {
    ...untouched,
    exposure: round(nightFade * exposureFor(median, brightShare)),
    highlights: round(
      brightShare > clippedShare ? -Math.min(0.5, brightShare * 4) : 0,
    ),
    shadows: round(
      darkShare > 0.15 ? nightFade * Math.min(0.35, darkShare - 0.15) : 0,
    ),
    ...(neutral.count / pixels > 0.1
      ? balanceFor(neutral)
      : { warmth: 0, tint: 0 }),
  };
}

function exposureFor(median: number, brightShare: number): number {
  const distance = Math.log2(middleTone / Math.max(median, 0.0005));
  if (Math.abs(distance) < 0.4) return 0;
  const highest = brightShare > clippedShare ? 0.1 : 0.45;
  return clamp(0.35 * distance, -0.35, highest);
}

function balanceFor(neutral: { red: number; green: number; blue: number }): {
  warmth: number;
  tint: number;
} {
  const warmCast = Math.log2(neutral.red / neutral.blue);
  const greenCast = Math.log2(
    neutral.green / Math.sqrt(neutral.red * neutral.blue),
  );
  return {
    warmth: round(clamp((-0.25 * warmCast) / 0.6, -0.2, 0.2)),
    tint: round(clamp((0.25 * greenCast) / 0.2, -0.2, 0.2)),
  };
}

function clamp(value: number, least: number, most: number): number {
  return Math.min(most, Math.max(least, value));
}

function round(value: number): number {
  return Math.round(value * 100) / 100 || 0;
}
