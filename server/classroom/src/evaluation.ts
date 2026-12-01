/**
 * V-1 «Оценка курса» (team/lessons/PLAN.md § «Критерии виральности и
 * понятности», реш. 247): the Studio-side course check. Two parts —
 *
 *   1) MANDATORY GATES: a lesson/course does NOT publish while any gate fails
 *      (publish path returns the failing gates with explanations).
 *   2) SCORED BLOCKS (0–5): quality signals with a hint what to improve.
 *
 * Plus CLASS METRICS for a published course (доходимость, время до первой
 * победы, D1/D7, доля с проектом в портфолио) — from live enroll/progress/
 * project data, not from the script.
 *
 * Child-safety exclusions from PLAN.md are not implemented anywhere (no public
 * ratings/leagues, no referrals/sharing by students, no FOMO streaks).
 *
 * Honest mapping note: every gate/block is computed from the assembled script
 * + unit data only — no scoring of opaque signed packages (the manual
 * /courses/:id/publish path carries packageUri lessons and is not evaluated;
 * publishCheck keeps covering it for assemblies).
 */
import type { CourseAssembly } from "./bookcourse";
import type { LearningUnit } from "./bookpipe";
import type { Course, Enrollment } from "./courses";
import type { ProgressStore } from "./progress";
import type { ProjectStore } from "./projects";
import { readability, buildGlossary } from "./rpg";

// ---------- result shapes ----------

export interface EvalGate { id: string; name: string; pass: boolean; detail: string }
export interface EvalBlock { id: string; name: string; score: number; hint: string }
export interface CourseEval {
  gates: EvalGate[];
  allGatesPass: boolean;
  blocks: EvalBlock[];
  score: number;     // sum of block scores
  maxScore: number;  // blocks.length * 5
}

export interface ClassMetrics {
  enrolled: number;
  completionRate: number | null;       // share of enrolled with every lesson passed|watched
  medianSecToFirstWin: number | null;  // enroll → first passed lesson
  d1: number | null;                   // share with activity ≥ enrolledAt+1d (of those enrolled ≥1d)
  d7: number | null;                   // share with activity ≥ enrolledAt+7d (of those enrolled ≥7d)
  portfolioShare: number | null;       // share with ≥1 reviewed submission
}

// ---------- helpers ----------

const HOOK_RE = /^(why|how|what|who|when|ever|imagine|can|want|ready|meet|look|did|do|are|is|would|could)\b/i;
const NEXT_STEP_RE = /\b(next|then|your turn|continue|practice|finish|complete|show)\b/i;
const SHAME_RE = /(wrong answer|stupid|idiot|fool|dumb|silly|shame|fail(ure)?|pathetic|loser)/i;

const words = (t: string) => t.split(/\s+/).filter(Boolean);
const sentences = (t: string) => t.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 0);

const isHook = (t: string) => /[?…!]\s*$/.test(t) || HOOK_RE.test(t.trim());

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : Math.round((s[s.length / 2 - 1]! + s[s.length / 2]!) / 2);
}

// ---------- mandatory gates (PLAN.md) ----------

