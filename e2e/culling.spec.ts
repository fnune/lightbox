import type { Page } from "@playwright/test";
import { expect, test } from "./lightbox.js";

const count = (page: Page, filter: string) =>
  page.locator(".filters button", { hasText: filter }).locator(".count");

const viewTab = (page: Page, name: string) =>
  page.locator('fieldset[aria-label="View"] button', { hasText: name });

async function showAll(page: Page) {
  await page.locator(".filters button", { hasText: "All" }).click();
}

async function select(page: Page, name: string) {
  await page.locator(".cell", { hasText: name }).click();
}

test("groups a burst and suggests its sharpest frame", async ({ page }) => {
  await showAll(page);
  const burst = page.locator(".group", { hasText: "DSCF0002" });
  await expect(burst.locator(".group-caption")).toContainText("Auto-pick");
  await expect(burst.locator(".count")).toHaveText("4 frames");
  await expect(burst.locator(".cell").first()).toContainText("DSCF0001");
});

test("rates with a key, clears with a second press, and undoes", async ({
  page,
}) => {
  await showAll(page);
  await select(page, "DSCF0008");
  await page.keyboard.press("p");
  await expect(count(page, "Picks")).toHaveText("1");
  await page.keyboard.press("p");
  await expect(count(page, "Picks")).toHaveText("0");
  await page.keyboard.press("Control+z");
  await expect(count(page, "Picks")).toHaveText("1");
  await page.keyboard.press("Control+Shift+z");
  await expect(count(page, "Picks")).toHaveText("0");
});

test("moves to the next photo after a rating with Shift", async ({ page }) => {
  await showAll(page);
  await select(page, "DSCF0001");
  await page.keyboard.press("e");
  const name = page.locator(".dock .facts .mono").first();
  await expect(name).toHaveText("DSCF0001");
  await page.keyboard.press("Shift+X");
  await expect(count(page, "Rejects")).toHaveText("1");
  await expect(name).not.toHaveText("DSCF0001");
});

test("picks one frame and rejects the rest of its group with Alt", async ({
  page,
}) => {
  await showAll(page);
  await select(page, "DSCF0001");
  await page.keyboard.press("Alt+p");
  await expect(count(page, "Picks")).toHaveText("1");
  await expect(count(page, "Rejects")).toHaveText("3");
  await page.keyboard.press("Control+z");
  await expect(count(page, "Picks")).toHaveText("0");
  await expect(count(page, "Rejects")).toHaveText("0");
});

test("shows the group actions while Alt is held", async ({ page }) => {
  await page.keyboard.down("Alt");
  await expect(page.locator(".keybar")).toContainText(
    "Pick this, reject the rest",
  );
  await page.keyboard.up("Alt");
  await expect(page.locator(".keybar")).toContainText("All keys");
});

