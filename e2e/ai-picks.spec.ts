import { expect, modelRequests, test } from "./lightbox.js";

const testKey = "e2e-test-key";

test("asks the model for a pick after confirming, with the stored key", async ({
  page,
  lightbox,
}) => {
  await page.getByRole("button", { name: /^Japan/ }).click();
  await page.getByRole("menuitem", { name: "Model…" }).click();
  const settings = page.getByRole("region", { name: "Settings" });
  await settings.getByPlaceholder("Paste the key").fill(testKey);
  await settings.getByRole("button", { name: "Save" }).click();
  await expect(settings.getByRole("button", { name: "Save" })).toBeHidden();
  await settings.getByRole("button", { name: /^Done/ }).click();
  await expect(settings).toBeHidden();

  await page.getByRole("button", { name: "Files" }).click();
  await page.getByRole("button", { name: "Ask AI" }).click();
  const confirm = page.getByRole("dialog", { name: /^Ask AI to pick in/ });
  await expect(confirm).toContainText("The provider bills each request.");
  expect(await modelRequests(lightbox)).toEqual([]);
  await confirm.getByRole("button", { name: "Ask" }).click();

  await expect
    .poll(async () => (await modelRequests(lightbox)).length)
    .toBeGreaterThan(0);
  const requests = await modelRequests(lightbox);
  expect(
    requests.every((request) => request.authorization === `Bearer ${testKey}`),
  ).toBe(true);
  await expect(page.locator(".activity")).toContainText(
    "Every group hard to tell apart has an AI pick",
  );
  await page.keyboard.press("Escape");
  await page.keyboard.press("g");
  await expect(
    page
      .locator(".group-caption", { hasText: "AI pick: horizon level" })
      .first(),
  ).toBeVisible();
});
