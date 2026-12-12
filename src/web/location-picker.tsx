import { useContext, useEffect, useMemo, useState } from "react";
import type { PhotoPlace, PhotoView } from "../shared/api";
import { type Coordinates, readCoordinates } from "../shared/coordinates";
import { actionFor, chordOf } from "../shared/keys";
import {
  type LocationGroup,
  locationGroups,
  type Timed,
} from "../shared/location-suggestions";
import { thumbnailUrl } from "./api";
import { tilesAround } from "./map-tiles";
import { KeysContext, Shortcut } from "./shortcut";
import { gapLabel, groupSpanLabel, plural } from "./wording";

export function coordinatesLabel({ latitude, longitude }: Coordinates): string {
  return `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
}

export function PlaceMap({
  place,
  zoom,
  height,
  caption = true,
}: {
  place: Coordinates;
  zoom: number;
  height?: number;
  caption?: boolean;
}) {
  const { latitude, longitude } = place;
  const tiles = tilesAround(latitude, longitude, zoom, { x: 256, y: 128 });
  const link = `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=${zoom}/${latitude}/${longitude}`;
  return (
    <figure className="map">
      {navigator.onLine && (
        <a
          className="map-tiles"
          href={link}
          target="_blank"
          rel="noreferrer"
          style={height ? { height } : undefined}
        >
          {tiles.map((tile) => (
            <img
              key={tile.url}
              src={tile.url}
              alt=""
              loading="lazy"
              style={{
                left: `calc(50% + ${tile.left}px)`,
                top: `calc(50% + ${tile.top}px)`,
              }}
            />
          ))}
          <span className="map-marker" />
        </a>
      )}
      {caption && (
        <figcaption>
          <span>{coordinatesLabel(place)}</span>
          <span>© OpenStreetMap</span>
        </figcaption>
      )}
    </figure>
  );
}

function timed(photo: PhotoView): Timed {
  return {
    id: photo.id,
    name: photo.name,
    takenAt: photo.takenAt,
    place: photo.place,
  };
}

interface LocationSetterProps {
  photos: PhotoView[];
  missing: PhotoView[];
  onUse: (photoIds: number[], place: Coordinates) => void;
}

export function LocationSetter({
  photos,
  missing,
  onUse,
}: LocationSetterProps) {
  const groups = useMemo(
    () => locationGroups(missing.map(timed), photos.map(timed)),
    [missing, photos],
  );
  const days = new Set(
    groups.flatMap(({ firstTakenAt, lastTakenAt }) =>
      [firstTakenAt, lastTakenAt].flatMap((at) =>
        at ? [at.slice(0, 10)] : [],
      ),
    ),
  );
  const byId = new Map(photos.map((photo) => [photo.id, photo]));

  return (
    <section className="dock-section" aria-label="Set a location">
      <header className="location-count">
        <h3>Location</h3>
        <p>{plural(missing.length, "photo")} without a location</p>
      </header>
      {groups.map((group) => (
        <LocationGroupCard
          key={group.photoIds[0]}
          group={group}
          first={byId.get(group.photoIds[0] ?? -1) ?? null}
          source={
            group.suggestion
              ? (byId.get(group.suggestion.sourceId) ?? null)
              : null
          }
          showsDay={days.size > 1}
          isOnly={groups.length === 1}
          onUse={(place) => onUse(group.photoIds, place)}
        />
      ))}
    </section>
  );
}

function LocationGroupCard({
  group,
  first,
  source,
  showsDay,
  isOnly,
  onUse,
}: {
  group: LocationGroup;
  first: PhotoView | null;
  source: PhotoView | null;
  showsDay: boolean;
  isOnly: boolean;
  onUse: (place: Coordinates) => void;
}) {
  const keys = useContext(KeysContext);
  const [text, setText] = useState("");
  const [pastes, setPastes] = useState(group.suggestion === null);
  const pasted = readCoordinates(text);
  const { suggestion } = group;
  const count = group.photoIds.length;
  const candidate =
    pasted.kind === "place" ? pasted : pastes ? null : suggestion;

  const use = (place: Coordinates) => {
    onUse(place);
    setText("");
  };

  useEffect(() => {
    if (!isOnly || candidate === null) return;
    const onKey = (event: KeyboardEvent) => {
      const chord = chordOf(event);
      if (chord === null || actionFor(keys, chord) !== "usePlace") return;
      event.preventDefault();
      if (!event.repeat) use(candidate);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="location-group">
      <div className="location-group-head">
        {first && (
          <img
            className="location-group-first"
            src={thumbnailUrl(first)}
            alt=""
          />
        )}
        <span>
          {groupSpanLabel(
            count,
            group.firstTakenAt,
            group.lastTakenAt,
            showsDay,
          )}
        </span>
      </div>
      {suggestion === null && (
        <p className="quiet location-hint">
          No photo with a location was taken within two hours of these.
        </p>
      )}
      {suggestion && pasted.kind !== "place" && (
        <PlaceCard
          place={suggestion}
          thumbnail={source ? thumbnailUrl(source) : null}
          title={`Same place as ${suggestion.sourceName}`}
          detail={gapLabel(suggestion.gap, count)}
          showsKey={isOnly && candidate === suggestion}
          onUse={() => use(suggestion)}
        />
      )}
      {pastes ? (
        <div className="location-paste">
          <input
            type="text"
            aria-label="Map link or coordinates"
            placeholder="Paste a map link or coordinates"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && pasted.kind === "place") {
                event.preventDefault();
                use(pasted);
              }
            }}
          />
          {pasted.kind === "nothing" && text.trim() === "" && (
            <p className="quiet location-hint">
              A Google Maps or OpenStreetMap link, or 40.4168, -3.7038.
            </p>
          )}
          {pasted.kind === "nothing" && text.trim() !== "" && (
            <p className="quiet location-hint" role="status">
              Lightbox could not read a place from that.
            </p>
          )}
          {pasted.kind === "short link" && (
            <p className="quiet location-hint" role="status">
              Short links cannot be read. Open it and copy the address from the
              browser.
            </p>
          )}
        </div>
      ) : (
        <button
          type="button"
          className="location-other"
          onClick={() => setPastes(true)}
        >
          Paste another place
        </button>
      )}
      {pasted.kind === "place" && (
        <PlaceCard
          place={pasted}
          thumbnail={null}
          title={coordinatesLabel(pasted)}
          detail={null}
          showsKey={isOnly}
          onUse={() => use(pasted)}
        />
      )}
    </div>
  );
}

function PlaceCard({
  place,
  thumbnail,
  title,
  detail,
  showsKey,
  onUse,
}: {
  place: Coordinates;
  thumbnail: string | null;
  title: string;
  detail: string | null;
  showsKey: boolean;
  onUse: () => void;
}) {
  return (
    <div className="place-card">
      <div className="place-card-pictures">
        <PlaceMap place={place} zoom={13} height={96} caption={false} />
        {thumbnail && (
          <img className="place-card-source" src={thumbnail} alt="" />
        )}
      </div>
      <div className="place-card-text">
        <strong>{title}</strong>
        {detail && <span className="quiet">{detail}</span>}
      </div>
      <button type="button" className="primary" onClick={onUse}>
        Use this place
        {showsKey && <Shortcut action="usePlace" />}
      </button>
    </div>
  );
}

export function RemoveSetLocation({
  place,
  onRemove,
}: {
  place: PhotoPlace;
  onRemove: () => void;
}) {
  if (!place.isSet) return null;
  return (
    <button type="button" className="location-remove" onClick={onRemove}>
      Remove the location I set
    </button>
  );
}
