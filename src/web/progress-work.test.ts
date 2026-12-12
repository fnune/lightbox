import { describe, expect, it } from "vitest";
import { currentWork, workCaption } from "./progress";

const idle = { isRunning: false, done: 0, total: 0 };
const quiet = {
  activeImport: null,
  reading: idle,
  measuring: idle,
  exporting: null,
  exportingOnce: null,
};

describe("current work", () => {
  it("shows nothing while nothing runs", () => {
    expect(currentWork(quiet)).toBeNull();
    expect(currentWork(null)).toBeNull();
  });

  it("puts the import first, since the rest waits for it", () => {
    const work = currentWork({
      ...quiet,
      activeImport: { phase: "copying", filesDone: 40, filesTotal: 233 },
      measuring: { isRunning: true, done: 3, total: 10 },
    });
    expect(work).toEqual({ label: "Importing", done: 40, total: 233 });
  });

  it("shows measuring once the import is done", () => {
    const work = currentWork({
      ...quiet,
      activeImport: { phase: "done", filesDone: 233, filesTotal: 233 },
      measuring: { isRunning: true, done: 80, total: 233 },
    });
    expect(work && workCaption(work)).toBe("Measuring 80 of 233");
  });

  it("names a step without a count when it has none yet", () => {
    const work = currentWork({
      ...quiet,
      activeImport: { phase: "checking", filesDone: 0, filesTotal: 0 },
    });
    expect(work && workCaption(work)).toBe("Reading the card");
  });
});
