import { afterEach, describe, expect, it } from "vitest";
import { untouched } from "../../shared/edit.js";
import { SqliteLibrary } from "../data/sqlite-library.js";
import type { Judge } from "./close-calls.js";
import type { CloseCall } from "./groups.js";
import type { Files } from "./importer.js";
import {
  Workshop,
  type WorkshopDependencies,
  WorkshopStopped,
} from "./workshop.js";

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
    exporter: {
      targets: [],
      records: library,
      files: {
        exists: async () => true,
        sha256: async () => null,
        write: async () => ({ sha256: "" }),
        remove: async () => {},
        clearPartials: async () => {},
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

  it("has nothing to say about exports or a second disk it does not have", async () => {
    const { workshop } = setUp({ mirrorRoot: null });
    expect(await workshop.status()).toMatchObject({
      mirror: "not configured",
      exporting: null,
    });
    expect(workshop.startExporting()).toBe(false);
  });
});

const aMeasurement = {
  width: 1,
  height: 1,
  sharpness: 0,
  region: "frame" as const,
  anisotropy: 1,
  blurAngle: 0,
  noise: 0,
  noiseFloor: 0,
  highlights: 0,
  shadows: 0,
  faces: [],
  dhash: "0000000000000000",
};

const sdCard = { path: "/media/card", usedBytes: 1, totalBytes: 2 };

function exporterWith(overrides: Partial<WorkshopDependencies["exporter"]>) {
  const written: string[] = [];
  const library = new SqliteLibrary(":memory:");
  libraries.push(library);
  const exporter: WorkshopDependencies["exporter"] = {
    targets: [],
    records: library,
    files: {
      exists: async () => true,
      sha256: async () => null,
      write: async ({ path }) => {
        written.push(path);
        return { sha256: "x" };
      },
      remove: async () => {},
      clearPartials: async () => {},
    },
    editFor: async () => untouched,
    knownEdit: () => null,
    ...overrides,
  };
  return { exporter, written, library };
}

describe("workshop cards", () => {
  it("opens only a card that is connected", async () => {
    const opened: string[] = [];
    const { workshop } = setUp({
      findCards: async () => [sdCard],
      openFolder: (path) => opened.push(path),
    });
    expect(await workshop.openCard("/media/other")).toBe(false);
    expect(await workshop.openCard(sdCard.path)).toBe(true);
    expect(opened).toEqual([sdCard.path]);
  });

  it("refuses to import a card that is not connected", async () => {
    const { workshop } = setUp();
    expect(await workshop.startImport(sdCard.path)).toBe("unknown card");
  });

  it("imports one card at a time and reports progress while it runs", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { workshop } = setUp({
      findCards: async () => [sdCard],
      files: {
        list: async () => [{ path: "/media/card/DCIM/a.jpg", size: 1 }],
        hash: async () => {
          await gate;
          return "c";
        },
        copyVerified: async () => {},
      },
    });
    expect(await workshop.startImport(sdCard.path)).toBe("started");
    expect(await workshop.startImport(sdCard.path)).toBe("busy");
    expect(workshop.isBusy()).toBe(true);
    expect((await workshop.status()).activeImport).toMatchObject({
      card: sdCard.path,
      phase: "checking",
    });
    release();
    await settled(workshop);
    expect(workshop.isBusy()).toBe(false);
    expect((await workshop.status()).activeImport).toMatchObject({
      phase: "done",
    });
  });

  it("reads details only after an import is over", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const read: string[][] = [];
    const { workshop } = setUp({
      findCards: async () => [sdCard],
      files: {
        list: async () => {
          await gate;
          return [];
        },
        hash: async () => "",
        copyVerified: async () => {},
      },
      details: {
        records: {
          undetailed: () => [{ id: 1, path: "a.jpg" }],
          saveDetails: () => {},
        },
        reader: {
          read: async (paths) => {
            read.push(paths);
            return new Map();
          },
        },
      },
    });
    await workshop.startImport(sdCard.path);
    workshop.continuePendingWork();
    await settled(workshop);
    expect(read).toEqual([]);
    release();
    await settled(workshop);
    expect(read).toEqual([["a.jpg"]]);
  });
});

