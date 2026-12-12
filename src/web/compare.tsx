import { type CSSProperties, useState } from "react";
import type { PhotoView } from "../shared/api";
import type { Face } from "../shared/measurements";
import { editedUrl } from "./api";
import { compareInGroup, pickOf } from "./culling";
import { aspectOf } from "./grid";
import { Issue, RatingIcon } from "./marks";
import { groupCaption, percent, pickLabel, plural } from "./wording";

export function Compare({
  members,
  currentId,
  onSelect,
  imageOf = editedUrl,
  isShown = () => true,
}: {
  members: PhotoView[];
  currentId: number;
  onSelect: (photo: PhotoView) => void;
  imageOf?: (photo: PhotoView) => string;
  isShown?: (photo: PhotoView) => boolean;
}) {
  const pick = pickOf(members);
  const hidden = members.filter((photo) => !isShown(photo)).length;
  return (
    <div className="compare">
      <p className="compare-caption">
        {groupCaption(members.length, pick)}
        <span className="quiet">
          , {plural(members.length, "frame")}
          {hidden > 0 && `, ${hidden} hidden by the filter`}
        </span>
      </p>
      <div className="candidates">
        {members.map((photo) => {
          const comparison = compareInGroup(photo, members);
          const face = largestFace(photo.measurement?.faces ?? []);
          const aspect = aspectOf(photo);
          return (
            <button
              key={photo.id}
              type="button"
              className="candidate"
              aria-current={photo.id === currentId || undefined}
              data-rating={photo.rating ?? "unrated"}
              data-hidden={!isShown(photo) || undefined}
              style={{ "--aspect": aspect } as CSSProperties}
              onClick={() => onSelect(photo)}
            >
              <span className="candidate-photo">
                <img src={imageOf(photo)} alt={photo.name} />
                {face && <FaceCrop url={imageOf(photo)} face={face} />}
              </span>
              <span className="measures candidate-measures">
                <span className="candidate-name">
                  <RatingIcon rating={photo.rating} />
                  <span className="mono">{photo.name}</span>
                  {pick?.photo.id === photo.id && (
                    <span className="tags">
                      <span className="pick-tag">{pickLabel(pick.kind)}</span>
                    </span>
                  )}
                </span>
                {comparison?.softFace && !comparison.shaken && (
                  <Issue kind="soft" title="Soft face">
                    Soft face
                  </Issue>
                )}
                {comparison?.shaken && (
                  <Issue kind="shake" title="Shaken">
                    Shaken
                  </Issue>
                )}
                {comparison && comparison.blown > 0.02 && (
                  <Issue
                    kind="blown"
                    title={`${percent(comparison.blown)} blown`}
                  >
                    {percent(comparison.blown)} blown
                  </Issue>
                )}
                {comparison && comparison.black > 0.02 && (
                  <Issue
                    kind="black"
                    title={`${percent(comparison.black)} black`}
                  >
                    {percent(comparison.black)} black
                  </Issue>
                )}
              </span>
            </button>
          );
        })}
      </div>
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
  const measure = (image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalWidth > 0) {
      setAspect(image.naturalWidth / image.naturalHeight);
    }
  };
  return (
    <span className="face" aria-hidden="true">
      <img
        ref={measure}
        src={url}
        alt=""
        hidden={aspect === null}
        style={aspect === null ? undefined : faceCropStyle(face, aspect)}
        onLoad={(event) => measure(event.currentTarget)}
      />
    </span>
  );
}
