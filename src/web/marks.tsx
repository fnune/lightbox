import type { ReactNode } from "react";
import type { Rating } from "../shared/api";

const ratingIcons: Record<Rating, { label: string; path: string }> = {
  yes: { label: "Picked", path: "M2 8.5l4 4L14 3.5" },
  great: {
    label: "Great",
    path: "M8 .8l2.2 4.6 5 .7-3.6 3.5.9 5L8 12.2l-4.5 2.4.9-5L.8 6.1l5-.7z",
  },
  no: { label: "Rejected", path: "M3 3l10 10M13 3L3 13" },
};

export function RatingIcon({
  rating,
  decorative = false,
}: {
  rating: Rating | null;
  decorative?: boolean;
}) {
  if (rating === null) return null;
  const { label, path } = ratingIcons[rating];
  return (
    <svg
      className="rating-icon"
      data-rating={rating}
      viewBox="0 0 16 16"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
    >
      {rating === "no" ? (
        <path d={path} />
      ) : (
        <>
          <circle className="rating-badge" cx="8" cy="8" r="7.5" />
          <path className="rating-glyph" d={path} />
        </>
      )}
    </svg>
  );
}

export function UnratedIcon() {
  return (
    <svg
      className="rating-icon"
      data-rating="unrated"
      viewBox="0 0 16 16"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="6" strokeDasharray="2.4 2.3" />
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

const turnIcons = {
  rotateLeft: (
    <>
      <path d="M4 12a8 8 0 1 0 2.6-5.9" />
      <path d="M4 4v5h5" />
    </>
  ),
  rotateRight: (
    <>
      <path d="M20 12a8 8 0 1 1-2.6-5.9" />
      <path d="M20 4v5h-5" />
    </>
  ),
  flip: (
    <>
      <path d="M10 6L3 18h7z" />
      <path d="M14 6l7 12h-7z" />
      <path d="M12 3v18" strokeDasharray="2 2" />
    </>
  ),
};

export function EditIcon() {
  return (
    <svg className="edit-icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 4.5h12M2 11.5h12" />
      <circle cx="10" cy="4.5" r="1.8" />
      <circle cx="6" cy="11.5" r="1.8" />
    </svg>
  );
}

export function TurnIcon({ action }: { action: keyof typeof turnIcons }) {
  return (
    <svg className="turn-icon" viewBox="0 0 24 24" aria-hidden="true">
      {turnIcons[action]}
    </svg>
  );
}