describe("workshop pending work", () => {
  it("saves the details of every photo, and empty ones for photos the reader skipped", async () => {
    const saved: [number, string | null][] = [];
    const { workshop } = setUp({
      details: {
        records: {
          undetailed: () => [
            { id: 1, path: "a.jpg" },
            { id: 2, path: "b.jpg" },
          ],
          saveDetails: (id, details) => saved.push([id, details.camera]),
        },
        reader: {
          read: async () =>
            new Map([
              [
                "a.jpg",
                {
                  camera: "Fujifilm X-T5",
                  lens: null,
                  aperture: null,
                  exposureTime: null,
                  iso: null,
                  focalLength: null,
                  latitude: null,
                  longitude: null,
                },
              ],
            ]),
        },
      },
    });
    workshop.continuePendingWork();
    await settled(workshop);
    expect(saved).toEqual([
      [1, "Fujifilm X-T5"],
      [2, null],
    ]);
  });

  it("counts the photos waiting to be read and measured", async () => {
    const { workshop } = setUp({
      details: {
        records: { undetailed: () => [{ id: 1, path: "a" }], saveDetails() {} },
        reader: { read: async () => new Map() },
      },
    });
    expect(await workshop.status()).toMatchObject({
      reading: { waiting: 1, isRunning: false },
      measuring: { waiting: 0 },
    });
  });

  it("says which photos could not be measured and keeps going", async () => {
    const saved: number[] = [];
    const { workshop } = setUp({
      measuring: {
        records: {
          unmeasured: () => [
            { id: 1, name: "DSCF0001", jpegPath: "a.jpg" },
            { id: 2, name: "DSCF0002", jpegPath: "b.jpg" },
          ],
          saveMeasurement: (id) => saved.push(id),
        },
        measurer: {
          measure: async (path) => {
            if (path === "a.jpg") throw new Error("Not a JPEG");
            return {
              width: 1,
              height: 1,
              sharpness: 0,
              region: "frame",
              anisotropy: 1,
              blurAngle: 0,
              noise: 0,
              noiseFloor: 0,
              highlights: 0,
              shadows: 0,
              faces: [],
              dhash: "0000000000000000",
            };
          },
        },
      },
    });
    workshop.continuePendingWork();
    await settled(workshop);
    expect(saved).toEqual([2]);
    expect((await workshop.status()).measuring.problem).toBe(
      "1 of 2 photos could not be measured. DSCF0001: Not a JPEG",
    );
  });

  it("stops reading in the middle of a long list when the library is closed", async () => {
    const waiting = Array.from({ length: 101 }, (_, id) => ({
      id,
      path: `${id}.jpg`,
    }));
    const batches: number[] = [];
    const holder: { workshop?: Workshop } = {};
    const { workshop } = setUp({
      details: {
        records: { undetailed: () => waiting, saveDetails() {} },
        reader: {
          read: async (paths) => {
            batches.push(paths.length);
            holder.workshop?.stop();
            return new Map();
          },
        },
      },
    });
    holder.workshop = workshop;
    workshop.continuePendingWork();
    await settled(workshop);
    expect(batches).toEqual([100]);
    expect((await workshop.status()).reading.problem).toBe(
      new WorkshopStopped("The library was closed.").message,
    );
  });

  it("starts no work once the library is closed", async () => {
    let reads = 0;
    const { workshop } = setUp({
      details: {
        records: { undetailed: () => [{ id: 1, path: "a" }], saveDetails() {} },
        reader: {
          read: async () => {
            reads += 1;
            return new Map();
          },
        },
      },
    });
    workshop.stop();
    workshop.continuePendingWork();
    await settled(workshop);
    expect(reads).toBe(0);
  });
});

