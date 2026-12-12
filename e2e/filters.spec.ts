import { expect, test } from "./lightbox.js";

test("filters by what the photos hold, and keeps the filter after a reload", async ({
  page,
}) => {
  const allButton = page.locator(".filters button", { hasText: "All" });
  await allButton.click();
  const all = Number(await allButton.locator(".count").textContent());
  await expect(page.locator(".cell")).toHaveCount(all);
  await page.keyboard.press("f");
  const location = page.locator(".facet", { hasText: "Location" });
  const withLocation = location.locator(".facet-option", {
    hasText: "With location",
  });
  await expect(withLocation).toBeVisible();
  const expected = Number(
    await withLocation.locator(".facet-count").textContent(),
  );
  expect(expected).toBeGreaterThan(0);
  expect(expected).toBeLessThan(all);

  await withLocation.click();
  await expect(page.locator(".cell")).toHaveCount(expected);
  await expect(
    page.locator(".filters button", { hasText: "All" }).locator(".count"),
  ).toHaveText(String(expected));

  await page.reload();
  await expect(page.locator(".cell")).toHaveCount(expected);
  await expect(withLocation).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(page.locator(".cell")).toHaveCount(all);
});
