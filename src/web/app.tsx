import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  EditChanges,
  EditRequest,
  LibrariesView,
  LibraryStatus,
  PhotoEdit,
  PhotoView,
  Rating,
} from "../shared/api";
import type { Coordinates } from "../shared/coordinates";
import {
  type Action,
  actionsFor,
  chordOf,
  keysFor,
  keysLabel,
  sequencesFrom,
  typedOf,
} from "../shared/keys";
import { timedName } from "../shared/photo-name";
import {
  flipAcross,
  type Turn,
  turnedSize,
  turnLeft,
  turnRight,
} from "../shared/turning";
import { Activity, isImporting, needsAttention } from "./activity";
import {
  deletePreset,
  editedUrl,
  fetchEdit,
  fetchLibraries,
  fetchPhotos,
  fetchStatus,
  openCard,
  openExport,
  openLibrary,
  openOneOffExport,
  originalUrl,
  pickFolder,
  rawUrl,
  revert,
  saveEdit,
  saveEdits,
  saveLocations,
  savePreset,
  saveRating,
  saveRatings,
  startAsking,
  startExporting,
  startExportingOnce,
  startImport,
  startRefining,
  videoUrl,
} from "./api";
import { ClippingMask } from "./clipping";
import { Compare, type Zooming } from "./compare";
import {
  count,
  endOf,
  filters,
  gridSections,
  groupActions,
  groupMembers,
  groupNeighbour,
  groupRatings,
  matches,
  matchesRating,
  neighbour,
  orderForGrid,
  type RatingChange,
  type RatingFilter,
  ratingActions,
  ratingLabel,
  stepInGroup,
  stepsAway,
  type Where,
} from "./culling";
import {
  AskDialog,
  ExportOnceDialog,
  LibraryDialog,
  type LibraryForm,
  LibraryList,
  messageOf,
  type OneOffChoice,
  RefineDialog,
  RemoveExportsDialog,
} from "./dialogs";
import { Dock, usePixels } from "./dock";
import { copiedEdit } from "./editing";
import { Editor, type EditorSave } from "./editor";
import { type Facets, isFiltered, matchesFacets } from "./facets";
import { Filmstrip } from "./filmstrip";
import { FilterBar } from "./filter-bar";
import {
  aspectOf,
  Grid,
  pageNeighbour,
  rowEnd,
  verticalNeighbour,
} from "./grid";
import {
  gridSizeLabels,
  gridSizes,
  rowHeights,
  stepSize,
  useStoredGridSize,
} from "./grid-size";
import { Chevron, SortIcon } from "./icons";
import { type Held, keyInMode, modeFor, nothingHeld } from "./keybar";
import { RatingIcon, UnratedIcon } from "./marks";
import { Menu, MenuChoice, MenuItem } from "./menu";
import { placeFrom, searchOf } from "./place";
import { currentWork, workCaption } from "./progress";
import { actsOn, extended, type Run, select, toggled } from "./selection";
import { Settings, type SettingsSection } from "./settings";
import { KeysContext, Shortcut } from "./shortcut";
import {
  directionLabels,
  directions,
  sortKeys,
  sortLabels,
  sortPhotos,
  useStoredSort,
} from "./sorting";
import { stripTargets } from "./strip-targets";
import { deeperFrom, upFrom, type View, worksIn } from "./views";
import { cardName, editLabel, kindLabel, plural } from "./wording";
import { requestZoom, Zoomable } from "./zoomable";

const statusInterval = 2_000;
const manyRemovals = 10;

interface Editing {
  photo: PhotoView;
  photoIds: number[];
  initial: PhotoEdit;
}

type Dialog = { kind: "library"; form: LibraryForm };

const repeatDelay = 250;
const repeatInterval = 90;
const noticeShown = 4000;
const stripPage = 8;
const repeating = new Set<Action>([
  "pageDown",
  "pageUp",
  "next",
  "previous",
  "down",
  "up",
  "nextGroup",
  "previousGroup",
]);

const moves = new Set<Action>([
  "lineStart",
  "lineEnd",
  "pageDown",
  "pageUp",
  "next",
  "previous",
  "down",
  "up",
  "nextGroup",
  "previousGroup",
  "first",
  "last",
]);

export function App() {
  const [libraries, setLibraries] = useState<LibrariesView | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [settings, setSettings] = useState<SettingsSection | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const reloadLibraries = useCallback(async () => {
    try {
      setLibraries(await fetchLibraries());
      setProblem(null);
    } catch (error) {
      setProblem(messageOf(error));
    }
  }, []);

  useEffect(() => {
    void reloadLibraries();
  }, [reloadLibraries]);

  const chooseLibraryFolder = useCallback(async () => {
    try {
      const folder = await pickFolder(null);
      if (folder) {
        setDialog({
          kind: "library",
          form: { folder, makesCopies: true },
        });
      }
    } catch (error) {
      setProblem(messageOf(error));
    }
  }, []);

  const switchTo = useCallback(
    async (folder: string) => {
      const known = libraries?.libraries.find(
        (library) => library.folder === folder,
      );
      try {
        await openLibrary({
          folder,
          makesCopies: known?.makesCopies ?? true,
        });
        await reloadLibraries();
      } catch (error) {
        setProblem(messageOf(error));
      }
    },
    [libraries, reloadLibraries],
  );

  if (libraries === null) {
    return <p className="empty">{problem ?? "Starting"}</p>;
  }

  const current = libraries.libraries.find(
    (library) => library.folder === libraries.current,
  );

  const dialogs = dialog && (
    <DialogHost
      dialog={dialog}
      libraries={libraries}
      setDialog={setDialog}
      reload={reloadLibraries}
    />
  );

  if (!current) {
    const isFirstTime = libraries.libraries.length === 0;
    return (
      <main className="welcome">
        <section className="welcome-intro">
          <img className="welcome-mark" src="/lightbox.svg" alt="" />
          <h1>Lightbox</h1>
          <p className="lede">
            Import photos from a camera card, pick the keepers, then edit and
            export them.
          </p>
          <button
            type="button"
            className={isFirstTime ? "primary welcome-start" : "welcome-start"}
            onClick={() => void chooseLibraryFolder()}
          >
            {isFirstTime ? "Choose a library folder…" : "Open another folder…"}
          </button>
          {problem && <p role="alert">{problem}</p>}
        </section>
        {isFirstTime ? (
          <ol className="welcome-steps">
            <li>
              <strong>Choose a library folder</strong>
              <span>Imported photos go here. The card is never changed.</span>
            </li>
            <li>
              <strong>Insert a card and import</strong>
              <span>
                Bursts are grouped and the sharpest frame is suggested.
              </span>
            </li>
            <li>
              <strong>Pick, edit and export</strong>
              <span>Press ? to see every key.</span>
            </li>
          </ol>
        ) : (
          <section className="welcome-libraries">
            <h2 className="welcome-heading">Your libraries</h2>
            <LibraryList
              libraries={libraries.libraries}
              current={null}
              home={libraries.home}
              onOpen={(folder) => void switchTo(folder)}
            />
          </section>
        )}
        {dialogs}
      </main>
    );
  }

  return (
    <>
      <Workspace
        key={current.folder}
        libraries={libraries}
        onLibrariesChange={reloadLibraries}
        libraryName={current.name}
        onSwitch={(folder) => void switchTo(folder)}
        onNewLibrary={() => void chooseLibraryFolder()}
        onSettings={setSettings}
        isDialogOpen={dialog !== null || settings !== null}
        outerProblem={problem}
      />
      {dialogs}
      {settings && (
        <Settings
          section={settings}
          onSection={setSettings}
          onClose={() => setSettings(null)}
          libraries={libraries}
          current={current}
          reload={reloadLibraries}
        />
      )}
    </>
  );
}