export function evalGates(a: CourseAssembly, us: LearningUnit[]): EvalGate[] {
  const lessons = a.lessons;
  const allRows = lessons.flatMap((l) => l.script);
  const gates: EvalGate[] = [];
  const push = (id: string, name: string, pass: boolean, detail: string) => gates.push({ id, name, pass, detail });

  // 1. зацепка в первые 15 с — first row of lesson 1 is a hook (short enough
  //    to land inside ~15 s of speech AND hook-shaped).
  const first = lessons[0]?.script[0];
  push("hook_first_15s", "hook in the first 15 s",
    !!first && first.presenter.trim().length > 0 && first.presenter.trim().length <= 140 && isHook(first.presenter),
    first ? `lesson 1 opens: "${first.presenter.slice(0, 60)}"` : "lesson 1 has no script rows");

  // 2. один смысл на экран/абзац — each screen card one thought (≤30 words),
  //    each presenter paragraph ≤3 sentences.
  const badRows = allRows.filter((r) => words(r.screen).length > 30 || sentences(r.presenter).length > 3);
  push("one_idea_per_screen", "one idea per screen/paragraph",
    badRows.length === 0, badRows.length ? `${badRows.length} row(s) carry more than one thought` : "every row holds a single thought");

  // 3. видимый результат урока ≤ 15 мин.
  const longLessons = lessons.filter((l) => l.durationSec > 900);
  push("lesson_result_15min", "visible lesson result ≤ 15 min",
    longLessons.length === 0, longLessons.length ? `${longLessons.length} lesson(s) exceed 15 min` : "all lessons ≤ 15 min");

  // 4. первая победа — в первый день: first lesson completable in one session
  //    and awards a card (every unit → collectible card).
  const l0 = lessons[0];
  push("first_win_day1", "first win on day one",
    !!l0 && l0.durationSec <= 900 && l0.unitIds.length >= 1,
    l0 ? `lesson 1: ${Math.round(l0.durationSec / 60)} min, ${l0.unitIds.length} unit(s)` : "no lessons");

  // 5. у ученика есть чем гордиться (внутри класса) — every lesson yields an
  //    artifact (unit cards / examples), visible inside the class only.
  const emptyLessons = lessons.filter((l) => l.unitIds.length === 0);
  push("pride_artifact", "something to be proud of (inside class)",
    emptyLessons.length === 0 && lessons.length > 0,
    emptyLessons.length ? `${emptyLessons.length} lesson(s) produce no artifact` : "every lesson yields cards/examples");

  // 6. читаемость — 6–8 класс (S-9 scorer over all presenter text).
  const text = allRows.map((r) => r.presenter).join(" ");
  const { cleanShare } = readability(text);
  push("readability_6_8", "readability grade 6–8",
    cleanShare >= 0.6, `cleanShare=${cleanShare} (need ≥ 0.60)`);

  // 7. глоссарий при > 3 новых терминах — built glossary exists AND every term
  //    has a real definition when >3 terms appear.
  const gloss = buildGlossary(us);
  push("glossary_3plus", "glossary when >3 new terms",
    gloss.length <= 3 || gloss.every((g) => g.def.trim().length >= 10),
    gloss.length <= 3 ? `${gloss.length} new term(s) — glossary optional` : `${gloss.length} terms — every one has a definition`);

  // 8. вспоминание (тест/карточки) в каждом модуле — every module's units
  //    carry recall material (examples or mistakes on ≥1 unit).
  const byUnit = new Map(us.map((u) => [u.id, u]));
  const modNoRecall = a.modules.filter((m) => !m.unitIds.some((id) => {
    const u = byUnit.get(id);
    return u && (u.examples.length > 0 || u.mistakes.length > 0);
  }));
  push("recall_each_module", "recall (test/cards) in every module",
    modNoRecall.length === 0, modNoRecall.length ? `modules without recall material: ${modNoRecall.map((m) => m.title).join(", ")}` : "every module has recall material");

  // 9. следующий шаг в конце блока — every lesson's last row points forward.
  const deadEnds = lessons.filter((l) => {
    const last = l.script[l.script.length - 1];
    return !last || !NEXT_STEP_RE.test(`${last.presenter} ${last.screen}`);
  });
  push("next_step_at_end", "next step at the end of each block",
    deadEnds.length === 0, deadEnds.length ? `${deadEnds.length} lesson(s) end without a next step` : "every lesson points forward");

  // 10. мобильный формат — every screen text fits a small screen.
  const wide = allRows.filter((r) => r.screen.length > 140);
  push("mobile_format", "mobile format",
    wide.length === 0, wide.length ? `${wide.length} row(s) exceed 140 chars on screen` : "all screen text fits mobile");

  return gates;
}

// ---------- scored blocks 0–5 (PLAN.md) ----------

export function evalBlocks(a: CourseAssembly, us: LearningUnit[]): EvalBlock[] {
  const blocks: EvalBlock[] = [];
  const lessons = a.lessons;
  const push = (id: string, name: string, score: number, hint: string) =>
    blocks.push({ id, name, score: Math.max(0, Math.min(5, Math.round(score))), hint });

  // 1. зацепка и обещание в заголовке — title is concrete (3–10 words, not
  //    "Module N") and lesson 1 opens with a hook.
  const titleWords = words(a.title).length;
  const genericTitle = /^module\s*\d*$/i.test(a.title.trim());
  const s1 = (titleWords >= 3 && titleWords <= 10 ? 2 : 0) + (!genericTitle ? 1 : 0) + (lessons[0] && isHook(lessons[0].script[0]?.presenter ?? "") ? 2 : 0);
  push("hook_title_promise", "hook + promise in the title", s1,
    s1 >= 4 ? "strong" : "make the title a concrete promise and open lesson 1 with a hook question");

  // 2. Concrete examples before abstraction. Any worked example can provide
  //    one additional point; the rubric is not tied to a particular country.
  const withExamples = us.filter((u) => u.examples.length > 0).length;
  const hasExamples = withExamples > 0;
  push("concrete_analogies", "concrete examples before abstraction",
    (us.length ? (withExamples / us.length) * 4 : 0) + (hasExamples ? 1 : 0),
    hasExamples ? "worked examples help connect ideas to everyday experience" : "add worked examples grounded in everyday experience");

  // 3. разобранные примеры и шаблоны — share of units with a ≥15-word example.
  const worked = us.filter((u) => u.examples.some((e) => words(e.text).length >= 15)).length;
  push("worked_examples", "worked examples & templates",
    us.length ? (worked / us.length) * 5 : 0,
    `${worked}/${us.length} units have a worked example — aim for every unit`);

  // 4. клиффхэнгер между уроками — share of non-final lessons whose last row
  //    ends with '?', '…' or a forward pointer.
  const nonFinal = lessons.slice(0, -1);
  const cliff = nonFinal.filter((l) => {
    const last = l.script[l.script.length - 1]?.presenter ?? "";
    return /[?…]\s*$/.test(last) || NEXT_STEP_RE.test(last);
  }).length;
  push("cliffhanger", "cliffhanger between lessons",
    nonFinal.length ? (cliff / nonFinal.length) * 5 : 5,
    `${cliff}/${nonFinal.length} lesson boundaries pull into the next lesson`);

  // 5. сезонная структура (арки = сезоны пути героя).
  const nMod = a.modules.length;
  const genericMods = a.modules.filter((m) => /^module\s*\d*$/i.test(m.title.trim())).length;
  push("season_structure", "season structure (arcs = hero-path seasons)",
    (nMod === 0 ? 0 : nMod === 1 ? 1 : nMod === 2 ? 3 : 5) - (genericMods === nMod && nMod > 0 ? 1 : 0),
    nMod >= 3 ? "course reads as seasons" : "split the course into ≥3 named modules/arcs");

  // 6. разнообразие имён и контекстов — distinct capitalized non-first tokens
  //    across unit titles+examples (names, places, contexts).
  const names = new Set<string>();
  for (const u of us) for (const w of words(`${u.title} ${u.examples.map((e) => e.text).join(" ")}`)) {
    const clean = w.replace(/[^\p{L}\p{N}-]/gu, "");
    if (/^[A-Z][a-z]/.test(clean) && clean.length > 2 && !/^(The|This|That|For|Key|Today|Example|Next|Why|How|What)$/.test(clean)) names.add(clean);
  }
  push("name_context_diversity", "variety of names & contexts",
    Math.floor(names.size / 2),
    `${names.size} distinct names/contexts — vary characters and settings across units`);

  // 7. ошибка без стыда — units with mistakes phrased without shame markers;
  //    no mistakes at all → neutral 3.
  const withMistakes = us.filter((u) => u.mistakes.length > 0);
  const clean = withMistakes.filter((u) => u.mistakes.every((m) => !SHAME_RE.test(m)));
  push("mistake_no_shame", "mistake without shame",
    withMistakes.length ? (clean.length / withMistakes.length) * 5 : 3,
    withMistakes.length ? `${clean.length}/${withMistakes.length} mistake prompts stay encouraging` : "no mistake prompts yet — neutral");

  return blocks;
}

