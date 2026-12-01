/**
 * A lesson an author edits in Studio, and the «Урок» script it becomes.
 *
 * The script is two columns: what the presenter says, and what is on screen
 * while they say it. A beat is a list of rows; each row is one visual state
 * and the speech that goes with it. The checks ask for a visual change at
 * least every ~10 s, so a real beat has several rows — one row per beat can
 * only describe a lesson that fails its own pacing check.
 *
 * Everything that can be derived from the script is derived: the runtime,
 * the chapters (one per beat), the captions (from the says column). The
 * author edits one thing, and the rest follows.
 *
 * Beat names may be the Russian aliases the linter already accepts.
 */
import { DEFAULT_TEMPLATE, MAX_GAP_SEC, WORDS_PER_MINUTE } from "./checks";

export type RowVisual = "text" | "image" | "infographic" | "demo";
export const ROW_VISUALS: readonly RowVisual[] = ["text", "image", "infographic", "demo"];
export type BeatRole = (typeof DEFAULT_TEMPLATE)[number];

/** A picture or clip attached to a row. `id` is the SHA-256 of the file: the same name everywhere it travels. */
export interface RowAsset { id: string; mime: string; name: string }

export interface DraftRow {
  says: string;
  onScreen: string;
  /** what kind of picture this row is; "text" when absent */
  visual?: RowVisual;
  /** the file shown for an image or a recording row */
  asset?: RowAsset;
}

const ASSET_TOKEN = /^asset:([0-9a-f]{64})(?:\s+|$)/;
/** `[SCREEN image asset:<sha256> "caption"]` → the file's hash and the caption. Works on any directive's args. */
export function parseScreenArgs(args: string): { asset: string | null; text: string } {
  const m = ASSET_TOKEN.exec(args.trim());
  const rest = (m ? args.trim().slice(m[0].length) : args).trim();
  return { asset: m ? m[1]! : null, text: rest.replace(/^"([\s\S]*)"$/, "$1") };
}
/** Only pictures and recordings carry a file; a text or diagram row ignores one left over from before. */
export const rowAsset = (r: DraftRow): RowAsset | undefined => ((r.visual === "image" || r.visual === "demo") && r.asset && /^[0-9a-f]{64}$/.test(r.asset.id) ? r.asset : undefined);

export interface DraftBeat {
  name: string;
  /** Legacy single-row shape. Read through rowsOf(); the editor keeps these empty once `rows` exists. */
  says: string;
  onScreen: string;
  rows?: DraftRow[];
  /** which template beat this is; lets the name be shown in the author's language */
  role?: BeatRole;
}

export interface DraftQuiz {
  prompt: string;
  options: string[];
  correct: number;
}

export interface LessonDraft {
  title: string;
  objective: string;
  lang: string;
  beats: DraftBeat[];
  /** Manual chapters and captions of a legacy draft. A draft with rows derives both from the script. */
  chapters: { title: string; atSec: number }[];
  captions: { startSec: number; endSec: number; text: string }[];
  quiz: DraftQuiz[];
  infographic: { title: string; steps: string[] };
  /** id of the recipe the draft was started from (guidance only) */
  recipe?: string;
}

export const RU_BEATS = ["Вступление", "Освещение", "Понятие", "Демонстрация", "Пример", "Тест"] as const;
export const EN_BEATS = ["Hook", "Why", "Concept", "Demo", "Example", "Recap+Quiz"] as const;
const beatNames = (lang: string): readonly string[] => (lang.toLowerCase().startsWith("ru") ? RU_BEATS : EN_BEATS);

export function emptyDraft(lang = "ru"): LessonDraft {
  return {
    title: "",
    objective: "",
    lang,
    beats: beatNames(lang).map((name, i) => ({ name, says: "", onScreen: "", role: DEFAULT_TEMPLATE[i]! })),
    chapters: [{ title: "", atSec: 0 }],
    captions: [{ startSec: 0, endSec: 4, text: "" }],
    quiz: [{ prompt: "", options: ["", ""], correct: 0 }],
    infographic: { title: "", steps: ["", ""] },
  };
}

/** The rows of a beat, whichever shape it was saved in. */
export function rowsOf(b: DraftBeat): DraftRow[] {
  if (b.rows && b.rows.length > 0) return b.rows;
  return [{ says: b.says ?? "", onScreen: b.onScreen ?? "" }];
}
export const hasRows = (d: LessonDraft): boolean => d.beats.some((b) => !!b.rows);

