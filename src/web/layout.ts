export interface LayoutItem {
  id: number;
  aspect: number;
  group: number | null;
}

export interface Spacing {
  cellGap: number;
  boxGap: number;
  boxPadding: number;
}

export interface LaidCell {
  id: number;
  width: number;
}

export interface Segment {
  group: number | null;
  startsGroup: boolean;
  cells: LaidCell[];
}

export interface Row {
  height: number;
  segments: Segment[];
}

const widestAspect = 4;
const narrowestAspect = 0.4;

export function shownAspect(aspect: number, width: number, target: number) {
  return Math.min(
    Math.max(aspect, narrowestAspect),
    widestAspect,
    width / target,
  );
}

function segmentsOf(items: LayoutItem[], seen: Set<number>): Segment[] {
  const segments: Segment[] = [];
  for (const item of items) {
    const last = segments.at(-1);
    const cell = { id: item.id, width: 0 };
    if (last && item.group !== null && last.group === item.group) {
      last.cells.push(cell);
      continue;
    }
    const startsGroup = item.group !== null && !seen.has(item.group);
    if (item.group !== null) seen.add(item.group);
    segments.push({ group: item.group, startsGroup, cells: [cell] });
  }
  return segments;
}

function fixedWidth(items: LayoutItem[], spacing: Spacing): number {
  const segments = segmentsOf(items, new Set());
  return segments.reduce(
    (total, segment, index) =>
      total +
      spacing.boxPadding * 2 +
      spacing.cellGap * (segment.cells.length - 1) +
      (index > 0 ? spacing.boxGap : 0),
    0,
  );
}

function heightFor(items: LayoutItem[], width: number, spacing: Spacing) {
  const aspects = items.reduce((total, item) => total + item.aspect, 0);
  return (width - fixedWidth(items, spacing)) / aspects;
}

export function justify(
  items: LayoutItem[],
  width: number,
  target: number,
  spacing: Spacing,
): Row[] {
  const shown = items.map((item) => ({
    ...item,
    aspect: shownAspect(item.aspect, width, target),
  }));
  const rows: LayoutItem[][] = [];
  let row: LayoutItem[] = [];
  for (const item of shown) {
    const next = [...row, item];
    const height = heightFor(next, width, spacing);
    if (height > target || row.length === 0) {
      row = next;
      continue;
    }
    const before = heightFor(row, width, spacing);
    if (Math.abs(height - target) < Math.abs(before - target)) {
      rows.push(next);
      row = [];
    } else {
      rows.push(row);
      row = [item];
    }
  }
  if (row.length > 0) rows.push(row);

  const seen = new Set<number>();
  return rows.map((members, index) => {
    const isLast = index === rows.length - 1;
    const fitted = heightFor(members, width, spacing);
    const height = Math.floor(isLast ? Math.min(fitted, target) : fitted);
    const aspects = new Map(members.map((item) => [item.id, item.aspect]));
    const segments = segmentsOf(members, seen).map((segment) => ({
      ...segment,
      cells: segment.cells.map((cell) => ({
        id: cell.id,
        width: Math.floor((aspects.get(cell.id) ?? 1) * height),
      })),
    }));
    return { height, segments };
  });
}

export function continuesOnNextRow(rows: Row[], rowIndex: number): boolean {
  const last = rows[rowIndex]?.segments.at(-1);
  const next = rows[rowIndex + 1]?.segments[0];
  return (
    last !== undefined &&
    next !== undefined &&
    last.group !== null &&
    next.group === last.group &&
    !next.startsGroup
  );
}
