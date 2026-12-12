import { ratingSchema } from "../shared/api";
import type { Filter } from "./culling";
import type { View } from "./views";

export interface Place {
  view: View;
  filter: Filter;
  photo: number | null;
}

const views: View[] = ["grid", "compare", "loupe"];
const filters: Filter[] = ["unrated", "all", ...ratingSchema.options];

export const startingPlace: Place = {
  view: "loupe",
  filter: "unrated",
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
    photo: Number.isInteger(photo) && photo > 0 ? photo : null,
  };
}

export function searchOf(place: Place): string {
  const parameters = new URLSearchParams({
    view: place.view,
    filter: place.filter,
  });
  if (place.photo !== null) parameters.set("photo", String(place.photo));
  return `?${parameters}`;
}
