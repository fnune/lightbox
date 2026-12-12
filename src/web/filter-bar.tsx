import type { PhotoView } from "../shared/api";
import {
  type FacetKey,
  type Facets,
  facetKeys,
  facets,
  isFiltered,
  toggled,
  valuesOf,
} from "./facets";

interface FilterBarProps {
  photos: PhotoView[];
  chosen: Facets;
  onChange: (chosen: Facets) => void;
}

export function FilterBar({ photos, chosen, onChange }: FilterBarProps) {
  const columns = facetKeys
    .filter(
      (key) =>
        valuesOf(key, photos, {}).length > 1 || chosen[key] !== undefined,
    )
    .map((key) => ({ key, values: valuesOf(key, photos, chosen) }));

  return (
    <section className="filter-bar" aria-label="Filters">
      {columns.map(({ key, values }) => (
        <FacetColumn
          key={key}
          facet={key}
          values={values}
          chosen={chosen[key] ?? []}
          onToggle={(value) => onChange(toggled(chosen, key, value))}
          onClear={() => {
            const { [key]: _, ...rest } = chosen;
            onChange(rest);
          }}
        />
      ))}
      {columns.length === 0 && (
        <p className="quiet">
          These photos share every camera, lens and setting, so there is nothing
          to filter by.
        </p>
      )}
      {isFiltered(chosen) && (
        <button
          type="button"
          className="filter-clear"
          onClick={() => onChange({})}
        >
          Clear filters
        </button>
      )}
    </section>
  );
}

function FacetColumn({
  facet,
  values,
  chosen,
  onToggle,
  onClear,
}: {
  facet: FacetKey;
  values: { value: string; count: number }[];
  chosen: string[];
  onToggle: (value: string) => void;
  onClear: () => void;
}) {
  return (
    <fieldset className="facet">
      <legend>
        {facets[facet].label}
        {chosen.length > 0 && (
          <button
            type="button"
            className="quiet facet-all"
            aria-label={`Show every ${facets[facet].label.toLowerCase()}`}
            onClick={onClear}
          >
            All
          </button>
        )}
      </legend>
      <ul>
        {values.map(({ value, count }) => (
          <li key={value}>
            <button
              type="button"
              className="facet-option"
              aria-pressed={chosen.includes(value)}
              onClick={(event) => {
                onToggle(value);
                event.currentTarget.blur();
              }}
            >
              <span className="facet-value">{value}</span>
              <span className="count">{count}</span>
            </button>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
