export * from "./types";
export * from "./zip";
export * from "./scorm";
export * from "./xapi";
export * from "./moments";

import { scormManifest, scormPlayerHtml } from "./scorm";
import { zipBytes } from "./zip";
import type { PackageInput } from "./types";

const enc = new TextEncoder();

/**
 * Build a SCORM 1.2 package: imsmanifest.xml + index.html SCO + video.mp4
 * + package.json (quiz/chapter data for inspection). Returns zip bytes.
 */
export function buildScormZip(input: PackageInput, mp4: Uint8Array): Uint8Array {
  return zipBytes([
    { name: "imsmanifest.xml", data: enc.encode(scormManifest(input)) },
    { name: "index.html", data: enc.encode(scormPlayerHtml(input)) },
    { name: "video.mp4", data: mp4 },
    {
      name: "package.json",
      data: enc.encode(
        JSON.stringify(
          {
            title: input.title,
            durationSeconds: input.durationFrames / input.fps,
            chapters: input.chapters,
            quizzes: input.quizzes,
            quizOrder: input.quizOrder,
          },
          null,
          2,
        ),
      ),
    },
  ]);
}
