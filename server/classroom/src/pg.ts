import type { LeagueStore } from "./league";
import type { AssetStore } from "./lesson-assets";
import { cleanCaptions, cleanScreens } from "./teacher";
import type { WorkbenchStore } from "./workbench";
import type { StudioStore } from "./studio";
import type { InternshipStore } from "./internships";
import type { PresenterStore } from "./presenters";

/** node-pg parses `date` as local midnight, so a date east of UTC becomes the previous day. Keep the column text. */
export async function installPgTypeParsers(): Promise<void> {
  const pg = await import("pg") as unknown as {
    types?: { setTypeParser(oid: number, parser: (value: string) => string): void };
    default?: { types: { setTypeParser(oid: number, parser: (value: string) => string): void } };
  };
  const types = pg.types ?? pg.default?.types;
  if (!types) throw new Error("pg types unavailable");
  types.setTypeParser(1082, (value) => value);
}
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { uuid } from "./auth";
import type { Store, User, Role, Consent, Session, Region } from "./store";
import type { CourseStore, Course, Enrollment } from "./courses";
import type { ProgressStore, Progress, Badge } from "./progress";
import type { MomentAnswer } from "./player";
import type { PackageStore, StoredPackage } from "./teacher";
import type { GamifyStore, Quest, ReviewCard, Streak } from "./gamify";
import type { ProjectStore, Project, Submission, Review } from "./projects";
import type { ProgramStore, Program } from "./programs";
import type { GateStore, Gate, GateSubmission } from "./gates";
import type { ArtifactStore, Artifact } from "./artifacts";
import type { InterestStore, InterestProfile } from "./interests";
import type { ExamStore, Exam, ExamAttempt } from "./exam";
import type { TrackedStore, TrackedObject } from "./tracked";
import type { SignalStore, Signal, RunStore, SweepRun } from "./signals";
import type { ReviewPackStore, ReviewPack } from "./reviewpacks";
import type { BookStore, Book, BookTopic, BookChapter } from "./books";
import type { UnitStore, LearningUnit, GateReport, PipelineJob } from "./bookpipe";
import type { CardStore, BookCard, BookCardReview } from "./bookcards";
import type { RevocationStore } from "./card-trust";
import type { RatingsStore } from "./ratings";
import type { SkillStore } from "./skill-cards";
import type { MiniGameStore } from "./minigames";
import type { AssemblyStore, CourseAssembly } from "./bookcourse";
import type { TestStore, UnitTest } from "./booktests";
import type { NoteStore, AuthorNote } from "./bookauthor";
import type { AuthorModel } from "./modelcfg";

/**
 * Postgres connectivity (ADR-L2 D2 — milestone "before real users").
 *
 * Design: the in-memory stores stay the read/write API (zero changes to
 * callers) while this module (a) hydrates them from Postgres at boot and
 * (b) wraps every mutating method to enqueue the equivalent INSERT/UPDATE —
 * a write-through cache. Queries run serialized on one queue; failures are
 * surfaced through `onError` and counted in `errors` (never swallowed).
 * Reads stay in memory — correct at demo scale; read-through SQL is DEBT.
 *
 * `Q` is the minimal queryable so tests can inject a recorder without a
 * live server; `pg.Pool` satisfies it in production (see main.ts).
 */

export interface Q { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> }

export class PgWriter {
  private tail: Promise<unknown> = Promise.resolve();
  errors = 0;
  constructor(private q: Q, private onError: (e: unknown, sql: string) => void = () => {}) {}
  run(sql: string, params: unknown[] = []): void {
    this.tail = this.tail.then(() => this.q.query(sql, params)).catch((e) => { this.errors++; this.onError(e, sql); });
  }
  /** await all enqueued writes (tests + shutdown drain). */
  drain(): Promise<unknown> { return this.tail; }
}

const iso = (t: number) => new Date(t).toISOString();
/** timestamptz → epoch ms. node-postgres hands back Date objects; Date.parse(Date)
 *  would go through toString() and silently drop the milliseconds. */
const ms = (v: unknown): number => (v instanceof Date ? v.getTime() : typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : Date.parse(String(v)));

// ---------- observable collections (write-through needs interception on raw
// pushes / field writes, since gamify+projects mutate via free functions) ----------
/** Appends (arr[i]=v with i>=len, i.e. push) emit onAdd; v may be swapped for a wrapped copy. */
function obsArray<T>(arr: T[], onAdd: (v: T) => T): T[] {
  return new Proxy(arr, {
    set(t, p, v, r) {
      const idx = typeof p === "string" && /^\d+$/.test(p) ? Number(p) : -1;
      if (idx >= 0 && idx >= t.length) v = onAdd(v as T);
      return Reflect.set(t, p, v, r);
    },
  });
}
/** Every field write emits onSet after applying. */
function obsObj<T extends object>(v: T, onSet: (v: T) => void): T {
  return new Proxy(v, {
    set(t, p, x, r) {
      const ok = Reflect.set(t, p, x, r);
      onSet(t as T);
      return ok;
    },
  });
}
/** Map whose set() emits onAdd and stores an optionally wrapped value. */
function obsMap<K, V extends object>(m: Map<K, V>, onAdd: (k: K, v: V) => V): Map<K, V> {
  return new Proxy(m, {
    get(t, p) {
      if (p === "set") return (k: K, v: V) => t.set(k, onAdd(k, v));
      const x = Reflect.get(t, p);
      return typeof x === "function" ? x.bind(t) : x;
    },
  });
}

