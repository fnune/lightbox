export const clippedHighlight = 250;
export const crushedShadow = 5;

export type Channels = 3 | 4;

export interface Histogram {
  red: Uint32Array;
  green: Uint32Array;
  blue: Uint32Array;
  highlightsClipped: number;
  shadowsClipped: number;
}

export type Clipping = "highlight" | "shadow" | null;

export function clippingOf(red: number, green: number, blue: number): Clipping {
  if (
    red >= clippedHighlight ||
    green >= clippedHighlight ||
    blue >= clippedHighlight
  ) {
    return "highlight";
  }
  if (red <= crushedShadow && green <= crushedShadow && blue <= crushedShadow) {
    return "shadow";
  }
  return null;
}

export function clippedShares(
  pixels: ArrayLike<number>,
  channels: Channels,
): { highlights: number; shadows: number } {
  let highlights = 0;
  let shadows = 0;
  for (let offset = 0; offset < pixels.length; offset += channels) {
    const clipping = clippingOf(
      pixels[offset] ?? 0,
      pixels[offset + 1] ?? 0,
      pixels[offset + 2] ?? 0,
    );
    if (clipping === "highlight") highlights += 1;
    else if (clipping === "shadow") shadows += 1;
  }
  const count = Math.floor(pixels.length / channels) || 1;
  return { highlights: highlights / count, shadows: shadows / count };
}

export function histogram(
  pixels: ArrayLike<number>,
  channels: Channels,
): Histogram {
  const red = new Uint32Array(256);
  const green = new Uint32Array(256);
  const blue = new Uint32Array(256);
  for (let offset = 0; offset < pixels.length; offset += channels) {
    const r = pixels[offset] ?? 0;
    const g = pixels[offset + 1] ?? 0;
    const b = pixels[offset + 2] ?? 0;
    red[r] = (red[r] ?? 0) + 1;
    green[g] = (green[g] ?? 0) + 1;
    blue[b] = (blue[b] ?? 0) + 1;
  }
  const { highlights, shadows } = clippedShares(pixels, channels);
  return {
    red,
    green,
    blue,
    highlightsClipped: highlights,
    shadowsClipped: shadows,
  };
}

const highlightColour = [255, 40, 40, 255];
const shadowColour = [40, 90, 255, 255];

export function clippingMask(
  rgba: Uint8ClampedArray,
): Uint8ClampedArray<ArrayBuffer> {
  const mask = new Uint8ClampedArray(rgba.length);
  for (let offset = 0; offset < rgba.length; offset += 4) {
    const clipping = clippingOf(
      rgba[offset] ?? 0,
      rgba[offset + 1] ?? 0,
      rgba[offset + 2] ?? 0,
    );
    if (clipping === "highlight") mask.set(highlightColour, offset);
    else if (clipping === "shadow") mask.set(shadowColour, offset);
  }
  return mask;
}
