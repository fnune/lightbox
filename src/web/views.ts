import type { Action } from "../shared/keys";

export type View = "grid" | "compare" | "loupe";

export function deeperFrom(view: View, isGroup: boolean): View | null {
  if (view === "grid") return isGroup ? "compare" : "loupe";
  if (view === "compare") return "loupe";
  return null;
}

export function upFrom(view: View, isGroup: boolean): View | null {
  if (view === "loupe") return isGroup ? "compare" : "grid";
  if (view === "compare") return "grid";
  return null;
}

export const views: View[] = ["grid", "compare", "loupe"];

export const viewNames: Record<View, string> = {
  grid: "the grid",
  compare: "Compare",
  loupe: "the photo view",
};

const onlyIn: Partial<Record<Action, View[]>> = {
  grid: ["compare", "loupe"],
  up: ["grid", "compare"],
  down: ["grid", "compare"],
  play: ["loupe"],
  toggleSelected: ["grid", "compare"],
};

export function worksIn(action: Action, view: View): boolean {
  return onlyIn[action]?.includes(view) ?? true;
}

export function shareAView(a: Action, b: Action): boolean {
  return views.some((view) => worksIn(a, view) && worksIn(b, view));
}
