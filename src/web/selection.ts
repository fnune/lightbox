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

export function actsOn(selection: number[], currentId: number): number[] {
  return selection.includes(currentId) ? selection : [currentId];
}

export function toggled(selection: number[], id: number): number[] {
  return selection.includes(id)
    ? selection.filter((each) => each !== id)
    : [...selection, id];
}

export interface Run {
  anchor: number;
  base: number[];
}

export function extended(run: Run, order: number[], to: number): number[] {
  const from = order.indexOf(run.anchor);
  const end = order.indexOf(to);
  if (from === -1 || end === -1) return run.base;
  const range = order.slice(Math.min(from, end), Math.max(from, end) + 1);
  return [...run.base, ...range.filter((id) => !run.base.includes(id))];
}
