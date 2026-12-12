import { useState } from "react";
import type { PhotoView } from "../shared/api";
import {
  type FacetKey,
  type Facets,
  type FacetValue,
  facetKeys,
  facets,
  isFiltered,
  matchesFacets,
  toggled,
  valuesOf,
} from "./facets";
import { plural } from "./wording";

interface FilterBarProps {
  photos: PhotoView[];
  chosen: Facets;
  onChange: (chosen: Facets) => void;
}

const shownValues = 6;
const sharedFacets: FacetKey[] = [
  "camera",
  "lens",
  "focalLength",
  "aperture",
  "shutter",
  "iso",
];

export function FilterBar({ photos, chosen, onChange }: FilterBarProps) {
  const varied = facetKeys.filter(
    (key) => valuesOf(key, photos, {}).length > 1 || chosen[key] !== undefined,
  );
  const shared = sharedFacets
    .map((key) => valuesOf(key, photos, {}))
    .filter((values) => values.length === 1 && values[0]?.value !== "Unknown")
    .map((values) => values[0]?.value);
  const matching = photos.filter((photo) =>
    matchesFacets(photo, chosen),
  ).length;

  return (
    <section className="filter-bar" aria-label="Filters">
      <header>
        <span>
          {isFiltered(chosen)
            ? `Showing ${matching} of ${plural(photos.length, "photo")}. Values in one group add up, groups narrow each other.`
            : "Choose values to show only the photos that have them."}
        </span>
        {isFiltered(chosen) && (
          <button type="button" onClick={() => onChange({})}>
            Clear filters
          </button>
        )}
      </header>
      {varied.length > 0 && (
        <div className="facets">
          {varied.map((key) => (
            <FacetGroup
              key={key}
              facet={key}
              values={valuesOf(key, photos, chosen)}
              chosen={chosen[key] ?? []}
              onToggle={(value) => onChange(toggled(chosen, key, value))}
            />
          ))}
        </div>
      )}
      {shared.length > 0 && (
        <p className="quiet">Every photo here: {shared.join(" · ")}</p>
      )}
      {varied.length === 0 && shared.length === 0 && (
        <p className="quiet">Nothing to filter by yet.</p>
      )}
    </section>
  );
}

function FacetGroup({
  facet,
  values,
  chosen,
  onToggle,
}: {
  facet: FacetKey;
  values: FacetValue[];
  chosen: string[];
  onToggle: (value: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const shown =
    isOpen || values.length <= shownValues + 1
      ? values
      : values.filter(
          ({ value }, index) => index < shownValues || chosen.includes(value),
        );
  const hidden = values.length - shown.length;
  return (
    <fieldset className="facet" data-facet={facet}>
      <legend className="facet-label">{facets[facet].label}</legend>
      <span className="facet-values">
        {shown.map(({ value, count }) => (
          <button
            key={value}
            type="button"
            className="facet-option"
            aria-pressed={chosen.includes(value)}
            data-empty={count === 0 || undefined}
            onClick={(event) => {
              onToggle(value);
              event.currentTarget.blur();
            }}
          >
            {value}
            <span className="facet-count">{count}</span>
          </button>
        ))}
        {hidden > 0 && (
          <button
            type="button"
            className="facet-more"
            onClick={() => setIsOpen(true)}
          >
            {hidden} more
          </button>
        )}
        {isOpen && values.length > shownValues + 1 && (
          <button
            type="button"
            className="facet-more"
            onClick={() => setIsOpen(false)}
          >
            Fewer
          </button>
        )}
      </span>
    </fieldset>
  );
}
