export const compareLayouts = ["auto", "row", "column"] as const;
export type CompareLayout = (typeof compareLayouts)[number];

export interface Space {
  width: number;
  height: number;
  gap: number;
  strip: number;
}

export interface Arrangement<T> {
  rows: T[][];
  height: number;
}

export function arrange<T>(
  frames: T[],
  aspectOf: (frame: T) => number,
  space: Space,
  layout: CompareLayout,
): Arrangement<T> {
  if (frames.length === 0) return { rows: [], height: 0 };
  const counts =
    layout === "row"
      ? [1]
      : layout === "column"
        ? [frames.length]
        : frames.map((_, index) => index + 1);
  const shownArea = ({ height }: Arrangement<T>) =>
    frames.reduce((total, frame) => total + aspectOf(frame) * height ** 2, 0);
  return counts
    .map((count) => fit(frames, aspectOf, space, count, layout))
    .reduce((best, next) => (shownArea(next) > shownArea(best) ? next : best));
}

function fit<T>(
  frames: T[],
  aspectOf: (frame: T) => number,
  space: Space,
  count: number,
  layout: CompareLayout,
): Arrangement<T> {
  const perRow = Math.ceil(frames.length / count);
  const rows: T[][] = [];
  for (let start = 0; start < frames.length; start += perRow) {
    rows.push(frames.slice(start, start + perRow));
  }
  const byHeight =
    (space.height - space.gap * (rows.length - 1)) / rows.length - space.strip;
  const byWidth = Math.min(
    ...rows.map((row) => {
      const sum = row.reduce((total, frame) => total + aspectOf(frame), 0);
      return (space.width - space.gap * (row.length - 1)) / sum;
    }),
  );
  const height =
    layout === "row"
      ? byHeight
      : layout === "column"
        ? byWidth
        : Math.min(byHeight, byWidth);
  return { rows, height: Math.max(0, height) };
}
