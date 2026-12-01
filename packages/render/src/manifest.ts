/**
 * RenderManifest — the JSON contract between the lesson IR (`lesson-format`)
 * and the Remotion composition. Produced by `buildTimeline`, consumed by
 * `<LessonVideo>` and by the mp4 render CLI. Everything is precomputed in
 * frames so the composition stays a pure projection of the manifest.
 */

import type { InfographicMap } from "@saitory/infographics";
import type { QuizMap } from "./quiz";
import type { GestureMark, VisemeEvent } from "./visemes";

export type PresenterMode = "full" | "corner" | "off";

export interface ScreenSpec {
  /** Directive kind: text | image | infographic | demo | quiz | ai-demo. */
  kind: string;
  /** Raw directive args (title text, asset name, quiz JSON, clip id…). */
  args: string;
}

export interface SegmentSpec {
  index: number;
  /**
   * Which beat this segment belongs to. A beat with several pictures is several
   * segments; per-beat data (speech, chapters) is keyed by this, not by `index`.
   * Absent on manifests built before beats could be split: then it equals `index`.
   */
  beatIndex?: number;
  /** Beat display name (`.LESSON Hook` → "Hook"; "(preamble)" for pre-scene content). */
  beat: string;
  /** Source line of the beat heading, for lint/diagnostics. */
  line: number;
  startFrame: number;
  durationFrames: number;
  presenter: PresenterMode;
  /** Percent of the 16:9 frame. Absent on older manifests; the mode then picks the preset. */
  presenterRect?: { x: number; y: number; w: number; h: number } | null;
  /** The picture of this segment, or null (title card shown). */
  screen: ScreenSpec | null;
}

export interface SubtitleCue {
  startFrame: number;
  endFrame: number;
  text: string;
}

export interface ChapterMark {
  frame: number;
  title: string;
}

export interface AudioSpec {
  /** Path resolved with `staticFile()` inside the composition. */
  src: string;
}

/** Runtime tints for the presenter mesh. Slot keys are material names. */
export interface PresenterLook {
  skin?: string;
  hair?: string;
  eyes?: string;
  outfit?: string;
  accessory?: string;
  slots?: Record<string, string>;
}

export interface RenderManifest {
  version: 1;
  fps: number;
  width: number;
  height: number;
  durationFrames: number;
  title: string;
  /** Lesson language (`ru`, `en`, …). Service labels follow it. */
  lang?: string;
  objective?: string;
  presenterName: string;
  segments: SegmentSpec[];
  subtitles: SubtitleCue[];
  chapters: ChapterMark[];
  /** Speech windows in seconds — drive ducking and the presenter pulse. */
  speechWindows: Array<[number, number]>;
  music?: AudioSpec & { baseVolume: number; duckVolume: number };
  narration?: AudioSpec;
  /** Resolved `name → data` entries for [SCREEN infographic] directives. */
  infographics?: InfographicMap;
  /** Resolved `name → quiz` entries for [SCREEN quiz] directives. */
  quizzes?: QuizMap;
  /**
   * Files named by `[SCREEN image asset:<sha256> …]` and `[SCREEN demo asset:<sha256> …]`,
   * by hash. In the Studio preview these are object URLs of the author's local files.
   */
  assets?: Record<string, { src: string; mime: string }>;
  /** Presenter lipsync: mouth shapes keyed to frames (from says text). */
  visemes?: VisemeEvent[];
  /** Blink event start frames (deterministic, seeded by lesson title). */
  blinks?: number[];
  /** [GESTURE …] marks resolved to frame windows. */
  gestures?: GestureMark[];
  /**
   * VRM inside `public/`, or an absolute URL (Studio base path).
   * Absent → the bundled neutral presenter.
   */
  presenterVrm?: string;
  /** Colours applied to the VRM materials for this render. */
  presenterLook?: PresenterLook;
  /** Plate behind the mesh. The parity still sets a known colour; videos use the dark card. */
  presenterPlate?: string;
  /** R-2: low-bandwidth delivery variants (video heights + audio-only track). */
  variants?: MediaVariant[];
  /** Approximate lesson payload weight in bytes (produced assets). */
  weightBytes?: number;
}

/** One playable variant of the lesson payload (R-2 low bandwidth). */
export interface MediaVariant {
  kind: "video" | "audio";
  /** e.g. 480 | 720 for video; undefined for audio */
  height?: number;
  uri: string;
}
