/**
 * Deterministic «Урок» checks (ADR-L1 D3).
 *
 * Timing model: speech is estimated at WORDS_PER_MINUTE wpm; `[BEAT mm:ss]`
 * declares a beat's planned start time (the LAST [BEAT] directive in a beat
 * wins). Visual events for the pacing gap are [SCREEN …] and [AI-DEMO …]
 * directives; [BEAT]/[CHAPTER]/[GESTURE] do not count.
 */
import type { Beat, LessonDoc, LessonFinding } from "./ir";
import { isVisualDirective } from "./ir";

export const WORDS_PER_MINUTE = 150;
export const MAX_GAP_SEC = 10;
export const MIN_DURATION_SEC = 6 * 60;
export const MAX_DURATION_SEC = 10 * 60;

/** R-2 low-bandwidth: assumed 480p streaming bitrate (video+audio) for the
 * weight estimate, and the payload budget above which Studio warns. */
export const LOW_BW_BITRATE_KBPS = 1000;
export const LOW_BW_LIMIT_MB = 100;

/** Default lesson template — beat order the lessons are built in. */
export const DEFAULT_TEMPLATE = [
  "hook",
  "why",
  "concept",
  "demo",
  "example",
  "recap+quiz",
] as const;

function words(text: string): number {
  return text.split(/\s+/).filter((w) => w.length > 0).length;
}

export function beatSpeechSeconds(beat: Beat): number {
  const w = beat.says.reduce((sum, s) => sum + words(s.text), 0);
  return (w / WORDS_PER_MINUTE) * 60;
}

/** `mm:ss` or `h:mm:ss` → seconds. */
export function parseBeatTime(s: string): number {
  const parts = s.split(":").map(Number);
  return parts.length === 3 ? parts[0]! * 3600 + parts[1]! * 60 + parts[2]! : parts[0]! * 60 + parts[1]!;
}

/** Planned start time of a beat if declared via [BEAT], else undefined. */
export function beatStart(beat: Beat): number | undefined {
  let t: number | undefined;
  for (const d of beat.directives) {
    if (d.kind === "BEAT") t = parseBeatTime(d.args);
  }
  return t;
}

/** Estimated lesson runtime in seconds (see module doc for the rule). */
export function estimateDurationSec(doc: LessonDoc): number {
  const allDeclared =
    doc.beats.length > 0 && doc.beats.every((b) => beatStart(b) !== undefined);
  if (allDeclared) {
    const last = doc.beats[doc.beats.length - 1]!;
    return beatStart(last)! + beatSpeechSeconds(last);
  }
  return doc.beats.reduce((sum, b) => sum + beatSpeechSeconds(b), 0);
}

/** Russian (and a few English) beat headings that mean a template beat. */
const BEAT_ALIASES: Record<string, (typeof DEFAULT_TEMPLATE)[number]> = {
  hook: "hook",
  вступление: "hook",
  зацеп: "hook",
  крючок: "hook",
  why: "why",
  зачем: "why",
  почему: "why",
  освещение: "why",
  concept: "concept",
  понятие: "concept",
  идея: "concept",
  объяснение: "concept",
  demo: "demo",
  демо: "demo",
  демонстрация: "demo",
  показ: "demo",
  example: "example",
  пример: "example",
  практика: "example",
  фазы: "example",
  "recap+quiz": "recap+quiz",
  итог: "recap+quiz",
  "итог и тест": "recap+quiz",
  тест: "recap+quiz",
  квиз: "recap+quiz",
  повтор: "recap+quiz",
};

function normalizeBeatName(name: string): string {
  const n = name.toLowerCase().replace(/^lesson\s+/, "").replace(/\s+/g, " ").trim();
  return BEAT_ALIASES[n] ?? n;
}

function checkObjective(doc: LessonDoc, out: LessonFinding[]): void {
  if (doc.meta.objectiveCount === 1) return;
  if (doc.meta.objectiveCount === 0) {
    out.push({
      code: "LESSON_OBJECTIVE_MISSING",
      severity: "error",
      message: "Title page must declare exactly one `Objective:`",
    });
    return;
  }
  out.push({
    code: "LESSON_OBJECTIVE_COUNT",
    severity: "error",
    message: `Title page declares ${doc.meta.objectiveCount} objectives — exactly one required`,
  });
}