describe("workshop exports", () => {
  const target = {
    name: "Web",
    root: "/disk",
    folder: "/disk/web",
    longestSide: null,
    quality: 90,
  };

  it("reports each export folder and what it still needs", async () => {
    const { exporter, library } = exporterWith({
      targets: [target],
      files: {
        exists: async () => false,
        sha256: async () => null,
        write: async () => ({ sha256: "" }),
        remove: async () => {},
        clearPartials: async () => {},
      },
    });
    library.add(
      {
        source: "",
        size: 1,
        location: { folder: "2027-01-03", stem: "DSCF0001" },
        extension: ".jpg",
        sha256: "a",
      },
      "2027-01-03T10:00:00",
    );
    library.rate(1, "great");
    const { workshop } = setUp({ exporter });
    expect((await workshop.status()).exporting).toMatchObject({
      writes: 1,
      removals: 0,
      targets: [
        {
          name: "Web",
          folder: "/disk/web",
          isConnected: false,
          writes: 1,
          removals: 0,
        },
      ],
    });
  });

  it("exports everything for the configured folders and says when the drive is away", async () => {
    const { exporter } = exporterWith({
      targets: [target],
      files: {
        exists: async () => false,
        sha256: async () => null,
        write: async () => ({ sha256: "" }),
        remove: async () => {},
        clearPartials: async () => {},
      },
    });
    const { workshop } = setUp({ exporter });
    expect(workshop.startExporting()).toBe(true);
    await settled(workshop);
    expect((await workshop.status()).exporting).toMatchObject({
      isRunning: false,
      problem: "Web: /disk is not there. Connect it and export again.",
    });
  });

  it("opens an export folder by its name and nothing else", () => {
    const opened: string[] = [];
    const { exporter } = exporterWith({ targets: [target] });
    const { workshop } = setUp({
      exporter,
      openFolder: (path) => opened.push(path),
    });
    expect(workshop.openExport("Print")).toBe(false);
    expect(workshop.openExport("Web")).toBe(true);
    expect(opened).toEqual(["/disk/web"]);
  });

  it("has no folder to open before a one-off export", async () => {
    const opened: string[] = [];
    const { workshop } = setUp({ openFolder: (path) => opened.push(path) });
    expect(workshop.openOneOffExport()).toBe(false);
    expect((await workshop.status()).exportingOnce).toBeNull();
    expect(opened).toEqual([]);
  });

  it("refuses a one-off export of photos without a JPEG to export", () => {
    const { workshop } = setUp();
    expect(
      workshop.startExportingOnce({
        photoIds: [99],
        folder: "/out",
        longestSide: null,
        quality: 90,
      }),
    ).toBe("nothing to export");
  });

  it("exports the chosen photos once, then opens the folder", async () => {
    const opened: string[] = [];
    const { exporter, written, library } = exporterWith({});
    library.add(
      {
        source: "",
        size: 1,
        location: { folder: "2027-01-03", stem: "DSCF0001" },
        extension: ".jpg",
        sha256: "a",
      },
      "2027-01-03T10:00:00",
    );
    const { workshop } = setUp({
      exporter,
      openFolder: (path) => opened.push(path),
    });
    const request = {
      photoIds: [1],
      folder: "/out",
      longestSide: null,
      quality: 90,
    };
    expect(workshop.startExportingOnce(request)).toBe("started");
    expect(workshop.startExportingOnce(request)).toBe("busy");
    await settled(workshop);
    expect(written).toHaveLength(1);
    expect(written[0]?.startsWith("/out/")).toBe(true);
    expect((await workshop.status()).exportingOnce).toMatchObject({
      isRunning: false,
      folder: "/out",
      problem: null,
    });
    expect(workshop.openOneOffExport()).toBe(true);
    expect(opened).toEqual(["/out"]);
  });
});

describe("workshop model work", () => {
  const closeCall: CloseCall = { key: "1,2", members: [] };

  function judgeOf(isLocal: boolean): Judge {
    return {
      model: "a-model",
      isLocal,
      choose: async () => ({ frame: 1, reason: "Eyes open" }),
    };
  }

  it("does not refine or ask without a model", () => {
    const { workshop } = setUp();
    expect(workshop.startRefining()).toBe(false);
    expect(workshop.startAsking(null)).toBe("no model");
  });

  it("asks for confirmation before sending groups to a hosted model", () => {
    const { workshop } = setUp({
      closeCalls: {
        judge: judgeOf(false),
        waiting: () => [closeCall],
        save: () => {},
      },
    });
    expect(workshop.startAsking(null)).toBe("confirm");
    expect(workshop.startAsking(2)).toBe("confirm");
  });

  it("asks a hosted model once the person confirmed the number of groups", async () => {
    const saved: string[] = [];
    const { workshop } = setUp({
      closeCalls: {
        judge: judgeOf(false),
        waiting: () => [
          { key: "1,2", members: [{ photoId: 1, measurement: aMeasurement }] },
        ],
        save: (key) => saved.push(key),
      },
    });
    expect(workshop.startAsking(1)).toBe("started");
    await settled(workshop);
    expect(saved).toEqual(["1,2"]);
    expect(await workshop.status()).toMatchObject({
      asking: { model: "a-model", isLocal: false, waiting: 1 },
    });
  });

  it("asks a local model without confirmation", () => {
    const { workshop } = setUp({
      closeCalls: {
        judge: judgeOf(true),
        waiting: () => [closeCall],
        save: () => {},
      },
    });
    expect(workshop.startAsking(null)).toBe("started");
  });

  it("refines the automatically edited photos and reports the model", async () => {
    const saved: number[] = [];
    const { workshop } = setUp({
      refiner: {
        modelName: "a-model",
        isLocal: true,
        retoucher: {
          refine: async (_, current) => current,
          discuss: async () => {
            throw new Error("Not used.");
          },
        },
        automaticallyEdited: () => [{ id: 1, name: "DSCF0001" }],
        editFor: async () => untouched,
        saveUnlessChanged: (id) => saved.push(id),
      },
    });
    expect(workshop.startRefining()).toBe(true);
    await settled(workshop);
    expect(saved).toEqual([1]);
    expect(await workshop.status()).toMatchObject({
      refining: { model: "a-model", isLocal: true, waiting: 1, problem: null },
    });
  });
});
