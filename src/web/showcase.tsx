import { type ReactNode, useState } from "react";
import type { LibraryStatus, PhotoView } from "../shared/api";
import type { Face, Measurement } from "../shared/measurements";
import { Activity } from "./activity";
import { Compare } from "./compare";
import { gridSections, orderForGrid } from "./culling";
import { Measures } from "./dock";
import type { Facets } from "./facets";
import { FilterBar } from "./filter-bar";
import { Grid, GridCell } from "./grid";
import { rowHeights } from "./grid-size";

interface Look {
  sky: string;
  hills: string;
  blur?: string;
  light?: number;
  portrait?: boolean;
  shape?: Shape;
}

type Shape = "panorama" | "square" | "phone";

const shapes: Record<Shape, { size: string; width: number; height: number }> = {
  panorama: {
    size: 'width="900" height="300" viewBox="0 100 600 200"',
    width: 9000,
    height: 3000,
  },
  square: {
    size: 'width="400" height="400" viewBox="100 0 400 400"',
    width: 4000,
    height: 4000,
  },
  phone: {
    size: 'width="225" height="400" viewBox="187 0 225 400"',
    width: 2250,
    height: 4000,
  },
};

const morning: Look = { sky: "#7fb2e5", hills: "#4f5f46" };
const dusk: Look = { sky: "#e59a6f", hills: "#4a3346" };

