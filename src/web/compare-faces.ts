import type { Face } from "../shared/measurements";

function centre(face: Face) {
  return { x: face.left + face.width / 2, y: face.top + face.height / 2 };
}

function isNear(a: Face, b: Face): boolean {
  const from = centre(a);
  const to = centre(b);
  return (
    Math.abs(from.x - to.x) < Math.max(a.width, b.width) &&
    Math.abs(from.y - to.y) < Math.max(a.height, b.height)
  );
}

function distance(a: Face, b: Face): number {
  const from = centre(a);
  const to = centre(b);
  return Math.hypot(from.x - to.x, from.y - to.y);
}

const area = (face: Face) => face.width * face.height;

export function sameFaceAcross(frames: Face[][]): (Face | undefined)[] {
  const appearances = (face: Face) =>
    frames.filter((faces) => faces.some((other) => isNear(face, other))).length;
  const reference = frames
    .flat()
    .map((face) => ({ face, seen: appearances(face) }))
    .sort((a, b) => b.seen - a.seen || area(b.face) - area(a.face))[0]?.face;
  if (reference === undefined) return frames.map(() => undefined);
  return frames.map(
    (faces) =>
      faces
        .filter((face) => isNear(face, reference))
        .sort((a, b) => distance(a, reference) - distance(b, reference))[0],
  );
}
