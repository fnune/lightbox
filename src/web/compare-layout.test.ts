import { describe, expect, it } from "vitest";
import { arrange, type CompareLayout, type Space } from "./compare-layout";

const wide = { width: 1500, height: 750, gap: 8, strip: 30 };

function rowsOf(aspects: number[], space: Space, layout: CompareLayout) {
  const frames = aspects.map((aspect, index) => ({ index, aspect }));
  const arrangement = arrange(frames, (frame) => frame.aspect, space, layout);
  return {
    rows: arrangement.rows.map((row) => row.map((frame) => frame.index)),
    height: arrangement.height,
  };
}

describe("arrange", () => {
  it("puts five landscape frames on two rows of a wide screen, where one row would leave them small", () => {
    expect(rowsOf([1.5, 1.5, 1.5, 1.5, 1.5], wide, "auto").rows).toEqual([
      [0, 1, 2],
      [3, 4],
    ]);
  });

  it("keeps two frames side by side on a wide screen", () => {
    expect(rowsOf([1.5, 1.5], wide, "auto").rows).toEqual([[0, 1]]);
  });

  it("stacks two frames on a tall screen", () => {
    const tall = { width: 600, height: 1200, gap: 8, strip: 30 };
    expect(rowsOf([1.5, 1.5], tall, "auto").rows).toEqual([[0], [1]]);
  });

  it("keeps every frame on one row at full height when asked for a row, so the row scrolls sideways", () => {
    expect(rowsOf([1.5, 1.5, 1.5, 1.5], wide, "row").rows).toEqual([
      [0, 1, 2, 3],
    ]);
  });

  it("gives every frame its own row at full width when asked for a column, so the column scrolls down", () => {
    expect(rowsOf([1.5, 1.5, 1.5], wide, "column").rows).toEqual([
      [0],
      [1],
      [2],
    ]);
  });

  it("fits frames to both the width and the height, leaving room for the name strip", () => {
    expect(rowsOf([1.5], wide, "auto").height).toBeCloseTo(750 - 30);
    expect(rowsOf([1.5, 1.5, 1.5, 1.5], wide, "auto").height).toBeLessThan(
      750 - 30,
    );
  });

  it("sizes a row by the height alone and a column by the width alone", () => {
    expect(rowsOf([1.5, 1.5, 1.5, 1.5], wide, "row").height).toBeCloseTo(
      750 - 30,
    );
    expect(rowsOf([1.5, 1.5, 1.5], wide, "column").height).toBeCloseTo(
      1500 / 1.5,
    );
  });

  it("arranges nothing when there are no frames", () => {
    expect(rowsOf([], wide, "auto")).toEqual({ rows: [], height: 0 });
  });
});
