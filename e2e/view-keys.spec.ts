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

test("moves along the filmstrip with h and l, not with j and k", async ({
  page,
}) => {
  await page.locator(".filters button", { hasText: "All" }).click();
  await page.locator(".cell", { hasText: "DSCF0001" }).dblclick();
  const caption = page.locator(".stage-caption");
  await expect(caption).toContainText("DSCF0001");

  await page.keyboard.press("j");
  await page.keyboard.press("k");
  await expect(caption).toContainText("DSCF0001");

  await page.keyboard.down("Shift");
  const next = page
    .locator(".strip-photo", { has: page.locator("kbd") })
    .last();
  const name = await next.locator("img").getAttribute("alt");
  await page.keyboard.up("Shift");
  await page.keyboard.press("l");
  await expect(caption).toContainText(name ?? "");

  await page.locator(".strip-photo").last().click();
  await expect(page.locator(".strip-photo").last()).toHaveAttribute(
    "aria-current",
    "true",
  );
});

test("jumps to the ends with G and g g in the grid, and along the filmstrip with $, 0 and Ctrl+D", async ({
  page,
}) => {
  await page.locator(".filters button", { hasText: "All" }).click();
  const cells = page.locator(".grid .cell");
  await cells.first().click();
  await page.keyboard.press("Shift+G");
  await expect(cells.last()).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("g");
  await page.keyboard.press("g");
  await expect(cells.first()).toHaveAttribute("aria-current", "true");

  await cells.first().dblclick();
  const strip = page.locator(".strip-photo");
  await page.keyboard.press("$");
  await expect(strip.last()).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("0");
  await expect(strip.first()).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Control+d");
  await expect(strip.first()).not.toHaveAttribute("aria-current", "true");
});
