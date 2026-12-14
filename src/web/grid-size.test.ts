import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  gridSizeLabels,
  gridSizes,
  rowHeights,
  stepSize,
  useStoredGridSize,
} from "./grid-size";

describe("grid size", () => {
  it("steps between sizes and stops at either end", () => {
    expect(stepSize("medium", 1)).toBe("large");
    expect(stepSize("large", 1)).toBe("large");
    expect(stepSize("medium", -1)).toBe("small");
    expect(stepSize("small", -1)).toBe("small");
  });

  it("grows the row height with the size and labels every size", () => {
    const heights = gridSizes.map((size) => rowHeights[size]);
    expect([...heights].sort((a, b) => a - b)).toEqual(heights);
    for (const size of gridSizes) expect(gridSizeLabels[size]).toBeTruthy();
  });
});

describe("the stored grid size", () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function render() {
    let hook: ReturnType<typeof useStoredGridSize> | undefined;
    function Probe() {
      hook = useStoredGridSize();
      return null;
    }
    renderToString(createElement(Probe));
    if (!hook) throw new Error("The hook did not run");
    return hook;
  }

  it("starts at medium when nothing is stored", () => {
    expect(render()[0]).toBe("medium");
  });

  it("starts from the stored size", () => {
    store.set("lightbox.gridSize", "large");
    expect(render()[0]).toBe("large");
  });

  it("ignores a stored value that is not a size", () => {
    store.set("lightbox.gridSize", "huge");
    expect(render()[0]).toBe("medium");
  });

  it("remembers the chosen size", () => {
    render()[1]("small");
    expect(store.get("lightbox.gridSize")).toBe("small");
  });
});
