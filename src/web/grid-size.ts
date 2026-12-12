import { useCallback, useState } from "react";

export const gridSizes = ["small", "medium", "large"] as const;
export type GridSize = (typeof gridSizes)[number];

export const rowHeights: Record<GridSize, number> = {
  small: 150,
  medium: 190,
  large: 270,
};

export const gridSizeLabels: Record<GridSize, string> = {
  small: "Small photos",
  medium: "Medium photos",
  large: "Large photos",
};

export function stepSize(size: GridSize, step: 1 | -1): GridSize {
  const index = gridSizes.indexOf(size) + step;
  return gridSizes[Math.min(Math.max(index, 0), gridSizes.length - 1)] ?? size;
}

const storageKey = "lightbox.gridSize";

export function useStoredGridSize(): [GridSize, (size: GridSize) => void] {
  const [size, setSize] = useState<GridSize>(() => {
    const stored = localStorage.getItem(storageKey);
    return gridSizes.find((option) => option === stored) ?? "medium";
  });
  const choose = useCallback((next: GridSize) => {
    localStorage.setItem(storageKey, next);
    setSize(next);
  }, []);
  return [size, choose];
}
