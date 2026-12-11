import { describe, expect, it } from "vitest";
import { clippingMask, histogram } from "./exposure";

const pixels = Uint8ClampedArray.from([
  255, 200, 100, 255, 0, 0, 0, 255, 120, 120, 120, 255, 10, 0, 0, 255,
]);

describe("histogram", () => {
  it("counts each channel and the share of clipped pixels", () => {
    const result = histogram(pixels);
    expect(result.red[255]).toBe(1);
    expect(result.green[120]).toBe(1);
    expect(result.highlightsClipped).toBe(0.25);
    expect(result.shadowsClipped).toBe(0.25);
  });
});

describe("clippingMask", () => {
  it("paints blown highlights red and crushed shadows blue, as darktable does", () => {
    const mask = clippingMask(pixels);
    expect([...mask.slice(0, 4)]).toEqual([255, 40, 40, 255]);
    expect([...mask.slice(4, 8)]).toEqual([40, 90, 255, 255]);
    expect([...mask.slice(8, 16)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });
});
