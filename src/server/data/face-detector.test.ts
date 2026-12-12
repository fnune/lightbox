import { describe, expect, it } from "vitest";
import {
  type Detection,
  decodeYunet,
  letterbox,
  modelSide,
  nonMaximumSuppression,
  type Outputs,
} from "./face-detector.js";

function emptyOutputs(): Outputs {
  const outputs: Outputs = {};
  for (const stride of [8, 16, 32]) {
    const cells = (modelSide / stride) ** 2;
    outputs[`cls_${stride}`] = { data: new Float32Array(cells) };
    outputs[`obj_${stride}`] = { data: new Float32Array(cells) };
    outputs[`bbox_${stride}`] = { data: new Float32Array(cells * 4) };
    outputs[`kps_${stride}`] = { data: new Float32Array(cells * 10) };
  }
  return outputs;
}

function plane(outputs: Outputs, name: string): Float32Array {
  const output = outputs[name];
  if (!output) throw new Error(`No output ${name}`);
  return output.data as Float32Array;
}

function face(left: number, score: number): Detection {
  return { left, top: 0, width: 100, height: 100, score, landmarks: [] };
}

describe("decodeYunet", () => {
  it("places a face from the cell that found it", () => {
    const outputs = emptyOutputs();
    const columns = modelSide / 32;
    const cell = 3 * columns + 5;
    plane(outputs, "cls_32")[cell] = 0.95;
    plane(outputs, "obj_32")[cell] = 0.95;
    plane(outputs, "bbox_32").set(
      [0.5, 0.5, Math.log(2), Math.log(3)],
      cell * 4,
    );
    const [detection, ...others] = decodeYunet(outputs, modelSide);
    expect(others).toEqual([]);
    expect(detection?.left).toBeCloseTo(144);
    expect(detection?.top).toBeCloseTo(64);
    expect(detection?.width).toBeCloseTo(64);
    expect(detection?.height).toBeCloseTo(96);
    expect(detection?.landmarks[0]).toEqual([160, 96]);
  });

  it("ignores weak detections", () => {
    const outputs = emptyOutputs();
    plane(outputs, "cls_8")[0] = 0.5;
    plane(outputs, "obj_8")[0] = 0.5;
    expect(decodeYunet(outputs, modelSide)).toEqual([]);
  });
});

describe("nonMaximumSuppression", () => {
  it("keeps the strongest of overlapping boxes and every separate face", () => {
    expect(
      nonMaximumSuppression([
        face(0, 0.85),
        face(10, 0.95),
        face(300, 0.9),
      ]).map(({ left }) => left),
    ).toEqual([10, 300]);
  });
});

describe("letterbox", () => {
  it("feeds the model blue, green and red planes, padded to its square", () => {
    const input = letterbox(Uint8Array.from([10, 20, 30, 10, 20, 30]), 2, 1, 1);
    const plane = modelSide * modelSide;
    expect([input[0], input[plane], input[2 * plane]]).toEqual([30, 20, 10]);
    expect(input[modelSide]).toBe(0);
  });
});