function checkPacing(doc: LessonDoc, out: LessonFinding[]): void {
  for (const beat of doc.beats) {
    // Merge speech lines and visual directives by source line; a run of
    // speech between two visual events longer than MAX_GAP_SEC is a finding.
    const events: { line: number; words: number; visual: boolean }[] = [
      ...beat.says.map((s) => ({ line: s.line, words: words(s.text), visual: false })),
      ...beat.directives
        .filter(isVisualDirective)
        .map((d) => ({ line: d.line, words: 0, visual: true })),
    ].sort((a, b) => a.line - b.line);

    let runWords = 0;
    let runStart: number | null = null;
    const flush = () => {
      const sec = (runWords / WORDS_PER_MINUTE) * 60;
      if (sec > MAX_GAP_SEC && runStart !== null) {
        out.push({
          code: "LESSON_PACING_GAP",
          severity: "warning",
          message: `~${Math.round(sec)}s of speech without a visual change in beat "${beat.name}"`,
          line: runStart,
        });
      }
      runWords = 0;
      runStart = null;
    };
    for (const e of events) {
      if (e.visual) {
        flush();
      } else {
        if (runStart === null) runStart = e.line;
        runWords += e.words;
      }
    }
    flush();
  }
}

function checkDuration(doc: LessonDoc, out: LessonFinding[]): void {
  const total = estimateDurationSec(doc);
  if (total < MIN_DURATION_SEC || total > MAX_DURATION_SEC) {
    out.push({
      code: "LESSON_DURATION_RANGE",
      severity: "warning",
      // whole minutes are floored: 55 s is "0m55s", not "1m55s"
      message: `Estimated runtime ~${Math.floor(Math.round(total) / 60)}m${(Math.round(total) % 60)
        .toString()
        .padStart(2, "0")}s is outside the 6–10 min target`,
    });
  }
}

function checkSilentTest(doc: LessonDoc, out: LessonFinding[]): void {
  for (const beat of doc.beats) {
    if (!beat.directives.some(isVisualDirective)) {
      out.push({
        code: "LESSON_SILENT_TEST",
        severity: "error",
        message: `Beat "${beat.name}" has no [SCREEN]/[AI-DEMO] — the lesson must work with sound off`,
        line: beat.line,
      });
    }
  }
}

function checkTemplateOrder(doc: LessonDoc, out: LessonFinding[]): void {
  const beats = doc.beats.filter((b) => b.name !== "(preamble)");
  const names = beats.map((b) => normalizeBeatName(b.name));
  if (names.length === 0) return;

  const unknown = beats
    .map((b, i) => ({ norm: names[i]!, raw: b.name }))
    .filter((b) => !(DEFAULT_TEMPLATE as readonly string[]).includes(b.norm));
  if (unknown.length > 0) {
    out.push({
      code: "LESSON_TEMPLATE_ORDER",
      severity: "warning",
      message: `Beat(s) outside the default template: ${unknown.map((b) => b.raw).join(", ")}`,
    });
  }
  const indices = names.map((n) => (DEFAULT_TEMPLATE as readonly string[]).indexOf(n));
  const known = indices.filter((i) => i >= 0);
  for (let k = 1; k < known.length; k++) {
    if (known[k]! <= known[k - 1]!) {
      out.push({
        code: "LESSON_TEMPLATE_ORDER",
        severity: "warning",
        message: "Beats are out of template order (Hook → Why → Concept → Demo → Example → Recap+Quiz)",
      });
      break;
    }
  }
  const missing = DEFAULT_TEMPLATE.filter((t) => !names.includes(t));
  if (missing.length > 0) {
    out.push({
      code: "LESSON_TEMPLATE_ORDER",
      severity: "warning",
      message: `Template beat(s) missing: ${missing.join(", ")}`,
    });
  }
}

/**
 * R-2: estimated lesson payload in MB at the low-bandwidth bitrate —
 * the number Studio shows authors so a lesson stays downloadable on
 * weak connections.
 */
export function estimateLessonWeightMb(
  doc: LessonDoc,
  bitrateKbps = LOW_BW_BITRATE_KBPS,
): number {
  return (estimateDurationSec(doc) * bitrateKbps) / 8 / 1024;
}

function checkWeight(doc: LessonDoc, out: LessonFinding[]): void {
  const mb = estimateLessonWeightMb(doc);
  if (mb > LOW_BW_LIMIT_MB) {
    out.push({
      code: "LESSON_WEIGHT_HEAVY",
      severity: "warning",
      message: `Estimated lesson payload ~${mb.toFixed(0)} MB at 480p exceeds the ${LOW_BW_LIMIT_MB} MB low-bandwidth budget — consider splitting the lesson or shipping an audio-only variant`,
    });
  }
}

/** All checks over a parsed lesson + syntax findings from the parser. */
export function checkLesson(doc: LessonDoc, preFindings: LessonFinding[] = []): LessonFinding[] {
  const out: LessonFinding[] = [...preFindings];
  checkObjective(doc, out);
  checkPacing(doc, out);
  checkDuration(doc, out);
  checkSilentTest(doc, out);
  checkTemplateOrder(doc, out);
  checkWeight(doc, out);
  return out;
}
