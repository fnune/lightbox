import { describe, expect, it } from "vitest";
import {
  actsOn,
  extended,
  extendOf,
  select,
  selected,
  toggled,
} from "./selection";

const order = [1, 2, 3, 4, 5];

describe("selecting photos in the grid", () => {
  it("selects only the clicked photo with a plain click", () => {
    expect(
      select({ selection: [1, 2], currentId: 2 }, order, 4, "only"),
    ).toEqual({ selection: [], currentId: 4 });
  });

  it("adds and removes photos with Ctrl, starting from the current one", () => {
    const added = select({ selection: [], currentId: 2 }, order, 4, "toggle");
    expect(added).toEqual({ selection: [2, 4], currentId: 4 });
    const removed = select(added, order, 4, "toggle");
    expect(removed).toEqual({ selection: [], currentId: 2 });
  });

  it("keeps the current photo when Ctrl removes another", () => {
    expect(
      select({ selection: [1, 2, 3], currentId: 3 }, order, 1, "toggle"),
    ).toEqual({ selection: [2, 3], currentId: 3 });
  });

  it("selects the run between the current photo and the clicked one with Shift", () => {
    expect(select({ selection: [], currentId: 4 }, order, 2, "range")).toEqual({
      selection: [2, 3, 4],
      currentId: 4,
    });
  });

  it("acts on the current photo when nothing else is selected", () => {
    expect(selected({ selection: [], currentId: 3 })).toEqual([3]);
    expect(selected({ selection: [2, 5], currentId: 5 })).toEqual([2, 5]);
    expect(selected({ selection: [], currentId: null })).toEqual([]);
  });

  it("reads the modifier from the click", () => {
    const click = { ctrlKey: false, metaKey: false, shiftKey: false };
    expect(extendOf(click)).toBe("only");
    expect(extendOf({ ...click, metaKey: true })).toBe("toggle");
    expect(extendOf({ ...click, shiftKey: true })).toBe("range");
  });
});

describe("selecting photos with the keyboard", () => {
  it("acts on the selection only while the current photo is in it", () => {
    expect(actsOn([1, 3], 3)).toEqual([1, 3]);
    expect(actsOn([1, 3], 4)).toEqual([4]);
  });

  it("adds the current photo with Space, even as the first, and removes it again", () => {
    expect(toggled([], 2)).toEqual([2]);
    expect(toggled([2], 4)).toEqual([2, 4]);
    expect(toggled([2, 4], 2)).toEqual([4]);
  });

  it("extends from where Shift started and shrinks when moving back", () => {
    const run = { anchor: 2, base: [] };
    expect(extended(run, order, 4)).toEqual([2, 3, 4]);
    expect(extended(run, order, 3)).toEqual([2, 3]);
    expect(extended(run, order, 1)).toEqual([1, 2]);
  });

  it("keeps photos picked one by one when a Shift run is added", () => {
    expect(extended({ anchor: 4, base: [1] }, order, 5)).toEqual([1, 4, 5]);
  });
});
