import { describe, expect, it } from "vitest";
import type { PhotoDetails } from "../../shared/api.js";
import { noDetails, readAllDetails } from "./details.js";

describe("reading details", () => {
  it("reads every photo in batches and saves empty details for files exiftool skipped", async () => {
    const waiting = Array.from({ length: 150 }, (_, index) => ({
      id: index + 1,
      path: `/library/${index + 1}.jpg`,
    }));
    const saved = new Map<number, PhotoDetails>();
    const batches: number[] = [];
    await readAllDetails(
      {
        records: {
          undetailed: () => waiting,
          saveDetails: (id, details) => saved.set(id, details),
        },
        reader: {
          read: async (paths) => {
            batches.push(paths.length);
            return new Map(
              paths
                .filter((path) => path !== "/library/7.jpg")
                .map((path) => [path, { ...noDetails, iso: 160 }]),
            );
          },
        },
        pause: async () => {},
      },
      () => {},
    );
    expect(batches).toEqual([100, 50]);
    expect(saved.size).toBe(150);
    expect(saved.get(1)?.iso).toBe(160);
    expect(saved.get(7)).toEqual(noDetails);
  });
});
