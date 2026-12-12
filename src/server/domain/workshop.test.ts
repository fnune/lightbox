import { afterEach, describe, expect, it } from "vitest";
import { SqliteLibrary } from "../data/sqlite-library.js";
import type { Files } from "./importer.js";
import { Workshop, type WorkshopDependencies } from "./workshop.js";

const libraries: SqliteLibrary[] = [];
afterEach(() => {
  for (const library of libraries.splice(0)) library.close();
});

function setUp(overrides: Partial<WorkshopDependencies> = {}) {
  const library = new SqliteLibrary(":memory:");
  libraries.push(library);
  for (const [stem, sha256] of [
    ["DSCF0001", "a"],
    ["DSCF0002", "b"],
  ] as const) {
    library.add(
      {
        source: "",
        size: 1,
        location: { folder: "2027-01-03", stem },
        extension: ".jpg",
        sha256,
      },
      "2027-01-03T10:00:00",
    );
  }
  const copied: string[] = [];
  let failing = false;
  const files: Files = {
    list: async () => [],
    hash: async () => "",
    copyVerified: async (_, target) => {
      if (failing) throw new Error("The second disk is full");
      copied.push(target);
    },
  };
  let connected = false;
  const workshop = new Workshop({
    name: "library",
    libraryRoot: "/library",
    mirrorRoot: "/disk/library",
    files,
    captureTimes: { read: async () => null },
    catalog: library,
    records: library,
    now: () => new Date("2027-01-04T10:00:00"),
    findCards: async () => [],
    openFolder: () => {},
    isMirrorConnected: async () => connected,
    backup: null,
    exporter: {
      targets: [],
      records: library,
      files: {
        exists: async () => true,
        sha256: async () => null,
        write: async () => ({ sha256: "" }),
        remove: async () => {},
      },
      editFor: async () => {
        throw new Error("No edits here.");
      },
      knownEdit: () => null,
    },
    refiner: null,
    details: {
      records: { undetailed: () => [], saveDetails: () => {} },
      reader: { read: async () => new Map() },
    },
    measuring: {
      records: { unmeasured: () => [], saveMeasurement: () => {} },
      measurer: {
        measure: async () => {
          throw new Error("Nothing to measure.");
        },
      },
    },
    closeCalls: null,
    ...overrides,
  });
  return {
    workshop,
    copied,
    connect: () => {
      connected = true;
    },
    fail: () => {
      failing = true;
    },
  };
}

async function settled(workshop: Workshop) {
  for (let attempt = 0; attempt < 100 && workshop.isBusy(); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  await new Promise((resolve) => setTimeout(resolve, 5));
}

describe("workshop", () => {
  it("copies nothing while the second disk is away, then everything once it is back", async () => {
    const { workshop, copied, connect } = setUp();
    workshop.continuePendingWork();
    await settled(workshop);
    expect(copied).toEqual([]);
    expect(await workshop.status()).toMatchObject({
      mirror: "disconnected",
      filesInOnePlace: 2,
    });

    connect();
    workshop.continuePendingWork();
    await settled(workshop);
    expect(copied).toHaveLength(2);
    expect(await workshop.status()).toMatchObject({
      mirror: "connected",
      filesInOnePlace: 0,
    });
  });

  it("says why the second disk copy stopped, and still counts the files as in one place", async () => {
    const { workshop, connect, fail } = setUp();
    connect();
    fail();
    workshop.continuePendingWork();
    await settled(workshop);
    expect(await workshop.status()).toMatchObject({
      mirrorProblem: "The second disk is full",
      filesInOnePlace: 2,
    });
  });

  it("has nothing to say about exports or a second disk the profile does not have", async () => {
    const { workshop } = setUp({ mirrorRoot: null });
    expect(await workshop.status()).toMatchObject({
      mirror: "not configured",
      exporting: null,
      backup: null,
    });
    expect(workshop.startExporting()).toBe(false);
  });
});
