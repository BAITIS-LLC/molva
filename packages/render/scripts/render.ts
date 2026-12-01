/**
 * Lesson → mp4. Bundled to render.mjs (esbuild) so plain `node` runs it.
 *
 *   node scripts/render.mjs <lesson.fountain> <out.mp4> [--frames=a-b] [--manifest-only]
 *
 * Sidecars next to the script, all optional: `<lesson>.graphics.json`,
 * `<lesson>.quiz.json`, `<lesson>.audio/` (recorded lines) and `<lesson>.assets/`
 * (pictures and clips the script names by hash — the layout Studio exports).
 *
 * Generates the synthetic music/narration tracks into public/ (WAV, PCM16),
 * builds the RenderManifest, then shells out to `remotion render`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { lintLesson, parseLesson } from "@saitory/lesson-format";
import type { InfographicMap } from "@saitory/infographics";
import { buildTimeline, type QuizMap } from "../src/index";
import { assetRefs, resolveAssets } from "../src/asset-files";
import { playerSidecar } from "../src/sidecar";
import { providerFromEnv, speakBeats, ingestRecordings, mixdown } from "@saitory/voice";

const PKG = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = resolve(PKG, "../..");
const PUBLIC_DIR = resolve(PKG, "public");
const SAMPLE_RATE = 22050;

// ---------- tiny WAV synth (synthetic audio only) ----------

function wavBytes(samples: Float32Array, sampleRate = SAMPLE_RATE): Buffer {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  return buf;
}

/** Slow synth pad: Am–F–C–G triads, soft attack — unmistakably synthetic. */
function synthMusic(durationSec: number): Float32Array {
  const sr = SAMPLE_RATE;
  const n = Math.ceil(durationSec * sr);
  const out = new Float32Array(n);
  const chords = [
    [220.0, 261.63, 329.63], // Am
    [174.61, 220.0, 261.63], // F
    [196.0, 261.63, 329.63], // C
    [196.0, 246.94, 293.66], // G
  ];
  const chordLen = 8;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const chord = chords[Math.floor(t / chordLen) % chords.length]!;
    const local = t % chordLen;
    const env = Math.min(1, local / 1.5) * Math.min(1, (chordLen - local) / 1.5);
    let s = 0;
    for (const f of chord) {
      s += Math.sin(2 * Math.PI * f * t) * 0.25;
      s += Math.sin(2 * Math.PI * f * 1.005 * t) * 0.1;
    }
    out[i] = s * env * 0.5;
  }
  return out;
}

/** Placeholder "narrator": AM tone inside speech windows, silence elsewhere. */
function synthNarration(durationSec: number, windows: ReadonlyArray<readonly [number, number]>): Float32Array {
  const sr = SAMPLE_RATE;
  const n = Math.ceil(durationSec * sr);
  const out = new Float32Array(n);
  for (const [a, b] of windows) {
    const i0 = Math.floor(a * sr);
    const i1 = Math.min(n, Math.ceil(b * sr));
    for (let i = i0; i < i1; i++) {
      const t = i / sr;
      const u = t - a;
      const len = b - a;
      const edge = Math.min(1, Math.min(u, len - u) / 0.15);
      const am = 0.6 + 0.4 * Math.sin(2 * Math.PI * 4.3 * t);
      const wobble = 175 + 18 * Math.sin(2 * Math.PI * 0.9 * t);
      out[i] = Math.sin(2 * Math.PI * wobble * t) * am * 0.3 * edge;
    }
  }
  return out;
}

/** Decode a PCM16 wav produced by wavBytes/mixdown back to Float32 PCM. */
function readWav(path: string): Float32Array {
  const wav = readFileSync(path);
  const pcm = new Float32Array((wav.length - 44) / 2);
  for (let i = 0; i < pcm.length; i++) pcm[i] = wav.readInt16LE(44 + i * 2) / 32767;
  return pcm;
}

// ---------- main ----------

const args = process.argv.slice(2);
const framesArg = args.find((a) => a.startsWith("--frames="))?.split("=")[1];
const heightArg = args.find((a) => a.startsWith("--height="))?.split("=")[1];
const manifestOnly = args.includes("--manifest-only");
const positional = args.filter((a) => !a.startsWith("--"));
const [lessonPath, outPath] = positional;
if (!lessonPath || !outPath) {
  console.error("usage: render.mjs <lesson.fountain> <out.mp4> [--frames=a-b] [--manifest-only]");
  process.exit(2);
}

const src = readFileSync(resolve(REPO, lessonPath), "utf8");
const { findings } = lintLesson(src);
for (const f of findings) {
  console.error(`lint ${f.severity} ${f.code}${f.line ? ` @${f.line}` : ""}: ${f.message}`);
}

const { doc } = parseLesson(src);

