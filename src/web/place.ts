import { ratingSchema } from "../shared/api";
import type { RatingFilter } from "./culling";
import { type Facets, facetsFrom, isFiltered } from "./facets";
import type { View } from "./views";

export interface Place {
  view: View;
  filter: RatingFilter;
  facets: Facets;
  photo: number | null;
}

const views: View[] = ["grid", "compare", "loupe"];
const filters: RatingFilter[] = ["unrated", "all", ...ratingSchema.options];

export const startingPlace: Place = {
  view: "loupe",
  filter: "unrated",
  facets: {},
  photo: null,
};

export function placeFrom(search: string): Place {
  const parameters = new URLSearchParams(search);
  const view = views.find((option) => option === parameters.get("view"));
  const filter = filters.find((option) => option === parameters.get("filter"));
  const photo = Number(parameters.get("photo"));
  return {
    view: view ?? startingPlace.view,
    filter: filter ?? startingPlace.filter,
    facets: facetsFrom(parameters.get("where")),
    photo: Number.isInteger(photo) && photo > 0 ? photo : null,
  };
}

export function searchOf(place: Place): string {
  const parameters = new URLSearchParams({
    view: place.view,
    filter: place.filter,
  });
  if (isFiltered(place.facets)) {
    parameters.set("where", JSON.stringify(place.facets));
  }
  if (place.photo !== null) parameters.set("photo", String(place.photo));
  return `?${parameters}`;
}
