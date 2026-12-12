import type { ReactNode } from "react";
import type { LibraryStatus, PhotoView } from "../shared/api";
import type { Face, Measurement } from "../shared/measurements";
import { Activity } from "./activity";
import { Compare } from "./compare";
import { gridSections, orderForGrid } from "./culling";
import { Measures } from "./dock";
import { Grid, GridCell } from "./grid";

interface Look {
  sky: string;
  hills: string;
  blur?: string;
  light?: number;
  portrait?: boolean;
}

const morning: Look = { sky: "#7fb2e5", hills: "#4f5f46" };
const dusk: Look = { sky: "#e59a6f", hills: "#4a3346" };

function picture({ sky, hills, blur, light = 1, portrait }: Look): string {
  const filter = blur
    ? `<filter id="f"><feGaussianBlur stdDeviation="${blur}"/></filter>`
    : "";
  const size = portrait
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
    editSource: "automatic",
    editVersion: 1,
    published: false,
    hasRaw: true,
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
  activeImport: null,
  backup: null,
  publishing: null,
  refining: null,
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
        onPublish={ignore}
        onRefine={ignore}
        onAsk={ignore}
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
          rejected photo is dimmed. A white outline marks the photo the keys act
          on. A photo carries nothing about its group: the group shows that.
        </p>
        <div className="examples">
          <Example title="Unrated: no icon">
            <Cell shown={single} />
          </Example>
          <Example title="Picked (P): a green check">
            <Cell shown={{ ...single, rating: "yes" }} />
          </Example>
          <Example title="Great (5): a yellow star">
            <Cell shown={{ ...single, rating: "great" }} />
          </Example>
          <Example title="Rejected (X): a red cross, photo dimmed">
            <Cell shown={{ ...single, rating: "no" }} />
          </Example>
          <Example title="Current: white outline, the photo the keys act on">
            <Cell shown={single} isCurrent />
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
            title="Too close to call: the runner-up scored within 10%, so an AI pick can be asked for"
            wide
          >
            <Photos photos={unanswered} />
          </Example>
          <Example
            title="AI pick first: the model's choice for a group too close to call"
            wide
          >
            <Photos photos={closeCall} />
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
        <h2>Compare (C)</h2>
        <p>
          A zoom into one group: the same box and caption as in the grid, its
          frames side by side as large as the screen allows, each with its
          largest face enlarged in the corner. Under each frame: its rating and
          how it measures against the others. Shaken and blown highlights show
          only when they matter.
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
        </div>
      </section>

      <section>
        <h2>Activity</h2>
        <p>
          The panel behind the Activity button. Measuring and AI picks appear
          only while there is something to do or report.
        </p>
        <div className="examples">
          <ActivityExample title="Everything done" status={{}} />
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
            title="Groups too close to call can get an AI pick from a remote model: it asks first, since it bills"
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
            title="The model could not answer"
            status={{
              asking: {
                isRunning: false,
                done: 0,
                total: 7,
                problem:
                  "claude-haiku-5-5 did not answer for 7 of 7 groups: The preset has no Anthropic key. Enter it in the preset",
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
