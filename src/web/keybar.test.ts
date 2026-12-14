import { describe, expect, it } from "vitest";
import { keyInMode, modeFor, nothingHeld } from "./keybar.js";

const none = nothingHeld;

describe("key bar", () => {
  it("shows the group actions while Alt is held", () => {
    const mode = modeFor({ alt: true, shift: false, control: false }, "grid");
    expect(mode.name).toBe("Alt");
    expect(mode.entries.map((entry) => entry.action)).toContain("pickOnly");
  });

  it("shows the forms that move on while Shift is held", () => {
    expect(
      modeFor({ alt: false, shift: true, control: false }, "grid").note,
    ).toBe("then next photo");
    expect(
      modeFor({ alt: true, shift: true, control: false }, "grid").note,
    ).toBe("then next group");
  });

  it("names a key without the modifiers already held", () => {
    expect(
      keyInMode({}, "showPicks", { alt: false, shift: false, control: true }),
    ).toBe("3");
    expect(
      keyInMode({}, "pickOnly", { alt: true, shift: false, control: false }),
    ).toBe("P");
    expect(
      keyInMode({}, "pickOnlyNext", { alt: true, shift: true, control: false }),
    ).toBe("P");
    expect(keyInMode({}, "pick", none)).toBe("P");
  });

  it("names a rebound key in full when it does not use the held modifiers", () => {
    expect(
      keyInMode({ pickOnly: ["Mod+k"] }, "pickOnly", {
        alt: true,
        shift: false,
        control: false,
      }),
    ).toBe("Ctrl+K");
  });
});

describe("key bar without modifiers", () => {
  const actions = (view: "grid" | "compare" | "loupe") =>
    modeFor(none, view).entries.map((entry) => entry.action);

  it("shows the rating keys and the way deeper in the grid", () => {
    expect(actions("grid")).toEqual([
      "pick",
      "great",
      "reject",
      "clear",
      "compare",
      "help",
    ]);
  });

  it("shows the photo's own keys in the photo view, and leaves RAW and rotation to the list of keys", () => {
    expect(actions("loupe")).toContain("beforeAfter");
    expect(actions("loupe")).not.toContain("raw");
    expect(actions("loupe")).not.toContain("rotateLeft");
  });
});
