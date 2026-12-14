import { describe, expect, it } from "vitest";
import type { PhotoView } from "../shared/api";
import {
  aperture,
  cardName,
  copiesSummary,
  duration,
  editLabel,
  exportSizes,
  gapLabel,
  groupCaption,
  groupSpanLabel,
  homePath,
  kindLabel,
  modelName,
  percent,
  pickLabel,
  plural,
  rankLabel,
  shutter,
  size,
} from "./wording";

describe("plural", () => {
  it("uses the singular for one", () => {
    expect(plural(1, "file")).toBe("1 file");
    expect(plural(0, "file")).toBe("0 files");
  });
});

describe("size", () => {
  it("uses the largest unit that keeps a whole number", () => {
    expect(size(512)).toBe("512 bytes");
    expect(size(126_000_000)).toBe("126 MB");
    expect(size(127_865_454_592)).toBe("128 GB");
  });

  it("keeps one decimal below ten", () => {
    expect(size(4_250_000)).toBe("4.3 MB");
  });
});

describe("camera values", () => {
  it("writes shutter speeds as photographers read them", () => {
    expect(shutter(0.004)).toBe("1/250 s");
    expect(shutter(2.5)).toBe("2.5 s");
    expect(aperture(2.8)).toBe("f/2.8");
    expect(aperture(8)).toBe("f/8");
  });
});

describe("duration", () => {
  it("rounds to what helps decide whether to wait", () => {
    expect(duration(0.2)).toBe("1 s");
    expect(duration(80)).toBe("1 min 20 s");
    expect(duration(3_900)).toBe("1 h 5 min");
  });
});

describe("modelName", () => {
  it("names a Claude model by its family", () => {
    expect(modelName("claude-haiku-5-5")).toBe("Haiku");
    expect(modelName("claude-opus-5-5")).toBe("Opus");
  });

  it("drops the tag and the vendor path of other models", () => {
    expect(modelName("qwen2.5vl:3b")).toBe("qwen2.5vl");
    expect(modelName("google/gemma-4-12b")).toBe("gemma-4-12b");
  });
});

describe("rankLabel", () => {
  it("names the sharpest frame and counts the rest", () => {
    expect(rankLabel(1, 3)).toBe("Sharpest");
    expect(rankLabel(2, 3)).toBe("2nd of 3");
    expect(rankLabel(3, 3)).toBe("3rd of 3");
    expect(rankLabel(11, 12)).toBe("11th of 12");
  });
});

describe("groupCaption", () => {
  const photo = { measurement: null } as PhotoView;
  it("leads with who picked the first frame and why", () => {
    expect(
      groupCaption(3, {
        photo,
        kind: "best",
        reason: "Sharpest face of 3",
        model: null,
      }),
    ).toBe("Auto-pick: sharpest face");
    expect(
      groupCaption(2, {
        photo,
        kind: "unsure",
        reason: "Sharpest of 2",
        model: null,
      }),
    ).toBe("Hard to tell apart, auto-pick: sharpest");
    expect(
      groupCaption(2, {
        photo,
        kind: "model",
        reason: "Eyes open",
        model: "claude-haiku-5-5",
      }),
    ).toBe("AI pick: eyes open");
  });

  it("counts the frames while nothing is measured", () => {
    expect(groupCaption(3, null)).toBe("3 frames");
  });
});

describe("gapLabel", () => {
  const minutes = (count: number) => count * 60_000;
  it("counts minutes up to an hour and a half, then hours", () => {
    expect(gapLabel({ side: "before", milliseconds: minutes(4) }, 8)).toBe(
      "Taken 4 minutes before the first of these",
    );
    expect(gapLabel({ side: "before", milliseconds: minutes(1) }, 8)).toBe(
      "Taken 1 minute before the first of these",
    );
    expect(gapLabel({ side: "after", milliseconds: minutes(90) }, 8)).toBe(
      "Taken 1.5 hours after the last of these",
    );
    expect(gapLabel({ side: "after", milliseconds: minutes(120) }, 8)).toBe(
      "Taken 2 hours after the last of these",
    );
  });

  it("speaks of one photo as this one", () => {
    expect(gapLabel({ side: "after", milliseconds: minutes(5) }, 1)).toBe(
      "Taken 5 minutes after this one",
    );
    expect(gapLabel({ side: "before", milliseconds: 5000 }, 1)).toBe(
      "Taken less than a minute before this one",
    );
  });
});

describe("groupSpanLabel", () => {
  it("names the time span of a group, with the day only when the groups span several", () => {
    expect(
      groupSpanLabel(3, "2026-12-12T11:08:51", "2026-12-12T11:08:55", false),
    ).toBe("3 photos at 11:08");
    expect(
      groupSpanLabel(11, "2026-12-12T14:02:13", "2026-12-12T14:14:40", true),
    ).toBe("11 photos on Dec 12 from 14:02 to 14:14");
    expect(
      groupSpanLabel(2, "2026-12-12T23:50:00", "2026-12-13T00:10:00", false),
    ).toBe("2 photos from Dec 12, 23:50 to Dec 13, 00:10");
    expect(groupSpanLabel(1, null, null, false)).toBe(
      "1 photo with no capture time",
    );
  });
});

