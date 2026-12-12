import { type Ref, useEffect, useRef } from "react";
import type { PhotoView } from "../shared/api";
import { editedUrl } from "./api";
import type { GroupMark } from "./culling";
import { GreatStar, GroupChip } from "./marks";

export function Grid({
  photos,
  marks,
  currentId,
  onOpen,
  onSelect,
}: {
  photos: PhotoView[];
  marks: Map<number, GroupMark>;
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
      {photos.map((photo) => (
        <GridCell
          key={photo.id}
          ref={photo.id === currentId ? selected : undefined}
          photo={photo}
          imageUrl={editedUrl(photo)}
          isCurrent={photo.id === currentId}
          mark={marks.get(photo.id) ?? null}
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
  mark,
  onClick,
  onDoubleClick,
}: {
  ref?: Ref<HTMLButtonElement>;
  photo: PhotoView;
  imageUrl: string;
  isCurrent: boolean;
  mark: GroupMark | null;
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
      <span className="name">{photo.name}</span>
      {mark && <GroupChip mark={mark} />}
      {photo.rating === "great" && <GreatStar />}
    </button>
  );
}
