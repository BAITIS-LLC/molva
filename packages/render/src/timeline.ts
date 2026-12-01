import {
  beatSpeechSeconds,
  parseBeatTime,
  type Beat,
  type LessonDoc,
  isScreenDirective,
  parsePresenterArgs,
  presetPlacement,
} from "@saitory/lesson-format";
import type { InfographicMap } from "@saitory/infographics";
import { blinkEvents, gestureMarks, seedFrom, shapesToVisemeEvents, visemeTimeline, type TimedShape } from "./visemes";
import type { QuizMap } from "./quiz";
import type {
  ChapterMark,
  PresenterMode,
  RenderManifest,
  ScreenSpec,
  SegmentSpec,
  SubtitleCue,
} from "./manifest";

export const FPS = 30;
export const WIDTH = 1280;
export const HEIGHT = 720;
/** A beat never shows for less than this, even with no narration. */
export const MIN_SEGMENT_SEC = 2;
/** Quiz/demo screens need dwell time the speech estimate doesn't give them. */
export const MIN_INTERACTIVE_SEC = 15;
/** Subtitle cues shorter than this are hard to read. */
export const MIN_CUE_SEC = 0.8;
export const MUSIC_BASE_VOLUME = 0.1; // −20 dB
export const MUSIC_DUCK_VOLUME = 0.025; // under speech
interface BeatTiming {
  beat: Beat;
  startSec: number;
  durationSec: number;
}

function declaredStart(beat: Beat): number | undefined {
  const last = [...beat.directives].reverse().find((d) => d.kind === "BEAT");
  return last ? parseBeatTime(last.args) : undefined;
}

/** Per-beat synthesized speech (V-2): real audio grounds durations/visemes. */
export interface BeatSpeech {
  index: number;
  src: string;
  durationSec: number;
  shapes: TimedShape[];
  /** Set when synthesis failed — the beat falls back to the text estimate. */
  failed?: boolean;
}

/** Trailing pause appended to a synthesized beat's audio (breath room). */
export const SPEECH_TAIL_SEC = 0.3;

/**
 * Beat starts: explicit `[BEAT t]` when present, otherwise right after the
 * previous beat. A beat's duration is the gap to the next declared start, or
 * its speech length — real audio when synthesized (V-2), else the estimate —
 * when the next beat has none (or it is the last).
 */
export function computeBeatTimings(beats: Beat[], speech?: ReadonlyArray<BeatSpeech>): BeatTiming[] {
  const speechOf = (i: number) => speech?.find((s) => s.index === i && !s.failed && s.durationSec > 0);
  const timings: BeatTiming[] = [];
  let cursor = 0;
  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i]!;
    const start = declaredStart(beat) ?? cursor;
    timings.push({ beat, startSec: start, durationSec: 0 });
    const spoken = speechOf(i);
    const natural = spoken ? spoken.durationSec + SPEECH_TAIL_SEC : beatSpeechSeconds(beat);
    cursor = start + Math.max(natural, MIN_SEGMENT_SEC);
  }
  for (let i = 0; i < timings.length; i++) {
    const next = timings[i + 1];
    const interactive = ["quiz", "demo", "ai-demo"].includes(screenSpec(timings[i]!.beat)?.kind ?? "");
    const floor = interactive ? MIN_INTERACTIVE_SEC : MIN_SEGMENT_SEC;
    if (next && declaredStart(next.beat) !== undefined) {
      timings[i]!.durationSec = Math.max(next.startSec - timings[i]!.startSec, 0);
    } else {
      const spoken = speechOf(i);
      const natural = spoken ? spoken.durationSec + SPEECH_TAIL_SEC : beatSpeechSeconds(timings[i]!.beat);
      timings[i]!.durationSec = Math.max(natural, floor);
    }
  }
  return timings;
}

function presenterOf(beat: Beat): { mode: PresenterMode; rect: { x: number; y: number; w: number; h: number } | null } {
  const last = [...beat.directives]
    .filter(isScreenDirective)
    .reverse()
    .find((d) => d.kind === "presenter");
  const placement = (last ? parsePresenterArgs(last.args) : null) ?? presetPlacement("corner")!;
  const mode: PresenterMode = placement.layout === "full" ? "full" : placement.rect ? "corner" : "off";
  return { mode, rect: placement.rect };
}

function screenSpec(beat: Beat): ScreenSpec | null {
  const visuals = beat.directives.filter(
    (d) => (isScreenDirective(d) && d.kind !== "presenter") || d.kind === "AI-DEMO",
  );
  const last = visuals[visuals.length - 1];
  if (!last) return null;
  if (last.kind === "AI-DEMO") return { kind: "ai-demo", args: last.args };
  return { kind: last.kind, args: last.args };
}

