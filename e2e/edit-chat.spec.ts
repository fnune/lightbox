import { fakeEditReply } from "./fake-model.js";
import { expect, test } from "./lightbox.js";

test("talks an edit over with the model, and keeps it only on Enter", async ({
  page,
  lightbox,
}) => {
  await page.locator(".filters button", { hasText: "All" }).click();
  await page.locator(".cell", { hasText: "DSCF0002" }).click();
  await page.keyboard.press("d");
  const chat = page.locator(".edit-chat");
  await expect(chat).toContainText("The provider bills each message.");
  await chat.getByLabel("What to change").fill("Warmer, and open the shadows");
  await page.keyboard.press("Enter");
  await expect(chat.locator('li[data-from="model"]')).toHaveText(fakeEditReply);
  await expect(
    page
      .locator(".editor-panel label", { hasText: "Warmth" })
      .locator("output"),
  ).toHaveText("+0.20");
  await expect(page.locator(".editor")).toBeVisible();

  await page.locator(".editor .frame").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Enter");
  await expect(page.locator(".editor")).toBeHidden();
  const photos: { id: number; name: string }[] = await (
    await fetch(`${lightbox.address}/api/photos`)
  ).json();
  const photo = photos.find(({ name }) => name === "DSCF0002");
  const { edit } = await (
    await fetch(`${lightbox.address}/api/photos/${photo?.id}/edit`)
  ).json();
  expect(edit).toMatchObject({ warmth: 0.2, shadows: 0.25 });
});
