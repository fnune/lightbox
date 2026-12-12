import { describe, expect, it } from "vitest";
import {
  continuesOnNextRow,
  justify,
  type LayoutItem,
  type Row,
} from "./layout";

const spacing = { cellGap: 4, boxGap: 10, boxPadding: 6 };
const landscape = (id: number, group: number | null = null): LayoutItem => ({
  id,
  aspect: 1.5,
  group,
});
const portrait = (id: number, group: number | null = null): LayoutItem => ({
  id,
  aspect: 2 / 3,
  group,
});

function usedWidth(row: ReturnType<typeof justify>[number]): number {
  return row.segments.reduce(
    (total, segment, index) =>
      total +
      segment.cells.reduce((sum, cell) => sum + cell.width, 0) +
      spacing.boxPadding * 2 +
      spacing.cellGap * (segment.cells.length - 1) +
      (index > 0 ? spacing.boxGap : 0),
    0,
  );
}

describe("justify", () => {
  const items = [
    landscape(1),
    portrait(2, 7),
    landscape(3, 7),
    landscape(4, 7),
    portrait(5),
    landscape(6),
    landscape(7),
    portrait(8),
    landscape(9),
  ];
  const rows = justify(items, 1000, 150, spacing);

  it("fills every row but the last to the full width", () => {
    for (const row of rows.slice(0, -1)) {
      expect(usedWidth(row)).toBeGreaterThan(1000 - 8);
      expect(usedWidth(row)).toBeLessThanOrEqual(1000);
    }
  });

  it("keeps each photo's own shape at its row's height", () => {
    const portraitCell = rows
      .flatMap((row) =>
        row.segments.flatMap((segment) =>
          segment.cells.map((cell) => ({ ...cell, height: row.height })),
        ),
      )
      .find((cell) => cell.id === 2);
    expect(
      (portraitCell?.width ?? 0) / (portraitCell?.height ?? 1),
    ).toBeCloseTo(2 / 3, 1);
  });

  it("does not stretch a short last row beyond the target height", () => {
    const [only] = justify([landscape(1)], 1000, 150, spacing);
    expect(only?.height).toBe(150);
  });

  it("captions a group once, even when it continues on the next row", () => {
    const group = Array.from({ length: 12 }, (_, index) =>
      landscape(index + 1, 3),
    );
    const laid = justify(group, 1000, 150, spacing);
    expect(laid.length).toBeGreaterThan(1);
    const starts = laid.flatMap((row) =>
      row.segments.map((segment) => segment.startsGroup),
    );
    expect(starts.filter(Boolean)).toHaveLength(1);
    expect(starts[0]).toBe(true);
  });

  it("marks a group as continuing only where its next frames start the next row", () => {
    const group = Array.from({ length: 12 }, (_, index) =>
      landscape(index + 1, 3),
    );
    const laid = justify(group, 1000, 150, spacing);
    expect(continuesOnNextRow(laid, 0)).toBe(true);
    expect(continuesOnNextRow(laid, laid.length - 1)).toBe(false);
  });

  it("does not mark a group as continuing when the filter only hides its other frames", () => {
    const laid = justify([landscape(1, 3)], 1000, 150, spacing);
    expect(continuesOnNextRow(laid, 0)).toBe(false);
  });

  it("does not mark a group as continuing when another group starts the next row", () => {
    const row = (group: number, startsGroup: boolean): Row => ({
      height: 150,
      segments: [{ group, startsGroup, cells: [] }],
    });
    expect(continuesOnNextRow([row(3, true), row(4, true)], 0)).toBe(false);
    expect(continuesOnNextRow([row(3, true), row(3, false)], 0)).toBe(true);
  });

  it("narrows a panorama so it never overflows the row", () => {
    const [row] = justify(
      [{ id: 1, aspect: 12, group: null }],
      600,
      150,
      spacing,
    );
    expect(usedWidth(row as NonNullable<typeof row>)).toBeLessThanOrEqual(600);
  });
});
