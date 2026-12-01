import { expect, test } from "@playwright/test";

test("drag, resize, and presets survive a reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Lesson presenter" }).click();
  await expect(page.getByTestId("presenter-editor")).toBeVisible();
  await expect(page.getByTestId("presenter-expert")).not.toHaveAttribute("open");

  await page.getByTestId("preset-corner-bl").click();
  await expect(page.getByLabel("X", { exact: true })).toHaveValue("4");

  const handle = page.getByTestId("presenter-handle");
  const box = await handle.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + 12);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2 + 140, box!.y + 50, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(50);
  const x = await page.getByLabel("X", { exact: true }).inputValue();
  expect(Number(x)).toBeGreaterThan(4);

  const resize = page.getByTestId("presenter-resize");
  const grip = await resize.boundingBox();
  expect(grip).not.toBeNull();
  const widthBefore = Number(await page.getByLabel("Width").inputValue());
  await page.mouse.move(grip!.x + grip!.width / 2, grip!.y + grip!.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip!.x + 90, grip!.y + 30, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(50);
  const widthAfter = await page.getByLabel("Width").inputValue();
  expect(Number(widthAfter)).toBeGreaterThan(widthBefore);
  const xAfter = await page.getByLabel("X", { exact: true }).inputValue();

  await page.getByTestId("presenter-expert").locator("summary").click();
  await expect(page.getByTestId("presenter-expert").locator("input[type=color]")).toHaveCount(44);

  await page.waitForTimeout(500);
  await page.reload();
  await page.getByRole("button", { name: "Lesson presenter" }).click();
  await expect(page.getByLabel("X", { exact: true })).toHaveValue(xAfter);
  await expect(page.getByLabel("Width")).toHaveValue(widthAfter);
});
