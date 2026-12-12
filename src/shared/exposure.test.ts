import { describe, expect, it } from "vitest";
import { clippedShares, clippingMask, histogram } from "./exposure.js";

const rgba = Uint8ClampedArray.from([
  255, 200, 100, 255, 0, 0, 0, 255, 120, 120, 120, 255, 10, 0, 0, 255,
]);

describe("histogram", () => {
  it("counts each channel and the share of clipped pixels", () => {
    const result = histogram(rgba, 4);
    expect(result.red[255]).toBe(1);
    expect(result.green[120]).toBe(1);
    expect(result.highlightsClipped).toBe(0.25);
    expect(result.shadowsClipped).toBe(0.25);
  });
});

describe("clippedShares", () => {
  it("reads RGB from the server and RGBA from the browser the same way", () => {
    const rgb = Uint8Array.from([
      255, 200, 100, 0, 0, 0, 120, 120, 120, 10, 0, 0,
    ]);
    expect(clippedShares(rgb, 3)).toEqual(clippedShares(rgba, 4));
  });

  it("counts a channel just below 255 as clipped, since JPEG rarely keeps 255", () => {
    expect(clippedShares([252, 180, 180], 3).highlights).toBe(1);
  });
});

describe("clippingMask", () => {
  it("paints blown highlights red and crushed shadows blue, as darktable does", () => {
    const mask = clippingMask(rgba);
    expect([...mask.slice(0, 4)]).toEqual([255, 40, 40, 255]);
    expect([...mask.slice(4, 8)]).toEqual([40, 90, 255, 255]);
    expect([...mask.slice(8, 16)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });
});
