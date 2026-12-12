import { describe, expect, it } from "vitest";
import { untouched } from "../shared/edit";
import {
  automaticFrom,
  changed,
  changesOf,
  formatted,
  isDirty,
  presetFieldsOf,
  presetValues,
  started,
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
