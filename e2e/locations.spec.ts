import { expect, test } from "./lightbox.js";

const link = "https://www.google.com/maps/@38.3452,-0.4810,17z";

test("sets a location by pasting a link, shows it in the Info panel, and removes it", async ({
  page,
}) => {
  await page.locator(".filters button", { hasText: "All" }).click();
  await page.locator(".cell", { hasText: "DSCF0001" }).dblclick();
  const dock = page.locator(".dock");
  const setter = dock.getByRole("region", { name: "Set a location" });
  await expect(setter.getByText("1 photo without a location")).toBeVisible();
  await expect(
    setter.getByText(
      "No photo with a location was taken within two hours of these.",
    ),
  ).toBeVisible();
  await expect(
    setter.getByText(
      "A Google Maps or OpenStreetMap link, or 40.4168, -3.7038.",
    ),
  ).toBeVisible();

  const field = setter.getByPlaceholder("Paste a map link or coordinates");
  await field.fill("https://maps.app.goo.gl/AbCdEf123");
  await expect(
    setter.getByText(
      "Short links cannot be read. Open it and copy the address from the browser.",
    ),
  ).toBeVisible();

  await field.press("l");
  await expect(dock.getByText("DSCF0001", { exact: true })).toBeVisible();

  await field.fill(link);
  await setter.getByRole("button", { name: /^Use this place/ }).click();
  const shown = dock.getByRole("region", { name: "Photo location" });
  await expect(shown.getByText("38.3452, -0.4810")).toBeVisible();
  await expect(setter).toHaveCount(0);

  await page.reload();
  await expect(shown.getByText("38.3452, -0.4810")).toBeVisible();

  await shown
    .getByRole("button", { name: "Remove the location I set" })
    .click();
  await expect(shown).toHaveCount(0);
  await expect(setter.getByText("1 photo without a location")).toBeVisible();
});

test("suggests the place of a photo taken moments before and uses it with the key", async ({
  page,
}) => {
  await page.locator(".filters button", { hasText: "All" }).click();
  await page.locator(".cell", { hasText: "DSCF0005" }).dblclick();
  const dock = page.locator(".dock");
  const setter = dock.getByRole("region", { name: "Set a location" });
  await setter
    .getByPlaceholder("Paste a map link or coordinates")
    .fill("40.4168, -3.7038");
  await setter.getByRole("button", { name: /^Use this place/ }).click();
  await expect(
    dock
      .getByRole("region", { name: "Photo location" })
      .getByText("40.4168, -3.7038"),
  ).toBeVisible();

  await page.keyboard.press("l");
  await expect(setter.getByText("Same place as DSCF0005")).toBeVisible();
  await expect(
    setter.getByText("Taken less than a minute before this one"),
  ).toBeVisible();
  await page.keyboard.press("Control+Enter");
  await expect(
    dock
      .getByRole("region", { name: "Photo location" })
      .getByText("40.4168, -3.7038"),
  ).toBeVisible();
});