/** Bring any saved draft to the row shape the editor works in. Text is never lost. */
export function normalizeDraft(d: LessonDraft): LessonDraft {
  return {
    ...d,
    beats: d.beats.map((b, i) => ({
      ...b,
      role: b.role ?? DEFAULT_TEMPLATE[i],
      rows: rowsOf(b).map((r) => ({ says: r.says ?? "", onScreen: r.onScreen ?? "", ...(r.visual ? { visual: r.visual } : {}), ...(r.asset ? { asset: r.asset } : {}) })),
      says: "",
      onScreen: "",
    })) as DraftBeat[],
    quiz: d.quiz.length ? d.quiz.map((q) => ({ ...q, options: q.options.length >= 2 ? q.options : [...q.options, "", ""].slice(0, 2) })) : [{ prompt: "", options: ["", ""], correct: 0 }],
  };
}

function line(s: string): string {
  return s.replace(/\r/g, "").replace(/\n/g, " ").trim();
}
const words = (s: string): number => s.split(/\s+/).filter((w) => w.length > 0).length;
export const speechSeconds = (text: string): number => (words(text) / WORDS_PER_MINUTE) * 60;

/** Two-column script → a Fountain lesson the existing linter can check. */
export function toFountain(d: LessonDraft): string {
  const head = [
    `Title: ${line(d.title) || "Untitled"}`,
    `Objective: ${line(d.objective) || "One clear goal"}`,
    `Lang: ${line(d.lang) || "en"}`,
    "Template: lesson-default",
    "",
  ];
  const legacy = !hasRows(d);
  const beats = d.beats.map((b) => {
    const out = [`.LESSON ${line(b.name) || "Beat"}`, "", "PRESENTER"];
    for (const r of rowsOf(b)) {
      // A legacy draft wrote "…" for an empty cell. A draft with rows writes nothing,
      // so an empty on-screen column is seen by the sound-off check instead of hidden from it.
      const screen = line(r.onScreen) || (legacy ? "…" : "");
      const says = line(r.says) || (legacy ? "…" : "");
      // the picture first: it is on screen while the line is spoken
      const file = rowAsset(r);
      if (screen || file) out.push(`[SCREEN ${r.visual ?? "text"} ${file ? `asset:${file.id} ` : ""}"${screen.replace(/"/g, "'")}"]`);
      if (says) out.push(says);
    }
    out.push("");
    return out.join("\n");
  });
  return [...head, ...beats].join("\n");
}

// ---- timing derived from the script -----------------------------------------
export interface TimedRow { beat: number; row: number; startSec: number; endSec: number; words: number }
export interface TimedBeat { beat: number; name: string; startSec: number; endSec: number; words: number }
export interface Timeline { rows: TimedRow[]; beats: TimedBeat[]; totalSec: number }

/** Where every row and beat falls in time, at the linter's speaking rate. */
export function timeline(d: LessonDraft): Timeline {
  let t = 0;
  const rows: TimedRow[] = [], beats: TimedBeat[] = [];
  d.beats.forEach((b, bi) => {
    const start = t;
    let w = 0;
    rowsOf(b).forEach((r, ri) => {
      const n = words(line(r.says));
      const sec = (n / WORDS_PER_MINUTE) * 60;
      rows.push({ beat: bi, row: ri, startSec: t, endSec: t + sec, words: n });
      t += sec; w += n;
    });
    beats.push({ beat: bi, name: b.name, startSec: start, endSec: t, words: w });
  });
  return { rows, beats, totalSec: t };
}

/** One chapter per beat that has speech, at the moment the beat starts. */
export function autoChapters(d: LessonDraft): { title: string; atSec: number }[] {
  return timeline(d).beats.filter((b) => b.words > 0).map((b) => ({ title: line(b.name) || "Beat", atSec: Math.round(b.startSec) }));
}

