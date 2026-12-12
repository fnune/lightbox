import type { GroupMark, GroupPick } from "./culling";
import { modelName } from "./wording";

export function pickLabel(pick: GroupPick): string {
  if (pick.kind === "model" && pick.model) {
    return `${modelName(pick.model)}'s pick`;
  }
  return pick.kind === "unsure" ? "Best?" : "Best";
}

export function pickTitle(pick: GroupPick): string {
  if (pick.kind === "model" && pick.model) {
    return `${modelName(pick.model)} chose this frame: ${pick.reason}`;
  }
  if (pick.kind === "unsure") {
    return `${pick.reason}, but the runner-up is close`;
  }
  return pick.reason;
}

export function GroupChip({ mark }: { mark: GroupMark }) {
  return (
    <span
      className="chip"
      data-pick={mark.pick?.kind}
      title={
        mark.pick
          ? pickTitle(mark.pick)
          : `Frame ${mark.position} of ${mark.size} in this group`
      }
    >
      {mark.position}/{mark.size}
      {mark.pick && <b>{pickLabel(mark.pick)}</b>}
    </span>
  );
}

export function GreatStar() {
  return (
    <span className="star" title="Great">
      ★
    </span>
  );
}
