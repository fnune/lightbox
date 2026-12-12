import type { ReactNode } from "react";
import type { Rating } from "../shared/api";
import { hasSoftFace } from "../shared/suggestions";
import type { GroupPick } from "./culling";
import { plural } from "./wording";

export function pickLabel(pick: GroupPick): string {
  return pick.kind === "model" ? "AI pick" : "auto-pick";
}

function lowercaseFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

export function groupCaption(size: number, pick: GroupPick | null): string {
  const frames = plural(size, "frame");
  if (!pick) return frames;
  const reason = lowercaseFirst(pick.reason.replace(/ of \d+$/, ""));
  const soft = pick.photo.measurement && hasSoftFace(pick.photo.measurement);
  const close = pick.kind === "unsure" ? " too close to call" : "";
  return `${frames}${close}, ${pickLabel(pick)} first: ${reason}${soft ? ", though its face is soft" : ""}`;
}

const ratingIcons: Record<Rating, { label: string; path: string }> = {
  yes: { label: "Picked", path: "M2 8.5l4 4L14 3.5" },
  great: {
    label: "Great",
    path: "M8 .8l2.2 4.6 5 .7-3.6 3.5.9 5L8 12.2l-4.5 2.4.9-5L.8 6.1l5-.7z",
  },
  no: { label: "Rejected", path: "M3 3l10 10M13 3L3 13" },
};

export function RatingIcon({ rating }: { rating: Rating | null }) {
  if (rating === null) return null;
  const { label, path } = ratingIcons[rating];
  return (
    <svg
      className="rating-icon"
      data-rating={rating}
      viewBox="0 0 16 16"
      role="img"
      aria-label={label}
    >
      <path d={path} />
    </svg>
  );
}

export type IssueKind = "soft" | "shake" | "blown" | "black";

const issueIcons: Record<IssueKind, ReactNode> = {
  soft: (
    <>
      <circle cx="8" cy="8" r="5.6" strokeDasharray="2.2 1.9" />
      <circle cx="8" cy="8" r="0.9" />
    </>
  ),
  shake: <path d="M1.5 8c1.6-3.2 3.2-3.2 4.3 0s2.7 3.2 4.3 0 2.7-3.2 4.4 0" />,
  blown: (
    <>
      <circle cx="8" cy="8" r="2.6" />
      <path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M3.4 12.6l1.3-1.3M11.3 4.7l1.3-1.3" />
    </>
  ),
  black: <path d="M12.8 10.2A5.5 5.5 0 0 1 5.8 3.2a5.5 5.5 0 1 0 7 7z" />,
};

export function Issue({
  kind,
  title,
  children,
}: {
  kind: IssueKind;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span className="issue" title={title}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        {issueIcons[kind]}
      </svg>
      <span>{children}</span>
    </span>
  );
}
