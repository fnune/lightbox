import { describe, expect, it } from "vitest";
import { actionFor, conflicts, keyLabel } from "./keys.js";

describe("key bindings", () => {
  it("starts from Lightroom's culling keys", () => {
    expect(actionFor({}, "p")).toBe("pick");
    expect(actionFor({}, "x")).toBe("reject");
    expect(actionFor({}, "u")).toBe("clear");
    expect(actionFor({}, "\\")).toBe("beforeAfter");
  });

  it("ignores Caps Lock and Shift on letters", () => {
    expect(actionFor({}, "P")).toBe("pick");
  });

  it("lets a binding replace a default", () => {
    const bindings = { pick: "y" };
    expect(actionFor(bindings, "y")).toBe("pick");
    expect(actionFor(bindings, "p")).toBeNull();
  });

  it("reports two actions on one key", () => {
    expect(conflicts({ pick: "x" })).toEqual([["pick", "reject"]]);
    expect(conflicts({})).toEqual([]);
  });

  it("names keys as they are printed on the keyboard", () => {
    expect(keyLabel("p")).toBe("P");
    expect(keyLabel("ArrowRight")).toBe("→");
  });
});