const CAPTION_MAX_CHARS = 84; // two lines of 42
/** Captions from the says column: short chunks, timed by their share of the row's words. */
export function autoCaptions(d: LessonDraft): { startSec: number; endSec: number; text: string }[] {
  const out: { startSec: number; endSec: number; text: string }[] = [];
  const tl = timeline(d);
  for (const tr of tl.rows) {
    const text = line(rowsOf(d.beats[tr.beat]!)[tr.row]!.says);
    if (!text || tr.words === 0) continue;
    const chunks: string[] = [];
    let cur = "";
    // break at sentence ends when it fits, else at the length limit
    for (const w of text.split(/\s+/)) {
      const next = cur ? `${cur} ${w}` : w;
      if (next.length > CAPTION_MAX_CHARS && cur) { chunks.push(cur); cur = w; }
      else if (/[.!?…]$/.test(w) && next.length > CAPTION_MAX_CHARS / 2) { chunks.push(next); cur = ""; }
      else cur = next;
    }
    if (cur) chunks.push(cur);
    let at = tr.startSec;
    const r1 = (v: number) => Math.round(v * 10) / 10;
    for (const c of chunks) {
      const dur = ((tr.endSec - tr.startSec) * words(c)) / tr.words;
      out.push({ startSec: r1(at), endSec: r1(at + dur), text: c });
      at += dur;
    }
  }
  return out;
}

/**
 * The on-screen column as a timed list. Until a video is rendered and attached,
 * the player shows these as slides, so a published script can already be followed.
 */
export function autoScreens(d: LessonDraft): { atSec: number; kind: RowVisual; text: string; asset?: string }[] {
  const tl = timeline(d);
  return tl.rows.flatMap((tr) => {
    const r = rowsOf(d.beats[tr.beat]!)[tr.row]!;
    const text = line(r.onScreen), file = rowAsset(r);
    return text || file ? [{ atSec: Math.round(tr.startSec * 10) / 10, kind: r.visual ?? "text", text, ...(file ? { asset: file.id } : {}) }] : [];
  });
}
/** Every file the script shows, once each. */
export function draftAssets(d: LessonDraft): RowAsset[] {
  const seen = new Map<string, RowAsset>();
  for (const b of d.beats) for (const r of rowsOf(b)) { const a = rowAsset(r); if (a && !seen.has(a.id)) seen.set(a.id, a); }
  return [...seen.values()];
}

/** Words that fit in one visual state at the linter's speaking rate. */
export const MAX_ROW_WORDS = Math.floor((MAX_GAP_SEC * WORDS_PER_MINUTE) / 60);
/**
 * Cut a long line into pieces short enough for one picture each. Cuts fall at
 * sentence ends where possible, then at commas, and only then mid-sentence.
 */
export function splitSpeech(text: string, maxWords = MAX_ROW_WORDS): string[] {
  const all = line(text).split(/\s+/).filter(Boolean);
  if (all.length <= maxWords) return all.length ? [all.join(" ")] : [];
  const out: string[] = [];
  let cur: string[] = [];
  const flush = () => { if (cur.length) { out.push(cur.join(" ")); cur = []; } };
  for (let i = 0; i < all.length; i++) {
    cur.push(all[i]!);
    const left = all.length - i - 1;
    const sentenceEnd = /[.!?…]$/.test(all[i]!), clauseEnd = /[,;:—]$/.test(all[i]!);
    if (cur.length >= maxWords) flush();
    // do not leave a stub of one or two words behind
    else if (left > 2 && ((sentenceEnd && cur.length >= maxWords / 2) || (clauseEnd && cur.length >= maxWords * 0.8))) flush();
  }
  flush();
  // a last piece of one or two words reads better attached to the piece before it, if that still fits
  if (out.length > 1) {
    const last = out[out.length - 1]!.split(" "), prev = out[out.length - 2]!.split(" ");
    if (last.length <= 2 && prev.length + last.length <= maxWords) { out.splice(out.length - 2, 2, [...prev, ...last].join(" ")); }
  }
  return out;
}

/** Runtime for the package and the player: never zero, whole seconds. */
export const draftDurationSec = (d: LessonDraft): number => Math.max(1, Math.round(timeline(d).totalSec));

// ---- quiz ---------------------------------------------------------------------
/** Questions as they are published: blank options dropped, the key re-pointed. */
export function publishedQuiz(d: LessonDraft): { id: string; prompt: string; options: string[]; correct: number }[] {
  return d.quiz.filter((q) => q.prompt.trim()).map((q, i) => {
    const kept = q.options.map((text, n) => ({ text: text.trim(), n })).filter((o) => o.text);
    return { id: `q${i + 1}`, prompt: q.prompt.trim(), options: kept.map((o) => o.text), correct: Math.max(0, kept.findIndex((o) => o.n === q.correct)) };
  });
}