test("goes deeper with Enter and back with Escape", async ({ page }) => {
  await showAll(page);
  await select(page, "DSCF0002");
  await page.keyboard.press("Enter");
  await expect(viewTab(page, "Compare")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Enter");
  await expect(viewTab(page, "Photo")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(viewTab(page, "Compare")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(viewTab(page, "Grid")).toHaveAttribute("aria-pressed", "true");
});

test("lists every key with ?, and changes one", async ({ page }) => {
  await page.keyboard.press("?");
  const settings = page.getByRole("region", { name: "Settings" });
  await expect(settings).toContainText("Pick this, reject the unrated rest");
  await settings.getByRole("button", { name: "Change P", exact: true }).click();
  await page.keyboard.press("Shift+1");
  await settings.getByRole("button", { name: "Save" }).click();
  await expect(settings.getByRole("button", { name: "Save" })).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(settings).toBeHidden();
  await showAll(page);
  await select(page, "DSCF0008");
  await page.keyboard.press("Shift+1");
  await expect(count(page, "Picks")).toHaveText("1");
});

test("shows where a photo with GPS was taken", async ({ page }) => {
  await page.route("https://tile.openstreetmap.org/**", (route) =>
    route.fulfill({ status: 404 }),
  );
  await showAll(page);
  await select(page, "DSCF0008");
  await page.keyboard.press("e");
  const location = page.locator(".dock-section", { hasText: "Location" });
  await expect(location).toContainText("38.7804, -9.4989");
  await expect(location.locator(".map-tiles img").first()).toBeAttached();
});

test("stays on the same view, filter and photo after a reload", async ({
  page,
}) => {
  await showAll(page);
  await select(page, "DSCF0006");
  await page.reload();
  await expect(viewTab(page, "Grid")).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.locator(".filters button", { hasText: "All" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".cell[aria-current]")).toContainText("DSCF0006");
});

test("tags the frame its group picked", async ({ page }) => {
  await showAll(page);
  const burst = page.locator(".group", { hasText: "DSCF0002" });
  await expect(burst.locator(".pick-tag")).toHaveCount(1);
  await expect(
    burst.locator(".cell", { has: page.locator(".pick-tag") }),
  ).toContainText("DSCF0001");
});

test("sorts whole groups by rating, and keeps the sort after a reload", async ({
  page,
}) => {
  await showAll(page);
  await select(page, "DSCF0008");
  await page.keyboard.press("p");
  const cells = page.locator(".grid .cell");
  await expect(cells.first()).toContainText("DSCF0001");

  await page.getByRole("button", { name: "Sort: Time taken" }).click();
  await page.getByRole("menuitemradio", { name: "Rating" }).click();
  await expect(cells.first()).toContainText("DSCF0008");
  await expect(
    page.locator(".group", { hasText: "DSCF0002" }).locator(".cell"),
  ).toHaveCount(4);

  await page.getByRole("menuitemradio", { name: "Worst first" }).click();
  await expect(cells.last()).toContainText("DSCF0008");

  await page.reload();
  await expect(
    page.getByRole("button", { name: "Sort: Rating" }),
  ).toBeVisible();
  await expect(cells.last()).toContainText("DSCF0008");
});

test("shows a rating tab with Ctrl and its number, named on the tab while Ctrl is held", async ({
  page,
}) => {
  await showAll(page);
  await select(page, "DSCF0008");
  await page.keyboard.press("p");
  await page.keyboard.down("Control");
  await expect(page.locator(".tab-key")).toHaveText(["2", "3", "4", "5"]);
  await page.keyboard.press("3");
  await page.keyboard.up("Control");
  await expect(page.locator(".tab-key")).toHaveCount(0);
  await expect(page.locator(".grid .cell")).toHaveCount(1);
  await page.keyboard.press("Control+1");
  await expect(page.locator(".grid .cell")).not.toHaveCount(1);
});

test("opens the sort menu with s, chooses with the arrows and closes with Escape", async ({
  page,
}) => {
  await showAll(page);
  await page.keyboard.press("s");
  await expect(
    page.getByRole("menuitemradio", { name: "Time taken" }),
  ).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: /Sort: Rating/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitemradio")).toHaveCount(0);
});

test("forgets a Ctrl released while the window was in the background", async ({
  page,
}) => {
  await showAll(page);
  await page.keyboard.down("Control");
  await expect(page.locator(".tab-key")).toHaveCount(4);
  await page.keyboard.down("Shift");
  await expect(page.locator(".tab-key")).toHaveCount(0);
  await page.keyboard.up("Shift");
  await expect(page.locator(".tab-key")).toHaveCount(4);
  await page.evaluate(() => window.dispatchEvent(new FocusEvent("focus")));
  await expect(page.locator(".tab-key")).toHaveCount(0);
  await page.keyboard.up("Control");
});

test("selects with Space and Shift, rates and compares the selection, and reselects it", async ({
  page,
}) => {
  await showAll(page);
  const selected = page.locator(".grid .cell[data-selected]");
  await select(page, "DSCF0001");
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(selected).toHaveCount(2);
  await page.keyboard.press("Shift+ArrowRight");
  await expect(selected).toHaveCount(3);
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(selected).toHaveCount(2);
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(selected).toHaveCount(3);
  await page.keyboard.press("p");
  await expect(count(page, "Picks")).toHaveText("1");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("p");
  await expect(count(page, "Picks")).toHaveText("4");
  await page.keyboard.press("Escape");
  await expect(selected).toHaveCount(0);
  await page.keyboard.press("Control+Shift+d");
  await expect(selected).toHaveCount(3);
  await page.keyboard.press("c");
  await expect(page.locator(".compare-caption")).toHaveText(
    "Selection, 3 photos",
  );
});
