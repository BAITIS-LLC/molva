import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { presenterPixelBox } from "../src/placement-box";
import { previewManifest } from "../src/preview-manifest";

const RECT = { x: 62, y: 8, w: 30, h: 36 };
const WIDTH = 640;
const HEIGHT = 360;

function plateBox(png: PNG): { x: number; y: number; w: number; h: number } | null {
  let minX = png.width;
  let minY = png.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const i = (png.width * y + x) << 2;
      const r = png.data[i] ?? 0;
      const g = png.data[i + 1] ?? 0;
      const b = png.data[i + 2] ?? 0;
      // #E11D48, allowing a little edge blending.
      if (r > 180 && g < 80 && b > 40 && b < 120) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

describe("presenter still parity", () => {
  it("renders the placement plate on the same rectangle the editor stores", async () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const serveUrl = await bundle({
      entryPoint: path.join(root, "src/remotion/index.ts"),
      publicDir: path.join(root, "public"),
      webpackOverride: (config) => config,
    });
    const manifest = previewManifest({
      rect: RECT,
      width: WIDTH,
      height: HEIGHT,
      durationFrames: 30,
      look: { skin: "#f4cbb2", outfit: "#b83250" },
    });
    manifest.speechWindows = [[2, 3]];
    manifest.presenterPlate = "#E11D48";
    const inputProps = { manifest };
    // Linux CI keeps Chrome at the apt path; macOS dev machines use the app bundle.
    const chromePaths = ["/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];
    const browserExecutable = chromePaths.find((p) => existsSync(p));
    if (!browserExecutable) throw new Error("NO_CHROME: install Chrome or point the test at its binary");
    const chromiumOptions = { gl: "swangle" as const };
    const logs: string[] = [];
    const composition = await selectComposition({
      serveUrl,
      id: "LessonVideo",
      inputProps,
      browserExecutable,
      chromiumOptions,
      logLevel: "error",
    });
    const outDir = path.join(tmpdir(), "saitory-presenter-still");
    mkdirSync(outDir, { recursive: true });
    const output = path.join(outDir, "frame.png");
    await renderStill({
      composition,
      serveUrl,
      output,
      frame: 12,
      inputProps,
      imageFormat: "png",
      browserExecutable,
      chromiumOptions,
      logLevel: "error",
      onBrowserLog: (log) => {
        logs.push(log.text);
      },
    });
    const png = PNG.sync.read(readFileSync(output));
    expect(png.width).toBe(WIDTH);
    expect(png.height).toBe(HEIGHT);
    const found = plateBox(png);
    const expected = presenterPixelBox(RECT, WIDTH, HEIGHT);
    expect(found, `plate missing; logs: ${logs.slice(-8).join(" | ")}`).not.toBeNull();
    const tol = Math.max(2, Math.round(WIDTH * 0.01));
    expect(Math.abs(found!.x - expected.x)).toBeLessThanOrEqual(tol);
    expect(Math.abs(found!.y - expected.y)).toBeLessThanOrEqual(tol);
    expect(Math.abs(found!.w - expected.w)).toBeLessThanOrEqual(tol);
    expect(Math.abs(found!.h - expected.h)).toBeLessThanOrEqual(tol);
    expect(logs.some((line) => line.includes("PRESENTER_VRM_READY"))).toBe(true);
  }, 240_000);
});