export function evalAssembly(a: CourseAssembly, us: LearningUnit[]): CourseEval {
  const gates = evalGates(a, us);
  const blocks = evalBlocks(a, us);
  return {
    gates, blocks,
    allGatesPass: gates.every((g) => g.pass),
    score: blocks.reduce((s, b) => s + b.score, 0),
    maxScore: blocks.length * 5,
  };
}

// ---------- class metrics (published course) ----------

const DAY = 86400_000;

/** PLAN.md «Метрики Класса»: доходимость, время до первой победы, D1/D7,
 *  доля с проектом в портфолио. All figures from live stores, enrollments ≥0. */
export function classMetrics(
  c: Course, enrollments: Enrollment[], progress: ProgressStore, projects: ProjectStore, now = Date.now(),
): ClassMetrics {
  const enrolled = enrollments.filter((e) => e.courseId === c.id && e.status !== "dropped");
  if (!enrolled.length)
    return { enrolled: 0, completionRate: null, medianSecToFirstWin: null, d1: null, d7: null, portfolioShare: null };

  const lessonIds = new Set(c.lessons.map((l) => l.id));
  let completed = 0;
  const firstWinSecs: number[] = [];
  let d1n = 0, d1d = 0, d7n = 0, d7d = 0, withPortfolio = 0;

  for (const e of enrolled) {
    const entries = progress.byCourse(e.userId, c.id).filter((p) => lessonIds.has(p.lessonId));
    const done = entries.filter((p) => p.state === "passed" || p.state === "watched");
    if (lessonIds.size > 0 && done.length >= lessonIds.size) completed++;
    const firstPassed = entries.filter((p) => p.state === "passed").reduce((m, p) => Math.min(m, p.updatedAt), Infinity);
    if (firstPassed !== Infinity) firstWinSecs.push(Math.max(0, Math.round((firstPassed - e.enrolledAt) / 1000)));
    const lastAct = entries.reduce((m, p) => Math.max(m, p.updatedAt), 0);
    if (now - e.enrolledAt >= DAY) { d1d++; if (lastAct >= e.enrolledAt + DAY) d1n++; }
    if (now - e.enrolledAt >= 7 * DAY) { d7d++; if (lastAct >= e.enrolledAt + 7 * DAY) d7n++; }
    if (projects.submissions.some((s) => s.userId === e.userId && projects.reviews.some((r) => r.submissionId === s.id))) withPortfolio++;
  }

  return {
    enrolled: enrolled.length,
    completionRate: Math.round((completed / enrolled.length) * 1000) / 10,
    medianSecToFirstWin: median(firstWinSecs),
    d1: d1d ? Math.round((d1n / d1d) * 1000) / 10 : null,
    d7: d7d ? Math.round((d7n / d7d) * 1000) / 10 : null,
    portfolioShare: Math.round((withPortfolio / enrolled.length) * 1000) / 10,
  };
}
