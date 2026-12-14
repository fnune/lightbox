import { expect, test } from "./lightbox.js";

test("shows a video with a tag, plays it, and declines to edit it", async ({
  page,
}) => {
  await page.locator(".filters button", { hasText: "All" }).click();
  const cell = page.locator(".cell", { hasText: "DSCF0009" });
  await expect(cell.locator(".edit-tag", { hasText: "Video" })).toBeVisible();
  await expect(cell.locator("img")).toHaveJSProperty("complete", true);
  expect(
    await cell
      .locator("img")
      .evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBeGreaterThan(0);

  await cell.dblclick();
  const video = page.locator(".stage-photo video");
  await expect(video).toBeVisible();
  await expect
    .poll(() =>
      video.evaluate((element: HTMLVideoElement) => element.readyState),
    )
    .toBeGreaterThan(0);

  await page.keyboard.press("d");
  await expect(page.getByRole("status")).toHaveText("Videos cannot be edited.");
  await expect(page.locator(".editor")).toHaveCount(0);
});
