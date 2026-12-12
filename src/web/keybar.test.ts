import { describe, expect, it } from "vitest";
import { keyInMode, modeFor } from "./keybar.js";

const none = { alt: false, shift: false };

describe("key bar", () => {
  it("shows the group actions while Alt is held", () => {
    const mode = modeFor({ alt: true, shift: false });
    expect(mode.name).toBe("Alt");
    expect(mode.entries.map((entry) => entry.action)).toContain("pickOnly");
  });

  it("shows the forms that move on while Shift is held", () => {
    expect(modeFor({ alt: false, shift: true }).note).toBe("then next photo");
    expect(modeFor({ alt: true, shift: true }).note).toBe("then next group");
  });

  it("names a key without the modifiers already held", () => {
    expect(keyInMode({}, "pickOnly", { alt: true, shift: false })).toBe("P");
    expect(keyInMode({}, "pickOnlyNext", { alt: true, shift: true })).toBe("P");
    expect(keyInMode({}, "pick", none)).toBe("P");
  });

  it("names a rebound key in full when it does not use the held modifiers", () => {
    expect(
      keyInMode({ pickOnly: ["Mod+k"] }, "pickOnly", {
        alt: true,
        shift: false,
      }),
    ).toBe("Ctrl+K");
  });
});
