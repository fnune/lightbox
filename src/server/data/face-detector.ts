import { createRequire } from "node:module";
import type { Face } from "../../shared/measurements.js";

export const modelSide = 640;
export const faceScoreThreshold = 0.8;
export const overlapThreshold = 0.3;
const strides = [8, 16, 32] as const;

export interface Detection {
  left: number;
  top: number;
  width: number;
  height: number;
  score: number;
  landmarks: [number, number][];
}

export type Outputs = Record<string, { data: ArrayLike<number> }>;

export function decodeYunet(outputs: Outputs, side: number): Detection[] {
  const detections: Detection[] = [];
  for (const stride of strides) {
    const columns = side / stride;
    const cls = outputs[`cls_${stride}`]?.data;
    const obj = outputs[`obj_${stride}`]?.data;
    const bbox = outputs[`bbox_${stride}`]?.data;
    const kps = outputs[`kps_${stride}`]?.data;
    if (!cls || !obj || !bbox || !kps) {
      throw new Error(`The face model gave no outputs for stride ${stride}`);
    }
    for (let cell = 0; cell < cls.length; cell += 1) {
      const score = Math.sqrt(clamp(cls[cell] ?? 0) * clamp(obj[cell] ?? 0));
      if (score < faceScoreThreshold) continue;
      const column = cell % columns;
      const row = Math.floor(cell / columns);
      const centreX = (column + (bbox[cell * 4] ?? 0)) * stride;
      const centreY = (row + (bbox[cell * 4 + 1] ?? 0)) * stride;
      const width = Math.exp(bbox[cell * 4 + 2] ?? 0) * stride;
      const height = Math.exp(bbox[cell * 4 + 3] ?? 0) * stride;
      const landmarks: [number, number][] = [];
      for (let point = 0; point < 5; point += 1) {
        landmarks.push([
          ((kps[cell * 10 + point * 2] ?? 0) + column) * stride,
          ((kps[cell * 10 + point * 2 + 1] ?? 0) + row) * stride,
        ]);
      }
      detections.push({
        left: centreX - width / 2,
        top: centreY - height / 2,
        width,
        height,
        score,
        landmarks,
      });
    }
  }
  return nonMaximumSuppression(detections);
}

export function nonMaximumSuppression(detections: Detection[]): Detection[] {
  const kept: Detection[] = [];
  for (const detection of [...detections].sort((a, b) => b.score - a.score)) {
    if (kept.every((other) => overlap(detection, other) < overlapThreshold)) {
      kept.push(detection);
    }
  }
  return kept;
}

function overlap(a: Detection, b: Detection): number {
  const width =
    Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const height =
    Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  if (width <= 0 || height <= 0) return 0;
  const shared = width * height;
  return shared / (a.width * a.height + b.width * b.height - shared);
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function toFrameShares(
  detection: Detection,
  scale: number,
  width: number,
  height: number,
): Omit<Face, "sharpness" | "focus"> {
  return {
    left: detection.left / scale / width,
    top: detection.top / scale / height,
    width: detection.width / scale / width,
    height: detection.height / scale / height,
    score: detection.score,
    landmarks: detection.landmarks.map(([x, y]) => [
      x / scale / width,
      y / scale / height,
    ]),
  };
}

export interface FaceDetector {
  detect(
    rgb: Uint8Array,
    width: number,
    height: number,
  ): Promise<Omit<Face, "sharpness" | "focus">[]>;
}

interface Session {
  run(feeds: Record<string, unknown>): Promise<Outputs>;
}

export async function loadFaceDetector(
  modelPath: string,
): Promise<FaceDetector> {
  const ort = createRequire(import.meta.url)("onnxruntime-web");
  ort.env.wasm.numThreads = 1;
  let session: Session;
  try {
    session = await ort.InferenceSession.create(modelPath);
  } catch (error) {
    throw new Error(`Could not load the face model at ${modelPath}.`, {
      cause: error,
    });
  }
  let queue: Promise<unknown> = Promise.resolve();
  return {
    detect(rgb, width, height) {
      const scale = modelSide / Math.max(width, height);
      const input = letterbox(rgb, width, height, scale);
      const result = queue.then(async () => {
        const outputs = await session.run({
          input: new ort.Tensor("float32", input, [1, 3, modelSide, modelSide]),
        });
        return decodeYunet(outputs, modelSide).map((detection) =>
          toFrameShares(detection, scale, width, height),
        );
      });
      queue = result.catch(() => {});
      return result;
    },
  };
}

export function letterbox(
  rgb: Uint8Array,
  width: number,
  height: number,
  scale: number,
): Float32Array {
  const plane = modelSide * modelSide;
  const input = new Float32Array(3 * plane);
  const scaledWidth = Math.min(modelSide, Math.round(width * scale));
  const scaledHeight = Math.min(modelSide, Math.round(height * scale));
  for (let y = 0; y < scaledHeight; y += 1) {
    const sourceY = Math.min(height - 1, Math.floor(y / scale));
    for (let x = 0; x < scaledWidth; x += 1) {
      const sourceX = Math.min(width - 1, Math.floor(x / scale));
      const source = (sourceY * width + sourceX) * 3;
      const target = y * modelSide + x;
      input[target] = rgb[source + 2] ?? 0;
      input[plane + target] = rgb[source + 1] ?? 0;
      input[2 * plane + target] = rgb[source] ?? 0;
    }
  }
  return input;
}
