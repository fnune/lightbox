import type { ReactNode } from "react";
import type { LibraryStatus, PhotoView } from "../shared/api";
import type { Face, Measurement } from "../shared/measurements";
import { Activity } from "./activity";
import { Compare } from "./compare";
import { groupMarks } from "./culling";
import { Measures } from "./dock";
import { GridCell } from "./grid";

interface Look {
  sky: string;
  hills: string;
  blur?: string;
  light?: number;
}

const morning: Look = { sky: "#7fb2e5", hills: "#4f5f46" };
const dusk: Look = { sky: "#e59a6f", hills: "#4a3346" };

function picture({ sky, hills, blur, light = 1 }: Look): string {
  const filter = blur
    ? `<filter id="f"><feGaussianBlur stdDeviation="${blur}"/></filter>`
    : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400">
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
};

function measurement(changes: Partial<Measurement> = {}): Measurement {
  return {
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
    measurement: measurement({ sharpness: 40 }),
  },
);
const shaken = photo(
  3,
  { ...morning, blur: "9 0" },
  {
    measurement: measurement({ sharpness: 150, anisotropy: 6 }),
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
const rowMarks = groupMarks([...burst, ...closeCall]);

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
  members = [shown],
  isCurrent = false,
}: {
  shown: PhotoView;
  members?: PhotoView[];
  isCurrent?: boolean;
}) {
  return (
    <div className="grid example-grid">
      <GridCell
        photo={shown}
        imageUrl={imageOf(shown)}
        isCurrent={isCurrent}
        mark={groupMarks(members).get(shown.id) ?? null}
      />
    </div>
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
          One photo in the grid. The rating shows on the bottom edge: green to
          keep, red to drop. A white outline marks the photo the keys act on.
          Photos in a group carry a chip with their place in it; the group's
          pick says so in its chip. A group is a burst or a run of near
          duplicates: photos taken under 3 seconds apart, or that look alike.
        </p>
        <div className="examples">
          <Example title="A photo on its own, unrated: no marks">
            <Cell shown={single} />
          </Example>
          <Example title="Picked (P): green edge">
            <Cell shown={{ ...single, rating: "yes" }} />
          </Example>
          <Example title="Great (5): green edge and a star">
            <Cell shown={{ ...single, rating: "great" }} />
          </Example>
          <Example title="Rejected (X): red edge, photo dimmed">
            <Cell shown={{ ...single, rating: "no" }} />
          </Example>
          <Example title="Current: white outline, the photo the keys act on">
            <Cell shown={single} isCurrent />
          </Example>
          <Example title="2/3: the second of three frames in a group">
            <Cell shown={blurred} members={burst} />
          </Example>
          <Example title="Best: Lightbox's pick of the group, measured on this laptop">
            <Cell shown={sharp} members={burst} />
          </Example>
          <Example title="Best?: Lightbox's pick, but the runner-up is close. A model can be asked">
            <Cell shown={closeA} members={unanswered} />
          </Example>
          <Example title="Haiku's pick: the model answered the close call. Its reason is in the tooltip and in compare">
            <Cell shown={closeB} members={closeCall} />
          </Example>
        </div>
      </section>

      <section>
        <h2>Groups in the grid</h2>
        <p>
          Two groups and a photo on its own, as they sit in the grid. S picks
          the frame whose chip names it.
        </p>
        <div className="grid example-row">
          {[...burst, ...closeCall, single].map((shown, index) => (
            <GridCell
              key={shown.id}
              photo={shown}
              imageUrl={imageOf(shown)}
              isCurrent={index === 0}
              mark={rowMarks.get(shown.id) ?? null}
            />
          ))}
        </div>
      </section>

      <section>
        <h2>Compare (C)</h2>
        <p>
          The frames of one group side by side, each with its largest face
          enlarged. Under each frame: its rating, the suggestion, and how it
          measures against the others. Sharpness is a share of the sharpest
          frame; Shaken and blown highlights show only when they matter.
        </p>
        <Example
          title="A burst: sharp and suggested, blurred, shaken and rejected"
          wide
        >
          <Compare
            members={burst}
            currentId={sharp.id}
            onSelect={ignore}
            imageOf={imageOf}
          />
        </Example>
        <Example
          title="A close call the model answered: the local pick and the model's pick differ"
          wide
        >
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
          <Example title="A close call the model answered">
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
          The panel behind the Activity button. Measuring and close calls appear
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
            title="Close calls wait for a remote model: asking needs a confirmation, since it bills"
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
