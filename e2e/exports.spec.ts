import { readdir } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { expect, test } from "./lightbox.js";

test("exports a picked photo at the target's size, and removes it once unpicked", async ({
  page,
  lightbox,
}) => {
  const folder = join(lightbox.workspace, "exports", "Japan");
  const files = () => readdir(folder).catch(() => [] as string[]);

  await page.locator(".filters button", { hasText: "All" }).click();
  await page.locator(".cell", { hasText: "DSCF0001" }).click();
  await page.keyboard.press("p");
  await page.getByRole("button", { name: "Activity" }).click();
  await page.getByRole("button", { name: "Export 1" }).click();
  await expect.poll(files).toEqual(["2027-01-03_10-00-00_DSCF0001.jpg"]);
  const exported = join(folder, "2027-01-03_10-00-00_DSCF0001.jpg");
  const { width, height } = await sharp(exported).metadata();
  expect(Math.max(width ?? 0, height ?? 0)).toBe(1600);
  await expect(page.locator(".exports")).toContainText("Up to date");

  await page.keyboard.press("Escape");
  await page.locator(".cell", { hasText: "DSCF0001" }).click();
  await page.keyboard.press("u");
  await page.getByRole("button", { name: "Activity" }).click();
  await page.getByRole("button", { name: "Remove 1" }).click();
  await expect.poll(files).toEqual([]);
});
