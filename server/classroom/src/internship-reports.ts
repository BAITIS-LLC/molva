/**
 * Practice / internship report: the intern picks a form, fills the text sections, the
 * system adds the facts it knows (period, tasks with status and dates, links), the
 * intern sends it to the curator, and the curator signs or returns it.
 *
 * The facts are copied from the real records at submission time, so the intern cannot
 * edit them; only the free-text sections are the intern's own words. The signature is
 * the platform's Ed25519 key over a statement that includes a hash of the whole report,
 * so changing a single character afterwards makes verification fail.
 */
import { createHash, sign as edSign } from "node:crypto";
import { certKeyPair, verifyWithKeyring } from "./cert";
import { latestOf, progressOf, visibleTasks, newId, type Enrollment, type Internship, type Submission } from "./internships";

export type SectionKind = "text" | "number" | "auto_period" | "auto_tasks";
export interface FormSection { id: string; title: string; hint?: string; kind: SectionKind; required?: boolean }
export interface ReportForm { id: string; title: string; description: string; sections: FormSection[] }

export const MAX_SECTION = 4000;
export const MIN_TEXT = 20;
export const MAX_HOURS = 2000;

const T = (id: string, title: string, hint: string, required = true): FormSection => ({ id, title, hint, kind: "text", required });
export const FORMS: ReportForm[] = [
  { id: "practice_report", title: "Отчёт о практике", description: "Стандартный отчёт об учебной практике: цели, проделанная работа, навыки, выводы.", sections: [
    { id: "period", title: "Период", kind: "auto_period" },
    T("goals", "Цели и задачи практики", "Что вы должны были сделать и чему научиться?"),
    { id: "tasks", title: "Задания и результаты", kind: "auto_tasks" },
    T("work", "Проделанная работа", "Опишите своими словами, шаг за шагом, что вы сделали."),
    T("skills", "Полученные навыки и знания", "Что вы теперь умеете, чего не умели раньше?"),
    T("difficulties", "Трудности и как вы их решили", "", false),
    { id: "hours", title: "Отработано часов (по вашим словам)", kind: "number", hint: "Всего часов. Это ваша цифра, система её не проверяет." },
    T("conclusion", "Вывод", "Каков ваш общий результат и что бы вы сделали дальше?"),
  ] },
  { id: "internship_diary", title: "Дневник стажировки и итог", description: "Для стажировки в компании: что происходило по этапам и короткая рефлексия.", sections: [
    { id: "period", title: "Период", kind: "auto_period" },
    { id: "tasks", title: "Задания и результаты", kind: "auto_tasks" },
    T("stages", "Что было на каждом этапе", "По короткому абзацу на этап: что вы делали, что получилось, что нет."),
    T("team", "Работа с командой и куратором", "Как вы общались и какую обратную связь получили?", false),
    T("reflection", "Рефлексия", "Что вы узнали о профессии и о себе?"),
    { id: "hours", title: "Отработано часов (по вашим словам)", kind: "number" },
  ] },
  { id: "short_summary", title: "Короткий итог", description: "Одна страница: факты и несколько предложений.", sections: [
    { id: "period", title: "Период", kind: "auto_period" },
    { id: "tasks", title: "Задания и результаты", kind: "auto_tasks" },
    T("summary", "Итог", "В нескольких предложениях: что вы сделали и каков результат."),
  ] },
];
export const formById = (id: string) => FORMS.find((f) => f.id === id);
export const formsMeta = () => FORMS.map((f) => ({ id: f.id, title: f.title, description: f.description, sections: f.sections }));

export interface SnapshotTask { title: string; scope: "common" | "private"; state: "todo" | "submitted" | "needs_changes" | "accepted"; versions: number; acceptedAt: number | null; link: string | null; fileName: string | null }
export interface Snapshot {
  internship: { id: string; title: string; companyName: string }; intern: { name: string };
  period: { from: number; to: number };
  stages: { title: string; done: boolean; tasks: SnapshotTask[] }[];
  stats: { accepted: number; total: number; percent: number };
  defense: { passedAt: number | null; scorePct: number | null };
}
export interface Signature { keyId: string; signature: string; signedBy: string; signedByName: string; signedAt: number; statement: string }
export type ReportStatus = "draft" | "submitted" | "returned" | "signed";
export interface Report {
  id: string; enrollmentId: string; internshipId: string; formId: string; sections: Record<string, string>;
  snapshot: Snapshot | null; status: ReportStatus; version: number; returnComment: string | null;
  submittedAt: number | null; hash: string | null; signature: Signature | null; updatedAt: number;
}

