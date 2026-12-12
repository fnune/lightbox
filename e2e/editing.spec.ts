import type { Page } from "@playwright/test";
import { expect, type Lightbox, test } from "./lightbox.js";

interface Photo {
  id: number;
  name: string;
}

async function photoNamed(lightbox: Lightbox, name: string): Promise<Photo> {
  const photos: Photo[] = await (
    await fetch(`${lightbox.address}/api/photos`)
  ).json();
  const photo = photos.find((each) => each.name === name);
  if (!photo) throw new Error(`No photo ${name}.`);
  return photo;
}

async function editOf(lightbox: Lightbox, name: string) {
  const { id } = await photoNamed(lightbox, name);
  return (await fetch(`${lightbox.address}/api/photos/${id}/edit`)).json();
}

async function showAllInGrid(page: Page) {
  await page.locator(".filters button", { hasText: "All" }).click();
}

function slider(page: Page, label: string) {
  return page
    .locator(".editor-panel label", { hasText: label })
    .locator("input");
}

async function nudge(page: Page, label: string, steps: number) {
  await slider(page, label).focus();
  for (let step = 0; step < steps; step += 1) {
    await page.keyboard.press("ArrowRight");
  }
}

test("edits every selected photo at once, and undoes them together", async ({
  page,
  lightbox,
}) => {
  await showAllInGrid(page);
  await page.locator(".cell", { hasText: "DSCF0001" }).click();
  await page
    .locator(".cell", { hasText: "DSCF0003" })
    .click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".keybar")).toContainText("2 selected");
  const before = await editOf(lightbox, "DSCF0003");

  await page.keyboard.press("d");
  await expect(page.locator(".editor-heading")).toContainText(
    "Editing 2 photos",
  );
  await nudge(page, "Contrast", 10);
  await page.keyboard.press("Enter");
  await expect(page.locator(".editor")).toBeHidden();

  for (const name of ["DSCF0001", "DSCF0003"]) {
    await expect
      .poll(async () => (await editOf(lightbox, name)).edit.contrast)
      .toBeCloseTo(0.1);
  }
  expect((await editOf(lightbox, "DSCF0003")).edit.warmth).toBe(
    before.edit.warmth,
  );
  expect((await editOf(lightbox, "DSCF0002")).edit.contrast).toBe(0);

  await page.keyboard.press("Control+z");
  for (const name of ["DSCF0001", "DSCF0003"]) {
    await expect
      .poll(async () => (await editOf(lightbox, name)).edit.contrast)
      .toBe(0);
  }
});

test("leaves a photo with no edit alone when saved without a change", async ({
  page,
  lightbox,
}) => {
  await showAllInGrid(page);
  await page.locator(".cell", { hasText: "DSCF0002" }).click();
  await page.keyboard.press("d");
  await expect(page.locator(".editor")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator(".editor")).toBeHidden();
  expect((await editOf(lightbox, "DSCF0002")).source).toBe("none");
});

test("asks before Escape discards changes", async ({ page, lightbox }) => {
  await showAllInGrid(page);
  await page.locator(".cell", { hasText: "DSCF0004" }).click();
  await page.keyboard.press("d");
  await nudge(page, "Warmth", 5);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alert")).toContainText(
    "Press Escape again to discard your changes.",
  );
  await expect(page.locator(".editor")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".editor")).toBeHidden();
  expect((await editOf(lightbox, "DSCF0004")).source).toBe("none");
});

test("saves a preset and applies it to another photo", async ({
  page,
  lightbox,
}) => {
  await showAllInGrid(page);
  await page.locator(".cell", { hasText: "DSCF0005" }).click();
  await page.keyboard.press("d");
  await page.getByRole("button", { name: "Reset all" }).click();
  await nudge(page, "Saturation", 30);
  await page.getByRole("button", { name: "Save as preset…" }).click();
  await page.getByLabel("Preset name").fill("Vivid");
  await expect(
    page.getByRole("checkbox", { name: /Saturation/ }),
  ).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: /Exposure/ }),
  ).not.toBeChecked();
  await page.getByRole("checkbox", { name: /Contrast/ }).check();
  await page.getByLabel("Preset name").press("Enter");
  await expect(page.locator(".presets")).toContainText("Vivid");
  const { presets } = await (
    await fetch(`${lightbox.address}/api/libraries`)
  ).json();
  expect(presets[0].values).toEqual({ contrast: 0, saturation: 0.3 });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  await page.locator(".cell", { hasText: "DSCF0006" }).click();
  const before = await editOf(lightbox, "DSCF0006");
  await page.keyboard.press("d");
  await page
    .locator(".presets")
    .getByRole("button", { name: "Vivid", exact: true })
    .click();
  await page.keyboard.press("Enter");
  await expect
    .poll(async () => (await editOf(lightbox, "DSCF0006")).edit.saturation)
    .toBeCloseTo(0.3);
  expect((await editOf(lightbox, "DSCF0006")).edit.exposure).toBe(
    before.edit.exposure,
  );
});