function DialogHost({
  dialog,
  libraries,
  setDialog,
  reload,
}: {
  dialog: Dialog;
  libraries: LibrariesView;
  setDialog: (dialog: Dialog | null) => void;
  reload: () => Promise<void>;
}) {
  const close = () => setDialog(null);
  switch (dialog.kind) {
    case "library":
      return (
        <LibraryDialog
          initial={dialog.form}
          copies={libraries.copies}
          home={libraries.home}
          onClose={close}
          onSave={async (form) => {
            await openLibrary(form);
            await reload();
            close();
          }}
        />
      );
  }
}

interface WorkspaceProps {
  libraries: LibrariesView;
  onLibrariesChange: () => Promise<void>;
  libraryName: string;
  onSwitch: (folder: string) => void;
  onNewLibrary: () => void;
  onSettings: (section: SettingsSection) => void;
  isDialogOpen: boolean;
  outerProblem: string | null;
}

function Workspace({
  libraries,
  onLibrariesChange,
  libraryName,
  onSwitch,
  onNewLibrary,
  onSettings,
  isDialogOpen,
  outerProblem,
}: WorkspaceProps) {
  const keys = libraries.keys;
  const makesCopies =
    libraries.libraries.find((library) => library.folder === libraries.current)
      ?.makesCopies ?? true;
  const [loaded, setPhotos] = useState<PhotoView[]>([]);
  const [sort, setSort] = useStoredSort();
  const [isSortOpen, setSortOpen] = useState(false);
  const photos = useMemo(() => sortPhotos(loaded, sort), [loaded, sort]);
  const [status, setStatus] = useState<LibraryStatus | null>(null);
  const [initial] = useState(() => placeFrom(location.search));
  const [rating, setRating] = useState<RatingFilter>(initial.filter);
  const [chosen, setChosen] = useState<Facets>(initial.facets);
  const [showsFilters, setShowsFilters] = useState(isFiltered(initial.facets));
  const filter = useMemo<Where>(
    () => ({ rating, facets: chosen }),
    [rating, chosen],
  );
  const [currentId, setCurrentId] = useState<number | null>(null);
  const linkedPhoto = useRef(initial.photo);
  const [view, setView] = useState<View>(initial.view);
  const [selection, setSelection] = useState<number[]>([]);
  const [compared, setCompared] = useState<number[] | null>(null);
  const cleared = useRef<number[]>([]);
  const previousSelection = useRef<number[]>([]);
  const run = useRef<Run | null>(null);
  const extending = useRef<Run | null>(null);
  const order = useRef<number[]>([]);
  const [copied, setCopied] = useState<EditChanges | null>(null);
  const previousView = useRef<View>("grid");
  const [held, setHeld] = useState<Held>(nothingHeld);
  const [zooming, setZooming] = useState<Zooming>(null);
  const [zoomResets, setZoomResets] = useState(0);
  const [gridSize, setGridSize] = useStoredGridSize();
  const zoomKey = useRef<string | null>(null);
  const mode = modeFor(held, view);

  useEffect(() => {
    const track = (event: KeyboardEvent | PointerEvent) =>
      setHeld((current) => {
        const next = {
          alt: event.altKey,
          shift: event.shiftKey,
          control: event.ctrlKey,
        };
        return current.alt === next.alt &&
          current.shift === next.shift &&
          current.control === next.control
          ? current
          : next;
      });
    const release = () => setHeld(nothingHeld);
    const tracked = ["keydown", "keyup", "pointermove", "pointerdown"] as const;
    for (const type of tracked) window.addEventListener(type, track);
    window.addEventListener("blur", release);
    window.addEventListener("focus", release);
    return () => {
      for (const type of tracked) window.removeEventListener(type, track);
      window.removeEventListener("blur", release);
      window.removeEventListener("focus", release);
    };
  }, []);
  const [showsBefore, setShowsBefore] = useState(false);
  const [showsRaw, setShowsRaw] = useState(false);
  const [showsClipping, setShowsClipping] = useState(false);
  const [showsInfo, setShowsInfo] = useState(true);
  const [showsActivity, setShowsActivity] = useState(false);
  const [isMenuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [confirmingRemovals, setConfirmingRemovals] = useState<number | null>(
    null,
  );
  const [exportingOnce, setExportingOnce] = useState<number[] | null>(null);
  const [confirmingRefine, setConfirmingRefine] = useState<{
    model: string;
    photos: number;
  } | null>(null);
  const [confirmingAsk, setConfirmingAsk] = useState<{
    model: string;
    groups: number;
  } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [connection, setConnection] = useState<string | null>(null);
  const knownState = useRef("");
  const closeMenuAnd = (action: () => void) => {
    setMenuOpen(false);
    action();
  };
  const wasImporting = useRef(false);

  useEffect(() => {
    if (notice === null) return;
    const timer = window.setTimeout(() => setNotice(null), noticeShown);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const attempt = useCallback(async (action: () => Promise<void>) => {
    try {
      await action();
      setProblem(null);
    } catch (error) {
      setProblem(messageOf(error));
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const next = await fetchStatus();
      setStatus(next);
      const state = JSON.stringify([
        next.files,
        next.exporting?.writes,
        next.refining?.waiting,
        next.asking?.waiting,
        next.measuring.waiting,
        next.reading.waiting,
      ]);
      if (state !== knownState.current) {
        setPhotos(orderForGrid(await fetchPhotos()));
        knownState.current = state;
      }
      setConnection(null);
    } catch (error) {
      setConnection(messageOf(error));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), statusInterval);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    const importing = isImporting(status);
    if (importing && !wasImporting.current) setShowsActivity(true);
    wasImporting.current = importing;
  }, [status]);

  const current =
    photos.find((photo) => photo.id === currentId && matches(photo, filter)) ??
    photos.find((photo) => photo.id === currentId) ??
    photos.find((photo) => photo.id === neighbour(photos, null, 1, filter));

  const shownName = current ? timedName(current) : null;
  useEffect(() => {
    if (photos.length === 0) return;
    const linked = linkedPhoto.current;
    if (linked !== null) {
      linkedPhoto.current = null;
      const found = photos.find((photo) => timedName(photo) === linked);
      if (found) return setCurrentId(found.id);
    }
    const search = searchOf({
      view,
      filter: rating,
      facets: chosen,
      photo: shownName,
    });
    if (search !== location.search) history.replaceState(null, "", search);
  }, [rating, chosen, photos, shownName, view]);

  const show = useCallback((photoId: number) => {
    setCurrentId(photoId);
    setShowsBefore(false);
    const from = extending.current;
    if (from) setSelection(extended(from, order.current, photoId));
  }, []);

  const burst = useMemo(
    () => (current ? groupMembers(photos, current) : []),
    [photos, current],
  );
  const members = useMemo(
    () => burst.filter((photo) => matchesFacets(photo, chosen)),
    [burst, chosen],
  );
  const comparing = useMemo(
    () =>
      compared === null
        ? burst
        : photos.filter(({ id }) => compared.includes(id)),
    [compared, burst, photos],
  );
  const steps = useMemo(
    () => comparing.filter((photo) => matchesFacets(photo, chosen)),
    [comparing, chosen],
  );

  const sections = useMemo(
    () =>
      gridSections(
        photos.filter((photo) => matches(photo, filter)),
        photos,
      ),
    [photos, filter],
  );
  const shown = useMemo(
    () =>
      sections.flatMap((section) =>
        section.kind === "photo" ? [section.photo] : section.members,
      ),
    [sections],
  );
  order.current = (view === "compare" ? comparing : shown).map(({ id }) => id);

  const move = useCallback(
    (step: 1 | -1, from: PhotoView | undefined = current) => {
      const next =
        view === "compare" && from
          ? stepInGroup(steps, from.id, step)
          : neighbour(photos, from?.id ?? null, step, filter);
      if (next !== null) show(next);
    },
    [photos, current, steps, filter, show, view],
  );

  const change = useCallback(
    (photoId: number, changes: Partial<PhotoView>) =>
      setPhotos((all) =>
        all.map((photo) =>
          photo.id === photoId ? { ...photo, ...changes } : photo,
        ),
      ),
    [],
  );

  const saving = useRef<Promise<unknown>>(Promise.resolve());

  const rate = useCallback(
    (photo: PhotoView, rating: Rating | null, thenNext: boolean) => {
      change(photo.id, { rating });
      show(photo.id);
      if (thenNext) move(1, photo);
      const saved = saveRating(photo.id, rating);
      saving.current = saved.catch(() => {});
      void saved.catch((error) => {
        change(photo.id, { rating: photo.rating });
        show(photo.id);
        setProblem(
          `Could not save the rating of ${photo.name}. ${messageOf(error)}`,
        );
      });
    },
    [change, move, show],
  );

  const applyEdit = useCallback(
    (photo: PhotoView, request: EditRequest) =>
      attempt(async () => {
        const { source } = await saveEdit(photo.id, request);
        change(photo.id, {
          editSource: source,
          editVersion: photo.editVersion + 1,
        });
        setEditing(null);
      }),
    [attempt, change],
  );

  const openEditor = useCallback(
    (photo: PhotoView) =>
      attempt(async () => {
        const photoIds = actsOn(selection, photo.id);
        show(photo.id);
        setEditing({ photo, photoIds, initial: await fetchEdit(photo.id) });
      }),
    [attempt, selection, show],
  );

  const saveEditing = useCallback(
    (photoIds: number[], save: EditorSave) =>
      attempt(async () => {
        await saveEdits({ photoIds, ...save });
        setPhotos(orderForGrid(await fetchPhotos()));
        setEditing(null);
      }),
    [attempt],
  );

  const copyEdit = useCallback(
    (photo: PhotoView) =>
      attempt(async () => {
        setCopied(copiedEdit((await fetchEdit(photo.id)).edit));
      }),
    [attempt],
  );

  const turnPhotos = useCallback(
    (photo: PhotoView, turn: Turn) =>
      attempt(async () => {
        const photoIds = actsOn(selection, photo.id);
        await saveEdits({ photoIds, automatic: false, changes: {}, turn });
        setPhotos(orderForGrid(await fetchPhotos()));
      }),
    [attempt, selection],
  );

  const pasteEdit = useCallback(
    (photo: PhotoView) =>
      attempt(async () => {
        if (copied === null) {
          setNotice(
            `Copy an edit first, with ${keysLabel(keysFor(keys, "copyEdit"))}.`,
          );
          return;
        }
        const photoIds = actsOn(selection, photo.id);
        await saveEdits({ photoIds, automatic: false, changes: copied });
        setPhotos(orderForGrid(await fetchPhotos()));
      }),
    [attempt, copied, keys, selection],
  );

  const rateGroup = useCallback(
    (
      from: PhotoView,
      changes: RatingChange[],
      label: string,
      thenNext: boolean,
    ) => {
      const before = new Map(photos.map((photo) => [photo.id, photo.rating]));
      for (const { photoId, rating } of changes) change(photoId, { rating });
      if (thenNext) {
        const next = groupNeighbour(photos, from.id, 1, filter);
        if (next !== null) show(next);
      }
      if (changes.length === 0) return;
      const saved = saveRatings({ label, ratings: changes });
      saving.current = saved.catch(() => {});
      void saved.catch((error) => {
        for (const { photoId } of changes) {
          change(photoId, { rating: before.get(photoId) ?? null });
        }
        setProblem(`Could not save the ratings. ${messageOf(error)}`);
      });
    },
    [change, filter, photos, show],
  );

  const setLocation = useCallback(
    (photoIds: number[], place: Coordinates | null) =>
      attempt(async () => {
        const location = place && {
          latitude: place.latitude,
          longitude: place.longitude,
        };
        await saveLocations({ photoIds, location });
        setPhotos(orderForGrid(await fetchPhotos()));
      }),
    [attempt],
  );

  const undoOrRedo = useCallback(
    (direction: "undo" | "redo") =>
      attempt(async () => {
        await saving.current;
        const reverted = await revert(direction);
        if (reverted === null) return;
        setPhotos(orderForGrid(await fetchPhotos()));
        const [first] = reverted.photoIds;
        if (first !== undefined) show(first);
      }),
    [attempt, show],
  );

  const openSort = useCallback(() => {
    setSortOpen(true);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(
          '.menu:has(> .sort-button) [aria-checked="true"]',
        )
        ?.focus(),
    );
  }, []);

  const showRating = useCallback((next: RatingFilter) => {
    setRating(next);
    setCurrentId(null);
    setSelection([]);
    setView("grid");
  }, []);

  useEffect(() => {
    if (selection.length === 0 && previousSelection.current.length > 0) {
      cleared.current = previousSelection.current;
    }
    previousSelection.current = selection;
  }, [selection]);

  useEffect(() => {
    if (view !== "compare") setCompared(null);
  }, [view]);

  const act = useCallback(
    (action: Action) => {
      if (action === "help") return onSettings("keys");
      if (action === "selectAll") {
        setSelection(shown.map(({ id }) => id));
        return setView("grid");
      }
      if (action === "toggleSelected") {
        if (current) setSelection(toggled(selection, current.id));
        return;
      }
      if (action === "reselect") {
        const restored = cleared.current.filter((id) =>
          photos.some((photo) => photo.id === id),
        );
        cleared.current = selection;
        setSelection(restored);
        const last = restored.at(-1);
        if (last !== undefined && current && !restored.includes(current.id)) {
          show(last);
        }
        return;
      }
      if (action === "undo") return void undoOrRedo("undo");
      if (action === "redo") return void undoOrRedo("redo");
      if (action === "next") return move(1);
      if (action === "previous") return move(-1);
      const lines = view === "compare" ? ".candidates" : ".grid";
      if (action === "down" || action === "up") {
        const step = action === "down" ? 1 : -1;
        if (!current) return move(step);
        const below =
          verticalNeighbour(lines, current.id, step) ??
          (view === "compare"
            ? groupNeighbour(photos, current.id, step, filter)
            : null);
        return void (below !== null && show(below));
      }
      if (action === "lineStart" || action === "lineEnd") {
        const end =
          view === "loupe" || !current
            ? endOf(photos, action === "lineStart" ? "first" : "last", filter)
            : rowEnd(
                lines,
                current.id,
                action === "lineStart" ? "start" : "end",
              );
        return void (end !== null && show(end));
      }
      if (action === "pageDown" || action === "pageUp") {
        const step = action === "pageDown" ? 1 : -1;
        const to =
          view === "loupe" || !current
            ? stepsAway(photos, current?.id ?? null, step, stripPage, filter)
            : pageNeighbour(lines, current.id, step);
        return void (to !== null && show(to));
      }
      if (action === "nextGroup" || action === "previousGroup") {
        const next = groupNeighbour(
          photos,
          current?.id ?? null,
          action === "nextGroup" ? 1 : -1,
          filter,
        );
        return void (next !== null && show(next));
      }
      if (action === "filterBar") return setShowsFilters((shown) => !shown);
      if (action === "sortMenu") return openSort();
      const tab = filters.find((option) => option.action === action);
      if (tab) return showRating(tab.filter);
      if (action === "first" || action === "last") {
        const end = endOf(photos, action, filter);
        return void (end !== null && show(end));
      }
      const views: Partial<Record<Action, View>> = {
        grid: "grid",
        loupe: "loupe",
        compare: "compare",
      };
      const goTo = (next: View) => {
        if (next !== view) previousView.current = view;
        setView(next);
      };
      if (
        action === "compare" &&
        view !== "compare" &&
        current &&
        selection.length > 1 &&
        selection.includes(current.id)
      ) {
        setCompared(selection);
        return goTo("compare");
      }
      const wanted = views[action];
      if (wanted) return goTo(wanted === view ? previousView.current : wanted);
      if (action === "back") {
        if (isMenuOpen) return setMenuOpen(false);
        if (isSortOpen) return setSortOpen(false);
        if (showsActivity) return setShowsActivity(false);
        if (selection.length > 0) return setSelection([]);
        const up = upFrom(view, members.length > 1);
        return up === null ? undefined : goTo(up);
      }
      if (action === "deeper") {
        const down = deeperFrom(view, members.length > 1);
        return down === null ? undefined : goTo(down);
      }
      if (action === "info") return setShowsInfo((shown) => !shown);
      if (action === "clipping") return setShowsClipping((shown) => !shown);
      if (action === "play") return playOrPause();
      if (action === "zoomFit") return requestZoom("fit");
      if (action === "zoomActual") return requestZoom("actual");
      if (action === "largerPhotos") return setGridSize(stepSize(gridSize, 1));
      if (action === "smallerPhotos")
        return setGridSize(stepSize(gridSize, -1));
      if (action === "zoomReset") return setZoomResets((count) => count + 1);
      if (!current) return;
      if (action === "exportOnce") {
        const chosen = photos.filter(
          ({ id, kind }) =>
            kind === "jpeg" && actsOn(selection, current.id).includes(id),
        );
        if (chosen.length === 0) return setNotice(notEditable(current));
        return setExportingOnce(chosen.map(({ id }) => id));
      }
      if (
        current.kind !== "jpeg" &&
        (
          [
            "beforeAfter",
            "edit",
            "copyEdit",
            "pasteEdit",
            "editOnOff",
            "rotateLeft",
            "rotateRight",
            "flip",
          ] as const
        ).some((editing) => editing === action)
      ) {
        return setNotice(notEditable(current));
      }
      if (action === "beforeAfter") return setShowsBefore((shown) => !shown);
      if (action === "raw") {
        if (current.hasRaw) setShowsRaw((shown) => !shown);
        return;
      }
      if (action === "edit") return void openEditor(current);
      const turn = turns[action];
      if (turn) return void turnPhotos(current, turn);
      if (action === "copyEdit") return void copyEdit(current);
      if (action === "pasteEdit") return void pasteEdit(current);
      if (action === "editOnOff") {
        return void applyEdit(current, {
          source: current.editSource === "original" ? "restored" : "original",
        });
      }
      const single = ratingActions[action];
      if (single && selection.length > 1 && selection.includes(current.id)) {
        const chosen = photos.filter(({ id }) => selection.includes(id));
        const rating =
          !single.thenNext &&
          chosen.every((photo) => photo.rating === single.rating)
            ? null
            : single.rating;
        rateGroup(
          current,
          chosen.map(({ id }) => ({ photoId: id, rating })),
          `Rating ${chosen.length} photos`,
          false,
        );
        return;
      }
      if (single) {
        const toggled =
          !single.thenNext && current.rating === single.rating
            ? null
            : single.rating;
        return rate(current, toggled, single.thenNext);
      }
      const grouped = groupActions[action];
      if (grouped) {
        rateGroup(
          current,
          groupRatings(members, current, grouped.action),
          grouped.label,
          grouped.thenNext,
        );
      }
    },
    [
      onSettings,
      applyEdit,
      current,
      isMenuOpen,
      isSortOpen,
      openSort,
      showsActivity,
      filter,
      members,
      move,
      openEditor,
      photos,
      rate,
      rateGroup,
      show,
      undoOrRedo,
      view,
      pasteEdit,
      shown,
      turnPhotos,
      selection,
      copyEdit,
      gridSize,
      setGridSize,
      showRating,
    ],
  );

  const perform = useCallback(
    (action: Action, withoutShift = false) => {
      const extendsRun =
        withoutShift && moves.has(action) && current && view !== "loupe";
      if (!extendsRun) run.current = null;
      else run.current ??= { anchor: current.id, base: selection };
      extending.current = extendsRun ? run.current : null;
      act(action);
      extending.current = null;
    },
    [act, current, selection, view],
  );

  const listensToKeys = !(
    editing ||
    isDialogOpen ||
    confirmingAsk ||
    confirmingRefine ||
    confirmingRemovals !== null ||
    exportingOnce !== null
  );
  const latestPerform = useRef(perform);
  latestPerform.current = perform;
  const repeatingKey = useRef<{ code: string; timer: number } | null>(null);

  const stopRepeating = useCallback(() => {
    if (repeatingKey.current === null) return;
    clearTimeout(repeatingKey.current.timer);
    clearInterval(repeatingKey.current.timer);
    repeatingKey.current = null;
  }, []);

  useEffect(() => {
    const release = (event: KeyboardEvent) => {
      if (event.code === repeatingKey.current?.code) stopRepeating();
      if (event.code === zoomKey.current) {
        zoomKey.current = null;
        setZooming(null);
      }
    };
    const leave = () => {
      stopRepeating();
      zoomKey.current = null;
      setZooming(null);
    };
    window.addEventListener("keyup", release);
    window.addEventListener("blur", leave);
    return () => {
      window.removeEventListener("keyup", release);
      window.removeEventListener("blur", leave);
      stopRepeating();
    };
  }, [stopRepeating]);

  const startedSequence = useRef<string | null>(null);
  useEffect(() => {
    if (!listensToKeys) return stopRepeating();
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement) return;
      const chord = chordOf(event);
      if (chord === null) return;
      const started = startedSequence.current;
      startedSequence.current = null;
      const typed = typedOf(event);
      const found = [
        ...(started === null ? [] : actionsFor(keys, `${started} ${chord}`)),
        ...actionsFor(keys, chord),
        ...(typed === null ? [] : actionsFor(keys, typed)),
      ].find((candidate) => worksIn(candidate.action, view));
      if (found === undefined) {
        const starts = sequencesFrom(keys, chord).some((each) =>
          worksIn(each, view),
        );
        if (!starts) return;
        event.preventDefault();
        startedSequence.current = chord;
        return;
      }
      event.preventDefault();
      if (event.repeat) return;
      setNotice(null);
      const { action, withoutShift } = found;
      if (action === "zoomHere" || action === "zoomGroup") {
        zoomKey.current = event.code;
        return setZooming(action === "zoomHere" ? "photo" : "group");
      }
      perform(action, withoutShift);
      if (!repeating.has(action)) return;
      stopRepeating();
      const code = event.code;
      const timer = window.setTimeout(() => {
        if (repeatingKey.current?.code !== code) return;
        repeatingKey.current.timer = window.setInterval(
          () => latestPerform.current(action, withoutShift),
          repeatInterval,
        );
      }, repeatDelay);
      repeatingKey.current = { code, timer };
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keys, listensToKeys, perform, stopRepeating, view]);

  const work = currentWork(status);
  const empty = (
    <Empty
      photos={photos.length}
      files={status?.files ?? 0}
      card={status?.cards[0]?.path ?? null}
      onImport={(card) => void attempt(() => startImport(card))}
      onOpenFiles={() => setShowsActivity(true)}
      onShowAll={() => {
        setRating("all");
        setChosen({});
      }}
    />
  );
  const showsRawNow =
    showsRaw && current?.hasRaw === true && current.kind === "jpeg";
  const imageUrl = current
    ? showsRawNow
      ? rawUrl(current)
      : showsBefore
        ? originalUrl(current)
        : editedUrl(current)
    : null;
  const pixels = usePixels(view === "loupe" && !editing ? imageUrl : null);
  const next = photos.find(
    (photo) => photo.id === neighbour(photos, current?.id ?? null, 1, filter),
  );
  const shownProblem = connection ?? problem ?? outerProblem;

  return (
    <KeysContext.Provider value={keys}>
      <main
        className="workspace"
        data-info={showsInfo && view === "loupe" && !editing ? "" : undefined}
        data-activity={showsActivity ? "" : undefined}
      >
        <header className="topbar">
          <span className="brand">
            <img src="/lightbox-small.svg" alt="" />
            <span className="brand-name">Lightbox</span>
          </span>
          <Menu
            className="library-button"
            label={
              <>
                <span className="shown-library">{libraryName}</span>
                <Chevron />
              </>
            }
            isOpen={isMenuOpen}
            onOpenChange={setMenuOpen}
          >
            <h3 className="menu-heading">Libraries</h3>
            <LibraryList
              libraries={libraries.libraries}
              current={libraries.current}
              home={libraries.home}
              onOpen={(folder) => {
                setMenuOpen(false);
                onSwitch(folder);
              }}
            />
            <hr />
            <MenuItem onSelect={() => closeMenuAnd(onNewLibrary)}>
              Open another folder…
            </MenuItem>
            <hr />
            <MenuItem
              onSelect={() => closeMenuAnd(() => onSettings("library"))}
            >
              Library settings…
            </MenuItem>
            <MenuItem onSelect={() => closeMenuAnd(() => onSettings("copies"))}>
              Copies…
            </MenuItem>
            <MenuItem onSelect={() => closeMenuAnd(() => onSettings("model"))}>
              Model…
            </MenuItem>
            <MenuItem onSelect={() => closeMenuAnd(() => onSettings("keys"))}>
              Keys…
            </MenuItem>
          </Menu>

          <nav className="filters" aria-label="Rating">
            {filters.map((option) => (
              <button
                key={option.filter}
                type="button"
                title={option.label}
                disabled={editing !== null}
                aria-pressed={option.filter === rating}
                onClick={(event) => {
                  showRating(option.filter);
                  event.currentTarget.blur();
                }}
              >
                {option.filter === "unrated" ? (
                  <UnratedIcon />
                ) : (
                  option.filter !== "all" && (
                    <RatingIcon rating={option.filter} decorative />
                  )
                )}
                <span
                  className={
                    option.filter === "all" ? undefined : "hidden-word"
                  }
                >
                  {option.label}
                </span>
                <span className="count">
                  {count(photos, { rating: option.filter, facets: chosen })}
                </span>
                {held.control &&
                  !held.alt &&
                  !held.shift &&
                  option.filter !== rating && (
                    <kbd className="tab-key">
                      {keyInMode(keys, option.action, held)}
                    </kbd>
                  )}
              </button>
            ))}
          </nav>

          <button
            type="button"
            className="filter-toggle"
            title="Filters"
            aria-expanded={showsFilters}
            data-active={isFiltered(chosen) || undefined}
            disabled={editing !== null}
            onClick={(event) => {
              setShowsFilters((shown) => !shown);
              event.currentTarget.blur();
            }}
          >
            <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2 3h12l-4.5 5.5V13l-3 1.5v-6z" />
            </svg>
            <span className="hidden-word">Filters</span>
            {isFiltered(chosen) && (
              <span className="count">
                {Object.values(chosen).flat().length}
              </span>
            )}
            <Chevron />
          </button>

          <Menu
            className="sort-button"
            title={`Sort: ${sortLabels[sort.by]}, ${directionLabels[sort.by][sort.direction].toLowerCase()}`}
            label={
              <>
                <SortIcon by={sort.by} />
                <span className="hidden-word">
                  Sort: {sortLabels[sort.by]},{" "}
                  {directionLabels[sort.by][sort.direction]}
                </span>
                <Chevron />
              </>
            }
            isOpen={isSortOpen}
            onOpenChange={setSortOpen}
          >
            {sortKeys.map((by) => (
              <MenuChoice
                key={by}
                checked={by === sort.by}
                onSelect={() => setSort({ ...sort, by })}
              >
                {sortLabels[by]}
              </MenuChoice>
            ))}
            <hr />
            {directions.map((direction) => (
              <MenuChoice
                key={direction}
                checked={direction === sort.direction}
                onSelect={() => setSort({ ...sort, direction })}
              >
                {directionLabels[sort.by][direction]}
              </MenuChoice>
            ))}
          </Menu>

          {work && (
            <span className="work-caption" role="status">
              {workCaption(work)}
            </span>
          )}
          {view === "grid" && editing === null && (
            <fieldset className="segmented grid-sizes" aria-label="Photo size">
              {gridSizes.map((size) => (
                <button
                  key={size}
                  type="button"
                  aria-pressed={size === gridSize}
                  aria-label={gridSizeLabels[size]}
                  title={gridSizeLabels[size]}
                  onClick={() => setGridSize(size)}
                >
                  <span className={`size-mark ${size}`} />
                </button>
              ))}
            </fieldset>
          )}
          <fieldset className="segmented" aria-label="View">
            <button
              type="button"
              aria-pressed={view === "grid"}
              disabled={editing !== null}
              onClick={() => setView("grid")}
            >
              Grid
              <Shortcut action="grid" />
            </button>
            <button
              type="button"
              aria-pressed={view === "compare"}
              disabled={editing !== null}
              onClick={() => setView("compare")}
            >
              Compare
              <Shortcut action="compare" />
            </button>
            <button
              type="button"
              aria-pressed={view === "loupe"}
              disabled={editing !== null}
              onClick={() => setView("loupe")}
            >
              Photo
              <Shortcut action="loupe" />
            </button>
          </fieldset>

          <button
            type="button"
            className="activity-button"
            aria-pressed={showsActivity}
            data-attention={needsAttention(status) || undefined}
            onClick={() => setShowsActivity((shown) => !shown)}
          >
            Files
          </button>
          {work && (
            <progress
              className="work-progress"
              aria-hidden="true"
              value={work.total > 0 ? work.done : undefined}
              max={work.total || 1}
            />
          )}
        </header>
        {showsFilters && editing === null && (
          <FilterBar
            photos={photos.filter((photo) => matchesRating(photo, rating))}
            chosen={chosen}
            onChange={(next) => {
              setChosen(next);
              setCurrentId(null);
              setSelection([]);
            }}
          />
        )}

        {shownProblem && (
          <p className="banner" role="alert">
            {shownProblem}
          </p>
        )}
        {notice && (
          <p className="banner notice" role="status">
            {notice}
          </p>
        )}

        <div className="body">
          {editing ? (
            <Editor
              photo={editing.photo}
              count={editing.photoIds.length}
              initial={editing.initial}
              presets={libraries.presets}
              presetsManaged={libraries.managedSettings !== null}
              model={status?.refining ?? null}
              onSave={(save) => void saveEditing(editing.photoIds, save)}
              onCancel={() => setEditing(null)}
              onSavePreset={async (preset) => {
                await savePreset(preset);
                await onLibrariesChange();
              }}
              onDeletePreset={async (name) => {
                await deletePreset(name);
                await onLibrariesChange();
              }}
            />
          ) : view === "grid" && sections.length === 0 ? (
            empty
          ) : view === "grid" ? (
            <Grid
              rowHeight={rowHeights[gridSize]}
              sections={sections}
              showsClipping={showsClipping}
              currentId={current?.id ?? null}
              onOpen={(photo) => {
                show(photo.id);
                setView("loupe");
              }}
              selectedIds={selection}
              onSelect={(photo, extend) => {
                const next = select(
                  { selection, currentId: current?.id ?? null },
                  shown.map(({ id }) => id),
                  photo.id,
                  extend,
                );
                run.current = null;
                setSelection(next.selection);
                if (next.currentId !== null) show(next.currentId);
              }}
            />
          ) : view === "compare" && current ? (
            <Compare
              members={comparing}
              selected={compared !== null}
              currentId={current.id}
              onSelect={(photo) => show(photo.id)}
              isShown={(photo) => matchesFacets(photo, chosen)}
              showsClipping={showsClipping}
              zooming={zooming}
              zoomResets={zoomResets}
            />
          ) : current && imageUrl ? (
            <div className="loupe">
              <Stage
                photo={current}
                imageUrl={imageUrl}
                pixels={showsClipping ? pixels : null}
                showsEdit={!showsBefore && !showsRawNow}
              />
              <Caption photo={current} shown={shown} />
              <Filmstrip
                sections={sections}
                currentId={current.id}
                targets={stripTargets(photos, current.id, filter, held)}
                labelOf={(move) =>
                  held.shift ? (mode.name ?? "") : keyInMode(keys, move, held)
                }
                onSelect={(photo) => show(photo.id)}
              />
            </div>
          ) : (
            empty
          )}

          {showsInfo && view === "loupe" && !editing && current && (
            <Dock
              photo={current}
              members={burst}
              photos={photos}
              selection={selection}
              onSetLocation={(photoIds, place) =>
                void setLocation(photoIds, place)
              }
              pixels={pixels}
              showsRaw={showsRawNow}
              showsClipping={showsClipping}
              onShowRaw={setShowsRaw}
              onShowClipping={setShowsClipping}
            />
          )}

          {showsActivity && status && (
            <Activity
              status={status}
              onImport={(card) => void attempt(() => startImport(card))}
              onOpenCard={(card) => void attempt(() => openCard(card))}
              onExport={() => {
                const removals = status.exporting?.removals ?? 0;
                if (removals >= manyRemovals) setConfirmingRemovals(removals);
                else void attempt(startExporting);
              }}
              onOpenExport={(name) => void attempt(() => openExport(name))}
              onOpenOneOff={() => void attempt(openOneOffExport)}
              onSetUp={() => onSettings(makesCopies ? "copies" : "library")}
              onRefine={() => {
                const refining = status.refining;
                if (!refining) return;
                if (refining.isLocal) void attempt(startRefining);
                else {
                  setConfirmingRefine({
                    model: refining.model,
                    photos: refining.waiting,
                  });
                }
              }}
              onAsk={() => {
                const asking = status.asking;
                if (!asking) return;
                if (asking.isLocal) void attempt(() => startAsking(null));
                else
                  setConfirmingAsk({
                    model: asking.model,
                    groups: asking.waiting,
                  });
              }}
            />
          )}
        </div>
        {confirmingRemovals !== null && (
          <RemoveExportsDialog
            removals={confirmingRemovals}
            onClose={() => setConfirmingRemovals(null)}
            onExport={() => {
              setConfirmingRemovals(null);
              void attempt(startExporting);
            }}
          />
        )}
        {exportingOnce && (
          <ExportOnceDialog
            photos={exportingOnce.length}
            initial={lastOneOff()}
            onProblem={setProblem}
            onClose={() => setExportingOnce(null)}
            onExport={(choice) => {
              const photoIds = exportingOnce;
              setExportingOnce(null);
              rememberOneOff(choice);
              void attempt(async () => {
                await startExportingOnce({ photoIds, ...choice });
                setShowsActivity(true);
              });
            }}
          />
        )}
        {confirmingRefine && (
          <RefineDialog
            model={confirmingRefine.model}
            photos={confirmingRefine.photos}
            onClose={() => setConfirmingRefine(null)}
            onRefine={() => {
              setConfirmingRefine(null);
              void attempt(startRefining);
            }}
          />
        )}
        {confirmingAsk && (
          <AskDialog
            model={confirmingAsk.model}
            groups={confirmingAsk.groups}
            onClose={() => setConfirmingAsk(null)}
            onAsk={() => {
              const groups = confirmingAsk.groups;
              setConfirmingAsk(null);
              void attempt(() => startAsking(groups));
            }}
          />
        )}
        {next && view === "loupe" && (
          <img src={editedUrl(next)} alt="" className="preload" />
        )}

        <footer className="keybar">
          {editing ? (
            <>
              <span>
                <kbd>Enter</kbd>Save
              </span>
              <span>
                <kbd>Esc</kbd>Cancel
              </span>
              <span>
                <kbd>B</kbd>Before
              </span>
              <span className="note">Double-click a slider to reset it</span>
              {editing.photoIds.length > 1 && (
                <span className="state">
                  Editing {editing.photoIds.length} photos
                </span>
              )}
            </>
          ) : (
            <>
              {mode.name && (
                <span className="mode">
                  <kbd>{mode.name}</kbd>
                </span>
              )}
              {mode.entries.map(({ action, label }) => (
                <span key={action}>
                  <kbd>{keyInMode(keys, action, held)}</kbd>
                  {label}
                </span>
              ))}
              {mode.note && <span className="note">{mode.note}</span>}
              {mode.name === null && (
                <span className="modifiers">
                  <kbd>Shift</kbd>then next
                  <kbd>Alt</kbd>group
                </span>
              )}
              {copied && <span className="state">Edit copied</span>}
              {selection.length > 0 && (
                <span className="state">{selection.length} selected</span>
              )}
              {current && showsBefore && (
                <span className="state">Showing before</span>
              )}
              {current && showsRawNow && (
                <span className="state">Showing RAW</span>
              )}
            </>
          )}
        </footer>
      </main>
    </KeysContext.Provider>
  );
}

