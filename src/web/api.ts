import type {
  EditRequest,
  LibrariesView,
  LibraryStatus,
  OpenLibraryRequest,
  PhotoDetails,
  PhotoEdit,
  PhotoView,
  Profile,
  Rating,
  RatingsRequest,
  SecretService,
} from "../shared/api";
import type { KeyBindings } from "../shared/keys";

export async function fetchLibraries(): Promise<LibrariesView> {
  return (await send("api/libraries")).json();
}

export async function openLibrary(request: OpenLibraryRequest): Promise<void> {
  await send("api/libraries/open", "POST", request);
}

export async function pickFolder(start: string | null): Promise<string | null> {
  const { folder } = await (
    await send("api/folders/pick", "POST", { start })
  ).json();
  return folder;
}

export async function saveProfile(profile: Profile): Promise<void> {
  await send("api/profiles", "PUT", profile);
}

export async function saveSecret(
  profile: string,
  service: SecretService,
  secret: string | null,
): Promise<void> {
  const url = `api/profiles/${encodeURIComponent(profile)}/secrets/${service}`;
  if (secret === null) await send(url, "DELETE");
  else await send(url, "PUT", { secret });
}

export async function deleteProfile(name: string): Promise<void> {
  await send(`api/profiles/${encodeURIComponent(name)}`, "DELETE");
}

export async function saveKeys(keys: KeyBindings): Promise<void> {
  await send("api/keys", "PUT", keys);
}

export async function fetchDetails(photoId: number): Promise<PhotoDetails> {
  return (await send(`api/photos/${photoId}/details`)).json();
}

export function rawUrl(photo: PhotoView): string {
  return `api/photos/${photo.id}/raw`;
}

export async function fetchPhotos(): Promise<PhotoView[]> {
  return (await send("api/photos")).json();
}

export async function fetchStatus(): Promise<LibraryStatus> {
  return (await send("api/status")).json();
}

export async function saveRating(
  photoId: number,
  rating: Rating | null,
): Promise<void> {
  await send(`api/photos/${photoId}/rating`, "PUT", { rating });
}

export async function saveRatings(request: RatingsRequest): Promise<void> {
  await send("api/ratings", "PUT", request);
}

export interface Reverted {
  label: string;
  photoIds: number[];
}

export async function revert(
  direction: "undo" | "redo",
): Promise<Reverted | null> {
  const response = await send(`api/${direction}`, "POST");
  return response.status === 204 ? null : response.json();
}

export async function fetchEdit(photoId: number): Promise<PhotoEdit> {
  return (await send(`api/photos/${photoId}/edit`)).json();
}

export async function saveEdit(
  photoId: number,
  request: EditRequest,
): Promise<PhotoEdit> {
  return (await send(`api/photos/${photoId}/edit`, "PUT", request)).json();
}

export async function startImport(card: string): Promise<void> {
  await send("api/import", "POST", { card });
}

export async function openCard(card: string): Promise<void> {
  await send("api/cards/open", "POST", { card });
}

export async function startPublishing(): Promise<void> {
  await send("api/publish", "POST");
}

export async function startAsking(confirmed: number | null): Promise<void> {
  await send("api/close-calls/ask", "POST", { confirmed });
}

export async function startRefining(): Promise<void> {
  await send("api/refine", "POST");
}

export function originalUrl(photo: PhotoView): string {
  return `api/photos/${photo.id}/original`;
}

export function editedUrl(photo: PhotoView): string {
  return `api/photos/${photo.id}/edited?version=${photo.editVersion}`;
}

async function send(
  url: string,
  method = "GET",
  body?: unknown,
): Promise<Response> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? null : JSON.stringify(body),
  }).catch(() => {
    throw new Error("Lightbox is not running. Start it again to go on.");
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw new Error(problem?.error ?? `Lightbox answered ${response.status}`);
  }
  return response;
}
