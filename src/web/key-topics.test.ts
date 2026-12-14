import { describe, expect, it } from "vitest";
import { actionNames } from "../shared/keys";
import {
  keyTopics,
  rebind,
  restore,
  sequenceNotes,
  unbind,
} from "./key-topics";

describe("the keys page", () => {
  it("lists every action once, so every key can be changed", () => {
    const listed = keyTopics.flatMap((topic) =>
      topic.rows.flatMap((row) =>
        row.andNext ? [row.action, row.andNext] : [row.action],
      ),
    );
    expect([...listed].sort()).toEqual([...actionNames].sort());
  });
});

describe("changing a key", () => {
  it("replaces only the key chosen, and keeps the other one", () => {
    expect(rebind({}, "next", 1, "n")).toEqual({ next: ["ArrowRight", "n"] });
  });

  it("adds a key after the ones an action has", () => {
    expect(rebind({}, "pick", 1, "Shift+1")).toEqual({
      pick: ["p", "Shift+1"],
    });
  });

  it("removes one key, and restores the defaults", () => {
    const changed = unbind({}, "next", 0);
    expect(changed).toEqual({ next: ["l"] });
    expect(restore(changed, "next")).toEqual({});
  });
});

describe("notes on key sequences", () => {
  it("says G waits in the grid, and G G works only there", () => {
    const notes = sequenceNotes({});
    expect(notes.get("grid")).toEqual([
      "In the grid, G does nothing alone: it starts G G, First photo.",
    ]);
    expect(notes.get("first")).toEqual([
      "G G works only in the grid: elsewhere G is Grid.",
    ]);
  });

  it("says when a sequence never works, since its first key always acts", () => {
    expect(sequenceNotes({ first: ["p p"] }).get("first")).toEqual([
      "P P never works: P is always Pick.",
    ]);
  });

  it("says nothing about keys that start no sequence", () => {
    expect(sequenceNotes({ first: ["Mod+Home"] }).size).toBe(0);
  });
});
