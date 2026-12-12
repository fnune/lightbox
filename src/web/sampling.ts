import type { Point } from "./cropping";

export function imagePointOf(
  point: Point,
  size: { width: number; height: number },
  straighten: number,
  zoom: number,
): Point {
  const angle = (-straighten * Math.PI) / 180;
  const dx = (point.x - 0.5) * size.width;
  const dy = (point.y - 0.5) * size.height;
  return {
    x: size.width / 2 + (dx * Math.cos(angle) - dy * Math.sin(angle)) / zoom,
    y: size.height / 2 + (dx * Math.sin(angle) + dy * Math.cos(angle)) / zoom,
  };
}

export function averageAround(
  image: HTMLImageElement,
  at: Point,
  radius = 3,
): [number, number, number] | null {
  const canvas = document.createElement("canvas");
  const side = radius * 2 + 1;
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(
    image,
    Math.round(at.x) - radius,
    Math.round(at.y) - radius,
    side,
    side,
    0,
    0,
    side,
    side,
  );
  const { data } = context.getImageData(0, 0, side, side);
  const sums = [0, 0, 0];
  for (let offset = 0; offset < data.length; offset += 4) {
    for (const channel of [0, 1, 2]) {
      sums[channel] = (sums[channel] ?? 0) + (data[offset + channel] ?? 0);
    }
  }
  const pixels = data.length / 4;
  const [red = 0, green = 0, blue = 0] = sums.map((sum) => sum / pixels / 255);
  return [red, green, blue];
}

export function pixelsOf(image: HTMLImageElement, longestSide = 2400) {
  const scale = Math.min(
    1,
    longestSide / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}
