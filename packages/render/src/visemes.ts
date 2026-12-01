/**
 * Presenter animation data — L2.
 *
 * The render manifest embeds a deterministic animation timeline derived from
 * the lesson script itself (no audio analysis needed):
 *   text → grapheme→viseme map → per-frame mouth shape (lipsync),
 *   seeded LCG → blink events,
 *   [GESTURE …] directives → gesture marks.
 * The Remotion avatar consumes these; a real VRM blendshape rig can read the
 * same timeline later — the data format is the contract, not the renderer.
 */

import type { Beat } from "@saitory/lesson-format";

/** Oculus-style viseme set reduced to what our presenter rig needs. */
export type Viseme = "A" | "I" | "U" | "E" | "O" | "M" | "X"; // M=bilabial, X=rest

export interface VisemeEvent {
  /** Frame the mouth shape starts at. */
  frame: number;
  v: Viseme;
}

export interface GestureMark {
  /** Frame the gesture starts. */
  frame: number;
  durationFrames: number;
  /** Gesture name from `[GESTURE …]` (e.g. "point", "wave", "nod"). */
  name: string;
}

/** Viseme duration targets in seconds, before fitting to the speech window. */
const VOWEL_SEC = 0.09;
const BILABIAL_SEC = 0.06;
const CONSONANT_SEC = 0.045;

/** Grapheme → viseme. Covers Latin + Cyrillic lower/upper; unknown → X. */
export function graphemeViseme(ch: string): Viseme {
  const c = ch.toLowerCase();
  if ("aая".includes(c)) return "A";
  if ("eэеё".includes(c)) return "E";
  if ("iиыy".includes(c)) return "I";
  if ("oо".includes(c)) return "O";
  if ("uу".includes(c)) return "U";
  if ("mbpмбпфvfw".includes(c)) return "M"; // lip contact
  return "X";
}

const isLetter = (ch: string) => /[a-zа-яё]/i.test(ch);

/**
 * Map `text` to viseme events inside [startSec, endSec]: letters get per-class
 * durations, then the whole run is time-scaled to fit the window (speech
 * speeds up/slows down like TTS alignment would). Non-letters add pauses.
 */
export function visemeTimeline(
  text: string,
  startSec: number,
  endSec: number,
  fps: number,
): VisemeEvent[] {
  const out: { t: number; v: Viseme }[] = [];
  let t = startSec;
  let prev: Viseme | null = null;
  const push = (v: Viseme, dur: number) => {
    if (v !== prev) {
      out.push({ t, v });
      prev = v;
    }
    t += dur;
  };
  for (const ch of text) {
    if (!isLetter(ch)) {
      t += ch === " " ? 0.03 : 0.06; // short gap for spaces, longer for punctuation
      continue;
    }
    const v = graphemeViseme(ch);
    push(v, v === "M" ? BILABIAL_SEC : v === "X" ? CONSONANT_SEC : VOWEL_SEC);
  }
  if (out.length === 0) return [];
  // Fit to window like a TTS alignment pass: clamp scale to sane speech rates.
  const natural = t - startSec;
  const window = Math.max(0.001, endSec - startSec);
  const scale = Math.min(3, Math.max(0.4, window / natural));
  // Merge consecutive events closer than one frame after scaling.
  const events: VisemeEvent[] = [];
  for (const e of out) {
    const frame = Math.round((startSec + (e.t - startSec) * scale) * fps);
    const lastEvent = events[events.length - 1];
    if (lastEvent && frame <= lastEvent.frame) {
      lastEvent.v = e.v;
    } else {
      events.push({ frame, v: e.v });
    }
  }
  // Mouth returns to rest at the end of the window.
  events.push({ frame: Math.round(endSec * fps), v: "X" });
  return events;
}

/** Deterministic PRNG (LCG) so blinks are stable frame-for-frame. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** Blink start frames, spaced 2.4–4.6 s apart. `seed` → pass lesson title hash. */
export function blinkEvents(startSec: number, endSec: number, fps: number, seed = 7): number[] {
  const rand = lcg(seed);
  const out: number[] = [];
  let t = startSec + 0.8 + rand() * 1.5;
  while (t < endSec) {
    out.push(Math.round(t * fps));
    t += 2.4 + rand() * 2.2;
  }
  return out;
}

/** String hash → uint32 seed for the LCG. */
export function seedFrom(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  }
  return h >>> 0;
}

// ---------- audio-derived visemes (V-2) ----------

/** Minimal timing-track shape (Rhubarb alphabet) — declared structurally so
 *  @saitory/render needs no dependency on the voice package. */
export interface TimedShape {
  t: number;
  dur: number;
  shape: string;
}

/**
 * Rhubarb mouth shape (Preston-Blair) → our reduced viseme set.
 *   A closed (M/B/P) → M;  B default slack → X;  C eh/e → E;  D wide aa → A;
 *   E rounded oh → O;  F puckered oo/uw → U;  G labiodental f/v → M;
 *   H tongue-visible l/th → I;  X/unknown → X (rest).
 */
export function rhubarbToViseme(shape: string): Viseme {
  switch (shape) {
    case "A": return "M";
    case "C": return "E";
    case "D": return "A";
    case "E": return "O";
    case "F": return "U";
    case "G": return "M";
    case "H": return "I";
    default: return "X"; // B (slack default), X (idle), unknown
  }
}

/**
 * Convert a voice-service timing track into frame events starting at
 * `offsetSec`. Same-frame events merge (later shape wins); mouth returns to
 * X at the track's end so silence reads as a closed mouth.
 */
export function shapesToVisemeEvents(
  shapes: ReadonlyArray<TimedShape>,
  offsetSec: number,
  fps: number,
): VisemeEvent[] {
  if (shapes.length === 0) return [];
  const events: VisemeEvent[] = [];
  for (const s of [...shapes].sort((a, b) => a.t - b.t)) {
    const frame = Math.round((offsetSec + s.t) * fps);
    const v = rhubarbToViseme(s.shape);
    const last = events[events.length - 1];
    if (last && frame <= last.frame) {
      last.v = v;
    } else {
      events.push({ frame, v });
    }
  }
  const lastShape = shapes.reduce((m, s) => Math.max(m, s.t + s.dur), 0);
  const endFrame = Math.round((offsetSec + lastShape) * fps);
  const lastEvent = events[events.length - 1];
  if (lastEvent && lastEvent.frame <= endFrame && lastEvent.v !== "X") {
    events.push({ frame: endFrame, v: "X" });
  }
  return events;
}

const GESTURE_SEC = 1.6;

/**
 * `[GESTURE name]` directives land inside their beat, spread evenly so each
 * mark owns a slice of the segment; a gesture plays for GESTURE_SEC.
 */
export function gestureMarks(
  beat: Beat,
  startSec: number,
  durationSec: number,
  fps: number,
): GestureMark[] {
  const marks = beat.directives.filter((d) => d.kind === "GESTURE");
  if (marks.length === 0) return [];
  const slot = durationSec / marks.length;
  return marks.map((d, i) => ({
    frame: Math.round((startSec + (i + 0.5) * slot - GESTURE_SEC / 2) * fps),
    durationFrames: Math.round(GESTURE_SEC * fps),
    name: d.args.trim(),
  }));
}