// ---------- hydration: PG → mem stores ----------
export async function hydrate(
  q: Q, store: Store, courses: CourseStore, progress: ProgressStore, packages: PackageStore,
  gamify?: GamifyStore, projects?: ProjectStore, programs?: ProgramStore, gates?: GateStore,
  artifacts?: ArtifactStore, interests?: InterestStore, exams?: ExamStore,
  tracked?: TrackedStore, signals?: SignalStore, packs?: ReviewPackStore, runs?: RunStore, books?: BookStore, units?: UnitStore, cardStore?: CardStore, assemblies?: AssemblyStore, tests?: TestStore, notes?: NoteStore, spaces?: SpaceStore, certs?: CertStore, aiCalls?: AiCallStore, schools?: SchoolStore, classServer?: ClassServerStore, tutor?: TutorStore, heroes?: HeroStore,
  quests?: QuestStore, collection?: CollectionStore, reminders?: ReminderStore, mechanics?: MechanicsStore, messaging?: MessagingStore,
  teamQuests?: TeamQuestStore, qrCards?: QrCardStore, prologue?: PrologueStore, squad?: SquadStore,
  dungeons?: DungeonStore, bestiary?: BestiaryStore, mistakes?: MistakeStore, gameMaster?: GameMasterStore, merchantCampfire?: MerchantCampfireStore, _removedGradingPortal?: unknown, courseImporter?: CourseImporterStore, trainingCamp?: TrainingCampStore, campaignArchitect?: CampaignArchitectStore, worldForge?: WorldForgeStore, partnerMissions?: PartnerMissionsEconomyStore, battleCards?: BattleCardStore,
): Promise<void> {
  for (const r of (await q.query("select * from users")).rows)
    store.putUser({
      id: r.id, regionCode: r.region_code as Region, email: r.email, displayName: r.display_name,
      birthYear: r.birth_year, locale: r.locale, createdVia: r.created_via,
      passwordHash: r.password_hash, status: r.status, createdAt: ms(r.created_at),
      ...(r.accessibility != null ? { accessibility: r.accessibility } : {}),
      ...(r.skin != null ? { skin: r.skin } : {}),
    } as User);
  for (const r of (await q.query("select * from roles")).rows)
    store.putRole({ userId: r.user_id, kind: r.kind, scope: r.scope ?? {} } as Role);
  for (const r of (await q.query("select * from consents")).rows)
    store.putConsent({
      id: r.id, subjectUserId: r.subject_user_id, grantedByUserId: r.granted_by_user_id,
      kind: r.kind, grantedAt: ms(r.granted_at), revokedAt: r.revoked_at ? ms(r.revoked_at) : null,
    } as Consent);
  for (const r of (await q.query("select * from sessions")).rows)
    store.putSession({ id: r.id, userId: r.user_id, tokenHash: r.token_hash, regionCode: r.region_code as Region, expiresAt: ms(r.expires_at) } as Session);
  if (spaces) {
    for (const r of (await q.query("select * from spaces")).rows)
      spaces.putSpace({ id: r.id, courseId: r.course_id, lessonId: r.lesson_id ?? null, kind: r.kind, title: r.title, createdBy: r.created_by ?? "", createdAt: ms(r.created_at ?? 0) || Date.now(), config: typeof r.config === "string" ? JSON.parse(r.config) : (r.config ?? {}) } as never);
    for (const r of (await q.query("select * from space_sessions")).rows)
      spaces.putSession({ id: r.id, spaceId: r.space_id, userId: r.user_id, state: typeof r.state === "string" ? JSON.parse(r.state) : (r.state ?? {}), updatedAt: ms(r.updated_at) } as never);
  }
  if (certs)
    for (const r of (await q.query("select * from certificates")).rows)
      certs.put({ id: r.id, courseId: r.course_id, userId: r.user_id, displayName: r.display_name, courseTitle: r.course_title, lessonsDone: r.lessons_done ?? 0, issuedAt: ms(r.issued_at), keyId: r.key_id, signature: r.signature } as never);
  if (aiCalls)
    for (const r of (await q.query("select * from ai_calls")).rows)
      aiCalls.add({ id: r.id, spaceId: r.space_id, courseId: r.course_id, userId: r.user_id, prompt: "", reply: "", acuCost: r.acu ?? 1, at: ms(r.at) } as never);
  for (const r of (await q.query("select * from identities")).rows)
    store.putIdentity({ provider: r.provider, sub: r.sub, userId: r.user_id });
  for (const r of (await q.query("select * from oidc_nonces")).rows)
    store.putOidcNonce({ nonce: r.nonce, provider: r.provider, expiresAt: ms(r.expires_at), usedAt: r.used_at ? ms(r.used_at) : null });
  for (const r of (await q.query("select * from courses")).rows)
    courses.putCourse({
      id: r.id, ownerUserId: r.owner_user_id, title: r.title, description: r.description,
      locale: r.locale, regionCode: r.region_code as Region, curriculumTags: r.curriculum_tags ?? {},
      ...(r.presenter_preset ? { presenterPreset: r.presenter_preset } : {}),
      ...(r.story_world ? { storyWorld: r.story_world } : {}),
      ...(r.story_blurb ? { storyBlurb: r.story_blurb } : {}),
      status: r.status, lessons: (await q.query("select l.* from lessons l join course_versions v on l.course_version_id=v.id where v.course_id=$1 order by l.ordinal", [r.id])).rows.map((l: any) => ({
        id: l.id, ordinal: l.ordinal, title: l.title, durationSec: l.duration_sec, packageUri: l.package_uri,
        ...(l.section_id ? { sectionId: l.section_id } : {}),
        ...(l.curriculum_tags && Object.keys(l.curriculum_tags).length ? { curriculumTags: l.curriculum_tags } : {}),
        ...(l.summary ? { summary: l.summary } : {}),
        ...(l.gate_task ? { gateTask: l.gate_task } : {}),
        ...(Array.isArray(l.criteria) && l.criteria.length ? { criteria: l.criteria } : {}),
      })),
      sections: (await q.query("select * from course_sections where course_id=$1 order by ordinal", [r.id])).rows.map((s: any) => ({
        id: s.id, ordinal: s.ordinal, title: s.title,
      })),
      glossary: (await q.query("select * from course_glossary where course_id=$1 order by ordinal", [r.id])).rows.map((g: any) => ({
        term: g.term, definition: g.definition,
        ...((g.aliases?.length) ? { aliases: g.aliases } : {}),
      })),
      createdAt: ms(r.created_at), ...(r.published_at ? { publishedAt: ms(r.published_at) } : {}),
      changelog: r.changelog ?? [],
      ...(r.freshness_stamp ? { freshnessStamp: r.freshness_stamp } : {}),
      ...(r.radar_budget_acu != null ? { radarBudgetAcu: r.radar_budget_acu } : {}),
    } as unknown as Course);
  for (const r of (await q.query("select * from enrollments")).rows)
    courses.putEnrollment({ userId: r.user_id, courseId: r.course_id, regionCode: r.region_code as Region, enrolledAt: ms(r.enrolled_at), status: r.status } as Enrollment);
  for (const r of (await q.query("select * from progress")).rows)
    progress.put({
      userId: r.user_id, lessonId: r.lesson_id, courseId: r.course_id, state: r.state,
      quizScore: r.quiz_score === null ? undefined : Number(r.quiz_score),
      positionSec: r.position_sec ?? 0, updatedAt: ms(r.updated_at),
    } as unknown as Progress);
  for (const r of (await q.query("select * from badges")).rows)
    progress.addBadge({ id: r.id, userId: r.user_id, kind: r.kind, courseId: r.course_id, earnedAt: ms(r.earned_at) } as Badge);
  for (const r of (await q.query("select * from lesson_packages")).rows)
    packages.put({
      id: r.id, courseId: r.course_id, lessonId: r.lesson_id, uploadedBy: r.uploaded_by,
      uploadedAt: ms(r.uploaded_at), packageUri: r.package_uri, manifestSha256: r.manifest_sha256,
      manifest: r.manifest ?? {}, keyId: r.key_id ?? "", signature: r.signature, chapters: r.chapters ?? undefined, quiz: r.quiz ?? undefined,
      ...(r.moments ? { moments: r.moments } : {}),
      // captions have no column of their own: they live in the stored manifest
      ...(cleanCaptions(r.manifest?.captions).length ? { captions: cleanCaptions(r.manifest?.captions) } : {}),
      ...(cleanScreens(r.manifest?.screens).length ? { screens: cleanScreens(r.manifest?.screens) } : {}),
    } as unknown as StoredPackage);
  for (const r of (await q.query("select * from lesson_media")).rows)
    packages.media.put({
      lessonId: r.lesson_id, courseId: r.course_id, file: r.file, mime: r.mime, bytes: Number(r.bytes), sha256: r.sha256, uploadedBy: r.uploaded_by, uploadedAt: ms(r.uploaded_at),
      ...(r.video_kind ? { videoKind: r.video_kind } : {}),
      ...(r.external_url ? { externalUrl: r.external_url } : {}),
      ...(r.embed_url ? { embedUrl: r.embed_url } : {}),
      ...(r.vrm_avatar ? { vrmAvatar: typeof r.vrm_avatar === "string" ? JSON.parse(r.vrm_avatar) : r.vrm_avatar } : {}),
      ...(r.vrm_summary ? { vrmSummary: typeof r.vrm_summary === "string" ? JSON.parse(r.vrm_summary) : r.vrm_summary } : {}),
    });
  for (const r of (await q.query("select * from moment_answers")).rows)
    progress.putMoment({ userId: r.user_id, lessonId: r.lesson_id, momentId: r.moment_id, attempts: r.attempts, correct: r.correct,
      doneAt: r.done_at ? ms(r.done_at) : null });
  if (gamify) {
    for (const r of (await q.query("select * from battle_items")).rows)
      gamify.items.push({ id: r.id, userId: r.user_id, courseId: r.course_id, kind: r.kind, sourceId: r.source_id, grantedAt: ms(r.granted_at), usedAt: r.used_at ? ms(r.used_at) : null });
    for (const r of (await q.query("select * from xp_events")).rows)
      gamify.xpEvents.push({ id: r.id, userId: r.user_id, kind: r.kind, xp: r.xp, at: ms(r.at), ref: r.ref ?? null });
    for (const r of (await q.query("select * from streaks")).rows)
      gamify.streaks.set(r.user_id, {
        userId: r.user_id, current: r.current, best: r.best, freezes: r.freezes,
        lastActiveDay: r.last_active_at ? new Date(r.last_active_at).toISOString() : "",
      });
    for (const r of (await q.query("select * from quests")).rows)
      gamify.quests.push({
        id: r.id, userId: r.user_id, kind: r.kind, goal: r.goal, count: r.count,
        doneAt: r.done_at ? ms(r.done_at) : null,
      } as Quest);
    for (const r of (await q.query("select * from review_cards")).rows) {
      const card = typeof r.fsrs === "string" ? JSON.parse(r.fsrs) : r.fsrs;
      if (card?.due) card.due = new Date(card.due);
      if (card?.last_review) card.last_review = new Date(card.last_review);
      gamify.cards.push({ id: r.id, userId: r.user_id, courseId: r.course_id, lessonId: r.lesson_id, card } as ReviewCard);
    }
  }
  if (projects) {
    for (const r of (await q.query("select * from projects")).rows)
      projects.projects.set(r.id, {
        id: r.id, courseId: r.course_id, ownerUserId: r.owner_id, title: r.title, brief: r.brief,
        rubric: typeof r.rubric === "string" ? JSON.parse(r.rubric) : r.rubric, createdAt: ms(r.created_at),
      } as Project);
    for (const r of (await q.query("select * from submissions")).rows)
      projects.submissions.push({
        id: r.id, projectId: r.project_id, userId: r.user_id, artifactUri: r.artifact_uri,
        note: r.note, submittedAt: ms(r.submitted_at),
      } as Submission);
    for (const r of (await q.query("select * from reviews")).rows)
      projects.reviews.push({
        id: r.id, submissionId: r.submission_id, reviewerId: r.reviewer_id, kind: r.kind,
        scores: typeof r.scores === "string" ? JSON.parse(r.scores) : r.scores,
        comment: r.comment, reviewedAt: ms(r.reviewed_at),
      } as Review);
  }
  if (programs) {
    for (const r of (await q.query("select * from programs")).rows) {
      const levels = (await q.query("select * from program_levels where program_id=$1 order by position", [r.id])).rows.map((l: any) => ({
        courseId: l.course_id, position: l.position, prerequisites: l.prerequisites ?? [], skillTag: l.skill_tag ?? undefined,
      }));
      const routes = (await q.query("select * from program_routes where program_id=$1", [r.id])).rows.map((rt: any) => ({
        id: rt.id, title: rt.title, levelCourseIds: rt.level_course_ids ?? [], accent: rt.accent ?? undefined,
      }));
      programs.putProgram({
        id: r.id, ownerUserId: r.owner_user_id, title: r.title, description: r.description,
        locale: r.locale, regionCode: r.region_code as Region, levels, routes, createdAt: ms(r.created_at),
      } as Program);
    }
  }
  if (gates) {
    for (const r of (await q.query("select * from gates")).rows)
      gates.putGate({ id: r.id, courseId: r.course_id, afterSectionId: r.after_section_id, title: r.title, requires: r.requires ?? {} } as Gate);
    for (const r of (await q.query("select * from gate_submissions order by submitted_at")).rows)
      gates.putSubmission({
        id: r.id, gateId: r.gate_id, userId: r.user_id, partId: r.part_id ?? undefined,
        artifactUri: r.artifact_uri, status: r.status, note: r.note ?? undefined,
        artifactIds: r.artifact_ids ?? [],
        submittedAt: ms(r.submitted_at), reviewedAt: r.reviewed_at ? ms(r.reviewed_at) : undefined,
      } as GateSubmission);
  }
  if (interests) {
    interests.putQuestions(
      (await q.query("select * from interest_questions order by ordinal")).rows
        .map((r) => ({ id: r.id, tag: r.tag, prompt: r.prompt })),
    );
    for (const r of (await q.query("select * from interest_profiles")).rows)
      interests.putProfile({
        userId: r.user_id, programId: r.program_id, tags: r.tags ?? {},
        answeredAt: ms(r.answered_at),
      } as InterestProfile);
  }
  if (exams) {
    for (const r of (await q.query("select * from exams")).rows)
      exams.putExam({
        id: r.id, courseId: r.course_id, ownerUserId: r.owner_user_id, title: r.title,
        criteria: r.criteria ?? [], passScore: r.pass_score, createdAt: ms(r.created_at),
      } as Exam);
    for (const r of (await q.query("select * from exam_attempts order by graded_at")).rows)
      exams.putAttempt({
        id: r.id, examId: r.exam_id, userId: r.user_id, scores: r.scores ?? {},
        total: r.total, criticalFailed: r.critical_failed ?? [], passed: r.passed, gradedAt: ms(r.graded_at),
      } as ExamAttempt);
  }
  if (artifacts) {
    for (const r of (await q.query("select * from artifacts")).rows)
      artifacts.put({
        id: r.id, userId: r.user_id, kind: r.kind, uri: r.uri,
        sizeBytes: Number(r.size_bytes), mime: r.mime ?? undefined,
        uploadedAt: ms(r.uploaded_at),
      } as Artifact);
  }
  if (tracked) {
    for (const r of (await q.query("select * from tracked_objects")).rows)
      tracked.put({
        id: r.id, courseId: r.course_id, kind: r.kind, name: r.name,
        ...(r.version ? { version: r.version } : {}),
        sources: (await q.query("select * from tracked_object_sources where tracked_object_id=$1", [r.id])).rows.map((s: any) => ({
          kind: s.kind, url: s.url, cadenceDays: s.cadence_days, trust: s.trust,
        })),
        enabled: r.enabled, createdAt: ms(r.created_at),
      } as TrackedObject);
  }
  if (signals) {
    for (const r of (await q.query("select * from signals")).rows)
      signals.put({
        id: r.id, courseId: r.course_id, objectId: r.object_id, type: r.type,
        summary: r.summary, evidence: r.evidence ?? [], confidence: r.confidence,
        dedupKey: r.dedup_key, detectedAt: ms(r.detected_at),
      } as Signal);
  }
  if (packs) {
    for (const r of (await q.query("select * from review_packs")).rows) {
      const items = (await q.query("select * from review_items where pack_id=$1", [r.id])).rows.map((i: any) => ({
        id: i.id, packId: i.pack_id, signalId: i.signal_id, targets: i.targets ?? [],
        severity: i.severity, patch: i.patch, status: i.status,
      }));
      packs.putPack({
        id: r.id, courseId: r.course_id, period: r.period,
        createdAt: ms(r.created_at), items,
      } as ReviewPack);
    }
  }
  if (runs) {
    for (const r of (await q.query("select * from sweep_runs")).rows)
      runs.putRun({
        id: r.id, courseId: r.course_id, period: r.period, checked: r.checked,
        emitted: r.emitted, kept: r.kept, acuCost: r.acu_cost, at: ms(r.at),
      } as SweepRun);
  }
  if (books) {
    for (const r of (await q.query("select * from book_topics")).rows)
      books.putTopic({ id: r.id, ownerUserId: r.owner_user_id, title: r.title, createdAt: ms(r.created_at) } as BookTopic);
    for (const r of (await q.query("select * from books")).rows)
      books.putBook({
        id: r.id, ownerUserId: r.owner_user_id, title: r.title, author: r.author,
        format: r.format, rights: r.rights, status: r.status, createdAt: ms(r.created_at),
        ...(r.topic_id ? { topicId: r.topic_id } : {}),
      } as Book);
    for (const r of (await q.query("select * from book_chapters order by ordinal")).rows)
      books.putChapter({
        id: r.id, bookId: r.book_id, ordinal: r.ordinal, title: r.title, content: r.content,
        ...(r.locator ? { locator: r.locator } : {}),
      } as BookChapter);
    for (const r of (await q.query("select * from author_models")).rows)
      books.putAuthorModel({
        ownerUserId: r.owner_user_id, provider: r.provider, endpoint: r.endpoint,
        model: r.model, keyEnv: r.key_env, textSendConsent: r.text_send_consent,
        consentedAt: r.consented_at ? ms(r.consented_at) : null,
        maxCallsPerRun: r.max_calls_per_run, maxCharsPerRun: r.max_chars_per_run,
        updatedAt: ms(r.updated_at),
      } as AuthorModel);
  }
  if (units) {
    for (const r of (await q.query("select * from learning_units")).rows)
      units.putUnit({
        id: r.id, bookId: r.book_id, ownerUserId: r.owner_user_id, title: r.title,
        summary: r.summary, objective: r.objective, prerequisites: r.prerequisites ?? [],
        related: r.related ?? [], level: r.level, estMinutes: r.est_minutes,
        mistakes: r.mistakes ?? [], examples: r.examples ?? [], sources: r.sources ?? [],
        provenance: r.provenance, status: r.status, createdAt: ms(r.created_at),
      } as LearningUnit);
    for (const r of (await q.query("select * from gate_reports")).rows)
      units.putGate({
        id: r.id, bookId: r.book_id, chapterId: r.chapter_id, verdict: r.verdict,
        ngramScore: r.ngram_score, perUnit: r.per_unit ?? [], at: ms(r.at),
      } as GateReport);
    for (const r of (await q.query("select * from pipeline_jobs")).rows)
      units.putJob({
        id: r.id, bookId: r.book_id, chapterId: r.chapter_id, stage: r.stage,
        model: r.model, status: r.status, costAcu: r.cost_acu, at: ms(r.at),
      } as PipelineJob);
  }
  if (cardStore) {
    for (const r of (await q.query("select * from book_cards")).rows)
      cardStore.putCard({
        id: r.id, bookId: r.book_id, unitId: r.unit_id, kind: r.kind,
        front: r.front, back: r.back,
        ...(r.options !== null && r.options !== undefined ? { options: r.options } : {}),
        ...(r.source !== null && r.source !== undefined ? { source: r.source } : {}),
      } as BookCard);
    for (const r of (await q.query("select * from book_card_reviews")).rows) {
      const f = r.fsrs;
      cardStore.putReview({
        id: r.id, cardId: r.card_id, userId: r.user_id,
        card: { ...f, due: new Date(f.due), last_review: f.last_review ? new Date(f.last_review) : undefined } as any,
      } as BookCardReview);
    }
  }
  if (assemblies) {
    for (const r of (await q.query("select * from course_assemblies")).rows)
      assemblies.putAssembly({
        id: r.id, bookId: r.book_id, ownerUserId: r.owner_user_id, title: r.title,
        modules: r.modules, lessons: r.lessons, tocSimilarity: r.toc_similarity,
        status: r.status, createdAt: ms(r.created_at),
      } as CourseAssembly);
  }
  if (tests) {
    for (const r of (await q.query("select * from unit_tests")).rows)
      tests.putTest({
        id: r.id, bookId: r.book_id, scope: r.scope, scopeId: r.scope_id,
        title: r.title, questions: r.questions, passScore: r.pass_score,
      } as UnitTest);
  }
  if (notes) {
    for (const r of (await q.query("select * from author_notes")).rows)
      notes.putNote({
        id: r.id, targetType: r.target_type, targetId: r.target_id,
        text: r.text, byUserId: r.by_user_id, at: ms(r.at),
      } as AuthorNote);
  }
  if (schools) {
    for (const r of (await q.query("select * from schools")).rows)
      schools.putSchool({ id: r.id, name: r.name, region: r.region, contractFlags: r.contract_flags ?? {}, reminderPolicy: r.reminder_policy ?? undefined, programs: r.programs ?? undefined, usePolicy: r.use_policy ?? undefined, createdAt: ms(r.created_at) });
    for (const r of (await q.query("select * from class_groups")).rows)
      schools.putClassGroup({ id: r.id, schoolId: r.school_id, name: r.name, teacherIds: r.teacher_ids ?? [], courseIds: r.course_ids ?? [] });
    for (const r of (await q.query("select * from school_students")).rows)
      schools.putSchoolStudent({ userId: r.user_id, schoolId: r.school_id, classId: r.class_id, ageBand: r.age_band, program: r.program ?? null, firstLoginCodeHash: r.first_login_code_hash, firstLoginExpiresAt: r.first_login_expires_at ? ms(r.first_login_expires_at) : null });
    // V-11 homework
    for (const r of (await q.query("select * from hw_assignments")).rows)
      schools.homework.putAssignment({ id: r.id, schoolId: r.school_id, classId: r.class_id, createdByUserId: r.created_by_user_id, kind: r.kind, title: r.title ?? "",
        courseId: r.course_id ?? null, lessonId: r.lesson_id ?? null, cards: r.cards ?? null, text: r.task_text ?? null,
        dueAt: typeof r.due_day === "string" ? r.due_day.slice(0, 10) : new Date(r.due_day).toISOString().slice(0, 10), reward: r.reward ?? null, createdAt: ms(r.created_at) });
    for (const r of (await q.query("select * from hw_submissions where submitted_at >= now() - interval '365 days'")).rows)
      schools.homework.putSubmission({ id: r.id, assignmentId: r.assignment_id, userId: r.user_id, text: r.answer, status: r.status, flagged: !!r.flagged,
        teacherComment: r.teacher_comment ?? null, submittedAt: ms(r.submitted_at), reviewedAt: r.reviewed_at ? ms(r.reviewed_at) : null });
    for (const r of (await q.query("select * from parental_consents")).rows)
      schools.putParentalConsent({ id: r.id, studentId: r.student_id, kind: r.kind, fileUri: r.file_uri, grantedByUserId: r.granted_by_user_id, grantedAt: ms(r.granted_at), revokedAt: r.revoked_at ? ms(r.revoked_at) : null });
    for (const r of (await q.query("select * from guardian_links")).rows)
      schools.putGuardian({ id: r.id, schoolId: r.school_id, studentUserId: r.student_user_id, parentUserId: r.parent_user_id, inviteCodeHash: r.invite_code_hash, inviteExpiresAt: r.invite_expires_at ? ms(r.invite_expires_at) : null, status: r.status, createdAt: ms(r.created_at) });
    for (const r of (await q.query("select * from child_policies")).rows)
      schools.putChildPolicy({ studentUserId: r.student_user_id, messaging: r.messaging, aiTutor: r.ai_tutor, avatarsSocial: r.avatars_social, quietFrom: r.quiet_from, quietTo: r.quiet_to, screenMinutes: r.screen_minutes, updatedAt: ms(r.updated_at) });
  }
  if (classServer) {
    for (const r of (await q.query("select * from pairing_codes")).rows)
      classServer.putPairingCode({ codeHash: r.code_hash, byUserId: r.by_user_id, expiresAt: ms(r.expires_at), usedAt: r.used_at ? ms(r.used_at) : null });
    for (const r of (await q.query("select * from devices")).rows)
      classServer.putDevice({ id: r.id, name: r.name, pubkeyFingerprint: r.pubkey_fingerprint, tokenHash: r.token_hash, pairedAt: ms(r.paired_at), lastSeenAt: ms(r.last_seen_at) });
    // muse #80 🟡: 'latest' means highest accepted — hydrate in accept order so
    // the store's monotonic seq reflects the real upload sequence (uploaded_at)
    for (const r of (await q.query("select * from package_bundles order by uploaded_at")).rows)
      classServer.putBundle({ id: r.id, version: r.version, packageUri: r.package_uri, manifest: r.manifest, keyId: r.key_id, signature: r.signature, uploadedBy: r.uploaded_by, uploadedAt: ms(r.uploaded_at) });
    for (const r of (await q.query("select * from sync_events")).rows)
      classServer.addSyncEvent({ id: r.id, studentId: r.student_id, courseId: r.course_id, lessonId: r.lesson_id, kind: r.kind, at: ms(r.at), deviceId: r.device_id, ...(r.data != null ? { data: r.data } : {}) });
  }
  if (tutor) {
    for (const r of (await q.query("select * from tutor_log")).rows)
      tutor.add({ id: r.id, studentId: r.student_id, courseId: r.course_id, question: r.question, lang: r.lang, answer: r.answer, source: r.source, aiMarked: r.ai_marked, flagged: r.flagged, flaggedReason: r.flagged_reason, at: ms(r.at) });
  }
  if (heroes) {
    for (const r of (await q.query("select * from heroes")).rows)
      heroes.put({ userId: r.user_id, look: r.look, chars: r.chars, unlockedItems: r.unlocked_items ?? [], updatedAt: ms(r.updated_at) });
    for (const r of (await q.query("select * from hero_gear")).rows)
      heroes.gear.grant({ userId: r.user_id, itemId: r.item_id, reasonKey: r.reason_key, source: r.source, grantedAt: ms(r.granted_at) });
    for (const r of (await q.query("select * from hero_loadout")).rows)
      heroes.gear.putLoadout({ userId: r.user_id, slots: r.slots, title: r.title ?? null, supports: { healer: 0, guardian: 0, scout: 0, sage: 0, ...(r.supports ?? {}) } });
    if (heroes.coop) {
      for (const r of (await q.query("select * from hero_skill_trees")).rows)
        heroes.coop.putSkillTree({ userId: r.user_id, region: r.region, roleId: r.role_id, unlockedNodes: Array.isArray(r.unlocked_nodes) ? r.unlocked_nodes : [], updatedAt: ms(r.updated_at) });
      for (const r of (await q.query("select * from squad_sos_beacons order by created_at")).rows)
        heroes.coop.putBeacon({ id: r.id, region: r.region, schoolId: r.school_id, classId: r.class_id, teamId: r.team_id ?? null, requesterId: r.requester_id, courseId: r.course_id, lessonId: r.lesson_id ?? null, topic: r.topic, status: r.status, helperId: r.helper_id ?? null, assistCardCode: r.assist_card_code ?? null, assistNote: r.assist_note ?? null, createdAt: ms(r.created_at), assistedAt: r.assisted_at != null ? ms(r.assisted_at) : null });
      for (const r of (await q.query("select * from class_community_goals order by created_at")).rows)
        heroes.coop.putGoal({ id: r.id, region: r.region, schoolId: r.school_id, classId: r.class_id, title: r.title, targetXp: Number(r.target_xp), currentXp: Number(r.current_xp), rewardTitle: r.reward_title, contributions: r.contributions ?? {}, status: r.status, createdAt: ms(r.created_at) });
    }
  }
  // DEBT S-5..S-8: RPG stores survive a class-server restart (mig 0039)
  if (quests) {
    for (const r of (await q.query("select * from lesson_quests")).rows)
      quests.put({ userId: r.user_id, lessonId: r.lesson_id, steps: r.steps, done: r.done, xp: r.xp });
  }
  if (teamQuests) {
    // ORDER BY makes hydrate deterministic: putTeam reshuffles other teams of
    // the same class in memory, so replay order must be stable.
    for (const r of (await q.query("select * from class_teams order by class_id, created_at, id")).rows)
      teamQuests.putTeam({ id: r.id, schoolId: r.school_id, classId: r.class_id, name: r.name, memberUserIds: r.member_user_ids ?? [], createdAt: ms(r.created_at) });
    for (const r of (await q.query("select * from team_quests")).rows)
      teamQuests.putQuest({ id: r.id, schoolId: r.school_id, classId: r.class_id, title: r.title, metric: r.metric, goal: r.goal, createdByUserId: r.created_by_user_id, createdAt: ms(r.created_at), doneAt: r.done_at ? ms(r.done_at) : null });
    for (const r of (await q.query("select * from team_quest_contributions")).rows)
      teamQuests.putContribution({ questId: r.quest_id, userId: r.user_id, count: r.count, updatedAt: ms(r.updated_at) });
  }
  if (qrCards) { // IN-3: card defs + per-student solves/attempts survive restart
    for (const r of (await q.query("select * from qr_cards")).rows)
      qrCards.putCard({ id: r.id, schoolId: r.school_id, classId: r.class_id, title: r.title, prompt: r.prompt, answerMac: r.answer_mac, lessonId: r.lesson_id, questId: r.quest_id, createdByUserId: r.created_by_user_id, createdAt: ms(r.created_at) });
    for (const r of (await q.query("select * from qr_solves")).rows)
      qrCards.putSolve({ cardId: r.card_id, userId: r.user_id, solvedAt: ms(r.solved_at) });
    for (const r of (await q.query("select * from qr_attempts")).rows)
      qrCards.setAttempts(r.card_id, r.user_id, r.attempts);
  }
  if (squad) { // IN-6: hydrate only messages inside the 90-day window
    for (const r of (await q.query("select * from squad_messages where created_at >= now() - interval '90 days' order by created_at")).rows)
      squad.putMsg({ id: r.id, userId: r.user_id, direction: r.direction, companionId: r.companion_id ?? undefined, body: r.body, flags: r.flags ?? [], createdAt: ms(r.created_at) });
    for (const r of (await q.query("select * from room_messages where created_at >= now() - interval '90 days' order by created_at")).rows)
      squad.room.put({ id: r.id, classId: r.class_id, teamId: r.team_id, lessonId: r.lesson_id, authorUserId: r.author_user_id ?? null,
        ...(r.companion_id ? { companionId: r.companion_id } : {}), phraseId: r.phrase_id, reported: !!r.reported, createdAt: ms(r.created_at) });
  }
  if (dungeons) { // IN-8: dungeons + rooms + member solves
    for (const r of (await q.query("select * from dungeons order by created_at")).rows)
      dungeons.putDungeon({ id: r.id, schoolId: r.school_id, classId: r.class_id, title: r.title, boss: r.boss, rooms: [], createdByUserId: r.created_by_user_id, createdAt: ms(r.created_at) });
    for (const r of (await q.query("select * from dungeon_rooms order by dungeon_id, ordinal")).rows) {
      const d = dungeons.dungeonById(r.dungeon_id);
      if (d) d.rooms.push({ id: r.id, ordinal: r.ordinal, title: r.title, prompt: r.prompt, answerMac: r.answer_mac });
    }
    for (const r of (await q.query("select * from dungeon_solves order by at")).rows)
      dungeons.putSolve({ dungeonId: r.dungeon_id, roomId: r.room_id, userId: r.user_id, at: ms(r.at) });
    // V-10 raids: definition + party/member state + team-internal log
    for (const r of (await q.query("select * from raids order by created_at")).rows)
      dungeons.raids.putRaid({ id: r.id, schoolId: r.school_id, classId: r.class_id, courseId: r.course_id, creatureId: r.creature_id, bossName: r.boss_name, title: r.title,
        opensAt: ms(r.opens_at), closesAt: ms(r.closes_at), questions: r.questions ?? [], createdByUserId: r.created_by_user_id, createdAt: ms(r.created_at), battleMode: r.battle_mode ?? 'fighting', crawlerLevel:r.crawler_level ?? undefined });
    for (const r of (await q.query("select * from raid_parties")).rows)
      dungeons.raids.putParty({ ...(r.state ?? {}), raidId: r.raid_id, partyKey: r.party_key, hpMax: r.hp_max, hp: r.hp, wonAt: r.won_at ? ms(r.won_at) : null, rewardedUserIds: r.rewarded ?? [] });
    for (const r of (await q.query("select * from raid_members")).rows)
      dungeons.raids.putMember({ ...(r.state ?? {}), raidId: r.raid_id, userId: r.user_id, partyKey: r.party_key });
    for (const r of (await q.query("select * from raid_log order by at")).rows)
      dungeons.raids.addLog({ raidId: r.raid_id, partyKey: r.party_key, at: ms(r.at), kind: r.kind, actor: r.actor, target: r.target, ...(r.detail ? { detail: r.detail } : {}) });
  }
  if (bestiary) { // IN-13: creature cards + exam-frame bindings (muse #117 DEBT)
    for (const r of (await q.query("select * from bestiary_cards order by created_at")).rows)
      bestiary.putCard({
        id: r.id, courseId: r.course_id, creatureId: r.creature_id ?? undefined,
        name: r.name, source: r.source, mechanics: r.mechanics, attack: r.attack,
        level: r.level, specialization: r.specialization ?? undefined,
        kind: r.kind, imageNote: r.image_note ?? "ai-picture",
        createdByUserId: r.created_by_user_id, createdAt: ms(r.created_at),
      });
    for (const r of (await q.query("select * from bestiary_bindings order by created_at")).rows)
      bestiary.putBinding({ id: r.id, cardId: r.card_id, targetType: r.target_type, targetId: r.target_id, createdAt: ms(r.created_at) });
  }
  if (mistakes) { // V-13: Mistake Forge entries survive restart
    for (const r of (await q.query("select * from mistake_entries order by created_at")).rows)
      mistakes.put({
        id: r.id, region: r.region as Region, userId: r.user_id, courseId: r.course_id,
        lessonId: r.lesson_id ?? null, source: r.source, prompt: r.prompt,
        options: typeof r.options === "string" ? JSON.parse(r.options) : (r.options ?? []),
        chosenIndex: Number(r.chosen_index), correctIndex: Number(r.correct_index),
        hint: r.hint ?? "", explanation: r.explanation ?? "",
        missCount: Number(r.miss_count ?? 1), status: r.status,
        createdAt: Number(r.created_at),
        resolvedAt: r.resolved_at != null ? Number(r.resolved_at) : null,
      });
  }
  if (collection) {
    for (const r of (await q.query("select * from unit_cards")).rows)
      // signature + evidence come back exactly as stored: the store's integrity
      // gate verifies them and flags (never re-signs) rows that do not verify
      collection.replace(r.user_id, {
        id: r.id, unitId: r.unit_id, courseId: r.course_id, title: r.title, rarity: r.rarity, mastery: Number(r.mastery), stability: Number(r.stability),
        lastReviewedAt: r.last_reviewed_at ? ms(r.last_reviewed_at) : null, artSvg: r.art_svg, droppedFrom: r.dropped_from,
        activationLevel: Number(r.activation_level ?? 1), failureStreak: Number(r.failure_streak ?? 0), restingUntil: r.resting_until != null ? Number(r.resting_until) : null,
        ...(r.template_id ? { templateId: r.template_id } : {}),
        userId: r.user_id,
        ...(r.key_id ? { keyId: r.key_id } : {}),
        ...(r.signature ? { signature: r.signature } : {}),
        ...(r.issued_at != null ? { issuedAt: Number(r.issued_at) } : {}),
        ...(r.evidence_hash ? { evidenceHash: r.evidence_hash } : {}),
        ...(r.evidence_log != null ? { evidenceLog: typeof r.evidence_log === "string" ? JSON.parse(r.evidence_log) : r.evidence_log } : {}),
        ...(r.evidence_base ? { evidenceBase: r.evidence_base } : {}),
        ...(r.integrity != null ? { integrity: typeof r.integrity === "string" ? JSON.parse(r.integrity) : r.integrity } : {}),
      });
  }
  if (reminders) {
    for (const r of (await q.query("select * from reminders")).rows)
      reminders.put({ userId: r.user_id, days: r.days, timeLocal: r.time_local, tzOffsetMin: r.tz_offset_min, enabled: r.enabled, ...(r.quiet_from ? { quietFrom: r.quiet_from } : {}), ...(r.quiet_to ? { quietTo: r.quiet_to } : {}) });
    for (const r of (await q.query("select * from reminder_deliveries")).rows)
      reminders.logDelivery(r.user_id, ms(r.at));
  }
  if (mechanics) {
    for (const r of (await q.query("select * from mechanics_runs")).rows)
      mechanics.put(r.user_id, { lessonId: r.lesson_id, variant: r.variant, results: r.results, finishedAtSec: r.finished_at_sec });
  }
  if (prologue) { // IN-0: prologue profiles + adaptive sessions persist on the class server
    for (const r of (await q.query("select * from prologue_profiles")).rows)
      prologue.putProfile({ ...r.payload, userId: r.user_id, updatedAt: ms(r.updated_at) });
    for (const r of (await q.query("select * from prologue_sessions order by created_at")).rows)
      prologue.putSession({ ...r.payload, id: r.id, userId: r.user_id, finishedAt: r.finished_at ? ms(r.finished_at) : null });
  }
  if (messaging) { // C-8: threads/messages live on the class server — restart keeps evidence
    for (const r of (await q.query("select * from threads")).rows)
      messaging.putThread({ id: r.id, kind: r.kind, schoolId: r.school_id, legalHold: r.legal_hold, locked: r.locked, createdAt: ms(r.created_at), ...(r.course_id ? { courseId: r.course_id } : {}), ...(r.lesson_id ? { lessonId: r.lesson_id } : {}) });
    for (const r of (await q.query("select * from thread_members")).rows)
      messaging.putMember({ threadId: r.thread_id, userId: r.user_id, role: r.role, muted: r.muted });
    for (const r of (await q.query("select * from messages")).rows)
      messaging.putMessage({ id: r.id, threadId: r.thread_id, authorUserId: r.author_user_id, body: r.body, status: r.status, flags: r.flags ?? [], createdAt: ms(r.created_at), ...(r.deliver_after ? { deliverAfter: ms(r.deliver_after) } : {}) });
    for (const r of (await q.query("select * from reports")).rows)
      messaging.putReport({ id: r.id, messageId: r.message_id, byUserId: r.by_user_id, reason: r.reason, status: r.status, createdAt: ms(r.created_at) });
    for (const r of (await q.query("select * from blocks")).rows)
      messaging.putBlock({ studentUserId: r.student_user_id, teacherUserId: r.teacher_user_id, reportId: r.report_id, createdAt: ms(r.created_at) });
    for (const r of (await q.query("select * from dm_read_log")).rows)
      messaging.putDmRead({ id: r.id, threadId: r.thread_id, readerUserId: r.reader_user_id, at: ms(r.at) });
    for (const r of (await q.query("select * from mod_actions")).rows)
      messaging.putModAction({ id: r.id, messageId: r.message_id, action: r.action, byUserId: r.by_user_id, at: ms(r.at) });
  }
  if (gameMaster) {
    for (const r of (await q.query("select * from class_live_events order by created_at")).rows)
      gameMaster.putLiveEvent({
        id: r.id, region: r.region, classId: r.class_id, eventKind: r.event_kind,
        title: r.title, description: r.description, bonusXp: Number(r.bonus_xp ?? 20),
        active: Boolean(r.active), createdAt: Number(r.created_at), expiresAt: Number(r.expires_at),
      });
    for (const r of (await q.query("select * from class_arena_sessions order by created_at")).rows)
      gameMaster.putArenaSession({
        id: r.id, region: r.region, classId: r.class_id, courseId: r.course_id,
        bossName: r.boss_name, bossMaxHp: Number(r.boss_max_hp), bossHp: Number(r.boss_hp),
        roundIndex: Number(r.round_index ?? 0), status: r.status ?? "active",
        questions: typeof r.questions === "string" ? JSON.parse(r.questions) : (r.questions ?? []),
        answers: typeof r.answers === "string" ? JSON.parse(r.answers) : (r.answers ?? {}),
        createdAt: Number(r.created_at),
      });
    for (const r of (await q.query("select * from lesson_telemetry_buckets order by lesson_id, bucket_sec")).rows)
      gameMaster.putTelemetryBucket({
        lessonId: r.lesson_id, bucketSec: Number(r.bucket_sec),
        pauses: Number(r.pauses ?? 0), rewinds: Number(r.rewinds ?? 0),
        momentFails: Number(r.moment_fails ?? 0), momentPasses: Number(r.moment_passes ?? 0),
      });
  }
  const mcHydrate = merchantCampfire ?? heroes?.merchantCampfire;
  if (mcHydrate) {
    for (const r of (await q.query("select * from merchant_daily_state")).rows) {
      const purchased = typeof r.purchased_ids_json === "string" ? JSON.parse(r.purchased_ids_json) : (r.purchased_ids_json ?? []);
      const haggled = typeof r.haggled_ids_json === "string" ? JSON.parse(r.haggled_ids_json) : (r.haggled_ids_json ?? []);
      mcHydrate.putDailyState({
        userId: r.user_id,
        dayKey: r.day_key,
        purchasedIds: Array.isArray(purchased) ? purchased : [],
        haggledIds: Array.isArray(haggled) ? haggled : [],
        streakFreezes: Number(r.streak_freezes ?? 0),
        xpBoostCharges: Number(r.xp_boost_charges ?? 0),
        updatedAt: ms(r.updated_at),
      });
    }
    for (const r of (await q.query("select * from campfire_rest_state")).rows) {
      mcHydrate.putRestState({
        userId: r.user_id,
        lastRestDay: r.last_rest_day ?? null,
        wellRestedCharges: Number(r.well_rested_charges ?? 0),
        mindfulBreaksCount: Number(r.mindful_breaks_count ?? 0),
        sparkStreak: Number(r.spark_streak ?? 0),
        lastMood: r.last_mood ?? null,
        updatedAt: ms(r.updated_at),
      });
    }
    for (const r of (await q.query("select * from squad_campfire_stew")).rows) {
      const contributors = typeof r.contributors_json === "string" ? JSON.parse(r.contributors_json) : (r.contributors_json ?? []);
      mcHydrate.putStew({
        squadId: r.squad_id,
        potCoins: Number(r.pot_coins ?? 0),
        targetCoins: Number(r.target_coins ?? 45),
        contributors: Array.isArray(contributors) ? contributors : [],
        buffActive: Number(r.buff_active ?? 0) === 1 || r.buff_active === true,
        buffKind: r.buff_kind ?? "raid_shield_boost",
        updatedAt: ms(r.updated_at),
      });
    }
  }
  if (courseImporter) {
    for (const r of (await q.query("select * from course_import_jobs order by created_at")).rows) {
      const rep = typeof r.adaptation_report_json === "string" ? JSON.parse(r.adaptation_report_json) : (r.adaptation_report_json ?? {});
      const bp = typeof r.blueprint_json === "string" ? JSON.parse(r.blueprint_json) : (r.blueprint_json ?? {});
      courseImporter.putJob({
        id: r.id,
        sourceFormat: r.source_format,
        sourceTitle: r.source_title,
        adaptedCourseId: r.adapted_course_id ?? null,
        targetGradeBand: r.target_grade_band,
        curriculumStandard: r.curriculum_standard,
        gamificationProfile: r.gamification_profile,
        vrmPresenterStyle: r.vrm_presenter_style ?? "mentor_vrm",
        modulesCount: Number(r.modules_count ?? 0),
        momentsGenerated: Number(r.moments_generated ?? 0),
        bossRaidsGenerated: Number(r.boss_raids_generated ?? 0),
        fsrsCardsGenerated: Number(r.fsrs_cards_generated ?? 0),
        adaptationReport: rep,
        blueprint: bp,
        status: r.status ?? "committed",
        createdAt: ms(r.created_at),
      });
    }
  }
  if (trainingCamp) {
    for (const r of (await q.query("select * from training_camp_sessions order by created_at")).rows) {
      trainingCamp.putSession({
        id: r.id,
        studentId: r.student_id,
        courseId: r.course_id,
        mode: r.mode,
        mechanicType: r.mechanic_type,
        scorePct: Number(r.score_pct ?? 0),
        dpsRating: Number(r.dps_rating ?? 0),
        avgResponseSec: Number(r.avg_response_sec ?? 4),
        comboMax: Number(r.combo_max ?? 0),
        questionsAnswered: Number(r.questions_answered ?? 0),
        xpAwarded: Number(r.xp_awarded ?? 0),
        buffGranted: r.buff_granted ?? null,
        createdAt: ms(r.created_at),
      });
    }
    for (const r of (await q.query("select * from student_combat_stances")).rows) {
      trainingCamp.putStance({
        studentId: r.student_id,
        activeStance: r.active_stance,
        bonusPct: Number(r.bonus_pct ?? 15),
        sparringStreak: Number(r.sparring_streak ?? 1),
        petXpEarned: Number(r.pet_xp_earned ?? 0),
        expiresAt: ms(r.expires_at),
        updatedAt: ms(r.updated_at),
      });
    }
    for (const r of (await q.query("select * from knowledge_duels order by created_at")).rows) {
      const qs = typeof r.questions_json === "string" ? JSON.parse(r.questions_json) : (r.questions_json ?? []);
      trainingCamp.putDuel({
        id: r.id,
        courseId: r.course_id,
        topicTitle: r.topic_title,
        duelType: r.duel_type,
        challengerId: r.challenger_id,
        challengerName: r.challenger_name,
        challengerSquad: r.challenger_squad ?? null,
        opponentId: r.opponent_id,
        opponentName: r.opponent_name,
        opponentSquad: r.opponent_squad ?? null,
        questions: Array.isArray(qs) ? qs : [],
        challengerScore: Number(r.challenger_score ?? 0),
        challengerTimeSec: Number(r.challenger_time_sec ?? 0),
        opponentScore: Number(r.opponent_score ?? 0),
        opponentTimeSec: Number(r.opponent_time_sec ?? 0),
        winnerSide: r.winner_side ?? null,
        status: r.status ?? "open",
        rewardTokens: Number(r.reward_tokens ?? 25),
        createdAt: ms(r.created_at),
        completedAt: r.completed_at != null ? ms(r.completed_at) : null,
      });
    }
  }
  if (campaignArchitect) {
    for (const r of (await q.query("select * from hero_path_campaigns order by updated_at desc")).rows) {
      const nodes = typeof r.nodes_json === "string" ? JSON.parse(r.nodes_json) : (r.nodes_json ?? []);
      const edges = typeof r.edges_json === "string" ? JSON.parse(r.edges_json) : (r.edges_json ?? []);
      campaignArchitect.putHeroPath({
        id: r.id,
        courseId: r.course_id ?? "global",
        title: r.title,
        subtitle: r.subtitle ?? "",
        themeStyle: r.theme_style ?? "high_fantasy",
        difficultyTier: r.difficulty_tier ?? "heroic",
        nodes: Array.isArray(nodes) ? nodes : [],
        edges: Array.isArray(edges) ? edges : [],
        totalXpReward: Number(r.total_xp_reward ?? 1500),
        updatedAt: ms(r.updated_at),
      });
    }
    for (const r of (await q.query("select * from custom_dungeon_blueprints order by updated_at desc")).rows) {
      const modifiers = typeof r.modifiers_json === "string" ? JSON.parse(r.modifiers_json) : (r.modifiers_json ?? []);
      const rooms = typeof r.rooms_json === "string" ? JSON.parse(r.rooms_json) : (r.rooms_json ?? []);
      campaignArchitect.putDungeon({
        id: r.id,
        courseId: r.course_id ?? "global",
        title: r.title,
        biomeStyle: r.biome_style ?? "ancient_crypt",
        floorsCount: Number(r.floors_count ?? 3),
        partySizeRecommended: Number(r.party_size_recommended ?? 4),
        modifiers: Array.isArray(modifiers) ? modifiers : [],
        rooms: Array.isArray(rooms) ? rooms : [],
        updatedAt: ms(r.updated_at),
      });
    }
    for (const r of (await q.query("select * from custom_arena_blueprints order by updated_at desc")).rows) {
      const mechs = typeof r.allowed_mechanics_json === "string" ? JSON.parse(r.allowed_mechanics_json) : (r.allowed_mechanics_json ?? []);
      campaignArchitect.putArena({
        id: r.id,
        title: r.title,
        arenaMode: r.arena_mode ?? "1v1_duel",
        environmentStyle: r.environment_style ?? "archimedes_colosseum",
        roundsCount: Number(r.rounds_count ?? 5),
        timePerQuestionSec: Number(r.time_per_question_sec ?? 20),
        hazardRule: r.hazard_rule ?? "none",
        allowedMechanics: Array.isArray(mechs) ? mechs : ["quiz", "matching"],
        allowStancesAndPotions: Boolean(Number(r.allow_stances_and_potions ?? 1)),
        prizePoolTokens: Number(r.prize_pool_tokens ?? 250),
        trophyTitle: r.trophy_title ?? "🏆 Чемпион Арены",
        updatedAt: ms(r.updated_at),
      });
    }
  }
  if (worldForge) {
    for (const r of (await q.query("select * from platform_narrative_themes order by updated_at desc")).rows) {
      const pal = typeof r.palette_json === "string" ? JSON.parse(r.palette_json) : (r.palette_json ?? {});
      const lex = typeof r.lexicon_json === "string" ? JSON.parse(r.lexicon_json) : (r.lexicon_json ?? {});
      worldForge.putTheme({
        id: r.id,
        title: r.title,
        subtitle: r.subtitle ?? "",
        isActive: Boolean(Number(r.is_active ?? 0)),
        palette: pal,
        lexicon: lex,
        narratorTone: r.narrator_tone ?? "",
        updatedAt: ms(r.updated_at),
      });
    }
    for (const r of (await q.query("select * from custom_monsters_bosses order by created_at")).rows) {
      const phases = typeof r.phases_json === "string" ? JSON.parse(r.phases_json) : (r.phases_json ?? []);
      const drops = typeof r.loot_table_json === "string" ? JSON.parse(r.loot_table_json) : (r.loot_table_json ?? []);
      worldForge.putMonster({
        id: r.id,
        courseId: r.course_id ?? "global",
        name: r.name,
        titleEpithet: r.title_epithet ?? "",
        entityRank: r.entity_rank ?? "chapter_boss",
        visualArchetype: r.visual_archetype ?? "dragon_wyrm",
        iconEmoji: r.icon_emoji ?? "🐉",
        auraColor: r.aura_color ?? "#f59e0b",
        scaleFactor: Number(r.scale_factor ?? 1.2),
        spawnCount: Number(r.spawn_count ?? 1),
        baseHp: Number(r.base_hp ?? 600),
        armorPct: Number(r.armor_pct ?? 20),
        turnTimerSec: Number(r.turn_timer_sec ?? 25),
        aggressionAi: r.aggression_ai ?? "balanced_tactician",
        phases: Array.isArray(phases) ? phases : [],
        battleCry: r.battle_cry ?? "",
        lootTable: Array.isArray(drops) ? drops : [],
        createdAt: ms(r.created_at),
      });
    }
    for (const r of (await q.query("select * from custom_loot_catalog order by created_at")).rows) {
      worldForge.putLoot({
        id: r.id,
        name: r.name,
        rarity: r.rarity ?? "rare",
        category: r.category ?? "weapon_artifact",
        iconEmoji: r.icon_emoji ?? "💎",
        statType: r.stat_type ?? "boss_dmg_pct",
        statValue: Number(r.stat_value ?? 15),
        loreDescription: r.lore_description ?? "",
        createdAt: ms(r.created_at),
      });
    }
  }
  if (battleCards) {
    for (const r of (await q.query("select * from battle_card_templates order by updated_at desc")).rows) {
      const definition = typeof r.definition_json === "string" ? JSON.parse(r.definition_json) : r.definition_json;
      battleCards.put({
        ...definition,
        id: r.id,
        scope: r.scope,
        courseId: r.course_id ?? null,
        title: r.title,
        createdByUserId: r.created_by_user_id,
        archived: Boolean(Number(r.archived ?? 0)),
        version: Number(r.version ?? 1),
        createdAt: Number(r.created_at),
        updatedAt: Number(r.updated_at),
      } as BattleCardTemplate);
    }
  }
  if (partnerMissions) {
    for (const r of (await q.query("select * from partner_missions order by updated_at desc")).rows) {
      const reqNodes = typeof r.required_skill_nodes_json === "string" ? JSON.parse(r.required_skill_nodes_json) : (r.required_skill_nodes_json ?? []);
      const recClasses = typeof r.recommended_classes_json === "string" ? JSON.parse(r.recommended_classes_json) : (r.recommended_classes_json ?? []);
      const gb = typeof r.guardian_boss_json === "string" ? JSON.parse(r.guardian_boss_json) : (r.guardian_boss_json ?? {});
      const rw = typeof r.rewards_json === "string" ? JSON.parse(r.rewards_json) : (r.rewards_json ?? {});
      partnerMissions.putMission({
        id: r.id,
        partnerName: r.partner_name,
        partnerOrgType: r.partner_org_type ?? "startup",
        regionTag: r.region_tag ?? "global",
        unchartedZoneName: r.uncharted_zone_name,
        title: r.title,
        briefSummary: r.brief_summary,
        deliverableSpec: r.deliverable_spec,
        minHeroLevel: Number(r.min_hero_level ?? 3),
        requiredSkillNodes: Array.isArray(reqNodes) ? reqNodes : [],
        recommendedClasses: Array.isArray(recClasses) ? recClasses : [],
        reputationStake: Number(r.reputation_stake ?? 15),
        durationHours: Number(r.duration_hours ?? 72),
        guardianBoss: gb,
        rewards: rw,
        workToPayMonths: Number(r.work_to_pay_months ?? 1),
        sponsorPoolId: r.sponsor_pool_id ?? null,
        updatedAt: ms(r.updated_at),
      });
    }
    for (const r of (await q.query("select * from partner_mission_attempts order by updated_at desc")).rows) {
      const rws = typeof r.rewards_granted_json === "string" ? JSON.parse(r.rewards_granted_json) : (r.rewards_granted_json ?? []);
      const badge = r.ed25519_badge_json ? (typeof r.ed25519_badge_json === "string" ? JSON.parse(r.ed25519_badge_json) : r.ed25519_badge_json) : null;
      partnerMissions.putAttempt({
        id: r.id,
        missionId: r.mission_id,
        userId: r.user_id,
        squadId: r.squad_id ?? null,
        guardianDefeated: Boolean(Number(r.guardian_defeated ?? 0)),
        guardianScore: Number(r.guardian_score ?? 0),
        hintsDisabledEnforced: Boolean(Number(r.hints_disabled_enforced ?? 1)),
        startedAt: r.started_at != null ? ms(r.started_at) : null,
        deadlineAt: r.deadline_at != null ? ms(r.deadline_at) : null,
        status: r.status ?? "locked",
        artifactUri: r.artifact_uri ?? null,
        processNotes: r.process_notes ?? null,
        oralDefenseText: r.oral_defense_text ?? null,
        rewardsGranted: Array.isArray(rws) ? rws : [],
        ed25519Badge: badge,
        submittedAt: r.submitted_at != null ? ms(r.submitted_at) : null,
        updatedAt: ms(r.updated_at),
      });
    }
    for (const r of (await q.query("select * from multiclass_profiles")).rows) {
      const cxp = typeof r.classes_xp_json === "string" ? JSON.parse(r.classes_xp_json) : (r.classes_xp_json ?? {});
      const hst = typeof r.hero_stats_json === "string" ? JSON.parse(r.hero_stats_json) : (r.hero_stats_json ?? {});
      const exh = typeof r.studio_exhibits_json === "string" ? JSON.parse(r.studio_exhibits_json) : (r.studio_exhibits_json ?? []);
      partnerMissions.putProfile({
        userId: r.user_id,
        displayName: r.display_name ?? "Герой Студии",
        primaryClass: r.primary_class ?? "code_mage",
        secondaryClass: r.secondary_class ?? null,
        classesXp: cxp,
        heroStats: hst,
        visualEvolutionRank: (Number(r.visual_evolution_rank ?? 1) as 1 | 2 | 3 | 4 | 5),
        visualTierTitle: r.visual_tier_title ?? "Rank 1",
        visualAuraStyle: r.visual_aura_style ?? "starter_ember",
        completedRealProjectsCount: Number(r.completed_real_projects_count ?? 0),
        reputationScore: Number(r.reputation_score ?? 100),
        workToPayMonthsEarned: Number(r.work_to_pay_months_earned ?? 0),
        studioRoomTheme: r.studio_room_theme ?? "cyber_loft",
        studioExhibits: Array.isArray(exh) ? exh : [],
        updatedAt: ms(r.updated_at),
      });
    }
  }
}