/** The facts, taken from the records (never from the learner's input). */
export function buildSnapshot(i: Internship, e: Enrollment, subs: Submission[], internName: string, now = Date.now()): Snapshot {
  const prog = progressOf(i, e, subs, now);
  let total = 0, accepted = 0;
  const stages = i.stages.map((st, n) => {
    const tasks = visibleTasks(st, e.userId).map((t): SnapshotTask => {
      const last = latestOf(subs, t.id);
      const ok = last?.status === "accepted" ? last : undefined;
      total++; if (ok) accepted++;
      return { title: t.title, scope: t.scope, state: last?.status ?? "todo", versions: subs.filter((s) => s.taskId === t.id).length, acceptedAt: ok?.review?.at ?? null, link: ok?.kind === "link" ? ok.content : null, fileName: ok?.kind === "file" ? ok.content : null };
    });
    return { title: st.title, done: prog.stages[n]!.done, tasks };
  });
  return { internship: { id: i.id, title: i.title, companyName: i.companyName }, intern: { name: internName }, period: { from: e.startedAt, to: now }, stages,
    stats: { accepted, total, percent: total ? Math.round((100 * accepted) / total) : 0 }, defense: { passedAt: e.defense.passedAt, scorePct: e.defense.scorePct } };
}

export type SectionsResult = { sections: Record<string, string> } | { error: "UNKNOWN_FORM" | "TOO_LONG" | "BAD_NUMBER" };
/** Keep only the form's own writable sections; trim; check lengths. Required-ness is checked at submit, not at save. */
export function cleanSections(form: ReportForm, input: unknown): SectionsResult {
  const src = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const s of form.sections) {
    if (s.kind !== "text" && s.kind !== "number") continue;
    const raw = String(src[s.id] ?? "").trim();
    if (!raw) continue;
    if (s.kind === "number") { const n = Number(raw); if (!Number.isFinite(n) || n < 0 || n > MAX_HOURS) return { error: "BAD_NUMBER" }; out[s.id] = String(Math.round(n * 10) / 10); continue; }
    if (raw.length > MAX_SECTION) return { error: "TOO_LONG" };
    out[s.id] = raw;
  }
  return { sections: out };
}
export function missingRequired(form: ReportForm, sections: Record<string, string>): string[] {
  return form.sections.filter((s) => s.kind === "text" && s.required && (sections[s.id] ?? "").length < MIN_TEXT).map((s) => s.id);
}

/** Hash of everything the signature covers. Canonical: fixed key order, only the form's sections. */
export function reportHash(formId: string, sections: Record<string, string>, snapshot: Snapshot, version: number): string {
  const form = formById(formId);
  const ordered = (form?.sections ?? []).filter((s) => s.kind === "text" || s.kind === "number").map((s) => [s.id, sections[s.id] ?? ""]);
  return createHash("sha256").update(JSON.stringify({ formId, sections: ordered, snapshot, version })).digest("hex");
}

/** The public check shows the signer's name, so the name is signed too, not just the id. */
export const statementOf = (r: Pick<Report, "id" | "enrollmentId" | "internshipId" | "hash">, signedBy: string, signedByName: string, signedAt: number) =>
  JSON.stringify({ type: "internship_report", id: r.id, enrollmentId: r.enrollmentId, internshipId: r.internshipId, hash: r.hash, signedBy, signedByName, signedAt });

export function signReport(r: Report, curatorId: string, curatorName: string, now = Date.now()): Signature {
  const { privateKey, keyId } = certKeyPair();
  const statement = statementOf(r, curatorId, curatorName, now);
  return { keyId, signature: edSign(null, Buffer.from(statement), privateKey).toString("hex"), signedBy: curatorId, signedByName: curatorName, signedAt: now, statement };
}

/** valid = the signature checks out AND the stored content still hashes to what was signed. */
export function verifyReport(r: Report | undefined): { valid: boolean; reason?: string } {
  if (!r || r.status !== "signed" || !r.signature || !r.hash || !r.snapshot) return { valid: false, reason: "NOT_SIGNED" };
  if (reportHash(r.formId, r.sections, r.snapshot, r.version) !== r.hash) return { valid: false, reason: "CONTENT_CHANGED" };
  if (r.signature.statement !== statementOf(r, r.signature.signedBy, r.signature.signedByName, r.signature.signedAt)) return { valid: false, reason: "STATEMENT_MISMATCH" };
  return verifyWithKeyring(r.signature.keyId, r.signature.statement, r.signature.signature).ok ? { valid: true } : { valid: false, reason: "BAD_SIGNATURE" };
}

export const newReport = (e: Enrollment, formId: string, sections: Record<string, string>, now = Date.now()): Report =>
  ({ id: newId(), enrollmentId: e.id, internshipId: e.internshipId, formId, sections, snapshot: null, status: "draft", version: 0, returnComment: null, submittedAt: null, hash: null, signature: null, updatedAt: now });

export type ReportError = "UNKNOWN_FORM" | "LOCKED" | "STAGES_NOT_DONE" | "MISSING_SECTIONS" | "NOT_SUBMITTED" | "COMMENT_REQUIRED" | "BAD_ACTION";
/** The report can be sent once every stage is done (the same moment the boss opens) or later. */
export const canSubmitReport = (i: Internship, e: Enrollment, subs: Submission[], now = Date.now()) => e.status === "completed" || e.status === "defense_passed" || progressOf(i, e, subs, now).allStagesDone;
