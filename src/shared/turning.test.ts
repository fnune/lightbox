import { describe, expect, it } from "vitest";
import { type Crop, editSchema, type Rotation, untouched } from "./edit.js";
import { orientedPosition, sensorPosition } from "./orientation.js";
import {
  afterTurn,
  combinedTurn,
  flipAcross,
  noTurn,
  turnedCrop,
  turnedEdit,
  turnedPoint,
  turnedSize,
  turnLeft,
  turnRight,
  unturnedPoint,
} from "./turning.js";

const landscape = { width: 600, height: 400 };
const crop: Crop = { x: 0.1, y: 0.2, width: 0.5, height: 0.3 };

function expectCrop(actual: Crop, expected: Crop) {
  expect(actual.x).toBeCloseTo(expected.x, 9);
  expect(actual.y).toBeCloseTo(expected.y, 9);
  expect(actual.width).toBeCloseTo(expected.width, 9);
  expect(actual.height).toBeCloseTo(expected.height, 9);
}

describe("the stored edit", () => {
  it("reads an edit stored before rotation existed as not turned", () => {
    const { rotation: _, flipped: __, ...stored } = untouched;
    expect(editSchema.parse(stored)).toEqual(untouched);
  });

  it("refuses a rotation that is not a quarter turn", () => {
    expect(editSchema.safeParse({ ...untouched, rotation: 45 }).success).toBe(
      false,
    );
  });
});

describe("turning a crop", () => {
  it("keeps the same region of the photo selected after a right turn", () => {
    expectCrop(turnedCrop(crop, turnRight, landscape, 0), {
      x: 1 - 0.2 - 0.3,
      y: 0.1,
      width: 0.3,
      height: 0.5,
    });
  });

  it("keeps the same region of the photo selected after a left turn", () => {
    expectCrop(turnedCrop(crop, turnLeft, landscape, 0), {
      x: 0.2,
      y: 1 - 0.1 - 0.5,
      width: 0.3,
      height: 0.5,
    });
  });

  it("mirrors the region across the middle for a flip", () => {
    expectCrop(turnedCrop(crop, flipAcross, landscape, 0), {
      ...crop,
      x: 1 - 0.1 - 0.5,
    });
  });

  for (const straighten of [0, 4, -7]) {
    it(`gives the same crop back after four right turns, straightened ${straighten}`, () => {
      let turned = crop;
      let size = landscape;
      for (let turn = 0; turn < 4; turn += 1) {
        turned = turnedCrop(turned, turnRight, size, straighten);
        size = { width: size.height, height: size.width };
      }
      expectCrop(turned, crop);
    });

    it(`gives the same crop back after a right and a left turn, straightened ${straighten}`, () => {
      const right = turnedCrop(crop, turnRight, landscape, straighten);
      expectCrop(
        turnedCrop(right, turnLeft, turnedSize(landscape, 90), straighten),
        crop,
      );
    });
  }

  it("gives the same crop back after flipping twice", () => {
    expectCrop(
      turnedCrop(
        turnedCrop(crop, flipAcross, landscape, 0),
        flipAcross,
        landscape,
        0,
      ),
      crop,
    );
  });

  it("does the same in one half turn as in two right turns", () => {
    const twice = turnedCrop(
      turnedCrop(crop, turnRight, landscape, 0),
      turnRight,
      { width: 400, height: 600 },
      0,
    );
    expectCrop(
      turnedCrop(crop, { quarters: 2, flip: false }, landscape, 0),
      twice,
    );
  });

  it("stays inside the photo when straightening makes the turned frame smaller", () => {
    const wide = { x: 0, y: 0, width: 1, height: 1 };
    const turned = turnedCrop(wide, turnRight, landscape, 8);
    expect(turned.x).toBeGreaterThanOrEqual(0);
    expect(turned.y).toBeGreaterThanOrEqual(0);
    expect(turned.x + turned.width).toBeLessThanOrEqual(1.0001);
    expect(turned.y + turned.height).toBeLessThanOrEqual(1.0001);
  });
});

describe("turning an edit", () => {
  it("turns the crop and the stored rotation together", () => {
    const edit = turnedEdit(
      { ...untouched, crop, rotation: 90 },
      turnRight,
      landscape,
    );
    expect(edit.rotation).toBe(180);
    expectCrop(
      edit.crop as Crop,
      turnedCrop(crop, turnRight, { width: 400, height: 600 }, 0),
    );
  });

  it("turns from each photo's own rotation, not to the same one", () => {
    const first = turnedEdit(
      { ...untouched, rotation: 0 },
      turnRight,
      landscape,
    );
    const second = turnedEdit(
      { ...untouched, rotation: 180 },
      turnRight,
      landscape,
    );
    expect([first.rotation, second.rotation]).toEqual([90, 270]);
  });

  it("turns a flipped photo the way it looks, so the stored turn goes the other way", () => {
    const edit = turnedEdit(
      { ...untouched, flipped: true },
      turnRight,
      landscape,
    );
    expect(edit.rotation).toBe(270);
    expect(edit.flipped).toBe(true);
  });

  it("is back to untouched after four right turns", () => {
    let edit = untouched;
    for (let turn = 0; turn < 4; turn += 1) {
      edit = turnedEdit(edit, turnRight, landscape);
    }
    expect(edit).toEqual(untouched);
  });
});

describe("combining turns", () => {
  it("equals doing them one after the other on any photo", () => {
    const steps = [turnRight, flipAcross, turnLeft, turnRight, turnRight];
    for (const rotation of [0, 90, 180, 270] as Rotation[]) {
      for (const flipped of [false, true]) {
        const start = { rotation, flipped };
        const oneByOne = steps.reduce(
          (state, step) => afterTurn(step, state),
          start,
        );
        const reordered = steps.reduce(
          (total, step) => combinedTurn(step, total),
          noTurn,
        );
        expect(afterTurn(reordered, start)).toEqual(oneByOne);
      }
    }
  });
});

describe("where a point of the photo is shown", () => {
  const point = { x: 0.2, y: 0.7 };

  it("moves a corner the way the photo turns", () => {
    expect(turnedPoint({ x: 0, y: 0 }, 90, false)).toEqual({ x: 1, y: 0 });
    expect(turnedPoint({ x: 0, y: 0 }, 270, false)).toEqual({ x: 0, y: 1 });
    expect(turnedPoint({ x: 0, y: 0 }, 0, true)).toEqual({ x: 1, y: 0 });
  });

  it("is undone by the click conversion for every rotation and flip", () => {
    for (const rotation of [0, 90, 180, 270] as Rotation[]) {
      for (const flipped of [false, true]) {
        const back = unturnedPoint(
          turnedPoint(point, rotation, flipped),
          rotation,
          flipped,
        );
        expect(back.x).toBeCloseTo(point.x, 9);
        expect(back.y).toBeCloseTo(point.y, 9);
      }
    }
  });

  it("lands a spot on the same sensor pixel after a click on the turned photo", () => {
    const sensor = { x: 0.15, y: 0.6 };
    for (const orientation of [1, 3, 6, 8]) {
      for (const rotation of [0, 90, 180, 270] as Rotation[]) {
        for (const flipped of [false, true]) {
          const shown = turnedPoint(
            orientedPosition(sensor, orientation),
            rotation,
            flipped,
          );
          const clicked = sensorPosition(
            unturnedPoint(shown, rotation, flipped),
            orientation,
          );
          expect(clicked.x).toBeCloseTo(sensor.x, 9);
          expect(clicked.y).toBeCloseTo(sensor.y, 9);
        }
      }
    }
  });
});
