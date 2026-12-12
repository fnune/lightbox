import { describe, expect, it } from "vitest";
import { type Edit, untouched } from "../../shared/edit.js";
import { type RefinerDependencies, refine } from "./refiner.js";

describe("refine", () => {
  it("asks about each automatically edited photo with its current edit, and reports progress", async () => {
    const asked: [number, Edit][] = [];
    const saved: [number, Edit][] = [];
    const reports: [number, number][] = [];
    const dependencies: RefinerDependencies = {
      modelName: "fake",
      isLocal: true,
      retoucher: {
        refine: async (photoId, current) => {
          asked.push([photoId, current]);
          return { ...current, exposure: photoId / 10 };
        },
        discuss: async () => {
          throw new Error("not used");
        },
      },
      automaticallyEdited: () => [
        { id: 1, name: "DSCF0001" },
        { id: 2, name: "DSCF0002" },
      ],
      editFor: async (photoId) => ({ ...untouched, warmth: photoId / 100 }),
      saveUnlessChanged: (photoId, edit) => saved.push([photoId, edit]),
    };
    await refine(dependencies, (done, total) => reports.push([done, total]));
    expect(asked.map(([id, edit]) => [id, edit.warmth])).toEqual([
      [1, 0.01],
      [2, 0.02],
    ]);
    expect(saved.map(([id, edit]) => [id, edit.exposure])).toEqual([
      [1, 0.1],
      [2, 0.2],
    ]);
    expect(reports).toEqual([
      [0, 2],
      [1, 2],
      [2, 2],
    ]);
  });
});
