export const tileSize = 256;

export interface Tile {
  url: string;
  left: number;
  top: number;
}

export function tilesAround(
  latitude: number,
  longitude: number,
  zoom: number,
  reach: { x: number; y: number },
): Tile[] {
  const count = 2 ** zoom;
  const radians = (latitude * Math.PI) / 180;
  const x = ((longitude + 180) / 360) * count * tileSize;
  const y =
    ((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) *
    count *
    tileSize;
  const tiles: Tile[] = [];
  const first = (centre: number, around: number) =>
    Math.floor((centre - around) / tileSize);
  const last = (centre: number, around: number) =>
    Math.floor((centre + around) / tileSize);
  for (let row = first(y, reach.y); row <= last(y, reach.y); row += 1) {
    if (row < 0 || row >= count) continue;
    for (
      let column = first(x, reach.x);
      column <= last(x, reach.x);
      column += 1
    ) {
      const wrapped = ((column % count) + count) % count;
      tiles.push({
        url: `https://tile.openstreetmap.org/${zoom}/${wrapped}/${row}.png`,
        left: Math.round(column * tileSize - x),
        top: Math.round(row * tileSize - y),
      });
    }
  }
  return tiles;
}
