/**
 * Lesson parser — a valid Fountain document plus «Урок» conventions:
 *
 * - Title page keys (`Objective:`, `Lang:`, `Template:`, `Presenter:`, …)
 *   at the very top of the document;
 * - beats = scene headings (`.NAME` forced, or INT./EXT./…);
 * - "says" column = dialogue under any character cue (all-caps or `@`-forced);
 * - "on screen" column = tagged action lines `[TAG args]` with tags
 *   SCREEN / BEAT / CHAPTER / GESTURE / AI-DEMO, one directive per line;
 * - directive lines keep dialogue mode open (they interleave with speech for
 *   pacing) but are never spoken;
 * - `[[note]]`, `/* boneyard *​/`, `= synopsis`, `# section`, `> transition`,
 *   `===` page breaks are valid Fountain and are ignored by the IR.
 */
import { parsePresenterArgs } from "./placement";
import type {
  Beat,
  Directive,
  LessonDoc,
  LessonFinding,
  OtherDirectiveKind,
  ScreenDirectiveKind,
} from "./ir";

const TITLE_KEY_RE = /^([A-Za-z][A-Za-z -]*):[ \t]*(.*)$/;
const FORCED_SCENE_RE = /^\.(\S.*)$/;
const STD_SCENE_RE = /^(INT\.|EXT\.|EST\.|INT\.\/EXT\.|I\/E\.)/i;
const FORCED_CHARACTER_RE = /^@(\S.*)$/;
const UPPER_CHARACTER_RE = /^[A-ZА-ЯЁ][A-ZА-ЯЁ0-9 ._'()\-]*$/;
const DIRECTIVE_RE = /^\[\s*([A-Za-z][A-Za-z-]*)[\s]+?(.*)\]$/;
const DIRECTIVE_BARE_RE = /^\[\s*([A-Za-z][A-Za-z-]*)\s*\]$/;
const BRACKETED_RE = /^\[/;
const NOTE_RE = /^\[\[.*\]\]$/;
const BONEYARD_RE = /^\/\*.*\*\/$/;
const SYNOPSIS_RE = /^=\s/;
const SECTION_RE = /^#/;
const FORCED_TRANSITION_RE = /^>\s*\S/;
const TRANSITION_RE = /^[A-ZА-ЯЁ0-9 .'\-]*\s+TO:\s*$/;
const PAGEBREAK_RE = /^={3,}\s*$/;
const BEAT_TIME_RE = /^\d{1,2}:\d{2}(?::\d{2})?$/;

const SCREEN_KINDS: ReadonlySet<string> = new Set<ScreenDirectiveKind>([
  "text",
  "image",
  "infographic",
  "demo",
  "quiz",
  "presenter",
]);
const OTHER_KINDS: ReadonlySet<string> = new Set<OtherDirectiveKind>([
  "BEAT",
  "CHAPTER",
  "GESTURE",
  "AI-DEMO",
]);
const META_KEYS = new Set(["title", "objective", "lang", "template", "presenter"]);

export interface ParseResult {
  doc: LessonDoc;
  findings: LessonFinding[];
}

function syntaxError(message: string, line: number): LessonFinding {
  return { code: "LESSON_SCREEN_SYNTAX", severity: "error", message, line };
}

function newBeat(name: string, line: number): Beat {
  return { name, line, says: [], directives: [] };
}

export function parseLesson(text: string): ParseResult {
  const findings: LessonFinding[] = [];
  const lines = text.split(/\r?\n/);
  const meta: LessonDoc["meta"] = { objectiveCount: 0 };
  let i = 0;

  // --- Title page: consecutive `Key: value` lines at document start. ---
  for (; i < lines.length; i++) {
    const m = TITLE_KEY_RE.exec(lines[i]!);
    if (!m) break;
    const key = m[1]!.trim().toLowerCase();
    const value = m[2]!.trim();
    if (META_KEYS.has(key)) {
      if (key === "title") meta.title = value;
      else if (key === "objective") {
        meta.objectives = [...(meta.objectives ?? []), value];
        meta.objective = value;
        meta.objectiveCount += 1;
      } else if (key === "lang") meta.lang = value;
      else if (key === "template") meta.template = value;
      else if (key === "presenter") meta.presenter = value;
    }
  }

  const beats: Beat[] = [];
  let beat: Beat | null = null;
  let inDialogue = false;

  const currentBeat = (lineNo: number): Beat => {
    if (!beat) {
      beat = newBeat("(preamble)", lineNo);
      beats.push(beat);
    }
    return beat;
  };

  for (; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = lines[i]!;
    const line = raw.trim();

    if (line === "") {
      inDialogue = false;
      continue;
    }

    // --- Directive lines take precedence everywhere, incl. inside dialogue. ---
    if (BRACKETED_RE.test(line) && !NOTE_RE.test(line)) {
      const dm = DIRECTIVE_RE.exec(line);
      const bm = dm ?? DIRECTIVE_BARE_RE.exec(line);
      if (!bm) {
        findings.push(
          syntaxError(`Malformed directive line (expected [TAG args]): ${line}`, lineNo),
        );
        inDialogue = false;
        continue;
      }
      const tag = bm[1]!.toUpperCase();
      const args = (dm?.[2] ?? "").trim();
      const target = currentBeat(lineNo);
      if (OTHER_KINDS.has(tag)) {
        if (tag === "BEAT" && args !== "" && !BEAT_TIME_RE.test(args)) {
          findings.push(
            syntaxError(`[BEAT] expects mm:ss or h:mm:ss, got "${args}"`, lineNo),
          );
          continue;
        }
        if (args === "") {
          findings.push(syntaxError(`[${tag}] requires an argument`, lineNo));
          continue;
        }
        target.directives.push({ kind: tag as OtherDirectiveKind, args, line: lineNo });
      } else if (tag === "SCREEN") {
        const kindEnd = args.indexOf(" ");
        const kind = (kindEnd === -1 ? args : args.slice(0, kindEnd)).toLowerCase();
        const rest = kindEnd === -1 ? "" : args.slice(kindEnd + 1).trim();
        if (kind === "" || !SCREEN_KINDS.has(kind)) {
          findings.push(
            syntaxError(
              `[SCREEN] kind must be one of ${[...SCREEN_KINDS].join("/")}, got "${args}"`,
              lineNo,
            ),
          );
          continue;
        }
        if (kind === "presenter" && !parsePresenterArgs(rest)) {
          findings.push(
            syntaxError(
              `[SCREEN presenter] expects full|corner|off or x= y= w= h=, got "${rest}"`,
              lineNo,
            ),
          );
          continue;
        }
        if (kind !== "presenter" && rest === "") {
          findings.push(
            syntaxError(`[SCREEN ${kind}] requires content after the kind`, lineNo),
          );
          continue;
        }
        target.directives.push({
          kind: kind as ScreenDirectiveKind,
          args: rest,
          line: lineNo,
        });
      } else {
        findings.push(syntaxError(`Unknown directive tag [${tag} …]`, lineNo));
      }
      continue;
    }

    // --- Scene heading → new beat. `.LESSON Hook` names the beat "Hook". ---
    const forcedScene = FORCED_SCENE_RE.exec(line);
    if (forcedScene || STD_SCENE_RE.test(line)) {
      const raw = forcedScene ? forcedScene[1]!.trim() : line;
      beat = newBeat(raw.replace(/^lesson\s+/i, ""), lineNo);
      beats.push(beat);
      inDialogue = false;
      continue;
    }

    // --- Ignored Fountain constructs. ---
    if (
      NOTE_RE.test(line) ||
      BONEYARD_RE.test(line) ||
      SYNOPSIS_RE.test(line) ||
      SECTION_RE.test(line) ||
      FORCED_TRANSITION_RE.test(line) ||
      TRANSITION_RE.test(line) ||
      PAGEBREAK_RE.test(line)
    ) {
      continue;
    }

    // --- Character cue → dialogue starts. ---
    if (FORCED_CHARACTER_RE.test(line) || UPPER_CHARACTER_RE.test(line)) {
      inDialogue = true;
      currentBeat(lineNo);
      continue;
    }

    // --- Parenthetical inside dialogue: delivery note, not spoken text. ---
    if (inDialogue && line.startsWith("(") && line.endsWith(")")) {
      continue;
    }

    // --- Dialogue text → says column. ---
    if (inDialogue) {
      currentBeat(lineNo).says.push({ line: lineNo, text: line });
      continue;
    }

    // Anything else is ordinary action/description text — valid Fountain,
    // ignored by the lesson IR.
  }

  return { doc: { meta, beats }, findings };
}
