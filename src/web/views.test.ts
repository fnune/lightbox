import { describe, expect, it } from "vitest";
import { deeperFrom, shareAView, upFrom, worksIn } from "./views.js";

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

describe("where an action works", () => {
  it("works everywhere unless it is limited to some views", () => {
    expect(worksIn("grid", "grid")).toBe(false);
    expect(worksIn("grid", "loupe")).toBe(true);
    expect(worksIn("play", "loupe")).toBe(true);
    expect(worksIn("play", "grid")).toBe(false);
    expect(worksIn("up", "loupe")).toBe(false);
  });

  it("says two actions share a view when some view runs both", () => {
    expect(shareAView("up", "down")).toBe(true);
    expect(shareAView("play", "up")).toBe(false);
  });
});
