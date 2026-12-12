import { describe, expect, it } from "vitest";
import { untouched } from "../shared/edit";
import { turnLeft, turnRight } from "../shared/turning";
import {
  automaticFrom,
  changed,
  changesOf,
  copiedEdit,
  formatted,
  isDirty,
  presetFieldsOf,
  presetValues,
  reset,
  started,
  turned,
} from "./editing";

const photo = { ...untouched, exposure: 0.4, straighten: 1.5 };

describe("a pending edit", () => {
  it("sends only the values that were moved", () => {
    const pending = changed(started(photo), { contrast: 0.2 });
    expect(changesOf(pending)).toEqual({ contrast: 0.2 });
    expect(pending.edit.exposure).toBe(0.4);
  });

  it("is not dirty until something changes", () => {
    expect(isDirty(started(photo))).toBe(false);
    expect(isDirty(changed(started(photo), { tint: 0.1 }))).toBe(true);
  });

  it("takes the automatic tone, forgets tone moved before it, and keeps geometry moved", () => {
    const moved = changed(started(photo), { warmth: 0.5, straighten: 3 });
    const automatic = automaticFrom(moved, { ...untouched, warmth: -0.1 });
    expect(automatic.automatic).toBe(true);
    expect(automatic.edit.warmth).toBe(-0.1);
    expect(changesOf(automatic)).toEqual({ straighten: 3 });
  });

  it("offers the tone that is set for a preset, so applying it leaves the rest of each photo alone", () => {
    expect(
      presetFieldsOf({
        ...photo,
        warmth: 0.2,
        crop: { x: 0, y: 0, width: 0.5, height: 0.5 },
      }),
    ).toEqual(["exposure", "warmth"]);
  });

  it("saves the chosen settings as a preset, zeros included", () => {
    expect(presetValues(photo, ["exposure", "contrast"])).toEqual({
      exposure: 0.4,
      contrast: 0,
    });
  });

  it("shows values with their sign and unit", () => {
    expect(formatted("exposure", 0.3)).toBe("+0.30 EV");
    expect(formatted("contrast", -0.25)).toBe("−0.25");
    expect(formatted("tint", 0)).toBe("0.00");
    expect(formatted("straighten", -1.25)).toBe("−1.3°");
  });
});

describe("a copied edit", () => {
  it("carries the tone and the spots, and leaves the crop and straightening", () => {
    const spots = [{ x: 0.2, y: 0.3, radius: 0.01 }];
    const copied = copiedEdit({
      ...photo,
      tint: 0.1,
      spots,
      crop: { x: 0, y: 0, width: 0.5, height: 0.5 },
    });
    expect(copied.spots).toEqual(spots);
    expect(copied.tint).toBe(0.1);
    expect(copied).not.toHaveProperty("crop");
    expect(copied).not.toHaveProperty("straighten");
  });

  it("is not a preset, which sets tone only", () => {
    expect(
      presetValues({ ...photo, spots: [{ x: 0.1, y: 0.1, radius: 0.01 }] }, [
        "tint",
      ]),
    ).toEqual({ tint: 0 });
  });

  it("is dirty after a spot is added", () => {
    const pending = changed(started(photo), {
      spots: [{ x: 0.1, y: 0.1, radius: 0.01 }],
    });
    expect(isDirty(pending)).toBe(true);
    expect(changesOf(pending).spots).toHaveLength(1);
  });
});

describe("turning a pending edit", () => {
  const size = { width: 600, height: 400 };

  it("is dirty and remembers the turn without marking the crop as moved", () => {
    const pending = turned(
      started({
        ...untouched,
        crop: { x: 0, y: 0, width: 0.5, height: 1 },
      }),
      turnRight,
      size,
    );
    expect(isDirty(pending)).toBe(true);
    expect(pending.edit.rotation).toBe(90);
    expect(pending.edit.crop).toEqual({ x: 0, y: 0, width: 1, height: 0.5 });
    expect(changesOf(pending)).toEqual({});
    expect(pending.turn).toEqual(turnRight);
  });

  it("adds up turns, and a right and a left turn leave nothing to send", () => {
    const back = turned(turned(started(untouched), turnRight, size), turnLeft, {
      width: 400,
      height: 600,
    });
    expect(back.turn).toEqual({ quarters: 0, flip: false });
    expect(isDirty(back)).toBe(false);
  });

  it("is cleared with the rest by reset", () => {
    const pending = reset(
      turned(started({ ...untouched, exposure: 0.4 }), turnRight, size),
      untouched,
    );
    expect(pending.edit).toEqual(untouched);
    expect(pending.turn).toEqual({ quarters: 0, flip: false });
    expect(changesOf(pending)).toMatchObject({ rotation: 0, flipped: false });
  });

  it("is kept when the automatic tone is taken", () => {
    const pending = automaticFrom(turned(started(untouched), turnRight, size), {
      ...untouched,
      exposure: 0.3,
    });
    expect(pending.turn).toEqual(turnRight);
  });

  it("stays out of a copied edit, since it belongs to the photo", () => {
    const copied = copiedEdit({ ...untouched, rotation: 90, flipped: true });
    expect(copied).not.toHaveProperty("rotation");
    expect(copied).not.toHaveProperty("flipped");
  });
});