// ---- what the author still has to do --------------------------------------------
export type DraftFindingCode =
  | "TITLE_MISSING" | "OBJECTIVE_MISSING" | "BEAT_EMPTY" | "ROW_NO_SCREEN" | "ROW_TOO_LONG" | "ROW_NO_FILE"
  | "QUIZ_MISSING" | "QUIZ_OPTIONS" | "QUIZ_KEY" | "QUIZ_DUPLICATE"
  | "OBJECTIVE_NOT_IN_RECAP" | "OBJECTIVE_NOT_IN_QUIZ";
export interface DraftFinding {
  code: DraftFindingCode;
  /** error: the lesson cannot be published · warning: it breaks a lesson rule · hint: worth a look */
  severity: "error" | "warning" | "hint";
  message: string;
  beat?: number; row?: number; question?: number;
}

const STOP = new Set(["the", "and", "that", "with", "from", "this", "what", "when", "which", "how", "why", "into", "your", "their", "them", "then", "than", "have", "will", "can", "able",
  "для", "что", "как", "это", "или", "при", "чтобы", "почему", "когда", "который", "какой", "уметь", "может", "своих", "свой"]);
/** Content words of the objective, cut to a stem so inflected forms still match. */
export function objectiveTerms(objective: string): string[] {
  const out = new Set<string>();
  for (const w of objective.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (w.length < 4 || STOP.has(w)) continue;
    out.add(w.slice(0, Math.max(4, Math.min(6, w.length - 1))));
  }
  return [...out];
}
const mentions = (text: string, terms: string[]): boolean => {
  const t = text.toLowerCase();
  return terms.some((s) => t.includes(s));
};

/**
 * Checks on the draft itself, with the place to fix each one. The script linter
 * (lintLesson) stays the authority on the lesson rules; this tells the author
 * which row to open.
 */
export function draftFindings(d: LessonDraft): DraftFinding[] {
  const out: DraftFinding[] = [];
  if (!d.title.trim()) out.push({ code: "TITLE_MISSING", severity: "error", message: "Give the lesson a title." });
  if (!d.objective.trim()) out.push({ code: "OBJECTIVE_MISSING", severity: "error", message: "Write the one thing a learner will be able to do after this lesson." });

  d.beats.forEach((b, bi) => {
    const rows = rowsOf(b);
    if (rows.every((r) => !line(r.says) && !line(r.onScreen) && !rowAsset(r))) {
      out.push({ code: "BEAT_EMPTY", severity: "error", message: `“${b.name}” is empty.`, beat: bi });
      return;
    }
    rows.forEach((r, ri) => {
      const sec = speechSeconds(line(r.says));
      const file = rowAsset(r);
      // a picture or a recording described but not attached renders as a labelled placeholder
      if ((r.visual === "image" || r.visual === "demo") && line(r.onScreen) && !file) out.push({ code: "ROW_NO_FILE", severity: "hint", message: `No file is attached to this ${r.visual === "image" ? "picture" : "recording"}: the learner will see its description, not the thing itself.`, beat: bi, row: ri });
      if (line(r.says) && !line(r.onScreen) && !file) out.push({ code: "ROW_NO_SCREEN", severity: "warning", message: "Nothing is on screen for this line. The lesson must work with the sound off.", beat: bi, row: ri });
      if (sec > MAX_GAP_SEC) out.push({ code: "ROW_TOO_LONG", severity: "warning", message: `About ${Math.round(sec)} s of speech over one picture. Split it so the screen changes at least every ${MAX_GAP_SEC} s.`, beat: bi, row: ri });
    });
  });

  const asked = d.quiz.map((q, i) => ({ q, i })).filter((x) => x.q.prompt.trim());
  if (asked.length === 0) out.push({ code: "QUIZ_MISSING", severity: "warning", message: "The lesson ends with a quiz. Add at least one question." });
  for (const { q, i } of asked) {
    const opts = q.options.map((o) => o.trim());
    const filled = opts.filter(Boolean);
    if (filled.length < 2) out.push({ code: "QUIZ_OPTIONS", severity: "error", message: "A question needs at least two answers.", question: i });
    else if (!opts[q.correct]) out.push({ code: "QUIZ_KEY", severity: "error", message: "Mark which answer is right.", question: i });
    if (new Set(filled.map((o) => o.toLowerCase())).size < filled.length) out.push({ code: "QUIZ_DUPLICATE", severity: "error", message: "Two answers are the same.", question: i });
  }

  // "Objectives are checked, not just stated": the words of the objective should come back
  // where the lesson closes and where it is tested. A heuristic, so only a hint.
  const terms = objectiveTerms(d.objective);
  if (terms.length > 0) {
    const last = d.beats[d.beats.length - 1];
    const recap = last ? rowsOf(last).map((r) => `${r.says} ${r.onScreen}`).join(" ") : "";
    if (last && recap.trim() && !mentions(recap, terms)) out.push({ code: "OBJECTIVE_NOT_IN_RECAP", severity: "hint", message: `“${last.name}” does not come back to the objective. Close the loop the lesson opened.`, beat: d.beats.length - 1 });
    if (asked.length > 0 && !asked.some(({ q }) => mentions(`${q.prompt} ${q.options.join(" ")}`, terms))) out.push({ code: "OBJECTIVE_NOT_IN_QUIZ", severity: "hint", message: "No quiz question tests the objective." });
  }
  return out;
}

