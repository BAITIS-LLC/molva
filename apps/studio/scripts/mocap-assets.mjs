// V-9b: local assets for the teacher→avatar recorder — runs before dev/build.
// MediaPipe wasm (Apache-2.0) is copied from node_modules; the two .task models
// are fetched once into public/mediapipe/models and then served locally, so the
// recorder makes no external calls at runtime (offline class server too).
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, "..", "public");
const req = createRequire(import.meta.url);
const vision = dirname(req.resolve("@mediapipe/tasks-vision"));
mkdirSync(join(pub, "mediapipe", "models"), { recursive: true });
cpSync(join(vision, "wasm"), join(pub, "mediapipe", "wasm"), { recursive: true });
mkdirSync(join(pub, "presenter"), { recursive: true });
const vrm = join(here, "..", "..", "..", "assets", "presenter", "animebase_v4_neutral.vrm");
if (existsSync(vrm)) cpSync(vrm, join(pub, "presenter", "animebase_v4_neutral.vrm"));
const MODELS = {
  "face_landmarker.task": "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
  "pose_landmarker_lite.task": "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
};
for (const [name, url] of Object.entries(MODELS)) {
  const out = join(pub, "mediapipe", "models", name);
  if (existsSync(out)) continue;
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    writeFileSync(out, Buffer.from(await r.arrayBuffer()));
    console.log(`mocap-assets: ${name} fetched`);
  } catch (e) {
    // a build without the models would ship a recorder that cannot start — fail the build
    // (dev keeps going with a warning; MOCAP_ASSETS_OPTIONAL=1 lets CI build without them)
    const strict = process.env.npm_lifecycle_event === "prebuild" && process.env.MOCAP_ASSETS_OPTIONAL !== "1";
    console[strict ? "error" : "warn"](`mocap-assets: ${name} not fetched (${e.message}) — put it into public/mediapipe/models/ by hand for offline use`);
    if (strict) process.exitCode = 1;
  }
}
