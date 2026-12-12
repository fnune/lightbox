import type { PhotoDetails } from "../../shared/api.js";
import type { Report } from "./background-task.js";

export interface ReadDetails extends PhotoDetails {
  serial: string | null;
}

export interface DetailRecords {
  undetailed(): { id: number; path: string }[];
  saveDetails(photoId: number, details: ReadDetails): void;
}

export interface DetailsReader {
  read(paths: string[]): Promise<Map<string, ReadDetails>>;
}

export interface DetailsDependencies {
  records: DetailRecords;
  reader: DetailsReader;
  pause: () => Promise<void>;
}

const batch = 100;

export const noDetails: ReadDetails = {
  camera: null,
  serial: null,
  lens: null,
  aperture: null,
  exposureTime: null,
  iso: null,
  focalLength: null,
  latitude: null,
  longitude: null,
};

export async function readAllDetails(
  { records, reader, pause }: DetailsDependencies,
  report: Report,
): Promise<void> {
  const waiting = records.undetailed();
  for (let start = 0; start < waiting.length; start += batch) {
    report(start, waiting.length);
    await pause();
    const photos = waiting.slice(start, start + batch);
    const details = await reader.read(photos.map(({ path }) => path));
    for (const photo of photos) {
      records.saveDetails(photo.id, details.get(photo.path) ?? noDetails);
    }
  }
  report(waiting.length, waiting.length);
}
