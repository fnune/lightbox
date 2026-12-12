import type { Measurement } from "./measurements.js";

export const closeCallMargin = 0.1;
export const shakenAnisotropy = 3;
export const shakePenalty = 0.5;
export const acceptableClipping = 0.02;
export const clippingWeight = 2;
export const noiseWeight = 0.1;
const quietestNoise = 0.5;
const laplacianNoiseGain = 20;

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

export function detailBeyondNoise({ sharpness, noise }: Measurement): number {
  return Math.max(0, sharpness - laplacianNoiseGain * noise * noise);
}

export function scoreGroup(
  members: { photoId: number; measurement: Measurement }[],
): Scored[] {
  const sharpest = Math.max(
    ...members.map(({ measurement }) => detailBeyondNoise(measurement)),
  );
  const quietest = Math.max(
    quietestNoise,
    Math.min(...members.map(({ measurement }) => measurement.noise)),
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
        Math.log2(Math.max(quietestNoise, measurement.noise) / quietest),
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
  const [best, runnerUp] = scoreGroup(measured).sort(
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

export interface ModelAnswer {
  photoId: number;
  reason: string;
  model: string;
}
