import { describe, expect, it } from "vitest";
import { deeperFrom, upFrom } from "./views.js";

describe("going deeper and back", () => {
  it("goes from the grid to compare for a group, then to the photo", () => {
    expect(deeperFrom("grid", true)).toBe("compare");
    expect(deeperFrom("compare", true)).toBe("loupe");
    expect(deeperFrom("loupe", true)).toBeNull();
  });

  it("skips compare for a photo taken on its own", () => {
    expect(deeperFrom("grid", false)).toBe("loupe");
    expect(upFrom("loupe", false)).toBe("grid");
  });

  it("goes back the same way", () => {
    expect(upFrom("loupe", true)).toBe("compare");
    expect(upFrom("compare", true)).toBe("grid");
    expect(upFrom("grid", true)).toBeNull();
  });
});
