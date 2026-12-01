/**
 * Packages a rendered lesson into a SCORM 1.2 zip and an xAPI statement set.
 *
 * Usage:
 *   node scripts/package.mjs <manifest.json> <video.mp4> [outDir]
 *
 * Defaults: reads out/lesson-manifest.json + out/smoke.mp4, writes
 * out/lesson-scorm.zip + out/lesson-xapi.json next to the manifest.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildScormZip, lessonStatements, momentsFromManifest, type PackageInput } from "../src/index";

const PKG = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = resolve(PKG, "../..");

const manifestPath = resolve(REPO, process.argv[2] ?? "out/lesson-manifest.json");
const mp4Path = resolve(REPO, process.argv[3] ?? "out/smoke.mp4");
const outDir = resolve(REPO, process.argv[4] ?? dirname(manifestPath));

const m = JSON.parse(readFileSync(manifestPath, "utf8")) as {
  lang?: string;
  title: string;
  objective?: string;
  fps: number;
  width: number;
  height: number;
  durationFrames: number;
  chapters: { frame: number; title: string }[];
  quizzes?: PackageInput["quizzes"];
  segments: { startFrame: number; screen?: { kind: string; args: string } }[];
};

// Presentation order: quiz screens in segment order.
const quizOrder = m.segments
  .filter((s) => s.screen?.kind === "quiz")
  .map((s) => s.screen!.args.split(/\s+/)[0]!.replace(/^"|"$/g, ""));

const input: PackageInput = {
  title: m.title,
  ...(m.lang ? { lang: m.lang } : {}),
  objective: m.objective,
  fps: m.fps,
  width: m.width,
  height: m.height,
  durationFrames: m.durationFrames,
  chapters: m.chapters,
  quizzes: m.quizzes ?? {},
  quizOrder,
};

const mp4 = new Uint8Array(readFileSync(mp4Path));
const zip = buildScormZip(input, mp4);
mkdirSync(outDir, { recursive: true });
const zipPath = resolve(outDir, "lesson-scorm.zip");
writeFileSync(zipPath, zip);
console.error(`scorm: ${zipPath} (${(zip.length / 1e6).toFixed(1)} MB, ${quizOrder.length} quizzes, ${input.chapters.length} chapters)`);

// xAPI export: statement set for a sample completed attempt (demo data —
// a real LMS player emits these live to the configured LRS).
const demoActor = { name: "Demo Learner", mbox: "mailto:demo@example.com" };
const demoAnswers = Object.fromEntries(quizOrder.map((n) => [n, input.quizzes[n]?.correct ?? "a"]));
const statements = lessonStatements(demoActor, input, demoAnswers);
const xapiPath = resolve(outDir, "lesson-xapi.json");
writeFileSync(xapiPath, JSON.stringify(statements, null, 2));
console.error(`xapi: ${xapiPath} (${statements.length} statements, all-correct demo attempt)`);

// V-6d: in-video moments for the classroom player (manifest.moments on upload)
const mo = momentsFromManifest(m);
for (const e of mo.errors) console.error(`moments: ERROR ${e.code} ${e.name ?? ""} @${e.atSec ?? "?"}s`);
for (const w of mo.warnings) console.error(`moments: warning ${w.code} ${w.name ?? ""} @${w.atSec ?? "?"}s (previous @${w.prevAtSec ?? "?"}s) — keep ≥ 2 min between moments`);
const momentsPath = resolve(outDir, "lesson-moments.json");
writeFileSync(momentsPath, JSON.stringify(mo, null, 2));
console.error(`moments: ${momentsPath} (${mo.moments.length} moments, ${mo.errors.length} errors, ${mo.warnings.length} warnings)`);
if (mo.errors.length) process.exitCode = 1;