// ---------- write-through: mem mutation → SQL ----------
import type { SpaceStore } from "./spaces";
import type { CertStore, CourseCertificate } from "./cert";
import type { AiCallStore } from "./aispace";
import type { SchoolStore } from "./schools";
import type { ClassServerStore } from "./classerver";
import type { TutorStore } from "./tutor";
import type { HeroStore } from "./hero";
import type { QuestStore, CollectionStore, ReminderStore, MechanicsStore } from "./rpg";
import type { MessagingStore } from "./messaging";
import type { TeamQuestStore } from "./teamquests";
import type { QrCardStore } from "./qrcards";
import type { PrologueStore } from "./prologue";
import type { SquadStore } from "./squad";
import type { DungeonStore } from "./dungeons";
import type { BestiaryStore } from "./bestiary";
import type { BattleCardStore, BattleCardTemplate } from "./battle-cards";
import type { MistakeStore } from "./mistakes";
import type { GameMasterStore } from "./gamemaster";
import type { MerchantCampfireStore } from "./merchant-campfire";
import type { TrainingCampStore } from "./training-camp";
import type { CampaignArchitectStore } from "./campaign-architect";
import type { CourseImporterStore } from "./course-importer";
import type { WorldForgeStore } from "./world-forge";
import type { PartnerMissionsEconomyStore } from "./partner-missions";
import { parseKnowledgeLibrary, type KnowledgeLibrary, type KnowledgeStore } from "./knowledge";

