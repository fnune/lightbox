import type { GroupPick } from "./culling";
import { modelName, plural } from "./wording";

export function pickLabel(pick: GroupPick): string {
  if (pick.kind === "model" && pick.model) {
    return `${modelName(pick.model)}'s pick`;
  }
  return pick.kind === "unsure" ? "Close call, best guess" : "Best";
}

function lowercaseFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

export function groupCaption(size: number, pick: GroupPick | null): string {
  const frames = plural(size, "frame");
  if (!pick) return frames;
  const reason = lowercaseFirst(pick.reason.replace(/ of \d+$/, ""));
  return `${frames} · ${pickLabel(pick)} first: ${reason}`;
}

export function GreatStar() {
  return (
    <span className="star" title="Great">
      ★
    </span>
  );
}