interface Shot { screen: ScreenSpec; words: number; own: number }
const specOf = (d: Beat["directives"][number]): ScreenSpec => (d.kind === "AI-DEMO" ? { kind: "ai-demo", args: d.args } : { kind: d.kind as ScreenSpec["kind"], args: d.args });
const WORDS_PER_SEC = 2.5; // the linter's 150 words a minute

/**
 * The pictures of a beat, in order, each with the words spoken over it.
 *
 * A visual directive is on screen for the speech that follows it, until the next
 * visual directive. Speech before the first one belongs to the first picture: it is
 * up from the start of the beat. A directive with no speech before the next one is
 * replaced by it — stacked directives still mean "the last one wins", as they always did.
 *
 * So a beat with one picture is one shot, exactly as before; a beat written as rows
 * (picture, line, picture, line) becomes one shot per row, and the video changes
 * when the pacing check says it should.
 */
export function beatShots(beat: Beat): Shot[] {
  const count = (t: string) => t.split(/\s+/).filter(Boolean).length;
  const events = [
    ...beat.says.map((x) => ({ line: x.line, words: count(x.text), visual: null as Beat["directives"][number] | null })),
    ...beat.directives.filter((d) => (isScreenDirective(d) && d.kind !== "presenter") || d.kind === "AI-DEMO").map((d) => ({ line: d.line, words: 0, visual: d as Beat["directives"][number] | null })),
  ].sort((a, b) => a.line - b.line);
  const shots: Shot[] = [];
  let lead = 0;
  for (const e of events) {
    const last = shots[shots.length - 1];
    if (!e.visual) { if (last) { last.words += e.words; last.own += e.words; } else lead += e.words; continue; }
    if (last && last.own === 0) { last.screen = specOf(e.visual); continue; }
    shots.push({ screen: specOf(e.visual), words: shots.length === 0 ? lead : 0, own: 0 });
  }
  return shots;
}

function subtitleCues(beat: Beat, startSec: number, durationSec: number, fps: number): SubtitleCue[] {
  const says = beat.says;
  if (says.length === 0 || durationSec <= 0) return [];
  const words = says.map((s) => s.text.split(/\s+/).filter(Boolean).length);
  const total = words.reduce((a, b) => a + b, 0);
  const cues: SubtitleCue[] = [];
  let t = startSec;
  for (let i = 0; i < says.length; i++) {
    const share = total > 0 ? words[i]! / total : 1 / says.length;
    const dur = Math.max(durationSec * share, Math.min(MIN_CUE_SEC, durationSec));
    const end = i === says.length - 1 ? startSec + durationSec : t + dur;
    cues.push({
      startFrame: Math.round(t * fps),
      endFrame: Math.round(end * fps),
      text: says[i]!.text,
    });
    t = end;
  }
  return cues;
}

/**
 * Chapters come from the beat structure: every beat opens a chapter at its
 * start; a `[CHAPTER "…"]` directive overrides the title, extra ones append.
 */
function chapterMarks(beat: Beat, startFrame: number): ChapterMark[] {
  const declared = beat.directives.filter((d) => d.kind === "CHAPTER");
  const first = declared[0];
  const marks: ChapterMark[] = [
    { frame: startFrame, title: first ? first.args.replace(/^"|"$/g, "") : beat.name },
  ];
  for (const extra of declared.slice(1)) {
    marks.push({ frame: startFrame, title: extra.args.replace(/^"|"$/g, "") });
  }
  return marks;
}

export interface BuildTimelineOptions {
  fps?: number;
  width?: number;
  height?: number;
  musicSrc?: string;
  narrationSrc?: string;
  presenterName?: string;
  infographics?: InfographicMap;
  quizzes?: QuizMap;
  /** V-2: synthesized per-beat speech — grounds durations + visemes on audio. */
  speech?: ReadonlyArray<BeatSpeech>;
}