export function wireWriteThrough(
  w: PgWriter, store: Store, courses: CourseStore, progress: ProgressStore, packages: PackageStore,
  gamify?: GamifyStore, projects?: ProjectStore, programs?: ProgramStore, gates?: GateStore,
  artifacts?: ArtifactStore, interests?: InterestStore, exams?: ExamStore,
  tracked?: TrackedStore, signals?: SignalStore, packs?: ReviewPackStore, runs?: RunStore, books?: BookStore, units?: UnitStore, cardStore?: CardStore, assemblies?: AssemblyStore, tests?: TestStore, notes?: NoteStore, spaces?: SpaceStore, certs?: CertStore, aiCalls?: AiCallStore, schools?: SchoolStore, classServer?: ClassServerStore, tutor?: TutorStore, heroes?: HeroStore,
  quests?: QuestStore, collection?: CollectionStore, reminders?: ReminderStore, mechanics?: MechanicsStore, messaging?: MessagingStore,
  teamQuests?: TeamQuestStore, qrCards?: QrCardStore, prologue?: PrologueStore, squad?: SquadStore,
  dungeons?: DungeonStore, bestiary?: BestiaryStore, mistakes?: MistakeStore, gameMaster?: GameMasterStore, merchantCampfire?: MerchantCampfireStore, _removedGradingPortal?: unknown, courseImporter?: CourseImporterStore, trainingCamp?: TrainingCampStore, campaignArchitect?: CampaignArchitectStore, worldForge?: WorldForgeStore, partnerMissions?: PartnerMissionsEconomyStore, battleCards?: BattleCardStore,
): void {
  const s = store as any, cs = courses as any, ps = progress as any, pk = packages as any;

  const putUser = s.putUser.bind(s), updateUser = s.updateUser.bind(s);
  s.putUser = (u: User) => {
    putUser(u);
    w.run(`insert into users (id, region_code, email, display_name, birth_year, locale, created_via, password_hash, status, accessibility, skin, created_at)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [u.id, u.regionCode, u.email, u.displayName, u.birthYear, u.locale, u.createdVia, u.passwordHash, u.status, u.accessibility ?? null, u.skin ?? null, iso(u.createdAt)]);
  };
  s.updateUser = (u: User) => {
    updateUser(u);
    w.run(`update users set display_name=$2, birth_year=$3, status=$4, password_hash=$5, accessibility=$6, skin=$7, updated_at=now() where id=$1`,
      [u.id, u.displayName, u.birthYear, u.status, u.passwordHash, u.accessibility ?? null, u.skin ?? null]);
  };
  const putRole = s.putRole.bind(s);
  s.putRole = (r: Role) => { putRole(r); w.run(`insert into roles (user_id, kind, scope) values ($1,$2,$3) on conflict (user_id, kind, (scope::text)) do nothing`, [r.userId, r.kind, JSON.stringify(r.scope)]); };
  const putConsent = s.putConsent.bind(s);
  s.putConsent = (c: Consent) => {
    putConsent(c);
    w.run(`insert into consents (id, subject_user_id, granted_by_user_id, kind, granted_at) values ($1,$2,$3,$4,$5)`,
      [c.id, c.subjectUserId, c.grantedByUserId, c.kind, iso(c.grantedAt)]);
  };
  const putSession = s.putSession.bind(s);
  s.putSession = (x: Session) => {
    putSession(x);
    w.run(`insert into sessions (id, user_id, token_hash, region_code, expires_at) values ($1,$2,$3,$4,$5) on conflict (id) do update set expires_at=$5`,
      [x.id, x.userId, x.tokenHash, x.regionCode, iso(x.expiresAt)]);
  };
  const deleteSession = s.deleteSession.bind(s);
  s.deleteSession = (tokenHash: string) => {
    deleteSession(tokenHash);
    w.run(`delete from sessions where token_hash=$1`, [tokenHash]);
  };
  const putIdentity = s.putIdentity.bind(s);
  s.putIdentity = (x: { provider: string; sub: string; userId: string }) => {
    putIdentity(x);
    w.run(`insert into identities (provider, sub, user_id) values ($1,$2,$3) on conflict (provider, sub) do nothing`, [x.provider, x.sub, x.userId]);
  };
  const putOidcNonce = s.putOidcNonce.bind(s), consumeOidcNonce = s.consumeOidcNonce.bind(s);
  s.putOidcNonce = (x: { nonce: string; provider: string; expiresAt: number; usedAt: number | null }) => {
    putOidcNonce(x);
    w.run(`insert into oidc_nonces (nonce, provider, expires_at) values ($1,$2,$3) on conflict (nonce) do nothing`, [x.nonce, x.provider, iso(x.expiresAt)]);
  };
  s.consumeOidcNonce = (nonce: string) => {
    consumeOidcNonce(nonce);
    w.run(`update oidc_nonces set used_at=now() where nonce=$1 and used_at is null`, [nonce]);
  };


  // REV-77#3: spaces / sessions / certificates / AI calls persist (were mem-only).
  if (spaces) {
    const sp = spaces as any;
    const putSpace = sp.putSpace.bind(sp);
    sp.putSpace = (x: any) => { putSpace(x); w.run(`insert into spaces (id, course_id, kind, title, config) values ($1,$2,$3,$4,$5) on conflict (id) do update set title=$4, config=$5`, [x.id, x.courseId, x.kind, x.title, JSON.stringify(x.config ?? {})]); };
    const putSpSession = sp.putSession.bind(sp);
    sp.putSession = (x: any) => { putSpSession(x); w.run(`insert into space_sessions (id, space_id, user_id, state, updated_at) values ($1,$2,$3,$4,$5) on conflict (id) do update set state=$4, updated_at=$5`, [x.id, x.spaceId, x.userId, JSON.stringify(x.state ?? {}), iso(x.updatedAt)]); };
  }
  if (certs) {
    const c = certs as CertStore, put = c.put.bind(c);
    (certs as any).put = (x: CourseCertificate) => { put(x); w.run(`insert into certificates (id, course_id, user_id, display_name, course_title, lessons_done, issued_at, signature, key_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict (course_id, user_id) do nothing`, [x.id, x.courseId, x.userId, x.displayName, x.courseTitle, x.lessonsDone, iso(x.issuedAt), x.signature, x.keyId]); };
  }
  if (aiCalls) {
    const a = aiCalls as any, add = a.add.bind(a);
    a.add = (x: any) => { add(x); w.run(`insert into ai_calls (id, space_id, course_id, user_id, acu, at) values ($1,$2,$3,$4,$5,$6)`, [x.id, x.spaceId, x.courseId, x.userId, x.acuCost ?? 1, iso(x.at)]); };
  }
  if (schools) {
    const s2 = schools as any;
    const pS = s2.putSchool.bind(s2), pG = s2.putClassGroup.bind(s2), pT = s2.putSchoolStudent.bind(s2), pC = s2.putParentalConsent.bind(s2), rC = s2.revokeParentalConsent.bind(s2), pGu = s2.putGuardian.bind(s2), pPo = s2.putChildPolicy.bind(s2);
    // V-11 homework write-through
    const hw = schools.homework as any, hA = hw.putAssignment.bind(hw), hR = hw.removeAssignment.bind(hw), hS = hw.putSubmission.bind(hw), hP = hw.purge.bind(hw);
    hw.putAssignment = (x: any) => { hA(x); w.run(`insert into hw_assignments (id,school_id,class_id,created_by_user_id,kind,title,course_id,lesson_id,cards,task_text,due_day,reward,created_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict (id) do nothing`,
      [x.id, x.schoolId, x.classId, x.createdByUserId, x.kind, x.title, x.courseId, x.lessonId, x.cards, x.text, x.dueAt, x.reward, iso(x.createdAt)]); };
    hw.removeAssignment = (id: string) => { hR(id); w.run(`delete from hw_assignments where id=$1`, [id]); };
    hw.putSubmission = (x: any) => { hS(x); w.run(`insert into hw_submissions (id,assignment_id,user_id,answer,status,flagged,teacher_comment,submitted_at,reviewed_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      on conflict (assignment_id,user_id) do update set answer=$4, status=$5, flagged=$6, teacher_comment=$7, submitted_at=$8, reviewed_at=$9`,
      [x.id, x.assignmentId, x.userId, x.text, x.status, x.flagged, x.teacherComment, iso(x.submittedAt), x.reviewedAt ? iso(x.reviewedAt) : null]); };
    hw.purge = (now: number) => { const n = hP(now); w.run(`delete from hw_submissions where submitted_at < now() - interval '365 days'`); return n; };
    s2.putSchool = (x: any) => { pS(x); w.run(`insert into schools (id,name,region,contract_flags,reminder_policy,programs,use_policy,created_at) values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (id) do update set contract_flags=$4, reminder_policy=$5, programs=$6, use_policy=$7`, [x.id, x.name, x.region, JSON.stringify(x.contractFlags ?? {}), x.reminderPolicy ? JSON.stringify(x.reminderPolicy) : null, x.programs ? JSON.stringify(x.programs) : null, x.usePolicy ? JSON.stringify(x.usePolicy) : null, iso(x.createdAt)]); };
    s2.putClassGroup = (x: any) => { pG(x); w.run(`insert into class_groups (id,school_id,name,teacher_ids,course_ids) values ($1,$2,$3,$4,$5) on conflict (id) do update set teacher_ids=$4,course_ids=$5`, [x.id, x.schoolId, x.name, JSON.stringify(x.teacherIds ?? []), JSON.stringify(x.courseIds ?? [])]); };
    s2.putSchoolStudent = (x: any) => { pT(x); w.run(`insert into school_students (user_id,school_id,class_id,age_band,first_login_code_hash,first_login_expires_at,program) values ($1,$2,$3,$4,$5,$6,$7) on conflict (user_id) do update set class_id=$3, first_login_code_hash=$5, first_login_expires_at=$6, program=$7`, [x.userId, x.schoolId, x.classId ?? "", x.ageBand, x.firstLoginCodeHash, x.firstLoginExpiresAt ? iso(x.firstLoginExpiresAt) : null, x.program ?? null]); };
    s2.putParentalConsent = (x: any) => { pC(x); w.run(`insert into parental_consents (id,student_id,kind,file_uri,granted_by_user_id,granted_at,revoked_at) values ($1,$2,$3,$4,$5,$6,$7)`, [x.id, x.studentId, x.kind, x.fileUri, x.grantedByUserId, iso(x.grantedAt), x.revokedAt ? iso(x.revokedAt) : null]); };
    s2.revokeParentalConsent = (id: string) => { rC(id); w.run(`update parental_consents set revoked_at=$2 where id=$1`, [id, iso(Date.now())]); };
    s2.putGuardian = (x: any) => { pGu(x); w.run(`insert into guardian_links (id,school_id,student_user_id,parent_user_id,invite_code_hash,invite_expires_at,status,created_at) values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (id) do update set parent_user_id=$4, invite_code_hash=$5, status=$7`, [x.id, x.schoolId, x.studentUserId, x.parentUserId, x.inviteCodeHash, x.inviteExpiresAt ? iso(x.inviteExpiresAt) : null, x.status, iso(x.createdAt)]); };
    s2.putChildPolicy = (x: any) => { pPo(x); w.run(`insert into child_policies (student_user_id,messaging,ai_tutor,avatars_social,quiet_from,quiet_to,screen_minutes,updated_at) values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (student_user_id) do update set messaging=$2, ai_tutor=$3, avatars_social=$4, quiet_from=$5, quiet_to=$6, screen_minutes=$7, updated_at=$8`, [x.studentUserId, x.messaging, x.aiTutor, x.avatarsSocial, x.quietFrom, x.quietTo, x.screenMinutes, iso(x.updatedAt)]); };
  }
  if (classServer) {
    const c2 = classServer as any;
    const pP = c2.putPairingCode.bind(c2), cP = c2.consumePairingCode.bind(c2), pD = c2.putDevice.bind(c2), pB = c2.putBundle.bind(c2), aE = c2.addSyncEvent.bind(c2);
    c2.putPairingCode = (x: any) => { pP(x); w.run(`insert into pairing_codes (code_hash,by_user_id,expires_at,used_at) values ($1,$2,$3,$4)`, [x.codeHash, x.byUserId, iso(x.expiresAt), x.usedAt ? iso(x.usedAt) : null]); };
    c2.consumePairingCode = (h: string) => { cP(h); w.run(`update pairing_codes set used_at=$2 where code_hash=$1`, [h, iso(Date.now())]); };
    c2.putDevice = (x: any) => { pD(x); w.run(`insert into devices (id,name,pubkey_fingerprint,token_hash,paired_at,last_seen_at) values ($1,$2,$3,$4,$5,$6) on conflict (id) do update set last_seen_at=$6`, [x.id, x.name, x.pubkeyFingerprint, x.tokenHash, iso(x.pairedAt), iso(x.lastSeenAt)]); };
    c2.putBundle = (x: any) => { pB(x); w.run(`insert into package_bundles (version,id,package_uri,manifest,key_id,signature,uploaded_by,uploaded_at) values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (version) do nothing`, [x.version, x.id, x.packageUri, JSON.stringify(x.manifest ?? {}), x.keyId, x.signature, x.uploadedBy, iso(x.uploadedAt)]); };
    c2.addSyncEvent = (x: any) => { aE(x); w.run(`insert into sync_events (id,student_id,course_id,lesson_id,kind,at,device_id,data) values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (id) do nothing`, [x.id, x.studentId, x.courseId, x.lessonId, x.kind, iso(x.at), x.deviceId, x.data == null ? null : JSON.stringify(x.data)]); };
  }
  if (tutor) {
    const t2 = tutor as any;
    const tA = t2.add.bind(t2);
    t2.add = (x: any) => { tA(x); w.run(`insert into tutor_log (id,student_id,course_id,question,lang,answer,source,ai_marked,flagged,flagged_reason,at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict (id) do update set answer=$6,source=$7,ai_marked=$8,flagged=$9`, [x.id, x.studentId, x.courseId, x.question, x.lang, x.answer, x.source, x.aiMarked, x.flagged, x.flaggedReason, iso(x.at)]); };
  }
  if (heroes) { // muse #83: hero survives class-server restart
    const h2 = heroes as any;
    const hP = h2.put.bind(h2);
    h2.put = (x: any) => { hP(x); w.run(`insert into heroes (user_id,look,chars,unlocked_items,updated_at) values ($1,$2,$3,$4,$5) on conflict (user_id) do update set look=$2,chars=$3,unlocked_items=$4,updated_at=$5`, [x.userId, JSON.stringify(x.look), JSON.stringify(x.chars), JSON.stringify(x.unlockedItems), iso(x.updatedAt)]); };
    const gs = heroes.gear as any, gG = gs.grant.bind(gs), gL = gs.putLoadout.bind(gs); // V-12 gear
    gs.grant = (o: any) => { const fresh = gG(o); if (fresh) w.run(`insert into hero_gear (user_id,item_id,reason_key,source,granted_at) values ($1,$2,$3,$4,$5) on conflict do nothing`, [o.userId, o.itemId, o.reasonKey, o.source, iso(o.grantedAt)]); return fresh; };
    gs.putLoadout = (l: any) => { gL(l); w.run(`insert into hero_loadout (user_id,slots,title,supports,updated_at) values ($1,$2,$3,$4,now()) on conflict (user_id) do update set slots=$2,title=$3,supports=$4,updated_at=now()`, [l.userId, JSON.stringify(l.slots), l.title, JSON.stringify(l.supports)]); };
    if (heroes.coop) {
      const cs2 = heroes.coop as any, pST = cs2.putSkillTree.bind(cs2), pSB = cs2.putBeacon.bind(cs2), pCG = cs2.putGoal.bind(cs2);
      cs2.putSkillTree = (x: any) => {
        pST(x);
        w.run(`insert into hero_skill_trees (user_id,region,role_id,unlocked_nodes,updated_at) values ($1,$2,$3,$4,$5) on conflict (user_id) do update set role_id=$3,unlocked_nodes=$4,updated_at=$5`,
          [x.userId, x.region, x.roleId, JSON.stringify(x.unlockedNodes ?? []), x.updatedAt]);
      };
      cs2.putBeacon = (x: any) => {
        pSB(x);
        w.run(`insert into squad_sos_beacons (id,region,school_id,class_id,team_id,requester_id,course_id,lesson_id,topic,status,helper_id,assist_card_code,assist_note,created_at,assisted_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) on conflict (id) do update set status=$10,helper_id=$11,assist_card_code=$12,assist_note=$13,assisted_at=$15`,
          [x.id, x.region, x.schoolId, x.classId, x.teamId ?? null, x.requesterId, x.courseId, x.lessonId ?? null, x.topic, x.status, x.helperId ?? null, x.assistCardCode ?? null, x.assistNote ?? null, x.createdAt, x.assistedAt ?? null]);
      };
      cs2.putGoal = (x: any) => {
        pCG(x);
        w.run(`insert into class_community_goals (id,region,school_id,class_id,title,target_xp,current_xp,reward_title,contributions,status,created_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict (id) do update set current_xp=$7,contributions=$9,status=$10`,
          [x.id, x.region, x.schoolId, x.classId, x.title, x.targetXp, x.currentXp, x.rewardTitle, JSON.stringify(x.contributions ?? {}), x.status, x.createdAt]);
      };
    }
  }
  // DEBT S-5..S-8: RPG stores write through to Postgres (mig 0039)
  if (quests) {
    const q2 = quests as any;
    const qP = q2.put.bind(q2);
    q2.put = (x: any) => { qP(x); w.run(`insert into lesson_quests (user_id,lesson_id,steps,done,xp,updated_at) values ($1,$2,$3,$4,$5,$6) on conflict (user_id,lesson_id) do update set steps=$3,done=$4,xp=$5,updated_at=$6`, [x.userId, x.lessonId, JSON.stringify(x.steps), JSON.stringify(x.done), x.xp, iso(Date.now())]); };
  }
  if (collection) {
    const c2 = collection as any;
    const cA = c2.add.bind(c2), cR = c2.replace.bind(c2);
    // persist what the store ADMITTED (signed / flagged), not the raw input
    const cols = `user_id,unit_id,id,course_id,title,rarity,mastery,stability,last_reviewed_at,art_svg,dropped_from,activation_level,failure_streak,resting_until,template_id,key_id,signature,issued_at,evidence_hash,evidence_log,evidence_base,integrity`;
    const vals = `$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22`;
    const params = (u: string, x: any) => [u, x.unitId, x.id, x.courseId, x.title, x.rarity, x.mastery, x.stability, x.lastReviewedAt ? iso(x.lastReviewedAt) : null, x.artSvg, x.droppedFrom, x.activationLevel ?? 1, x.failureStreak ?? 0, x.restingUntil ?? null, x.templateId ?? null,
      x.keyId ?? null, x.signature ?? null, x.issuedAt ?? null, x.evidenceHash ?? null, x.evidenceLog ? JSON.stringify(x.evidenceLog) : null, x.evidenceBase ?? null, x.integrity ? JSON.stringify(x.integrity) : null];
    c2.add = (u: string, x: any) => { cA(u, x); const st = collection.byUnit(u, x.unitId) ?? x; w.run(`insert into unit_cards (${cols}) values (${vals}) on conflict (user_id,unit_id) do nothing`, params(u, st)); };
    c2.addMany = (u: string, cards: any[]) => {
      const rows: any[][] = [];
      for (const card of cards) {
        if (collection.byUnit(u, card.unitId)) continue;
        cA(u, card);
        rows.push(params(u, collection.byUnit(u, card.unitId) ?? card));
      }
      for (let start = 0; start < rows.length; start += 500) {
        const chunk = rows.slice(start, start + 500);
        const placeholders = chunk.map((_, row) => `(${Array.from({ length: 22 }, (__, col) => `$${row * 22 + col + 1}`).join(",")})`).join(",");
        w.run(`insert into unit_cards (${cols}) values ${placeholders} on conflict (user_id,unit_id) do nothing`, chunk.flat());
      }
      return rows.length;
    };
    c2.replace = (u: string, x: any) => { cR(u, x); const st = collection.byUnit(u, x.unitId) ?? x; w.run(`insert into unit_cards (${cols}) values (${vals}) on conflict (user_id,unit_id) do update set title=$5,rarity=$6,mastery=$7,stability=$8,last_reviewed_at=$9,art_svg=$10,activation_level=$12,failure_streak=$13,resting_until=$14,template_id=$15,key_id=$16,signature=$17,issued_at=$18,evidence_hash=$19,evidence_log=$20,evidence_base=$21,integrity=$22`, params(u, st)); };
  }
  if (reminders) {
    const r2 = reminders as any;
    const rP = r2.put.bind(r2), rL = r2.logDelivery.bind(r2);
    r2.put = (x: any) => { rP(x); w.run(`insert into reminders (user_id,days,time_local,tz_offset_min,enabled,quiet_from,quiet_to) values ($1,$2,$3,$4,$5,$6,$7) on conflict (user_id) do update set days=$2,time_local=$3,tz_offset_min=$4,enabled=$5,quiet_from=$6,quiet_to=$7`, [x.userId, JSON.stringify(x.days), x.timeLocal, x.tzOffsetMin, x.enabled, x.quietFrom ?? null, x.quietTo ?? null]); };
    r2.logDelivery = (u: string, at: number) => { rL(u, at); w.run(`insert into reminder_deliveries (user_id,at) values ($1,$2)`, [u, iso(at)]); };
  }
  if (mechanics) {
    const m2 = mechanics as any;
    const mP = m2.put.bind(m2);
    m2.put = (u: string, x: any) => { mP(u, x); w.run(`insert into mechanics_runs (user_id,lesson_id,variant,results,finished_at_sec) values ($1,$2,$3,$4,$5) on conflict (user_id,lesson_id) do update set variant=$3,results=$4,finished_at_sec=$5`, [u, x.lessonId, x.variant, JSON.stringify(x.results), x.finishedAtSec]); };
  }
  if (prologue) { // IN-0
    const p2 = prologue as any;
    const pP = p2.putProfile.bind(p2), pS = p2.putSession.bind(p2);
    p2.putProfile = (x: any) => { pP(x); w.run(`insert into prologue_profiles (user_id,payload,updated_at) values ($1,$2,$3) on conflict (user_id) do update set payload=$2,updated_at=$3`, [x.userId, JSON.stringify(x), iso(x.updatedAt || Date.now())]); };
    p2.putSession = (x: any) => { pS(x); w.run(`insert into prologue_sessions (id,user_id,payload,finished_at,created_at) values ($1,$2,$3,$4,$5) on conflict (id) do update set payload=$3,finished_at=$4`, [x.id, x.userId, JSON.stringify(x), x.finishedAt ? iso(x.finishedAt) : null, iso(x.startedAt)]); };
  }

  const putCourse = cs.putCourse.bind(cs), updateCourse = cs.updateCourse.bind(cs);
  const courseSql = `insert into courses (id, owner_user_id, title, description, locale, curriculum_tags, region_code, status, created_at, presenter_preset, story_world, story_blurb) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`;
  const courseArgs = (c: Course) => [c.id, c.ownerUserId, c.title, c.description, c.locale, JSON.stringify((c as any).curriculumTags ?? {}), (c as any).regionCode, c.status, iso((c as any).createdAt), (c as any).presenterPreset ?? null, (c as any).storyWorld ?? null, (c as any).storyBlurb ?? null];
  cs.putCourse = (c: Course) => { putCourse(c); w.run(courseSql, courseArgs(c)); };
  cs.updateCourse = (c: Course) => {
    updateCourse(c);
    w.run(`update courses set title=$2, description=$3, status=$4, freshness_stamp=$5, changelog=$6, radar_budget_acu=$7, curriculum_tags=$8, presenter_preset=$9, story_world=$10, story_blurb=$11, updated_at=now() where id=$1`, [c.id, c.title, c.description, c.status, c.freshnessStamp ?? null, JSON.stringify(c.changelog ?? []), c.radarBudgetAcu ?? null, JSON.stringify((c as any).curriculumTags ?? {}), (c as any).presenterPreset ?? null, (c as any).storyWorld ?? null, (c as any).storyBlurb ?? null]);
    if (c.status === "published") {
      // lessons hang off a course version — make sure one exists (v1) before inserting them
      w.run(`insert into course_versions (course_id, version, package_uri) select $1, 1, $2
        where not exists (select 1 from course_versions where course_id=$1)`, [c.id, c.lessons[0]?.packageUri ?? ""]);
      for (const l of c.lessons)
        w.run(`insert into lessons (id, course_version_id, ordinal, title, duration_sec, package_uri, section_id, curriculum_tags, summary, gate_task, criteria)
          values ($1, (select id from course_versions where course_id=$2 order by version desc limit 1), $3,$4,$5,$6,$7,$8,$9,$10,$11)
          on conflict (id) do update set title=$4, duration_sec=$5, package_uri=$6, section_id=$7, curriculum_tags=$8, summary=$9, gate_task=$10, criteria=$11`,
          [l.id, c.id, l.ordinal, l.title, l.durationSec, l.packageUri, (l as any).sectionId ?? null, JSON.stringify(l.curriculumTags ?? {}), l.summary ?? null, l.gateTask ?? null, JSON.stringify(l.criteria ?? [])]);
    }
    for (const s of c.sections ?? [])
      w.run(`insert into course_sections (id, course_id, ordinal, title) values ($1,$2,$3,$4)
        on conflict (course_id, ordinal) do update set title=$4`, [s.id, c.id, s.ordinal, s.title]);
    // glossary: full replace per update (setGlossary rewrites the list)
    w.run(`delete from course_glossary where course_id=$1`, [c.id]);
    (c.glossary ?? []).forEach((g, i) =>
      w.run(`insert into course_glossary (course_id, term, definition, aliases, ordinal) values ($1,$2,$3,$4,$5)`,
        [c.id, g.term, g.definition, JSON.stringify(g.aliases ?? []), i]));
  };
  const putEnrollment = cs.putEnrollment.bind(cs);
  cs.putEnrollment = (e: Enrollment) => {
    putEnrollment(e);
    w.run(`insert into enrollments (user_id, course_id, region_code, enrolled_at, status) values ($1,$2,$3,$4,$5)`,
      [e.userId, e.courseId, e.regionCode, iso(e.enrolledAt), e.status]);
  };

  const put = ps.put.bind(ps), addBadge = ps.addBadge.bind(ps);
  ps.put = (p: Progress) => {
    put(p);
    w.run(`insert into progress (id, user_id, lesson_id, course_id, state, quiz_score, position_sec, updated_at)
      values ($1,$2,$3,$4,$5,$6,$7,$8)
      on conflict (user_id, lesson_id) do update set state=$5, quiz_score=$6, position_sec=$7, updated_at=$8`,
      [uuid(), p.userId, p.lessonId, p.courseId, p.state, p.quizScore ?? null, p.positionSec ?? 0, iso((p as any).updatedAt ?? Date.now())]);
  };
  const putMoment = ps.putMoment.bind(ps);
  ps.putMoment = (a: MomentAnswer) => {
    putMoment(a);
    w.run(`insert into moment_answers (user_id, lesson_id, moment_id, attempts, correct, done_at) values ($1,$2,$3,$4,$5,$6)
      on conflict (user_id, lesson_id, moment_id) do update set attempts=$4, correct=$5, done_at=$6`,
      [a.userId, a.lessonId, a.momentId, a.attempts, a.correct, a.doneAt ? iso(a.doneAt) : null]);
  };
  ps.addBadge = (b: Badge) => {
    addBadge(b);
    w.run(`insert into badges (id, user_id, kind, course_id, earned_at) values ($1,$2,$3,$4,$5)`,
      [b.id, b.userId, b.kind, b.courseId, iso(b.earnedAt)]);
  };

  // V-9d lesson videos
  const md = packages.media as any, mPut = md.put.bind(md), mRm = md.remove.bind(md);
  md.put = (x: any) => { mPut(x); w.run(`insert into lesson_media (lesson_id, course_id, file, mime, bytes, sha256, uploaded_by, uploaded_at, video_kind, external_url, embed_url, vrm_avatar, vrm_summary) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
    on conflict (lesson_id) do update set file=$3, mime=$4, bytes=$5, sha256=$6, uploaded_by=$7, uploaded_at=$8, video_kind=$9, external_url=$10, embed_url=$11, vrm_avatar=$12, vrm_summary=$13`,
    [x.lessonId, x.courseId, x.file, x.mime, x.bytes, x.sha256, x.uploadedBy, iso(x.uploadedAt), x.videoKind ?? null, x.externalUrl ?? null, x.embedUrl ?? null, x.vrmAvatar ? JSON.stringify(x.vrmAvatar) : null, x.vrmSummary ? JSON.stringify(x.vrmSummary) : null]); };
  md.remove = (l: string) => { const r = mRm(l); w.run(`delete from lesson_media where lesson_id=$1`, [l]); return r; };
  const pkPut = pk.put.bind(pk);
  pk.put = (x: StoredPackage) => {
    pkPut(x);
    const manifest = (x as any).manifest ?? {};
    w.run(`insert into lesson_packages (id, course_id, lesson_id, uploaded_by, uploaded_at, package_uri, manifest_sha256, signature, chapters, quiz, moments, manifest, key_id)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict (id) do nothing`,
      [x.id, x.courseId, x.lessonId, x.uploadedBy, iso(x.uploadedAt), x.packageUri,
        (x as any).manifestSha256 ?? createHash("sha256").update(JSON.stringify(manifest)).digest("hex"), x.signature,
        x.chapters ? JSON.stringify(x.chapters) : null, x.quiz ? JSON.stringify(x.quiz) : null,
        x.moments ? JSON.stringify(x.moments) : null, JSON.stringify(manifest), (x as any).keyId ?? null]);
  };

  // Gamify + Projects mutate raw collections via free functions — intercept with
  // observable proxies so appends/field writes emit SQL no matter who mutates.
  if (gamify) {
    const g = gamify as any;
    g.xpEvents = obsArray(gamify.xpEvents, (e) => {
      w.run(`insert into xp_events (id, user_id, kind, xp, at, ref) values ($1,$2,$3,$4,$5,$6)`,
        [e.id, e.userId, e.kind, e.xp, iso(e.at), e.ref ?? null]);
      return e;
    });
    const streakSql = `insert into streaks (user_id, current, best, freezes, last_active_at) values ($1,$2,$3,$4,$5)
      on conflict (user_id) do update set current=$2, best=$3, freezes=$4, last_active_at=$5`;
    const streakArgs = (s: Streak) => [s.userId, s.current, s.best, s.freezes, s.lastActiveDay || null];
    g.streaks = obsMap(gamify.streaks, (_k, s) => {
      w.run(streakSql, streakArgs(s));
      return obsObj(s, (x) => w.run(streakSql, streakArgs(x)));
    });
    g.items = obsArray(gamify.items, (x) => { // V-10/V-11 battle items
      w.run(`insert into battle_items (id, user_id, course_id, kind, source_id, granted_at, used_at) values ($1,$2,$3,$4,$5,$6,$7)`,
        [x.id, x.userId, x.courseId, x.kind, x.sourceId, iso(x.grantedAt), x.usedAt ? iso(x.usedAt) : null]);
      return obsObj(x, (y) => w.run(`update battle_items set used_at=$2 where id=$1`, [y.id, y.usedAt ? iso(y.usedAt) : null]));
    });
    g.quests = obsArray(gamify.quests, (x) => {
      w.run(`insert into quests (id, user_id, kind, goal, count, done_at) values ($1,$2,$3,$4,$5,$6)`,
        [x.id, x.userId, x.kind, x.goal, x.count, x.doneAt ? iso(x.doneAt) : null]);
      return obsObj(x, (q2) => w.run(`update quests set count=$2, done_at=$3 where id=$1`, [q2.id, q2.count, q2.doneAt ? iso(q2.doneAt) : null]));
    });
    g.cards = obsArray(gamify.cards, (rc) => {
      w.run(`insert into review_cards (id, user_id, course_id, lesson_id, fsrs) values ($1,$2,$3,$4,$5)`,
        [rc.id, rc.userId, rc.courseId, rc.lessonId, JSON.stringify(rc.card)]);
      return obsObj(rc, (c) => w.run(`update review_cards set fsrs=$2 where id=$1`, [c.id, JSON.stringify(c.card)]));
    });
  }
  if (projects) {
    const pj = projects as any;
    pj.projects = obsMap(projects.projects, (_k, p) => {
      w.run(`insert into projects (id, course_id, owner_id, title, brief, rubric, created_at) values ($1,$2,$3,$4,$5,$6,$7)`,
        [p.id, p.courseId, p.ownerUserId, p.title, p.brief, JSON.stringify(p.rubric), iso(p.createdAt)]);
      return p;
    });
    pj.submissions = obsArray(projects.submissions, (s) => {
      w.run(`insert into submissions (id, project_id, user_id, artifact_uri, note, submitted_at) values ($1,$2,$3,$4,$5,$6)`,
        [s.id, s.projectId, s.userId, s.artifactUri, s.note, iso(s.submittedAt)]);
      return s;
    });
    pj.reviews = obsArray(projects.reviews, (r) => {
      w.run(`insert into reviews (id, submission_id, reviewer_id, kind, scores, comment, reviewed_at) values ($1,$2,$3,$4,$5,$6,$7)`,
        [r.id, r.submissionId, r.reviewerId, r.kind, JSON.stringify(r.scores), r.comment, iso(r.reviewedAt)]);
      return r;
    });
  }
  if (programs) {
    const prg = programs as any;
    const persistProgram = (p: Program) => {
      w.run(`insert into programs (id, owner_user_id, title, description, locale, region_code, created_at)
        values ($1,$2,$3,$4,$5,$6,$7) on conflict (id) do update set title=$3, description=$4`,
        [p.id, p.ownerUserId, p.title, p.description, p.locale, p.regionCode, iso(p.createdAt)]);
      // levels/routes are small collections — replace wholesale on each update
      w.run(`delete from program_levels where program_id=$1`, [p.id]);
      for (const l of p.levels)
        w.run(`insert into program_levels (program_id, course_id, position, prerequisites, skill_tag) values ($1,$2,$3,$4,$5)`,
          [p.id, l.courseId, l.position, JSON.stringify(l.prerequisites ?? []), l.skillTag ?? null]);
      w.run(`delete from program_routes where program_id=$1`, [p.id]);
      for (const rt of p.routes)
        w.run(`insert into program_routes (id, program_id, title, level_course_ids, accent) values ($1,$2,$3,$4,$5)`,
          [rt.id, p.id, rt.title, JSON.stringify(rt.levelCourseIds ?? []), rt.accent ?? null]);
    };
    const putProgram = prg.putProgram.bind(prg), updateProgram = prg.updateProgram.bind(prg);
    prg.putProgram = (p: Program) => { putProgram(p); persistProgram(p); };
    prg.updateProgram = (p: Program) => { updateProgram(p); persistProgram(p); };
  }
  if (gates) {
    const gt = gates as any;
    const putGate = gt.putGate.bind(gt);
    gt.putGate = (g: Gate) => {
      putGate(g);
      w.run(`insert into gates (id, course_id, after_section_id, title, requires) values ($1,$2,$3,$4,$5)`, [g.id, g.courseId, g.afterSectionId, g.title, JSON.stringify(g.requires ?? {})]);
    };
    const putSubmission = gt.putSubmission.bind(gt), updateSubmission = gt.updateSubmission.bind(gt);
    gt.putSubmission = (s: GateSubmission) => {
      putSubmission(s);
      w.run(`insert into gate_submissions (id, gate_id, user_id, part_id, artifact_uri, status, note, artifact_ids, submitted_at, reviewed_at)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [s.id, s.gateId, s.userId, s.partId ?? null, s.artifactUri, s.status, s.note ?? null, JSON.stringify(s.artifactIds ?? []), iso(s.submittedAt), s.reviewedAt ? iso(s.reviewedAt) : null]);
    };
    gt.updateSubmission = (s: GateSubmission) => {
      updateSubmission(s);
      w.run(`update gate_submissions set status=$2, note=$3, reviewed_at=$4 where id=$1`,
        [s.id, s.status, s.note ?? null, s.reviewedAt ? iso(s.reviewedAt) : null]);
    };
  }
  if (interests) {
    const ist = interests as any;
    const putQuestions = ist.putQuestions.bind(ist);
    ist.putQuestions = (qs: { id: string; tag: string; prompt: string }[]) => {
      putQuestions(qs);
      w.run("delete from interest_questions");
      qs.forEach((qq, i) =>
        w.run(`insert into interest_questions (id, tag, prompt, ordinal) values ($1,$2,$3,$4)`, [qq.id, qq.tag, qq.prompt, i]));
    };
    const putProfile = ist.putProfile.bind(ist);
    ist.putProfile = (p: InterestProfile) => {
      putProfile(p);
      w.run(`insert into interest_profiles (user_id, program_id, tags, answered_at) values ($1,$2,$3,$4)
        on conflict (user_id, program_id) do update set tags=$3, answered_at=$4`,
        [p.userId, p.programId, JSON.stringify(p.tags), iso(p.answeredAt)]);
    };
  }
  if (exams) {
    const ex = exams as any;
    const putExam = ex.putExam.bind(ex);
    ex.putExam = (e: Exam) => {
      putExam(e);
      w.run(`insert into exams (id, course_id, owner_user_id, title, criteria, pass_score, created_at) values ($1,$2,$3,$4,$5,$6,$7)`,
        [e.id, e.courseId, e.ownerUserId, e.title, JSON.stringify(e.criteria), e.passScore, iso(e.createdAt)]);
    };
    const putAttempt = ex.putAttempt.bind(ex);
    ex.putAttempt = (a: ExamAttempt) => {
      putAttempt(a);
      w.run(`insert into exam_attempts (id, exam_id, user_id, scores, total, critical_failed, passed, graded_at)
        values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [a.id, a.examId, a.userId, JSON.stringify(a.scores), a.total, JSON.stringify(a.criticalFailed), a.passed, iso(a.gradedAt)]);
    };
  }

  if (artifacts) {
    const as = artifacts as any;
    const put = as.put.bind(as);
    as.put = (a: Artifact) => {
      put(a);
      w.run(`insert into artifacts (id, user_id, kind, uri, size_bytes, mime, uploaded_at) values ($1,$2,$3,$4,$5,$6,$7)`,
        [a.id, a.userId, a.kind, a.uri, a.sizeBytes, a.mime ?? null, iso(a.uploadedAt)]);
    };
  }
  if (tracked) {
    const ts = tracked as any;
    const put = ts.put.bind(ts);
    ts.put = (o: TrackedObject) => {
      put(o);
      w.run(`insert into tracked_objects (id, course_id, kind, name, version, enabled, created_at) values ($1,$2,$3,$4,$5,$6,$7)
        on conflict (id) do update set enabled=$6`,
        [o.id, o.courseId, o.kind, o.name, o.version ?? null, o.enabled, iso(o.createdAt)]);
      w.run(`delete from tracked_object_sources where tracked_object_id=$1`, [o.id]);
      for (const s of o.sources ?? [])
        w.run(`insert into tracked_object_sources (tracked_object_id, kind, url, cadence_days, trust) values ($1,$2,$3,$4,$5)`,
          [o.id, s.kind, s.url, s.cadenceDays ?? 30, s.trust ?? "secondary"]);
    };
  }
  if (signals) {
    const ss = signals as any;
    const put = ss.put.bind(ss);
    ss.put = (s: Signal) => {
      put(s);
      w.run(`insert into signals (id, course_id, object_id, type, summary, evidence, confidence, dedup_key, detected_at)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict (dedup_key) do update set evidence=$6, detected_at=$9`,
        [s.id, s.courseId, s.objectId, s.type, s.summary, JSON.stringify(s.evidence), s.confidence, s.dedupKey, iso(s.detectedAt)]);
    };
  }
  if (packs) {
    const rp = packs as any;
    const persist = (p: ReviewPack) => {
      w.run(`insert into review_packs (id, course_id, period, created_at) values ($1,$2,$3,$4)
        on conflict (id) do update set period=$3`, [p.id, p.courseId, p.period, iso(p.createdAt)]);
      w.run(`delete from review_items where pack_id=$1`, [p.id]);
      for (const i of p.items)
        w.run(`insert into review_items (id, pack_id, signal_id, targets, severity, patch, status) values ($1,$2,$3,$4,$5,$6,$7)`,
          [i.id, p.id, i.signalId, JSON.stringify(i.targets), i.severity, JSON.stringify(i.patch), i.status]);
    };
    const putPack = rp.putPack.bind(rp), updatePack = rp.updatePack.bind(rp);
    rp.putPack = (p: ReviewPack) => { putPack(p); persist(p); };
    rp.updatePack = (p: ReviewPack) => { updatePack(p); persist(p); };
  }
  if (runs) {
    const rs = runs as any;
    const putRun = rs.putRun.bind(rs);
    rs.putRun = (r: SweepRun) => {
      putRun(r);
      w.run(`insert into sweep_runs (id, course_id, period, checked, emitted, kept, acu_cost, at) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [r.id, r.courseId, r.period, r.checked, r.emitted, r.kept, r.acuCost, iso(r.at)]);
    };
  }
  if (books) {
    const bs = books as any;
    const putTopic = bs.putTopic.bind(bs);
    bs.putTopic = (t: BookTopic) => {
      putTopic(t);
      w.run(`insert into book_topics (id, owner_user_id, title, created_at) values ($1,$2,$3,$4) on conflict (id) do nothing`,
        [t.id, t.ownerUserId, t.title, iso(t.createdAt)]);
    };
    const bookSql = `insert into books (id, owner_user_id, topic_id, title, author, format, rights, status, created_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      on conflict (id) do update set status=$8, topic_id=$3`;
    const bookArgs = (b: Book) => [b.id, b.ownerUserId, b.topicId ?? null, b.title, b.author, b.format, b.rights, b.status, iso(b.createdAt)];
    const putBook = bs.putBook.bind(bs), updateBook = bs.updateBook.bind(bs);
    bs.putBook = (b: Book) => { putBook(b); w.run(bookSql, bookArgs(b)); };
    bs.updateBook = (b: Book) => { updateBook(b); w.run(bookSql, bookArgs(b)); };
    const putChapter = bs.putChapter.bind(bs);
    bs.putChapter = (c: BookChapter) => {
      putChapter(c);
      w.run(`insert into book_chapters (id, book_id, ordinal, title, content, locator) values ($1,$2,$3,$4,$5,$6)
        on conflict (id) do update set title=$4, content=$5, locator=$6`,
        [c.id, c.bookId, c.ordinal, c.title, c.content, c.locator ?? null]);
    };
    const putAuthorModel = bs.putAuthorModel.bind(bs);
    bs.putAuthorModel = (a: AuthorModel) => {
      putAuthorModel(a);
      w.run(`insert into author_models (owner_user_id, provider, endpoint, model, key_env, text_send_consent, consented_at, max_calls_per_run, max_chars_per_run, updated_at)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        on conflict (owner_user_id) do update set provider=$2, endpoint=$3, model=$4, key_env=$5, text_send_consent=$6, consented_at=$7, max_calls_per_run=$8, max_chars_per_run=$9, updated_at=$10`,
        [a.ownerUserId, a.provider, a.endpoint, a.model, a.keyEnv, a.textSendConsent,
         a.consentedAt ? iso(a.consentedAt) : null, a.maxCallsPerRun, a.maxCharsPerRun, iso(a.updatedAt)]);
    };
  }
  if (units) {
    const us = units as any;
    const unitSql = `insert into learning_units (id, book_id, owner_user_id, title, summary, objective, prerequisites, related, level, est_minutes, mistakes, examples, sources, provenance, status, created_at)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
      on conflict (id) do update set title=$4, summary=$5, objective=$6, prerequisites=$7, related=$8, level=$9, est_minutes=$10, mistakes=$11, examples=$12, sources=$13, provenance=$14, status=$15`;
    const unitArgs = (u: LearningUnit) => [u.id, u.bookId, u.ownerUserId, u.title, u.summary, u.objective,
      JSON.stringify(u.prerequisites), JSON.stringify(u.related), u.level, u.estMinutes,
      JSON.stringify(u.mistakes), JSON.stringify(u.examples), JSON.stringify(u.sources),
      u.provenance, u.status, iso(u.createdAt)];
    const putUnit = us.putUnit.bind(us), updateUnit = us.updateUnit.bind(us);
    us.putUnit = (u: LearningUnit) => { putUnit(u); w.run(unitSql, unitArgs(u)); };
    us.updateUnit = (u: LearningUnit) => { updateUnit(u); w.run(unitSql, unitArgs(u)); };
    const putGate = us.putGate.bind(us);
    us.putGate = (g: GateReport) => {
      putGate(g);
      w.run(`insert into gate_reports (id, book_id, chapter_id, verdict, ngram_score, per_unit, at) values ($1,$2,$3,$4,$5,$6,$7)`,
        [g.id, g.bookId, g.chapterId, g.verdict, g.ngramScore, JSON.stringify(g.perUnit), iso(g.at)]);
    };
    const putJob = us.putJob.bind(us);
    us.putJob = (j: PipelineJob) => {
      putJob(j);
      w.run(`insert into pipeline_jobs (id, book_id, chapter_id, stage, model, status, cost_acu, at) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [j.id, j.bookId, j.chapterId, j.stage, j.model, j.status, j.costAcu, iso(j.at)]);
    };
  }
  if (cardStore) {
    const cs = cardStore as any;
    const putCard = cs.putCard.bind(cs), clearBook = cs.clearBook.bind(cs), putReview = cs.putReview.bind(cs);
    cs.putCard = (c: BookCard) => {
      putCard(c);
      w.run(`insert into book_cards (id, book_id, unit_id, kind, front, back, options, source) values ($1,$2,$3,$4,$5,$6,$7,$8)
        on conflict (id) do update set front=$5, back=$6, options=$7, source=$8`,
        [c.id, c.bookId, c.unitId, c.kind, c.front, c.back, c.options ? JSON.stringify(c.options) : null, c.source ? JSON.stringify(c.source) : null]);
    };
    cs.clearBook = (b: string) => { clearBook(b); w.run(`delete from book_cards where book_id=$1`, [b]); };
    cs.putReview = (r: BookCardReview) => {
      putReview(r);
      w.run(`insert into book_card_reviews (id, card_id, user_id, fsrs) values ($1,$2,$3,$4)
        on conflict (card_id, user_id) do update set fsrs=$4`,
        [r.id, r.cardId, r.userId, JSON.stringify(r.card)]);
    };
  }
  if (assemblies) {
    const as_ = assemblies as any;
    const putA = as_.putAssembly.bind(as_);
    as_.putAssembly = (a: CourseAssembly) => {
      putA(a);
      w.run(`insert into course_assemblies (id, book_id, owner_user_id, title, modules, lessons, toc_similarity, status, created_at)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        on conflict (id) do update set title=$4, modules=$5, lessons=$6, toc_similarity=$7, status=$8`,
        [a.id, a.bookId, a.ownerUserId, a.title, JSON.stringify(a.modules), JSON.stringify(a.lessons),
         a.tocSimilarity, a.status, iso(a.createdAt)]);
    };
  }
  if (tests) {
    const ts_ = tests as any;
    const putT = ts_.putTest.bind(ts_);
    ts_.putTest = (t: UnitTest) => {
      putT(t);
      w.run(`insert into unit_tests (id, book_id, scope, scope_id, title, questions, pass_score) values ($1,$2,$3,$4,$5,$6,$7)
        on conflict (id) do update set title=$5, questions=$6, pass_score=$7`,
        [t.id, t.bookId, t.scope, t.scopeId, t.title, JSON.stringify(t.questions), t.passScore]);
    };
  }
  if (notes) {
    const ns = notes as any;
    const putN = ns.putNote.bind(ns);
    ns.putNote = (n: AuthorNote) => {
      putN(n);
      w.run(`insert into author_notes (id, target_type, target_id, text, by_user_id, at) values ($1,$2,$3,$4,$5,$6)`,
        [n.id, n.targetType, n.targetId, n.text, n.byUserId, iso(n.at)]);
    };
  }
  if (messaging) { // C-8 write-through: every mutation is an upsert
    const m2 = messaging as any;
    const pT = m2.putThread.bind(m2), pM = m2.putMember.bind(m2), pMs = m2.putMessage.bind(m2), pR = m2.putReport.bind(m2), pB = m2.putBlock.bind(m2), pD = m2.putDmRead.bind(m2), pA = m2.putModAction.bind(m2);
    m2.putThread = (x: any) => { pT(x); w.run(`insert into threads (id,kind,school_id,course_id,lesson_id,legal_hold,locked,created_at) values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (id) do update set legal_hold=$6, locked=$7`, [x.id, x.kind, x.schoolId, x.courseId ?? null, x.lessonId ?? null, x.legalHold, x.locked, iso(x.createdAt)]); };
    m2.putMember = (x: any) => { pM(x); w.run(`insert into thread_members (thread_id,user_id,role,muted) values ($1,$2,$3,$4) on conflict (thread_id,user_id) do update set muted=$4`, [x.threadId, x.userId, x.role, x.muted]); };
    m2.putMessage = (x: any) => { pMs(x); w.run(`insert into messages (id,thread_id,author_user_id,body,status,flags,deliver_after,created_at) values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (id) do update set status=$5, flags=$6, deliver_after=$7`, [x.id, x.threadId, x.authorUserId, x.body, x.status, JSON.stringify(x.flags ?? []), x.deliverAfter ? iso(x.deliverAfter) : null, iso(x.createdAt)]); };
    m2.putReport = (x: any) => { pR(x); w.run(`insert into reports (id,message_id,by_user_id,reason,status,created_at) values ($1,$2,$3,$4,$5,$6) on conflict (id) do update set status=$5`, [x.id, x.messageId, x.byUserId, x.reason, x.status, iso(x.createdAt)]); };
    m2.putBlock = (x: any) => { pB(x); w.run(`insert into blocks (student_user_id,teacher_user_id,report_id,created_at) values ($1,$2,$3,$4) on conflict (student_user_id,teacher_user_id) do nothing`, [x.studentUserId, x.teacherUserId, x.reportId, iso(x.createdAt)]); };
    m2.putDmRead = (x: any) => { pD(x); w.run(`insert into dm_read_log (id,thread_id,reader_user_id,at) values ($1,$2,$3,$4)`, [x.id, x.threadId, x.readerUserId, iso(x.at)]); };
    m2.putModAction = (x: any) => { pA(x); w.run(`insert into mod_actions (id,message_id,action,by_user_id,at) values ($1,$2,$3,$4,$5)`, [x.id, x.messageId, x.action, x.byUserId, iso(x.at)]); };
    // 🔴 retention purge: replicate the mem-side deletes into pg — the mem purge
    // already skips legalHold threads and block-anchored reports, so only ids it
    // actually removed reach the delete here (messaging.ts purge is the policy)
    const mPurge = m2.purge.bind(m2);
    m2.purge = (now: number) => {
      const before = new Set(m2.allThreads().flatMap((t: any) => m2.messagesOf(t.id)).map((x: any) => x.id));
      const n = mPurge(now);
      if (!n) return n;
      const gone = [...before].filter((id) => !m2.messageById(id));
      if (!gone.length) return n;
      w.run(`delete from blocks where report_id in (select id from reports where message_id = any($1))`, [gone]);
      w.run(`delete from reports where message_id = any($1)`, [gone]);
      w.run(`delete from messages where id = any($1)`, [gone]);
      return n;
    };
  }
  if (teamQuests) { // IN-2: teams partition the class; contributions are per-user rows (aggregated-only views)
    const tq = teamQuests as any;
    const pT = tq.putTeam.bind(tq), dT = tq.deleteTeam.bind(tq), pQ = tq.putQuest.bind(tq), cQ = tq.contribute.bind(tq);
    // putTeam reshuffles OTHER teams of the class in memory (one student =
    // one team), so the write-through must persist every team of the class,
    // not just the one passed in — otherwise a restart revives moved members.
    tq.putTeam = (x: any) => { pT(x); for (const t of tq.teamsOfClass(x.classId)) w.run(`insert into class_teams (id,school_id,class_id,name,member_user_ids,created_at) values ($1,$2,$3,$4,$5,$6) on conflict (id) do update set name=$4, member_user_ids=$5`, [t.id, t.schoolId, t.classId, t.name, JSON.stringify(t.memberUserIds ?? []), iso(t.createdAt)]); };
    tq.deleteTeam = (id: string) => { dT(id); w.run(`delete from class_teams where id=$1`, [id]); };
    tq.putQuest = (x: any) => { pQ(x); w.run(`insert into team_quests (id,school_id,class_id,title,metric,goal,created_by_user_id,created_at,done_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict (id) do update set done_at=$9`, [x.id, x.schoolId, x.classId, x.title, x.metric, x.goal, x.createdByUserId, iso(x.createdAt), x.doneAt ? iso(x.doneAt) : null]); };
    tq.contribute = (questId: string, userId: string, delta: number, at: number) => { const n = cQ(questId, userId, delta, at); w.run(`insert into team_quest_contributions (quest_id,user_id,count,updated_at) values ($1,$2,$3,$4) on conflict (quest_id,user_id) do update set count=$3, updated_at=$4`, [questId, userId, n, iso(at)]); return n; };
  }
  if (qrCards) { // IN-3: putCard/putSolve/setAttempts replicate; solves are idempotent (PK card+user)
    const qc = qrCards as any;
    const pC = qc.putCard.bind(qc), pS = qc.putSolve.bind(qc), pA = qc.setAttempts.bind(qc);
    qc.putCard = (x: any) => { pC(x); w.run(`insert into qr_cards (id,school_id,class_id,title,prompt,answer_mac,lesson_id,quest_id,created_by_user_id,created_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (id) do update set title=$4, prompt=$5`, [x.id, x.schoolId, x.classId, x.title, x.prompt, x.answerMac, x.lessonId, x.questId, x.createdByUserId, iso(x.createdAt)]); };
    qc.putSolve = (x: any) => { pS(x); w.run(`insert into qr_solves (card_id,user_id,solved_at) values ($1,$2,$3) on conflict (card_id,user_id) do nothing`, [x.cardId, x.userId, iso(x.solvedAt)]); };
    qc.setAttempts = (cardId: string, userId: string, n: number) => { pA(cardId, userId, n); w.run(`insert into qr_attempts (card_id,user_id,attempts) values ($1,$2,$3) on conflict (card_id,user_id) do update set attempts=$3`, [cardId, userId, n]); };
  }
  if (squad) { // IN-6: companion chat persists on the class server; hard 90-day retention on write
    const sq = squad as any;
    const pM = sq.putMsg.bind(sq);
    sq.putMsg = (x: any) => {
      pM(x);
      w.run(`insert into squad_messages (id,user_id,direction,companion_id,body,flags,created_at) values ($1,$2,$3,$4,$5,$6,$7)`,
        [x.id, x.userId, x.direction, x.companionId ?? null, x.body, JSON.stringify(x.flags ?? []), iso(x.createdAt)]);
      w.run(`delete from squad_messages where user_id=$1 and created_at < now() - interval '90 days'`, [x.userId]);
    };
    const pP = sq.purge.bind(sq); // claude #110: the periodic sweep must reach pg too
    sq.purge = (now: number) => { const n = pP(now); w.run(`delete from squad_messages where created_at < now() - interval '90 days'`);
      w.run(`delete from room_messages where created_at < now() - interval '90 days'`); return n; };
    const rm = squad.room as any, pR = rm.put.bind(rm); // V-6 room chat (upsert: the reported flag changes)
    rm.put = (x: any) => {
      pR(x);
      w.run(`insert into room_messages (id,class_id,team_id,lesson_id,author_user_id,companion_id,phrase_id,reported,created_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        on conflict (id) do update set reported=$8`,
        [x.id, x.classId, x.teamId, x.lessonId, x.authorUserId, x.companionId ?? null, x.phraseId, x.reported, iso(x.createdAt)]);
    };
  }
  if (dungeons) { // IN-8
    const dg = dungeons as any;
    const pD = dg.putDungeon.bind(dg);
    dg.putDungeon = (x: any) => {
      pD(x);
      w.run(`insert into dungeons (id,school_id,class_id,title,boss,created_by_user_id,created_at) values ($1,$2,$3,$4,$5,$6,$7) on conflict (id) do nothing`,
        [x.id, x.schoolId, x.classId, x.title, JSON.stringify(x.boss), x.createdByUserId, iso(x.createdAt)]);
      for (const r of x.rooms ?? [])
        w.run(`insert into dungeon_rooms (id,dungeon_id,ordinal,title,prompt,answer_mac) values ($1,$2,$3,$4,$5,$6) on conflict (id) do nothing`,
          [r.id, x.id, r.ordinal, r.title, r.prompt, r.answerMac]);
    };
    const pS = dg.putSolve.bind(dg);
    dg.putSolve = (x: any) => {
      pS(x);
      w.run(`insert into dungeon_solves (dungeon_id,room_id,user_id,at) values ($1,$2,$3,$4) on conflict do nothing`, [x.dungeonId, x.roomId, x.userId, iso(x.at)]);
    };
    const rs = dungeons.raids as any; // V-10 raids — explicit put* after every mutation (routes do that)
    const pR = rs.putRaid.bind(rs), pP = rs.putParty.bind(rs), pM = rs.putMember.bind(rs), pL = rs.addLog.bind(rs);
    rs.putRaid = (x: any) => { pR(x); w.run(`insert into raids (id,school_id,class_id,course_id,creature_id,boss_name,title,opens_at,closes_at,questions,created_by_user_id,created_at,battle_mode,crawler_level)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) on conflict (id) do update set opens_at=$8, closes_at=$9, battle_mode=$13, crawler_level=$14`,
      [x.id, x.schoolId, x.classId, x.courseId, x.creatureId, x.bossName, x.title, iso(x.opensAt), iso(x.closesAt), JSON.stringify(x.questions), x.createdByUserId, iso(x.createdAt), x.battleMode ?? 'fighting', x.crawlerLevel?JSON.stringify(x.crawlerLevel):null]); };
    rs.putParty = (x: any) => { pP(x); const { raidId, partyKey, hpMax, hp, wonAt, rewardedUserIds, ...state } = x;
      w.run(`insert into raid_parties (raid_id,party_key,hp_max,hp,won_at,rewarded,state) values ($1,$2,$3,$4,$5,$6,$7)
      on conflict (raid_id,party_key) do update set hp_max=$3, hp=$4, won_at=$5, rewarded=$6, state=$7`,
      [raidId, partyKey, hpMax, hp, wonAt ? iso(wonAt) : null, JSON.stringify(rewardedUserIds), JSON.stringify(state)]); };
    rs.putMember = (x: any) => { pM(x); const { raidId, userId, partyKey, ...state } = x; w.run(`insert into raid_members (raid_id,user_id,party_key,state) values ($1,$2,$3,$4)
      on conflict (raid_id,user_id) do update set party_key=$3, state=$4`, [raidId, userId, partyKey, JSON.stringify(state)]); };
    rs.addLog = (x: any) => { pL(x); w.run(`insert into raid_log (raid_id,party_key,at,kind,actor,target,detail) values ($1,$2,$3,$4,$5,$6,$7)`,
      [x.raidId, x.partyKey, iso(x.at), x.kind, x.actor, x.target, x.detail ?? null]); };
  }
  if (bestiary) { // IN-13 (muse #117 DEBT): cards + bindings persist to pg
    const bs = bestiary as any;
    const pC = bs.putCard.bind(bs);
    bs.putCard = (x: any) => {
      pC(x);
      w.run(`insert into bestiary_cards (id,course_id,creature_id,name,source,mechanics,attack,level,specialization,kind,image_note,created_by_user_id,created_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict (id) do update set name=$4, source=$5, mechanics=$6, attack=$7, level=$8, specialization=$9, kind=$10, image_note=$11`,
        [x.id, x.courseId, x.creatureId ?? null, x.name, x.source, x.mechanics, x.attack, x.level, x.specialization ?? null, x.kind, x.imageNote, x.createdByUserId, iso(x.createdAt)]);
    };
    const pB = bs.putBinding.bind(bs);
    bs.putBinding = (x: any) => {
      pB(x);
      w.run(`insert into bestiary_bindings (id,card_id,target_type,target_id,created_at) values ($1,$2,$3,$4,$5) on conflict (id) do nothing`,
        [x.id, x.cardId, x.targetType, x.targetId, iso(x.createdAt)]);
    };
  }
  if (mistakes) { // V-13: Mistake Forge write-through
    const ms_ = mistakes as any;
    const pM = ms_.put.bind(ms_);
    ms_.put = (x: any) => {
      pM(x);
      w.run(`insert into mistake_entries (id,region,user_id,course_id,lesson_id,source,prompt,options,chosen_index,correct_index,hint,explanation,miss_count,status,created_at,resolved_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) on conflict (id) do update set lesson_id=$5, source=$6, options=$8, chosen_index=$9, correct_index=$10, hint=$11, explanation=$12, miss_count=$13, status=$14, resolved_at=$16`,
        [x.id, x.region, x.userId, x.courseId, x.lessonId ?? null, x.source, x.prompt, JSON.stringify(x.options ?? []), x.chosenIndex, x.correctIndex, x.hint ?? "", x.explanation ?? "", x.missCount ?? 1, x.status, Number(x.createdAt), x.resolvedAt != null ? Number(x.resolvedAt) : null]);
    };
  }
  if (gameMaster) {
    const gm = gameMaster as any;
    const pE = gm.putLiveEvent.bind(gm);
    gm.putLiveEvent = (x: any) => {
      pE(x);
      w.run(`insert into class_live_events (id,region,class_id,event_kind,title,description,bonus_xp,active,created_at,expires_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (id) do update set active=$8, expires_at=$10`,
        [x.id, x.region, x.classId, x.eventKind, x.title, x.description, x.bonusXp, x.active, Number(x.createdAt), Number(x.expiresAt)]);
    };
    const pA = gm.putArenaSession.bind(gm);
    gm.putArenaSession = (x: any) => {
      pA(x);
      w.run(`insert into class_arena_sessions (id,region,class_id,course_id,boss_name,boss_max_hp,boss_hp,round_index,status,questions,answers,created_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) on conflict (id) do update set boss_hp=$7, round_index=$8, status=$9, questions=$10, answers=$11`,
        [x.id, x.region, x.classId, x.courseId, x.bossName, x.bossMaxHp, x.bossHp, x.roundIndex, x.status, JSON.stringify(x.questions ?? []), JSON.stringify(x.answers ?? {}), Number(x.createdAt)]);
    };
    const pT = gm.putTelemetryBucket.bind(gm);
    gm.putTelemetryBucket = (x: any) => {
      pT(x);
      w.run(`insert into lesson_telemetry_buckets (lesson_id,bucket_sec,pauses,rewinds,moment_fails,moment_passes) values ($1,$2,$3,$4,$5,$6) on conflict (lesson_id,bucket_sec) do update set pauses=$3, rewinds=$4, moment_fails=$5, moment_passes=$6`,
        [x.lessonId, x.bucketSec, x.pauses, x.rewinds, x.momentFails, x.momentPasses]);
    };
  }
  const mcWrite = merchantCampfire ?? heroes?.merchantCampfire;
  if (mcWrite) { // Proposal #7: Knowledge Merchant & Campfire Rest write-through
    const mc = mcWrite as any;
    const pD = mc.putDailyState.bind(mc);
    mc.putDailyState = (x: any) => {
      pD(x);
      w.run(
        `insert into merchant_daily_state (user_id,day_key,purchased_ids_json,haggled_ids_json,streak_freezes,xp_boost_charges,updated_at) values ($1,$2,$3,$4,$5,$6,$7) on conflict (user_id,day_key) do update set purchased_ids_json=$3, haggled_ids_json=$4, streak_freezes=$5, xp_boost_charges=$6, updated_at=$7`,
        [x.userId, x.dayKey, JSON.stringify(x.purchasedIds ?? []), JSON.stringify(x.haggledIds ?? []), Number(x.streakFreezes ?? 0), Number(x.xpBoostCharges ?? 0), Number(x.updatedAt)],
      );
    };
    const pR = mc.putRestState.bind(mc);
    mc.putRestState = (x: any) => {
      pR(x);
      w.run(
        `insert into campfire_rest_state (user_id,last_rest_day,well_rested_charges,mindful_breaks_count,spark_streak,last_mood,updated_at) values ($1,$2,$3,$4,$5,$6,$7) on conflict (user_id) do update set last_rest_day=$2, well_rested_charges=$3, mindful_breaks_count=$4, spark_streak=$5, last_mood=$6, updated_at=$7`,
        [x.userId, x.lastRestDay ?? null, Number(x.wellRestedCharges ?? 0), Number(x.mindfulBreaksCount ?? 0), Number(x.sparkStreak ?? 0), x.lastMood ?? null, Number(x.updatedAt)],
      );
    };
    const pS = mc.putStew.bind(mc);
    mc.putStew = (x: any) => {
      pS(x);
      w.run(
        `insert into squad_campfire_stew (squad_id,pot_coins,target_coins,contributors_json,buff_active,buff_kind,updated_at) values ($1,$2,$3,$4,$5,$6,$7) on conflict (squad_id) do update set pot_coins=$2, target_coins=$3, contributors_json=$4, buff_active=$5, buff_kind=$6, updated_at=$7`,
        [x.squadId, Number(x.potCoins ?? 0), Number(x.targetCoins ?? 45), JSON.stringify(x.contributors ?? []), x.buffActive ? 1 : 0, x.buffKind ?? "raid_shield_boost", Number(x.updatedAt)],
      );
    };
  }
  if (courseImporter) {
    const ci = courseImporter as any;
    const pJob = ci.putJob.bind(ci);
    ci.putJob = (x: any) => {
      pJob(x);
      w.run(
        `insert into course_import_jobs (id,source_format,source_title,adapted_course_id,target_grade_band,curriculum_standard,gamification_profile,vrm_presenter_style,modules_count,moments_generated,boss_raids_generated,fsrs_cards_generated,adaptation_report_json,blueprint_json,status,created_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) on conflict (id) do update set adapted_course_id=$4, modules_count=$9, moments_generated=$10, boss_raids_generated=$11, fsrs_cards_generated=$12, adaptation_report_json=$13, blueprint_json=$14, status=$15`,
        [
          x.id,
          x.sourceFormat,
          x.sourceTitle,
          x.adaptedCourseId ?? null,
          x.targetGradeBand,
          x.curriculumStandard,
          x.gamificationProfile,
          x.vrmPresenterStyle ?? "mentor_vrm",
          Number(x.modulesCount ?? 0),
          Number(x.momentsGenerated ?? 0),
          Number(x.bossRaidsGenerated ?? 0),
          Number(x.fsrsCardsGenerated ?? 0),
          JSON.stringify(x.adaptationReport ?? {}),
          JSON.stringify(x.blueprint ?? {}),
          x.status ?? "committed",
          Number(x.createdAt),
        ],
      );
    };
  }
  if (trainingCamp) {
    const tc = trainingCamp as any;
    const pSes = tc.putSession.bind(tc);
    tc.putSession = (x: any) => {
      pSes(x);
      w.run(
        `insert into training_camp_sessions (id,student_id,course_id,mode,mechanic_type,score_pct,dps_rating,avg_response_sec,combo_max,questions_answered,xp_awarded,buff_granted,created_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict (id) do update set score_pct=$6, dps_rating=$7, avg_response_sec=$8, combo_max=$9, questions_answered=$10, xp_awarded=$11, buff_granted=$12`,
        [
          x.id,
          x.studentId,
          x.courseId,
          x.mode,
          x.mechanicType,
          Number(x.scorePct ?? 0),
          Number(x.dpsRating ?? 0),
          Number(x.avgResponseSec ?? 4),
          Number(x.comboMax ?? 0),
          Number(x.questionsAnswered ?? 0),
          Number(x.xpAwarded ?? 0),
          x.buffGranted ?? null,
          Number(x.createdAt),
        ],
      );
    };
    const pStance = tc.putStance.bind(tc);
    tc.putStance = (x: any) => {
      pStance(x);
      w.run(
        `insert into student_combat_stances (student_id,active_stance,bonus_pct,sparring_streak,pet_xp_earned,expires_at,updated_at) values ($1,$2,$3,$4,$5,$6,$7) on conflict (student_id) do update set active_stance=$2, bonus_pct=$3, sparring_streak=$4, pet_xp_earned=$5, expires_at=$6, updated_at=$7`,
        [
          x.studentId,
          x.activeStance,
          Number(x.bonusPct ?? 15),
          Number(x.sparringStreak ?? 1),
          Number(x.petXpEarned ?? 0),
          Number(x.expiresAt),
          Number(x.updatedAt),
        ],
      );
    };
    const pDuel = tc.putDuel.bind(tc);
    tc.putDuel = (x: any) => {
      pDuel(x);
      w.run(
        `insert into knowledge_duels (id,course_id,topic_title,duel_type,challenger_id,challenger_name,challenger_squad,opponent_id,opponent_name,opponent_squad,questions_json,challenger_score,challenger_time_sec,opponent_score,opponent_time_sec,winner_side,status,reward_tokens,created_at,completed_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) on conflict (id) do update set opponent_id=$8, opponent_name=$9, opponent_squad=$10, challenger_score=$12, challenger_time_sec=$13, opponent_score=$14, opponent_time_sec=$15, winner_side=$16, status=$17, completed_at=$20`,
        [
          x.id,
          x.courseId,
          x.topicTitle,
          x.duelType,
          x.challengerId,
          x.challengerName,
          x.challengerSquad ?? null,
          x.opponentId,
          x.opponentName,
          x.opponentSquad ?? null,
          JSON.stringify(x.questions ?? []),
          Number(x.challengerScore ?? 0),
          Number(x.challengerTimeSec ?? 0),
          Number(x.opponentScore ?? 0),
          Number(x.opponentTimeSec ?? 0),
          x.winnerSide ?? null,
          x.status ?? "open",
          Number(x.rewardTokens ?? 25),
          Number(x.createdAt),
          x.completedAt != null ? Number(x.completedAt) : null,
        ],
      );
    };
  }
  if (campaignArchitect) {
    const ca = campaignArchitect as any;
    const pHp = ca.putHeroPath.bind(ca);
    ca.putHeroPath = (x: any) => {
      pHp(x);
      w.run(
        `insert into hero_path_campaigns (id,course_id,title,subtitle,theme_style,difficulty_tier,nodes_json,edges_json,total_xp_reward,updated_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (id) do update set course_id=$2, title=$3, subtitle=$4, theme_style=$5, difficulty_tier=$6, nodes_json=$7, edges_json=$8, total_xp_reward=$9, updated_at=$10`,
        [
          x.id,
          x.courseId ?? "global",
          x.title,
          x.subtitle ?? "",
          x.themeStyle ?? "high_fantasy",
          x.difficultyTier ?? "heroic",
          JSON.stringify(x.nodes ?? []),
          JSON.stringify(x.edges ?? []),
          Number(x.totalXpReward ?? 1500),
          Number(x.updatedAt),
        ],
      );
    };
    const pDg = ca.putDungeon.bind(ca);
    ca.putDungeon = (x: any) => {
      pDg(x);
      w.run(
        `insert into custom_dungeon_blueprints (id,course_id,title,biome_style,floors_count,party_size_recommended,modifiers_json,rooms_json,updated_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict (id) do update set course_id=$2, title=$3, biome_style=$4, floors_count=$5, party_size_recommended=$6, modifiers_json=$7, rooms_json=$8, updated_at=$9`,
        [
          x.id,
          x.courseId ?? "global",
          x.title,
          x.biomeStyle ?? "ancient_crypt",
          Number(x.floorsCount ?? 3),
          Number(x.partySizeRecommended ?? 4),
          JSON.stringify(x.modifiers ?? []),
          JSON.stringify(x.rooms ?? []),
          Number(x.updatedAt),
        ],
      );
    };
    const pAr = ca.putArena.bind(ca);
    ca.putArena = (x: any) => {
      pAr(x);
      w.run(
        `insert into custom_arena_blueprints (id,title,arena_mode,environment_style,rounds_count,time_per_question_sec,hazard_rule,allowed_mechanics_json,allow_stances_and_potions,prize_pool_tokens,trophy_title,updated_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) on conflict (id) do update set title=$2, arena_mode=$3, environment_style=$4, rounds_count=$5, time_per_question_sec=$6, hazard_rule=$7, allowed_mechanics_json=$8, allow_stances_and_potions=$9, prize_pool_tokens=$10, trophy_title=$11, updated_at=$12`,
        [
          x.id,
          x.title,
          x.arenaMode ?? "1v1_duel",
          x.environmentStyle ?? "archimedes_colosseum",
          Number(x.roundsCount ?? 5),
          Number(x.timePerQuestionSec ?? 20),
          x.hazardRule ?? "none",
          JSON.stringify(x.allowedMechanics ?? ["quiz", "matching"]),
          x.allowStancesAndPotions ? 1 : 0,
          Number(x.prizePoolTokens ?? 250),
          x.trophyTitle ?? "🏆 Чемпион Арены",
          Number(x.updatedAt),
        ],
      );
    };
  }
  if (battleCards) {
    const bc = battleCards as any;
    const put = bc.put.bind(bc);
    bc.put = (x: BattleCardTemplate) => {
      put(x);
      w.run(
        `insert into battle_card_templates (id,scope,course_id,title,created_by_user_id,archived,version,definition_json,created_at,updated_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (id) do update set scope=$2,course_id=$3,title=$4,archived=$6,version=$7,definition_json=$8,updated_at=$10`,
        [x.id, x.scope, x.courseId, x.title, x.createdByUserId, x.archived ? 1 : 0, x.version, JSON.stringify(x), x.createdAt, x.updatedAt],
      );
    };
  }
  if (partnerMissions) {
    const pm = partnerMissions as any;
    const pAtt = pm.putAttempt.bind(pm);
    pm.putAttempt = (x: any) => {
      pAtt(x);
      w.run(
        `insert into partner_mission_attempts (id,mission_id,user_id,squad_id,guardian_defeated,guardian_score,hints_disabled_enforced,started_at,deadline_at,status,artifact_uri,process_notes,oral_defense_text,rewards_granted_json,ed25519_badge_json,submitted_at,updated_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) on conflict (id) do update set guardian_defeated=$5, guardian_score=$6, started_at=$8, deadline_at=$9, status=$10, artifact_uri=$11, process_notes=$12, oral_defense_text=$13, rewards_granted_json=$14, ed25519_badge_json=$15, submitted_at=$16, updated_at=$17`,
        [
          x.id,
          x.missionId,
          x.userId,
          x.squadId ?? null,
          x.guardianDefeated ? 1 : 0,
          Number(x.guardianScore ?? 0),
          x.hintsDisabledEnforced ? 1 : 0,
          x.startedAt ?? null,
          x.deadlineAt ?? null,
          x.status ?? "locked",
          x.artifactUri ?? null,
          x.processNotes ?? null,
          x.oralDefenseText ?? null,
          JSON.stringify(x.rewardsGranted ?? []),
          x.ed25519Badge ? JSON.stringify(x.ed25519Badge) : null,
          x.submittedAt ?? null,
          Number(x.updatedAt),
        ],
      );
    };
    const pProf = pm.putProfile.bind(pm);
    pm.putProfile = (x: any) => {
      pProf(x);
      w.run(
        `insert into multiclass_profiles (user_id,display_name,primary_class,secondary_class,classes_xp_json,hero_stats_json,visual_evolution_rank,visual_tier_title,visual_aura_style,completed_real_projects_count,reputation_score,work_to_pay_months_earned,studio_room_theme,studio_exhibits_json,updated_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) on conflict (user_id) do update set display_name=$2, primary_class=$3, secondary_class=$4, classes_xp_json=$5, hero_stats_json=$6, visual_evolution_rank=$7, visual_tier_title=$8, visual_aura_style=$9, completed_real_projects_count=$10, reputation_score=$11, work_to_pay_months_earned=$12, studio_room_theme=$13, studio_exhibits_json=$14, updated_at=$15`,
        [
          x.userId,
          x.displayName ?? "Герой Студии",
          x.primaryClass ?? "code_mage",
          x.secondaryClass ?? null,
          JSON.stringify(x.classesXp ?? {}),
          JSON.stringify(x.heroStats ?? {}),
          Number(x.visualEvolutionRank ?? 1),
          x.visualTierTitle ?? "Rank 1",
          x.visualAuraStyle ?? "starter_ember",
          Number(x.completedRealProjectsCount ?? 0),
          Number(x.reputationScore ?? 100),
          Number(x.workToPayMonthsEarned ?? 0),
          x.studioRoomTheme ?? "cyber_loft",
          JSON.stringify(x.studioExhibits ?? []),
          Number(x.updatedAt),
        ],
      );
    };
    const pRel = pm.putRelay.bind(pm);
    pm.putRelay = (x: any) => {
      pRel(x);
      w.run(
        `insert into knowledge_relays (id,topic_id,topic_title,course_id,senior_user_id,senior_name,junior_user_id,junior_name,stage,stage_order,explanation_tip,mini_task_prompt,mini_task_expected_keywords_json,junior_solution,senior_review_note,dual_bonus_awarded,bonus_summary_json,updated_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) on conflict (id) do update set junior_user_id=$7, junior_name=$8, stage=$9, stage_order=$10, explanation_tip=$11, mini_task_prompt=$12, junior_solution=$14, senior_review_note=$15, dual_bonus_awarded=$16, bonus_summary_json=$17, updated_at=$18`,
        [
          x.id,
          x.topicId,
          x.topicTitle,
          x.courseId ?? "course-math-5",
          x.seniorUserId,
          x.seniorName,
          x.juniorUserId ?? null,
          x.juniorName ?? null,
          x.stage,
          Number(x.stageOrder ?? 1),
          x.explanationTip ?? null,
          x.miniTaskPrompt ?? null,
          JSON.stringify(x.miniTaskExpectedKeywords ?? []),
          x.juniorSolution ?? null,
          x.seniorReviewNote ?? null,
          x.dualBonusAwarded ? 1 : 0,
          x.bonusSummary ? JSON.stringify(x.bonusSummary) : null,
          Number(x.updatedAt),
        ],
      );
    };
    const pOrd = pm.putFreelanceOrder.bind(pm);
    pm.putFreelanceOrder = (x: any) => {
      pOrd(x);
      w.run(
        `insert into freelance_escrow_orders (id,title,client_name,client_org,student_user_id,student_name,supervisor_mentor_id,budget_usd,platform_fee_pct,platform_fee_usd,net_payout_usd,escrow_status,deliverable_uri,delivery_notes,work_to_pay_applied,created_at,updated_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) on conflict (id) do update set escrow_status=$12, deliverable_uri=$13, delivery_notes=$14, updated_at=$17`,
        [
          x.id,
          x.title,
          x.clientName,
          x.clientOrg,
          x.studentUserId,
          x.studentName,
          x.supervisorMentorId ?? null,
          Number(x.budgetUsd ?? 100),
          Number(x.platformFeePct ?? 10),
          Number(x.platformFeeUsd ?? 10),
          Number(x.netPayoutUsd ?? 90),
          x.escrowStatus ?? "created",
          x.deliverableUri ?? null,
          x.deliveryNotes ?? null,
          x.workToPayApplied ? 1 : 0,
          Number(x.createdAt),
          Number(x.updatedAt),
        ],
      );
    };
  }
}

// ---------- migrations ----------
/**
 * Apply each migration file exactly once, in name order, each in its own
 * transaction, recording it in `schema_migrations`. A restart applies nothing
 * new; a failed file rolls back and stops the boot (no half-applied schema).
 * `q` may be a pg Pool (has connect() → a dedicated client for the
 * transaction) or a single client / test double (plain queries).
 */
export async function migrate(q: Q, dir: string): Promise<string[]> {
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  await q.query(`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`);
  const done = new Set((await q.query(`select name from schema_migrations`)).rows.map((r: any) => r.name as string));
  const applied: string[] = [];
  const pool = q as Q & { connect?: () => Promise<Q & { release(): void }> };
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = readFileSync(join(dir, f), "utf8");
    const c = pool.connect ? await pool.connect() : null;
    const x: Q = c ?? q;
    try {
      await x.query("begin");
      await x.query(sql);
      await x.query(`insert into schema_migrations (name) values ($1)`, [f]);
      await x.query("commit");
    } catch (e) {
      await x.query("rollback").catch(() => {});
      throw new Error(`migration ${f} failed: ${(e as Error).message}`);
    } finally { c?.release(); }
    applied.push(f);
  }
  return applied;
}

// ---------- knowledge-card revocations (card-trust.ts) ----------
export async function hydrateCardTrust(q: Q, revocations: RevocationStore): Promise<void> {
  for (const r of (await q.query("select * from card_revocations")).rows)
    revocations.put({ cardId: r.card_id, revokedAt: Number(r.revoked_at), revokedBy: r.revoked_by, reason: r.reason });
}
export function wireCardTrust(w: PgWriter, revocations: RevocationStore): void {
  const put = revocations.put.bind(revocations);
  revocations.put = (r) => {
    const fresh = !revocations.get(r.cardId);
    put(r);
    if (fresh) w.run(`insert into card_revocations (card_id,revoked_at,revoked_by,reason) values ($1,$2,$3,$4) on conflict (card_id) do nothing`, [r.cardId, r.revokedAt, r.revokedBy, r.reason]);
  };
}

// ---------- ratings (ratings.ts) ----------
export async function hydrateRatings(q: Q, ratings: RatingsStore): Promise<void> {
  for (const r of (await q.query("select * from rating_assessments order by at")).rows)
    ratings.addAssessment({ userId: r.user_id, courseId: r.course_id, itemId: r.item_id, difficulty: Number(r.difficulty), correct: !!r.correct, responseMs: r.response_ms == null ? null : Number(r.response_ms), independent: !!r.independent, at: Number(r.at) });
  for (const r of (await q.query("select * from rating_missions order by at")).rows)
    ratings.addMission({ userId: r.user_id, courseId: r.course_id, missionId: r.mission_id, teamKey: r.team_key ?? null, quality: Number(r.quality), at: Number(r.at), source: r.source });
  for (const r of (await q.query("select * from talent_pool_optin")).rows) ratings.setTalentOptIn(r.user_id, true);
}
export function wireRatings(w: PgWriter, ratings: RatingsStore): void {
  const addA = ratings.addAssessment.bind(ratings), addM = ratings.addMission.bind(ratings), opt = ratings.setTalentOptIn.bind(ratings);
  ratings.addAssessment = (e) => { addA(e); w.run(`insert into rating_assessments (user_id,course_id,item_id,difficulty,correct,response_ms,independent,at) values ($1,$2,$3,$4,$5,$6,$7,$8)`, [e.userId, e.courseId, e.itemId, e.difficulty, e.correct, e.responseMs, e.independent, e.at]); };
  ratings.addMission = (r) => { addM(r); w.run(`insert into rating_missions (user_id,course_id,mission_id,team_key,quality,at,source) values ($1,$2,$3,$4,$5,$6,$7)`, [r.userId, r.courseId, r.missionId, r.teamKey, r.quality, r.at, r.source]); };
  ratings.setTalentOptIn = (u, b) => { opt(u, b); w.run(b ? `insert into talent_pool_optin (user_id,opted_in_at) values ($1,$2) on conflict (user_id) do nothing` : `delete from talent_pool_optin where user_id=$1`, b ? [u, Date.now()] : [u]); };
}

// ---------- skill cards (skill-cards.ts) ----------
const js = (v: unknown) => typeof v === "string" ? JSON.parse(v) : v;
export async function hydrateSkills(q: Q, skills: SkillStore): Promise<void> {
  for (const r of (await q.query("select * from skill_definitions")).rows) skills.putDef(js(r.definition));
  for (const r of (await q.query("select * from skill_cards")).rows)
    skills.putCard({ id: r.id, userId: r.user_id, skillDefId: r.skill_def_id, courseId: r.course_id, attestations: js(r.attestations), createdAt: Number(r.created_at) });
  for (const r of (await q.query("select * from personal_keys")).rows)
    skills.putKey({ keyId: r.key_id, userId: r.user_id, publicKey: r.public_key, label: r.label, status: r.status, registeredAt: Number(r.registered_at) });
}
export function wireSkills(w: PgWriter, skills: SkillStore): void {
  const pd = skills.putDef.bind(skills), pc = skills.putCard.bind(skills), pk = skills.putKey.bind(skills);
  skills.putDef = (d) => { pd(d); w.run(`insert into skill_definitions (id,course_id,definition,created_at) values ($1,$2,$3,$4) on conflict (id) do update set definition=$3`, [d.id, d.courseId, JSON.stringify(d), d.createdAt]); };
  skills.putCard = (c) => { pc(c); w.run(`insert into skill_cards (id,user_id,skill_def_id,course_id,attestations,created_at) values ($1,$2,$3,$4,$5,$6) on conflict (id) do update set attestations=$5`, [c.id, c.userId, c.skillDefId, c.courseId, JSON.stringify(c.attestations), c.createdAt]); };
  skills.putKey = (k) => { pk(k); w.run(`insert into personal_keys (key_id,user_id,public_key,label,status,registered_at) values ($1,$2,$3,$4,$5,$6) on conflict (key_id) do update set status=$5`, [k.keyId, k.userId, k.publicKey, k.label, k.status, k.registeredAt]); };
}

// ---------- mini-games (minigames.ts) ----------
export async function hydrateMiniGames(q: Q, mg: MiniGameStore): Promise<void> {
  for (const r of (await q.query("select * from spot_puzzles")).rows) mg.put(js(r.puzzle));
  for (const r of (await q.query("select * from spot_attempts")).rows) mg.putAttempt(js(r.attempt));
}
export function wireMiniGames(w: PgWriter, mg: MiniGameStore): void {
  const put = mg.put.bind(mg), pa = mg.putAttempt.bind(mg);
  mg.put = (p) => { put(p); w.run(`insert into spot_puzzles (id,course_id,puzzle,updated_at) values ($1,$2,$3,$4) on conflict (id) do update set puzzle=$3,updated_at=$4`, [p.id, p.courseId, JSON.stringify(p), p.updatedAt]); };
  mg.putAttempt = (a) => { pa(a); w.run(`insert into spot_attempts (puzzle_id,user_id,attempt) values ($1,$2,$3) on conflict (puzzle_id,user_id) do update set attempt=$3`, [a.puzzleId, a.userId, JSON.stringify(a)]); };
}

// ---------- internships (internships.ts) ----------
export async function hydrateInternships(q: Q, st: InternshipStore): Promise<void> {
  for (const r of (await q.query("select doc from internships")).rows) st.putInternship(js(r.doc));
  for (const r of (await q.query("select doc from internship_enrollments")).rows) st.putEnrollment(js(r.doc));
  for (const r of (await q.query("select doc from internship_submissions")).rows) st.putSubmission(js(r.doc));
  for (const r of (await q.query("select doc from internship_messages")).rows) st.putMessage(js(r.doc));
  for (const r of (await q.query("select doc from internship_reports")).rows) st.putReport(js(r.doc));
}
export function wireInternships(w: PgWriter, st: InternshipStore): void {
  const pi = st.putInternship.bind(st), pe = st.putEnrollment.bind(st), ps = st.putSubmission.bind(st), pm = st.putMessage.bind(st);
  const prp = st.putReport.bind(st);
  st.putReport = (r) => { prp(r); w.run(`insert into internship_reports (id,enrollment_id,doc) values ($1,$2,$3) on conflict (id) do update set doc=$3`, [r.id, r.enrollmentId, JSON.stringify(r)]); };
  st.putMessage = (m) => { pm(m); w.run(`insert into internship_messages (id,enrollment_id,doc) values ($1,$2,$3) on conflict (id) do update set doc=$3`, [m.id, m.enrollmentId, JSON.stringify(m)]); };
  st.putInternship = (i) => { pi(i); w.run(`insert into internships (id,owner_user_id,doc,updated_at) values ($1,$2,$3,$4) on conflict (id) do update set doc=$3,updated_at=$4`, [i.id, i.ownerUserId, JSON.stringify(i), i.updatedAt]); };
  st.putEnrollment = (e) => { pe(e); w.run(`insert into internship_enrollments (id,internship_id,user_id,doc) values ($1,$2,$3,$4) on conflict (id) do update set doc=$4`, [e.id, e.internshipId, e.userId, JSON.stringify(e)]); };
  st.putSubmission = (x) => { ps(x); w.run(`insert into internship_submissions (id,enrollment_id,doc) values ($1,$2,$3) on conflict (id) do update set doc=$3`, [x.id, x.enrollmentId, JSON.stringify(x)]); };
}

/** Presenter profiles survive a restart the same way internships do: one jsonb document per row. */
export async function hydratePresenters(q: Q, st: PresenterStore): Promise<void> {
  for (const r of (await q.query("select doc from presenter_profiles")).rows) st.put(js(r.doc));
  for (const r of (await q.query("select doc from course_presenters")).rows) st.putCourse(js(r.doc));
  for (const r of (await q.query("select doc from lesson_presenters")).rows) st.putLesson(js(r.doc));
}
export function wirePresenters(w: PgWriter, st: PresenterStore): void {
  const put = st.put.bind(st), putCourse = st.putCourse.bind(st), putLesson = st.putLesson.bind(st), remove = st.remove.bind(st);
  st.put = (p) => { put(p); w.run(`insert into presenter_profiles (id,owner_user_id,doc,updated_at) values ($1,$2,$3,$4) on conflict (id) do update set doc=$3,updated_at=$4`, [p.id, p.ownerUserId, JSON.stringify(p), iso(p.updatedAt)]); };
  st.putCourse = (link) => { putCourse(link); w.run(`insert into course_presenters (course_id,doc) values ($1,$2) on conflict (course_id) do update set doc=$2`, [link.courseId, JSON.stringify(link)]); };
  st.putLesson = (link) => { putLesson(link); w.run(`insert into lesson_presenters (lesson_id,doc) values ($1,$2) on conflict (lesson_id) do update set doc=$2`, [link.lessonId, JSON.stringify(link)]); };
  st.remove = (id) => { remove(id); w.run(`delete from presenter_profiles where id=$1`, [id]); };
}

/** Studio works and critiques survive a restart the same way presenters do: one jsonb document per row. */
export async function hydrateStudio(q: Q, st: StudioStore): Promise<void> {
  for (const r of (await q.query("select doc from studio_briefs")).rows) st.putBrief(js(r.doc));
  for (const r of (await q.query("select doc from studio_works")).rows) st.putWork(js(r.doc));
  for (const r of (await q.query("select doc from studio_critiques")).rows) st.putCritique(js(r.doc));
}
export function wireStudio(w: PgWriter, st: StudioStore): void {
  const putWork = st.putWork.bind(st), putCritique = st.putCritique.bind(st), putBrief = st.putBrief.bind(st);
  st.putBrief = (b) => { putBrief(b); w.run(`insert into studio_briefs (id,course_id,doc) values ($1,$2,$3) on conflict (id) do update set doc=$3`, [b.id, b.courseId, JSON.stringify(b)]); };
  st.putWork = (x) => { putWork(x); w.run(`insert into studio_works (id,course_id,user_id,doc) values ($1,$2,$3,$4) on conflict (id) do update set doc=$4`, [x.id, x.courseId, x.userId, JSON.stringify(x)]); };
  st.putCritique = (c) => { putCritique(c); w.run(`insert into studio_critiques (id,work_id,reviewer_id,doc) values ($1,$2,$3,$4) on conflict (id) do update set doc=$4`, [c.id, c.workId, c.reviewerId, JSON.stringify(c)]); };
}

/** Skill-map star progress: one jsonb document per learner and star. */
export async function hydrateCampStars(q: Q, st: TrainingCampStore): Promise<void> {
  for (const r of (await q.query("select doc from camp_star_boosts")).rows) st.putStarBoost(js(r.doc));
}
export function wireCampStars(w: PgWriter, st: TrainingCampStore): void {
  const put = st.putStarBoost.bind(st);
  st.putStarBoost = (b) => { put(b); w.run(`insert into camp_star_boosts (key,doc) values ($1,$2) on conflict (key) do update set doc=$2`, [b.key, JSON.stringify(b)]); };
}

/** Workbench records: one jsonb document per learner and instrument. Open rounds are short-lived and stay in memory. */
export async function hydrateWorkbench(q: Q, st: WorkbenchStore): Promise<void> {
  for (const r of (await q.query("select doc from workbench_records")).rows) st.putRecord(js(r.doc));
}
export function wireWorkbench(w: PgWriter, st: WorkbenchStore): void {
  const put = st.putRecord.bind(st);
  st.putRecord = (r) => { put(r); w.run(`insert into workbench_records (key,doc) values ($1,$2) on conflict (key) do update set doc=$2`, [r.key, JSON.stringify(r)]); };
}

/** Lesson pictures and clips: one jsonb document per lesson and file. */
export async function hydrateLessonAssets(q: Q, st: AssetStore): Promise<void> {
  for (const r of (await q.query("select doc from lesson_assets")).rows) st.put(js(r.doc));
}
export function wireLessonAssets(w: PgWriter, st: AssetStore): void {
  const put = st.put.bind(st);
  st.put = (a) => { put(a); w.run(`insert into lesson_assets (key,lesson_id,doc) values ($1,$2,$3) on conflict (key) do update set doc=$3`, [`${a.lessonId}|${a.id}`, a.lessonId, JSON.stringify(a)]); };
}

/** League: one table of jsonb documents, one kind for each entity. */
export async function hydrateLeague(q: Q, st: LeagueStore): Promise<void> {
  for (const r of (await q.query("select kind, doc from league_docs")).rows) {
    const d = js(r.doc);
    if (r.kind === "partner") st.putPartner(d); else if (r.kind === "opportunity") st.putOpportunity(d);
    else if (r.kind === "application") st.putApplication(d); else if (r.kind === "project") st.putProject(d);
    else if (r.kind === "person") st.putPerson(d); else if (r.kind === "resource") st.putResource(d); else if (r.kind === "request") st.putRequest(d);
    else if (r.kind === "event") st.putEvent(d); else if (r.kind === "signup") st.putSignup(d);
    else if (r.kind === "site_page") st.putSiteDocument(d); else if (r.kind === "site_image") st.putSiteImage(d);
    else if (r.kind === "join") st.putJoin(d); else if (r.kind === "wish") st.putWish(d); else if (r.kind === "ludogram") st.putLudogram(d);
  }
}
export function wireLeague(w: PgWriter, st: LeagueStore): void {
  const save = (kind: string, d: { id: string }) => w.run(`insert into league_docs (kind,id,doc) values ($1,$2,$3) on conflict (kind,id) do update set doc=$3`, [kind, d.id, JSON.stringify(d)]);
  const pd = st.putSiteDocument.bind(st), pi = st.putSiteImage.bind(st);
  st.putSiteDocument = (d) => { pd(d); save("site_page", d); };
  st.putSiteImage = (d) => { pi(d); save("site_image", d); };
  const pp = st.putPartner.bind(st), po = st.putOpportunity.bind(st), pa = st.putApplication.bind(st), pj = st.putProject.bind(st);
  st.putPartner = (x) => { pp(x); save("partner", x); };
  st.putOpportunity = (x) => { po(x); save("opportunity", x); };
  st.putApplication = (x) => { pa(x); save("application", x); };
  st.putProject = (x) => { pj(x); save("project", x); };
  const pn = st.putPerson.bind(st), pr = st.putResource.bind(st), pq = st.putRequest.bind(st);
  st.putPerson = (x) => { pn(x); save("person", x); };
  st.putResource = (x) => { pr(x); save("resource", x); };
  st.putRequest = (x) => { pq(x); save("request", x); };
  const pe = st.putEvent.bind(st), ps = st.putSignup.bind(st);
  st.putEvent = (x) => { pe(x); save("event", x); };
  st.putSignup = (x) => { ps(x); save("signup", x); };
  const pjn = st.putJoin.bind(st), pw = st.putWish.bind(st);
  st.putJoin = (x) => { pjn(x); save("join", x); };
  st.putWish = (x) => { pw(x); save("wish", x); };
  const pl = st.putLudogram.bind(st);
  st.putLudogram = (x) => { pl(x); save("ludogram", x); };
}

export async function hydrateKnowledge(q: Q, st: KnowledgeStore): Promise<boolean> {
  const result = await q.query("select * from knowledge_libraries order by updated_at desc limit 1");
  const row = result.rows[0];
  if (!row) return false;
  const parsed = parseKnowledgeLibrary(js(row.definition_json));
  if ("error" in parsed) throw new Error(`Invalid stored knowledge library: ${parsed.error}`);
  st.put(parsed.value);
  return true;
}

export function wireKnowledge(w: PgWriter, st: KnowledgeStore): void {
  const put = st.put.bind(st);
  st.put = (library: KnowledgeLibrary) => {
    put(library);
    w.run(`insert into knowledge_libraries (id,title,definition_json,updated_at) values ($1,$2,$3,$4) on conflict (id) do update set title=$2,definition_json=$3,updated_at=$4`,
      [library.id, library.title, JSON.stringify({ schema: "molva-knowledge-decks/v1", ...library }), Date.now()]);
  };
}
