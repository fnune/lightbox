import { useEffect, useRef } from "react";
import type { PhotoView } from "../shared/api";
import { thumbnailUrl } from "./api";
import type { GridSection } from "./culling";
import { aspectOf } from "./grid";
import { RatingIcon } from "./marks";
import type { StripMove } from "./strip-targets";

const stripHeight = 56;

export function Filmstrip({
  sections,
  currentId,
  targets,
  labelOf,
  onSelect,
}: {
  sections: GridSection[];
  currentId: number;
  targets: Map<number, StripMove>;
  labelOf: (move: StripMove) => string;
  onSelect: (photo: PhotoView) => void;
}) {
  const strip = useRef<HTMLElement>(null);
  useEffect(() => {
    strip.current
      ?.querySelector(`[data-photo="${currentId}"]`)
      ?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [currentId]);

  const frame = (photo: PhotoView) => {
    const move = targets.get(photo.id);
    return (
      <button
        key={photo.id}
        type="button"
        className="strip-photo"
        data-photo={photo.id}
        data-rating={photo.rating ?? "unrated"}
        aria-current={photo.id === currentId || undefined}
        onClick={() => onSelect(photo)}
      >
        <img
          className="strip-image"
          src={thumbnailUrl(photo)}
          alt={photo.name}
          loading="lazy"
          style={{
            height: stripHeight,
            width: Math.round(aspectOf(photo) * stripHeight),
          }}
        />
        <span className="strip-under">
          <RatingIcon rating={photo.rating} />
          {move && <kbd>{labelOf(move)}</kbd>}
        </span>
      </button>
    );
  };

  return (
    <nav className="filmstrip" ref={strip} aria-label="Photos around this one">
      {sections.map((section) =>
        section.kind === "photo" ? (
          frame(section.photo)
        ) : (
          <div key={`group-${section.members[0]?.id}`} className="strip-group">
            {section.members.map(frame)}
          </div>
        ),
      )}
    </nav>
  );
}
