import type {
  Copies,
  EditChat,
  EditChatAnswer,
  EditRequest,
  EditsRequest,
  LibrariesView,
  LibrarySettingsRequest,
  LibraryStatus,
  LocationsRequest,
  LogView,
  OneOffExportRequest,
  OpenLibraryRequest,
  PhotoDetails,
  PhotoEdit,
  PhotoView,
  Preset,
  Provider,
  Rating,
  RatingsRequest,
} from "../shared/api";
import type { Edit } from "../shared/edit";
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

export async function saveLibrarySettings(
  request: LibrarySettingsRequest,
): Promise<void> {
  await send("api/libraries/settings", "PUT", request);
}

export async function saveCopies(copies: Copies): Promise<void> {
  await send("api/copies", "PUT", copies);
}

export async function saveModel(model: Provider): Promise<void> {
  await send("api/model", "PUT", model);
}

export async function deleteModel(): Promise<void> {
  await send("api/model", "DELETE");
}

export async function saveModelKey(secret: string | null): Promise<void> {
  if (secret === null) await send("api/model/key", "DELETE");
  else await send("api/model/key", "PUT", { secret });
}

export async function saveKeys(keys: KeyBindings): Promise<void> {
  await send("api/keys", "PUT", keys);
}

export async function fetchDetails(photoId: number): Promise<PhotoDetails> {
  return (await send(`api/photos/${photoId}/details`)).json();
}

export function videoUrl(photo: PhotoView): string {
  return `api/photos/${photo.id}/video`;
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

export async function saveLocations(request: LocationsRequest): Promise<void> {
  await send("api/locations", "PUT", request);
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

export async function discussEdit(
  photoId: number,
  chat: EditChat,
): Promise<EditChatAnswer> {
  return (
    await send(`api/photos/${photoId}/edit/discuss`, "POST", chat)
  ).json();
}

export async function fetchAutomaticEdit(photoId: number): Promise<Edit> {
  return (await send(`api/photos/${photoId}/automatic`)).json();
}

export async function saveEdits(request: EditsRequest): Promise<void> {
  await send("api/edits", "PUT", request);
}

export async function savePreset(preset: Preset): Promise<void> {
  await send("api/presets", "PUT", preset);
}

export async function deletePreset(name: string): Promise<void> {
  await send(`api/presets/${encodeURIComponent(name)}`, "DELETE");
}

export async function startImport(card: string): Promise<void> {
  await send("api/import", "POST", { card });
}

export async function openCard(card: string): Promise<void> {
  await send("api/cards/open", "POST", { card });
}

export async function startExporting(): Promise<void> {
  await send("api/export", "POST");
}

export async function startExportingOnce(
  request: OneOffExportRequest,
): Promise<void> {
  await send("api/export-once", "POST", request);
}

export async function openOneOffExport(): Promise<void> {
  await send("api/export-once/open", "POST");
}

export async function openExport(name: string): Promise<void> {
  await send(`api/exports/${encodeURIComponent(name)}/open`, "POST");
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

export function thumbnailUrl(photo: PhotoView): string {
  return `${editedUrl(photo)}&size=thumbnail`;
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
    throw new Error("Lightbox stopped. Open it again to carry on.");
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw new Error(
      problem?.error ?? `Something went wrong (${response.status}). Try again.`,
    );
  }
  return response;
}

export async function fetchLog(): Promise<LogView> {
  return (await send("api/log")).json();
}

export async function openLog(): Promise<void> {
  await send("api/log/open", "POST");
}
