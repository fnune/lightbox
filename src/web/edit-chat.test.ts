import { describe, expect, it } from "vitest";
import { untouched } from "../shared/edit.js";
import { changedValues } from "./edit-chat.js";

describe("changedValues", () => {
  it("keeps only what the model changed, and never its crop", () => {
    const current = { ...untouched, exposure: 0.2 };
    expect(
      changedValues(current, {
        ...current,
        warmth: 0.3,
        crop: { x: 0, y: 0, width: 0.5, height: 0.5 },
      }),
    ).toEqual({ warmth: 0.3 });
  });
});