function playOrPause() {
  const video = document.querySelector<HTMLVideoElement>(".stage-photo video");
  if (!video) return;
  if (video.paused) void video.play();
  else video.pause();
}

function Caption({ photo, shown }: { photo: PhotoView; shown: PhotoView[] }) {
  const position = shown.findIndex(({ id }) => id === photo.id);
  return (
    <p className="stage-caption">
      <RatingIcon rating={photo.rating} />
      <span className="stage-rating">{ratingLabel(photo.rating)}</span>
      <span className="mono">{photo.name}</span>
      {kindLabel(photo.kind) && <span>{kindLabel(photo.kind)}</span>}
      {editLabel(photo.editSource) && (
        <span>{editLabel(photo.editSource)}</span>
      )}
      {position >= 0 && (
        <span className="stage-position">
          {position + 1} of {shown.length}
        </span>
      )}
    </p>
  );
}

function Stage({
  photo,
  imageUrl,
  pixels,
  showsEdit,
}: {
  photo: PhotoView;
  imageUrl: string;
  pixels: ImageData | null;
  showsEdit: boolean;
}) {
  return (
    <figure className="stage-photo" data-rating={photo.rating ?? "unrated"}>
      {photo.kind === "video" ? (
        <video
          key={photo.id}
          src={videoUrl(photo)}
          poster={imageUrl}
          controls
          tabIndex={-1}
          onFocus={(event) => event.currentTarget.blur()}
          aria-label={photo.name}
        >
          <track kind="captions" />
        </video>
      ) : (
        <Zoomable
          aspect={aspectOf(photo, showsEdit)}
          natural={
            photo.measurement &&
            turnedSize(photo.measurement, showsEdit ? photo.rotation : 0)
          }
          preview={imageUrl}
          resetKey={photo.id}
        >
          <img src={imageUrl} alt={photo.name} />
          {pixels && <ClippingMask pixels={pixels} />}
        </Zoomable>
      )}
    </figure>
  );
}

