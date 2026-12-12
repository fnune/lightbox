import { describe, expect, it } from "vitest";
import { record, redo, startHistory, undo } from "./edit-history";

describe("edit history", () => {
  it("undoes and redoes a change", () => {
    const changed = record(startHistory(0), 1, "exposure", 1000);
    expect(undo(changed).present).toBe(0);
    expect(redo(undo(changed)).present).toBe(1);
  });

  it("undoes a whole slider drag in one step", () => {
    let history = startHistory(0);
    for (const [value, at] of [
      [1, 1000],
      [2, 1100],
      [3, 1200],
    ] as const) {
      history = record(history, value, "exposure", at);
    }
    expect(undo(history).present).toBe(0);
  });

  it("keeps changes to different controls as separate steps", () => {
    const history = record(
      record(startHistory(0), 1, "exposure", 1000),
      2,
      "contrast",
      1100,
    );
    expect(undo(history).present).toBe(1);
  });

  it("starts a new step when the same control changes again after a pause", () => {
    const history = record(
      record(startHistory(0), 1, "exposure", 1000),
      2,
      "exposure",
      3000,
    );
    expect(undo(history).present).toBe(1);
  });

  it("never merges a change without a control, such as the automatic edit", () => {
    const history = record(
      record(startHistory(0), 1, null, 1000),
      2,
      null,
      1100,
    );
    expect(undo(history).present).toBe(1);
  });

  it("drops what could be redone once a new change is made", () => {
    const undone = undo(record(startHistory(0), 1, "exposure", 1000));
    expect(record(undone, 5, "contrast", 2000).future).toEqual([]);
  });

  it("does nothing when there is nothing to undo or redo", () => {
    const history = startHistory(0);
    expect(undo(history)).toBe(history);
    expect(redo(history)).toBe(history);
  });
});
