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

test("leaves the automatic edit alone when saved without a change", async ({
  page,
  lightbox,
}) => {
  await showAllInGrid(page);
  await page.locator(".cell", { hasText: "DSCF0002" }).click();
  await page.keyboard.press("d");
  await expect(page.locator(".editor")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator(".editor")).toBeHidden();
  expect((await editOf(lightbox, "DSCF0002")).source).toBe("automatic");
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
  expect((await editOf(lightbox, "DSCF0004")).source).toBe("automatic");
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
