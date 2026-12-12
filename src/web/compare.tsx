import { useState } from "react";
import type { PhotoView } from "../shared/api";
import type { Face } from "../shared/measurements";
import { editedUrl } from "./api";
import { compareInGroup, ratingLabel } from "./culling";
import { percent } from "./wording";

export function Compare({
  members,
  currentId,
  onSelect,
  imageOf = editedUrl,
}: {
  members: PhotoView[];
  currentId: number;
  onSelect: (photo: PhotoView) => void;
  imageOf?: (photo: PhotoView) => string;
}) {
  return (
    <div
      className="compare"
      style={
        { "--columns": Math.min(members.length, 4) } as React.CSSProperties
      }
    >
      {members.map((photo) => {
        const comparison = compareInGroup(photo, members);
        const face = largestFace(photo.measurement?.faces ?? []);
        return (
          <button
            key={photo.id}
            type="button"
            className="candidate"
            aria-current={photo.id === currentId || undefined}
            data-rating={photo.rating ?? "unrated"}
            onClick={() => onSelect(photo)}
          >
            <img src={imageOf(photo)} alt={photo.name} />
            {face && <FaceCrop url={imageOf(photo)} face={face} />}
            <span className="candidate-name">
              {photo.name} · {ratingLabel(photo.rating)}
            </span>
            {photo.suggested && (
              <span
                className="suggested"
                data-close={photo.suggested.closeCall || undefined}
              >
                Suggested: {photo.suggested.reason}
                {photo.suggested.closeCall && ", close call"}
              </span>
            )}
            {photo.modelSuggested && (
              <span className="suggested">
                {photo.modelSuggested.model}: {photo.modelSuggested.reason}
              </span>
            )}
            {comparison && (
              <span className="measures">
                {comparison.sharpness !== null && (
                  <span>Sharpness {percent(comparison.sharpness)}</span>
                )}
                {comparison.shaken && <span data-warn="">Shaken</span>}
                {comparison.blown > 0.02 && (
                  <span data-warn="">{percent(comparison.blown)} blown</span>
                )}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function largestFace(faces: Face[]): Face | undefined {
  return [...faces].sort((a, b) => b.width * b.height - a.width * a.height)[0];
}

export function faceCropStyle(
  face: Face,
  aspect: number,
): { width: string; left: string; top: string } {
  const margin = 1.6;
  const side = Math.max(face.width, face.height / aspect) * margin;
  const within = (centre: number, extent: number) =>
    Math.min(Math.max(centre, side / 2), Math.max(side / 2, extent - side / 2));
  const centreX = within(face.left + face.width / 2, 1);
  const centreY = within((face.top + face.height / 2) / aspect, 1 / aspect);
  return {
    width: `${100 / side}%`,
    left: `${(-(centreX - side / 2) / side) * 100}%`,
    top: `${(-(centreY - side / 2) / side) * 100}%`,
  };
}

function FaceCrop({ url, face }: { url: string; face: Face }) {
  const [aspect, setAspect] = useState<number | null>(null);
  return (
    <span className="face" aria-hidden="true">
      <img
        src={url}
        alt=""
        hidden={aspect === null}
        style={aspect === null ? undefined : faceCropStyle(face, aspect)}
        onLoad={(event) =>
          setAspect(
            event.currentTarget.naturalWidth /
              event.currentTarget.naturalHeight,
          )
        }
      />
    </span>
  );
}