/** Can this draft be published? Errors block; warnings and hints do not. */
export const publishBlockers = (d: LessonDraft): DraftFinding[] => draftFindings(d).filter((f) => f.severity === "error");

// ---- recipes ------------------------------------------------------------------
export interface RecipeBeat {
  role: BeatRole;
  /** planned length of the beat, seconds */
  targetSec: number;
  /** what to say here */
  say: string;
  /** what to put on screen here */
  show: string;
}
export interface LessonRecipe { id: string; title: string; forWhat: string; beats: RecipeBeat[] }

/**
 * Ways to build a lesson on the same six beats. The beats and their order do
 * not change (the linter checks them); what changes is what each beat is for.
 * Times follow the default lesson structure in ROADMAP.md, about seven minutes.
 */
export const LESSON_RECIPES: readonly LessonRecipe[] = [
  {
    id: "concept", title: "Explain one idea", forWhat: "A principle the learner has to understand before using it: a core loop, the three-point light, show-don't-tell.",
    beats: [
      { role: "hook", targetSec: 20, say: "Ask a question the learner cannot answer yet.", show: "The question as full-screen text, with one striking image." },
      { role: "why", targetSec: 30, say: "Say where they will meet this in real work.", show: "A finished piece of work where the idea is visible." },
      { role: "concept", targetSec: 70, say: "Explain the idea in plain words, one step at a time.", show: "An animated diagram that builds as you speak." },
      { role: "demo", targetSec: 120, say: "Show the idea happening. Say what to watch for before it happens.", show: "A recording or a simulation. Label an AI clip as an illustration." },
      { role: "example", targetSec: 120, say: "Work through one example from start to finish.", show: "Step-by-step slides, one step per screen." },
      { role: "recap+quiz", targetSec: 60, say: "Answer the opening question. Then ask them to prove it.", show: "Three bullets, then the quiz card." },
    ],
  },
  {
    id: "tool-demo", title: "Show a technique in a tool", forWhat: "A way of doing something in an engine, a 3D package, a DAW or a design tool.",
    beats: [
      { role: "hook", targetSec: 20, say: "Show the finished result first and ask: how was this made?", show: "The result, full screen." },
      { role: "why", targetSec: 30, say: "Say what this technique saves or makes possible.", show: "The slow way next to the way you are about to show." },
      { role: "concept", targetSec: 60, say: "Name the two or three ideas behind the steps, so the steps are not a spell to memorise.", show: "A diagram of the parts and how they connect." },
      { role: "demo", targetSec: 150, say: "Do it once at working speed. Say each action just before you do it.", show: "Screen recording. Zoom in on the control you are using; mark each click." },
      { role: "example", targetSec: 110, say: "Do it again on a different case, and make one typical mistake on purpose. Show how you notice and fix it.", show: "Screen recording with the mistake and the fix labelled." },
      { role: "recap+quiz", targetSec: 50, say: "Repeat the steps as a short list. Ask what would happen if one were skipped.", show: "The steps as a checklist, then the quiz card." },
    ],
  },
  {
    id: "breakdown", title: "Take apart a professional work", forWhat: "Learning to see how a shot, a level, a track, a poster or a scene was built.",
    beats: [
      { role: "hook", targetSec: 20, say: "Play the piece and ask what makes it work.", show: "The piece, uninterrupted." },
      { role: "why", targetSec: 30, say: "Say what the learner will be able to steal from it.", show: "The piece with the part you will study highlighted." },
      { role: "concept", targetSec: 70, say: "Name the lens you are looking through, and what to look for.", show: "The lens as one sentence, with a small diagram." },
      { role: "demo", targetSec: 130, say: "Go through the piece layer by layer. One decision of the maker at a time.", show: "The piece paused, with one layer isolated or drawn over at each step." },
      { role: "example", targetSec: 110, say: "Apply the same lens to a second, different piece. Let the learner guess before you answer.", show: "The second piece, then your markup over it." },
      { role: "recap+quiz", targetSec: 60, say: "List the decisions you found. Ask which one they would change.", show: "The decisions as bullets, then the quiz card." },
    ],
  },
  {
    id: "before-after", title: "Fix a flawed example", forWhat: "Common beginner mistakes: muddy values, floaty animation, a passive hero, a level nobody can read.",
    beats: [
      { role: "hook", targetSec: 20, say: "Show the flawed version and ask what feels wrong.", show: "The flawed version, full screen." },
      { role: "why", targetSec: 30, say: "Say why this mistake is so common and what it costs.", show: "Two or three more examples of the same mistake." },
      { role: "concept", targetSec: 60, say: "Name the principle that is being broken.", show: "The principle as a diagram." },
      { role: "demo", targetSec: 140, say: "Fix it step by step. After each step, compare with the step before.", show: "Before and after side by side, updating with each fix." },
      { role: "example", targetSec: 110, say: "Show a second flawed example and ask the learner to name the first fix before you make it.", show: "The second example, a pause, then the fix." },
      { role: "recap+quiz", targetSec: 60, say: "State the check they can run on their own work.", show: "The check as one line, then the quiz card." },
    ],
  },
  {
    id: "critique", title: "Teach how to critique", forWhat: "Preparing the class for a critique round in the Atelier: what to look at and how to say it.",
    beats: [
      { role: "hook", targetSec: 20, say: "Read out an unhelpful comment and ask why it does not help.", show: "The comment as full-screen text." },
      { role: "why", targetSec: 30, say: "Say what a maker can do with a good critique that they cannot do with praise.", show: "A first version and a second version of the same work." },
      { role: "concept", targetSec: 70, say: "Introduce the lenses of the discipline: what each one asks.", show: "The lenses as cards, one appearing at a time." },
      { role: "demo", targetSec: 130, say: "Critique one work aloud through each lens: what works best, what to work on next.", show: "The work, with the lens you are using named on screen." },
      { role: "example", targetSec: 110, say: "Show a second work. Pause for the learner to choose a level for each lens, then give yours.", show: "The second work, a pause card, then your levels." },
      { role: "recap+quiz", targetSec: 60, say: "Repeat the rule: critique the work, not the person; name one thing that works and one to work on.", show: "The rule, then the quiz card." },
    ],
  },
];
export const recipeById = (id: string | undefined): LessonRecipe => LESSON_RECIPES.find((r) => r.id === id) ?? LESSON_RECIPES[0]!;
/** Planned length of the whole lesson for a recipe, seconds. */
export const recipeTargetSec = (r: LessonRecipe): number => r.beats.reduce((a, b) => a + b.targetSec, 0);

export function packageFromDraft(d: LessonDraft, packageUri: string): { packageUri: string; manifest: Record<string, unknown> } {
  // A draft with rows derives chapters and captions from the script; a legacy draft keeps its manual ones.
  const derived = hasRows(d);
  return {
    packageUri,
    manifest: {
      title: d.title,
      lang: d.lang,
      objective: d.objective,
      chapters: derived ? autoChapters(d) : d.chapters.filter((c) => c.title.trim()),
      captions: derived ? autoCaptions(d) : d.captions.filter((c) => c.text.trim()),
      quiz: {
        passScore: 1,
        questions: derived ? publishedQuiz(d) : d.quiz.filter((q) => q.prompt.trim()).map((q, i) => ({
          id: `q${i + 1}`,
          prompt: q.prompt,
          options: q.options,
          correct: q.correct,
        })),
      },
      infographic: d.infographic,
      ...(derived ? { durationSec: draftDurationSec(d), screens: autoScreens(d) } : {}),
    },
  };
}

/** Same bytes the classroom verifier signs: object keys sorted recursively. */
export function canonicalize(v: unknown): string {
  return JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
    : x));
}

export const DRAFT_KEY = "saitory-studio-draft";