// Optional sidecars: `<lesson>.graphics.json` (infographic data) and
// `<lesson>.quiz.json` (quiz questions with options and explanations).
const graphicsPath = resolve(REPO, lessonPath).replace(/\.fountain$/, ".graphics.json");
let infographics: InfographicMap = {};
if (existsSync(graphicsPath)) {
  infographics = JSON.parse(readFileSync(graphicsPath, "utf8")) as InfographicMap;
  console.error(`graphics: ${graphicsPath} (${Object.keys(infographics).length} entries)`);
}
const quizPath = resolve(REPO, lessonPath).replace(/\.fountain$/, ".quiz.json");
let quizzes: QuizMap = {};
if (existsSync(quizPath)) {
  quizzes = JSON.parse(readFileSync(quizPath, "utf8")) as QuizMap;
  console.error(`quiz: ${quizPath} (${Object.keys(quizzes).length} entries)`);
}

// V-2: synthesize narration per beat (voice service → cli engine → synthetic
// local). Audio grounds the timeline's durations and visemes; beats that
// fail fall back to the text estimate so a dead service never kills a render.
const beats = doc.beats.filter(
  (b) => b.name !== "(preamble)" || b.says.length > 0 || b.directives.length > 0,
);
mkdirSync(PUBLIC_DIR, { recursive: true });
const speech = await speakBeats(
  beats.map((b, index) => ({ index, text: b.says.map((s) => s.text).join(" ") })),
  {
    ...(process.env.VOICE_SERVICE_URL ? { serviceUrl: process.env.VOICE_SERVICE_URL } : {}),
    outDir: PUBLIC_DIR,
    provider: providerFromEnv(),
    log: (m) => console.error(`voice: ${m}`),
  },
);
// V-3: teacher-recorded wavs in `<lesson>.audio/<beatIndex>.wav` override
// synthesized speech for their beats — the recording is used verbatim
// (no cloning) and analyzed by rhubarb into a timing track when available.
const audioDir = resolve(REPO, lessonPath).replace(/\.fountain$/, ".audio");
if (existsSync(audioDir)) {
  const recs = readdirSync(audioDir)
    .map((f) => /^(\d+)\.wav$/.exec(f))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ index: Number(m[1]), wavPath: join(audioDir, m[0]) }));
  if (recs.length > 0) {
    const recorded = await ingestRecordings(recs, {
      outDir: PUBLIC_DIR,
      ...(process.env.RHUBARB_BIN ? { rhubarbBin: process.env.RHUBARB_BIN } : {}),
      log: (m) => console.error(`voice: ${m}`),
    });
    for (const r of recorded) {
      const i = speech.findIndex((s) => s.index === r.index);
      if (i >= 0) speech[i] = r;
      else speech.push(r);
    }
    console.error(`voice: ${recs.length} teacher recording(s) ingested from ${audioDir}`);
  }
}
const spoken = speech.filter((s) => !s.failed && s.durationSec > 0);
console.error(`voice: ${spoken.length}/${speech.length} beats with audio`);

const manifest = buildTimeline(doc, {
  musicSrc: "music.wav",
  narrationSrc: "narration.wav",
  infographics,
  quizzes,
  speech,
});
const durationSec = manifest.durationFrames / manifest.fps;
console.error(
  `timeline: ${manifest.segments.length} segments, ${manifest.subtitles.length} cues, ` +
    `${manifest.chapters.length} chapters, ${durationSec.toFixed(1)}s @${manifest.fps}fps`,
);

writeFileSync(resolve(PUBLIC_DIR, "music.wav"), wavBytes(synthMusic(durationSec)));
// Narration: real per-beat wavs mixed onto the timeline when voice produced
// audio; otherwise the old placeholder tone inside the estimate windows.
if (spoken.length > 0) {
  // speech is per beat: start at the first segment of that beat (a beat may be several segments)
  const segStart = new Map<number, number>();
  for (const s of manifest.segments) { const b = s.beatIndex ?? s.index; if (!segStart.has(b)) segStart.set(b, s.startFrame / manifest.fps); }
  const pieces = speech
    .filter((s) => !s.failed && s.durationSec > 0)
    .map((s) => {
      const wav = readFileSync(resolve(PUBLIC_DIR, s.src));
      const pcm = new Float32Array((wav.length - 44) / 2);
      for (let i = 0; i < pcm.length; i++) pcm[i] = wav.readInt16LE(44 + i * 2) / 32767;
      return { startSec: segStart.get(s.index) ?? 0, pcm };
    });
  writeFileSync(resolve(PUBLIC_DIR, "narration.wav"), wavBytes(mixdown(pieces, durationSec)));
} else {
  writeFileSync(
    resolve(PUBLIC_DIR, "narration.wav"),
    wavBytes(synthNarration(durationSec, manifest.speechWindows)),
  );
}

// R-2: audio-only variant — music + narration mixed to a single wav for
// low-bandwidth / audio-mode playback (no video needed).
const musicPcm = readWav(resolve(PUBLIC_DIR, "music.wav"));
const narrationPcm = readWav(resolve(PUBLIC_DIR, "narration.wav"));
const mixed = new Float32Array(Math.max(musicPcm.length, narrationPcm.length));
for (let i = 0; i < mixed.length; i++)
  mixed[i] = Math.max(-1, Math.min(1, (musicPcm[i] ?? 0) + (narrationPcm[i] ?? 0)));
