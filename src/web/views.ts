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
