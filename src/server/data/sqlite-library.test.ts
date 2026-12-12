import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { untouched } from "../../shared/edit.js";
import { SqliteLibrary } from "./sqlite-library.js";

let library: SqliteLibrary;

beforeEach(() => {
  library = new SqliteLibrary(":memory:");
  const location = { folder: "2027-01-03", stem: "DSCF0001" };
  for (const [extension, sha256] of [
    [".jpg", "a"],
    [".raf", "b"],
  ] as const) {
    library.add(
      { source: "", size: 1, location, extension, sha256 },
      "2027-01-03T10:00:00",
    );
  }
});

afterEach(() => library.close());

const manual = { ...untouched, exposure: 0.3 };

describe("SqliteLibrary", () => {
  it("shows a RAW and JPEG pair as one photo", () => {
    expect(library.photos()).toMatchObject([
      {
        id: 1,
        name: "DSCF0001",
        rating: null,
        hasRaw: true,
      },
    ]);
    expect(library.rawPath(1)).toBe("2027-01-03/DSCF0001.raf");
    expect(library.counts()).toEqual({ files: 2, inOnePlace: 2 });
  });

  it("shows photos with only a RAW and videos, but not sidecar files on their own", () => {
    const add = (stem: string, extension: string) =>
      library.add(
        {
          source: "",
          size: 1,
          location: { folder: "2027-01-03", stem },
          extension,
          sha256: stem + extension,
        },
        "2027-01-03T11:00:00",
      );
    add("DSCF0002", ".raf");
    add("DSCF0003", ".mov");
    add("DSCF0003", ".thm");
    add("DSCF0004", ".xmp");
    expect(
      library
        .photos()
        .map(({ name, kind, hasRaw }) => ({ name, kind, hasRaw })),
    ).toEqual([
      { name: "DSCF0001", kind: "jpeg", hasRaw: true },
      { name: "DSCF0002", kind: "raw", hasRaw: true },
      { name: "DSCF0003", kind: "video", hasRaw: false },
    ]);
    expect(library.videoPath(3)).toBe("2027-01-03/DSCF0003.mov");
    expect(library.jpegPath(2)).toBeNull();
    expect(library.undetailed().map(({ path }) => path)).toEqual([
      "2027-01-03/DSCF0001.jpg",
      "2027-01-03/DSCF0002.raf",
      "2027-01-03/DSCF0003.mov",
    ]);
  });

  it("exports a chosen photo once whatever its rating", () => {
    expect(library.exportableAmong([1, 99])).toMatchObject([
      { id: 1, jpegPath: "2027-01-03/DSCF0001.jpg", isGreat: false },
    ]);
  });

  it("counts a file as in one place until it has a copy anywhere", () => {
    expect(library.filesWithoutCopy("mirror")).toHaveLength(2);
    library.recordCopy(1, "mirror");
    expect(library.counts()).toEqual({ files: 2, inOnePlace: 1 });
    expect(library.filesWithoutCopy("mirror")).toHaveLength(1);
    expect(library.filesWithoutCopy("backup")).toHaveLength(2);
    library.recordCopy(2, "backup");
    expect(library.counts()).toEqual({ files: 2, inOnePlace: 0 });
  });

  it("keeps a model's answer for the group it was asked about", () => {
    const answer = { photoId: 1, reason: "Eyes open", model: "qwen2.5vl:3b" };
    library.saveModelAnswer("1,2", answer);
    expect(library.modelAnswers().get("1,2")).toEqual(answer);
    expect(library.modelAnswers().get("1,2,3")).toBeUndefined();
  });

  it("measures again what an older version measured", () => {
    const measurement = {
      width: 6000,
      height: 4000,
      sharpness: 120,
      region: "frame" as const,
      anisotropy: 1.2,
      blurAngle: 0,
      noise: 2,
      noiseFloor: 0,
      highlights: 0.01,
      shadows: 0,
      faces: [],
      dhash: "0123456789abcdef",
    };
    expect(library.unmeasured()).toMatchObject([{ id: 1, name: "DSCF0001" }]);
    library.saveMeasurement(1, measurement);
    expect(library.unmeasured()).toEqual([]);
    expect(library.measurements().get(1)).toEqual(measurement);
  });

  it("brings a manual edit back after comparing with the original", () => {
    library.saveEdit(1, { source: "manual", edit: manual });
    library.useOriginal(1);
    expect(library.edit(1)).toEqual({ source: "original", edit: untouched });
    library.restoreEdit(1);
    expect(library.edit(1)).toEqual({ source: "manual", edit: manual });
  });

  it("does not let Claude replace an edit made by hand meanwhile", () => {
    library.saveEdit(1, { source: "manual", edit: manual });
    library.saveRefinedEdit(1, { ...untouched, exposure: -0.3 });
    expect(library.edit(1)).toEqual({ source: "manual", edit: manual });
  });

  it("exports only photos rated yes or great", () => {
    expect(library.exportablePhotos()).toEqual([]);
    library.rate(1, "no");
    expect(library.exportablePhotos()).toEqual([]);
    library.rate(1, "great");
    expect(library.exportablePhotos()).toMatchObject([
      { id: 1, isGreat: true, jpegPath: "2027-01-03/DSCF0001.jpg" },
    ]);
  });
});