test("copies one photo's edit and pastes it onto a selection", async ({
  page,
  lightbox,
}) => {
  await showAllInGrid(page);
  await page.locator(".cell", { hasText: "DSCF0007" }).click();
  await page.keyboard.press("d");
  await nudge(page, "Tint", 20);
  await page.keyboard.press("Enter");
  await expect(page.locator(".editor")).toBeHidden();
  await expect(
    page.locator(".cell", { hasText: "DSCF0007" }).locator(".edit-tag"),
  ).toHaveText("Edited");

  await page.keyboard.press("Control+Shift+c");
  await expect(page.locator(".keybar")).toContainText("Edit copied");
  await page.locator(".cell", { hasText: "DSCF0001" }).click();
  await page
    .locator(".cell", { hasText: "DSCF0002" })
    .click({ modifiers: ["ControlOrMeta"] });
  await page.keyboard.press("Control+Shift+v");

  const copied = (await editOf(lightbox, "DSCF0007")).edit;
  for (const name of ["DSCF0001", "DSCF0002"]) {
    await expect
      .poll(async () => (await editOf(lightbox, name)).edit.tint)
      .toBe(copied.tint);
    expect((await editOf(lightbox, name)).edit.exposure).toBe(copied.exposure);
  }
});

test("crops by dragging, resizes by the handles, and balances on a picked spot", async ({
  page,
  lightbox,
}) => {
  await showAllInGrid(page);
  await page.locator(".cell", { hasText: "DSCF0001" }).click();
  const before = await editOf(lightbox, "DSCF0001");
  await page.keyboard.press("d");
  const frame = page.locator(".editor .frame");
  const box = await frame.boundingBox();
  if (!box) throw new Error("No frame.");
  const at = (x: number, y: number) =>
    [box.x + box.width * x, box.y + box.height * y] as const;

  await page.mouse.move(...at(0.2, 0.2));
  await page.mouse.down();
  await page.mouse.move(...at(0.6, 0.6), { steps: 4 });
  await page.mouse.up();
  const east = page.locator('.crop-handle[data-handle="e"]');
  const handle = await east.boundingBox();
  if (!handle) throw new Error("No handle.");
  await page.mouse.move(
    handle.x + handle.width / 2,
    handle.y + handle.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(...at(0.8, 0.4), { steps: 4 });
  await page.mouse.up();

  await page.keyboard.press("w");
  await page.mouse.click(...at(0.5, 0.05));
  await expect(
    page.getByRole("button", { name: /Pick a neutral spot/ }),
  ).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Enter");
  await expect(page.locator(".editor")).toBeHidden();

  const { edit } = await editOf(lightbox, "DSCF0001");
  expect(edit.crop.x).toBeCloseTo(0.2, 1);
  expect(edit.crop.width).toBeCloseTo(0.6, 1);
  expect(edit.crop.height).toBeCloseTo(0.4, 1);
  expect(edit.warmth).not.toBe(before.edit.warmth);
});

test("removes spots by clicking, and pastes them onto another photo", async ({
  page,
  lightbox,
}) => {
  await showAllInGrid(page);
  await page.locator(".cell", { hasText: "DSCF0008" }).click();
  await page.keyboard.press("d");
  const frame = page.locator(".editor .frame");
  const box = await frame.boundingBox();
  if (!box) throw new Error("No frame.");

  await page.getByRole("button", { name: /Remove spots/ }).click();
  await expect(
    page.getByRole("button", { name: /Remove spots/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.2);
  await expect(page.locator(".editor .spots circle")).toHaveCount(1);
  await expect(page.locator(".editor canvas.healed")).toBeVisible();
  await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.6);
  await expect(page.locator(".editor .spots circle")).toHaveCount(2);
  await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.6);
  await expect(page.locator(".editor .spots circle")).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(page.locator(".editor .spots circle")).toHaveCount(2);
  await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.6);
  await expect(page.locator(".editor .spots circle")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page.locator(".editor")).toBeHidden();

  const { edit } = await editOf(lightbox, "DSCF0008");
  expect(edit.spots).toHaveLength(1);
  expect(edit.spots[0].x).toBeCloseTo(0.3, 1);
  expect(edit.spots[0].y).toBeCloseTo(0.2, 1);

  await page.keyboard.press("Control+Shift+c");
  await expect(page.locator(".keybar")).toContainText("Edit copied");
  await page.locator(".cell", { hasText: "DSCF0005" }).click();
  await page.keyboard.press("Control+Shift+v");
  await expect
    .poll(async () => (await editOf(lightbox, "DSCF0005")).edit.spots.length)
    .toBe(1);
});

async function dustOf(lightbox: Lightbox, name: string) {
  const { id } = await photoNamed(lightbox, name);
  return (await fetch(`${lightbox.address}/api/photos/${id}/dust`)).json();
}

