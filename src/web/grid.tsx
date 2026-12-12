import { type Ref, useEffect, useRef } from "react";
import type { PhotoView } from "../shared/api";
import { editedUrl } from "./api";
import type { GridSection } from "./culling";
import { RatingIcon } from "./marks";
import { groupCaption, plural } from "./wording";

export function Grid({
  sections,
  currentId,
  onOpen,
  onSelect,
  imageOf = editedUrl,
}: {
  sections: GridSection[];
  currentId: number | null;
  onOpen: (photo: PhotoView) => void;
  onSelect: (photo: PhotoView) => void;
  imageOf?: (photo: PhotoView) => string;
}) {
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest" });
  }, [currentId]);

  if (sections.length === 0) return <p className="empty">Nothing here.</p>;
  const cell = (photo: PhotoView) => (
    <GridCell
      key={photo.id}
      ref={photo.id === currentId ? selected : undefined}
      photo={photo}
      imageUrl={imageOf(photo)}
      isCurrent={photo.id === currentId}
      onClick={() => onSelect(photo)}
      onDoubleClick={() => onOpen(photo)}
    />
  );
  return (
    <div className="grid">
      {sections.map((section) =>
        section.kind === "photo" ? (
          <div
            key={`photo-${section.photo.id}`}
            className="group"
            data-single=""
          >
            <p className="group-caption" aria-hidden="true" />
            {cell(section.photo)}
          </div>
        ) : (
          <div
            key={`group-${section.members[0]?.id}`}
            className="group"
            data-pick={section.pick?.kind}
          >
            <p
              className="group-caption"
              title={`${groupCaption(section.size, section.pick)}, ${plural(section.size, "frame")}`}
            >
              {groupCaption(section.size, section.pick)}
            </p>
            {section.members.map(cell)}
          </div>
        ),
      )}
    </div>
  );
}

export function GridCell({
  ref,
  photo,
  imageUrl,
  isCurrent,
  onClick,
  onDoubleClick,
}: {
  ref?: Ref<HTMLButtonElement>;
  photo: PhotoView;
  imageUrl: string;
  isCurrent: boolean;
  onClick?: () => void;
  onDoubleClick?: () => void;
}) {
  return (
    <button
      ref={ref}
      type="button"
      className="cell"
      aria-current={isCurrent || undefined}
      data-rating={photo.rating ?? "unrated"}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
    >
      <img src={imageUrl} alt={photo.name} loading="lazy" />
      <span className="name">
        <RatingIcon rating={photo.rating} />
        <span className="mono">{photo.name}</span>
      </span>
    </button>
  );
}
