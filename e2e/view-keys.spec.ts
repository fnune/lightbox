import { expect, test } from "./lightbox.js";

test("shows the photo before its edit, its clipping, and no RAW it lacks", async ({
  page,
}) => {
  await page.locator(".filters button", { hasText: "All" }).click();
  await page.locator(".cell", { hasText: "DSCF0001" }).dblclick();
  const shown = page.locator(".stage-photo img");
  await expect(shown).toHaveAttribute("src", /\/edited\?/);

  await page.keyboard.press("b");
  await expect(shown).toHaveAttribute("src", /\/original/);
  await page.keyboard.press("b");
  await expect(shown).toHaveAttribute("src", /\/edited\?/);

  await page.keyboard.press("w");
  await expect(page.locator(".stage-photo canvas.clipping")).toBeAttached();
  await page.keyboard.press("w");
  await expect(page.locator(".stage-photo canvas.clipping")).toHaveCount(0);

  await page.keyboard.press("r");
  await expect(shown).toHaveAttribute("src", /\/edited\?/);
  await expect(
    page.locator(".dock").getByRole("button", { name: /^RAW/ }),
  ).toBeDisabled();
});