writeFileSync(resolve(PUBLIC_DIR, "audio.wav"), wavBytes(mixed));

// Pictures and clips named by the script: `<lesson>.assets/<sha256>.<ext>`.
const refs = assetRefs(doc);
if (refs.length > 0) {
  const assetsDir = resolve(REPO, lessonPath).replace(/\.fountain$/, ".assets");
  const found = resolveAssets(refs, assetsDir, PUBLIC_DIR);
  if (Object.keys(found.assets).length > 0) manifest.assets = found.assets;
  console.error(`assets: ${Object.keys(found.assets).length} of ${refs.length} from ${assetsDir}`);
  for (const h of found.missing) console.error(`assets: ${h.slice(0, 12)}… not found — its slide renders as a labelled placeholder`);
  for (const n of found.mismatched) console.error(`assets: ${n} is not the file the script names (hash differs) — not used`);
}

// R-2: declare delivery variants + payload weight so the Classroom player
// can pick 480p/720p or audio-only.
manifest.variants = [
  ...(manifestOnly
    ? []
    : [
        {
          kind: "video" as const,
          height: heightArg ? Number(heightArg) : manifest.height,
          uri: outPath,
        },
      ]),
  { kind: "audio" as const, uri: "audio.wav" },
];
const sizeOf = (p: string) => (existsSync(p) ? statSync(p).size : 0);
manifest.weightBytes =
  sizeOf(resolve(PUBLIC_DIR, "music.wav")) +
  sizeOf(resolve(PUBLIC_DIR, "narration.wav")) +
  sizeOf(resolve(PUBLIC_DIR, "audio.wav")) +
  sizeOf(resolve(REPO, outPath));

const outAbs = resolve(REPO, outPath);
mkdirSync(dirname(outAbs), { recursive: true });
const manifestPath = resolve(dirname(outAbs), "lesson-manifest.json");
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
const propsPath = resolve(dirname(outAbs), "lesson-props.json");
writeFileSync(propsPath, JSON.stringify({ manifest }));
console.error(`manifest: ${manifestPath}`);
// The same chapters and captions in the Classroom player's units (seconds), at the timings
// this render really has. The script's own estimate assumes 150 words a minute; a real voice
// does not keep to it. Upload this file with the MP4 (Teacher cabinet → Lesson videos).
const sidecarPath = resolve(dirname(outAbs), "sidecar.json");
writeFileSync(sidecarPath, JSON.stringify(playerSidecar(manifest), null, 2));
console.error(`sidecar: ${sidecarPath} — upload it with the video so chapters and captions match it`);

if (manifestOnly) process.exit(0);

const cliArgs = [
  "remotion",
  "render",
  "src/remotion/index.ts",
  "LessonVideo",
  outAbs,
  `--props=${propsPath}`,
];
if (framesArg) cliArgs.push(`--frames=${framesArg}`);
if (heightArg) cliArgs.push(`--height=${heightArg}`);
// Containers and CI: an installed Chrome and a software GL, instead of the browser Remotion downloads.
if (process.env.RENDER_BROWSER) cliArgs.push(`--browser-executable=${process.env.RENDER_BROWSER}`);
if (process.env.RENDER_GL) cliArgs.push(`--gl=${process.env.RENDER_GL}`);
execFileSync("npx", cliArgs, { cwd: PKG, stdio: "inherit" });

// Embed chapter marks into the mp4 (ffmpeg post-pass, re-mux only).
if (manifest.chapters.length > 0) {
  const metaPath = resolve(dirname(outAbs), "chapters.txt");
  const lines = [";FFMETADATA1", `title=${manifest.title}`];
  manifest.chapters.forEach((c, i) => {
    const startMs = Math.round((c.frame / manifest.fps) * 1000);
    const next = manifest.chapters[i + 1];
    const endMs = next
      ? Math.round((next.frame / manifest.fps) * 1000) - 1
      : Math.round((manifest.durationFrames / manifest.fps) * 1000);
    lines.push("[CHAPTER]", "TIMEBASE=1/1000", `START=${startMs}`, `END=${endMs}`, `title=${c.title}`);
  });
  writeFileSync(metaPath, lines.join("\n"));
  const tmpOut = outAbs.replace(/\.mp4$/, ".chapters.mp4");
  try {
    execFileSync(
      "ffmpeg",
      ["-y", "-i", outAbs, "-i", metaPath, "-map_metadata", "1", "-codec", "copy", tmpOut],
      { stdio: "pipe" },
    );
    execFileSync("mv", [tmpOut, outAbs]);
    console.error(`chapters: ${manifest.chapters.length} embedded`);
  } catch {
    console.error("chapters: ffmpeg unavailable — mp4 exported without chapter metadata");
  }
}
console.error(`done: ${outAbs}`);