export function buildTimeline(doc: LessonDoc, opts: BuildTimelineOptions = {}): RenderManifest {
  const fps = opts.fps ?? FPS;
  const beats = doc.beats.filter(
    (b) => b.name !== "(preamble)" || b.says.length > 0 || b.directives.length > 0,
  );
  const timings = computeBeatTimings(beats, opts.speech);

  // One segment per picture. A beat with a single picture (or none) is one segment, as before.
  const segments: SegmentSpec[] = [];
  timings.forEach((t, i) => {
    const p = presenterOf(t.beat);
    const base = {
      beat: t.beat.name === "(preamble)" ? doc.meta.title ?? "Intro" : t.beat.name,
      beatIndex: i, line: t.beat.line, presenter: p.mode, presenterRect: p.rect,
    };
    const beatStart = Math.round(t.startSec * fps), beatFrames = Math.max(1, Math.round(t.durationSec * fps));
    const shots = beatShots(t.beat);
    if (shots.length <= 1) {
      segments.push({ ...base, index: segments.length, startFrame: beatStart, durationFrames: beatFrames, screen: screenSpec(t.beat) });
      return;
    }
    // Each picture holds for its share of the beat's words; a silent one, or one the
    // learner has to act on, still gets enough time to be read.
    const weight = shots.map((sh) => Math.max(sh.words, (["quiz", "demo", "ai-demo"].includes(sh.screen.kind) ? MIN_INTERACTIVE_SEC : MIN_SEGMENT_SEC) * WORDS_PER_SEC));
    const total = weight.reduce((a, b) => a + b, 0);
    let at = 0, acc = 0;
    shots.forEach((sh, n) => {
      acc += weight[n]!;
      const end = n === shots.length - 1 ? beatFrames : Math.round((acc / total) * beatFrames);
      segments.push({ ...base, index: segments.length, startFrame: beatStart + at, durationFrames: Math.max(1, end - at), screen: sh.screen });
      at = end;
    });
  });

  const subtitles = timings.flatMap((t) =>
    subtitleCues(t.beat, t.startSec, t.durationSec, fps),
  );
  const chapters = timings.flatMap((t) =>
    chapterMarks(t.beat, Math.round(t.startSec * fps)),
  );
  const speechWindows: Array<[number, number]> = timings
    .filter((t) => t.beat.says.length > 0)
    .map((t) => [t.startSec, t.startSec + t.durationSec]);
  const durationFrames = segments.reduce((m, s) => Math.max(m, s.startFrame + s.durationFrames), 0);

  // Presenter animation timeline (L2/V-2): visemes come from the audio
  // timing track when the voice service produced one; beats without a track
  // (or with a failed synthesis) fall back to the grapheme estimate.
  const visemes = timings.flatMap((t, i) => {
    const spoken = opts.speech?.find((s) => s.index === i && !s.failed);
    if (spoken && spoken.shapes.length > 0) {
      return shapesToVisemeEvents(spoken.shapes, t.startSec, fps);
    }
    return t.beat.says.length === 0
      ? []
      : visemeTimeline(
          t.beat.says.map((s) => s.text).join(" "),
          t.startSec,
          t.startSec + t.durationSec,
          fps,
        );
  });
  const blinks = blinkEvents(0, durationFrames / fps, fps, seedFrom(doc.meta.title ?? "lesson"));
  const gestures = timings.flatMap((t) => gestureMarks(t.beat, t.startSec, t.durationSec, fps));

  const manifest: RenderManifest = {
    version: 1,
    fps,
    width: opts.width ?? WIDTH,
    height: opts.height ?? HEIGHT,
    durationFrames,
    title: doc.meta.title ?? "Untitled lesson",
    segments,
    subtitles,
    chapters,
    speechWindows,
    visemes,
    blinks,
    gestures,
    presenterName: opts.presenterName ?? doc.meta.presenter ?? "PRESENTER",
  };
  if (doc.meta.objective) manifest.objective = doc.meta.objective;
  if (opts.musicSrc) {
    manifest.music = {
      src: opts.musicSrc,
      baseVolume: MUSIC_BASE_VOLUME,
      duckVolume: MUSIC_DUCK_VOLUME,
    };
  }
  if (opts.narrationSrc) manifest.narration = { src: opts.narrationSrc };
  if (opts.infographics && Object.keys(opts.infographics).length > 0) {
    manifest.infographics = opts.infographics;
  }
  if (opts.quizzes && Object.keys(opts.quizzes).length > 0) {
    manifest.quizzes = opts.quizzes;
  }
  return manifest;
}

/**
 * Music volume at time `t`: `duck` inside speech windows, `base` outside,
 * with `ramp` seconds fades at the edges.
 */
export function musicVolumeAt(
  t: number,
  windows: ReadonlyArray<readonly [number, number]>,
  base = MUSIC_BASE_VOLUME,
  duck = MUSIC_DUCK_VOLUME,
  ramp = 0.3,
): number {
  let v = base;
  for (const [a, b] of windows) {
    if (t >= a + ramp && t <= b - ramp) {
      v = Math.min(v, duck);
    } else if (t >= a && t < a + ramp) {
      v = Math.min(v, base - ((base - duck) * (t - a)) / ramp);
    } else if (t > b - ramp && t <= b) {
      v = Math.min(v, duck + ((base - duck) * (t - (b - ramp))) / ramp);
    }
  }
  return v;
}
