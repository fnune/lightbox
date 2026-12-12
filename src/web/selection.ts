export type Extend = "only" | "toggle" | "range";

export interface Selecting {
  selection: number[];
  currentId: number | null;
}

export function extendOf(event: {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}): Extend {
  if (event.shiftKey) return "range";
  if (event.ctrlKey || event.metaKey) return "toggle";
  return "only";
}

export function selected({ selection, currentId }: Selecting): number[] {
  if (selection.length > 0) return selection;
  return currentId === null ? [] : [currentId];
}

export function select(
  state: Selecting,
  order: number[],
  clicked: number,
  extend: Extend,
): Selecting {
  if (extend === "only") return { selection: [], currentId: clicked };
  if (extend === "range") {
    const from = order.indexOf(state.currentId ?? clicked);
    const to = order.indexOf(clicked);
    if (from === -1 || to === -1) return { selection: [], currentId: clicked };
    const range = order.slice(Math.min(from, to), Math.max(from, to) + 1);
    return {
      selection: range.length > 1 ? range : [],
      currentId: state.currentId ?? clicked,
    };
  }
  const before = selected(state);
  if (!before.includes(clicked)) {
    return { selection: [...before, clicked], currentId: clicked };
  }
  const after = before.filter((id) => id !== clicked);
  const currentId =
    clicked === state.currentId ? (after.at(-1) ?? null) : state.currentId;
  return { selection: after.length > 1 ? after : [], currentId };
}
