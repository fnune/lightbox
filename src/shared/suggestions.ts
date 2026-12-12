import type { Measurement } from "./measurements.js";
import { sameFaceAcross } from "./same-face.js";

export const closeCallMargin = 0.1;
export const shakenAnisotropy = 3;
export const shakePenalty = 0.5;
export const acceptableClipping = 0.02;
export const clippingWeight = 2;
export const noiseWeight = 0.2;
const noiseFloor = 0.5;

export interface Suggestion {
  photoId: number;
  reason: string;
  closeCall: boolean;
}

export interface Scored {
  photoId: number;
  score: number;
  parts: Record<Quality, number>;
}

type Quality = "sharpness" | "steadiness" | "exposure" | "quietness";

export function detailBeyondNoise({
  sharpness,
  noiseFloor,
}: Measurement): number {
  return Math.max(0, sharpness - noiseFloor);
}

export function typicalNoise(noises: number[]): number {
  const sorted = [...noises].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1
      ? (sorted[middle] ?? 0)
      : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
  return Math.max(noiseFloor, median);
}

export function scoreGroup(
  members: { photoId: number; measurement: Measurement }[],
): Scored[] {
  const sharpest = Math.max(
    ...members.map(({ measurement }) => detailBeyondNoise(measurement)),
  );
  const typical = typicalNoise(
    members.map(({ measurement }) => measurement.noise),
  );
  return members.map(({ photoId, measurement }) => {
    const clipped =
      Math.max(0, measurement.highlights - acceptableClipping) +
      Math.max(0, measurement.shadows - acceptableClipping);
    const parts = {
      sharpness: sharpest > 0 ? detailBeyondNoise(measurement) / sharpest : 1,
      steadiness: measurement.anisotropy > shakenAnisotropy ? -shakePenalty : 0,
      exposure: -clippingWeight * clipped,
      quietness:
        -noiseWeight *
        Math.max(
          0,
          Math.log2(Math.max(noiseFloor, measurement.noise) / typical),
        ),
    };
    return {
      photoId,
      parts,
      score:
        parts.sharpness + parts.steadiness + parts.exposure + parts.quietness,
    };
  });
}

function reasonFor(
  best: Scored,
  runnerUp: Scored,
  count: number,
  onFaces: boolean,
): string {
  const qualities = Object.keys(best.parts) as Quality[];
  const strongest = qualities.reduce((chosen, quality) =>
    best.parts[quality] - runnerUp.parts[quality] >
    best.parts[chosen] - runnerUp.parts[chosen]
      ? quality
      : chosen,
  );
  switch (strongest) {
    case "sharpness":
      return onFaces ? `Sharpest face of ${count}` : `Sharpest of ${count}`;
    case "steadiness":
      return `Steadiest of ${count}`;
    case "exposure":
      return `Least clipping of ${count}`;
    case "quietness":
      return `Least noise of ${count}`;
  }
}

export function suggest(
  members: { photoId: number; measurement: Measurement | null }[],
): Suggestion | null {
  if (members.length < 2) return null;
  const measured = members.flatMap(({ photoId, measurement }) =>
    measurement ? [{ photoId, measurement }] : [],
  );
  if (measured.length < members.length) return null;
  const [best, runnerUp] = scoreGroup(onSameFace(measured)).sort(
    (a, b) => b.score - a.score,
  );
  if (!best || !runnerUp) return null;
  const onFaces = measured.some(
    ({ photoId, measurement }) =>
      photoId === best.photoId && measurement.region === "faces",
  );
  return {
    photoId: best.photoId,
    reason: reasonFor(best, runnerUp, measured.length, onFaces),
    closeCall: best.score - runnerUp.score < closeCallMargin,
  };
}

function onSameFace(
  members: { photoId: number; measurement: Measurement }[],
): { photoId: number; measurement: Measurement }[] {
  const faces = sameFaceAcross(
    members.map(({ measurement }) => measurement.faces),
  );
  return members.map((member, index) => {
    const face = faces[index];
    return member.measurement.region === "faces" && face
      ? {
          ...member,
          measurement: { ...member.measurement, sharpness: face.sharpness },
        }
      : member;
  });
}

export interface ModelAnswer {
  photoId: number;
  reason: string;
  model: string;
}

export const softFocus = 0.15;

export function hasSoftFace({ faces }: Measurement): boolean {
  const largest = [...faces].sort(
    (a, b) => b.width * b.height - a.width * a.height,
  )[0];
  return largest?.focus != null && largest.focus < softFocus;
}
