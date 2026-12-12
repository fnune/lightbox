import { describe, expect, it } from "vitest";
import { stepSize } from "./grid-size";

describe("grid size", () => {
  it("steps between sizes and stops at either end", () => {
    expect(stepSize("medium", 1)).toBe("large");
    expect(stepSize("large", 1)).toBe("large");
    expect(stepSize("medium", -1)).toBe("small");
    expect(stepSize("small", -1)).toBe("small");
  });
});
