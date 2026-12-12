import { describe, expect, it } from "vitest";
import { actionFor, chordOf, conflicts, keyLabel } from "./keys.js";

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
    expect(keyLabel("Mod+Shift+z")).toBe("Ctrl+Shift+Z");
  });

  it("reads Ctrl and Cmd alike, and Shift only where it changes a letter", () => {
    expect(chordOf({ key: "z", ctrlKey: true })).toBe("Mod+z");
    expect(chordOf({ key: "Z", metaKey: true, shiftKey: true })).toBe(
      "Mod+Shift+Z",
    );
    expect(chordOf({ key: "%", shiftKey: true })).toBe("%");
    expect(chordOf({ key: "Shift", shiftKey: true })).toBeNull();
  });

  it("undoes with Ctrl+Z and redoes with Ctrl+Shift+Z", () => {
    expect(actionFor({}, "Mod+z")).toBe("undo");
    expect(actionFor({}, "Mod+Shift+Z")).toBe("redo");
  });

  it("falls back to the plain key when Shift has no binding of its own", () => {
    expect(actionFor({}, "Shift+P")).toBe("pick");
    expect(actionFor({ pick: "Shift+p" }, "p")).toBeNull();
  });
});
