import { expect, test } from "@playwright/test";

const LONG = "A key light shapes the form. It is the brightest light in the scene, and it decides where the shadows fall on the face. The fill light sits on the other side and softens those shadows without removing them. The rim light comes from behind, outlines the shoulders and hair, and separates the subject from the background.";

test("a script is written in rows; the timing, the checks and the sound-off board follow it", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("lesson-editor")).toBeVisible();
  await expect(page.getByTestId("ed-total")).toHaveText("0:00");
  // an empty lesson cannot be published, and says why
  await expect(page.getByTestId("ed-checks")).toContainText("Give the lesson a title");

  await page.getByTestId("ed-title").fill("Three-point lighting");
  await page.getByTestId("ed-objective").fill("Light a character with key, fill and rim lights");
  await page.getByTestId("ed-recipe").selectOption("tool-demo");
  await expect(page.getByTestId("ed-beat-3")).toContainText("Do it once at working speed");

  for (let i = 0; i < 6; i++) {
    await page.getByTestId(`ed-says-${i}-0`).fill(i === 2 ? LONG : "The key light shapes, the fill softens and the rim separates.");
    await page.getByTestId(`ed-screen-${i}-0`).fill(`Screen ${i + 1}`);
  }
  // one picture for 23 seconds breaks the pacing rule; the row offers the fix
  await expect(page.getByTestId("ed-beat-2")).toContainText("over one picture");
  await page.getByTestId("ed-split-2-0").click();
  await expect(page.getByTestId("ed-says-2-2")).toBeVisible();
  await expect(page.getByTestId("ed-beat-2")).not.toContainText("over one picture");
  // the new rows have nothing on screen yet, and the editor says so
  await expect(page.getByTestId("ed-beat-2")).toContainText("Nothing is on screen for this line");
  await page.getByTestId("ed-screen-2-1").fill("Diagram: fill light added");
  await page.getByTestId("ed-screen-2-2").fill("Diagram: rim light added");
  await expect(page.getByTestId("ed-beat-2")).not.toContainText("Nothing is on screen");
  await expect(page.getByTestId("ed-board").locator("li")).toHaveCount(8);

  // the quiz needs answers and a key
  await page.getByTestId("ed-q-0").fill("Which light separates the subject from the background?");
  await expect(page.getByTestId("ed-checks")).toContainText("at least two answers");
  await page.getByTestId("ed-q-0-o-0").fill("The key light");
  await page.getByTestId("ed-q-0-o-1").fill("The rim light");
  await page.locator('input[name="ed-correct-0"]').nth(1).check();
  await expect(page.getByTestId("ed-checks")).not.toContainText("Fix before publishing");
  // a one-minute lesson is still reported as too short: the checks do not say "nothing to fix"
  await expect(page.getByTestId("ed-checks")).toContainText("outside the 6–10 min target");
  await expect(page.getByTestId("ed-derived")).toContainText("6 chapters");

  // the preview plays the script in the render composition: one shot per row (8 rows)
  await page.getByTestId("ed-preview-open").click();
  await expect(page.getByTestId("ed-preview-player")).toBeVisible();
  await expect(page.getByTestId("ed-preview-meta")).toContainText("8 shots");

  // the draft survives a reload, rows included
  await page.waitForTimeout(100);
  await page.reload();
  await expect(page.getByTestId("ed-title")).toHaveValue("Three-point lighting");
  await expect(page.getByTestId("ed-says-2-2")).toBeVisible();
  await expect(page.getByTestId("ed-recipe")).toHaveValue("tool-demo");
});

test("a draft saved by the old single-row editor opens with its text", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("saitory-studio-draft", JSON.stringify({
    title: "Небо", objective: "Объяснить, почему небо голубое", lang: "ru",
    beats: ["Вступление", "Освещение", "Понятие", "Демонстрация", "Пример", "Тест"].map((name, i) => ({ name, says: `Фраза ${i}`, onScreen: `Кадр ${i}` })),
    chapters: [{ title: "Начало", atSec: 0 }], captions: [], quiz: [{ prompt: "Почему?", options: ["рассеяние", "краска"], correct: 0 }], infographic: { title: "", steps: [] },
  })));
  await page.goto("/");
  await expect(page.getByTestId("ed-says-0-0")).toHaveValue("Фраза 0");
  await expect(page.getByTestId("ed-screen-5-0")).toHaveValue("Кадр 5");
  await expect(page.getByTestId("ed-beat-0")).toContainText("Вступление");
  await expect(page.getByTestId("ed-q-0-o-0")).toHaveValue("рассеяние");
});

// 1x1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("a picture is attached to a row, kept across a reload, and drawn in the preview", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("ed-says-0-0").fill("Here is the finished lamp. How many triangles do you think it has?");
  await page.getByTestId("ed-screen-0-0").fill("The finished lamp");
  await page.getByTestId("ed-beat-0").getByRole("button", { name: "Image" }).click();
  // described but not attached: the editor says the learner will see a description
  await expect(page.getByTestId("ed-checks")).toContainText("No file is attached");

  // a text file is not a picture
  await page.getByTestId("ed-file-0-0").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.getByTestId("ed-beat-0").getByRole("alert")).toContainText("not accepted");

  await page.getByTestId("ed-file-0-0").setInputFiles({ name: "lamp.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("ed-beat-0").locator("img.ed-thumb")).toBeVisible();
  await expect(page.getByTestId("ed-beat-0")).toContainText("lamp.png");
  await expect(page.getByTestId("ed-checks")).not.toContainText("No file is attached");
  await expect(page.getByTestId("ed-board").locator("img")).toHaveCount(1);

  await page.waitForTimeout(100);
  await page.reload();
  await expect(page.getByTestId("ed-beat-0").locator("img.ed-thumb")).toBeVisible();

  await page.getByTestId("ed-preview-open").click();
  await expect(page.getByTestId("ed-preview-player").locator("img")).toHaveCount(1);

  // the export is one archive, laid out the way the renderer looks for things
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ed-export").click()]);
  expect(download.suggestedFilename()).toBe("lesson-bundle.zip");
  const zip = await (await import("node:fs/promises")).readFile((await download.path())!);
  const names = zip.toString("latin1").match(/lesson\.assets\/[0-9a-f]{64}\.png|lesson\.fountain|lesson\.quiz\.json|imsmanifest\.xml/g) ?? [];
  expect(new Set(names)).toEqual(new Set(["lesson.fountain", "lesson.quiz.json", "imsmanifest.xml", expect.stringMatching(/^lesson\.assets\/[0-9a-f]{64}\.png$/)]));
  // the script names the file by the same hash the archive stores it under
  const hash = /lesson\.assets\/([0-9a-f]{64})\.png/.exec(zip.toString("latin1"))![1]!;
  expect(zip.toString("latin1")).toContain(`[SCREEN image asset:${hash} "The finished lamp"]`);

  // removing the file brings the hint back
  await page.getByTestId("ed-beat-0").getByRole("button", { name: "Remove the file" }).click();
  await expect(page.getByTestId("ed-beat-0").locator("img.ed-thumb")).toHaveCount(0);
  await expect(page.getByTestId("ed-checks")).toContainText("No file is attached");
});