describe("a folder in the home folder", () => {
  it("is shown from ~, and only when it is inside it", () => {
    expect(homePath("/home/ana/Pictures/Japan", "/home/ana")).toBe(
      "~/Pictures/Japan",
    );
    expect(homePath("/home/ana", "/home/ana")).toBe("~");
    expect(homePath("/home/anabel/Pictures", "/home/ana")).toBe(
      "/home/anabel/Pictures",
    );
    expect(homePath("/media/T7/Japan", "/home/ana")).toBe("/media/T7/Japan");
  });
});

describe("what making copies does", () => {
  const full = {
    name: "Full",
    folder: "/media/T7/Full",
    longestSide: null,
    quality: 95,
  };
  const web = { ...full, name: "Web", longestSide: 2048 };
  const home = "/home/ana";

  it("names the second disk and every export", () => {
    expect(
      copiesSummary({ mirror: "/media/T7", exports: [full, web] }, home),
    ).toBe(
      "Imports are copied to the second disk at /media/T7, and picks are exported to Full and Web.",
    );
    expect(
      copiesSummary({ exports: [full, web, { ...web, name: "Phone" }] }, home),
    ).toBe("Picks are exported to Full, Web and Phone.");
    expect(
      copiesSummary({ mirror: "/home/ana/Backup", exports: [] }, home),
    ).toBe("Imports are copied to the second disk at ~/Backup.");
  });

  it("says when nothing is set up yet", () => {
    expect(copiesSummary({ exports: [] }, home)).toBe(
      "Copies are not set up yet.",
    );
  });
});

describe("percent", () => {
  it("shows zero, a floor for tiny shares, one decimal below ten percent, then whole numbers", () => {
    expect(percent(0)).toBe("0%");
    expect(percent(0.0004)).toBe("<0.1%");
    expect(percent(0.0456)).toBe("4.6%");
    expect(percent(0.1)).toBe("10%");
    expect(percent(0.456)).toBe("46%");
  });
});

describe("kind and edit labels", () => {
  it("say nothing for the usual case and name the rest", () => {
    expect(kindLabel("jpeg")).toBeNull();
    expect(kindLabel("raw")).toBe("RAW only");
    expect(kindLabel("video")).toBe("Video");
    expect(editLabel("none")).toBeNull();
    expect(editLabel("automatic")).toBe("Auto edit");
    expect(editLabel("manual")).toBe("Edited");
    expect(editLabel("claude")).toBe("AI edit");
    expect(editLabel("original")).toBe("Edit off");
  });
});

describe("pickLabel", () => {
  it("tells a model pick from every other kind", () => {
    expect(pickLabel("model")).toBe("AI pick");
    expect(pickLabel("best")).toBe("Auto-pick");
    expect(pickLabel("unsure")).toBe("Auto-pick");
  });
});

describe("cardName", () => {
  it("is the last folder of a path, ignoring trailing slashes", () => {
    expect(cardName("/media/ana/EOS_DIGITAL")).toBe("EOS_DIGITAL");
    expect(cardName("/media/ana/EOS_DIGITAL/")).toBe("EOS_DIGITAL");
    expect(cardName("/")).toBe("/");
  });
});

describe("groupCaption with a soft face", () => {
  it("warns that the picked frame has a soft face", () => {
    const photo = {
      measurement: {
        faces: [{ left: 0, top: 0, width: 0.1, height: 0.1, focus: 0.05 }],
      },
    } as unknown as PhotoView;
    expect(
      groupCaption(2, {
        photo,
        kind: "best",
        reason: "Sharpest of 2",
        model: null,
      }),
    ).toBe("Auto-pick: sharpest, though its face is soft");
  });
});

describe("gapLabel edges", () => {
  it("rounds minutes below an hour and a half", () => {
    expect(gapLabel({ side: "before", milliseconds: 89 * 60_000 }, 2)).toBe(
      "Taken 89 minutes before the first of these",
    );
  });

  it("names a gap among the photos", () => {
    expect(gapLabel({ side: "among", milliseconds: 0 }, 2)).toBe(
      "Taken among these",
    );
  });
});

describe("rankLabel suffixes", () => {
  it("uses th for the teens and the right suffix for 21, 22 and 23", () => {
    expect(rankLabel(12, 20)).toBe("12th of 20");
    expect(rankLabel(13, 20)).toBe("13th of 20");
    expect(rankLabel(21, 30)).toBe("21st of 30");
    expect(rankLabel(22, 30)).toBe("22nd of 30");
    expect(rankLabel(23, 30)).toBe("23rd of 30");
  });
});

describe("export sizes", () => {
  it("start with full size and shrink", () => {
    const [full, ...resized] = exportSizes;
    expect(full?.value).toBeNull();
    const sides = resized.map(({ value }) => value ?? 0);
    expect([...sides].sort((a, b) => b - a)).toEqual(sides);
  });
});
