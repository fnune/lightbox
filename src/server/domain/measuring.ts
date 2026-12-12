import type { Measurement } from "../../shared/measurements.js";
import type { Report } from "./background-task.js";

export interface PhotoToMeasure {
  id: number;
  name: string;
  jpegPath: string;
}

export interface MeasurementRecords {
  unmeasured(): PhotoToMeasure[];
  saveMeasurement(photoId: number, measurement: Measurement): void;
}

export interface Measurer {
  measure(jpegPath: string): Promise<Measurement>;
}

export interface MeasuringDependencies {
  records: MeasurementRecords;
  measurer: Measurer;
  pause: () => Promise<void>;
}

export async function measureAll(
  { records, measurer, pause }: MeasuringDependencies,
  report: Report,
): Promise<void> {
  const waiting = records.unmeasured();
  const failures: string[] = [];
  for (const [index, photo] of waiting.entries()) {
    report(index, waiting.length);
    try {
      records.saveMeasurement(photo.id, await measurer.measure(photo.jpegPath));
    } catch (error) {
      failures.push(
        `${photo.name}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    await pause();
  }
  report(waiting.length, waiting.length);
  if (failures.length > 0) {
    throw new Error(
      `${failures.length} of ${waiting.length} photos could not be measured. ${failures[0]}`,
    );
  }
}
