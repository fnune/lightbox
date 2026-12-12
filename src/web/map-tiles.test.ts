import { describe, expect, it } from "vitest";
import { tileSize, tilesAround } from "./map-tiles.js";

describe("map tiles", () => {
  it("covers the area around the point, placed relative to it", () => {
    const tiles = tilesAround(0, 0, 1, { x: 10, y: 10 });
    expect(tiles.map((tile) => tile.url)).toEqual([
      "https://tile.openstreetmap.org/1/0/0.png",
      "https://tile.openstreetmap.org/1/1/0.png",
      "https://tile.openstreetmap.org/1/0/1.png",
      "https://tile.openstreetmap.org/1/1/1.png",
    ]);
    expect(tiles[0]).toMatchObject({ left: -tileSize, top: -tileSize });
    expect(tiles[3]).toMatchObject({ left: 0, top: 0 });
  });

  it("finds the tile of a known place", () => {
    const [tile] = tilesAround(40.3436, -105.6536, 13, { x: 0, y: 0 });
    expect(tile?.url).toBe("https://tile.openstreetmap.org/13/1691/3091.png");
  });

  it("wraps around the date line and stops at the poles", () => {
    const tiles = tilesAround(85, 179.99, 2, { x: 300, y: 300 });
    expect(tiles.some((tile) => tile.url.includes("/2/0/"))).toBe(true);
    expect(tiles.every((tile) => !tile.url.includes("/-1."))).toBe(true);
  });
});
