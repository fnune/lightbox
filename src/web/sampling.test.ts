import { afterEach, describe, expect, it, vi } from "vitest";
import { averageAround, imagePointOf, pixelsOf } from "./sampling.js";

describe("imagePointOf", () => {
  const size = { width: 300, height: 200 };

  it("maps a point straight onto the image when nothing is turned", () => {
    expect(imagePointOf({ x: 0.25, y: 0.5 }, size, 0, 1)).toEqual({
      x: 75,
      y: 100,
    });
  });

  it("undoes the zoom that hides the corners of a straightened photo", () => {
    const point = imagePointOf({ x: 0, y: 0.5 }, size, 0, 2);
    expect(point.x).toBeCloseTo(75);
    expect(point.y).toBeCloseTo(100);
  });

  it("undoes the turn, so a point keeps the same spot of the photo", () => {
    const point = imagePointOf({ x: 0.5, y: 0 }, size, 90, 1);
    expect(point.x).toBeCloseTo(50);
    expect(point.y).toBeCloseTo(100);
  });
});

const opaque = 255;
const channels = 4;

interface FakeContext {
  drawImage: ReturnType<typeof vi.fn>;
  getImageData: (x: number, y: number, w: number, h: number) => unknown;
}

function stubCanvas(pixel: [number, number, number], available = true) {
  const canvases: { width: number; height: number }[] = [];
  const context: FakeContext = {
    drawImage: vi.fn(),
    getImageData: (_x, _y, width, height) => {
      const data = new Uint8ClampedArray(width * height * channels);
      for (let offset = 0; offset < data.length; offset += channels) {
        data.set([...pixel, opaque], offset);
      }
      return { data, width, height };
    },
  };
  vi.stubGlobal("document", {
    createElement: () => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => (available ? context : null),
      };
      canvases.push(canvas);
      return canvas;
    },
  });
  return { canvases, context };
}

const imageOf = (naturalWidth: number, naturalHeight: number) =>
  ({ naturalWidth, naturalHeight }) as HTMLImageElement;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("averageAround", () => {
  it("averages a square of pixels around the point, as shares of full colour", () => {
    stubCanvas([255, 0, 51]);
    expect(averageAround(imageOf(100, 100), { x: 50, y: 50 })).toEqual([
      1, 0, 0.2,
    ]);
  });

  it("draws the square centred on the rounded point", () => {
    const { canvases, context } = stubCanvas([0, 0, 0]);
    averageAround(imageOf(100, 100), { x: 10.4, y: 20.6 }, 2);
    expect(canvases[0]).toMatchObject({ width: 5, height: 5 });
    expect(context.drawImage).toHaveBeenCalledWith(
      expect.anything(),
      8,
      19,
      5,
      5,
      0,
      0,
      5,
      5,
    );
  });

  it("gives nothing when the browser has no canvas context", () => {
    stubCanvas([0, 0, 0], false);
    expect(averageAround(imageOf(100, 100), { x: 1, y: 1 })).toBeNull();
  });
});

describe("pixelsOf", () => {
  it("scales a large image down so its longest side fits", () => {
    const { canvases } = stubCanvas([0, 0, 0]);
    pixelsOf(imageOf(6000, 4000), 2400);
    expect(canvases[0]).toMatchObject({ width: 2400, height: 1600 });
  });

  it("never scales an image up", () => {
    const { canvases } = stubCanvas([0, 0, 0]);
    pixelsOf(imageOf(800, 600), 2400);
    expect(canvases[0]).toMatchObject({ width: 800, height: 600 });
  });

  it("keeps at least one pixel on the short side of a very thin image", () => {
    const { canvases } = stubCanvas([0, 0, 0]);
    pixelsOf(imageOf(10_000, 1), 100);
    expect(canvases[0]).toMatchObject({ width: 100, height: 1 });
  });

  it("returns the pixels read from the canvas", () => {
    stubCanvas([1, 2, 3]);
    const pixels = pixelsOf(imageOf(4, 2));
    expect(pixels).toMatchObject({ width: 4, height: 2 });
    expect([...(pixels?.data.slice(0, channels) ?? [])]).toEqual([
      1,
      2,
      3,
      opaque,
    ]);
  });

  it("gives nothing when the browser has no canvas context", () => {
    stubCanvas([0, 0, 0], false);
    expect(pixelsOf(imageOf(4, 2))).toBeNull();
  });
});
