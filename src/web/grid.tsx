import { type Ref, useEffect, useRef } from "react";
import type { PhotoView } from "../shared/api";
import { editedUrl } from "./api";

export function Grid({
  photos,
  currentId,
  onOpen,
  onSelect,
}: {
  photos: PhotoView[];
  currentId: number | null;
  onOpen: (photo: PhotoView) => void;
  onSelect: (photo: PhotoView) => void;
}) {
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest" });
  }, [currentId]);

  if (photos.length === 0) return <p className="empty">Nothing here.</p>;
  return (
    <div className="grid">
      {photos.map((photo, index) => (
        <GridCell
          key={photo.id}
          ref={photo.id === currentId ? selected : undefined}
          photo={photo}
          imageUrl={editedUrl(photo)}
          isCurrent={photo.id === currentId}
          startsGroup={photos[index - 1]?.group !== photo.group}
          onClick={() => onSelect(photo)}
          onDoubleClick={() => onOpen(photo)}
        />
      ))}
    </div>
  );
}

export function GridCell({
  ref,
  photo,
  imageUrl,
  isCurrent,
  startsGroup,
  onClick,
  onDoubleClick,
}: {
  ref?: Ref<HTMLButtonElement>;
  photo: PhotoView;
  imageUrl: string;
  isCurrent: boolean;
  startsGroup: boolean;
  onClick?: () => void;
  onDoubleClick?: () => void;
}) {
  return (
    <button
      ref={ref}
      type="button"
      className="cell"
      data-group-start={startsGroup || undefined}
      aria-current={isCurrent || undefined}
      data-rating={photo.rating ?? "unrated"}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
    >
      <img src={imageUrl} alt={photo.name} loading="lazy" />
      <span>{photo.name}</span>
      {photo.suggested && (
        <span
          className="suggested"
          data-close={photo.suggested.closeCall || undefined}
        >
          {photo.suggested.closeCall ? "Suggested, close" : "Suggested"}
        </span>
      )}
      {photo.modelSuggested && (
        <span className="suggested" title={photo.modelSuggested.reason}>
          {photo.modelSuggested.model}: {photo.modelSuggested.reason}
        </span>
      )}
    </button>
  );
}
