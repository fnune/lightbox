import { useEffect, useMemo, useRef, useState } from "react";
import type { PhotoDetails, PhotoPlace, PhotoView } from "../shared/api";
import type { Coordinates } from "../shared/coordinates";
import { histogram } from "../shared/exposure";
import { fetchDetails } from "./api";
import { compareInGroup, pickOf, ratingLabel } from "./culling";
import { LocationSetter, PlaceMap, RemoveSetLocation } from "./location-picker";
import { EditIcon, Issue, RatingIcon } from "./marks";
import { Shortcut } from "./shortcut";
import {
  aperture,
  editLabel,
  modelName,
  percent,
  rankLabel,
  shutter,
} from "./wording";

const sampleSide = 640;

export function usePixels(url: string | null): ImageData | null {
  const [pixels, setPixels] = useState<ImageData | null>(null);
  useEffect(() => {
    setPixels(null);
    if (url === null) return;
    let isCurrent = true;
    const image = new Image();
    image.onload = () => {
      if (!isCurrent) return;
      const scale = Math.min(
        1,
        sampleSide / Math.max(image.width, image.height),
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      if (!context) return;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      setPixels(context.getImageData(0, 0, canvas.width, canvas.height));
    };
    image.src = url;
    return () => {
      isCurrent = false;
    };
  }, [url]);
  return pixels;
}

interface DockProps {
  photo: PhotoView;
  members: PhotoView[];
  photos: PhotoView[];
  selection: number[];
  onSetLocation: (photoIds: number[], place: Coordinates | null) => void;
  pixels: ImageData | null;
  showsRaw: boolean;
  showsClipping: boolean;
  onShowRaw: (showsRaw: boolean) => void;
  onShowClipping: (showsClipping: boolean) => void;
}

export function Dock({
  photo,
  members,
  photos,
  selection,
  onSetLocation,
  pixels,
  showsRaw,
  showsClipping,
  onShowRaw,
  onShowClipping,
}: DockProps) {
  const details = useDetails(photo);
  const place = shownPlace(photo, details);
  const chosen =
    selection.length > 0
      ? photos.filter(({ id }) => selection.includes(id))
      : [photo];
  const missing = chosen.filter(
    (each) => each.place === null && each.details !== null,
  );

  return (
    <aside className="dock" aria-label="Photo info">
      <HistogramChart pixels={pixels} />
      {details && <Settings details={details} />}
      {photo.kind === "jpeg" && (
        <fieldset className="segmented" aria-label="File shown">
          <button
            type="button"
            aria-pressed={!showsRaw}
            onClick={() => onShowRaw(false)}
          >
            JPEG
          </button>
          <button
            type="button"
            aria-pressed={showsRaw}
            disabled={!photo.hasRaw}
            onClick={() => onShowRaw(true)}
          >
            RAW
            <Shortcut action="raw" />
          </button>
        </fieldset>
      )}
      <button
        type="button"
        aria-pressed={showsClipping}
        onClick={() => onShowClipping(!showsClipping)}
      >
        Clipping
        <Shortcut action="clipping" />
      </button>

      {missing.length > 0 && (
        <LocationSetter
          photos={photos}
          missing={missing}
          onUse={onSetLocation}
        />
      )}

      <section className="dock-section">
        <h3>Photo</h3>
        <dl className="facts">
          <dt>Name</dt>
          <dd className="mono">{photo.name}</dd>
          <dt>Taken</dt>
          <dd>{photo.takenAt ? formatTime(photo.takenAt) : "Unknown"}</dd>
          <dt>Rating</dt>
          <dd className="rating-value">
            <RatingIcon rating={photo.rating} />
            {ratingLabel(photo.rating)}
          </dd>
          <dt>Edit</dt>
          <dd>
            <EditState photo={photo} />
          </dd>
          {details?.camera && (
            <>
              <dt>Camera</dt>
              <dd>{details.camera}</dd>
            </>
          )}
          {details?.lens && (
            <>
              <dt>Lens</dt>
              <dd>{details.lens}</dd>
            </>
          )}
        </dl>
      </section>

      <section className="dock-section">
        <h3>Measurements</h3>
        <Measures photo={photo} members={members} />
      </section>
      {place && (
        <Location
          place={place}
          onRemove={() => onSetLocation([photo.id], null)}
        />
      )}
    </aside>
  );
}

function useDetails(photo: PhotoView): PhotoDetails | null {
  const [read, setRead] = useState<{
    photoId: number;
    details: PhotoDetails;
  } | null>(null);
  const isStored = photo.details !== null;
  useEffect(() => {
    if (isStored) return;
    let isCurrent = true;
    fetchDetails(photo.id)
      .then((details) => isCurrent && setRead({ photoId: photo.id, details }))
      .catch(() => {});
    return () => {
      isCurrent = false;
    };
  }, [photo.id, isStored]);
  return photo.details ?? (read?.photoId === photo.id ? read.details : null);
}

function Settings({ details }: { details: PhotoDetails }) {
  const values = [
    details.aperture === null ? null : aperture(details.aperture),
    details.exposureTime === null ? null : shutter(details.exposureTime),
    details.iso === null ? null : `ISO ${details.iso}`,
    details.focalLength === null
      ? null
      : `${Math.round(details.focalLength)} mm`,
  ].filter((value) => value !== null);
  if (values.length === 0) return null;
  return (
    <p className="settings">
      {values.map((value) => (
        <span key={value}>{value}</span>
      ))}
    </p>
  );
}

function shownPlace(
  photo: PhotoView,
  details: PhotoDetails | null,
): PhotoPlace | null {
  if (photo.place) return photo.place;
  if (details?.latitude == null || details.longitude == null) return null;
  return {
    latitude: details.latitude,
    longitude: details.longitude,
    isSet: false,
  };
}

function Location({
  place,
  onRemove,
}: {
  place: PhotoPlace;
  onRemove: () => void;
}) {
  return (
    <section className="dock-section" aria-label="Photo location">
      <h3>Location</h3>
      <PlaceMap place={place} zoom={11} />
      <RemoveSetLocation place={place} onRemove={onRemove} />
    </section>
  );
}

function HistogramChart({ pixels }: { pixels: ImageData | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const counts = useMemo(
    () => (pixels ? histogram(pixels.data, 4) : null),
    [pixels],
  );

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context || !canvas.current) return;
    const { width, height } = canvas.current;
    context.clearRect(0, 0, width, height);
    if (!counts) return;
    const channels = [
      [counts.red, "rgb(230 80 80 / 60%)"],
      [counts.green, "rgb(80 200 110 / 60%)"],
      [counts.blue, "rgb(90 140 255 / 60%)"],
    ] as const;
    const peak = Math.max(
      ...channels.flatMap(([values]) => [...values.subarray(1, 255)]),
      1,
    );
    context.globalCompositeOperation = "lighter";
    for (const [values, colour] of channels) {
      context.fillStyle = colour;
      context.beginPath();
      context.moveTo(0, height);
      values.forEach((value, index) => {
        const x = (index / 255) * width;
        context.lineTo(x, height - Math.min(1, value / peak) * height);
      });
      context.lineTo(width, height);
      context.fill();
    }
    context.globalCompositeOperation = "source-over";
  }, [counts]);

  return (
    <figure className="histogram">
      <canvas ref={canvas} width={256} height={96} />
      <figcaption>
        {counts ? (
          <>
            <span data-clipped={counts.shadowsClipped > 0.005 || undefined}>
              {percent(counts.shadowsClipped)} black
            </span>
            <span data-clipped={counts.highlightsClipped > 0.005 || undefined}>
              {percent(counts.highlightsClipped)} blown
            </span>
          </>
        ) : (
          <span>{"\u00a0"}</span>
        )}
      </figcaption>
    </figure>
  );
}

