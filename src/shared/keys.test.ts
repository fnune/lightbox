import { describe, expect, it } from "vitest";
import {
  actionFor,
  chordOf,
  conflicts,
  keyBindingsSchema,
  keyLabel,
  keysLabel,
} from "./keys.js";

describe("key bindings", () => {
  it("starts from Lightroom's culling keys", () => {
    expect(actionFor({}, "p")).toBe("pick");
    expect(actionFor({}, "x")).toBe("reject");
    expect(actionFor({}, "u")).toBe("clear");
    expect(actionFor({}, "\\")).toBe("beforeAfter");
  });

  it("ignores Caps Lock on letters", () => {
    expect(actionFor({}, "P")).toBe("pick");
  });

  it("moves on to the next photo with Shift", () => {
    expect(actionFor({}, "Shift+P")).toBe("pickNext");
    expect(actionFor({}, "Shift+5")).toBe("greatNext");
  });

  it("acts on the group with Alt, and moves to the next group with Alt+Shift", () => {
    expect(actionFor({}, "Alt+p")).toBe("pickOnly");
    expect(actionFor({}, "Alt+Shift+p")).toBe("pickOnlyNext");
    expect(actionFor({}, "Alt+ArrowRight")).toBe("nextGroup");
  });

  it("navigates with the arrows and with HJKL", () => {
    expect(actionFor({}, "ArrowRight")).toBe("next");
    expect(actionFor({}, "l")).toBe("next");
    expect(actionFor({}, "j")).toBe("down");
    expect(actionFor({}, "k")).toBe("up");
    expect(actionFor({}, "h")).toBe("previous");
  });

  it("lets a binding replace a default", () => {
    const bindings = { pick: ["y"] };
    expect(actionFor(bindings, "y")).toBe("pick");
    expect(actionFor(bindings, "p")).toBeNull();
  });

  it("reads a binding saved as one key, and drops actions that are gone", () => {
    expect(
      keyBindingsSchema.parse({ pick: "y", acceptSuggestion: "s" }),
    ).toEqual({ pick: ["y"] });
  });

  it("reports two actions on one key", () => {
    expect(conflicts({ pick: ["x"] })).toEqual([["pick", "reject"]]);
    expect(conflicts({})).toEqual([]);
  });

  it("names keys as they are printed on the keyboard", () => {
    expect(keyLabel("p")).toBe("P");
    expect(keyLabel("ArrowRight")).toBe("→");
    expect(keyLabel("Mod+Shift+z")).toBe("Ctrl+Shift+Z");
    expect(keysLabel(["ArrowRight", "l"])).toBe("→ or L");
  });

  it("reads Ctrl and Cmd alike, and Shift only where it changes a key", () => {
    expect(chordOf({ key: "z", ctrlKey: true })).toBe("Mod+z");
    expect(chordOf({ key: "Z", metaKey: true, shiftKey: true })).toBe(
      "Mod+Shift+Z",
    );
    expect(chordOf({ key: "%", shiftKey: true })).toBe("%");
    expect(chordOf({ key: "Shift", shiftKey: true })).toBeNull();
  });

  it("reads digits and Alt letters by the key pressed, whatever the layout types", () => {
    expect(chordOf({ key: "%", code: "Digit5", shiftKey: true })).toBe(
      "Shift+5",
    );
    expect(chordOf({ key: "π", code: "KeyP", altKey: true })).toBe("Alt+p");
  });

  it("undoes with Ctrl+Z and redoes with Ctrl+Shift+Z", () => {
    expect(actionFor({}, "Mod+z")).toBe("undo");
    expect(actionFor({}, "Mod+Shift+Z")).toBe("redo");
  });

  it("falls back to the plain key when Shift has no binding of its own", () => {
    expect(actionFor({}, "Shift+g")).toBe("grid");
    expect(actionFor({ pick: ["Shift+p"] }, "p")).toBeNull();
  });
});
