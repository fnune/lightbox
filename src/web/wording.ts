import type { Copies, PhotoKind } from "../shared/api";
import type { EditSource } from "../shared/edit";
import { hasSoftFace } from "../shared/suggestions";
import type { GroupPick, PickKind } from "./culling";
export function modelName(model: string): string {
  const [vendor, family] = model.split(/[-/:]/);
  if (vendor === "claude" && family) {
    return family.charAt(0).toUpperCase() + family.slice(1);
  }
  return model.split("/").at(-1)?.split(":")[0] ?? model;
}

export function plural(amount: number, noun: string): string {
  return `${amount} ${amount === 1 ? noun : `${noun}s`}`;
}

const units = ["bytes", "KB", "MB", "GB", "TB"];

export function size(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  const digits = unit === 0 || value >= 10 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[unit]}`;
}

export function shutter(seconds: number): string {
  if (seconds >= 1) return `${Number(seconds.toFixed(1))} s`;
  return `1/${Math.round(1 / seconds)} s`;
}

export function aperture(fNumber: number): string {
  return `f/${Number(fNumber.toFixed(1))}`;
}

export function duration(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ${Math.round(seconds % 60)} s`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export function percent(share: number): string {
  if (share === 0) return "0%";
  if (share < 0.001) return "<0.1%";
  if (share >= 0.1) return `${Math.round(share * 100)}%`;
  return `${(share * 100).toFixed(1)}%`;
}

export function rankLabel(rank: number, size: number): string {
  if (rank === 1) return "Sharpest";
  const suffix =
    rank % 10 === 1 && rank % 100 !== 11
      ? "st"
      : rank % 10 === 2 && rank % 100 !== 12
        ? "nd"
        : rank % 10 === 3 && rank % 100 !== 13
          ? "rd"
          : "th";
  return `${rank}${suffix} of ${size}`;
}

function lowercaseFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

export function kindLabel(kind: PhotoKind): string | null {
  return { jpeg: null, raw: "RAW only", video: "Video" }[kind];
}

export function editLabel(source: EditSource): string | null {
  return {
    none: null,
    automatic: "Auto edit",
    manual: "Edited",
    claude: "AI edit",
    original: "Edit off",
  }[source];
}

export function pickLabel(kind: PickKind): string {
  return kind === "model" ? "AI pick" : "Auto-pick";
}

export function groupCaption(size: number, pick: GroupPick | null): string {
  if (!pick) return plural(size, "frame");
  const reason = lowercaseFirst(pick.reason.replace(/ of \d+$/, ""));
  const soft = pick.photo.measurement && hasSoftFace(pick.photo.measurement);
  const why = `${reason}${soft ? ", though its face is soft" : ""}`;
  if (pick.kind === "model") return `AI pick: ${why}`;
  if (pick.kind === "unsure") return `Hard to tell apart, auto-pick: ${why}`;
  return `Auto-pick: ${why}`;
}

export function cardName(path: string): string {
  return path.split("/").filter(Boolean).at(-1) ?? path;
}

const months = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function dayOf(takenAt: string): string {
  const month = months[Number(takenAt.slice(5, 7)) - 1] ?? "";
  return `${month} ${Number(takenAt.slice(8, 10))}`;
}

export function groupSpanLabel(
  count: number,
  firstTakenAt: string | null,
  lastTakenAt: string | null,
  showsDay: boolean,
): string {
  const photos = plural(count, "photo");
  if (!firstTakenAt || !lastTakenAt) return `${photos} with no capture time`;
  const from = firstTakenAt.slice(11, 16);
  const to = lastTakenAt.slice(11, 16);
  const sameDay = firstTakenAt.slice(0, 10) === lastTakenAt.slice(0, 10);
  if (!sameDay)
    return `${photos} from ${dayOf(firstTakenAt)}, ${from} to ${dayOf(lastTakenAt)}, ${to}`;
  const day = showsDay ? ` on ${dayOf(firstTakenAt)}` : "";
  return from === to
    ? `${photos}${day} at ${from}`
    : `${photos}${day} from ${from} to ${to}`;
}

export function gapLabel(
  gap: { side: "before" | "after" | "among"; milliseconds: number },
  count: number,
): string {
  if (gap.side === "among") return "Taken among these";
  const minutes = Math.round(gap.milliseconds / 60_000);
  const span =
    gap.milliseconds < 60_000
      ? "less than a minute"
      : minutes < 90
        ? plural(minutes, "minute")
        : plural(Number((gap.milliseconds / 3_600_000).toFixed(1)), "hour");
  if (gap.side === "before") {
    return `Taken ${span} before ${count === 1 ? "this one" : "the first of these"}`;
  }
  return `Taken ${span} after ${count === 1 ? "this one" : "the last of these"}`;
}

export function homePath(folder: string, home: string): string {
  if (folder === home) return "~";
  return folder.startsWith(`${home}/`)
    ? `~${folder.slice(home.length)}`
    : folder;
}

export function copiesSummary(copies: Copies, home: string): string {
  const names = copies.exports.map(({ name }) => name);
  const exports =
    names.length === 0
      ? null
      : `exported to ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`}`;
  if (copies.mirror === undefined) {
    return exports === null
      ? "Nothing is set up in Copies yet."
      : `Its picks are ${exports}.`;
  }
  const mirror = `It is copied to the second disk at ${homePath(copies.mirror, home)}`;
  return exports === null
    ? `${mirror}.`
    : `${mirror}, and its picks are ${exports}.`;
}

export const exportSizes = [
  { label: "Full size", value: null },
  { label: "3840 px", value: 3840 },
  { label: "2560 px", value: 2560 },
  { label: "2048 px", value: 2048 },
  { label: "1600 px", value: 1600 },
];