test("removes sensor dust from every photo of the camera with one click, and measures it", async ({
  page,
  lightbox,
}) => {
  await showAllInGrid(page);
  await page.locator(".cell", { hasText: "DSCF0001" }).click();
  await page.keyboard.press("d");
  const box = await page.locator(".editor .frame").boundingBox();
  if (!box) throw new Error("No frame.");
  const at = [box.x + box.width * 0.3, box.y + box.height * 0.2] as const;

  await page.getByRole("button", { name: /Remove spots/ }).click();
  await page.getByRole("button", { name: "This camera" }).click();
  await expect(page.getByLabel("From")).toHaveValue("2027-01-03");
  await page.mouse.click(...at);
  await expect(page.locator(".editor .spots circle[data-camera]")).toHaveCount(
    1,
  );
  await expect(page.locator(".editor .dust-line")).toContainText(
    /Sensor dust: 1 spot, measured across [1-8] photos/,
  );
  await expect(page.locator(".editor canvas.healed")).toBeVisible();
  expect((await editOf(lightbox, "DSCF0001")).edit.spots).toHaveLength(0);

  await expect
    .poll(
      async () => (await dustOf(lightbox, "DSCF0005")).applied[0]?.transmission,
    )
    .not.toBeNull();
  const other = await dustOf(lightbox, "DSCF0005");
  expect(other.spots).toHaveLength(1);
  expect(other.applied).toHaveLength(1);
  expect(other.photos).toBe(8);
  expect(other.spots[0].x).toBeCloseTo(0.3, 1);

  const keep = page.getByRole("checkbox", {
    name: "Remove sensor dust from this photo",
  });
  await expect(keep).toBeChecked();
  await keep.uncheck();
  await expect(keep).not.toBeChecked();
  await expect(page.locator(".editor canvas.healed")).toBeHidden();
  await expect
    .poll(async () => (await dustOf(lightbox, "DSCF0001")).leaves)
    .toBe(true);
  expect((await dustOf(lightbox, "DSCF0001")).applied).toHaveLength(0);
  expect((await dustOf(lightbox, "DSCF0005")).applied).toHaveLength(1);
  await keep.check();
  await expect(page.locator(".editor canvas.healed")).toBeVisible();

  await page.mouse.click(...at);
  await expect(page.locator(".editor .spots circle")).toHaveCount(0);
  await expect
    .poll(async () => (await dustOf(lightbox, "DSCF0005")).spots)
    .toHaveLength(0);
  await expect(keep).toBeHidden();
});

test("rotates a photo in the editor, saves it and the grid shows it upright", async ({
  page,
  lightbox,
}) => {
  await showAllInGrid(page);
  const cell = page.locator(".cell", { hasText: "DSCF0001" });
  await cell.click();
  const wide = (await cell.boundingBox())?.width ?? 0;
  expect((await editOf(lightbox, "DSCF0001")).edit.rotation ?? 0).toBe(0);

  await page.keyboard.press("d");
  await page.getByRole("button", { name: "Rotate right" }).click();
  await page.keyboard.press("Enter");
  await expect(page.locator(".editor")).toBeHidden();

  await expect
    .poll(async () => (await editOf(lightbox, "DSCF0001")).edit.rotation)
    .toBe(90);
  await expect
    .poll(async () => (await cell.boundingBox())?.width ?? wide)
    .toBeLessThan(wide * 0.6);
  expect((await editOf(lightbox, "DSCF0001")).source).toBe("manual");
});

test("undoes a rotation in the editor one press at a time and with Reset all", async ({
  page,
}) => {
  await showAllInGrid(page);
  await page.locator(".cell", { hasText: "DSCF0001" }).click();
  await page.keyboard.press("d");
  const frame = page.locator(".frame");
  const landscape = await frame.boundingBox();
  await page.keyboard.press("]");
  await page.keyboard.press("]");
  await page.keyboard.press("Control+z");
  await expect
    .poll(
      async () =>
        ((await frame.boundingBox())?.width ?? 0) /
        ((await frame.boundingBox())?.height ?? 1),
    )
    .toBeLessThan(1);
  await page.getByRole("button", { name: "Reset all" }).click();
  await expect
    .poll(async () => (await frame.boundingBox())?.width ?? 0)
    .toBeCloseTo(landscape?.width ?? 0, 0);
});

test("rotates the selected photos from the grid with a key, each from its own turn, and undoes it", async ({
  page,
  lightbox,
}) => {
  await showAllInGrid(page);
  await page.locator(".cell", { hasText: "DSCF0001" }).click();
  await page.keyboard.press("]");
  await expect
    .poll(async () => (await editOf(lightbox, "DSCF0001")).edit.rotation)
    .toBe(90);

  await page
    .locator(".cell", { hasText: "DSCF0002" })
    .click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".keybar")).toContainText("2 selected");
  await page.keyboard.press("]");
  await expect
    .poll(async () => (await editOf(lightbox, "DSCF0001")).edit.rotation)
    .toBe(180);
  await expect
    .poll(async () => (await editOf(lightbox, "DSCF0002")).edit.rotation)
    .toBe(90);

  await page.keyboard.press("Control+z");
  await expect
    .poll(async () => (await editOf(lightbox, "DSCF0001")).edit.rotation)
    .toBe(90);
  await expect
    .poll(async () => (await editOf(lightbox, "DSCF0002")).edit.rotation ?? 0)
    .toBe(0);
});