function formatTime(takenAt: string): string {
  return new Date(takenAt).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function EditState({ photo }: { photo: PhotoView }) {
  if (photo.kind === "video")
    return <span className="quiet">Videos cannot be edited</span>;
  if (photo.kind !== "jpeg") return <span className="quiet">Needs a JPEG</span>;
  const label = editLabel(photo.editSource);
  if (!label) return <span className="quiet">None</span>;
  const isOff = photo.editSource === "original";
  return (
    <span className={isOff ? "edit-state quiet" : "edit-state"}>
      <EditIcon />
      {label}
    </span>
  );
}

export function Measures({
  photo,
  members,
}: {
  photo: PhotoView;
  members: PhotoView[];
}) {
  const comparison = compareInGroup(photo, members);
  if (comparison === null) {
    return <p className="measures-pending">Not measured yet</p>;
  }
  const pick = pickOf(members);
  const onFaces = photo.measurement?.region === "faces";
  return (
    <dl className="facts">
      {comparison.size > 1 && (
        <>
          <dt>Group</dt>
          <dd>
            {comparison.position} of {comparison.size}
          </dd>
          <dt>{pick?.kind === "model" ? "AI pick" : "Auto-pick"}</dt>
          <dd
            title={
              pick?.kind === "model" && pick.model
                ? `${pick.reason}, from ${modelName(pick.model)}`
                : pick?.reason
            }
          >
            {pick === null ? (
              "None yet"
            ) : pick.photo.id === photo.id ? (
              "This photo"
            ) : (
              <span className="mono">{pick.photo.name}</span>
            )}
            {pick?.kind === "unsure" && (
              <span className="quiet">, hard to tell apart</span>
            )}
          </dd>
        </>
      )}
      {(comparison.sharpnessRank !== null || comparison.softFace) && (
        <>
          <dt>Sharpness</dt>
          <dd title={onFaces ? "Measured on faces" : undefined}>
            {comparison.sharpnessRank !== null &&
              rankLabel(comparison.sharpnessRank, comparison.size)}
            {comparison.sharpnessRank !== null && comparison.softFace && ", "}
            {comparison.softFace && <Issue kind="soft">Soft face</Issue>}
          </dd>
        </>
      )}
      <dt>Shake</dt>
      <dd>
        {comparison.shaken ? <Issue kind="shake">Camera shake</Issue> : "None"}
      </dd>
      {comparison.noise !== null && (
        <>
          <dt>Noise</dt>
          <dd>
            {comparison.noise < 1.2
              ? "Typical"
              : `${comparison.noise.toFixed(1)}× typical`}
          </dd>
        </>
      )}
      <dt>Faces</dt>
      <dd>{comparison.faces}</dd>
      <dt>Blown</dt>
      <dd>
        {comparison.blown > 0.02 ? (
          <Issue kind="blown">{percent(comparison.blown)}</Issue>
        ) : (
          percent(comparison.blown)
        )}
      </dd>
      <dt>Black</dt>
      <dd>
        {comparison.black > 0.02 ? (
          <Issue kind="black">{percent(comparison.black)}</Issue>
        ) : (
          percent(comparison.black)
        )}
      </dd>
    </dl>
  );
}
