export interface Histogram {
  red: Uint32Array;
  green: Uint32Array;
  blue: Uint32Array;
  highlightsClipped: number;
  shadowsClipped: number;
}

export function histogram(rgba: Uint8ClampedArray): Histogram {
  const red = new Uint32Array(256);
  const green = new Uint32Array(256);
  const blue = new Uint32Array(256);
  let highlightsClipped = 0;
  let shadowsClipped = 0;
  for (let offset = 0; offset < rgba.length; offset += 4) {
    const r = rgba[offset] ?? 0;
    const g = rgba[offset + 1] ?? 0;
    const b = rgba[offset + 2] ?? 0;
    red[r] = (red[r] ?? 0) + 1;
    green[g] = (green[g] ?? 0) + 1;
    blue[b] = (blue[b] ?? 0) + 1;
    if (r === 255 || g === 255 || b === 255) highlightsClipped += 1;
    else if (r === 0 && g === 0 && b === 0) shadowsClipped += 1;
  }
  const pixels = rgba.length / 4 || 1;
  return {
    red,
    green,
    blue,
    highlightsClipped: highlightsClipped / pixels,
    shadowsClipped: shadowsClipped / pixels,
  };
}

const highlight = [255, 40, 40, 255];
const shadow = [40, 90, 255, 255];

export function clippingMask(
  rgba: Uint8ClampedArray,
): Uint8ClampedArray<ArrayBuffer> {
  const mask = new Uint8ClampedArray(rgba.length);
  for (let offset = 0; offset < rgba.length; offset += 4) {
    const r = rgba[offset] ?? 0;
    const g = rgba[offset + 1] ?? 0;
    const b = rgba[offset + 2] ?? 0;
    const colour =
      r === 255 || g === 255 || b === 255
        ? highlight
        : r === 0 && g === 0 && b === 0
          ? shadow
          : null;
    if (colour) mask.set(colour, offset);
  }
  return mask;
}