function picture({
  sky,
  hills,
  blur,
  light = 1,
  portrait,
  shape,
}: Look): string {
  const filter = blur
    ? `<filter id="f"><feGaussianBlur stdDeviation="${blur}"/></filter>`
    : "";
  const size = shape
    ? shapes[shape].size
    : portrait
      ? 'width="400" height="600" viewBox="167 0 267 400"'
      : 'width="600" height="400"';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" ${size}>
    ${filter}
    <g style="filter: brightness(${light})">
    <g ${blur ? 'filter="url(#f)"' : ""}>
      <rect width="600" height="400" fill="${sky}"/>
      <polygon points="0,270 170,130 340,270" fill="${hills}"/>
      <polygon points="200,270 400,100 600,270" fill="${hills}" opacity="0.8"/>
      <rect y="270" width="600" height="130" fill="#2f3a24"/>
      <circle cx="300" cy="230" r="38" fill="#e8c4a0"/>
      <circle cx="287" cy="222" r="4" fill="#222"/>
      <circle cx="313" cy="222" r="4" fill="#222"/>
      <path d="M285 244 Q300 256 315 244" stroke="#222" stroke-width="3" fill="none"/>
    </g>
    </g>
  </svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const face: Face = {
  left: 0.43,
  top: 0.48,
  width: 0.13,
  height: 0.19,
  score: 0.95,
  landmarks: [],
  sharpness: 1,
  focus: 0.6,
};

function measurement(changes: Partial<Measurement> = {}): Measurement {
  return {
    width: 6000,
    height: 4000,
    sharpness: 600,
    region: "faces",
    anisotropy: 1.2,
    blurAngle: 0,
    noise: 1,
    noiseFloor: 20,
    highlights: 0.005,
    shadows: 0,
    faces: [face],
    dhash: "0000000000000000",
    ...changes,
  };
}

const looks = new Map<number, Look>();

function photo(
  id: number,
  look: Look,
  changes: Partial<PhotoView> = {},
): PhotoView {
  looks.set(id, look);
  return {
    id,
    name: `DSCF${String(id).padStart(4, "0")}`,
    folder: "2027-01-03",
    takenAt: "2027-01-03T10:00:00",
    rating: null,
    editSource: "none",
    editVersion: 1,
    rotation: 0,
    flipped: false,
    cropRatio: 1,
    hasRaw: true,
    kind: "jpeg",
    details: null,
    place: null,
    group: 1,
    measurement: measurement(),
    suggested: null,
    modelSuggested: null,
    ...changes,
  };
}

const imageOf = (shown: PhotoView) => picture(looks.get(shown.id) ?? morning);

const sharp = photo(1, morning, {
  suggested: { reason: "Sharpest face of 3", closeCall: false },
});
const blurred = photo(
  2,
  { ...morning, blur: "5" },
  {
    measurement: measurement({
      sharpness: 40,
      faces: [{ ...face, focus: 0.02 }],
    }),
  },
);
const shaken = photo(
  3,
  { ...morning, blur: "9 0" },
  {
    measurement: measurement({
      sharpness: 150,
      anisotropy: 6,
      faces: [{ ...face, focus: 0.03 }],
    }),
    rating: "no",
  },
);
const burst = [sharp, blurred, shaken];

const closeA = photo(4, dusk, {
  group: 4,
  suggested: { reason: "Sharpest of 2", closeCall: true },
});
const closeB = photo(
  5,
  { ...dusk, light: 1.6 },
  {
    group: 4,
    measurement: measurement({ sharpness: 570, highlights: 0.09 }),
    modelSuggested: {
      reason: "Eyes open, horizon level",
      model: "claude-haiku-5-5",
    },
  },
);
const closeCall = [closeA, closeB];
const unanswered = [closeA, { ...closeB, modelSuggested: null }];

const single = photo(6, dusk, {
  group: 6,
  measurement: measurement({ faces: [], region: "frame" }),
});
const unmeasured = photo(7, morning, { group: 7, measurement: null });

const baseStatus: LibraryStatus = {
  name: "Japan",
  folder: "/photos/Japan",
  cards: [],
  files: 412,
  filesInOnePlace: 0,
  mirror: "connected",
  mirrorProblem: null,
  mirrorWaiting: 0,
  activeImport: null,
  exporting: null,
  exportingOnce: null,
  refining: null,
  reading: {
    isRunning: false,
    done: 412,
    total: 412,
    problem: null,
    waiting: 0,
  },
  measuring: {
    isRunning: false,
    done: 412,
    total: 412,
    problem: null,
    waiting: 0,
  },
  asking: null,
};

const ignore = () => {};

const trip: PhotoView[] = Array.from({ length: 40 }, (_, index) => {
  const id = 100 + index;
  const isPhone = index % 7 === 0;
  return photo(id, morning, {
    takenAt: `2027-01-${String(3 + (index % 9)).padStart(2, "0")}T10:00:00`,
    rating: index % 5 === 0 ? "yes" : null,
    editSource:
      index % 6 === 0 ? "manual" : index % 6 === 1 ? "automatic" : "none",
    kind: index === 39 ? "video" : "jpeg",
    measurement: measurement({
      faces: index % 3 === 0 ? [face] : [],
    }),
    place: isPhone
      ? { latitude: 35.7, longitude: 139.7, isSet: false }
      : index % 4 === 0
        ? { latitude: 35.0, longitude: 135.7, isSet: false }
        : null,
    details: isPhone
      ? {
          camera: "iPhone 15",
          lens: null,
          aperture: 1.8,
          exposureTime: 1 / 120,
          iso: 64,
          focalLength: 6.9,
          latitude: 35.7,
          longitude: 139.7,
        }
      : {
          camera: "X-T4",
          lens: index % 2 ? "XF23mmF2 R WR" : "XF56mmF1.2 R",
          aperture: [2, 2.8, 4, 5.6][index % 4] ?? 2,
          exposureTime: [1 / 250, 1 / 500, 1 / 60][index % 3] ?? 1 / 250,
          iso: [160, 400, 1600, 6400][index % 4] ?? 160,
          focalLength: index % 2 ? 23 : 56,
          latitude: index % 4 === 0 ? 35.0 : null,
          longitude: index % 4 === 0 ? 135.7 : null,
        },
  });
});

function FilterBarExample({ initial }: { initial: Facets }) {
  const [chosen, setChosen] = useState(initial);
  return <FilterBar photos={trip} chosen={chosen} onChange={setChosen} />;
}

function shaped(id: number, shape: Shape, changes: Partial<PhotoView> = {}) {
  const { width, height } = shapes[shape];
  return photo(
    id,
    { ...dusk, shape },
    {
      group: id,
      measurement: measurement({ width, height, faces: [], region: "frame" }),
      ...changes,
    },
  );
}

const longName = photo(30, morning, {
  group: 30,
  name: "IMG_20270103_101500123_HDR_PORTRAIT_edited",
  rating: "great",
});

const bigBurst = Array.from({ length: 9 }, (_, index) =>
  photo(
    40 + index,
    { ...morning, blur: index === 0 ? undefined : String(index % 4) },
    {
      group: 40,
      measurement: measurement({ sharpness: 600 - index * 40 }),
      suggested:
        index === 0 ? { reason: "Sharpest face of 9", closeCall: false } : null,
    },
  ),
);

const talkative = [
  photo(50, dusk, {
    group: 50,
    modelSuggested: {
      reason:
        "Both people smiling with their eyes open, the horizon level and nobody cut off at the edge",
      model: "claude-haiku-5-5",
    },
  }),
  photo(51, { ...dusk, light: 1.3 }, { group: 50 }),
];

const allSoft = [
  photo(
    52,
    { ...morning, blur: "3" },
    {
      group: 52,
      measurement: measurement({
        sharpness: 90,
        faces: [{ ...face, focus: 0.05 }],
      }),
      suggested: { reason: "Sharpest face of 2", closeCall: false },
    },
  ),
  photo(
    53,
    { ...morning, blur: "6" },
    {
      group: 52,
      measurement: measurement({
        sharpness: 30,
        faces: [{ ...face, focus: 0.02 }],
      }),
    },
  ),
];

const mixedGroup = [
  tall(60, 60, {
    suggested: { reason: "Sharpest face of 3", closeCall: false },
  }),
  photo(61, morning, {
    group: 60,
    measurement: measurement({ sharpness: 400 }),
  }),
  shaped(62, "square", {
    group: 60,
    measurement: measurement({
      width: 4000,
      height: 4000,
      sharpness: 300,
    }),
  }),
];

const everythingWrong = photo(
  70,
  { ...morning, blur: "9 0", light: 1.8 },
  {
    group: 70,
    name: "IMG_20270103_101500123_HDR",
    rating: "no",
    measurement: measurement({
      sharpness: 60,
      anisotropy: 7,
      noise: 3,
      highlights: 0.23,
      shadows: 0.11,
      faces: [{ ...face, focus: 0.03 }],
    }),
  },
);
const wrongGroup = [
  photo(71, morning, {
    group: 70,
    suggested: { reason: "Sharpest face of 6", closeCall: false },
  }),
  ...[72, 73, 74, 75].map((id) =>
    photo(id, { ...morning, blur: String(id - 71) }, { group: 70 }),
  ),
  everythingWrong,
];

function tall(
  id: number,
  group: number,
  changes: Partial<PhotoView> = {},
): PhotoView {
  return photo(
    id,
    { ...morning, portrait: true },
    {
      group,
      measurement: measurement({ width: 4000, height: 6000 }),
      ...changes,
    },
  );
}

function Example({
  title,
  children,
  wide,
}: {
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <figure className="example" data-wide={wide || undefined}>
      <div className="example-body">{children}</div>
      <figcaption>{title}</figcaption>
    </figure>
  );
}

function Cell({
  shown,
  isCurrent = false,
}: {
  shown: PhotoView;
  isCurrent?: boolean;
}) {
  return (
    <div className="grid example-grid">
      <GridCell photo={shown} imageUrl={imageOf(shown)} isCurrent={isCurrent} />
    </div>
  );
}

function Photos({
  photos,
  currentId = null,
}: {
  photos: PhotoView[];
  currentId?: number | null;
}) {
  const ordered = orderForGrid(photos);
  return (
    <Grid
      rowHeight={rowHeights.medium}
      sections={gridSections(ordered, ordered)}
      currentId={currentId}
      onOpen={ignore}
      onSelect={ignore}
      imageOf={imageOf}
    />
  );
}

function ActivityExample({
  title,
  status,
}: {
  title: string;
  status: Partial<LibraryStatus>;
}) {
  return (
    <Example title={title}>
      <Activity
        status={{ ...baseStatus, ...status }}
        onImport={ignore}
        onOpenCard={ignore}
        onExport={ignore}
        onOpenExport={ignore}
        onOpenOneOff={ignore}
        onRefine={ignore}
        onAsk={ignore}
        onSetUp={ignore}
      />
    </Example>
  );
}

export function Showcase() {
  return (
    <main className="showcase">
      <h1>Lightbox components</h1>
      <p>
        Every state of the culling components, drawn with made-up photos. The
        captions say what each mark means, so feedback can name the piece it is
        about.
      </p>

      <section>
        <h2>Grid cell</h2>
        <p>
          One photo in the grid. An icon before the name shows the rating, and a
          rejected photo turns grey. A white outline marks the photo the keys
          act on. A photo carries nothing about its group: the group shows that.
        </p>
        <div className="examples">
          <Example title="Unrated: no icon">
            <Cell shown={single} />
          </Example>
          <Example title="Picked (P): a white check on green">
            <Cell shown={{ ...single, rating: "yes" }} />
          </Example>
          <Example title="Great (5): a dark star on yellow">
            <Cell shown={{ ...single, rating: "great" }} />
          </Example>
          <Example title="Rejected (X): a grey cross, photo in greyscale">
            <Cell shown={{ ...single, rating: "no" }} />
          </Example>
          <Example title="Current: white outline, the photo the keys act on">
            <Cell shown={single} isCurrent />
          </Example>
          <Example title="Edge case: a long file name is cut, never wrapped">
            <Cell shown={longName} />
          </Example>
          <Example title="Edge case: a panorama, 3:1">
            <Cell shown={shaped(31, "panorama")} />
          </Example>
          <Example title="Edge case: a phone photo, 9:16">
            <Cell shown={shaped(32, "phone", { rating: "yes" })} />
          </Example>
        </div>
      </section>

      <section>
        <h2>Group</h2>
        <p>
          A burst or a run of near duplicates, taken under 3 seconds apart or
          looking alike, sits together in one box. The pick comes first, the
          rest follow by score, and the caption says why the first one leads. S
          picks the first frame.
        </p>
        <div className="examples">
          <Example
            title="Not measured yet: the frames in the order they were taken"
            wide
          >
            <Photos
              photos={burst.map((frame) => ({
                ...frame,
                measurement: null,
                suggested: null,
              }))}
            />
          </Example>
          <Example
            title="Auto-pick first: measured on this computer, clearly ahead"
            wide
          >
            <Photos photos={burst} />
          </Example>
          <Example
            title="Hard to tell apart: the runner-up scored within 10%, so an AI pick can be asked for"
            wide
          >
            <Photos photos={unanswered} />
          </Example>
          <Example
            title="AI pick first: the model's choice for a group hard to tell apart"
            wide
          >
            <Photos photos={closeCall} />
          </Example>
          <Example
            title="Edge case: even the first frame has a soft face, so the caption says so"
            wide
          >
            <Photos photos={allSoft} />
          </Example>
          <Example
            title="Edge case: a long reason from the model is cut, the full text is in the tooltip"
            wide
          >
            <Photos photos={talkative} />
          </Example>
          <Example
            title="Edge case: a burst of 9 continues on the next row, captioned once"
            wide
          >
            <Photos photos={bigBurst} />
          </Example>
        </div>
      </section>

      <section>
        <h2>Groups in the grid</h2>
        <p>
          Groups flow inline with the photos taken on their own, in the order
          they were taken.
        </p>
        <div className="example-flow">
          <Photos
            photos={[
              single,
              ...burst,
              { ...single, id: 8, group: 8, name: "DSCF0008" },
              ...closeCall,
              { ...single, id: 9, group: 9, name: "DSCF0009", rating: "yes" },
            ]}
            currentId={sharp.id}
          />
        </div>
      </section>

      <section>
        <h2>Landscape and portrait</h2>
        <p>
          The X-T4 shoots 3:2, held either way. Every row has one height and
          each photo keeps its own shape in it, so a portrait one is narrower,
          nothing is cropped or banded, and rows line up whether photos are in a
          group or not.
        </p>
        <div className="example-flow">
          <Photos
            photos={[
              tall(10, 10),
              { ...single, id: 11, group: 11, name: "DSCF0011" },
              tall(12, 12, {
                suggested: { reason: "Sharpest face of 3", closeCall: false },
              }),
              tall(13, 12, {
                measurement: measurement({
                  sharpness: 200,
                  width: 4000,
                  height: 6000,
                }),
              }),
              {
                ...sharp,
                id: 14,
                group: 12,
                name: "DSCF0014",
                suggested: null,
                measurement: measurement({ sharpness: 300 }),
              },
              tall(15, 15, { rating: "great" }),
              { ...single, id: 16, group: 16, name: "DSCF0016", rating: "no" },
            ]}
          />
        </div>
      </section>

      <section>
        <h2>Mixed shapes</h2>
        <p>
          Edge case: a panorama, a phone photo, a square crop and a group of
          mixed shapes in one grid. Rows still share one height.
        </p>
        <div className="example-flow">
          <Photos
            photos={[
              shaped(80, "panorama"),
              shaped(81, "phone"),
              ...mixedGroup,
              shaped(82, "square", { rating: "no" }),
              longName,
              shaped(83, "panorama", { rating: "great" }),
            ]}
          />
        </div>
      </section>

      <section>
        <h2>Compare (C)</h2>
        <p>
          A zoom into one group: the same box and caption as in the grid, its
          frames side by side as large as the screen allows, each with its
          largest face enlarged in the corner. Under each frame: its rating and
          how it measures against the others. Camera shake and blown highlights
          show only when they matter.
        </p>
        <Example
          title="A burst: the pick first, then a blurred frame, then a shaken one that was rejected"
          wide
        >
          <Compare
            members={burst}
            currentId={sharp.id}
            onSelect={ignore}
            imageOf={imageOf}
          />
        </Example>
        <Example title="A group with an AI pick" wide>
          <Compare
            members={closeCall}
            currentId={closeB.id}
            onSelect={ignore}
            imageOf={imageOf}
          />
        </Example>
        <Example
          title="Edge case: mixed shapes, each frame in its own shape at one height"
          wide
        >
          <Compare
            members={mixedGroup}
            currentId={60}
            onSelect={ignore}
            imageOf={imageOf}
          />
        </Example>
        <Example
          title="Edge case: 6 frames, a long name and every problem at once"
          wide
        >
          <Compare
            members={wrongGroup}
            currentId={everythingWrong.id}
            onSelect={ignore}
            imageOf={imageOf}
          />
        </Example>
      </section>

      <section>
        <h2>Measures in the dock (I)</h2>
        <p>
          The facts about the current photo, next to the histogram. In a group
          they compare it with the other frames; alone, they only describe it.
        </p>
        <div className="examples">
          <Example title="The suggested frame of a burst">
            <aside className="dock">
              <Measures photo={sharp} members={burst} />
            </aside>
          </Example>
          <Example title="A shaken frame of the same burst">
            <aside className="dock">
              <Measures photo={shaken} members={burst} />
            </aside>
          </Example>
          <Example title="A group with an AI pick">
            <aside className="dock">
              <Measures photo={closeA} members={closeCall} />
            </aside>
          </Example>
          <Example title="A photo on its own">
            <aside className="dock">
              <Measures photo={single} members={[single]} />
            </aside>
          </Example>
          <Example title="Not measured yet">
            <aside className="dock">
              <Measures photo={unmeasured} members={[unmeasured]} />
            </aside>
          </Example>
          <Example title="Edge case: every problem at once, and a long name to pick">
            <aside className="dock">
              <Measures
                photo={everythingWrong}
                members={[
                  { ...wrongGroup[0], name: longName.name } as PhotoView,
                  ...wrongGroup.slice(1),
                ]}
              />
            </aside>
          </Example>
          <Example title="Edge case: a soft face on a photo on its own">
            <aside className="dock">
              <Measures
                photo={allSoft[0] as PhotoView}
                members={[allSoft[0] as PhotoView]}
              />
            </aside>
          </Example>
        </div>
      </section>

      <section>
        <h2>Filters (F)</h2>
        <p>
          A group for each thing the photos differ in, each value with how many
          photos have it, in one row that wraps. Long groups fold after six
          values.
        </p>
        <div className="examples">
          <Example title="Nothing chosen" wide>
            <FilterBarExample initial={{}} />
          </Example>
          <Example title="Two lenses and one ISO chosen" wide>
            <FilterBarExample
              initial={{
                lens: ["XF23mmF2 R WR", "XF56mmF1.2 R"],
                iso: ["ISO 1600"],
              }}
            />
          </Example>
        </div>
      </section>

      <section>
        <h2>Files</h2>
        <p>
          The panel behind the Files button: where the files are, in the order
          they travel. Background work and AI steps appear only while there is
          something to do.
        </p>
        <div className="examples">
          <ActivityExample title="Everything done" status={{}} />
          <ActivityExample
            title="Right after an import, nothing else set up"
            status={{
              files: 120,
              filesInOnePlace: 120,
              mirror: "not configured",
              cards: [
                {
                  path: "/run/media/photographer/CARD",
                  usedBytes: 13_000_000_000,
                  totalBytes: 32_000_000_000,
                },
              ],
            }}
          />
          <ActivityExample
            title="Measuring after an import"
            status={{
              measuring: {
                isRunning: true,
                done: 130,
                total: 412,
                problem: null,
                waiting: 282,
              },
            }}
          />
          <ActivityExample
            title="Groups hard to tell apart can get an AI pick from a remote model: it asks first, since it bills"
            status={{
              asking: {
                isRunning: false,
                done: 0,
                total: 0,
                problem: null,
                waiting: 7,
                model: "claude-haiku-5-5",
                isLocal: false,
              },
            }}
          />
          <ActivityExample
            title="Asking the model"
            status={{
              asking: {
                isRunning: true,
                done: 3,
                total: 7,
                problem: null,
                waiting: 4,
                model: "claude-haiku-5-5",
                isLocal: false,
              },
            }}
          />
          <ActivityExample
            title="Edge case: a long export name, a camera card, and a second disk with a problem"
            status={{
              cards: [
                {
                  path: "/run/media/photographer/FUJIFILM_X-T4_SD_CARD_SLOT_2",
                  usedBytes: 58_000_000_000,
                  totalBytes: 128_000_000_000,
                },
              ],
              mirror: "disconnected",
              mirrorProblem:
                "The second disk at /run/media/photographer/Backup Drive 4TB is not mounted",
              exporting: {
                isRunning: false,
                done: 0,
                total: 0,
                problem: null,
                writes: 1284,
                removals: 0,
                targets: [
                  {
                    name: "Japan 2027: Kyoto, Nara and the long walk to Fushimi Inari",
                    folder: "/run/media/photographer/Exports/Japan 2027",
                    isConnected: true,
                    writes: 1284,
                    removals: 0,
                  },
                ],
              },
            }}
          />
          <ActivityExample
            title="The model could not answer"
            status={{
              asking: {
                isRunning: false,
                done: 0,
                total: 7,
                problem:
                  "claude-haiku-5-5 did not answer for 7 of 7 groups: There is no Anthropic key. Enter it in Model settings",
                waiting: 7,
                model: "claude-haiku-5-5",
                isLocal: false,
              },
            }}
          />
        </div>
      </section>
    </main>
  );
}