const oneOffKey = "lightbox.exportOnce";

function lastOneOff(): OneOffChoice {
  const fallback = { folder: "", longestSide: 2048, quality: 85 };
  try {
    return {
      ...fallback,
      ...JSON.parse(localStorage.getItem(oneOffKey) ?? "{}"),
    };
  } catch {
    return fallback;
  }
}

function rememberOneOff(choice: OneOffChoice): void {
  localStorage.setItem(oneOffKey, JSON.stringify(choice));
}

const turns: Partial<Record<Action, Turn>> = {
  rotateLeft: turnLeft,
  rotateRight: turnRight,
  flip: flipAcross,
};

function notEditable(photo: PhotoView): string {
  return photo.kind === "video"
    ? "Videos cannot be edited."
    : "Photos without a JPEG cannot be edited.";
}

function Empty({
  photos,
  files,
  card,
  onImport,
  onOpenFiles,
  onShowAll,
}: {
  photos: number;
  files: number;
  card: string | null;
  onImport: (card: string) => void;
  onOpenFiles: () => void;
  onShowAll: () => void;
}) {
  if (photos > 0) {
    return (
      <section className="empty">
        <h2>No photos match</h2>
        <button type="button" onClick={onShowAll}>
          Show all
        </button>
      </section>
    );
  }
  if (files > 0) {
    return (
      <section className="empty">
        <h2>{plural(files, "file")}, but none Lightbox can show</h2>
      </section>
    );
  }
  return (
    <section className="empty">
      <h2>No photos yet</h2>
      {card ? (
        <button
          type="button"
          className="primary"
          onClick={() => onImport(card)}
        >
          Import from {cardName(card)}
        </button>
      ) : (
        <>
          <p>Insert a camera card to import photos.</p>
          <button type="button" onClick={onOpenFiles}>
            Open Files
          </button>
        </>
      )}
    </section>
  );
}
