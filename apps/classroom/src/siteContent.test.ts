import { expect, test } from "vitest";
import { imageSrc } from "./siteContent";

test("public site media is served by the frontend, not ephemeral API storage", () => {
  expect(imageSrc("/media/leadership-koptsev.jpg")).toBe("/media/leadership-koptsev.jpg");
  expect(imageSrc("/media/leadership-ganin.jpg")).toBe("/media/leadership-ganin.jpg");
  expect(imageSrc("https://example.org/photo.jpg")).toBe("https://example.org/photo.jpg");
});

test("uploaded site images still use the authenticated API route", () => {
  expect(imageSrc("/site/image/00000000-0000-0000-0000-000000000000")).toBe("/api/site/image/00000000-0000-0000-0000-000000000000");
});
