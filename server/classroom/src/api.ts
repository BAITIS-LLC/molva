import { towerFloor, towerView, towerAction } from './raid-tower';
import { isBossBattleMode, DEFAULT_CRAWLER_LEVEL, crawlerMarker, CRAWLER_START, crawlerStep, crawlerCanFight } from '@saitory/lesson-format';
import { awardXp, bumpQuest, dueCards, levelForXp, memGamifyStore, ofUser, newReviewCard, review, streakOf, touchStreak, XP, type GamifyStore, type Quest } from "./gamify";
import { canViewPortfolio, createProject, memProjectStore, portfolio, reviewSubmission, submit, type ProjectStore } from "./projects";
/**
 * C-1 HTTP surface — zero-dependency node:http router.
 * Routes (all JSON):
 *   POST /auth/register   {region,email,displayName,password,birthYear,birthMonth?,locale?,roles?}
 *                         roles: only student self-assign; teacher→teacher_pending; school_admin rejected
 *   POST /auth/login      {region,email,password} -> {token,user}
 *   POST /auth/oidc       {region,provider:"google"|"apple",sub,email,displayName,birthYear?}
 *                         gated: requires env OIDC_STUB=1 (test/dev only), else 501
 *   GET  /auth/demo       -> {enabled,personas?} — demo mode flag + synthetic personas
 *   POST /auth/demo       {email} -> {token,user} — PASSWORDLESS, gated: requires env
 *                         DEMO_MODE=1 (demo presentation only, never on real data)
 *   GET  /me              Authorization: Bearer <token>
 * All responses use `publicUser` — passwordHash never leaves the server.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import {
  agentMay, hashPassword, issueSession, login, publicUser, registrationError, revokeSession,
  isUnder18, register, registerOidc, sessionForToken, userForToken, uuid,
} from "./auth";
import type { Region, Store, User } from "./store";
import { providerCfgFromEnv, verifyIdToken } from "./oidc";
import { syncClassEnrollments, checkClassCourses } from "./classcourses";
import { buildHeroMap } from "./heromap";
import { checkMediaSig, deleteMediaFile, ensureMediaFile, mediaDir, persistMediaFile, receiveVideo, serveMedia, signedMediaPath, type LessonMedia } from "./media";
import fs from "node:fs";
import nodePath from "node:path";
import { addLesson, createCourse, enroll, publishCourse, updateLesson, addSection, assignLessonToSection, setGlossary, setPresenterPreset, setCurriculumTags, setStoryWorld, type CourseStore } from "./courses";
import { STORYWORLDS, bannedStoryText } from "./storyworlds";
import { COURSE_CONTEXTS, contextById, checkContext } from "./contexts";
import { recognizeSpeech } from "./voice";
import { checkPolicy, memUseStore, useDayFor, type UseStore } from "./usepolicy";
import { equip, gearById, GEAR, grantEarned, isoWeek, titlesOf, visualsOf, wornPerks, type GearFacts } from "./gear";
import { checkAssignment, statusOf, HW_TEXT_MAX, type Assignment, type Facts, type HwSubmission } from "./homework";
import { grantItem } from "./items";
import { BESTIARY_CREATURES, UE_PILOT, canBind, checkCard, generateCreature, memBestiaryStore, type BestiaryStore, type CreatureBinding, type CreatureCard } from "./bestiary";
import {
  battleCardActivationFailure,
  memBattleCardStore,
  resolveBattleCardGrade,
  syncBattleCardsForScenario,
  validateBattleCard,
  type BattleCardStore,
  type BattleCardTemplate,
} from "./battle-cards";
import { CREATURE_ROSTER } from "./creatures";
import { PRESENTER_PRESETS } from "@saitory/lesson-format";
import { createProgram, attachLevel, addRoute, enrollInLevel, missingPrerequisites, memProgramStore, type ProgramStore } from "./programs";
import { addGate, submitGate, reviewGate, isLessonLocked, sectionLocked, memGateStore, type GateStore } from "./gates";
import { memArtifactStore, uploadArtifact, checkBundle, type ArtifactStore, type SubmissionBundle } from "./artifacts";
import { memInterestStore, scoreAnswers, recommendLevels, type InterestStore, type InterestAnswer } from "./interests";
import { createExam, gradeExam, memExamStore, type ExamStore, type ExamCriterion } from "./exam";
import { memTrackedStore, trackObject, setTrackedEnabled, extractRadar, type TrackedStore } from "./tracked";
import { memSignalStore, runRadarSweepBudgeted, memRunStore, type SignalStore, type RunStore } from "./signals";
import { monthlyReport, freshnessState } from "./upreport";
import { memBookStore, createTopic, uploadBook, addChapter, topicReady, type BookStore } from "./books";
import { memUnitStore, runChapter, runBook, syntheticDirtyReader, type UnitStore } from "./bookpipe";
import { resolveAgents, KEY_ENV_RE, type AuthorModel } from "./modelcfg";
import { memCardStore, generateCards, generateCardsAsync, reviewBookCard, dueBookCards, type CardStore } from "./bookcards";
import { memAssemblyStore, assembleCourse, type AssemblyStore } from "./bookcourse";
import { memTestStore, generateTests, gradeTest, type TestStore } from "./booktests";
import { memNoteStore, editUnit, approveUnit, reorderLessons, publishAssembly, publishCheck, type NoteStore } from "./bookauthor";
import { evalAssembly, evalGates, classMetrics } from "./evaluation";
import { mergeTopic, assembleTopic } from "./booktopic";
import { memReviewPackStore, buildReviewPack, resolveItem, applyPack, type ReviewPackStore } from "./reviewpacks";
import { feedBonusXp, petOf, stageFor } from "./pets";
import { awardEnrollment, dashboard, recordProgress, type ProgressStore } from "./progress";
import { cleanCaptions, cleanScreens, memPackageStore, publicPackage, teacherDashboard, verifyPackage, type PackageStore, type StoredPackage } from "./teacher";
import { answerMoment, isWellFormedMechanicAnswer, playManifest, publicMoments, publicQuiz, scoreQuiz, seekLimitSec, validateMoments, type LessonMoment } from "./player";
import { learnerReport } from "./report";
import { courseComplete, issueCertificate, issuerId, keyIdOf, memCertStore, trustedKeyById, trustedKeys, verifyCertificateTrusted, type CertStore } from "./cert";
import { aiTutorAllows, handleFamily, issueGuardianInvite, messagingAllows, quietForStudent } from "./family";
import { campContent, disciplineInfo, disciplineOfCourse, isDisciplineId, listDisciplines } from "./disciplines";
import { studioOverview } from "./studio-overview";
import { handleLeague, memLeagueStore, type LeagueCtx, type LeagueStore } from "./league";
import { handleLeagueCommunity } from "./league-community";
import { handleLeagueEvents, mayEditEvent } from "./league-events";
import { handleSiteContent, newSiteImage, readSiteImage, signedSiteImagePreview, signedSiteImageUpload, verifyUploadedSiteImage } from "./site-content";
import { apiBase, isSocialId, listSocial, publicOrigin, SocialFlows, stubPage } from "./social-auth";
import { assetFileName, checkAssetSig, MAX_ASSETS_PER_LESSON, memAssetStore, receiveAsset, signedAssetPath, type AssetStore, type LessonAsset } from "./lesson-assets";
import { handleStudio, memStudioStore, type StudioStore } from "./studio";
import { handleWorkbench, memWorkbenchStore, type WorkbenchStore } from "./workbench";
import { handlePresenters, memPresenterStore, type PresenterStore } from "./presenters";
import { courseRatings, difficultyForLevel, learnerView, memRatingsStore, sponsorView, teacherView as ratingsTeacherView, type RatingsStore } from "./ratings";
import { checkImageSig, checkRegions, click as spotClick, currentImageEditModel, decodeImage, fileFor, memMiniGameStore, newPuzzle, publicPuzzle, signedImagePath, type ImageMime, type MiniGameStore, type SpotPuzzle, type StoredImage } from "./minigames";
import { cardFor, MAX_ATTESTATIONS_PER_CARD, memSkillStore, newSkillDefinition, platformMeasurement, skillCardView, verifyAttestation, type SkillAttestation, type SkillDefinition, type SkillStore } from "./skill-cards";
import { featureUnlocks } from "./unlocks";
import { memRaidBus, raidPartyKey, serveRaidStream, streamCounter, type RaidBus } from "./raid-events";
import { AI_ANSWER_MAX, AI_ASKS_PER_DAY, AI_DRAFTS_PER_DAY, AI_LOG_KEEP, AI_QUESTION_MAX, askAssistant, contextFor, draftReview, internAiProvider, nudgesFor, takeQuota } from "./internship-ai";
import { FAMILY_MIME, checkFile, cleanFileName, downloadHeaders, receiveFile, storedName, FILES_MAX_PER_INTERN_BYTES, type FileFamily } from "./internship-files";
import {
  LIMITS as LUDO_LIMITS, PREVIEW_HEADERS as LUDO_PREVIEW_HEADERS, addRevision as addLudoRevision, checkPreview as checkLudoPreview, handleLudograms,
  draftProblems, mayReadDraft, packageFiles as ludoPackage, preflight as ludoPreflight, previewFile as ludoPreviewFile, previewPath as ludoPreviewPath,
} from "./ludograms";
import { fileSource, readZipEntries, writeZip } from "./zipfile";
import { GAME_HEADERS, GAME_LIMITS, buildView, checkGameBuild, checkPlay, gameFile, playPath } from "./gamebuilds";
import type { ZipEntry } from "./zipfile";
/** parsed central directories of preview archives, by content hash */
const ludoZipCache = new Map<string, ZipEntry[]>();
const gameZipCache = new Map<string, ZipEntry[]>();
import { buildSnapshot, canSubmitReport, cleanSections, formById, formsMeta, missingRequired, newReport, reportHash, signReport, verifyReport } from "./internship-reports";
import { buildInternship, chatAllowed, defenseState, postInternMessage, visibleMessages, eligibility, isCurator, memInternshipStore, newId as internshipId, progressOf, reviewWork, submitWork, type Enrollment, type Internship, type InternshipStore } from "./internships";
import { answerQuestion, cooldownLeftMs, EXAM_KINDS, finishSession, forfeitOpenExam, memQuizStore, publicQuestions, QUIZ_KINDS, startSession as startQuiz, type QuizItem, type QuizKind, type QuizSession, type QuizStats, type QuizStore } from "./quiz";
import { materializeKnowledgeCards, memKnowledgeStore, type KnowledgeStore } from "./knowledge";

/** Remove answer keys anywhere in a response a learner can read before answering. */
const ANSWER_KEYS = new Set(["correctIndex", "correct", "explanationRu"]);
export function withoutAnswerKeys<T>(v: T): T {
  if (Array.isArray(v)) return v.map(withoutAnswerKeys) as T;
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) if (!ANSWER_KEYS.has(k)) o[k] = withoutAnswerKeys(x);
    return o as T;
  }
  return v;
}
import { companionCards, itemCards } from "./deck";
import { buildAlbum, memSecretSessions, secretMomentOf, secretUnitId, SECRET_VISIBLE_SEC, type SecretSessions } from "./albums";
import { cardUseFailure, memRevocationStore, presentCard, REVOKE_REASON_MAX, verifyPresentation, type RevocationStore } from "./card-trust";
import { log, countRequest, prometheus, memAuditStore, type AuditStore } from "./obs";
import { createSpace, memSpaceStore, mentorHints, scriptDoctor, type SpaceKind, type SpaceStore } from "./spaces";
import { aiSpaceCall, aiSpaceCallAsync, memAiCallStore, selfConsent, type AiCallStore } from "./aispace";
import {
  checkBaseConsent, isSchoolStaff, memSchoolStore, newFirstLoginCode, codeHash, FIRST_LOGIN_TTL_MS,
  type ClassGroup, type ParentalConsent, type ParentalConsentKind, type SchoolStore,
  hasActiveConsent,
} from "./schools";
import {
  memClassServerStore, newPairingCode, outboundManifest, serverIdentity, signChallenge, signResponse, tokHash, versionCmp, PAIRING_TTL_MS, PAIRING_MAX_ATTEMPTS, PAIRING_LOCK_MS, SYNC_EVENT_KINDS,
  type ClassServerStore, type ServerIdentity, type SyncEvent,
} from "./classerver";
import { memTutorStore, answerFromUnits, answerFromUnitsAsync, TUTOR_LANGS, type TutorLang, type TutorStore, type TutorUnit } from "./tutor";
import { memHeroStore, applyLook, applyAction, charsFromProgress, heroPath, unlockByProgress, HERO_PRESETS, HERO_ITEMS, VRM_EXPRESSIONS, type HeroStore } from "./hero";
import { memQuestStore, advanceQuest, memCollectionStore, unitCardDrop, trophyCard, rarityOf, dropKnowledgeCard, reviewUnitCard, activateCard, wakeCard, effectPower, hasRider, questionTypeForLevel, signUnitCard, verifyUnitCard, buildVerifiableCardCredential, memReminderStore, setReminder, memMechanicsStore, startRun, applyInput, mechStats, mechanicsVariant, renderReminder, reminderAllowed, readability, buildGlossary, simplifyRich, type SchoolReminderPolicy, type LessonMark, type QuestStore, type CollectionStore, type ReminderStore, type MechanicsStore } from "./rpg";
import { buildCardContent, cardQuestion, verifyChoice, verifyAnswer, type CardContent, type CardQuestion } from "./card-questions";
import { memMessagingStore, dmGate, confirmedTeacher, confirmedAdmin, postMessage, materializeQuiet, prefilter, queueFor, statusFor, DEFAULT_QUIET, inQuiet, type MessagingStore, type Thread } from "./messaging";
import { memTeamQuestStore, isTeamQuestMetric, teamTotal, type ClassTeam, type TeamQuest, type TeamQuestStore } from "./teamquests";
import { memQrCardStore, encodeQrCard, decodeQrCard, qrAnswerMac, verifyQrAnswer, QR_SOLVE_ATTEMPTS, type QrCard, type QrCardStore } from "./qrcards";
import {
  memPrologueStore, startPrologue, nextTask, answerTask, finishPrologue, applyPlacement, updateProfile,
  coursesForStudent, subjectsForStudent, teacherView, prologueStats, publicTask,
  PROLOGUE_BANK, PER_SUBJECT, TOPIC_CHOICES, PLAY_STYLES,
  type PrologueStore, type PlacementResult,
} from "./prologue";
import { BOARDS, boardLabel, isBoard, programPath, programSections, cleanCurriculumTags } from "./boards";
import { COMPANION_LINES, ROOM_RETENTION_MS, isPhrase, isRoomRef, Presence, QUICK_PHRASES, REACTIONS, RoomRate, type RoomMessage } from "./room";
import { AI_COMPANIONS, companionById, companionReply, dangerReply, memSquadStore, replyIsSafe, squadNudge, squadNudgeText, SQUAD_RETENTION_MS, type SquadMessage, type SquadStore } from "./squad";
import { buildStudy, checkStudy, publicStudy, studyAvailable, studyGate, STUDY_DAMAGE, STUDY_TTL_MS, type StudySources } from "./raid-study";
import { applyAnswer, openZone, bossAttackDue, bossTarget, buildDeck, cardDamageForLevel, makeZones, planRaidTrophies, recordContribution, ZONE_DAMAGE_MULTIPLIER, type PersonalTrophyKind, hpFor, isCurriculumSequenceCombo, isOpen, isRaidRole, makeRaid, MAX_STAMINA, newMember, phaseOf, pickQuestion, playAndDraw, regroupDeck, refill, resolveCurriculumCombo, wrongOptionToHide, type Raid, type RaidMember, type RaidParty } from "./raid";
import {
  addTeamCohesion, battleActionForRole, cardEffectForAction, compatibilityOf,
  expireOwnerRescues, pendingRescueForActor, pendingRescueForOwner, resolveOwnerRescue, resolveReserveAnswer,
  roleCompatibilityFailure, syncTeamCardReserve, MAX_TEAM_COHESION, OWNER_RESCUE_WINDOW_MS, RESERVE_DRAW_COST,
} from "./team-cards";
import { defaultTeamHero, validateTeamHero, TEAM_HERO_GEAR_OPTIONS } from "./team-hero";
import { isItemKind, itemsOf, useItem } from "./items";
import { createHash, createPublicKey, randomInt } from "node:crypto";
import { gzipSync } from "node:zlib";
import { checkCreatureText } from "./bestiary";
import { DUNGEON_CREATURES, dungeonProgress, makeDungeon, memDungeonStore, verifyRoomAnswer, type Dungeon, type DungeonStore } from "./dungeons";
import { memMistakeStore, publicMistake, type MistakeEntry, type MistakeSource, type MistakeStatus, type MistakeStore } from "./mistakes";
import type { LearningUnit } from "./bookpipe";
import {
  ASSIST_CARDS, COOP_ROLES, SKILL_NODES, SOS_ASSIST_XP, SOS_HEALER_BONUS_XP, SOS_TOPICS, raidPerks, type RaidPerks,
  assistCardByCode, availableSkillPoints, contributeClassGoal, ensureClassCommunityGoal,
  isSosTopic, switchHeroRole, totalSkillPoints, unlockSkillNode, type SquadSosBeacon,
} from "./coop-social";
import {
  memGameMasterStore, LIVE_EVENT_PRESETS, spinClassLiveEvent,
  startClassArena, formatArenaState, answerClassArena, advanceClassArena,
  gamifyLessonOneClick, computeLessonHeatmap,
  type GameMasterStore, type TelemetryEventKind,
} from "./gamemaster";
import {
  MERCHANT_CATALOG,
  type MerchantCampfireStore,
  consumeXpBoost,
} from "./merchant-campfire";
import {
  generateVrmFromVideo,
  normalizeVrmAvatar,
  parseVideoSource,
  type VrmAvatarConfig,
} from "./vrm-video";
import {
  buildAssistantContext,
  createDifyConfigStore,
  replyAssistantChat,
  replyAssistantChatWithDify,
  type AssistantDifyMode,
} from "./assistant";
import {
  memTrainingCampStore,
  type CampDrillMode,
  type CampMechanicType,
  type CombatStanceId,
  type DuelType,
  type TrainingCampStore,
} from "./training-camp";
import {
  memCampaignArchitectStore,
  type CampaignArchitectStore,
} from "./campaign-architect";
import {
  memWorldForgeStore,
  getWorldForgeOverview,
  activateNarrativeTheme,
  saveCustomMonsterBoss,
  saveCustomLootItem,
  simulateMonsterDrops,
  spawnMonsterIntoRaid,
  type WorldForgeStore,
} from "./world-forge";
import {
  memPartnerMissionsStore,
  verifyPartnerVerificationBadge,
  type HeroMulticlassId,
  type PartnerMissionsEconomyStore,
} from "./partner-missions";
import {
  memAlchemyMnemonicsStore,
  canUseMnemonicsInContext,
  type AlchemyMnemonicsStore,
  type MnemonicLanguage,
  type MnemonicSchoolId,
  type ReputationSourceKind,
  type ReputationSpendKind,
} from "./alchemy-mnemonics";
import {
  memDualPetsAndSeasonStore,
  type DualPetsAndSeasonStore,
} from "./alchemy-crypto-pets";
import {
  COURSE_IMPORTER_PRESETS,
  DEFAULT_ADAPTATION_CONFIG,
  buildCourseImportPreview,
  commitCourseImport,
  memCourseImporterStore,
  type CourseImporterStore,
  type SourceFormat,
} from "./course-importer";
import {
  FLAGSHIP_DAY1_TRACKS,
  enrollInFlagshipTrack,
} from "./flagship-tracks";
import {
  computeWebhookHmac,
  executeSandboxedCode,
  memProductionOpsStore,
  verifyWebhookHmac,
  type ProductionOpsStore,
  type SandboxLanguage,
  type SandboxTestCase,
} from "./safe-runner-prod";
import {
  memUnifiedLoopStore,
  type CrossLoopEventKind,
  type OnboardingStepId,
  type UnifiedLoopStore,
} from "./unified-loop";
/** Built-in skins (apps/classroom/src/skin.ts). User skins come later through review. */
const SKIN_IDS: readonly string[] = ["neutral", "signal", "slavic"];

const REGIONS: Region[] = ["eu", "us", "asia", "in", "mena", "ru"];

/** Demo mode (DEMO_MODE=1): passwordless sign-in for one synthetic student
 *  and one synthetic teacher. Presentation only. The student is a roster
 *  student of a school flagged `contractFlags.demo` (Asha when she is seeded).
 *  The teacher is teacher@demo.in. A student demo login also enrols into
 *  every published course of the region. */
const demoOn = () => process.env.DEMO_MODE === "1";
function demoPersonas(store: Store, schools: SchoolStore): { id: string; email: string; name: string; role: string }[] {
  const students: { id: string; email: string; name: string; role: string }[] = [];
  const seen = new Set<string>();
  for (const r of store.rolesAll()) {
    if (r.kind !== "student") continue;
    const st = schools.schoolStudentByUserId(r.userId);
    if (!st || schools.schoolById(st.schoolId)?.contractFlags.demo !== true) continue;
    const u = store.userById(r.userId);
    if (!u || seen.has(u.email)) continue;
    seen.add(u.email);
    students.push({ id: u.id, email: u.email, name: u.displayName, role: "student" });
  }
  const one = students.find((p) => p.name === "Asha" || p.name === "Аня") ?? students[0];
  const out = one ? [one] : [];
  // the demo world lives in one region: "in" for the default seed, "ru" for the league seed
  const account = (local: string) => store.userByEmail("in", `${local}@demo.in`) ?? store.userByEmail("ru", `${local}@demo.ru`);
  for (const [local, role] of [["teacher", "teacher"], ["member", "member"], ["partner", "partner"], ["expert", "expert"], ["league", "moderator"]] as const) {
    const u = account(local);
    if (u && !seen.has(u.email)) { seen.add(u.email); out.push({ id: u.id, email: u.email, name: u.displayName, role }); }
  }
  return out;
}
/** OPS-2 cross-region guard: when REGION is set the instance serves ONLY that
 *  region's data residency — auth attempts for another region are rejected
 *  with WRONG_REGION. Unset => multi-region dev box (all regions allowed). */
const deployRegion = () => process.env.REGION ?? "";
const wrongRegion = (r: Region) => deployRegion() !== "" && r !== deployRegion();
const MAX_BODY = 64 * 1024; // bytes — hard cap on request bodies

/** Sliding-window rate limit for credential-facing endpoints (DEBT: auth
 *  routes had only a body cap). Keyed by ip+path; window in ms; cap via env
 *  RATE_LIMIT_PER_MIN (default 30 — generous for dev, tight enough to stop
 *  naive credential stuffing). In-memory: resets with the process, which is
 *  honest for a single-node classroom; a multi-node deploy needs a shared bucket. */
const RATE_PATHS = /^\/(auth|tutor\/ask|msg|verify|cards\/[^/]+\/present)(\/|$)/; // muse #82 🟡 + C-8: messaging posts ride the same limiter
const RATE_WINDOW_MS = 60_000;
const rateMax = () => Math.max(1, Number(process.env.RATE_LIMIT_PER_MIN ?? 30) || 30);

/** D-1: client IP — X-Forwarded-For is honored ONLY when TRUST_PROXY names
 *  the direct peer (comma-separated exact IPs, e.g. "127.0.0.1,10.0.0.5").
 *  Unset ⇒ the header is ignored entirely; spoofed XFF can never evade the
 *  rate limiter or the login failure counter. */
const trustedProxies = () =>
  new Set((process.env.TRUST_PROXY ?? "").split(",").map((s) => s.trim()).filter(Boolean));
export function clientIp(req: IncomingMessage): string {
  const peer = req.socket.remoteAddress ?? "?";
  if (trustedProxies().has(peer)) {
    const xff = (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim();
    if (xff) return xff;
  }
  return peer;
}

/** D-1: per-account login failure counter with progressive delay.
 *  n consecutive failures ⇒ the next attempt waits 2^n·250ms (cap 30s).
 *  Success resets the counter. Keyed by region+email — locks the account,
 *  not the attacker IP (attackers rotate IPs; the account is the target). */
const failKey = (region: string, email: string) => `${region}|${email.toLowerCase()}`;
const failDelay = (n: number) => Math.min(30_000, 2 ** Math.min(n, 7) * 250);

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  const url = req.url ?? "";
  const cap = url.startsWith("/course-importer") ? 2 * 1024 * 1024
    : url.startsWith("/minigames/spot/") ? 2_200_000 // one compressed screenshot as a data URL
    : url.startsWith("/battle-cards") ? 1024 * 1024 : MAX_BODY;
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const c of req) {
    const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
    bytes += buf.length;
    if (bytes > cap) throw new Error("BODY_TOO_LARGE");
    chunks.push(buf);
  }
  const data = Buffer.concat(chunks).toString("utf8");
  (req as IncomingMessage & { rawBody?: string }).rawBody = data;
  if (!data) return {};
  try { return JSON.parse(data) as Record<string, unknown>; }
  catch { throw new Error("BAD_JSON"); }
}
/** Responses above this many bytes are gzipped when the client accepts it (JSON shrinks 4–8×). */
const GZIP_MIN_BYTES = 1024;
const acceptsGzip = new WeakSet<ServerResponse>();
function json(res: ServerResponse, code: number, v: unknown) {
  const body = JSON.stringify(v);
  // Learners on slow mobile data pay for every byte. Behind nginx, nginx compresses (it does
  // not forward Accept-Encoding); in one-port mode (Replit) the server does it, fast level.
  if (acceptsGzip.has(res) && body.length >= GZIP_MIN_BYTES && process.env.API_GZIP !== "0") {
    res.writeHead(code, { "content-type": "application/json", "content-encoding": "gzip", vary: "accept-encoding" });
    res.end(gzipSync(body, { level: 4 }));
    return;
  }
  res.writeHead(code, { "content-type": "application/json" });
  res.end(body);
}

/** Boss questions go to the client WITHOUT their answer key — the fight is graded on the server. */
function publicDualPets<T extends { mistakePet: { bossQuestions: { correctIndex: number; hint: string }[] } }>(snap: T): T {
  return {
    ...snap,
    mistakePet: {
      ...snap.mistakePet,
      // the hint is often the right option's text, so it goes too (shown after answering)
      bossQuestions: snap.mistakePet.bossQuestions.map(({ correctIndex: _c, hint: _h, ...q }) => { void _c; void _h; return q; }),
    },
  } as T;
}

export function makeApi(store: Store, courses: CourseStore, progress: ProgressStore, packages: PackageStore = memPackageStore(), packageKeys: Record<string, string> = {}, gamify: GamifyStore = memGamifyStore(), projects: ProjectStore = memProjectStore(), programs: ProgramStore = memProgramStore(), gates: GateStore = memGateStore(), artifacts: ArtifactStore = memArtifactStore(), interests: InterestStore = memInterestStore(), exams: ExamStore = memExamStore(), tracked: TrackedStore = memTrackedStore(), signals: SignalStore = memSignalStore(), packs: ReviewPackStore = memReviewPackStore(), runs: RunStore = memRunStore(), books: BookStore = memBookStore(), units: UnitStore = memUnitStore(), cardStore: CardStore = memCardStore(), assemblies: AssemblyStore = memAssemblyStore(), tests: TestStore = memTestStore(), notes: NoteStore = memNoteStore(), certs: CertStore = memCertStore(), audit: AuditStore = memAuditStore(), spaces: SpaceStore = memSpaceStore(), aiCalls: AiCallStore = memAiCallStore(), schools: SchoolStore = memSchoolStore(), classServer: ClassServerStore = memClassServerStore(), tutor: TutorStore = memTutorStore(), heroes: HeroStore = memHeroStore(), quests: QuestStore = memQuestStore(), collection: CollectionStore = memCollectionStore(), reminders: ReminderStore = memReminderStore(), mechanics: MechanicsStore = memMechanicsStore(), identity: ServerIdentity = serverIdentity(), messaging: MessagingStore = memMessagingStore(), teamQuests: TeamQuestStore = memTeamQuestStore(), qrCards: QrCardStore = memQrCardStore(), prologue: PrologueStore = memPrologueStore(), squad: SquadStore = memSquadStore(), dungeons: DungeonStore = memDungeonStore(), use: UseStore = memUseStore(), bestiary: BestiaryStore = memBestiaryStore(), mistakes: MistakeStore = memMistakeStore(), gameMaster: GameMasterStore = memGameMasterStore(), merchantCampfire: MerchantCampfireStore = heroes.merchantCampfire, _removedGradingPortal?: unknown, courseImporter: CourseImporterStore = memCourseImporterStore(), trainingCamp: TrainingCampStore = memTrainingCampStore(), campaignArchitect: CampaignArchitectStore = memCampaignArchitectStore(), worldForge: WorldForgeStore = memWorldForgeStore(), partnerMissions: PartnerMissionsEconomyStore = memPartnerMissionsStore(), alchemyMnemonics: AlchemyMnemonicsStore = memAlchemyMnemonicsStore(), dualPetsAndSeason: DualPetsAndSeasonStore = memDualPetsAndSeasonStore(), _removedProcessEvalMarkets?: unknown, unifiedLoop: UnifiedLoopStore = memUnifiedLoopStore(), productionOps: ProductionOpsStore = memProductionOpsStore(), battleCards: BattleCardStore = memBattleCardStore(), revocations: RevocationStore = memRevocationStore(), ratings: RatingsStore = memRatingsStore(), skills: SkillStore = memSkillStore(), minigames: MiniGameStore = memMiniGameStore(), secretSessions: SecretSessions = memSecretSessions(), raidBus: RaidBus = memRaidBus(), quizzes: QuizStore = memQuizStore(), internships: InternshipStore = memInternshipStore(), presentersIn: PresenterStore = memPresenterStore(), studio: StudioStore = memStudioStore(), workbench: WorkbenchStore = memWorkbenchStore(), lessonAssets: AssetStore = memAssetStore(), league: LeagueStore = memLeagueStore(), knowledge: KnowledgeStore = memKnowledgeStore()) {
  heroes.merchantCampfire = merchantCampfire;
  // sign-in flows in progress (VK ID, Yandex ID, Mail.ru, OnlyGames); they are short-lived and stay in memory
  const socialFlows = new SocialFlows(process.env, (url, init) => fetch(url, init));
  {
    const addLog = dungeons.raids.addLog.bind(dungeons.raids);
    dungeons.raids.addLog = (e) => { addLog(e); raidBus.publish(raidPartyKey(e.raidId, e.partyKey)); };
  }
  const raidStreams = streamCounter();
  const unifiedDeps = { alchemyMnemonics, dualPetsAndSeason, mistakes, partnerMissions, collection };
  const difyConfig = createDifyConfigStore();
  const presenters = presentersIn;
  const authed = (req: IncomingMessage): User | undefined => {
    const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
    const u = token ? userForToken(store, token) : undefined;
    // V-4: class courses are the student's courses — enrol lazily, idempotently
    if (u && u.status === "active") { try { syncClassEnrollments(schools, courses, u.id, u.regionCode); } catch { /* never block auth */ } }
    return u;
  };
  // V-6 lesson room: ephemeral presence + per-user send limit
  const presence = new Presence(), roomRate = new RoomRate();
  // V-11 homework: completion is read from server facts; the reward is minted once ("hw:<id>")
  const hwFacts: Facts = {
    progressOf: (u, l) => progress.get(u, l),
    reviewTimes: (u, courseId) => {
      const cs = new Set(ofUser(gamify.cards, u).map((c) => c.courseId));
      const sole = cs.size === 1 ? [...cs][0] : null;
      return gamify.xpEvents
        .filter((e) => e.userId === u && e.kind === "review_done" && (!courseId || (e.ref ?? sole) === courseId))
        .map((e) => e.at);
    },
  };
  const hwState = (a: Assignment, userId: string) => {
    const sub = schools.homework.submissionOf(a.id, userId);
    let st = statusOf(a, userId, hwFacts, sub);
    if (st.status !== "done" && a.kind === "review") {
      const prev = gamify.items.find((i) => i.userId === userId && i.sourceId === `hw:${a.id}`);
      if (prev) st = { status: "done", doneAt: prev.grantedAt };
    }
    if (st.status === "done" && a.reward && a.courseId) grantItem(gamify, { userId, courseId: a.courseId, kind: a.reward, sourceId: `hw:${a.id}` });
    if (st.status === "done" && a.courseId && a.lessonId) {
      const lessonTitle = courses.courseById(a.courseId)?.lessons.find((l) => l.id === a.lessonId)?.title ?? a.title;
      dropKnowledgeCard(collection, userId, a.courseId, a.lessonId, { id: a.lessonId, title: lessonTitle });
    }
    return { ...st, sub };
  };
  const hwLate = (a: Assignment, region: string | undefined, at: number | null) => at !== null && useDayFor(region, at) > a.dueAt;
  // V-12 gear: everything below is read from facts the server already recorded
  const gearFacts = (userId: string): GearFacts => {
    const st = schools.schoolStudentByUserId(userId);
    const rows = progress.all(userId);
    const hwDoneTimes = st?.classId ? schools.homework.assignmentsOfClass(st.classId).flatMap((a) => {
      const at = statusOf(a, userId, hwFacts, schools.homework.submissionOf(a.id, userId)).doneAt; return at === null ? [] : [at];
    }) : [];
    const bossesWon = st?.classId ? dungeons.raids.raidsOfClass(st.classId).flatMap((r) =>
      dungeons.raids.partiesOf(r.id).some((p) => p.wonAt !== null && p.rewardedUserIds.includes(userId)) ? [r.creatureId] : []) : [];
    const examPassed = courses.enrollmentsOf(userId).some((e) => exams.examsOf(e.courseId).some((x) => !!exams.latestAttempt(x.id, userId)?.passed));
    return {
      prologueDone: prologue.finishedOf(userId).length > 0,
      lessonsDone: rows.filter((p) => p.state === "watched" || p.state === "passed").length,
      coursesDone: progress.badges(userId).filter((b) => b.kind === "course_complete").length,
      hwDoneTimes, bestStreak: gamify.streaks.get(userId)?.best ?? 0, examPassed, bossesWon,
      supports: heroes.gear.loadout(userId).supports,
    };
  };
  /** what a teammate may see: looks only (no item names, rarity or perks) */
  const heroLooks = (userId: string) => ({ look: heroes.get(userId).look, gear: visualsOf(heroes.gear.loadout(userId)) });
  // V-6: finished moments of a lesson for a student
  const momentsDone = (userId: string, lessonId: string) =>
    new Set(progress.momentsOf(userId, lessonId).filter((a) => a.doneAt).map((a) => a.momentId));
  // XP is awarded ONLY by the server, on events it has verified itself; quest
  // counters move with those same events (never by a client-supplied amount).
  const bumpQuests = (userId: string, kind: Quest["kind"]) => {
    for (const q of ofUser(gamify.quests, userId).filter((x) => x.kind === kind && x.doneAt === null))
      if (bumpQuest(q, 1).justDone) awardXp(gamify, userId, "quest_done");
  };
  /** XP for study work. A bought Focus Elixir charge is spent here (+50%), so the
   *  shop item does what its label says instead of sitting in the wallet. */
  const ELIXIR_KINDS: (keyof typeof XP)[] = ["lesson_watched", "quiz_passed", "moment_ok", "review_done", "mistake_resolved"];
  const earn = (userId: string, kind: keyof typeof XP) => {
    const factor = ELIXIR_KINDS.includes(kind) ? consumeXpBoost(merchantCampfire, userId) : 1;
    const xp = Math.round(XP[kind] * factor);
    if (xp === XP[kind]) awardXp(gamify, userId, kind);
    else gamify.xpEvents.push({ id: uuid(), userId, kind, xp, at: Date.now(), ref: null });
    touchStreak(streakOf(gamify, userId));
  };
  // The Camp and the Skill map practise the discipline of the learner's course. With no
  // courseId in the request the server picks it: the latest course the learner studies
  // (or the teacher owns) that has a discipline. Nothing found → the legacy content.
  const LEGACY_CAMP_COURSE = "course-math-5";
  trainingCamp.contentFor = (courseId) => {
    const d = disciplineOfCourse(courses.courseById(courseId));
    return d ? campContent(d) : null;
  };
  const campCourse = (userId: string | undefined, asked: unknown): string => {
    if (typeof asked === "string" && asked && asked !== LEGACY_CAMP_COURSE) return asked;
    if (userId) {
      const mine = [...courses.enrollmentsOf(userId)].reverse().filter((e) => e.status !== "dropped").map((e) => e.courseId);
      const hit = mine.find((id) => disciplineOfCourse(courses.courseById(id)));
      if (hit) return hit;
      const owned = courses.catalog().find((c) => c.ownerUserId === userId && disciplineOfCourse(c));
      if (owned) return owned.id;
    }
    return LEGACY_CAMP_COURSE;
  };
  // ---- V-13 Mistake Forge helpers ----
  const unitsForCourse = (courseId: string): LearningUnit[] => {
    const bookUnits = units.unitsOfBook(courseId);
    if (bookUnits.length) return bookUnits;
    const c = courses.courseById(courseId);
    if (!c) return [];
    const glossaryText = (c.glossary ?? []).map((g) => `${g.term}: ${g.definition}`).join(". ");
    return c.lessons.map((l) => ({
      id: l.id,
      bookId: c.id,
      ownerUserId: c.ownerUserId,
      title: l.title,
      summary: l.summary ?? glossaryText ?? c.description,
      objective: l.summary || `Освоить главное из урока «${l.title}» курса «${c.title}».`,
      prerequisites: [],
      related: [],
      level: 2,
      estMinutes: Math.max(5, Math.round((l.durationSec || 300) / 60)),
      mistakes: [],
      examples: [],
      sources: [],
      provenance: "author" as const,
      status: "approved" as const,
      createdAt: c.createdAt,
    }));
  };
  const metaForMistake = (e: MistakeEntry) => {
    const c = courses.courseById(e.courseId);
    const l = e.lessonId ? c?.lessons.find((x) => x.id === e.lessonId) : undefined;
    return publicMistake(e, { courseTitle: c?.title ?? e.courseId, lessonTitle: l?.title ?? null });
  };
  // ---- V-10 raid helpers ----
  const raidHandle = (raidId: string, userId: string) => createHash("sha256").update(`rh|${raidId}|${userId}`).digest("hex").slice(0, 10);
  const hashStr = (s: string) => { const h = createHash("sha256").update(s).digest(); return h.readUInt32BE(0); };
  const firstNameOf = (uid: string) => (store.userById(uid)?.displayName ?? "").trim().split(/\s+/)[0] || "—";
  /** The question pool of a course: quiz questions of each lesson's latest package + its moments. */
  const coursePool = (courseId: string) => {
    const c = courses.courseById(courseId);
    if (!c) return [];
    return c.lessons.flatMap((l) => {
      const pk = packages.forLesson(l.id);
      if (!pk) return [];
      const quiz = (pk.quiz?.questions ?? []).map((q) => ({ id: `q:${l.id}:${q.id}`, prompt: q.prompt, options: q.options, correct: q.correct, hard: false, lessonOrdinal: l.ordinal, lessonId: l.id, source: "quiz" as const }));
      const mom = (pk.moments ?? []).map((m) => ({ id: `m:${l.id}:${m.id}`, prompt: m.prompt, options: m.options, correct: m.correct, hard: m.kind === "creature", lessonOrdinal: l.ordinal, lessonId: l.id, source: "moment" as const }));
      return [...quiz, ...mom];
    });
  };
  /** A question from one of the given lessons when the raid has one, else null.
   *  Used for weak zones (that part's topic) and the boss (the player's weak topic). */
  const pickQuestionForTopics = (r: Raid, m: RaidMember, lessonIds: string[]): import("./raid").RaidQuestion | null => {
    if (!lessonIds.length) return null;
    const onTopic = r.questions.filter((q) => q.lessonId !== null && lessonIds.includes(q.lessonId));
    // fresh questions first; once a topic is exhausted it repeats rather than drifting off-topic
    const fresh = onTopic.filter((q) => !m.seen.includes(q.id));
    const pool = fresh.length ? fresh : onTopic;
    if (!pool.length) return null;
    return pool[Math.floor(Math.random() * pool.length)] ?? null;
  };
  /** The student's unlocked skills, as real raid effects. Derived on every
   *  request, so an unlock takes effect immediately and a revoke removes it. */
  const perksOf = (uid: string): RaidPerks =>
    raidPerks(heroes.coop.getSkillTree(uid, store.userById(uid)?.regionCode ?? "in").unlockedNodes);
  /** The student's party in a raid: their IN-2 team, or solo with AI companions. */
  const raidParty = (r: Raid, userId: string): { key: string; memberIds: string[]; solo: boolean } => {
    const team = teamQuests.teamOfStudent(r.classId, userId);
    return team ? { key: team.id, memberIds: team.memberUserIds, solo: false } : { key: `solo:${userId}`, memberIds: [userId], solo: true };
  };
  const ensureRaidState = (r: Raid, userId: string, today: string) => {
    const pt = raidParty(r, userId);
    let party = dungeons.raids.party(r.id, pt.key);
    if (!party) {
      party = { raidId: r.id, partyKey: pt.key, hpMax: hpFor(pt.memberIds.length, pt.solo), hp: hpFor(pt.memberIds.length, pt.solo), wonAt: null, rewardedUserIds: [] };
      dungeons.raids.putParty(party);
    }
    // Weak points are built once per party from the course's own lessons, so
    // every member aims at the same body and a broken zone stays broken.
    if (!party.zones) {
      // only a lesson the raid can actually ask about becomes a weak point —
      // aiming at a topic must never be answered with an off-topic question
      const asked = new Set(r.questions.map((q) => q.lessonId).filter((x): x is string => !!x));
      const topics = (courses.courseById(r.courseId)?.lessons ?? []).filter((l) => asked.has(l.id)).map((l) => ({ lessonId: l.id, title: l.title }));
      party.zones = makeZones(r, party, topics);
      dungeons.raids.putParty(party);
    }
    if (!party.rewardedUserIds.length && !party.zones.some((z) => z.hits > 0) && !dungeons.raids.logOf(r.id, pt.key).length) {
      for (const at of r.teacherHints ?? []) dungeons.raids.addLog({ raidId: r.id, partyKey: pt.key, at, kind: "sage", actor: "Teacher", target: null, detail: "teacher_hint" });
      if (r.teacherWardUsedAt) dungeons.raids.addLog({ raidId: r.id, partyKey: pt.key, at: r.teacherWardUsedAt, kind: "shield", actor: "Teacher", target: null, detail: "teacher_ward" });
      if (r.challengeAt) dungeons.raids.addLog({ raidId: r.id, partyKey: pt.key, at: r.challengeAt, kind: "phase", actor: "Teacher", target: null, detail: "teacher_challenge" });
    }
    let me = dungeons.raids.member(r.id, userId);
    if (!me || me.partyKey !== pt.key) { me = newMember(r.id, userId, pt.key, today); dungeons.raids.putMember(me); }
    refill(me, today);
    if (r.teacherWardUsedAt && me.teacherWardGrantedAt !== r.teacherWardUsedAt) {
      me = { ...me, shield: true, teacherWardGrantedAt: r.teacherWardUsedAt };
      dungeons.raids.putMember(me);
    }
    return { pt, party, me };
  };
  // per-server bucket: a fresh makeApi instance gets a clean window
  const rateBuckets = new Map<string, number[]>();
  const loginFails = new Map<string, { count: number; nextAt: number }>();
  const pairFails = new Map<string, { count: number; nextAt: number }>(); // muse #80 🟠: per-IP throttle on /classserver/pair
  const rateLimited = (req: IncomingMessage): boolean => {
    if (!RATE_PATHS.test(new URL(req.url ?? "/", "http://x").pathname)) return false;
    const pathname = new URL(req.url ?? "/", "http://x").pathname;
    // public verify routes embed ids in the path — one bucket per IP, or a
    // scraper gets a fresh window for every card id it tries
    const key = `${clientIp(req)}:${pathname.startsWith("/verify/") ? "/verify" : pathname}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
    if (hits.length >= rateMax()) { rateBuckets.set(key, hits); return true; }
    hits.push(now); rateBuckets.set(key, hits);
    for (const [k, v] of rateBuckets) if (!v.length) rateBuckets.delete(k); // drop empty-window keys — unbounded growth otherwise
    return false;
  };
  /** internship file uploads in flight, by enrolment (one at a time; see the upload route) */
  const uploadingEnrollments = new Set<string>();
  /** content-addressed file names being stored right now, with how many uploads hold each */
  const uploadingFiles = new Map<string, number>();
  /** files first written by an upload still in flight: removed again if no submission ends up owning them */
  const freshFiles = new Set<string>();
  /** Does any internship submission point to this stored file? (a full scan; only used on upload and its failure paths) */
  const internFileReferenced = (file: string) => internships.allInternships().some((i2) => internships.enrollmentsOf(i2.id).some((e2) => internships.submissionsOf(e2.id).some((x) => x.file?.file === file)));
  return createServer(async (req, res) => {
    try {
      if (/\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))) acceptsGzip.add(res);
      if (rateLimited(req)) return json(res, 429, { error: "RATE_LIMITED" });
      // ---- V-9d lesson video: binary bodies are streamed, never JSON-parsed ----
      {
        const vp = new URL(req.url ?? "/", "http://x");
        const vm = /^\/courses\/([^/]+)\/lessons\/([^/]+)\/video$/.exec(vp.pathname);
        if (vm && (req.method === "POST" || req.method === "DELETE")) {
          const user = authed(req);
          const c = courses.courseById(decodeURIComponent(vm[1]!));
          const lesson = c?.lessons.find((l) => l.id === decodeURIComponent(vm[2]!));
          if (!user || !c || c.ownerUserId !== user.id) { req.resume(); return json(res, 403, { error: "FORBIDDEN" }); }
          if (!lesson) { req.resume(); return json(res, 404, { error: "LESSON_NOT_FOUND" }); }
          const dir = mediaDir();
          if (req.method === "DELETE") {
            const old = packages.media.remove(lesson.id);
            if (old && old.file && !packages.media.inUse(old.file)) await deleteMediaFile(dir, old.file);
            audit.add({ actorId: user.id, action: "media.delete", targetType: "lesson", targetId: lesson.id, meta: { courseId: c.id } });
            return json(res, 200, { ok: true });
          }
          const r = await receiveVideo(req, dir);
          if ("error" in r) return json(res, r.error === "TOO_LARGE" ? 413 : 400, { error: r.error });
          const ext = r.mime === "video/webm" ? "webm" : r.mime === "video/quicktime" ? "mov" : r.mime === "video/ogg" ? "ogv" : "mp4";
          const file = `${r.sha256}.${ext}`;
          try {
            await persistMediaFile(dir, r.tmp, file, r.mime, r.sha256);
          } catch {
            if (!packages.media.inUse(file)) fs.rmSync(nodePath.join(dir, file), { force: true });
            return json(res, 502, { error: "STORAGE_UPLOAD_FAILED" });
          }
          const prev = packages.media.get(lesson.id);
          const rec = {
            lessonId: lesson.id,
            courseId: c.id,
            file,
            mime: r.mime,
            bytes: r.bytes,
            sha256: r.sha256,
            uploadedBy: user.id,
            uploadedAt: Date.now(),
            videoKind: "file" as const,
            // a link and an upload are complementary: the file plays first, the
            // link stays as the source (uploading used to wipe it)
            ...(prev?.externalUrl ? { externalUrl: prev.externalUrl } : {}),
            ...(prev?.embedUrl ? { embedUrl: prev.embedUrl } : {}),
            ...(prev?.vrmAvatar ? { vrmAvatar: prev.vrmAvatar } : {}),
            ...(prev?.vrmSummary ? { vrmSummary: prev.vrmSummary } : {}),
          };
          packages.media.put(rec);
          if (prev && prev.file && prev.file !== file && !packages.media.inUse(prev.file)) await deleteMediaFile(dir, prev.file); // re-upload: no orphans
          audit.add({ actorId: user.id, action: "media.upload", targetType: "lesson", targetId: lesson.id, meta: { courseId: c.id, bytes: r.bytes } });
          return json(res, 201, { video: { lessonId: rec.lessonId, bytes: rec.bytes, mime: rec.mime, uploadedAt: rec.uploadedAt } });
        }
        // ---- internship file results: streamed upload + signed download (never JSON-parsed) ----
        const ifu = /^\/me\/internships\/([^/]+)\/tasks\/([^/]+)\/upload$/.exec(vp.pathname);
        if (ifu && req.method === "POST") {
          const user = authed(req);
          if (!user) { req.resume(); return json(res, 401, { error: "UNAUTHENTICATED" }); }
          const en = internships.enrollment(decodeURIComponent(ifu[1]!));
          const it = en && internships.internship(en.internshipId);
          if (!en || !it || en.userId !== user.id) { req.resume(); return json(res, 404, { error: "NOT_FOUND" }); }
          const taskId = decodeURIComponent(ifu[2]!);
          const fail = (e: string) => json(res, e === "NO_SUCH_TASK" ? 404 : ["STAGE_LOCKED", "WAITING_FOR_REVIEW", "ALREADY_ACCEPTED", "NOT_ACTIVE"].includes(e) ? 409 : 400, { error: e });
          // cheap checks first so a closed door never costs a 10 MB upload
          const placeholder = { name: "x", family: "text", bytes: 1, sha256: "", file: "" };
          const pre = submitWork(it, en, internships.submissionsOf(en.id), taskId, { kind: "file", content: "x", file: placeholder });
          if ("error" in pre) { req.resume(); return fail(pre.error); }
          const used = internships.submissionsOf(en.id).reduce((n, x) => n + (x.file?.bytes ?? 0), 0);
          if (used >= FILES_MAX_PER_INTERN_BYTES) { req.resume(); return json(res, 413, { error: "QUOTA_EXCEEDED" }); }
          // one upload at a time per intern: parallel uploads cannot all pass the checks and overrun the quota
          if (uploadingEnrollments.has(en.id)) { req.resume(); return json(res, 409, { error: "UPLOAD_IN_PROGRESS" }); }
          uploadingEnrollments.add(en.id);
          let storingKey: string | null = null;
          try {
            const dir = mediaDir();
            const r = await receiveFile(req, dir);
            if ("error" in r) return json(res, r.error === "TOO_LARGE" ? 413 : 400, { error: r.error });
            const chk = checkFile(req.headers["x-filename"], r.head, r.bytes);
            if (!chk.ok) { fs.rmSync(r.tmp, { force: true }); return json(res, chk.error === "TYPE_NOT_ALLOWED" || chk.error === "TYPE_MISMATCH" ? 415 : 400, { error: chk.error }); }
            if (used + r.bytes > FILES_MAX_PER_INTERN_BYTES) { fs.rmSync(r.tmp, { force: true }); return json(res, 413, { error: "QUOTA_EXCEEDED" }); }
            const stored = { name: chk.name, family: chk.family, bytes: r.bytes, sha256: r.sha256, file: storedName(r.sha256, chk.name) };
            const note = String(req.headers["x-note"] ?? "");
            let notePlain = note; try { notePlain = decodeURIComponent(note); } catch { /* keep raw */ }
            const mk = () => submitWork(it, en, internships.submissionsOf(en.id), taskId, { kind: "file", content: chk.name, note: notePlain, file: stored });
            const again = mk();
            if ("error" in again) { fs.rmSync(r.tmp, { force: true }); return fail(again.error); }
            // content-addressed: someone may already have it. The local dir is only a cache when object storage is on,
            // so a submission that points to this file counts as "exists" even if the local copy is gone.
            const existedBefore = fs.existsSync(nodePath.join(dir, stored.file)) || internFileReferenced(stored.file);
            uploadingFiles.set(stored.file, (uploadingFiles.get(stored.file) ?? 0) + 1); storingKey = stored.file;
            if (!existedBefore) freshFiles.add(stored.file); // created by uploads now in flight, not yet owned by a submission
            try { await persistMediaFile(dir, r.tmp, stored.file, FAMILY_MIME[chk.family], r.sha256); }
            catch {
              fs.rmSync(r.tmp, { force: true });
              // the local copy is already in place when the object store fails: take it back unless someone else holds it
              if (freshFiles.has(stored.file) && (uploadingFiles.get(stored.file) ?? 0) <= 1 && !internFileReferenced(stored.file)) { freshFiles.delete(stored.file); await deleteMediaFile(dir, stored.file); }
              return json(res, 502, { error: "STORAGE_UPLOAD_FAILED" });
            }
            const fin = mk(); // the world may have moved while the bytes were being stored
            if ("error" in fin) {
              // no orphans outside the quota — but the file is content-addressed, so never delete one that
              // another upload is storing right now or that any submission already points to
              // the last upload holding this content cleans up, whoever stored it first
              const othersStoring = (uploadingFiles.get(stored.file) ?? 0) > 1;
              const referenced = internFileReferenced(stored.file);
              if (freshFiles.has(stored.file) && !othersStoring && !referenced) { freshFiles.delete(stored.file); await deleteMediaFile(dir, stored.file); }
              return fail(fin.error);
            }
            internships.putSubmission(fin);
            freshFiles.delete(stored.file);
            audit.add({ actorId: user.id, action: "internship.file_upload", targetType: "submission", targetId: fin.id, meta: { bytes: r.bytes, family: chk.family } });
            return json(res, 201, { submission: fin });
          } finally {
            uploadingEnrollments.delete(en.id);
            if (storingKey) { const n = (uploadingFiles.get(storingKey) ?? 1) - 1; if (n > 0) uploadingFiles.set(storingKey, n); else { uploadingFiles.delete(storingKey); freshFiles.delete(storingKey); } } // the last holder leaves no mark behind (e.g. after a storage error)
          }
        }
        const ifd = /^\/internship-file\/([^/]+)$/.exec(vp.pathname);
        if (ifd && req.method === "GET") {
          const sid = decodeURIComponent(ifd[1]!);
          if (!checkMediaSig(`if-${sid}`, vp.searchParams)) return json(res, 403, { error: "BAD_SIGNATURE" });
          const sub = internships.submission(sid);
          const en = sub && internships.enrollment(sub.enrollmentId);
          const it = en && internships.internship(en.internshipId);
          const uid = vp.searchParams.get("u") ?? "";
          const viewer = store.userById(uid);
          const okViewer = !!(en && it && viewer && (en.userId === uid || isCurator(it, uid, store.rolesOf(uid).some((r) => r.kind === "platform_admin"))));
          if (!sub?.file || !okViewer) return json(res, 404, { error: "NOT_FOUND" });
          if (!/^ifile-[0-9a-f]{64}\.[a-z0-9]{1,5}$/.test(sub.file.file)) return json(res, 404, { error: "NOT_FOUND" }); // defence in depth: never a path
          const dir = mediaDir(); const fp = nodePath.join(dir, sub.file.file);
          if (!fs.existsSync(fp) && !(await ensureMediaFile(dir, sub.file.file))) return json(res, 404, { error: "NOT_FOUND" });
          res.writeHead(200, downloadHeaders({ name: sub.file.name, family: sub.file.family as FileFamily, bytes: fs.statSync(fp).size }));
          fs.createReadStream(fp).on("error", () => res.destroy()).pipe(res);
          return;
        }
        // ---- pictures and clips of a lesson script: streamed, content-addressed ----
        const am = /^\/courses\/([^/]+)\/lessons\/([^/]+)\/assets$/.exec(vp.pathname);
        if (am && req.method === "POST") {
          const user = authed(req);
          const c = courses.courseById(decodeURIComponent(am[1]!));
          const lesson = c?.lessons.find((l) => l.id === decodeURIComponent(am[2]!));
          if (!user || !c || c.ownerUserId !== user.id) { req.resume(); return json(res, 403, { error: "FORBIDDEN" }); }
          if (!lesson) { req.resume(); return json(res, 404, { error: "LESSON_NOT_FOUND" }); }
          const dir = mediaDir();
          const r = await receiveAsset(req, dir);
          if ("error" in r) return json(res, r.error === "TOO_LARGE" ? 413 : 400, { error: r.error });
          const known = lessonAssets.get(lesson.id, r.sha256);
          if (!known && lessonAssets.ofLesson(lesson.id).length >= MAX_ASSETS_PER_LESSON) { fs.rmSync(r.tmp, { force: true }); return json(res, 409, { error: "TOO_MANY_ASSETS" }); }
          const file = assetFileName(r.sha256, r.mime);
          try { await persistMediaFile(dir, r.tmp, file, r.mime, r.sha256); }
          catch { return json(res, 502, { error: "STORAGE_UPLOAD_FAILED" }); }
          let name = "";
          try { name = decodeURIComponent(String(req.headers["x-asset-name"] ?? "")).replace(/[\u0000-\u001f]/g, "").slice(0, 120); } catch { /* a malformed name is no name */ }
          const rec: LessonAsset = known ?? { id: r.sha256, lessonId: lesson.id, courseId: c.id, file, mime: r.mime, bytes: r.bytes, name, uploadedBy: user.id, uploadedAt: Date.now() };
          if (!known) {
            lessonAssets.put(rec);
            audit.add({ actorId: user.id, action: "lesson.asset.upload", targetType: "lesson", targetId: lesson.id, meta: { courseId: c.id, assetId: rec.id, bytes: rec.bytes, mime: rec.mime } });
          }
          return json(res, known ? 200 : 201, { asset: { id: rec.id, mime: rec.mime, bytes: rec.bytes, name: rec.name } });
        }
        // ---- the ludogram lab (ludograms.ts): module upload, isolated preview, package for the journal ----
        const lf = /^\/league\/ludograms\/([^/]+)\/(file|preview|package)$/.exec(vp.pathname);
        if (lf) {
          const user = authed(req);
          if (!user) { req.resume(); return json(res, 401, { error: "UNAUTHORIZED" }); }
          const d = league.ludogram(decodeURIComponent(lf[1]!));
          const mod = store.rolesOf(user.id).some((r) => r.kind === "platform_admin" || r.kind === "league_moderator");
          const teacherOf = (t: string, l: string) => { const st = schools.schoolStudentByUserId(l); return !!st && confirmedTeacher(store, t, st.schoolId); };
          if (!d || !mayReadDraft(d, user.id, mod, teacherOf)) { req.resume(); return json(res, 404, { error: "NO_DRAFT" }); }
          if (lf[2] === "file" && req.method === "POST") {
            if (d.ownerId !== user.id) { req.resume(); return json(res, 403, { error: "FORBIDDEN" }); }
            const name = cleanFileName(req.headers["x-file-name"]);
            if (!/\.(html?|zip)$/i.test(name)) { req.resume(); return json(res, 400, { error: "TYPE_NOT_ALLOWED" }); }
            const dir = mediaDir();
            const r = await receiveFile(req, dir, /\.zip$/i.test(name) ? LUDO_LIMITS.zip : LUDO_LIMITS.html);
            if ("error" in r) return json(res, r.error === "TOO_LARGE" ? 413 : 400, { error: r.error });
            const check = ludoPreflight(name, fs.readFileSync(r.tmp));
            const file = `ludo-${r.sha256}.${/\.zip$/i.test(name) ? "zip" : "html"}`;
            try { await persistMediaFile(dir, r.tmp, file, /\.zip$/i.test(name) ? "application/zip" : "text/html", r.sha256); }
            catch { return json(res, 502, { error: "STORAGE_UPLOAD_FAILED" }); }
            const next = addLudoRevision(league, d, { name, bytes: r.bytes, sha256: r.sha256, file, check, at: Date.now() });
            audit.add({ actorId: user.id, action: "league.ludogram.upload", targetType: "ludogram", targetId: d.id, meta: { bytes: r.bytes, ok: check.ok } });
            return json(res, 201, { revision: { rev: next.files.at(-1)!.rev, name, bytes: r.bytes, check } });
          }
          const rev = Number(vp.searchParams.get("rev") ?? d.files.at(-1)?.rev ?? 0);
          const f = d.files.find((x) => x.rev === rev);
          if (!f) return json(res, 404, { error: "NO_FILE" });
          if (lf[2] === "preview" && req.method === "GET") return json(res, 200, { url: ludoPreviewPath(d.id, f.rev) });
          if (lf[2] === "package" && req.method === "GET") {
            if (d.ownerId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
            const roster = schools.schoolStudentByUserId(user.id);
            const minor = roster ? roster.ageBand < 18 : isUnder18(user.birthYear, user.birthMonth);
            if (draftProblems(d, minor).length) return json(res, 409, { error: "NOT_READY" });
            const dir = mediaDir(); const fp = nodePath.join(dir, f.file);
            if (!fs.existsSync(fp) && !(await ensureMediaFile(dir, f.file))) return json(res, 404, { error: "NOT_FOUND" });
            const zip = writeZip(ludoPackage(d, { name: f.name, data: fs.readFileSync(fp) }, user.displayName));
            res.writeHead(200, { "content-type": "application/zip", "content-length": String(zip.length), "content-disposition": `attachment; filename="ludogram-gici-v${f.rev}.zip"`, "x-content-type-options": "nosniff", "cache-control": "no-store" });
            res.end(zip);
            return;
          }
          req.resume();
          return json(res, 405, { error: "METHOD_NOT_ALLOWED" });
        }
        // ---- a game build in the showcase (gamebuilds.ts): upload while on moderation, play under a signed path ----
        const gb = /^\/league\/showcase\/([^/]+)\/build$/.exec(vp.pathname);
        if (gb) {
          const user = authed(req);
          if (!user) { req.resume(); return json(res, 401, { error: "UNAUTHORIZED" }); }
          const p = league.project(decodeURIComponent(gb[1]!));
          const mod = store.rolesOf(user.id).some((r) => r.kind === "platform_admin" || r.kind === "league_moderator");
          const checker = !!p && (mod || (() => { const st = schools.schoolStudentByUserId(p.authorId); return !!st && confirmedTeacher(store, user.id, st.schoolId); })());
          if (!p || !p.isGame || (p.status !== "published" && p.authorId !== user.id && !checker)) { req.resume(); return json(res, 404, { error: "NO_PROJECT" }); }
          if (req.method === "GET") {
            if (!p.build) return json(res, 404, { error: "NO_BUILD" });
            return json(res, 200, { url: playPath(p.id, p.build.sha256) });
          }
          if (p.authorId !== user.id) { req.resume(); return json(res, 403, { error: "FORBIDDEN" }); }
          // a published game changes only through moderation: withdraw and send anew
          if (p.status !== "pending") { req.resume(); return json(res, 409, { error: "BUILD_ONLY_ON_MODERATION" }); }
          if (req.method === "DELETE") {
            league.putProject({ ...p, build: null });
            return json(res, 200, { build: null });
          }
          if (req.method !== "POST") { req.resume(); return json(res, 405, { error: "METHOD_NOT_ALLOWED" }); }
          const name = cleanFileName(req.headers["x-file-name"]);
          const isZip = /\.zip$/i.test(name);
          if (!isZip && !/\.html?$/i.test(name)) { req.resume(); return json(res, 400, { error: "TYPE_NOT_ALLOWED" }); }
          const dir = mediaDir();
          const r = await receiveFile(req, dir, isZip ? GAME_LIMITS.zip : GAME_LIMITS.html);
          if ("error" in r) return json(res, r.error === "TOO_LARGE" ? 413 : 400, { error: r.error });
          let check;
          if (isZip) { const fd = fs.openSync(r.tmp, "r"); try { check = checkGameBuild(name, fileSource(fd)); } finally { fs.closeSync(fd); } }
          else check = checkGameBuild(name, fs.readFileSync(r.tmp));
          if (!check.ok) { fs.rmSync(r.tmp, { force: true }); return json(res, 422, { error: "BUILD_REJECTED", check }); }
          const file = `game-${r.sha256}.${isZip ? "zip" : "html"}`;
          try { await persistMediaFile(dir, r.tmp, file, isZip ? "application/zip" : "text/html", r.sha256); }
          catch { fs.rmSync(r.tmp, { force: true }); return json(res, 502, { error: "STORAGE_UPLOAD_FAILED" }); }
          const build = { name, bytes: r.bytes, sha256: r.sha256, file, check, at: Date.now() };
          league.putProject({ ...p, build });
          audit.add({ actorId: user.id, action: "league.showcase.build", targetType: "project", targetId: p.id, meta: { bytes: r.bytes, engine: check.engine } });
          return json(res, 201, { build: buildView(build, true) });
        }
        const gp = /^\/game-play\/([^/]+)\/([0-9a-f]{16})\/(\d+)\/([A-Za-z0-9_-]+)\/(.*)$/.exec(vp.pathname);
        if (gp && (req.method === "GET" || req.method === "HEAD")) {
          const [, id, sha, expS, sg, relRaw] = gp;
          if (!checkPlay(id!, sha!, Number(expS), sg!)) return json(res, 403, { error: "BAD_SIGNATURE" });
          const b = league.project(id!)?.build;
          if (!b || !b.sha256.startsWith(sha!) || !/^game-[0-9a-f]{64}\.(zip|html)$/.test(b.file)) return json(res, 404, { error: "NOT_FOUND" });
          let rel = ""; try { rel = decodeURIComponent(relRaw ?? ""); } catch { return json(res, 404, { error: "NOT_FOUND" }); }
          const dir = mediaDir(); const fp = nodePath.join(dir, b.file);
          if (!fs.existsSync(fp) && !(await ensureMediaFile(dir, b.file))) return json(res, 404, { error: "NOT_FOUND" });
          let out;
          if (b.check.kind === "html") out = gameFile(b.check, fs.readFileSync(fp), null, rel);
          else {
            const fd = fs.openSync(fp, "r");
            try {
              const src = fileSource(fd);
              let entries = gameZipCache.get(b.sha256);
              if (!entries) { const list = readZipEntries(src); entries = Array.isArray(list) ? list : []; if (gameZipCache.size > 50) gameZipCache.clear(); gameZipCache.set(b.sha256, entries); }
              out = gameFile(b.check, src, entries, rel);
            } finally { fs.closeSync(fd); }
          }
          if (!out) return json(res, 404, { error: "NOT_FOUND" });
          res.writeHead(200, { ...GAME_HEADERS, "content-type": out.type, ...(out.encoding ? { "content-encoding": out.encoding } : {}), "content-length": String(out.data.length) });
          res.end(req.method === "HEAD" ? undefined : out.data);
          return;
        }
        const lp = /^\/ludo-preview\/([^/]+)\/(\d+)\/(\d+)\/([A-Za-z0-9_-]+)\/(.*)$/.exec(vp.pathname);
        if (lp && req.method === "GET") {
          const [, id, revS, expS, sg, relRaw] = lp;
          if (!checkLudoPreview(id!, Number(revS), Number(expS), sg!)) return json(res, 403, { error: "BAD_SIGNATURE" });
          const d = league.ludogram(id!);
          const f = d?.files.find((x) => x.rev === Number(revS));
          if (!d || !f) return json(res, 404, { error: "NOT_FOUND" });
          let rel = ""; try { rel = decodeURIComponent(relRaw ?? ""); } catch { return json(res, 404, { error: "NOT_FOUND" }); }
          const dir = mediaDir(); const fp = nodePath.join(dir, f.file);
          if (!/^ludo-[0-9a-f]{64}\.(zip|html)$/.test(f.file)) return json(res, 404, { error: "NOT_FOUND" });
          if (!fs.existsSync(fp) && !(await ensureMediaFile(dir, f.file))) return json(res, 404, { error: "NOT_FOUND" });
          const out = ludoPreviewFile(f.name, fs.readFileSync(fp), f.check, rel, ludoZipCache, f.sha256);
          if (!out) return json(res, 404, { error: "NOT_FOUND" });
          res.writeHead(200, { ...LUDO_PREVIEW_HEADERS, "content-type": out.type, "content-length": String(out.data.length) });
          res.end(out.data);
          return;
        }
        // ---- the photo of a league event: one picture, checked by its bytes, public like the event ----
        const ep = /^\/league\/events\/([^/]+)\/photo$/.exec(vp.pathname);
        if (ep && req.method === "POST") {
          const user = authed(req);
          const ev = league.event(decodeURIComponent(ep[1]!));
          if (!user) { req.resume(); return json(res, 401, { error: "UNAUTHORIZED" }); }
          if (!ev || !mayEditEvent(league, ev, user.id, store.rolesOf(user.id).some((r) => r.kind === "platform_admin" || r.kind === "league_moderator"))) { req.resume(); return json(res, 404, { error: "NO_EVENT" }); }
          const dir = mediaDir();
          const r = await receiveAsset(req, dir);
          if ("error" in r) return json(res, r.error === "TOO_LARGE" ? 413 : 400, { error: r.error === "NOT_AN_IMAGE_OR_CLIP" ? "NOT_AN_IMAGE" : r.error });
          if (!r.mime.startsWith("image/")) { fs.rmSync(r.tmp, { force: true }); return json(res, 400, { error: "NOT_AN_IMAGE" }); }
          const file = `event-${r.sha256}.${r.mime.split("/")[1] === "jpeg" ? "jpg" : r.mime.split("/")[1]}`;
          try { await persistMediaFile(dir, r.tmp, file, r.mime, r.sha256); }
          catch { return json(res, 502, { error: "STORAGE_UPLOAD_FAILED" }); }
          league.putEvent({ ...ev, photo: { id: r.sha256, mime: r.mime, file } });
          audit.add({ actorId: user.id, action: "league.event.photo", targetType: "event", targetId: ev.id, meta: { bytes: r.bytes, mime: r.mime } });
          return json(res, 200, { photo: `/league/event-photo/${r.sha256}` });
        }
        // ---- leadership profile photos: public, like the people page itself ----
        const leadership = /^\/media\/(leadership-[a-z]+\.jpg)$/.exec(vp.pathname);
        if (leadership && req.method === "GET") {
          const file = leadership[1]!;
          const fp = nodePath.join(mediaDir(), file);
          if (!fs.existsSync(fp)) return json(res, 404, { error: "NOT_FOUND" });
          return await serveMedia(req, res, { file, mime: "image/jpeg" } as unknown as LessonMedia, mediaDir());
        }
        const eg = /^\/league\/event-photo\/([0-9a-f]{64})$/.exec(vp.pathname);
        if (eg && req.method === "GET") {
          const photo = league.events().find((e) => e.photo?.id === eg[1] && e.status !== "draft")?.photo;
          if (!photo) return json(res, 404, { error: "NOT_FOUND" });
          return await serveMedia(req, res, { file: photo.file, mime: photo.mime } as unknown as LessonMedia, mediaDir());
        }
        const ag = /^\/lesson-asset\/([^/]+)\/([0-9a-f]{64})$/.exec(vp.pathname);
        if (ag && req.method === "GET") {
          const lessonId = decodeURIComponent(ag[1]!);
          if (!checkAssetSig(lessonId, ag[2]!, vp.searchParams)) return json(res, 403, { error: "BAD_SIGNATURE" });
          const rec = lessonAssets.get(lessonId, ag[2]!);
          if (!rec) return json(res, 404, { error: "NOT_FOUND" });
          return await serveMedia(req, res, { file: rec.file, mime: rec.mime } as unknown as LessonMedia, mediaDir());
        }
        const mm = /^\/media\/([^/]+)$/.exec(vp.pathname);
        if (mm && req.method === "GET") {
          const lessonId = decodeURIComponent(mm[1]!);
          if (!checkMediaSig(lessonId, vp.searchParams)) return json(res, 403, { error: "BAD_SIGNATURE" });
          const rec = packages.media.get(lessonId);
          if (!rec) return json(res, 404, { error: "NOT_FOUND" });
          return await serveMedia(req, res, rec, mediaDir());
        }
      }
      const b = await body(req);
      const u = new URL(req.url ?? "/", "http://x");
      const path = u.pathname;
      // OPS-3: per-request counter + error log, once per response
      res.on("finish", () => countRequest(req.method ?? "?", path, res.statusCode));
      // OPS-1: unauthenticated liveness probe for docker/k8s healthchecks
      if (path === "/healthz") return json(res, 200, { ok: true, region: process.env.REGION ?? (process.env.DEMO_MODE === "1" ? "in" : "us") });
      {
        const bearer = (req.headers.authorization ?? "").replace(/^Bearer /, "").trim();
        const sess = bearer ? sessionForToken(store, bearer) : undefined;
        if (sess?.scopes?.length && !agentMay(req.method ?? "GET", path, sess.scopes))
          return json(res, 403, { error: "SCOPE_DENIED" });
      }
      // Authoring tools are staff-only. The active narrative theme stays public:
      // the app shell paints it for every learner.
      const isAuthor = (id: string) => store.rolesOf(id).some((r) => r.kind === "teacher" || r.kind === "school_admin" || r.kind === "platform_admin");
      const teacherOnlyApi =
        path.startsWith("/course-importer") ||
        path.startsWith("/campaign-architect") ||
        (path.startsWith("/world-forge/") && path !== "/world-forge/theme");
      if (teacherOnlyApi) {
        const au = authed(req);
        if (!au) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!isAuthor(au.id)) return json(res, 403, { error: "NOT_TEACHER" });
      }
      {
        const fam = handleFamily({
          method: req.method ?? "GET", path, body: b as Record<string, unknown>, user: authed(req),
          store, schools, courses, progress, messaging,
        });
        if (fam) return json(res, fam.status, fam.body);
      }
      if (req.method === "GET" && path === "/disciplines") return json(res, 200, { disciplines: listDisciplines() });
      {
        const user = authed(req);
        const isCourseTeacher = (userId: string, courseId: string) =>
          courses.courseById(courseId)?.ownerUserId === userId
          || store.rolesOf(userId).some((r) => r.kind === "teacher" && r.scope?.courseId === courseId);
        const st = handleStudio({
          method: req.method ?? "GET", path, query: u.searchParams, body: b as Record<string, unknown>, user, store: studio,
          course: (id) => courses.courseById(id),
          defaultCourse: (userId) => campCourse(userId, null),
          isEnrolled: (userId, courseId) => courses.enrollmentsOf(userId).some((e) => e.courseId === courseId && e.status !== "dropped"),
          isCourseTeacher,
          nameOf: (id) => store.userById(id)?.displayName ?? "Однокурсник",
          peerText: (userId) => messagingAllows(schools, userId, "peer").ok,
          // fixed amounts, awarded here and nowhere else; a studio action also keeps the streak alive
          earn: (userId, kind, ref) => { awardXp(gamify, userId, kind, ref); if (userId === user?.id) touchStreak(streakOf(gamify, userId)); },
        });
        // onboarding step 3: the first work shown in the Atelier
        if (st && req.method === "POST" && path === "/studio/works" && st.status < 300 && user)
          unifiedLoop.completeOnboardingStep(user.id, "creative_sandbox", unifiedDeps);
        if (st) return json(res, st.status, st.body);
        const wb = handleWorkbench({
          method: req.method ?? "GET", path, body: b as Record<string, unknown>, user, store: workbench,
          discipline: (userId) => disciplineOfCourse(courses.courseById(campCourse(userId, null))),
          earn: (userId, ref) => { awardXp(gamify, userId, "craft_round", ref); touchStreak(streakOf(gamify, userId)); },
          xpPerRound: XP.craft_round,
        });
        if (wb) return json(res, wb.status, wb.body);

        // ---- League: partners, opportunities, applications, showcase ----
        // League staff are appointed by a platform admin and get the moderator role only.
        if (req.method === "POST" && path === "/league/moderators") {
          if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
          if (!store.rolesOf(user.id).some((r) => r.kind === "platform_admin")) return json(res, 403, { error: "FORBIDDEN" });
          const target = store.userById(String(b.userId ?? ""));
          if (!target) return json(res, 404, { error: "USER_NOT_FOUND" });
          if (isUnder18(target.birthYear, target.birthMonth) || schools.schoolStudentByUserId(target.id)) return json(res, 400, { error: "ADULTS_ONLY" });
          if (!store.rolesOf(target.id).some((r) => r.kind === "league_moderator")) store.putRole({ userId: target.id, kind: "league_moderator", scope: {} });
          audit.add({ actorId: user.id, action: "league.moderator.grant", targetType: "user", targetId: target.id, meta: {} });
          return json(res, 200, { ok: true });
        }
        const leagueCtx: LeagueCtx = {
          method: req.method ?? "GET", path, query: u.searchParams, body: b as Record<string, unknown>, user, store: league,
          person: (id) => {
            const p = store.userById(id);
            if (!p) return undefined;
            // a roster learner has an age band, not a birth date; an adult registered with a birth year
            const roster = schools.schoolStudentByUserId(id);
            if (roster) return { name: p.displayName, age: roster.ageBand, minor: roster.ageBand < 18 };
            const minor = isUnder18(p.birthYear, p.birthMonth);
            const nowD = new Date();
            const age = p.birthYear ? Math.floor(((nowD.getUTCFullYear() - p.birthYear) * 12 + (nowD.getUTCMonth() + 1 - (p.birthMonth ?? 12))) / 12) : null;
            return { name: p.displayName, age, minor };
          },
          isModerator: (id) => store.rolesOf(id).some((r) => r.kind === "platform_admin" || r.kind === "league_moderator"),
          isTeacher: (id) => store.rolesOf(id).some((r) => r.kind === "teacher"),
          isTeacherOf: (teacherId, learnerId) => {
            const st = schools.schoolStudentByUserId(learnerId);
            return !!st && confirmedTeacher(store, teacherId, st.schoolId);
          },
          onPartnerApproved: (ownerUserId) => {
            if (!store.rolesOf(ownerUserId).some((r) => r.kind === "sponsor")) store.putRole({ userId: ownerUserId, kind: "sponsor", scope: {} });
            audit.add({ actorId: user?.id ?? "", action: "league.partner.approve", targetType: "user", targetId: ownerUserId, meta: {} });
          },
        };
        // the site's pages are edited by the platform admin and by the league's moderators
        const platformAdmin = !!user && store.rolesOf(user.id).some((r) => r.kind === "platform_admin" || r.kind === "league_moderator");
        const site = handleSiteContent({ method: req.method ?? "GET", path, body: b as Record<string, unknown>, ...(user ? { userId: user.id } : {}), platformAdmin, store: league });
        if (site) return json(res, site.status, site.body);
        if (path === "/site/admin/uploads" && req.method === "POST") {
          if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
          if (!platformAdmin) return json(res, 403, { error: "FORBIDDEN", message: "Загрузка доступна администратору платформы и модераторам лиги." });
          const mime = typeof b.contentType === "string" ? b.contentType : "";
          const size = Number(b.size);
          if (!["image/jpeg", "image/png", "image/webp"].includes(mime) || !Number.isSafeInteger(size) || size < 12 || size > 5 * 1024 * 1024)
            return json(res, 400, { error: "BAD_IMAGE", message: "Выберите JPG, PNG или WebP размером не более 5 МБ." });
          const image = newSiteImage(user.id, mime, size);
          try {
            const uploadURL = await signedSiteImageUpload(image.id);
            league.putSiteImage(image);
            return json(res, 201, { uploadURL, objectPath: `/site/image/${image.id}`, id: image.id });
          } catch {
            return json(res, 503, { error: "IMAGE_STORAGE_UNAVAILABLE", message: "Не удалось подготовить загрузку изображения. Попробуйте ещё раз." });
          }
        }
        const completeSiteUpload = /^\/site\/admin\/uploads\/([a-f0-9-]{36})\/complete$/.exec(path);
        if (completeSiteUpload && req.method === "POST") {
          if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
          if (!platformAdmin) return json(res, 403, { error: "FORBIDDEN", message: "Загрузка доступна администратору платформы и модераторам лиги." });
          const image = league.siteImage(completeSiteUpload[1]!);
          if (!image || image.owner !== user.id) return json(res, 404, { error: "UPLOAD_NOT_FOUND" });
          const mime = await verifyUploadedSiteImage(image.id);
          if (!mime) return json(res, 422, { error: "INVALID_IMAGE", message: "Файл не является корректным изображением JPG, PNG или WebP либо превышает 5 МБ." });
          const ready = { ...image, mime, ready: true };
          league.putSiteImage(ready);
          return json(res, 200, { image: `/site/image/${image.id}` });
        }
        const previewSiteUpload = /^\/site\/admin\/uploads\/([a-f0-9-]{36})\/preview$/.exec(path);
        if (previewSiteUpload && req.method === "GET") {
          if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
          if (!platformAdmin) return json(res, 403, { error: "FORBIDDEN" });
          const image = league.siteImage(previewSiteUpload[1]!);
          if (!image?.ready) return json(res, 404, { error: "UPLOAD_NOT_FOUND" });
          try { return json(res, 200, { previewUrl: await signedSiteImagePreview(image.id) }); }
          catch { return json(res, 503, { error: "IMAGE_STORAGE_UNAVAILABLE", message: "Не удалось открыть предпросмотр изображения." }); }
        }
        const siteImageRoute = /^\/site\/image\/([a-f0-9-]{36})$/.exec(path);
        if (siteImageRoute && req.method === "GET") {
          const image = league.siteImage(siteImageRoute[1]!);
          if (!image?.ready) return json(res, 404, { error: "NOT_FOUND" });
          const visible = ["home", "learn", "practice", "jobs", "showcase", "events", "people", "base", "help", "partners"]
            .some((page) => {
              const doc = league.siteDocument(page);
              return !!doc && (doc.published.blocks.some((block) => block.image === `/site/image/${image.id}`) ||
                Object.entries(doc.published.fields).some(([key, value]) => /(?:Image|Poster)$/i.test(key) && value === `/site/image/${image.id}`));
            });
          if (!platformAdmin && !visible) return json(res, 404, { error: "NOT_FOUND" });
          const stored = await readSiteImage(image.id);
          if (!stored) return json(res, 404, { error: "NOT_FOUND" });
          res.writeHead(200, { "content-type": image.mime, "content-length": stored.bytes.length, "cache-control": platformAdmin ? "private, no-store" : "public, max-age=3600", "x-content-type-options": "nosniff" });
          res.end(stored.bytes);
          return;
        }
        // people and help first: the league handler answers every other /league path
        const lg = handleLudograms(leagueCtx) ?? handleLeagueCommunity(leagueCtx) ?? handleLeagueEvents(leagueCtx) ?? handleLeague(leagueCtx);
        if (lg) return json(res, lg.status, lg.body);

        // ---- the teacher's side of the Studio ----
        const overviewRoute = /^\/courses\/([^/]+)\/studio-overview$/.exec(path);
        if (overviewRoute && req.method === "GET") {
          const c = courses.courseById(overviewRoute[1]!);
          if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
          if (!c || !isCourseTeacher(user.id, c.id)) return json(res, 403, { error: "FORBIDDEN" });
          const d = disciplineOfCourse(c);
          const learners = courses.enrollmentsByCourse(c.id).filter((e) => e.status !== "dropped")
            .map((e) => ({ id: e.userId, name: store.userById(e.userId)?.displayName ?? "Learner" }));
          return json(res, 200, studioOverview({
            courseId: c.id, courseTitle: c.title, discipline: d ? disciplineInfo(d) : null, learners,
            works: studio.works(), critiques: studio.critiques(), briefs: studio.briefs(),
            stars: (id) => trainingCamp.buildConstellation(id, c.id, courses, progress).nodes,
            records: (id) => workbench.recordsOf(id), now: Date.now(),
          }));
        }
        // One field, merged on the server: PUT /courses/:id/tags replaces the whole tag map,
        // so a client that only wants to set the discipline would wipe board and grade.
        const disciplineRoute = /^\/courses\/([^/]+)\/discipline$/.exec(path);
        if (disciplineRoute && req.method === "PUT") {
          const c = courses.courseById(disciplineRoute[1]!);
          if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
          if (!c || c.ownerUserId !== user.id) return json(res, 403, { error: "NOT_OWNER" });
          const next = { ...(c.curriculumTags ?? {}) };
          if (b.discipline === null || b.discipline === "") delete next.discipline;
          else if (isDisciplineId(b.discipline)) next.discipline = b.discipline;
          else return json(res, 400, { error: "BAD_DISCIPLINE" });
          const updated = setCurriculumTags(courses, c.id, user.id, next);
          audit.add({ actorId: user.id, action: "courses.discipline", targetType: "course", targetId: c.id, meta: { discipline: next.discipline ?? null } });
          return json(res, 200, { courseId: c.id, curriculumTags: updated.curriculumTags, discipline: disciplineOfCourse(updated) });
        }
      }
      {
        const user = authed(req);
        const pres = handlePresenters({
          method: req.method ?? "GET", path, body: b as Record<string, unknown>, user,
          isTeacher: !!user && isAuthor(user.id),
          ownsCourse: (id) => courses.courseById(id)?.ownerUserId === user?.id,
          store: presenters,
        });
        if (pres) return json(res, pres.status, pres.body);
      }
      // OPS-3: Prometheus scrape + school-admin audit tail
      if (req.method === "GET" && path === "/metrics") {
        res.writeHead(200, { "content-type": "text/plain; version=0.0.4" });
        return res.end(prometheus());
      }
      if ((req.method === "GET" || req.method === "POST") && path === "/auth/initial-platform-admin") {
        const claimant = authed(req);
        if (!claimant) return json(res, 401, { error: "UNAUTHORIZED" });
        const initialAdminId = process.env.INITIAL_PLATFORM_ADMIN_USER_ID?.trim() ?? "";
        const designated = /^[a-f0-9-]{36}$/i.test(initialAdminId) && claimant.id === initialAdminId;
        const alreadyHasAdmin = store.rolesAll().some((role) => role.kind === "platform_admin");
        if (req.method === "GET") return json(res, 200, { eligible: designated && !alreadyHasAdmin });
        if (!designated) return json(res, 403, { error: "FORBIDDEN" });
        if (alreadyHasAdmin) return json(res, 409, { error: "INITIAL_ADMIN_ALREADY_ASSIGNED" });
        store.putRole({ userId: claimant.id, kind: "platform_admin", scope: {} });
        audit.add({ actorId: claimant.id, action: "platform_admin.initial_grant", targetType: "user", targetId: claimant.id, meta: {} });
        return json(res, 200, { ok: true });
      }
      if (req.method === "GET" && path === "/admin/audit") {
        const user = authed(req);
        const isAdmin = user && store.rolesOf(user.id).some((r) => r.kind === "school_admin" || r.kind === "platform_admin");
        if (!isAdmin) return json(res, 403, { error: "FORBIDDEN" });
        return json(res, 200, { entries: audit.list(Number(u.searchParams.get("limit")) || 200) });
      }
      if (req.method === "POST" && path === "/auth/register") {
        const region = String(b.region) as Region;
        if (!REGIONS.includes(region)) return json(res, 400, { error: "BAD_REGION" });
        if (wrongRegion(region)) return json(res, 400, { error: "WRONG_REGION" });
        // password policy on the adult path too — same floor as /auth/activate (muse #79)
        if (String(b.password ?? "").length < 8) return json(res, 400, { error: "BAD_PASSWORD" });
        const regBad = registrationError({ email: b.email, displayName: b.displayName, birthYear: b.birthYear });
        if (regBad) return json(res, 400, regBad);
        const user = register(store, {
          region, email: String(b.email ?? ""), displayName: String(b.displayName ?? ""),
          password: String(b.password ?? ""), birthYear: (b.birthYear as number) ?? null,
          ...(b.birthMonth !== undefined ? { birthMonth: b.birthMonth as number } : {}),
          ...(b.locale !== undefined ? { locale: String(b.locale) } : {}), roles: b.roles as never,
        });
        audit.add({ actorId: user.id, action: "auth.register", targetType: "user", targetId: user.id, meta: { region } });
        return json(res, 201, { user: publicUser(user, true) });
      }
      if (req.method === "POST" && path === "/auth/login") {
        const loginRegion = String(b.region) as Region;
        if (REGIONS.includes(loginRegion) && wrongRegion(loginRegion)) return json(res, 400, { error: "WRONG_REGION" });
        // D-1: progressive delay after consecutive failures on this account.
        const fk = failKey(String(b.region), String(b.email ?? ""));
        const f = loginFails.get(fk);
        if (f && Date.now() < f.nextAt)
          return json(res, 429, { error: "TOO_MANY_ATTEMPTS", retryAfterSec: Math.ceil((f.nextAt - Date.now()) / 1000) });
        try {
          const { token, user } = login(store, String(b.region) as Region, String(b.email ?? ""), String(b.password ?? ""), schools);
          // (consent gate lives inside issueSession — no second check here, muse #79)
          loginFails.delete(fk); // success resets the counter
          audit.add({ actorId: user.id, action: "auth.login", targetType: "user", targetId: user.id, meta: {} });
          return json(res, 200, { token, user: publicUser(user, true) });
        } catch (e) {
          if ((e as Error).message === "BAD_CREDENTIALS")
            audit.add({ actorId: null, action: "auth.login_failed", targetType: "email", targetId: String(b.email ?? ""), meta: { region: String(b.region) } });
          // Only failures against an EXISTING account count — an unknown
          // email has nothing to protect (the IP rate limit still applies)
          // and must not pre-poison a future registration's first login.
          if ((e as Error).message === "BAD_CREDENTIALS" && store.userByEmail(String(b.region) as Region, String(b.email ?? ""))) {
            const count = (f?.count ?? 0) + 1;
            loginFails.set(fk, { count, nextAt: Date.now() + failDelay(count) });
          }
          throw e;
        }
      }
      if (req.method === "POST" && path === "/auth/logout") {
        const token = (req.headers.authorization ?? "").replace(/^Bearer /, "").trim();
        const user = authed(req);
        if (!user || !token) return json(res, 401, { error: "UNAUTHORIZED" });
        revokeSession(store, token);
        audit.add({ actorId: user.id, action: "auth.logout", targetType: "user", targetId: user.id, meta: {} });
        return json(res, 200, { ok: true });
      }
      // ---- demo mode: passwordless sign-in for the synthetic demo world ----
      if (req.method === "GET" && path === "/auth/demo") {
        if (!demoOn()) return json(res, 200, { enabled: false });
        return json(res, 200, { enabled: true, personas: demoPersonas(store, schools).map(({ email, name, role }) => ({ email, name, role })) });
      }
      if (req.method === "POST" && path === "/auth/demo") {
        if (!demoOn()) return json(res, 404, { error: "NOT_FOUND" });
        const email = String(b.email ?? "");
        // exact-match against the enumerated demo accounts — bind to persona.id so
        // a self-registered account in another region can never shadow the demo persona
        const persona = demoPersonas(store, schools).find((p) => p.email === email);
        const user = persona ? store.userById(persona.id) : undefined;
        if (!user) return json(res, 403, { error: "FORBIDDEN" });
        const { token } = issueSession(store, user, user.regionCode, schools);
        // demo student sees every published course of the region at once
        if (store.rolesOf(user.id).some((r) => r.kind === "student"))
          for (const c of courses.catalog({ region: user.regionCode })) {
            const ex = courses.enrollmentOf(user.id, c.id);
            if (!ex) enroll(courses, user.id, c.id, user.regionCode);
            else if (ex.status === "dropped") courses.putEnrollment({ ...ex, status: "active" });
          }
        audit.add({ actorId: user.id, action: "auth.demo", targetType: "user", targetId: user.id, meta: {} });
        return json(res, 200, { token, user: publicUser(user, true) });
      }
      // ---- S-1 school accounts (реш. 247 / ADR-S) ----
      if (req.method === "POST" && path === "/auth/activate") {
        // first login for a roster-created school account: one-time 8-char code → set password
        const st = schools.schoolStudentByCode(String(b.code ?? ""));
        if (!st) return json(res, 400, { error: "BAD_CODE" });
        if (!st.firstLoginCodeHash || (st.firstLoginExpiresAt ?? 0) < Date.now()) return json(res, 400, { error: "CODE_EXPIRED" });
        const user = store.userById(st.userId);
        if (!user) return json(res, 400, { error: "BAD_CODE" });
        const pwd = String(b.password ?? "");
        if (pwd.length < 8) return json(res, 400, { error: "BAD_PASSWORD" });
        // password is set + code burned even when the consent gate is closed —
        // the account exists, only the session is refused (ADR-S D7-3)
        store.updateUser({ ...user, passwordHash: hashPassword(pwd) });
        schools.putSchoolStudent({ ...st, firstLoginCodeHash: null, firstLoginExpiresAt: null });
        checkBaseConsent(schools, user);
        const { token } = issueSession(store, user, user.regionCode, schools);
        return json(res, 200, { token, user: publicUser(user, true) });
      }
      if (path === "/schools" || path.startsWith("/schools/")) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const seg = path.split("/"); // /schools/:sid/...
        if (req.method === "GET" && seg.length === 2) {
          const roles = store.rolesOf(user.id);
          const platform = roles.some((r) => r.kind === "platform_admin");
          const list = schools.schools().filter((s) => platform || isSchoolStaff(roles, s.id));
          return json(res, 200, { schools: list });
        }
        if (req.method === "POST" && seg.length === 2) {
          // only a platform admin may create a school (claude #79 🔴1) — school_admin
          // goes to the named school admin (or the creator) from there
          if (!store.rolesOf(user.id).some((r) => r.kind === "platform_admin"))
            return json(res, 403, { error: "FORBIDDEN" });
          const id = uuid();
          const region = String(b.region ?? user.regionCode) as Region;
          schools.putSchool({ id, name: String(b.name ?? ""), region, contractFlags: { requireBaseConsent: region === "in", ...(b.contractFlags as object ?? {}) }, createdAt: Date.now() });
          store.putRole({ userId: b.adminUserId ? String(b.adminUserId) : user.id, kind: "school_admin", scope: { schoolId: id } });
          return json(res, 201, { school: schools.schoolById(id) });
        }
        const school = schools.schoolById(seg[2] ?? "");
        if (!school) return json(res, 404, { error: "NO_SCHOOL" });
        if (!isSchoolStaff(store.rolesOf(user.id), school.id)) return json(res, 403, { error: "NOT_STAFF" });
        if (req.method === "GET" && seg.length === 3)
          return json(res, 200, { school, classes: schools.classGroupsOfSchool(school.id) });
        if (req.method === "PUT" && seg[3] === "flags" && seg.length === 4) {
          // contractFlags are terms of the school↔platform contract (реш. 247), not school
          // settings — sensitive keys move only by platform_admin (muse #79); every change audited
          const SENSITIVE_FLAGS = new Set(["syncStudentData", "homeWebAccess", "requireBaseConsent", "demo"]);
          const keys = Object.keys((b.flags as object) ?? {});
          const roles = store.rolesOf(user.id);
          const isPlatform = roles.some((r) => r.kind === "platform_admin");
          const isAdmin = roles.some((r) => r.kind === "school_admin" && r.scope.schoolId === school.id);
          const sensitive = keys.some((k) => SENSITIVE_FLAGS.has(k));
          if (sensitive ? !isPlatform : !isAdmin)
            return json(res, 403, { error: sensitive ? "PLATFORM_ONLY" : "NOT_STAFF" });
          schools.putSchool({ ...school, contractFlags: { ...school.contractFlags, ...(b.flags as object ?? {}) } });
          audit.add({ actorId: user.id, action: "school.flags", targetType: "school", targetId: school.id, meta: { flags: keys } });
          return json(res, 200, { school: schools.schoolById(school.id) });
        }
        if (req.method === "PUT" && seg[3] === "reminder-policy" && seg.length === 4) {
          // muse #87 🟠: the S-8 school policy is a REAL field — set by the school's
          // own admin (or platform_admin), next to contract flags, audited.
          const roles = store.rolesOf(user.id);
          const canSet = roles.some((r) => r.kind === "platform_admin" || (r.kind === "school_admin" && r.scope.schoolId === school.id));
          if (!canSet) return json(res, 403, { error: "NOT_STAFF" });
          const p = (b.policy ?? {}) as Record<string, unknown>;
          const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
          const quietFrom = p.quietFrom !== undefined ? String(p.quietFrom) : undefined;
          const quietTo = p.quietTo !== undefined ? String(p.quietTo) : undefined;
          if ((quietFrom && !HHMM.test(quietFrom)) || (quietTo && !HHMM.test(quietTo)))
            return json(res, 400, { error: "BAD_POLICY" });
          const reminderPolicy: SchoolReminderPolicy = {
            allowed: p.allowed !== false,
            ...(quietFrom ? { quietFrom } : {}), ...(quietTo ? { quietTo } : {}),
            ...(p.maxPerDay !== undefined ? { maxPerDay: Math.min(10, Math.max(1, Math.floor(Number(p.maxPerDay) || 3))) } : {}),
          };
          schools.putSchool({ ...school, reminderPolicy });
          audit.add({ actorId: user.id, action: "school.reminder_policy", targetType: "school", targetId: school.id, meta: { allowed: reminderPolicy.allowed } });
          return json(res, 200, { school: schools.schoolById(school.id) });
        }
        if (req.method === "PUT" && seg[3] === "programs" && seg.length === 4) {
          // IN-1: the boards this school offers — school_admin only, audited.
          const roles = store.rolesOf(user.id);
          const canSet = roles.some((r) => r.kind === "platform_admin" || (r.kind === "school_admin" && r.scope.schoolId === school.id));
          if (!canSet) return json(res, 403, { error: "NOT_STAFF" });
          const list = Array.isArray(b.programs) ? (b.programs as unknown[]).map(String) : null;
          if (!list || list.some((x) => !isBoard(x))) return json(res, 400, { error: "BAD_PROGRAM" });
          schools.putSchool({ ...school, programs: [...new Set(list)] });
          audit.add({ actorId: user.id, action: "school.programs", targetType: "school", targetId: school.id, meta: { programs: list } });
          return json(res, 200, { school: schools.schoolById(school.id) });
        }
        if (req.method === "PUT" && seg[3] === "students" && seg[5] === "program" && seg.length === 6) {
          // IN-1: assign a student's program — school_admin or the student's
          // class teacher; must be a board the school actually offers.
          const st = schools.schoolStudentByUserId(seg[4] ?? "");
          if (!st || st.schoolId !== school.id) return json(res, 404, { error: "NO_STUDENT" });
          const roles = store.rolesOf(user.id);
          const isAdmin = roles.some((r) => r.kind === "platform_admin" || (r.kind === "school_admin" && r.scope.schoolId === school.id));
          const isClassTeacher = !!st.classId && (schools.classGroupById(st.classId)?.teacherIds ?? []).includes(user.id);
          if (!isAdmin && !isClassTeacher) return json(res, 403, { error: "NOT_STAFF" });
          const prog = b.program === null ? null : String(b.program ?? "");
          if (prog !== null && !isBoard(prog)) return json(res, 400, { error: "BAD_PROGRAM" });
          if (prog !== null && (school.programs ?? []).length > 0 && !school.programs!.includes(prog))
            return json(res, 400, { error: "PROGRAM_NOT_OFFERED" });
          schools.putSchoolStudent({ ...st, program: prog });
          audit.add({ actorId: user.id, action: "student.program", targetType: "user", targetId: st.userId, meta: { program: prog } });
          return json(res, 200, { student: { userId: st.userId, program: prog } });
        }
        // IN-12: soft daily use policy — a REAL school field, set by the school's
        // own admin (or platform_admin), audited; limits are advisory, never blocks.
        if (req.method === "PUT" && seg[3] === "use-policy" && seg.length === 4) {
          const roles = store.rolesOf(user.id);
          const canSet = roles.some((r) => r.kind === "platform_admin" || (r.kind === "school_admin" && r.scope.schoolId === school.id));
          if (!canSet) return json(res, 403, { error: "NOT_STAFF" });
          const p = checkPolicy(b.policy);
          if (typeof p === "string") return json(res, 400, { error: p });
          schools.putSchool({ ...school, usePolicy: p });
          audit.add({ actorId: user.id, action: "school.use_policy", targetType: "school", targetId: school.id, meta: { ...p } });
          return json(res, 200, { school: schools.schoolById(school.id) });
        }
        if (req.method === "POST" && seg[3] === "classes" && seg.length === 4) {
          // teacherIds is caller-supplied. Only a confirmed teacher of THIS school
          // may be listed — an arbitrary adult must not land in a lesson thread
          // with minors. The creator may name themselves before the role exists.
          const teacherIds = Array.isArray(b.teacherIds)
            ? [...new Set((b.teacherIds as unknown[]).map(String))]
            : [user.id];
          const bad = teacherIds.filter((id) => id !== user.id && !confirmedTeacher(store, id, school.id));
          if (user.status !== "active" || bad.length || (teacherIds.includes(user.id) && user.status !== "active"))
            return json(res, 400, { error: "BAD_TEACHER", teacherIds: bad.length ? bad : [user.id] });
          if (!confirmedTeacher(store, user.id, school.id))
            store.putRole({ userId: user.id, kind: "teacher", scope: { schoolId: school.id } });
          const g: ClassGroup = { id: uuid(), schoolId: school.id, name: String(b.name ?? ""), teacherIds, courseIds: Array.isArray(b.courseIds) ? b.courseIds.map(String) : [] };
          schools.putClassGroup(g);
          audit.add({ actorId: user.id, action: "class.teachers", targetType: "class", targetId: g.id, meta: { teacherIds } });
          return json(res, 201, { class: g });
        }
        if (req.method === "POST" && seg[3] === "teachers" && seg[5] === "confirm" && seg.length === 6) {
          const roles = store.rolesOf(user.id);
          const can = roles.some((r) => r.kind === "platform_admin" || (r.kind === "school_admin" && r.scope.schoolId === school.id));
          if (!can) return json(res, 403, { error: "NOT_STAFF" });
          const target = store.userById(seg[4] ?? "");
          if (!target) return json(res, 404, { error: "NO_USER" });
          const pending = store.rolesOf(target.id).some((r) => r.kind === "teacher_pending");
          if (!pending) return json(res, 400, { error: "NOT_PENDING" });
          store.putRole({ userId: target.id, kind: "teacher", scope: { schoolId: school.id } });
          audit.add({ actorId: user.id, action: "teacher.confirm", targetType: "user", targetId: target.id, meta: { schoolId: school.id } });
          return json(res, 200, { userId: target.id, role: "teacher", schoolId: school.id });
        }
        // ---- IN-2 class teams & team quests (staff side) ----
        // quests are credited by TEAM SUM only — views below never expose
        // per-student counters (no rankings), and stay inside the class.
        if (seg[3] === "classes" && seg.length >= 5) {
          const cls = schools.classGroupById(seg[4] ?? "");
          if (!cls || cls.schoolId !== school.id) return json(res, 404, { error: "NO_CLASS" });
          const isClassTeacher = cls.teacherIds.includes(user.id);
          const isSchoolAdmin = store.rolesOf(user.id).some((r) => r.kind === "platform_admin" || (r.kind === "school_admin" && r.scope.schoolId === school.id));
          if (!isClassTeacher && !isSchoolAdmin) return json(res, 403, { error: "NOT_STAFF" });
          const rosterIds = new Set(schools.schoolStudentsOfSchool(school.id).filter((s) => s.classId === cls.id).map((s) => s.userId));
          // ---- V-11 homework (class staff side): create / list / per-student view / review ----
          if (seg[5] === "homework") {
            const hw = schools.homework;
            const lessonTitle = (a: Assignment) => (a.courseId && a.lessonId ? courses.courseById(a.courseId)?.lessons.find((l) => l.id === a.lessonId)?.title ?? null : null);
            if (req.method === "POST" && seg.length === 6) {
              const r = checkAssignment(b, cls.courseIds, (c, l) => !!courses.courseById(c)?.lessons.some((x) => x.id === l));
              if ("error" in r) return json(res, 400, { error: r.error });
              const a: Assignment = { id: uuid(), schoolId: school.id, classId: cls.id, createdByUserId: user.id, createdAt: Date.now(), ...r.ok };
              hw.putAssignment(a);
              audit.add({ actorId: user.id, action: "homework.create", targetType: "class", targetId: cls.id, meta: { id: a.id, kind: a.kind } });
              return json(res, 201, { assignment: a });
            }
            if (req.method === "GET" && seg.length === 6)
              return json(res, 200, { assignments: hw.assignmentsOfClass(cls.id).map((a) => {
                const states = [...rosterIds].map((u) => hwState(a, u));
                return { ...a, lessonTitle: lessonTitle(a), done: states.filter((x) => x.status === "done").length,
                  toReview: states.filter((x) => x.status === "submitted").length, of: rosterIds.size };
              }) });
            const a = hw.assignmentById(seg[6] ?? "");
            if (!a || a.classId !== cls.id) return json(res, 404, { error: "NOT_FOUND" });
            if (req.method === "DELETE" && seg.length === 7) {
              hw.removeAssignment(a.id);
              audit.add({ actorId: user.id, action: "homework.delete", targetType: "class", targetId: cls.id, meta: { id: a.id } });
              return json(res, 200, { ok: true });
            }
            // per-student view — the class teacher only; «late» lives here and nowhere else
            if (req.method === "GET" && seg.length === 7)
              return json(res, 200, { assignment: { ...a, lessonTitle: lessonTitle(a) }, students: [...rosterIds].map((u) => {
                const st = hwState(a, u);
                return { userId: u, name: store.userById(u)?.displayName ?? "—", status: st.status,
                  late: hwLate(a, school.region, st.doneAt ?? st.sub?.submittedAt ?? null),
                  ...(st.sub ? { answer: st.sub.text, flagged: st.sub.flagged, comment: st.sub.teacherComment, submittedAt: st.sub.submittedAt } : {}) };
              }) });
            if (req.method === "POST" && seg.length === 8 && seg[7] === "review") {
              if (a.kind !== "custom") return json(res, 400, { error: "NOT_CUSTOM" });
              const sub = hw.submissionOf(a.id, String(b.userId ?? ""));
              if (!sub || !rosterIds.has(sub.userId)) return json(res, 404, { error: "NO_SUBMISSION" });
              const decision = String(b.decision ?? "");
              if (decision !== "accept" && decision !== "return") return json(res, 400, { error: "BAD_DECISION" });
              const next: HwSubmission = { ...sub, status: decision === "accept" ? "accepted" : "returned",
                teacherComment: String(b.comment ?? "").trim().slice(0, 1000) || null, reviewedAt: Date.now() };
              hw.putSubmission(next);
              const st = hwState(a, sub.userId); // accepted → the reward is minted now (once)
              audit.add({ actorId: user.id, action: "homework.review", targetType: "user", targetId: sub.userId, meta: { id: a.id, decision } });
              return json(res, 200, { status: st.status });
            }
            return json(res, 405, { error: "METHOD" });
          }
          // V-6: the class teacher sees the whole lesson-room chat of the class; reported first
          if (seg[5] === "room-chat" && req.method === "GET" && seg.length === 6) {
            const cutoff = Date.now() - ROOM_RETENTION_MS;
            const msgs = squad.room.ofClass(cls.id).filter((m) => m.createdAt >= cutoff);
            const name = (uid: string | null) => (uid ? store.userById(uid)?.displayName ?? "—" : null);
            const teamName = (tid: string) => teamQuests.teamsOfClass(cls.id).find((t) => t.id === tid)?.name ?? null;
            return json(res, 200, { messages: [...msgs.filter((m) => m.reported), ...msgs.filter((m) => !m.reported)].map((m) => ({
              id: m.id, team: teamName(m.teamId), lessonId: m.lessonId, author: name(m.authorUserId),
              ...(m.companionId ? { companionId: m.companionId, tag: "ИИ-спутник" } : {}), phraseId: m.phraseId, reported: m.reported, at: m.createdAt })) });
          }
          // V-4: class teacher/admin sets the class's courses; students are enrolled on their next request
          if (seg[5] === "courses" && seg.length === 6) {
            if (req.method !== "PUT") return json(res, 405, { error: "METHOD" });
            const r = checkClassCourses(b.courseIds, courses);
            if ("error" in r) return json(res, 400, { error: r.error });
            const before = cls.courseIds;
            schools.putClassGroup({ ...cls, courseIds: r.ids });
            audit.add({ actorId: user.id, action: "class.courses", targetType: "class", targetId: cls.id, meta: { added: r.ids.filter((x) => !before.includes(x)), removed: before.filter((x) => !r.ids.includes(x)) } });
            return json(res, 200, { class: schools.classGroupById(cls.id) });
          }
          if (seg[5] === "teams") {
            if (req.method === "POST" && seg.length === 6) {
              const members = (Array.isArray(b.memberUserIds) ? b.memberUserIds : []).map(String);
              if (members.length === 0) return json(res, 400, { error: "BAD_MEMBERS" });
              const bad = members.find((m) => !rosterIds.has(m));
              if (bad) return json(res, 400, { error: "BAD_MEMBER", userId: bad });
              const t: ClassTeam = { id: uuid(), schoolId: school.id, classId: cls.id, name: String(b.name ?? "").slice(0, 80), memberUserIds: [...new Set(members)], createdAt: Date.now() };
              teamQuests.putTeam(t);
              audit.add({ actorId: user.id, action: "class.team", targetType: "class", targetId: cls.id, meta: { teamId: t.id, members: t.memberUserIds.length } });
              return json(res, 201, { team: t });
            }
            if (req.method === "GET" && seg.length === 6)
              return json(res, 200, { teams: teamQuests.teamsOfClass(cls.id) });
            const t = teamQuests.teamById(seg[6] ?? "");
            if (!t || t.classId !== cls.id) return json(res, 404, { error: "NO_TEAM" });
            if (req.method === "PUT" && seg.length === 7) {
              const members = b.memberUserIds === undefined ? t.memberUserIds : (Array.isArray(b.memberUserIds) ? b.memberUserIds : []).map(String);
              const bad = members.find((m) => !rosterIds.has(m));
              if (bad) return json(res, 400, { error: "BAD_MEMBER", userId: bad });
              const nt = { ...t, name: b.name === undefined ? t.name : String(b.name).slice(0, 80), memberUserIds: [...new Set(members)] };
              teamQuests.putTeam(nt);
              return json(res, 200, { team: nt });
            }
            if (req.method === "DELETE" && seg.length === 7) {
              teamQuests.deleteTeam(t.id);
              return json(res, 200, { deleted: true });
            }
            return json(res, 405, { error: "METHOD" });
          }
          if (seg[5] === "team-quests") {
            if (req.method === "POST" && seg.length === 6) {
              const goal = Number(b.goal);
              if (!isTeamQuestMetric(b.metric)) return json(res, 400, { error: "BAD_METRIC" });
              if (!Number.isInteger(goal) || goal < 1) return json(res, 400, { error: "BAD_GOAL" });
              if (!String(b.title ?? "").trim()) return json(res, 400, { error: "BAD_TITLE" });
              const q: TeamQuest = { id: uuid(), schoolId: school.id, classId: cls.id, title: String(b.title).slice(0, 140), metric: b.metric as TeamQuest["metric"], goal, createdByUserId: user.id, createdAt: Date.now(), doneAt: null };
              teamQuests.putQuest(q);
              audit.add({ actorId: user.id, action: "class.team_quest", targetType: "class", targetId: cls.id, meta: { questId: q.id, goal } });
              return json(res, 201, { quest: q });
            }
            if (req.method === "GET" && seg.length === 6)
              // staff view: per-team sums only — never per-student rows
              return json(res, 200, { quests: teamQuests.questsOfClass(cls.id).map((q) => ({ ...q, teams: teamQuests.teamsOfClass(cls.id).map((t) => ({ teamId: t.id, total: teamTotal(teamQuests, q.id, t) })) })) });
            return json(res, 405, { error: "METHOD" });
          }
          // IN-3: QR-квесты — карточки печатает учитель, подписаны ключом класс-сервера
          if (seg[5] === "qr-cards") {
            if (req.method === "POST" && seg.length === 6) {
              const title = String(b.title ?? "").trim(), prompt = String(b.prompt ?? "").trim(), answer = String(b.answer ?? "").trim();
              if (!title || !prompt || !answer) return json(res, 400, { error: "BAD_CARD" });
              const lessonId = b.lessonId ? String(b.lessonId) : null;
              const questId = b.questId ? String(b.questId) : null;
              if (!lessonId && !questId) return json(res, 400, { error: "BAD_BIND" });
              // claude #107 🟡: the lesson must come from THIS class's courses —
              // any catalog lesson would let a card point outside the class program.
              if (lessonId && !cls.courseIds.some((cid) => courses.courseById(cid)?.lessons.some((l) => l.id === lessonId))) return json(res, 400, { error: "BAD_BIND" });
              if (questId) {
                const tq = teamQuests.questById(questId);
                if (!tq || tq.classId !== cls.id) return json(res, 400, { error: "BAD_BIND" });
              }
              const c: QrCard = { id: uuid(), schoolId: school.id, classId: cls.id, title: title.slice(0, 120), prompt: prompt.slice(0, 2000), answerMac: "", lessonId, questId, createdByUserId: user.id, createdAt: Date.now() };
              c.answerMac = qrAnswerMac(c.id, answer);
              qrCards.putCard(c);
              audit.add({ actorId: user.id, action: "class.qr_card", targetType: "class", targetId: cls.id, meta: { cardId: c.id, lessonId, questId } });
              // answer never leaves the server — only its mac inside the signed payload
              return json(res, 201, { card: { id: c.id, title: c.title, prompt: c.prompt, lessonId, questId }, payload: encodeQrCard(identity, c) });
            }
            if (req.method === "GET" && seg.length === 6)
              // V-7: the signed payload goes back to the class staff so the cabinet
              // can print an A4 sheet of every card; it carries only the answer MAC.
              return json(res, 200, { cards: qrCards.cardsOfClass(school.id, cls.id).map((c) => ({ id: c.id, title: c.title, prompt: c.prompt, lessonId: c.lessonId, questId: c.questId, createdAt: c.createdAt, solves: qrCards.solvesOfCard(c.id).length, payload: encodeQrCard(identity, c) })) });
            return json(res, 405, { error: "METHOD" });
          }
          // IN-8: coop dungeons — a module as room-tasks + shared boss-exam;
          // bosses ONLY from the whitelist roster (never gods/epic figures)
          // V-10: course boss raids — class teacher/admin creates, lists (team progress, no ranking), reopens
          if (seg[5] === "raids") {
            if (req.method === "POST" && seg.length === 6) {
              const courseId = String(b.courseId ?? "");
              if (!cls.courseIds.includes(courseId)) return json(res, 400, { error: "COURSE_NOT_IN_CLASS" });
              const now = Date.now();
              const id = uuid();
              // a teacher question may name the lesson it tests; that makes it a weak point's question
              const courseLessons = courses.courseById(courseId)?.lessons ?? [];
              const own = (Array.isArray(b.questions) ? b.questions : []).map((q: any, i: number) => {
                const lesson = q?.lessonId == null ? undefined : courseLessons.find((l) => l.id === String(q.lessonId));
                return { id: `t:${i + 1}`, prompt: String(q?.prompt ?? ""), options: Array.isArray(q?.options) ? q.options.map(String) : [], correct: Number(q?.correct), hard: !!q?.hard, lessonOrdinal: lesson?.ordinal ?? null, lessonId: lesson?.id ?? null, badLesson: q?.lessonId != null && !lesson, source: "teacher" as const };
              });
              if (own.some((q: { badLesson: boolean }) => q.badLesson)) return json(res, 400, { error: "LESSON_NOT_IN_COURSE" });
              for (const q of own) { const term = bannedStoryText(`${q.prompt} ${q.options.join(" ")}`) ?? checkCreatureText(`${q.prompt} ${q.options.join(" ")}`); if (term) return json(res, 400, { error: "BANNED_MONSTER", term }); }
              const pool = b.usePool === false ? [] : coursePool(courseId);
              if(b.battleMode!==undefined&&!store.rolesOf(user.id).some(role=>role.kind==='teacher'))return json(res,403,{error:'NOT_TEACHER'});
              const r = makeRaid({ id, schoolId: school.id, classId: cls.id, courseId, creatureId: String(b.creatureId ?? ""), title: String(b.title ?? ""),
                opensAt: Number(b.opensAt ?? now), closesAt: Number(b.closesAt ?? now + 7 * 86400e3), createdByUserId: user.id, now, battleMode: b.battleMode, crawlerLevel:b.crawlerLevel }, [...own, ...pool]);
              if ("error" in r) return json(res, 400, { error: r.error });
              const t0 = bannedStoryText(r.title) ?? checkCreatureText(r.title);
              if (t0) return json(res, 400, { error: "BANNED_MONSTER", term: t0 });
              dungeons.raids.putRaid(r);
              audit.add({ actorId: user.id, action: "class.raid", targetType: "class", targetId: cls.id, meta: { raidId: r.id, courseId, creatureId: r.creatureId, questions: r.questions.length } });
              return json(res, 201, { raid: { id: r.id, title: r.title, bossName: r.bossName, creatureId: r.creatureId, courseId, opensAt: r.opensAt, closesAt: r.closesAt, questions: r.questions.length, battleMode: r.battleMode } });
            }
            if (req.method === "GET" && seg.length === 6) {
              const teams = teamQuests.teamsOfClass(cls.id);
              return json(res, 200, { raids: dungeons.raids.raidsOfClass(cls.id).map((r) => ({
                id: r.id, title: r.title, bossName: r.bossName, creatureId: r.creatureId, courseId: r.courseId, opensAt: r.opensAt, closesAt: r.closesAt, questions: r.questions.length,
                open: isOpen(r, Date.now()), battleMode: r.battleMode ?? 'fighting',
                // staff view: each team's own boss — listed by team name order, never sorted by progress
                parties: dungeons.raids.partiesOf(r.id).map((p) => ({ team: teams.find((t) => t.id === p.partyKey)?.name ?? null, solo: p.partyKey.startsWith("solo:"), hpLeft: p.hp, hpMax: p.hpMax, won: p.wonAt !== null }))
                  .sort((a, b2) => String(a.team ?? "~").localeCompare(String(b2.team ?? "~"))),
              })) });
            }
            if (req.method === "PUT" && seg.length === 8 && seg[7] === "mode") {
              if(!store.rolesOf(user.id).some(role=>role.kind==='teacher'))return json(res,403,{error:'NOT_TEACHER'});
              const r=dungeons.raids.raidById(seg[6]??'');
              if(!r||r.classId!==cls.id)return json(res,404,{error:'NO_RAID'});
              if(!isBossBattleMode(b.battleMode))return json(res,400,{error:'BAD_BATTLE_MODE'});
              if(dungeons.raids.partiesOf(r.id).length)return json(res,409,{error:'BATTLE_MODE_LOCKED'});
              dungeons.raids.putRaid({...r,battleMode:b.battleMode});
              audit.add({actorId:user.id,action:'class.raid_mode',targetType:'class',targetId:cls.id,meta:{raidId:r.id,battleMode:b.battleMode}});
              return json(res,200,{battleMode:b.battleMode});
            }
            if (req.method === "POST" && seg.length === 8 && seg[7] === "reopen") {
              const r = dungeons.raids.raidById(seg[6] ?? "");
              if (!r || r.classId !== cls.id) return json(res, 404, { error: "NO_RAID" });
              const closesAt = Number(b.closesAt);
              if (!Number.isFinite(closesAt) || closesAt <= Date.now()) return json(res, 400, { error: "BAD_WINDOW" });
              dungeons.raids.putRaid({ ...r, opensAt: Math.min(r.opensAt, Date.now()), closesAt });
              audit.add({ actorId: user.id, action: "class.raid_reopen", targetType: "class", targetId: cls.id, meta: { raidId: r.id } });
              return json(res, 200, { ok: true });
            }
            if (req.method === "POST" && seg.length === 8 && seg[7] === "signal") {
              const r = dungeons.raids.raidById(seg[6] ?? "");
              if (!r || r.classId !== cls.id) return json(res, 404, { error: "NO_RAID" });
              const kind = String(b.kind ?? "");
              if (kind !== "hint" && kind !== "ward" && kind !== "challenge") return json(res, 400, { error: "BAD_SIGNAL" });
              const now = Date.now();
              if (kind === "ward" && r.teacherWardUsedAt) return json(res, 409, { error: "TEACHER_WARD_USED" });
              if (kind === "challenge" && r.challengeAt) return json(res, 409, { error: "CHALLENGE_ACTIVE" });
              if (kind === "ward") dungeons.raids.putRaid({ ...r, teacherWardUsedAt: now });
              else if (kind === "hint") dungeons.raids.putRaid({ ...r, teacherHints: [...(r.teacherHints ?? []), now] });
              else dungeons.raids.putRaid({ ...r, challengeAt: now });
              for (const party of dungeons.raids.partiesOf(r.id)) {
                if (kind === "ward") for (const member of dungeons.raids.membersOf(r.id, party.partyKey))
                  dungeons.raids.putMember({ ...member, shield: true, teacherWardGrantedAt: now });
                dungeons.raids.addLog({ raidId: r.id, partyKey: party.partyKey, at: now, kind: kind === "challenge" ? "phase" : kind === "ward" ? "shield" : "sage", actor: "Teacher", target: null, detail: `teacher_${kind}` });
              }
              audit.add({ actorId: user.id, action: `class.raid_${kind}`, targetType: "class", targetId: cls.id, meta: { raidId: r.id } });
              return json(res, 200, { ok: true, kind });
            }
            return json(res, 405, { error: "METHOD" });
          }
          if (seg[5] === "dungeons") {
            if (req.method === "POST" && seg.length === 6) {
              const d = makeDungeon(uuid(), school.id, cls.id, String(b.title ?? ""), (b.rooms as never) ?? [], (b.boss as never) ?? {}, user.id);
              if ("error" in d) return json(res, 400, { error: d.error, ...(d.term ? { term: d.term } : {}) });
              dungeons.putDungeon(d);
              audit.add({ actorId: user.id, action: "class.dungeon", targetType: "class", targetId: cls.id, meta: { dungeonId: d.id, rooms: d.rooms.length, boss: d.boss.creatureId } });
              const { boss, ...rest } = d;
              return json(res, 201, { dungeon: { ...rest, boss: { creatureId: boss.creatureId, name: boss.name, prompt: boss.prompt } } });
            }
            if (req.method === "GET" && seg.length === 6)
              return json(res, 200, { dungeons: dungeons.dungeonsOfClass(cls.id).map((d) => ({ id: d.id, title: d.title, rooms: d.rooms.length, boss: d.boss.name, progress: dungeonProgress(d, dungeons.solvesOfDungeon(d.id)) })) });
            if (req.method === "GET" && seg.length === 7 && seg[6] === "creatures")
              return json(res, 200, { creatures: DUNGEON_CREATURES });
            return json(res, 405, { error: "METHOD" });
          }
        }
        if (req.method === "POST" && seg[3] === "guardians" && seg.length === 4) {
          const studentId = String(b.studentId ?? "");
          const st = schools.schoolStudentByUserId(studentId);
          if (!st || st.schoolId !== school.id) return json(res, 404, { error: "NO_STUDENT" });
          const email = String(b.email ?? "").trim().toLowerCase();
          if (email) {
            const parent = store.userByEmail(school.region, email);
            if (parent && store.rolesOf(parent.id).some((r) => r.kind === "parent")) {
              const link = { id: uuid(), schoolId: school.id, studentUserId: studentId, parentUserId: parent.id, inviteCodeHash: null, inviteExpiresAt: null, status: "active" as const, createdAt: Date.now() };
              schools.putGuardian(link);
              audit.add({ actorId: user.id, action: "guardian.link", targetType: "user", targetId: studentId, meta: { parentId: parent.id } });
              return json(res, 201, { link: { id: link.id, studentUserId: studentId, parentUserId: parent.id, status: "active" } });
            }
          }
          const issued = issueGuardianInvite(schools, school.id, studentId);
          audit.add({ actorId: user.id, action: "guardian.invite", targetType: "user", targetId: studentId, meta: {} });
          return json(res, 201, { link: { id: issued.link.id, studentUserId: studentId, status: "pending" }, code: issued.code });
        }
        if (req.method === "POST" && seg[3] === "roster" && seg.length === 4) {
          // minors 12–17 are created ONLY here — self-registration stays 18+ (D6/D8)
          const inStudents = (b.students as { alias?: string; ageBand?: number; classId?: string; locale?: string }[] | undefined) ?? [];
          // pass 1 — validate ALL entries before any account exists (atomic roster)
          const prepared = inStudents.map((s) => {
            const age = Number(s?.ageBand);
            if (!s || typeof s !== "object") return { err: "BAD_AGE_BAND" as const };
            if (!Number.isInteger(age) || age < 6 || age > 120) return { err: "BAD_AGE_BAND" as const };
            const g = s.classId ? schools.classGroupById(String(s.classId)) : undefined;
            if (s.classId && (!g || g.schoolId !== school.id)) return { err: "NO_CLASS" as const };
            // muse #113 🟡 DEBT: the student's profile language comes from the
            // roster (was hardcoded "en" — ta/bn/mr students could never reach
            // their own-language companion/voice paths). Whitelist TUTOR_LANGS.
            const loc = s.locale === undefined ? "en" : String(s.locale);
            if (!(TUTOR_LANGS as readonly string[]).includes(loc)) return { err: "BAD_LOCALE" as const };
            return { s, age, g, loc: loc as TutorLang };
          });
          const bad = prepared.find((x): x is { err: "BAD_AGE_BAND" | "NO_CLASS" | "BAD_LOCALE" } => "err" in x);
          if (bad) return json(res, bad.err === "NO_CLASS" ? 404 : 400, { error: bad.err });
          // pass 2 — create; idempotent: an existing alias+class row is reported,
          // not duplicated (a re-sent batch never doubles the class, muse #79)
          const existing = schools.schoolStudentsOfSchool(school.id);
          const out: object[] = [];
          for (const { s, age, g, loc } of prepared as { s: { alias?: string; ageBand?: number; classId?: string; parentEmail?: string }; age: number; g: ClassGroup | undefined; loc: TutorLang }[]) {
            const alias = String(s.alias ?? "");
            const dup = existing.find((st) => st.classId === (g?.id ?? "") && store.userById(st.userId)?.displayName === alias);
            if (dup) { out.push({ userId: dup.userId, alias, ageBand: dup.ageBand, alreadyExists: true }); continue; }
            const uid = uuid(), code = newFirstLoginCode();
            store.putUser({ id: uid, regionCode: school.region, email: `st-${uid}@school.local`, displayName: String(s.alias ?? `student-${uid.slice(0, 6)}`), birthYear: 0, birthMonth: null, locale: loc, createdVia: "school", passwordHash: null, status: "active", createdAt: Date.now() });
            store.putRole({ userId: uid, kind: "student", scope: { schoolId: school.id } });
            const st2 = { userId: uid, schoolId: school.id, classId: g?.id ?? "", ageBand: age, firstLoginCodeHash: codeHash(code), firstLoginExpiresAt: Date.now() + FIRST_LOGIN_TTL_MS };
            schools.putSchoolStudent(st2);
            existing.push(st2);
            let parentInvite: string | undefined;
            const parentEmail = String(s.parentEmail ?? "").trim().toLowerCase();
            if (parentEmail) {
              const parent = store.userByEmail(school.region, parentEmail);
              if (parent && store.rolesOf(parent.id).some((r) => r.kind === "parent")) {
                schools.putGuardian({ id: uuid(), schoolId: school.id, studentUserId: uid, parentUserId: parent.id, inviteCodeHash: null, inviteExpiresAt: null, status: "active", createdAt: Date.now() });
              } else {
                parentInvite = issueGuardianInvite(schools, school.id, uid).code;
              }
            }
            out.push({ userId: uid, alias, ageBand: age, code, codeExpiresAt: Date.now() + FIRST_LOGIN_TTL_MS, ...(parentInvite ? { parentInvite } : {}) });
          }
          return json(res, 201, { students: out });
        }
        if (req.method === "GET" && seg[3] === "roster" && seg.length === 4)
          // safe projection only — never serialize firstLoginCodeHash (muse #79):
          // sha256 of an 8-char code is brute-forceable offline = the code itself
          // V-7: alias (the roster display name) so the cabinet shows names, not ids
          return json(res, 200, { students: schools.schoolStudentsOfSchool(school.id).map((st) => ({ userId: st.userId, alias: store.userById(st.userId)?.displayName ?? null, schoolId: st.schoolId, classId: st.classId, ageBand: st.ageBand, program: st.program ?? null, hasCode: Boolean(st.firstLoginCodeHash), codeExpiresAt: st.firstLoginExpiresAt })) });
        if (req.method === "POST" && seg[3] === "roster" && seg[5] === "reset-code" && seg.length === 6) {
          const st = schools.schoolStudentByUserId(seg[4] ?? "");
          if (!st || st.schoolId !== school.id) return json(res, 404, { error: "NO_STUDENT" });
          const code = newFirstLoginCode();
          schools.putSchoolStudent({ ...st, firstLoginCodeHash: codeHash(code), firstLoginExpiresAt: Date.now() + FIRST_LOGIN_TTL_MS });
          return json(res, 200, { code, codeExpiresAt: Date.now() + FIRST_LOGIN_TTL_MS });
        }
        if (seg[3] === "consents") {
          if (req.method === "POST" && seg.length === 4) {
            if (!store.rolesOf(user.id).some((r) => r.kind === "school_admin" && r.scope.schoolId === school.id))
              return json(res, 403, { error: "FORBIDDEN" });
            const studentId = String(b.studentId ?? "");
            const st = schools.schoolStudentByUserId(studentId);
            if (!st || st.schoolId !== school.id) return json(res, 404, { error: "NO_STUDENT" });
            const kind = String(b.kind ?? "") as ParentalConsentKind;
            if (!["base", "ai_usage", "data_sync", "messaging"].includes(kind)) return json(res, 400, { error: "BAD_KIND" });
            if (!b.fileUri && b.formReceived !== true) return json(res, 400, { error: "BAD_DOC" }); // document marker required
            const c: ParentalConsent = { id: uuid(), studentId, kind, fileUri: b.fileUri ? String(b.fileUri) : null, grantedByUserId: user.id, grantedAt: Date.now(), revokedAt: null };
            schools.putParentalConsent(c);
            return json(res, 201, { consent: c });
          }
          if (req.method === "GET" && seg.length === 4) {
            const sid2 = String(new URL(req.url ?? "/", "http://x").searchParams.get("studentId") ?? "");
            if (sid2) { // must belong to THIS school — no cross-school reads (IDOR)
              const st = schools.schoolStudentByUserId(sid2);
              if (!st || st.schoolId !== school.id) return json(res, 404, { error: "NO_STUDENT" });
              return json(res, 200, { consents: schools.parentalConsentsOf(sid2) });
            }
            const all = schools.schoolStudentsOfSchool(school.id).flatMap((st) => schools.parentalConsentsOf(st.userId));
            return json(res, 200, { consents: all });
          }
          if (req.method === "POST" && seg[4] && seg[5] === "revoke" && seg.length === 6) {
            const cons = schools.parentalConsentById(seg[4]!);
            const st = cons ? schools.schoolStudentByUserId(cons.studentId) : undefined;
            if (!cons || !st || st.schoolId !== school.id) return json(res, 404, { error: "NO_STUDENT" });
            schools.revokeParentalConsent(seg[4]!);
            return json(res, 200, { ok: true });
          }
        }
        // IN-0: teacher view — ONLY subject levels + chosen conveniences + note.
        // Topics, play style and answers never leave the student (lane spec).
        if (req.method === "GET" && seg[3] === "classes" && seg[5] === "prologue" && seg.length === 6) {
          const g = schools.classGroupById(seg[4] ?? "");
          if (!g || g.schoolId !== school.id) return json(res, 404, { error: "NO_CLASS" });
          const roles2 = store.rolesOf(user.id);
          const isAdmin2 = roles2.some((r) => r.kind === "school_admin" && r.scope.schoolId === school.id);
          if (!isAdmin2 && !g.teacherIds.includes(user.id)) return json(res, 403, { error: "NOT_CLASS_TEACHER" });
          const rows = schools.schoolStudentsOfSchool(school.id).filter((st) => st.classId === g.id).map((st) => {
            const s = prologue.finishedOf(st.userId).at(-1) ?? prologue.activeOf(st.userId) ?? null;
            const p = prologue.profileOf(st.userId);
            const u = store.userById(st.userId);
            return s ? { userId: st.userId, displayName: u?.displayName, ...teacherView(s, p) }
                   : { userId: st.userId, displayName: u?.displayName, levels: [], conveniences: p.conveniences, finishedAt: null, teacherNote: null };
          });
          return json(res, 200, { students: rows });
        }
        // IN-0: anonymised aggregate for upward reporting — no user ids.
        if (req.method === "GET" && seg[3] === "prologue-stats" && seg.length === 4) {
          const rows = schools.schoolStudentsOfSchool(school.id)
            .map((st) => ({ session: prologue.finishedOf(st.userId).at(-1) ?? prologue.activeOf(st.userId), profile: prologue.profileOf(st.userId) }))
            .filter((r): r is { session: import("./prologue").PrologueSession; profile: import("./prologue").PrologueProfile } => !!r.session);
          return json(res, 200, prologueStats(rows));
        }
        return json(res, 404, { error: "NO_ROUTE" });
      }
      // ---- S-2 class server (реш. 247 / ADR-S D3/D8): LAN API, pairing, signed packages, asymmetric sync ----
      if (path.startsWith("/classserver")) {
        // muse #80 🟠: class-server routes exist only in class-server deploys —
        // the central multi-school server must not expose LAN pairing surface
        if (process.env.NODE_ENV === "production" && process.env.CLASS_SERVER !== "1")
          return json(res, 404, { error: "NO_ROUTE" });
        // responses are signed by the server key — the PC verifies against the
        // fingerprint pinned at pairing (TOFU; same fingerprint pins TLS later)
        const reqNonce = String(req.headers["x-request-nonce"] ?? "");
        const sjson = (r: typeof res, st: number, o: object) => {
          res.setHeader("x-server-fingerprint", identity.fingerprint);
          // signature covers method|path|request-nonce|body — replay-proof (claude #80 🟡)
          res.setHeader("x-server-signature", signResponse(identity, JSON.stringify(o), req.method ?? "", path, reqNonce));
          return json(r, st, o);
        };
        const user = authed(req);
        const deviceTok = String(req.headers["x-device-token"] ?? "");
        const device = deviceTok ? classServer.deviceByTokenHash(tokHash(deviceTok)) : undefined;
        const staff = user ? (sid: string) => isSchoolStaff(store.rolesOf(user.id), sid) : () => false;
        const anyStaff = user && store.rolesOf(user.id).some((r) => r.kind === "school_admin" || r.kind === "teacher" || r.kind === "platform_admin");
        if (req.method === "GET" && path === "/classserver/identity") {
          // public — the PC reads this before presenting the pairing code
          return sjson(res, 200, { fingerprint: identity.fingerprint, pubkeyDerB64: identity.pubDerB64 });
        }
        if (req.method === "POST" && path === "/classserver/challenge") {
          // PC proves server identity BEFORE any credential request (claude #80 🔴):
          // random nonce → signature under the pinned pubkey
          const nonce = String(b.nonce ?? "");
          if (!/^[0-9a-f]{16,64}$/i.test(nonce)) return sjson(res, 400, { error: "BAD_NONCE" });
          return json(res, 200, { fingerprint: identity.fingerprint, signature: signChallenge(identity, nonce) }); // unsigned-by-design: sig IS the payload
        }
        if (req.method === "POST" && path === "/classserver/pairing-code") {
          if (!anyStaff) return sjson(res, 403, { error: "FORBIDDEN" });
          const code = newPairingCode();
          classServer.putPairingCode({ codeHash: tokHash(code), byUserId: user!.id, expiresAt: Date.now() + PAIRING_TTL_MS, usedAt: null });
          // claude/muse #101 🟡: the staff screen shows the code NEXT TO the
          // short TLS cert fingerprint — the PC verifies it before saving.
          // Deployment puts the LAN cert's sha256 in CLASS_TLS_CERT_FP.
          const certShort = (process.env.CLASS_TLS_CERT_FP ?? "").replace(/[^0-9a-f]/gi, "").slice(0, 16).toUpperCase() || null;
          return sjson(res, 201, { code, expiresAt: Date.now() + PAIRING_TTL_MS, certShort });
        }
        if (req.method === "POST" && path === "/classserver/pair") {
          // muse #80 🟠: students are inside the LAN — brute-force on an 8-char
          // code is realistic, so attempts are throttled per caller IP
          const ip = String(req.socket.remoteAddress ?? "?");
          const pf = pairFails.get(ip);
          if (pf && pf.count >= PAIRING_MAX_ATTEMPTS && Date.now() < pf.nextAt)
            return sjson(res, 429, { error: "TOO_MANY_ATTEMPTS", retryAfterSec: Math.ceil((pf.nextAt - Date.now()) / 1000) });
          const pc = classServer.pairingCodeByHash(tokHash(String(b.code ?? "")));
          if (!pc || pc.usedAt !== null || pc.expiresAt < Date.now()) {
            const count = (pf?.count ?? 0) + 1;
            pairFails.set(ip, { count, nextAt: count >= PAIRING_MAX_ATTEMPTS ? Date.now() + PAIRING_LOCK_MS : 0 });
            return sjson(res, 400, { error: "BAD_CODE" });
          }
          pairFails.delete(ip);
          classServer.consumePairingCode(pc.codeHash);
          const token = uuid() + uuid();
          const d = { id: uuid(), name: String(b.name ?? "pc"), pubkeyFingerprint: String(b.pubkeyFingerprint ?? ""), tokenHash: tokHash(token), pairedAt: Date.now(), lastSeenAt: Date.now() };
          classServer.putDevice(d);
          return sjson(res, 201, { deviceId: d.id, token, serverFingerprint: identity.fingerprint }); // PC pins this fingerprint
        }
        if (req.method === "GET" && path === "/classserver/devices") {
          if (!anyStaff) return sjson(res, 403, { error: "FORBIDDEN" });
          return sjson(res, 200, { devices: classServer.devices().map(({ tokenHash: _t, ...d }) => d) });
        }
        if (req.method === "POST" && path === "/classserver/packages") {
          if (!anyStaff) return sjson(res, 403, { error: "FORBIDDEN" });
          const pkg = { packageUri: String(b.packageUri ?? ""), manifest: (b.manifest ?? {}) as Record<string, unknown>, keyId: String(b.keyId ?? ""), signature: String(b.signature ?? "") };
          if (!verifyPackage(pkg, packageKeys)) return sjson(res, 400, { error: "BAD_SIGNATURE" }); // verify BEFORE storing
          const version = String(b.version ?? `v${Date.now()}`);
          const latestB = classServer.latestVersion();
          if (latestB && versionCmp(version, latestB.version) <= 0)
            return sjson(res, 409, { error: "VERSION_REGRESSION" }); // muse #80 🟡: old signed bundle never silently rolls the class back
          const row = { id: uuid(), version, ...pkg, uploadedBy: user!.id, uploadedAt: Date.now() };
          classServer.putBundle(row);
          return sjson(res, 201, { bundle: row });
        }
        if (req.method === "GET" && (path === "/classserver/packages" || path === "/classserver/packages/latest")) {
          if (!anyStaff && !device) return sjson(res, 401, { error: "UNAUTHORIZED" });
          if (path.endsWith("/latest")) {
            const l = classServer.latestVersion();
            return l ? sjson(res, 200, { latest: l }) : sjson(res, 404, { error: "NO_PACKAGE" }); // signed like every other response
          }
          return sjson(res, 200, { bundles: classServer.bundles() });
        }
        if (req.method === "POST" && path === "/classserver/sync/push") {
          // offline-safe: append-only journal, union merge by event id — PC clocks never decide
          if (!anyStaff && !device) return sjson(res, 401, { error: "UNAUTHORIZED" });
          const evs = (b.events as object[] | undefined) ?? [];
          let accepted = 0, rejected = 0;
          for (const e of evs as SyncEvent[]) {
            // muse #80 🟠: the journal is progress truth — validate before append:
            // student must be on a school roster, kind from the allowlist, `at` a
            // real timestamp; deviceId comes ONLY from the device token, never the body
            const st = schools.schoolStudentByUserId(String(e.studentId ?? ""));
            if (!st || !SYNC_EVENT_KINDS.has(String(e.kind ?? "")) || !Number.isFinite(Number(e.at))) { rejected++; continue; }
            classServer.addSyncEvent({ ...e, id: String(e.id ?? uuid()), studentId: st.userId, deviceId: device?.id ?? "web" });
            accepted++;
          }
          return sjson(res, 200, { accepted, rejected, journalSize: classServer.syncEvents().length });
        }
        if (req.method === "GET" && path === "/classserver/sync/pull") {
          if (!anyStaff && !device) return sjson(res, 401, { error: "UNAUTHORIZED" });
          return sjson(res, 200, { bundles: classServer.bundles(), courses: courses.catalog() });
        }
        if (req.method === "POST" && path === "/classserver/sync/outbound") {
          // what may leave for the central server — anonymized by default (D5/D7)
          const sid = String(b.schoolId ?? "");
          const school = schools.schoolById(sid);
          if (!school) return sjson(res, 404, { error: "NO_SCHOOL" });
          if (!user || !staff(school.id)) return sjson(res, 403, { error: "FORBIDDEN" });
          const evs = classServer.syncEvents();
          const students = schools.schoolStudentsOfSchool(school.id).map((s) => ({
            userId: s.userId, classId: s.classId,
            alias: store.userById(s.userId)?.displayName ?? "",
            progress: evs.filter((e) => e.studentId === s.userId).length,
          })); // ADR-S D7 home minimal set: alias + class + progress level (muse #80 🟡)
          return sjson(res, 200, { outbound: outboundManifest(school, evs, students) });
        }
        return sjson(res, 404, { error: "NO_ROUTE" });
      }
      // ---- S-4 AI tutor: course-units answers, local model, EN+HI, teacher queue ----
      // ---- C-8: messaging & child safety (PLAN-C8, school model) ----
      if (path === "/msg" || path.startsWith("/msg/")) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (user.status !== "active") return json(res, 403, { error: "NOT_ACTIVE" });
        const roles = store.rolesOf(user.id);
        const seg = path.split("/"); // /msg/:a/:b/:c
        const staffKind = roles.some((r) => r.kind === "platform_admin") ? "platform_admin"
          : roles.some((r) => r.kind === "school_admin") ? "school_admin"
          : roles.some((r) => r.kind === "teacher") ? "teacher" : null;
        const isStaff = staffKind !== null;
        const stu = schools.schoolStudentByUserId(user.id);
        // bodies of non-deliverable messages are withheld from ordinary
        // participants (codex #91.1): only staff/queue viewers and the author
        // see the text of held/held_quiet/rejected messages.
        const serialize = (m: import("./messaging").Message, viewerId: string, canReadHeld: boolean) => {
          const status = statusFor(m, viewerId);
          const showBody = canReadHeld || status === "sent" || m.authorUserId === viewerId;
          return { id: m.id, threadId: m.threadId, authorUserId: m.authorUserId, authorName: store.userById(m.authorUserId)?.displayName ?? "", ...(showBody ? { body: m.body } : {}), status, deliverAfter: m.deliverAfter ?? null, createdAt: m.createdAt, ...(isStaff ? { flags: m.flags } : {}) };
        };
        // fail-closed re-validation on every DM read/write: withdrawn consent
        // or a disabled school flag freezes the channel at once (codex #91.3)
        const dmGateLive = (t: Thread): string | null => {
          if (t.kind !== "ts_dm") return null;
          if (schools.schoolById(t.schoolId)?.contractFlags.messaging !== true) return "MESSAGING_DISABLED";
          const students = messaging.membersOf(t.id).filter((mm) => mm.role === "student");
          if (students.length === 0) return "CONSENT_REQUIRED";
          const channel = students.length > 1 ? "peer" as const : "teacher" as const;
          for (const stu of students) {
            const ceiling = messagingAllows(schools, stu.userId, channel);
            if (!ceiling.ok) return ceiling.error;
            if (!hasActiveConsent(schools, stu.userId, "messaging")) return "CONSENT_REQUIRED";
          }
          return null;
        };
        // thread list: own memberships
        if (req.method === "GET" && path === "/msg/threads")
          return json(res, 200, { threads: messaging.threadsOfUser(user.id).map((t) => ({ ...t, members: messaging.membersOf(t.id).map((m) => ({ userId: m.userId, role: m.role, displayName: store.userById(m.userId)?.displayName ?? "" })) })) });
        // create/get a lesson thread — teacher of the class only
        if (req.method === "POST" && path === "/msg/threads/lesson") {
          if (!isStaff) return json(res, 403, { error: "STAFF_ONLY" });
          const grp = schools.classGroupById(String(b.classId ?? ""));
          if (!grp || !grp.teacherIds.includes(user.id) || !confirmedTeacher(store, user.id, grp.schoolId))
            return json(res, 403, { error: "NOT_CLASS_TEACHER" });
          const school = schools.schoolById(grp.schoolId);
          if (school?.contractFlags.messaging !== true) return json(res, 403, { error: "MESSAGING_DISABLED" });
          const courseId = String(b.courseId ?? ""), lessonId = String(b.lessonId ?? "");
          const existing = messaging.threadsOfLesson(courseId, lessonId).find((t) => t.schoolId === grp.schoolId);
          if (existing) return json(res, 200, { thread: existing });
          const t: Thread = { id: uuid(), kind: "lesson_thread", schoolId: grp.schoolId, courseId, lessonId, legalHold: false, locked: false, createdAt: Date.now() };
          messaging.putThread(t);
          for (const s of schools.schoolStudentsOfSchool(grp.schoolId).filter((s) => s.classId === grp.id))
            messaging.putMember({ threadId: t.id, userId: s.userId, role: "student", muted: false });
          // Fail closed: a stored id that is not a live school teacher is not a member.
          for (const tid of grp.teacherIds) {
            if (confirmedTeacher(store, tid, grp.schoolId))
              messaging.putMember({ threadId: t.id, userId: tid, role: "teacher", muted: false });
          }
          audit.add({ actorId: user.id, action: "msg.thread", targetType: "thread", targetId: t.id, meta: { kind: t.kind } });
          return json(res, 201, { thread: t });
        }
        // create/get a teacher↔student DM — either side may initiate (muse #89)
        if (req.method === "POST" && path === "/msg/dm") {
          const other = String(b.userId ?? "");
          if (!other) return json(res, 400, { error: "BAD_USER" });
          const otherStu = schools.schoolStudentByUserId(other);
          // student↔student DM is impossible by type: exactly one side must be a
          // roster student and the other that class's teacher (PLAN-C8 §3)
          const pair = stu && !otherStu ? { student: user.id, teacher: other, schoolId: stu.schoolId, classId: stu.classId }
            : !stu && otherStu ? { student: other, teacher: user.id, schoolId: otherStu.schoolId, classId: otherStu.classId } : null;
          if (!pair && stu && otherStu && stu.classId && stu.classId === otherStu.classId && stu.schoolId === otherStu.schoolId) {
            const a = messagingAllows(schools, user.id, "peer");
            const c = messagingAllows(schools, other, "peer");
            if (!a.ok) return json(res, 403, { error: a.error });
            if (!c.ok) return json(res, 403, { error: c.error });
            if (!hasActiveConsent(schools, user.id, "messaging") || !hasActiveConsent(schools, other, "messaging"))
              return json(res, 403, { error: "CONSENT_REQUIRED" });
            const existingPeer = messaging.allThreads().find((t) => t.kind === "ts_dm" && t.schoolId === stu.schoolId
              && messaging.memberOf(t.id, user.id) && messaging.memberOf(t.id, other));
            if (existingPeer) return json(res, 200, { thread: existingPeer });
            const peer: Thread = { id: uuid(), kind: "ts_dm", schoolId: stu.schoolId, legalHold: false, locked: false, createdAt: Date.now() };
            messaging.putThread(peer);
            messaging.putMember({ threadId: peer.id, userId: user.id, role: "student", muted: false });
            messaging.putMember({ threadId: peer.id, userId: other, role: "student", muted: false });
            audit.add({ actorId: user.id, action: "msg.dm", targetType: "thread", targetId: peer.id, meta: { peer: true } });
            return json(res, 201, { thread: peer });
          }
          if (!pair) return json(res, 403, { error: "DM_FORBIDDEN" });
          const gate = dmGate(messaging, schools, store, pair.schoolId, pair.student, pair.teacher);
          if (!gate.ok) return json(res, 403, { error: gate.error });
          const existing = messaging.allThreads().find((t) => t.kind === "ts_dm" && t.schoolId === pair.schoolId &&
            messaging.memberOf(t.id, pair.student) && messaging.memberOf(t.id, pair.teacher));
          if (existing) return json(res, 200, { thread: existing });
          const t: Thread = { id: uuid(), kind: "ts_dm", schoolId: pair.schoolId, legalHold: false, locked: false, createdAt: Date.now() };
          messaging.putThread(t);
          messaging.putMember({ threadId: t.id, userId: pair.student, role: "student", muted: false });
          messaging.putMember({ threadId: t.id, userId: pair.teacher, role: "teacher", muted: false });
          audit.add({ actorId: user.id, action: "msg.dm", targetType: "thread", targetId: t.id, meta: {} });
          return json(res, 201, { thread: t });
        }
        // read thread messages — members; on ts_dm a second confirmed adult also
        // reads (permanent access, every read logged in dm_read_log)
        if (req.method === "GET" && seg[2] === "threads" && seg.length === 5 && seg[4] === "messages") {
          const t = messaging.threadById(seg[3] ?? "");
          if (!t) return json(res, 404, { error: "NO_THREAD" });
          const gl = dmGateLive(t);
          if (gl) return json(res, 403, { error: gl });
          const mem = messaging.memberOf(t.id, user.id);
          // A teacher-role membership is not enough: the account must still be a
          // confirmed teacher of this school (legacy rows included unconfirmed ids).
          if (mem?.role === "teacher" && !confirmedTeacher(store, user.id, t.schoolId) && !confirmedAdmin(store, user.id, t.schoolId))
            return json(res, 403, { error: "NOT_CLASS_TEACHER" });
          let secondAdultRead = false;
          if (!mem && t.kind === "ts_dm") {
            // listed-in-teacherIds alone proves nothing: the reader must hold
            // a live school-scoped teacher/admin role (codex #91)
            const grp = schools.classGroupsOfSchool(t.schoolId).find((g) => g.teacherIds.includes(user.id));
            secondAdultRead = (!!grp && confirmedTeacher(store, user.id, t.schoolId)) || confirmedAdmin(store, user.id, t.schoolId);
            if (secondAdultRead) messaging.putDmRead({ id: uuid(), threadId: t.id, readerUserId: user.id, at: Date.now() });
          }
          if (!mem && !secondAdultRead) return json(res, 403, { error: "NOT_MEMBER" });
          const canReadHeld = mem?.role === "teacher" || secondAdultRead;
          const msgs = messaging.messagesOf(t.id).map((m) => {
            // morning delivery re-enters moderation (codex #91.1)
            const m2 = materializeQuiet(m);
            if (m2 !== m) messaging.putMessage(m2);
            return serialize(m2, user.id, canReadHeld);
          });
          return json(res, 200, { thread: t, messages: msgs });
        }
        // post to a thread — pipeline §5 (rate → prefilter → quiet hours → hold/sent)
        if (req.method === "POST" && seg[2] === "threads" && seg.length === 5 && seg[4] === "messages") {
          const t = messaging.threadById(seg[3] ?? "");
          if (!t) return json(res, 404, { error: "NO_THREAD" });
          const gl2 = dmGateLive(t);
          if (gl2) return json(res, 403, { error: gl2 });
          const posting = messaging.memberOf(t.id, user.id);
          if (posting?.role === "teacher" && !confirmedTeacher(store, user.id, t.schoolId) && !confirmedAdmin(store, user.id, t.schoolId))
            return json(res, 403, { error: "NOT_CLASS_TEACHER" });
          const body0 = String(b.body ?? "").trim();
          if (!body0) return json(res, 400, { error: "EMPTY_BODY" });
          if (!isStaff && quietForStudent(schools, user.id)) return json(res, 403, { error: "QUIET_HOURS" });
          const firstDm = t.kind === "ts_dm" && !messaging.messagesOf(t.id).some((m) => m.authorUserId === user.id);
          const school = schools.schoolById(t.schoolId);
          const quiet = school?.reminderPolicy?.quietFrom && school.reminderPolicy.quietTo
            ? { from: school.reminderPolicy.quietFrom, to: school.reminderPolicy.quietTo, tzOffsetMin: 330 } : DEFAULT_QUIET;
          const r = postMessage(messaging, t, { id: user.id, staff: isStaff }, body0, Date.now(), { quiet, firstDmToPeer: firstDm });
          if (r.error === "RATE_LIMITED") return json(res, 429, { error: "RATE_LIMITED" });
          if (r.error) return json(res, 403, { error: r.error });
          const m: import("./messaging").Message = { id: uuid(), threadId: t.id, authorUserId: user.id, body: body0, status: r.status, flags: r.flags, createdAt: Date.now() };
          if (r.deliverAfter !== undefined) m.deliverAfter = r.deliverAfter;
          messaging.putMessage(m);
          if (r.status === "held") audit.add({ actorId: user.id, action: "msg.held", targetType: "message", targetId: m.id, meta: { flags: r.flags } });
          // self-harm: the sender sees a normal-looking result — never the flag
          return json(res, 201, { message: serialize(m, user.id, isStaff) });
        }
        // report a message (member only); POCSO path for staff-authored reports
        if (req.method === "POST" && seg[2] === "messages" && seg.length === 5 && seg[4] === "report") {
          const m = messaging.messageById(seg[3] ?? "");
          if (!m) return json(res, 404, { error: "NO_MESSAGE" });
          if (!messaging.memberOf(m.threadId, user.id)) return json(res, 403, { error: "NOT_MEMBER" });
          const reason = String(b.reason ?? "other");
          if (!["grooming", "sexual", "bullying", "other"].includes(reason)) return json(res, 400, { error: "BAD_REASON" });
          const rep: import("./messaging").Report = { id: uuid(), messageId: m.id, byUserId: user.id, reason, status: "open", createdAt: Date.now() };
          const authorMem = messaging.memberOf(m.threadId, m.authorUserId);
          const authorUser = store.userById(m.authorUserId);
          // POCSO duty (Slava #89): a confirmed report of grooming/sexual on a
          // staff-authored message freezes the adult account, holds the thread
          // as evidence, and reaches school + platform. The client must send
          // confirm:true — a bare reason from a dropdown must not freeze anyone.
          if ((reason === "grooming" || reason === "sexual") && authorMem?.role === "teacher" && authorUser?.status === "active") {
            if (b.confirm !== true) {
              return json(res, 409, {
                error: "CONFIRM_REQUIRED",
                message: "Подтверждение жалобы на груминг или сексуальный контент блокирует аккаунт преподавателя и уведомляет школу.",
              });
            }
            store.updateUser({ ...authorUser, status: "disabled" });
            messaging.putThread({ ...messaging.threadById(m.threadId)!, legalHold: true });
            rep.status = "frozen";
            audit.add({ actorId: "system", action: "msg.pocso_freeze", targetType: "user", targetId: m.authorUserId, meta: { threadId: m.threadId, by: user.id } });
          }
          messaging.putReport(rep);
          audit.add({ actorId: user.id, action: "msg.report", targetType: "report", targetId: rep.id, meta: { reason, frozen: rep.status === "frozen" } });
          return json(res, 201, { report: rep });
        }
        // teacher mutes a member inside a thread they moderate
        if (req.method === "POST" && seg[2] === "threads" && seg.length === 5 && seg[4] === "mute") {
          const t = messaging.threadById(seg[3] ?? "");
          if (!t) return json(res, 404, { error: "NO_THREAD" });
          const me = messaging.memberOf(t.id, user.id);
          if (me?.role !== "teacher" && staffKind !== "school_admin") return json(res, 403, { error: "FORBIDDEN" });
          const target = messaging.memberOf(t.id, String(b.userId ?? ""));
          if (!target) return json(res, 404, { error: "NOT_MEMBER" });
          messaging.putMember({ ...target, muted: true });
          messaging.putModAction({ id: uuid(), messageId: "", action: "mute_user", byUserId: user.id, at: Date.now() });
          return json(res, 200, { member: messaging.memberOf(t.id, target.userId) });
        }
        // student blocks a teacher — requires their own complaint on file (§4)
        if (req.method === "POST" && seg[2] === "teachers" && seg.length === 5 && seg[4] === "block") {
          const tid = seg[3] ?? "";
          if (!stu) return json(res, 403, { error: "STUDENT_ONLY" });
          const rep = messaging.reportById(String(b.reportId ?? ""));
          if (!rep || rep.byUserId !== user.id) return json(res, 404, { error: "NO_REPORT" });
          const m = messaging.messageById(rep.messageId);
          if (!m || m.authorUserId !== tid) return json(res, 400, { error: "REPORT_MISMATCH" });
          messaging.putBlock({ studentUserId: user.id, teacherUserId: tid, reportId: rep.id, createdAt: Date.now() });
          for (const t of messaging.allThreads().filter((t) => t.kind === "ts_dm" && messaging.memberOf(t.id, user.id) && messaging.memberOf(t.id, tid)))
            messaging.putThread({ ...t, locked: true });
          audit.add({ actorId: user.id, action: "msg.block", targetType: "user", targetId: tid, meta: {} });
          return json(res, 201, { block: messaging.blockOf(user.id, tid) });
        }
        // moderation queue — routed per PLAN-C8 §5 (flags on staff bypass them)
        if (req.method === "GET" && path === "/msg/queue") {
          if (!isStaff) return json(res, 403, { error: "STAFF_ONLY" });
          const queue = queueFor(messaging, schools, { id: user.id, roles });
          return json(res, 200, { queue: queue.map((m) => serialize(m, user.id, true)) });
        }
        // moderation actions on a held message
        if (req.method === "POST" && seg[2] === "mod" && seg.length === 4) {
          const m = messaging.messageById(seg[3] ?? "");
          if (!m) return json(res, 404, { error: "NO_MESSAGE" });
          const t = messaging.threadById(m.threadId)!;
          const action = String(b.action ?? "");
          if (!["hold", "release", "reject", "lock_thread"].includes(action)) return json(res, 400, { error: "BAD_ACTION" });
          const severe = m.flags.some((f) => f === "grooming" || f === "sexual");
          const authorStaff = messaging.memberOf(t.id, m.authorUserId)?.role === "teacher";
          const isAdmin = roles.some((r) => r.kind === "school_admin" && r.scope.schoolId === t.schoolId);
          const isPlatform = roles.some((r) => r.kind === "platform_admin");
          const inQueue = queueFor(messaging, schools, { id: user.id, roles }).some((x) => x.id === m.id);
          // flags on/about staff bypass the flagged person — only admin/platform act
          const may = action === "lock_thread" ? (isAdmin || isPlatform)
            : severe || authorStaff ? (isAdmin && m.authorUserId !== user.id) || isPlatform
            : (isAdmin || isPlatform) || inQueue;
          if (!may) return json(res, 403, { error: "FORBIDDEN" });
          if (action === "release" || action === "hold") messaging.putMessage({ ...m, status: action === "release" ? "sent" : "held" });
          if (action === "reject") messaging.putMessage({ ...m, status: "rejected" });
          if (action === "lock_thread") messaging.putThread({ ...t, locked: true });
          messaging.putModAction({ id: uuid(), messageId: m.id, action: action as never, byUserId: user.id, at: Date.now() });
          audit.add({ actorId: user.id, action: `msg.mod.${action}`, targetType: "message", targetId: m.id, meta: {} });
          return json(res, 200, { message: serialize(m, user.id, true) });
        }
        // POCSO evidence export: whole thread + read log — school_admin only
        if (req.method === "GET" && seg[2] === "reports" && seg[3] === "frozen" && seg.length === 5) {
          const t = messaging.threadById(seg[4] ?? "");
          if (!t || !t.legalHold) return json(res, 404, { error: "NO_HOLD" });
          if (!roles.some((r) => (r.kind === "school_admin" && r.scope.schoolId === t.schoolId) || r.kind === "platform_admin"))
            return json(res, 403, { error: "FORBIDDEN" });
          return json(res, 200, { thread: t, messages: messaging.messagesOf(t.id), reads: messaging.dmReadsOf(t.id),
            reports: messaging.reports().filter((r) => messaging.messageById(r.messageId)?.threadId === t.id) });
        }
        return json(res, 404, { error: "NO_ROUTE" });
      }
      if (path.startsWith("/tutor")) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        // muse #82 🟠: flagged/danger questions go to the CLASS TEACHER — the
        // teacher of the student's class (roles teacher@school[/class]), not
        // the book's owner (school books aren't written by that teacher)
        const tutorVisible = (e: { studentId: string }) => {
          if (store.rolesOf(user.id).some((r) => r.kind === "platform_admin")) return true;
          const st2 = schools.schoolStudentByUserId(e.studentId);
          if (!st2) return false;
          return store.rolesOf(user.id).some((r) =>
            (r.kind === "school_admin" && r.scope.schoolId === st2.schoolId) ||
            (r.kind === "teacher" && r.scope.schoolId === st2.schoolId && (!r.scope.classId || r.scope.classId === st2.classId)));
        };
        if (req.method === "POST" && path === "/tutor/ask") {
          const st = schools.schoolStudentByUserId(user.id);
          if (st && !hasActiveConsent(schools, user.id, "ai_usage"))
            return json(res, 403, { error: "AI_USAGE_CONSENT_REQUIRED" }); // DEBT claude #79
          const courseId = String(b.courseId ?? "");
          // grounding: explicit bookId, else the course's own book — never id-mixed (muse #82)
          const bookId = String(b.bookId ?? b.courseId ?? ""); // grounding scope: book, or courseId-as-book fallback
          const bk = books.bookById(bookId);
          if (!bk) return json(res, 404, { error: "NO_BOOK" });
          const q = String(b.question ?? "").trim();
          if (!q) return json(res, 400, { error: "EMPTY_QUESTION" });
          const lang = (TUTOR_LANGS as readonly string[]).includes(String(b.lang)) ? String(b.lang) as TutorLang : "en";
          const us = units.unitsOfBook(bookId).map((u) => {
            const hiText = u.hi ? `${u.hi.summary ?? ""} ${u.hi.objective ?? ""}`.trim() : "";
            const l10n: Record<string, { title?: string; text?: string }> = {};
            for (const l of ["ta", "bn", "mr"] as const) { // IN-9 author-local translations per unit
              const tr = u.l10n?.[l];
              if (tr && (tr.title || tr.summary || tr.objective))
                l10n[l] = { ...(tr.title ? { title: tr.title } : {}), text: `${tr.summary ?? ""} ${tr.objective ?? ""}`.trim() };
            }
            return { id: u.id, title: u.title, level: u.level, text: `${u.summary} ${u.objective} ${(u.mistakes ?? []).join(" ")}`,
              ...(u.hi && (u.hi.title || hiText) ? { hi: { ...(u.hi.title ? { title: u.hi.title } : {}), ...(hiText ? { text: hiText } : {}) } } : {}),
              ...(Object.keys(l10n).length ? { l10n } : {}) };
          });
          const grounded = await answerFromUnitsAsync(q, us, lang, b.simpler === true ? { simpler: true } : undefined); // IN-10 «объясни проще»
          const e = { id: uuid(), studentId: user.id, courseId: courseId || bookId, question: q, lang,
            answer: grounded.answer, source: grounded.answer ? "ai" as const : null,
            aiMarked: !!grounded.answer, flagged: grounded.flagged, flaggedReason: grounded.flaggedReason, at: Date.now() };
          tutor.add(e);
          audit.add({ actorId: user.id, action: "tutor.ask", targetType: "tutor", targetId: e.id, meta: { courseId: e.courseId, flagged: e.flagged, reason: e.flaggedReason } });
          return json(res, 200, { entry: e });
        }
        if (req.method === "GET" && path === "/tutor/queue") {
          const cid = String(new URL(req.url ?? "/", "http://x").searchParams.get("courseId") ?? "");
          const queue = tutor.flagged(cid || undefined).filter(tutorVisible); // the class teacher's queue, not the book owner's
          return json(res, 200, { queue });
        }
        if (req.method === "POST" && path.startsWith("/tutor/") && path.endsWith("/answer")) {
          const e = tutor.byId(path.split("/")[2] ?? "");
          if (!e || !tutorVisible(e)) return json(res, 403, { error: "FORBIDDEN" });
          tutor.add({ ...e, answer: String(b.answer ?? ""), source: "teacher", aiMarked: false, flagged: false });
          return json(res, 200, { entry: tutor.byId(e.id) });
        }
        return json(res, 404, { error: "NO_ROUTE" });
      }
      // ---- V-12 «Мой герой — снаряжение»: earned gear, loadout, titles ----
      if (path === "/me/hero/gear") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const fresh = grantEarned(heroes.gear, user.id, gearFacts(user.id)); // lazy + idempotent
        const view = () => {
          const l = heroes.gear.loadout(user.id);
          const owned = heroes.gear.owned(user.id);
          return {
            owned: owned.map((o) => { const g = gearById(o.itemId)!; return { id: g.id, slot: g.slot, visual: g.visual, reasonKey: o.reasonKey, source: o.source, grantedAt: o.grantedAt, ...(g.perk ? { perk: g.perk } : {}), ...(g.titleKey ? { titleKey: g.titleKey } : {}) }; }),
            locked: GEAR.filter((g) => !owned.some((o) => o.itemId === g.id)).map((g) => ({ id: g.id, slot: g.slot, rule: g.rule })),
            loadout: { slots: l.slots, title: l.title },
            titles: titlesOf(heroes.gear, user.id), fresh,
          };
        };
        if (req.method === "GET") return json(res, 200, view());
        if (req.method === "PUT") {
          if (b.title !== undefined) {
            const t = b.title === null ? null : String(b.title);
            if (t !== null && !titlesOf(heroes.gear, user.id).includes(t)) return json(res, 403, { error: "TITLE_NOT_EARNED" });
            const l = heroes.gear.loadout(user.id); heroes.gear.putLoadout({ ...l, title: t });
            return json(res, 200, view());
          }
          const r = equip(heroes.gear, user.id, b.slot, b.itemId === null ? null : String(b.itemId ?? ""));
          if ("error" in r) return json(res, r.code, { error: r.error });
          return json(res, 200, view());
        }
        return json(res, 405, { error: "METHOD" });
      }
      // ---- Proposal #5: Co-op Social RPG (JRPG Role Skill Trees, Squad SOS Beacon, Class Community Goals) ----
      if (
        path === "/hero/skills" || path === "/me/hero/skills" ||
        path === "/hero/skills/role" || path === "/me/hero/skills/role" ||
        path === "/hero/skills/unlock" || path === "/me/hero/skills/unlock"
      ) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const totalXpOf = (uid: string) => ofUser(gamify.xpEvents, uid).reduce((a, e) => a + e.xp, 0);
        const skillView = () => {
          const totalXp = totalXpOf(user.id);
          const tree = heroes.coop.getSkillTree(user.id, user.regionCode);
          const totalPoints = totalSkillPoints(totalXp);
          const availablePoints = availableSkillPoints(totalXp, tree.unlockedNodes);
          return {
            roleId: tree.roleId,
            unlockedNodes: tree.unlockedNodes,
            totalXp,
            totalPoints,
            availablePoints,
            roles: COOP_ROLES,
            nodes: SKILL_NODES.map((n) => ({
              ...n,
              unlocked: tree.unlockedNodes.includes(n.id),
              canUnlock:
                !tree.unlockedNodes.includes(n.id) &&
                (n.prerequisite === null || tree.unlockedNodes.includes(n.prerequisite)) &&
                availablePoints > 0,
            })),
            tree,
          };
        };
        if (req.method === "GET" && (path === "/hero/skills" || path === "/me/hero/skills")) {
          return json(res, 200, skillView());
        }
        if (req.method === "POST" && (path === "/hero/skills/role" || path === "/me/hero/skills/role")) {
          const r = switchHeroRole(heroes.coop, user.id, user.regionCode, b.roleId ?? b.role);
          if ("error" in r) return json(res, r.code, { error: r.error });
          return json(res, 200, skillView());
        }
        if (req.method === "POST" && (path === "/hero/skills/unlock" || path === "/me/hero/skills/unlock")) {
          const totalXp = totalXpOf(user.id);
          const r = unlockSkillNode(heroes.coop, user.id, user.regionCode, b.nodeId, totalXp);
          if ("error" in r) return json(res, r.code, { error: r.error });
          const st = schools.schoolStudentByUserId(user.id);
          const firstCourseId =
            (st?.classId ? schools.classGroupById(st.classId)?.courseIds[0] : undefined) ??
            courses.enrollmentsOf(user.id)[0]?.courseId;
          if (firstCourseId) {
            if (r.node.id === "sage_3") grantItem(gamify, { userId: user.id, courseId: firstCourseId, kind: "insight", sourceId: `skill:${r.node.id}` });
            if (r.node.id === "guardian_1") grantItem(gamify, { userId: user.id, courseId: firstCourseId, kind: "shield", sourceId: `skill:${r.node.id}` });
            if (r.node.id === "healer_1") grantItem(gamify, { userId: user.id, courseId: firstCourseId, kind: "potion", sourceId: `skill:${r.node.id}` });
          }
          if (st?.classId) {
            const team = teamQuests.teamOfStudent(st.classId, user.id);
            contributeClassGoal(
              heroes.coop,
              { region: schools.schoolById(st.schoolId)?.region ?? user.regionCode, schoolId: st.schoolId, classId: st.classId },
              team?.name ?? "Class Heroes",
              15,
            );
          }
          return json(res, 200, { unlocked: r.node.id, ...skillView() });
        }
        return json(res, 405, { error: "METHOD" });
      }
      if (
        path === "/squads/sos" || path === "/me/squads/sos" ||
        /^\/(me\/)?squads\/sos\/[^/]+\/assist$/.test(path)
      ) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const st = schools.schoolStudentByUserId(user.id);
        const enrichBeacon = (sb: SquadSosBeacon) => {
          const c = courses.courseById(sb.courseId);
          const l = sb.lessonId ? c?.lessons.find((x) => x.id === sb.lessonId) : undefined;
          const t = sb.teamId ? teamQuests.teamById(sb.teamId) : undefined;
          const reqTree = heroes.coop.getSkillTree(sb.requesterId, sb.region);
          return {
            ...sb,
            requesterName: firstNameOf(sb.requesterId),
            requesterRole: reqTree.roleId,
            helperName: sb.helperId ? firstNameOf(sb.helperId) : null,
            courseTitle: c?.title ?? sb.courseId,
            lessonTitle: l?.title ?? null,
            teamName: t?.name ?? null,
            mine: sb.requesterId === user.id,
            canAssist: sb.status === "open" && sb.requesterId !== user.id,
          };
        };
        if (req.method === "GET" && (path === "/squads/sos" || path === "/me/squads/sos")) {
          if (!st?.classId) {
            return json(res, 200, { beacons: [], topics: SOS_TOPICS, assistCards: ASSIST_CARDS, communityGoal: null, classId: null });
          }
          const region = schools.schoolById(st.schoolId)?.region ?? user.regionCode;
          const goal = ensureClassCommunityGoal(heroes.coop, { region, schoolId: st.schoolId, classId: st.classId });
          const beacons = heroes.coop.beaconsOfClass(st.classId).slice(0, 30).map(enrichBeacon);
          return json(res, 200, {
            classId: st.classId,
            beacons,
            topics: SOS_TOPICS,
            assistCards: ASSIST_CARDS,
            communityGoal: goal,
          });
        }
        if (req.method === "POST" && (path === "/squads/sos" || path === "/me/squads/sos")) {
          if (!st?.classId) return json(res, 403, { error: "NOT_IN_CLASS" });
          if (!isSosTopic(b.topic)) return json(res, 400, { error: "BAD_TOPIC" });
          const cls = schools.classGroupById(st.classId);
          const courseId = String(b.courseId ?? "").trim() || (cls?.courseIds[0] ?? "");
          if (!courseId) return json(res, 400, { error: "BAD_COURSE" });
          const lessonId = b.lessonId ? String(b.lessonId).trim() || null : null;
          const team = teamQuests.teamOfStudent(st.classId, user.id);
          const region = schools.schoolById(st.schoolId)?.region ?? user.regionCode;
          const beacon: SquadSosBeacon = {
            id: uuid(),
            region,
            schoolId: st.schoolId,
            classId: st.classId,
            teamId: team?.id ?? null,
            requesterId: user.id,
            courseId,
            lessonId,
            topic: b.topic,
            status: "open",
            helperId: null,
            assistCardCode: null,
            assistNote: null,
            createdAt: Date.now(),
            assistedAt: null,
          };
          heroes.coop.putBeacon(beacon);
          return json(res, 201, { beacon: enrichBeacon(beacon) });
        }
        const am = /^\/(?:me\/)?squads\/sos\/([^/]+)\/assist$/.exec(path);
        if (req.method === "POST" && am) {
          const beaconId = decodeURIComponent(am[1]!);
          const beacon = heroes.coop.beaconById(beaconId);
          if (!beacon) return json(res, 404, { error: "NOT_FOUND" });
          if (!st?.classId || st.classId !== beacon.classId) return json(res, 403, { error: "FORBIDDEN" });
          if (beacon.requesterId === user.id) return json(res, 400, { error: "SELF_ASSIST_FORBIDDEN" });
          if (beacon.status !== "open") return json(res, 409, { error: "ALREADY_ASSISTED" });
          const rawCard = b.assistCardCode ?? b.cardCode ?? "card_step_by_step";
          const card = assistCardByCode(rawCard);
          if (!card) return json(res, 400, { error: "BAD_ASSIST_CARD" });
          const updated: SquadSosBeacon = {
            ...beacon,
            status: "assisted",
            helperId: user.id,
            assistCardCode: card.code,
            assistNote: card.noteEn,
            assistedAt: Date.now(),
          };
          heroes.coop.putBeacon(updated);
          const helperTree = heroes.coop.getSkillTree(user.id, user.regionCode);
          const healerBonus = helperTree.unlockedNodes.includes("healer_2") ? SOS_HEALER_BONUS_XP : 0;
          const xpAwarded = SOS_ASSIST_XP + healerBonus;
          gamify.xpEvents.push({ id: uuid(), userId: user.id, kind: "sos_assist", xp: xpAwarded, at: Date.now(), ref: beacon.id });
          touchStreak(streakOf(gamify, user.id));
          const itemKind = card.itemKind === "shield" || beacon.topic === "need_raid_buff" ? "shield" : "insight";
          const grantedItem = grantItem(gamify, {
            userId: beacon.requesterId,
            courseId: beacon.courseId,
            kind: itemKind,
            sourceId: `sos:${beacon.id}`,
          });
          const helperTeam = teamQuests.teamOfStudent(beacon.classId, user.id);
          const communityGoal = contributeClassGoal(
            heroes.coop,
            { region: beacon.region, schoolId: beacon.schoolId, classId: beacon.classId },
            helperTeam?.name ?? "Class Heroes",
            xpAwarded,
          );
          return json(res, 200, {
            beacon: enrichBeacon(updated),
            xpAwarded,
            healerBonus,
            grantedItem: { kind: grantedItem?.kind ?? itemKind, userId: beacon.requesterId, courseId: beacon.courseId },
            communityGoal,
          });
        }
        return json(res, 405, { error: "METHOD" });
      }
      const cgMatch = /^\/(?:me\/)?classes\/([^/]+)\/community-goal(?:\/(contribute))?$/.exec(path);
      if (cgMatch) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const classId = decodeURIComponent(cgMatch[1]!);
        const cls = schools.classGroupById(classId);
        if (!cls) return json(res, 404, { error: "CLASS_NOT_FOUND" });
        const st = schools.schoolStudentByUserId(user.id);
        const canAccess = st?.classId === cls.id || isSchoolStaff(store.rolesOf(user.id), cls.schoolId);
        if (!canAccess) return json(res, 403, { error: "FORBIDDEN" });
        const region = schools.schoolById(cls.schoolId)?.region ?? user.regionCode;
        if (req.method === "GET" && !cgMatch[2]) {
          const goal = ensureClassCommunityGoal(heroes.coop, { region, schoolId: cls.schoolId, classId: cls.id });
          return json(res, 200, {
            goal,
            progressPct: Math.min(100, Math.round((goal.currentXp / Math.max(1, goal.targetXp)) * 100)),
          });
        }
        if (req.method === "POST" && cgMatch[2] === "contribute") {
          const amount = Number(b.xp ?? b.amount ?? 15);
          if (!Number.isInteger(amount) || amount < 1 || amount > 500) {
            return json(res, 400, { error: "BAD_XP" });
          }
          const team = teamQuests.teamOfStudent(cls.id, user.id);
          const squadKey = String(b.squadName ?? "").trim() || team?.name || "Class Heroes";
          const goal = contributeClassGoal(
            heroes.coop,
            { region, schoolId: cls.schoolId, classId: cls.id },
            squadKey,
            amount,
          );
          return json(res, 200, {
            goal,
            progressPct: Math.min(100, Math.round((goal.currentXp / Math.max(1, goal.targetXp)) * 100)),
          });
        }
        return json(res, 405, { error: "METHOD" });
      }
      // ---- Proposal #7: Knowledge Merchant & Interactive Campfire Rest ----
      if (
        path === "/merchant" || path === "/me/merchant" ||
        path === "/merchant/haggle" || path === "/me/merchant/haggle" ||
        path === "/merchant/buy" || path === "/me/merchant/buy"
      ) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const st = schools.schoolStudentByUserId(user.id);
        const firstCourseId =
          (st?.classId ? schools.classGroupById(st.classId)?.courseIds[0] : undefined) ??
          courses.enrollmentsOf(user.id)[0]?.courseId;
        if (req.method === "GET" && (path === "/merchant" || path === "/me/merchant")) {
          return json(res, 200, merchantCampfire.getMerchant(user.id, heroes));
        }
        if (req.method === "POST" && (path === "/merchant/haggle" || path === "/me/merchant/haggle")) {
          const r = merchantCampfire.haggle(user.id, b.itemId, b.answerIndex);
          if (!r.ok) return json(res, r.code, { error: r.error });
          if (r.xpAwarded > 0) {
            gamify.xpEvents.push({
              id: uuid(),
              userId: user.id,
              kind: "moment_correct",
              xp: r.xpAwarded,
              at: Date.now(),
              ref: `merchant_haggle:${r.itemId}`,
            });
          }
          return json(res, 200, {
            ...r,
            merchant: merchantCampfire.getMerchant(user.id, heroes),
          });
        }
        if (req.method === "POST" && (path === "/merchant/buy" || path === "/me/merchant/buy")) {
          const r = merchantCampfire.buy(user.id, b.itemId, heroes);
          if (!r.ok) return json(res, r.code, { error: r.error, coins: r.coins, required: r.required });
          if (r.itemId === "streak_freeze") {
            const strk = streakOf(gamify, user.id);
            strk.freezes += 1;
          }
          let grantedCard: { unitId: string; title: string; isNew: boolean; leveledUpTo?: number } | null = null;
          if (r.itemId === "knowledge_scroll" && firstCourseId) {
            const courseObj = courses.courseById(firstCourseId);
            const candidateUnits: { id: string; title: string }[] = [
              ...unitsForCourse(firstCourseId).map((u) => ({ id: u.id, title: u.title })),
              ...(courseObj?.lessons ?? []).map((l) => ({ id: `lesson:${l.id}`, title: l.title })),
              { id: `course:${firstCourseId}:scroll`, title: courseObj?.title || "Course Knowledge" },
            ];
            const unowned = candidateUnits.find((u) => !collection.byUnit(user.id, u.id));
            const unit = unowned ?? candidateUnits[0]!;
            const drop = dropKnowledgeCard(collection, user.id, firstCourseId, "merchant:scroll", unit);
            if (!drop.isNew) {
              const upgraded = activateCard(wakeCard(drop.card), true);
              collection.replace(user.id, upgraded);
              grantedCard = { unitId: unit.id, title: unit.title, isNew: false, leveledUpTo: upgraded.activationLevel };
              gamify.xpEvents.push({ id: uuid(), userId: user.id, kind: "quest_complete", xp: 10, at: Date.now(), ref: `merchant_scroll_dup:${firstCourseId}` });
            } else {
              grantedCard = { unitId: unit.id, title: unit.title, isNew: true };
            }
          }
          if (r.grantedItem && firstCourseId) {
            grantItem(gamify, {
              userId: user.id,
              courseId: firstCourseId,
              kind: r.grantedItem,
              sourceId: `merchant:${r.itemId}:${r.state.dayKey}`,
            });
          }
          if (r.xpAwarded > 0) {
            gamify.xpEvents.push({
              id: uuid(),
              userId: user.id,
              kind: "quest_complete",
              xp: r.xpAwarded,
              at: Date.now(),
              ref: `merchant_buy:${r.itemId}`,
            });
          }
          return json(res, 200, {
            ...r,
            grantedCard,
            merchant: merchantCampfire.getMerchant(user.id, heroes),
          });
        }
        return json(res, 405, { error: "METHOD" });
      }
      if (
        path === "/campfire" || path === "/me/campfire" ||
        path === "/campfire/spark" || path === "/me/campfire/spark" ||
        path === "/campfire/stew" || path === "/me/campfire/stew" ||
        path === "/campfire/mindful-break" || path === "/me/campfire/mindful-break"
      ) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const st = schools.schoolStudentByUserId(user.id);
        const firstCourseId =
          (st?.classId ? schools.classGroupById(st.classId)?.courseIds[0] : undefined) ??
          courses.enrollmentsOf(user.id)[0]?.courseId;
        const resolveSquad = (requested?: unknown): { squadId: string; memberIds: string[] } => {
          const team = st?.classId ? teamQuests.teamOfStudent(st.classId, user.id) : undefined;
          const reqId = typeof requested === "string" && requested.trim() ? requested.trim() : null;
          if (reqId) {
            if (team && team.id === reqId) return { squadId: team.id, memberIds: team.memberUserIds };
            const byId = teamQuests.teamById(reqId);
            if (byId) return { squadId: byId.id, memberIds: byId.memberUserIds };
            return { squadId: reqId, memberIds: team?.memberUserIds ?? [user.id] };
          }
          if (team) return { squadId: team.id, memberIds: team.memberUserIds };
          if (st?.classId) return { squadId: st.classId, memberIds: [user.id] };
          return { squadId: `solo:${user.id}`, memberIds: [user.id] };
        };
        if (req.method === "GET" && (path === "/campfire" || path === "/me/campfire")) {
          const { squadId } = resolveSquad(u.searchParams.get("squadId"));
          return json(res, 200, merchantCampfire.getCampfire(user.id, squadId, heroes));
        }
        if (req.method === "POST" && (path === "/campfire/spark" || path === "/me/campfire/spark")) {
          const { squadId } = resolveSquad(b.squadId);
          const r = merchantCampfire.igniteSpark(
            user.id,
            { answerIndex: b.answerIndex, mood: b.mood },
            heroes,
          );
          if (!r.ok) return json(res, r.code, { error: r.error });
          gamify.xpEvents.push({
            id: uuid(),
            userId: user.id,
            kind: "moment_correct",
            xp: r.xpAwarded,
            at: Date.now(),
            ref: `campfire_spark:${r.rest.lastRestDay}`,
          });
          touchStreak(streakOf(gamify, user.id));
          return json(res, 200, {
            ...r,
            campfire: merchantCampfire.getCampfire(user.id, squadId, heroes),
          });
        }
        if (req.method === "POST" && (path === "/campfire/stew" || path === "/me/campfire/stew")) {
          const { squadId, memberIds } = resolveSquad(b.squadId);
          const r = merchantCampfire.contributeStew(user.id, squadId, b.amount, heroes, memberIds);
          if (!r.ok) return json(res, r.code, { error: r.error, coins: r.coins, required: r.required });
          if (r.justActivated && firstCourseId) {
            for (const memberId of r.rewardedMembers) {
              grantItem(gamify, {
                userId: memberId,
                courseId: firstCourseId,
                kind: "shield",
                sourceId: `stew:${squadId}:shield`,
              });
              grantItem(gamify, {
                userId: memberId,
                courseId: firstCourseId,
                kind: "potion",
                sourceId: `stew:${squadId}:potion`,
              });
            }
          }
          return json(res, 200, {
            ...r,
            campfire: merchantCampfire.getCampfire(user.id, squadId, heroes),
          });
        }
        if (req.method === "POST" && (path === "/campfire/mindful-break" || path === "/me/campfire/mindful-break")) {
          const { squadId } = resolveSquad(b.squadId);
          const r = merchantCampfire.completeMindfulBreak(user.id, heroes);
          gamify.xpEvents.push({
            id: uuid(),
            userId: user.id,
            kind: "lesson_watch",
            xp: r.xpAwarded,
            at: Date.now(),
            ref: `campfire_break:${r.mindfulBreaksCount}`,
          });
          return json(res, 200, {
            ...r,
            campfire: merchantCampfire.getCampfire(user.id, squadId, heroes),
          });
        }
        return json(res, 405, { error: "METHOD" });
      }
      // ---- S-5 hero editor: preset looks + progress-unlocked items ----
      if (path === "/me/hero") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const h0 = heroes.get(user.id);
        const entries = progress.all(user.id);
        // muse #83: chars from server-side progress facts; write only on change (no write-on-GET)
        const h = { ...unlockByProgress(h0, entries.filter((p) => p.state === "watched" || p.state === "passed").length), chars: charsFromProgress(entries) };
        if (JSON.stringify(h.look) !== JSON.stringify(h0.look) || JSON.stringify(h.chars) !== JSON.stringify(h0.chars) || h.unlockedItems.length !== h0.unlockedItems.length) heroes.put(h);
        if (req.method === "GET")
          return json(res, 200, { hero: h, presets: HERO_PRESETS, expressions: VRM_EXPRESSIONS, items: HERO_ITEMS });
        if (req.method === "PUT") {
          const r = applyLook(h, { look: (b.look ?? {}) as never, params: (b.params ?? {}) as never });
          if ("error" in r) return json(res, 400, { error: r.error });
          heroes.put(r);
          return json(res, 200, { hero: r });
        }
        return json(res, 405, { error: "METHOD" });
      }
      // ---- V-3 «Карта героя»: the student's course as a quest map (server-computed states) ----
      if (req.method === "GET" && path === "/me/map") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const st = schools.schoolStudentByUserId(user.id);
        const mine = coursesForStudent(user.id, courses, schools, courses.enrollmentsOf(user.id).filter((e) => e.status !== "dropped"));
        const asked = new URL(req.url ?? "/", "http://x").searchParams.get("courseId");
        const rows = progress.all(user.id);
        // default: the course touched most recently, else the first on the path
        const recent = [...rows].sort((a, b) => b.updatedAt - a.updatedAt).find((p) => mine.some((c) => c.id === p.courseId));
        const c = asked ? mine.find((x) => x.id === asked) : (mine.find((x) => x.id === recent?.courseId) ?? mine[0]);
        if (asked && !c) return json(res, 403, { error: "NOT_ENROLLED" });
        const list = mine.map((x) => ({ id: x.id, title: x.title }));
        if (!c) return json(res, 200, { map: null, courses: list });
        const program = st?.program ?? null;
        const pathLessons = programPath(c.lessons, program);
        const done = new Set(rows.filter((p) => p.courseId === c.id && ["watched", "passed", "skipped"].includes(p.state)).map((p) => p.lessonId));
        const placement = prologue.finishedOf(user.id).at(-1)?.result?.placements.find((p) => p.courseId === c.id) ?? null;
        const map = buildHeroMap({
          course: { id: c.id, title: c.title, lessons: pathLessons, sections: programSections(c.sections, c.lessons, program) },
          doneLessonIds: done,
          gates: gates.gatesOf(c.id).map((g) => ({ id: g.id, afterSectionId: g.afterSectionId, title: g.title, accepted: gates.latestSubmission(g.id, user.id)?.status === "accepted" })),
          exams: exams.examsOf(c.id).map((e) => ({ id: e.id, title: e.title, passed: !!exams.latestAttempt(e.id, user.id)?.passed })),
          startLessonId: placement?.startLessonId ?? null,
        });
        return json(res, 200, { map, courses: list });
      }
      // muse #83 🟠: POST /me/hero/action REMOVED — a client could spam action names
      // and max every characteristic in a minute. Growth is derived from recorded
      // progress facts inside GET /me/hero (charsFromProgress), never client-claimed.
      // hero path: arcs from a course assembly's modules (act=module, trial=exam/project)
      if (req.method === "GET" && path.startsWith("/me/hero/path/")) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const cid = path.split("/")[4] ?? "";
        const asm = assemblies.assemblyById(cid) ?? { modules: [], lessons: [] };
        const done = new Set(progress.all(user.id).filter((p) => p.state === "watched" || p.state === "passed").map((p) => p.lessonId));
        const mods = (asm.modules as { id: string; title: string; lessonIds: string[] }[]).map((m) => ({ id: m.id, title: m.title, lessonIds: m.lessonIds }));
        // trials = course projects; unattributed trials go to the last arc
        const trials = [...(projects?.projects?.values() ?? [])]
          .filter((x: { courseId: string }) => x.courseId === cid)
          .map((x: { id: string }) => ({ kind: "project" as const, id: x.id }));
        const trialsDone = new Set(progress.all(user.id).filter((p) => p.state === "passed").map((p) => p.lessonId));
        return json(res, 200, { path: heroPath(cid, mods, trials, done, trialsDone) });
      }
      // ---- Package A (A1–A4): Ed25519 Verifiable Cards, Skill Test-Out, Mnemonic Alchemy & Dual Pets / Seasons ----
      if (req.method === "GET" && path.startsWith("/verify/card/")) {
        const cardId = decodeURIComponent(path.split("/")[3] ?? "");
        const found = collection.byCardId?.(cardId);
        if (!found) return json(res, 404, { error: "CARD_NOT_FOUND" });
        // never signed on read: an unsigned or flagged card reports as invalid
        return json(res, 200, {
          card: found,
          ...buildVerifiableCardCredential(found, { revocation: revocations.get(found.id) ?? null }),
        });
      }
      if (req.method === "POST" && path === "/verify/card") {
        // the verifier never chooses the key: a caller-supplied key would let
        // anyone "verify" a card they signed themselves
        if (b.publicKey !== undefined) return json(res, 400, { error: "PUBLIC_KEY_NOT_ACCEPTED", hint: "keys come from GET /verify/keys" });
        const rawCard = (b.card && typeof b.card === "object" ? b.card : b) as Record<string, unknown>;
        const cid = String(rawCard.cardId ?? rawCard.id ?? "");
        const result = buildVerifiableCardCredential(rawCard as any, { revocation: cid ? revocations.get(cid) ?? null : null });
        return json(res, 200, result);
      }
      // course roster for the course's own staff (skill measurement, mission results)
      {
        const rr = /^\/courses\/([^/]+)\/roster$/.exec(path);
        if (req.method === "GET" && rr) {
          const user = authed(req);
          if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
          const course = courses.courseById(decodeURIComponent(rr[1]!));
          if (!course) return json(res, 404, { error: "COURSE_NOT_FOUND" });
          if (course.ownerUserId !== user.id && !store.rolesOf(user.id).some((x) => x.kind === "platform_admin")) return json(res, 403, { error: "FORBIDDEN" });
          return json(res, 200, {
            learners: courses.enrollmentsByCourse(course.id).map((e) => ({ userId: e.userId, displayName: store.userById(e.userId)?.displayName ?? "—" })),
          });
        }
      }
      // ---- Ratings (ratings.ts): learner sees self, teacher sees course, sponsor sees aggregates ----
      {
        const rm = /^\/ratings\/([^/]+)\/(me|teacher|sponsor|missions)$/.exec(path);
        if (rm) {
          const user = authed(req);
          if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
          const courseId = decodeURIComponent(rm[1]!);
          const course = courses.courseById(courseId);
          if (!course) return json(res, 404, { error: "COURSE_NOT_FOUND" });
          const roles = store.rolesOf(user.id);
          const isPlatform = roles.some((x) => x.kind === "platform_admin");
          const isCourseStaff = isPlatform || course.ownerUserId === user.id;
          const nameOf = (id: string) => store.userById(id)?.displayName ?? "—";
          if (req.method === "GET" && rm[2] === "me")
            return json(res, 200, learnerView(courseRatings(ratings, courseId), user.id));
          if (req.method === "GET" && rm[2] === "teacher") {
            if (!isCourseStaff) return json(res, 403, { error: "FORBIDDEN" });
            return json(res, 200, ratingsTeacherView(courseRatings(ratings, courseId), nameOf));
          }
          if (req.method === "GET" && rm[2] === "sponsor") {
            if (!isPlatform && !roles.some((x) => x.kind === "sponsor")) return json(res, 403, { error: "FORBIDDEN" });
            return json(res, 200, sponsorView(courseRatings(ratings, courseId), (id) => {
              const p = store.userById(id);
              return p ? { name: p.displayName, adult: !isUnder18(p.birthYear, p.birthMonth), optIn: ratings.talentOptIn(id) } : undefined;
            }));
          }
          if (req.method === "POST" && rm[2] === "missions") {
            // teacher records a mission result that happened outside a raid (project, defence, field task)
            if (!isCourseStaff) return json(res, 403, { error: "FORBIDDEN" });
            const uid = String(b.userId ?? "");
            const missionId = String(b.missionId ?? "").trim();
            const quality = Number(b.quality);
            if (!store.userById(uid) || !missionId || missionId.length > 120 || !Number.isFinite(quality) || quality < 0 || quality > 100)
              return json(res, 400, { error: "BAD_INPUT" });
            const teamKey = typeof b.teamKey === "string" && b.teamKey ? b.teamKey.slice(0, 120) : null;
            ratings.addMission({ userId: uid, courseId, missionId: `teacher:${missionId}`, teamKey, quality: Math.round(quality), at: Date.now(), source: "teacher" });
            audit.add({ actorId: user.id, action: "ratings.mission", targetType: "user", targetId: uid, meta: { courseId, missionId, quality } });
            return json(res, 201, { ok: true });
          }
          return json(res, 405, { error: "METHOD" });
        }
      }
      // ---- course card albums + lesson secrets (albums.ts) ----
      {
        const am = /^\/me\/albums(?:\/([^/]+))?$/.exec(path);
        const sm = /^\/me\/secret\/([^/]+)\/([^/]+)(\/claim)?$/.exec(path);
        if ((am && req.method === "GET") || sm) {
          const user = authed(req);
          if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
          const enrolled = (cid: string) => courses.enrollmentsOf(user.id).some((e) => e.courseId === cid);
          if (am) {
            const st = schools.schoolStudentByUserId(user.id);
            const raidsOf = (cid: string) => st?.classId ? dungeons.raids.raidsOfClass(st.classId).filter((r) => r.courseId === cid) : [];
            const templatesOf = (cid: string) => battleCards.all().filter((t) => !t.archived && t.scenarios.includes("raid") && (t.scope !== "course" || t.courseId === cid));
            const albumOf = (cid: string) => {
              const c = courses.courseById(cid);
              // same rule as the battle screen: lessons finished earlier always have their card
              const passed = new Set(progress.byCourse(user.id, cid).filter((x) => x.state === "watched" || x.state === "passed").map((x) => x.lessonId));
              for (const l of c?.lessons ?? []) if (passed.has(l.id)) dropKnowledgeCard(collection, user.id, cid, l.id, { id: l.id, title: l.title });
              return c ? buildAlbum(c, collection.ofUser(user.id), templatesOf(cid), raidsOf(cid)) : null;
            };
            if (am[1]) {
              const cid = decodeURIComponent(am[1]);
              if (!enrolled(cid)) return json(res, 403, { error: "NOT_ENROLLED" });
              const album = albumOf(cid);
              return album ? json(res, 200, { album }) : json(res, 404, { error: "COURSE_NOT_FOUND" });
            }
            return json(res, 200, {
              albums: courses.enrollmentsOf(user.id).flatMap((e) => {
                const a = albumOf(e.courseId);
                return a ? [{ courseId: a.courseId, title: a.title, found: a.found, total: a.total, secretsFound: a.secretsFound, secretsTotal: a.secretsTotal }] : [];
              }),
            });
          }
          const cid = decodeURIComponent(sm![1]!), lid = decodeURIComponent(sm![2]!);
          const course = courses.courseById(cid);
          const lesson = course?.lessons.find((l) => l.id === lid);
          if (!course || !lesson) return json(res, 404, { error: "LESSON_NOT_FOUND" });
          if (!enrolled(cid)) return json(res, 403, { error: "NOT_ENROLLED" });
          const moment = secretMomentOf(user.id, lid, lesson.durationSec);
          const found = !!collection.byUnit(user.id, secretUnitId(lid));
          const now = Date.now();
          if (!sm![3]) {
            if (req.method !== "GET") return json(res, 405, { error: "METHOD" });
            if (!moment || found) return json(res, 200, { secret: null, found });
            secretSessions.arm(user.id, lid, now); // the server's clock starts here
            return json(res, 200, { secret: { ...moment, visibleSec: SECRET_VISIBLE_SEC }, found: false });
          }
          if (req.method !== "POST") return json(res, 405, { error: "METHOD" });
          if (!moment) return json(res, 404, { error: "NO_SECRET" });
          if (found) return json(res, 409, { error: "ALREADY_FOUND" });
          const armedAt = secretSessions.armedAt(user.id, lid, now);
          if (armedAt === undefined) return json(res, 409, { error: "NOT_ARMED" });
          // at least ~the time it takes to watch up to the secret must really have passed
          if (now - armedAt < moment.atSec * 1000 * 0.9) return json(res, 409, { error: "TOO_EARLY" });
          const card = trophyCard(user.id, cid, `secret:${lid}`, { id: secretUnitId(lid), title: `Secret of “${lesson.title}”` }, { rarity: "rare", mastery: 25 });
          collection.add(user.id, card);
          audit.add({ actorId: user.id, action: "secret.found", targetType: "lesson", targetId: lid, meta: { courseId: cid } });
          return json(res, 201, { card: collection.byUnit(user.id, secretUnitId(lid)) });
        }
      }
      if (req.method === "GET" && path === "/me/unlocks") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        return json(res, 200, { features: featureUnlocks(user.id, courses, progress) });
      }
      if (req.method === "PUT" && path === "/me/talent-pool") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const optIn = b.optIn === true;
        // minors are never shown to sponsors by name — they cannot opt in
        if (optIn && isUnder18(user.birthYear, user.birthMonth)) return json(res, 403, { error: "MINOR_NOT_ALLOWED" });
        ratings.setTalentOptIn(user.id, optIn);
        audit.add({ actorId: user.id, action: "me.talent_pool", targetType: "user", targetId: user.id, meta: { optIn } });
        return json(res, 200, { optIn });
      }
      if (req.method === "POST" && path === "/admin/sponsors") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!store.rolesOf(user.id).some((x) => x.kind === "platform_admin")) return json(res, 403, { error: "FORBIDDEN" });
        const target = store.userById(String(b.userId ?? ""));
        if (!target) return json(res, 404, { error: "USER_NOT_FOUND" });
        if (isUnder18(target.birthYear, target.birthMonth)) return json(res, 400, { error: "SPONSOR_MUST_BE_ADULT" });
        if (!store.rolesOf(target.id).some((x) => x.kind === "sponsor")) store.putRole({ userId: target.id, kind: "sponsor", scope: {} });
        audit.add({ actorId: user.id, action: "admin.sponsor_grant", targetType: "user", targetId: target.id, meta: {} });
        return json(res, 200, { ok: true });
      }
      // ---- Mini-game: spot the difference / find the errors (minigames.ts) ----
      if (path.startsWith("/minigames/") || /^\/courses\/[^/]+\/minigames$/.test(path)) {
        const im = /^\/minigames\/images\/([a-z0-9.-]+)$/.exec(path);
        if (req.method === "GET" && im) {
          const file = im[1]!;
          if (!/^spot-[0-9a-f]{64}\.(png|jpg|webp)$/.test(file) || !checkImageSig(file, u.searchParams)) return json(res, 403, { error: "BAD_SIGNATURE" });
          const dir = mediaDir();
          const full = nodePath.join(dir, file);
          if (!fs.existsSync(full) && !(await ensureMediaFile(dir, file))) return json(res, 404, { error: "NOT_FOUND" });
          const mime = file.endsWith(".png") ? "image/png" : file.endsWith(".jpg") ? "image/jpeg" : "image/webp";
          res.writeHead(200, { "content-type": mime, "cache-control": "private, max-age=21600, immutable", "content-length": fs.statSync(full).size });
          fs.createReadStream(full).pipe(res);
          return;
        }
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const isPlatform = store.rolesOf(user.id).some((x) => x.kind === "platform_admin");
        const staffOf = (courseId: string) => isPlatform || courses.courseById(courseId)?.ownerUserId === user.id;
        const enrolledIn = (courseId: string) => courses.enrollmentsOf(user.id).some((e) => e.courseId === courseId);
        const staffView = (p: SpotPuzzle) => ({
          ...p,
          originalUrl: p.original ? signedImagePath(p.original.file) : null,
          modifiedUrl: p.modified ? signedImagePath(p.modified.file) : null,
        });
        const storeImage = async (buf: Buffer, mime: ImageMime, width: number, height: number, aiEdited: boolean): Promise<StoredImage> => {
          const { sha256, file } = fileFor(buf, mime);
          const dir = mediaDir();
          if (!fs.existsSync(nodePath.join(dir, file))) {
            const tmp = nodePath.join(dir, `.${file}.${uuid()}.tmp`);
            fs.writeFileSync(tmp, buf);
            await persistMediaFile(dir, tmp, file, mime as never, sha256);
          }
          return { file, sha256, mime, bytes: buf.length, width, height, aiEdited };
        };
        const cm = /^\/courses\/([^/]+)\/minigames$/.exec(path);
        if (req.method === "GET" && cm) {
          const courseId = decodeURIComponent(cm[1]!);
          if (staffOf(courseId)) return json(res, 200, { puzzles: minigames.ofCourse(courseId).map(staffView) });
          if (!enrolledIn(courseId)) return json(res, 403, { error: "NOT_ENROLLED" });
          return json(res, 200, {
            puzzles: minigames.ofCourse(courseId).filter((p) => p.status === "published")
              .map((p) => publicPuzzle(p, minigames.attempt(p.id, user.id), (img) => signedImagePath(img.file))),
          });
        }
        if (req.method === "POST" && path === "/minigames/spot") {
          const courseId = String(b.courseId ?? "");
          const course = courses.courseById(courseId);
          if (!course) return json(res, 404, { error: "COURSE_NOT_FOUND" });
          if (!staffOf(courseId)) return json(res, 403, { error: "FORBIDDEN" });
          const title = String(b.title ?? "").trim();
          if (!title || title.length > 120) return json(res, 400, { error: "BAD_TITLE" });
          const lessonId = typeof b.lessonId === "string" && course.lessons.some((l) => l.id === b.lessonId) ? b.lessonId : null;
          const p = newPuzzle({ courseId, lessonId, authorUserId: user.id, title, mode: b.mode === "find_errors" ? "find_errors" : "compare" });
          minigames.put(p);
          return json(res, 201, { puzzle: staffView(p) });
        }
        const pm = /^\/minigames\/spot\/([^/]+)(?:\/(image|regions|ai-edit|publish|start|click))?$/.exec(path);
        if (!pm) return json(res, 404, { error: "NO_ROUTE" });
        const p = minigames.get(decodeURIComponent(pm[1]!));
        if (!p) return json(res, 404, { error: "PUZZLE_NOT_FOUND" });
        const action = pm[2];
        const isStaff = staffOf(p.courseId);
        if (req.method === "GET" && !action) {
          if (isStaff) return json(res, 200, { puzzle: staffView(p) });
          if (p.status !== "published" || !enrolledIn(p.courseId)) return json(res, 404, { error: "PUZZLE_NOT_FOUND" });
          return json(res, 200, { puzzle: publicPuzzle(p, minigames.attempt(p.id, user.id), (img) => signedImagePath(img.file)) });
        }
        if (req.method !== "POST") return json(res, 405, { error: "METHOD" });
        // ---- teacher side ----
        if (action === "image" || action === "regions" || action === "ai-edit" || action === "publish") {
          if (!isStaff) return json(res, 403, { error: "FORBIDDEN" });
          if (p.status === "published" && action !== "publish") return json(res, 409, { error: "PUBLISHED_IS_READ_ONLY" });
          if (action === "image") {
            const which = b.which === "modified" ? "modified" : b.which === "original" ? "original" : null;
            const width = Number(b.width), height = Number(b.height);
            if (!which || !Number.isInteger(width) || !Number.isInteger(height) || width < 16 || height < 16 || width > 4096 || height > 4096)
              return json(res, 400, { error: "BAD_INPUT", hint: "which: original|modified, integer width/height" });
            const img = decodeImage(String(b.dataUrl ?? ""));
            if ("error" in img) return json(res, img.error === "TOO_LARGE" ? 413 : 400, { error: img.error });
            if (which === "modified" && p.original && (p.original.width !== width || p.original.height !== height)) return json(res, 400, { error: "SIZE_MISMATCH" });
            const stored = await storeImage(img.buf, img.mime, width, height, which === "modified" && b.aiEdited === true);
            // a new original makes the old changed picture and answers meaningless
            const next = (which === "original"
              ? { ...p, original: stored, modified: null, regions: [], updatedAt: Date.now() }
              : { ...p, modified: stored, updatedAt: Date.now() }) as SpotPuzzle;
            minigames.put(next);
            return json(res, 200, { puzzle: staffView(next) });
          }
          if (action === "regions") {
            const regions = checkRegions(b.regions);
            if ("error" in regions) return json(res, 400, { error: regions.error });
            const next = { ...p, regions, updatedAt: Date.now() };
            minigames.put(next);
            return json(res, 200, { puzzle: staffView(next) });
          }
          if (action === "ai-edit") {
            const model = currentImageEditModel();
            if (!model) return json(res, 501, { error: "AI_MODEL_NOT_CONFIGURED", hint: "use the in-browser edits, or set IMAGE_EDIT_MODEL_PATH on the server" });
            if (!p.original) return json(res, 409, { error: "UPLOAD_ORIGINAL_FIRST" });
            const asks = Array.isArray(b.regions) ? (b.regions as Record<string, unknown>[]) : [];
            const regions = asks.map((r) => ({ x: Number(r.x), y: Number(r.y), w: Number(r.w), h: Number(r.h), instruction: String(r.instruction ?? "").slice(0, 300) }));
            if (!regions.length || regions.length > 12 || regions.some((r) => ![r.x, r.y, r.w, r.h].every(Number.isFinite) || !r.instruction))
              return json(res, 400, { error: "BAD_REGIONS" });
            const src = fs.readFileSync(nodePath.join(mediaDir(), p.original.file));
            let out: { image: Buffer; mime: ImageMime };
            try { out = await model.edit({ image: src, mime: p.original.mime, regions }); }
            catch (e) { return json(res, 502, { error: "AI_EDIT_FAILED", detail: e instanceof Error ? e.message.slice(0, 200) : "" }); }
            const check = decodeImage(`data:${out.mime};base64,${out.image.toString("base64")}`);
            if ("error" in check) return json(res, 502, { error: "AI_EDIT_BAD_OUTPUT" });
            // the AI-changed picture is labelled for students (product rule: AI pictures are always marked)
            const stored = await storeImage(check.buf, check.mime, p.original.width, p.original.height, true);
            const next = { ...p, modified: stored, updatedAt: Date.now() };
            minigames.put(next);
            audit.add({ actorId: user.id, action: "minigame.ai_edit", targetType: "course", targetId: p.courseId, meta: { puzzleId: p.id, regions: regions.length } });
            return json(res, 200, { puzzle: staffView(next) });
          }
          // publish
          if (!p.original || !p.modified) return json(res, 409, { error: "IMAGES_REQUIRED" });
          if (p.original.sha256 === p.modified.sha256) return json(res, 409, { error: "IMAGES_IDENTICAL" });
          if (!p.regions.length) return json(res, 409, { error: "REGIONS_REQUIRED" });
          const next = { ...p, status: "published" as const, updatedAt: Date.now() };
          minigames.put(next);
          audit.add({ actorId: user.id, action: "minigame.publish", targetType: "course", targetId: p.courseId, meta: { puzzleId: p.id } });
          return json(res, 200, { puzzle: staffView(next) });
        }
        // ---- student side ----
        if (p.status !== "published" || !enrolledIn(p.courseId)) return json(res, 404, { error: "PUZZLE_NOT_FOUND" });
        const view = () => publicPuzzle(p, minigames.attempt(p.id, user.id), (img) => signedImagePath(img.file));
        if (action === "start") {
          if (!minigames.attempt(p.id, user.id))
            minigames.putAttempt({ puzzleId: p.id, userId: user.id, startedAt: Date.now(), found: [], misses: 0, lastClickAt: 0, finishedAt: null, quality: null });
          return json(res, 200, { puzzle: view() });
        }
        if (action === "click") {
          const x = Number(b.x), y = Number(b.y);
          if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return json(res, 400, { error: "BAD_POINT" });
          const out = spotClick(p, minigames.attempt(p.id, user.id), x, y);
          if ("error" in out) return json(res, out.error === "TOO_FAST" ? 429 : 409, { error: out.error });
          minigames.putAttempt(out.attempt);
          if (out.attempt.finishedAt !== null && out.attempt.quality !== null)
            ratings.addMission({ userId: user.id, courseId: p.courseId, missionId: `spot:${p.id}`, teamKey: null, quality: out.attempt.quality, at: out.attempt.finishedAt, source: "minigame" });
          return json(res, 200, {
            hit: out.hit,
            region: out.region ? { id: out.region.id, x: out.region.x, y: out.region.y, w: out.region.w, h: out.region.h, edit: out.region.edit, explanation: out.region.explanation } : null,
            puzzle: view(),
          });
        }
        return json(res, 404, { error: "NO_ROUTE" });
      }
      // ---- Skill cards (skill-cards.ts) ----
      if (path === "/skills" || path.startsWith("/skills/") || path === "/me/skills" || path.startsWith("/me/signing-keys") || /^\/courses\/[^/]+\/skills$/.test(path) || path.startsWith("/verify/skill/")) {
        if (req.method === "GET" && path.startsWith("/verify/skill/")) {
          const card = skills.card(decodeURIComponent(path.split("/")[3] ?? ""));
          const def = card && skills.def(card.skillDefId);
          if (!card || !def) return json(res, 404, { error: "CARD_NOT_FOUND" });
          return json(res, 200, skillCardView(card, def, skills, { revoked: !!revocations.get(card.id) }));
        }
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const roles = store.rolesOf(user.id);
        const isPlatform = roles.some((x) => x.kind === "platform_admin");
        const staffOf = (courseId: string) => isPlatform || courses.courseById(courseId)?.ownerUserId === user.id;
        if (req.method === "GET" && path === "/me/skills") {
          return json(res, 200, {
            cards: skills.cardsOfUser(user.id).flatMap((c) => {
              const d = skills.def(c.skillDefId);
              return d ? [skillCardView(c, d, skills, { revoked: !!revocations.get(c.id) })] : [];
            }),
          });
        }
        const cm = /^\/courses\/([^/]+)\/skills$/.exec(path);
        if (req.method === "GET" && cm) return json(res, 200, { skills: skills.defsOfCourse(decodeURIComponent(cm[1]!)) });
        if (req.method === "POST" && path === "/skills") {
          const courseId = String(b.courseId ?? "");
          const course = courses.courseById(courseId);
          if (!course) return json(res, 404, { error: "COURSE_NOT_FOUND" });
          if (!staffOf(courseId)) return json(res, 403, { error: "FORBIDDEN" });
          const kinds = ["engine_action", "code_accuracy", "typing", "creative", "other"], metrics = ["time_ms", "error_count", "wpm", "rubric_score"];
          const th = (b.thresholds ?? {}) as Record<string, unknown>;
          const title = String(b.title ?? "").trim(), standardTask = String(b.standardTask ?? "").trim(), environment = String(b.environment ?? "").trim();
          const direction = b.direction === "lower" ? "lower" : b.direction === "higher" ? "higher" : null;
          const t = { bronze: Number(th.bronze), silver: Number(th.silver), gold: Number(th.gold) };
          const ordered = direction === "lower" ? t.gold <= t.silver && t.silver <= t.bronze : t.gold >= t.silver && t.silver >= t.bronze;
          if (!title || title.length > 120 || !standardTask || standardTask.length > 2000 || !environment || environment.length > 200
            || !kinds.includes(String(b.kind)) || !metrics.includes(String(b.metric)) || !direction
            || ![t.bronze, t.silver, t.gold].every(Number.isFinite) || !ordered)
            return json(res, 400, { error: "BAD_SKILL", hint: "title, standardTask, environment, kind, metric, direction and ordered thresholds {bronze,silver,gold} are required" });
          const def = newSkillDefinition({
            courseId, authorUserId: course.ownerUserId, title, kind: b.kind as SkillDefinition["kind"], standardTask, environment,
            metric: b.metric as SkillDefinition["metric"], direction, thresholds: t,
            freshnessDays: Math.min(730, Math.max(30, Number(b.freshnessDays ?? 180) || 180)),
          });
          skills.putDef(def);
          audit.add({ actorId: user.id, action: "skill.define", targetType: "course", targetId: courseId, meta: { skillId: def.id } });
          return json(res, 201, { skill: def });
        }
        const sm = /^\/skills\/([^/]+)\/(measure|attestations)$/.exec(path);
        if (req.method === "POST" && sm) {
          const def = skills.def(decodeURIComponent(sm[1]!));
          if (!def) return json(res, 404, { error: "SKILL_NOT_FOUND" });
          if (sm[2] === "measure") {
            // tier 1: the teacher (or a platform-graded run) records the standard-task result
            if (!staffOf(def.courseId)) return json(res, 403, { error: "FORBIDDEN" });
            const subject = store.userById(String(b.userId ?? ""));
            const value = Number(b.value);
            const hardwareClass = String(b.hardwareClass ?? "").trim();
            if (!subject || !Number.isFinite(value) || value < 0 || !hardwareClass) return json(res, 400, { error: "BAD_INPUT", hint: "userId, value >= 0 and hardwareClass are required" });
            const card = cardFor(skills, subject.id, def);
            if (card.attestations.length >= MAX_ATTESTATIONS_PER_CARD) return json(res, 409, { error: "TOO_MANY_ATTESTATIONS" });
            const att = platformMeasurement(def, subject.id, value, hardwareClass);
            skills.putCard({ ...card, attestations: [...card.attestations, att] });
            audit.add({ actorId: user.id, action: "skill.measure", targetType: "user", targetId: subject.id, meta: { skillId: def.id, value, hardwareClass } });
            return json(res, 201, { attestation: att, card: skillCardView(skills.card(card.id)!, def, skills) });
          }
          // tiers 2–4 arrive already signed (school station / examiner / author); we only verify
          const att = b.attestation as SkillAttestation;
          if (!att || typeof att !== "object") return json(res, 400, { error: "ATTESTATION_REQUIRED" });
          if (att.tier === "measured") return json(res, 400, { error: "USE_MEASURE_ENDPOINT" });
          const subject = store.userById(String(att.subjectUserId ?? ""));
          if (!subject) return json(res, 404, { error: "SUBJECT_NOT_FOUND" });
          const card = cardFor(skills, subject.id, def);
          const verdict = verifyAttestation(att, card, def, skills);
          if (!verdict.valid) return json(res, 400, { error: "ATTESTATION_INVALID", reason: verdict.reason });
          if (card.attestations.some((x) => x.signature === att.signature)) return json(res, 409, { error: "DUPLICATE" });
          if (card.attestations.length >= MAX_ATTESTATIONS_PER_CARD) return json(res, 409, { error: "TOO_MANY_ATTESTATIONS" });
          skills.putCard({ ...card, attestations: [...card.attestations, att] });
          audit.add({ actorId: user.id, action: "skill.attest", targetType: "user", targetId: subject.id, meta: { skillId: def.id, tier: att.tier, issuer: att.issuer } });
          return json(res, 201, { card: skillCardView(skills.card(card.id)!, def, skills) });
        }
        // personal signing keys: authors and examiners register the PUBLIC half of a key made on their device
        if (req.method === "POST" && path === "/me/signing-keys") {
          if (!roles.some((x) => x.kind === "teacher" || x.kind === "school_admin" || x.kind === "platform_admin")) return json(res, 403, { error: "FORBIDDEN" });
          if (isUnder18(user.birthYear, user.birthMonth)) return json(res, 403, { error: "ADULTS_ONLY" });
          let publicKey: string;
          try {
            const k = createPublicKey(String(b.publicKey ?? ""));
            if (k.asymmetricKeyType !== "ed25519") throw new Error("type");
            publicKey = k.export({ type: "spki", format: "pem" }).toString();
          } catch { return json(res, 400, { error: "BAD_PUBLIC_KEY", hint: "an Ed25519 public key in PEM (SPKI)" }); }
          const keyId = keyIdOf(publicKey);
          // the same teacher registering their own active key again (a second browser tab, a retry) is a no-op
          const mine = skills.key(keyId);
          if (mine && mine.userId === user.id && mine.status === "active") return json(res, 200, { keyId });
          if (mine || trustedKeyById(keyId)) return json(res, 409, { error: "KEY_ALREADY_REGISTERED" });
          skills.putKey({ keyId, userId: user.id, publicKey, label: String(b.label ?? "").slice(0, 80), status: "active", registeredAt: Date.now() });
          audit.add({ actorId: user.id, action: "key.register", targetType: "user", targetId: user.id, meta: { keyId } });
          return json(res, 201, { keyId });
        }
        const km = /^\/me\/signing-keys\/([^/]+)\/revoke$/.exec(path);
        if (req.method === "POST" && km) {
          const k = skills.key(decodeURIComponent(km[1]!));
          if (!k || (k.userId !== user.id && !isPlatform)) return json(res, 404, { error: "KEY_NOT_FOUND" });
          skills.putKey({ ...k, status: "revoked" });
          audit.add({ actorId: user.id, action: "key.revoke", targetType: "user", targetId: k.userId, meta: { keyId: k.keyId } });
          return json(res, 200, { ok: true });
        }
        if (req.method === "GET" && path === "/me/signing-keys")
          return json(res, 200, { keys: skills.keys().filter((k) => k.userId === user.id) });
        return json(res, 404, { error: "NO_ROUTE" });
      }
      // offline verifiers (school servers, partner apps) sync these two lists
      if (req.method === "GET" && path === "/verify/keys") {
        return json(res, 200, {
          issuer: issuerId(),
          keys: trustedKeys().map((k) => ({ keyId: k.keyId, publicKey: k.publicKey, issuer: k.issuer, status: k.status, ...(k.label ? { label: k.label } : {}) })),
          // personal keys of authors/examiners are public too: a swapped key would be visible
          personalKeys: skills.keys().map((k) => ({ keyId: k.keyId, publicKey: k.publicKey, issuer: `user:${k.userId}`, status: k.status, registeredAt: k.registeredAt })),
        });
      }
      if (req.method === "GET" && path === "/verify/revocations") {
        // ids and dates only — the reason may name a child
        return json(res, 200, { revocations: revocations.all().map((r) => ({ cardId: r.cardId, revokedAt: r.revokedAt })) });
      }
      if (req.method === "POST" && path === "/verify/presentation") {
        const verdict = verifyPresentation(b.presentation, {
          nonce: typeof b.nonce === "string" ? b.nonce : undefined,
          audience: typeof b.audience === "string" ? b.audience : undefined,
        }, revocations);
        return json(res, 200, verdict);
      }
      {
        const cm = /^\/cards\/([^/]+)\/(present|revoke|reissue)$/.exec(path);
        if (req.method === "POST" && cm) {
          const user = authed(req);
          if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
          const cardId = decodeURIComponent(cm[1]!);
          const roles = store.rolesOf(user.id);
          const isPlatform = roles.some((r) => r.kind === "platform_admin");
          const skillCard = skills.card(cardId);
          if (skillCard && cm[2] === "revoke") {
            if (!isPlatform && courses.courseById(skillCard.courseId)?.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
            const reason = String(b.reason ?? "").trim();
            if (reason.length < 3 || reason.length > REVOKE_REASON_MAX) return json(res, 400, { error: "BAD_REASON" });
            if (revocations.get(cardId)) return json(res, 409, { error: "ALREADY_REVOKED" });
            const rec = { cardId, revokedAt: Date.now(), revokedBy: user.id, reason };
            revocations.put(rec);
            audit.add({ actorId: user.id, action: "card.revoke", targetType: "skill_card", targetId: cardId, meta: { ownerUserId: skillCard.userId } });
            return json(res, 200, { revocation: rec });
          }
          const card = collection.byCardId?.(cardId);
          if (!card) return json(res, 404, { error: "CARD_NOT_FOUND" });
          if (cm[2] === "present") {
            // holder binding: only the owner can wrap their card for a verifier
            if (card.userId !== user.id) return json(res, 403, { error: "NOT_CARD_OWNER" });
            const fail = cardUseFailure(card, revocations);
            if (fail) return json(res, 409, { error: fail });
            const presentation = presentCard(card, { id: user.id, displayName: user.displayName }, {
              ...(typeof b.audience === "string" ? { audience: b.audience } : {}),
              ...(typeof b.nonce === "string" && b.nonce ? { nonce: b.nonce } : {}),
              ...(typeof b.ttlSec === "number" ? { ttlMs: b.ttlSec * 1000 } : {}),
            });
            return json(res, 200, { presentation });
          }
          if (cm[2] === "revoke") {
            const owner = courses.courseById(card.courseId)?.ownerUserId;
            if (!isPlatform && owner !== user.id) return json(res, 403, { error: "FORBIDDEN" });
            const reason = String(b.reason ?? "").trim();
            if (reason.length < 3 || reason.length > REVOKE_REASON_MAX) return json(res, 400, { error: "BAD_REASON" });
            if (revocations.get(card.id)) return json(res, 409, { error: "ALREADY_REVOKED" });
            const rec = { cardId: card.id, revokedAt: Date.now(), revokedBy: user.id, reason };
            revocations.put(rec);
            audit.add({ actorId: user.id, action: "card.revoke", targetType: "card", targetId: card.id, meta: { ownerUserId: card.userId, courseId: card.courseId } });
            return json(res, 200, { revocation: rec });
          }
          // reissue: a card flagged by the integrity gate (bad signature, unknown
          // key, broken evidence) is re-signed ONLY by a platform admin, at a
          // level the admin states, and the act lands in the evidence chain + audit
          if (!isPlatform) return json(res, 403, { error: "FORBIDDEN" });
          if (!card.integrity) return json(res, 409, { error: "CARD_NOT_FLAGGED" });
          if (revocations.get(card.id)) return json(res, 409, { error: "CARD_REVOKED" });
          const level = Number(b.activationLevel), mastery = Number(b.mastery);
          if (!Number.isInteger(level) || level < 1 || level > 10 || !Number.isFinite(mastery) || mastery < 0 || mastery > 100)
            return json(res, 400, { error: "BAD_STATE", hint: "state the level (1..10) and mastery (0..100) the evidence supports" });
          // the old chain may be the broken part: start a fresh chain at "reissue" and
          // keep the old head in the audit log, so the card verifies again
          const { integrity: was, evidenceLog: oldLog, evidenceBase: _oldBase, evidenceHash: oldHead, ...rest } = card;
          void _oldBase;
          const now = Date.now();
          const reissued = signUnitCard({ ...rest, activationLevel: level, mastery, rarity: rarityOf(mastery) }, card.userId, now,
            { k: "reissue", at: now, lvl: level, m: mastery, src: user.id });
          collection.replace(card.userId ?? "", reissued);
          const stored = collection.byCardId?.(card.id);
          if (!stored || stored.integrity) return json(res, 500, { error: "REISSUE_FAILED" });
          audit.add({ actorId: user.id, action: "card.reissue", targetType: "card", targetId: card.id, meta: { reason: was?.reason ?? null, level, mastery, oldEvidenceHead: oldHead ?? null, oldEvidenceEvents: oldLog?.length ?? 0 } });
          return json(res, 200, { card: stored });
        }
      }
      if (req.method === "POST" && path === "/verify/card/mint-demo") {
        // dev and test tooling only: it puts a levelled card into the caller's collection
        if (process.env.NODE_ENV === "production") return json(res, 404, { error: "NOT_FOUND" });
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const uid = user.id;
        const courseId = String(b.courseId ?? "course-math-5");
        const unitId = String(b.unitId ?? "les-1");
        const title = String(b.title ?? "Сложение дробей с разными знаменателями");
        const dropped = unitCardDrop(uid, courseId, unitId, { id: unitId, title });
        const leveled = activateCard(activateCard(dropped, true), true);
        collection.replace(uid, leveled);
        return json(res, 200, {
          card: leveled,
          ...buildVerifiableCardCredential(leveled),
        });
      }
      // A2: Skill Constellation Test-Out ("Start from any node by testing prerequisites").
      // GET previews what the test covers (no answer keys). Taking it = quiz session kind "constellation_test_out".
      if (
        (req.method === "GET" || req.method === "POST") &&
        (/^\/me\/constellation\/[^/]+\/test-out$/.test(path) || path === "/training-camp/constellation/test-out")
      ) {
        if (req.method === "POST") return json(res, 410, { error: "USE_QUIZ_SESSION", hint: "POST /quiz/start {kind:'constellation_test_out', ref:nodeId, courseId}" });
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const pathCourseId = path.startsWith("/me/constellation/")
          ? decodeURIComponent(path.split("/")[3] ?? "course-math-5")
          : campCourse(user.id, u.searchParams.get("courseId"));
        const nodeId = String(u.searchParams.get("nodeId") ?? "star-linear-eq");
        const out = trainingCamp.testOutConstellationNode({ studentId: user.id, courseId: pathCourseId, nodeId, courses, progress });
        return json(res, 200, withoutAnswerKeys({ ...out, passed: false, scorePct: 0, xpAwarded: 0, unlockedNodeIds: [] }));
      }
      // A3: Mnemonic Alchemy, 10 Cognitive Magic Schools & Two-Currency Ethical Economy
      if (path === "/me/alchemy" || path.startsWith("/me/alchemy/") || path === "/alchemy" || path.startsWith("/alchemy/")) {
        const user = authed(req);
        // your own lab only: a userId in the request is ignored; changes need a signed-in learner
        if (!user && req.method !== "GET") return json(res, 401, { error: "UNAUTHORIZED" });
        const uid = user?.id ?? "demo-student";
        unifiedLoop.getUnifiedHud(uid, unifiedDeps);
        const normPath = path.startsWith("/me/") ? path.slice(3) : path;
        if (req.method === "GET" && normPath === "/alchemy") {
          return json(res, 200, alchemyMnemonics.getState(uid));
        }
        if (req.method === "POST" && normPath === "/alchemy/craft") {
          const out = alchemyMnemonics.craftSpell(uid, {
            unitId: String(b.unitId ?? "les-1"),
            unitTitle: typeof b.unitTitle === "string" ? b.unitTitle : undefined,
            courseId: typeof b.courseId === "string" ? b.courseId : undefined,
            school: String(b.school ?? "loci") as MnemonicSchoolId,
            language: (typeof b.language === "string" ? b.language : "ru") as MnemonicLanguage,
            title: String(b.title ?? ""),
            mnemonicText: String(b.mnemonicText ?? ""),
            visualAnchor: typeof b.visualAnchor === "string" ? b.visualAnchor : undefined,
            equipImmediately: b.equipImmediately !== false,
          });
          if ("error" in out) return json(res, 400, out);
          const hudBefore = unifiedLoop.getUnifiedHud(uid, unifiedDeps);
          if (hudBefore.onboarding.completedSteps.includes("first_lesson_card")) {
            unifiedLoop.completeOnboardingStep(uid, "alchemy_or_pet", unifiedDeps);
          }
          return json(res, 200, { ...out, state: alchemyMnemonics.getState(uid) });
        }
        const equipM = /^\/alchemy\/spells\/([^/]+)\/equip$/.exec(normPath);
        if (req.method === "POST" && equipM) {
          const spellId = decodeURIComponent(equipM[1] ?? "");
          const equip = b.equip !== false;
          const out = alchemyMnemonics.equipSpell(uid, spellId, equip);
          if ("error" in out) return json(res, 400, out);
          return json(res, 200, { ...out, state: alchemyMnemonics.getState(uid) });
        }
        const rechargeM = /^\/alchemy\/spells\/([^/]+)\/recharge$/.exec(normPath);
        if (req.method === "POST" && rechargeM) {
          const spellId = decodeURIComponent(rechargeM[1] ?? "");
          const out = alchemyMnemonics.rechargeSpell(
            uid,
            spellId,
            typeof b.recallAnswerText === "string" ? b.recallAnswerText : undefined,
          );
          if ("error" in out) return json(res, 404, out);
          return json(res, 200, { ...out, state: alchemyMnemonics.getState(uid) });
        }
        if (req.method === "POST" && normPath === "/alchemy/campfire-sleep") {
          const out = alchemyMnemonics.campfireSleep(uid);
          return json(res, 200, { ...out, state: alchemyMnemonics.getState(uid) });
        }
        if (req.method === "POST" && normPath === "/alchemy/slots/upgrade") {
          const out = alchemyMnemonics.upgradeSpellSlots(uid);
          if ("error" in out) return json(res, 400, out);
          return json(res, 200, { ...out, state: alchemyMnemonics.getState(uid) });
        }
        if ((req.method === "POST" || req.method === "GET") && normPath === "/alchemy/check-context") {
          const ctxKind = String(b.contextKind ?? u.searchParams.get("contextKind") ?? "practice");
          return json(res, 200, canUseMnemonicsInContext(ctxKind));
        }
        if (req.method === "POST" && normPath === "/alchemy/reputation/earn") {
          const source = String(b.source ?? "peer_review") as ReputationSourceKind;
          const amount = typeof b.amount === "number" ? Number(b.amount) : undefined;
          const out = alchemyMnemonics.earnReputation(uid, source, amount);
          return json(res, 200, { ...out, state: alchemyMnemonics.getState(uid) });
        }
        if (req.method === "POST" && normPath === "/alchemy/reputation/spend") {
          const kind = String(b.kind ?? "expert_critique_token") as ReputationSpendKind;
          const amount = typeof b.amount === "number" ? Number(b.amount) : undefined;
          const out = alchemyMnemonics.spendReputation(uid, kind, amount);
          if ("error" in out) return json(res, 400, out);
          return json(res, 200, { ...out, state: alchemyMnemonics.getState(uid) });
        }
        if (req.method === "POST" && normPath === "/alchemy/market/publish") {
          const out = alchemyMnemonics.publishToMarket(uid, {
            spellId: String(b.spellId ?? ""),
            authorName: user?.displayName ?? (typeof b.authorName === "string" ? b.authorName : undefined),
            priceReputation: typeof b.priceReputation === "number" ? Number(b.priceReputation) : undefined,
            regionTag: typeof b.regionTag === "string" ? b.regionTag : undefined,
          });
          if ("error" in out) return json(res, 400, out);
          return json(res, 200, { ...out, state: alchemyMnemonics.getState(uid) });
        }
        const buyM = /^\/alchemy\/market\/([^/]+)\/buy$/.exec(normPath);
        if (req.method === "POST" && buyM) {
          const listingId = decodeURIComponent(buyM[1] ?? "");
          const out = alchemyMnemonics.buyFromMarket(uid, listingId);
          if ("error" in out) return json(res, 400, out);
          return json(res, 200, { ...out, state: alchemyMnemonics.getState(uid) });
        }
        const outcomeM = /^\/alchemy\/market\/([^/]+)\/outcome$/.exec(normPath);
        if (req.method === "POST" && outcomeM) {
          const listingId = decodeURIComponent(outcomeM[1] ?? "");
          const out = alchemyMnemonics.recordMarketOutcome(uid, listingId, {
            baselineRecallPct: typeof b.baselineRecallPct === "number" ? Number(b.baselineRecallPct) : undefined,
            postMnemonicRecallPct: typeof b.postMnemonicRecallPct === "number" ? Number(b.postMnemonicRecallPct) : undefined,
            recalledCorrectly: typeof b.recalledCorrectly === "boolean" ? b.recalledCorrectly : undefined,
          });
          if ("error" in out) return json(res, 404, out);
          return json(res, 200, { ...out, state: alchemyMnemonics.getState(uid) });
        }
        return json(res, 404, { error: "NO_ROUTE" });
      }
      // A4: Dual Pets (Mastery Pet vs Mistake Pet Gatekeeper Boss)
      if (
        path === "/me/pets/dual" ||
        path.startsWith("/me/pets/mistake-boss/") ||
        path === "/pets/dual" ||
        path.startsWith("/pets/mistake-boss/")
      ) {
        const user = authed(req);
        if (!user && req.method !== "GET") return json(res, 401, { error: "UNAUTHORIZED" });
        const uid = user?.id ?? "demo-student";
        const normPath = path.startsWith("/me/") ? path.slice(3) : path;
        if (req.method === "GET" && normPath === "/pets/dual") {
          return json(res, 200, publicDualPets(dualPetsAndSeason.getDualPets(uid, mistakes)));
        }
        if (req.method === "POST" && normPath === "/pets/mistake-boss/seed") {
          // dev/test tooling: synthetic mistakes would let a student farm signed trophy cards
          if (process.env.NODE_ENV === "production") return json(res, 404, { error: "NOT_FOUND" });
          const count = typeof b.count === "number" ? Number(b.count) : 5;
          const courseId = typeof b.courseId === "string" ? b.courseId : "course-math-5";
          return json(res, 200, publicDualPets(dualPetsAndSeason.seedMistakeBoss(uid, mistakes, count, courseId)));
        }
        if (req.method === "POST" && normPath === "/pets/mistake-boss/fight") {
          return json(res, 410, { error: "USE_QUIZ_SESSION", hint: "POST /quiz/start {kind:'mistake_boss', ref:'mistakes'}" });
        }
        return json(res, 404, { error: "NO_ROUTE" });
      }
      // A4: Seasons (6–10 weeks), Tiered Leagues by Skill Level & Kind Streaks
      if (path === "/me/season" || path.startsWith("/me/season/") || path === "/season" || path.startsWith("/season/")) {
        const user = authed(req);
        if (!user && req.method !== "GET") return json(res, 401, { error: "UNAUTHORIZED" });
        const uid = user?.id ?? "demo-student";
        const normPath = path.startsWith("/me/") ? path.slice(3) : path;
        const skillLevelParam = b.skillLevel ?? u.searchParams.get("skillLevel");
        const userXp = ofUser(gamify.xpEvents, uid).reduce((s, e) => s + e.xp, 0);
        const skillLevel =
          skillLevelParam !== null && skillLevelParam !== undefined
            ? Number(skillLevelParam)
            : Math.max(1, levelForXp(userXp).level);
        if (req.method === "GET" && normPath === "/season") {
          return json(res, 200, dualPetsAndSeason.getSeasonHub(uid, skillLevel));
        }
        if (req.method === "POST" && normPath === "/season/contribute") {
          const xpDelta = typeof b.xpDelta === "number" ? Number(b.xpDelta) : 50;
          return json(res, 200, dualPetsAndSeason.contributeToSeason(uid, xpDelta, skillLevel));
        }
        if (req.method === "POST" && normPath === "/season/kind-streak/checkin") {
          const dayLabel = typeof b.dayLabel === "string" ? b.dayLabel : "Пт";
          return json(res, 200, dualPetsAndSeason.checkInKindStreak(uid, dayLabel));
        }
        if (req.method === "POST" && normPath === "/season/kind-streak/shield") {
          const reasonRu = typeof b.reasonRu === "string" ? b.reasonRu : undefined;
          return json(res, 200, dualPetsAndSeason.activateConnectivityShield(uid, reasonRu));
        }
        const cqM = /^\/season\/commute-quest\/([^/]+)\/complete$/.exec(normPath);
        if (req.method === "POST" && cqM) {
          const questId = decodeURIComponent(cqM[1] ?? "");
          const out = dualPetsAndSeason.completeCommuteQuest(uid, questId);
          if ("error" in out) return json(res, 404, out);
          return json(res, 200, out);
        }
        return json(res, 404, { error: "NO_ROUTE" });
      }
      // ---- Launch Package 1: Unified Student HUD, Progressive Onboarding & Cross-Loop Sync ----
      if (req.method === "GET" && (path === "/me/unified-hud" || path === "/unified-hud")) {
        const user = authed(req);
        const qUser = u.searchParams.get("userId");
        const uid = user?.id ?? (qUser && qUser.trim() ? qUser.trim() : "demo-student");
        return json(res, 200, unifiedLoop.getUnifiedHud(uid, unifiedDeps));
      }
      if (req.method === "POST" && (path === "/me/onboarding/complete-step" || path === "/onboarding/complete-step")) {
        const user = authed(req);
        const uid = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "demo-student");
        const stepId = String(b.stepId ?? b.step ?? "first_lesson_card") as OnboardingStepId;
        return json(res, 200, unifiedLoop.completeOnboardingStep(uid, stepId, unifiedDeps));
      }
      if (req.method === "POST" && (path === "/me/unified-hud/sync-event" || path === "/unified-hud/sync-event")) {
        const user = authed(req);
        const uid = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "demo-student");
        const eventKind = String(b.eventKind ?? b.kind ?? "lesson_completed") as CrossLoopEventKind;
        const out = unifiedLoop.syncCrossLoopEvent(
          uid,
          {
            eventKind,
            ...(typeof b.courseId === "string" ? { courseId: b.courseId } : {}),
            ...(typeof b.unitId === "string" ? { unitId: b.unitId } : {}),
            ...(typeof b.title === "string" ? { title: b.title } : {}),
            ...(typeof b.artifactUri === "string" ? { artifactUri: b.artifactUri } : {}),
            ...(typeof b.slot === "string" ? { slot: b.slot as any } : {}),
            ...(typeof b.projectType === "string" ? { projectType: b.projectType as any } : {}),
            ...(typeof b.prompt === "string" ? { prompt: b.prompt } : {}),
            ...(Array.isArray(b.options) ? { options: b.options.map((x) => String(x)) } : {}),
            ...(typeof b.chosenIndex === "number" ? { chosenIndex: b.chosenIndex } : {}),
            ...(typeof b.correctIndex === "number" ? { correctIndex: b.correctIndex } : {}),
            ...(typeof b.feedbackText === "string" ? { feedbackText: b.feedbackText } : {}),
            ...(typeof b.coinsDelta === "number" ? { coinsDelta: b.coinsDelta } : {}),
            ...(typeof b.reputationDelta === "number" ? { reputationDelta: b.reputationDelta } : {}),
          },
          unifiedDeps,
        );
        return json(res, 200, out);
      }
      // ---- Launch Package 2: Flagship Day-1 Tracks, Safe Sandboxed Code/SQL Runner, Production Readiness & HMAC Webhooks ----
      if (req.method === "GET" && path === "/flagship-tracks") {
        return json(res, 200, { tracks: FLAGSHIP_DAY1_TRACKS });
      }
      if (req.method === "POST" && /^\/me\/flagship-tracks\/[^/]+\/enroll$/.test(path)) {
        const user = authed(req);
        const [, , , rawTrackId] = path.split("/");
        const trackId = decodeURIComponent(rawTrackId ?? "");
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const userId = user?.id ?? "default-student";
        const displayName = typeof b.displayName === "string" ? b.displayName : user?.displayName;
        const enrolled = enrollInFlagshipTrack({
          trackId,
          userId,
          displayName,
          courses,
          collection,
          partnerMissions,
        });
        if (!enrolled) return json(res, 404, { error: "FLAGSHIP_TRACK_NOT_FOUND" });
        const unifiedHud = unifiedLoop.completeOnboardingStep(userId, "first_lesson_card", unifiedDeps);
        return json(res, 200, { ...enrolled, unifiedHud });
      }
      if (req.method === "POST" && path === "/me/sandbox/run-safe") {
        const rawLang = String(b.language ?? "javascript").toLowerCase();
        const language: SandboxLanguage =
          rawLang === "sql" ? "sql" : rawLang === "python" ? "python" : "javascript";
        const code = String(b.code ?? "");
        const testCases = Array.isArray(b.testCases) ? (b.testCases as SandboxTestCase[]) : [];
        const timeoutMs = b.timeoutMs !== undefined ? Number(b.timeoutMs) : 2500;
        const result = executeSandboxedCode({ language, code, testCases, timeoutMs });
        productionOps.recordSafeRun(result);
        return json(res, 200, result);
      }
      if (req.method === "GET" && path === "/health/production-readiness") {
        return json(res, 200, productionOps.getProductionReadiness());
      }
      if (req.method === "POST" && /^\/webhooks\/payments\/[^/]+$/.test(path)) {
        const [, , , rawProvider] = path.split("/");
        const provider = decodeURIComponent(rawProvider ?? "");
        const rawBody = (req as IncomingMessage & { rawBody?: string }).rawBody || JSON.stringify(b);
        const signatureHeader =
          (req.headers["x-webhook-signature"] as string | undefined) ??
          (typeof b.signature === "string" ? b.signature : undefined);
        const out = productionOps.processPaymentWebhook({
          provider,
          rawBody,
          parsedBody: b,
          signatureHeader,
        });
        return json(res, out.status, out);
      }
      if (req.method === "POST" && path === "/auth/otp/request") {
        const phoneNumber = String(b.phoneNumber ?? b.phone ?? "+91-98202-1122");
        const channel = b.channel === "sms" ? "sms" : "whatsapp";
        const displayName = typeof b.displayName === "string" ? b.displayName : undefined;
        const marketCode = typeof b.marketCode === "string" ? b.marketCode : undefined;
        const out = productionOps.requestPhoneOtp({ phoneNumber, channel, displayName, marketCode });
        return json(res, 200, out);
      }
      if (req.method === "POST" && path === "/auth/otp/verify") {
        const challengeId = typeof b.challengeId === "string" ? b.challengeId : undefined;
        const phoneNumber = typeof b.phoneNumber === "string" ? b.phoneNumber : undefined;
        const otpCode = String(b.otpCode ?? b.code ?? "");
        const out = productionOps.verifyPhoneOtp({ challengeId, phoneNumber, otpCode });
        return json(res, out.verified ? 200 : 401, out);
      }
      // ---- S-6..S-10 RPG loop / cards / reminders / simple / offline ----
      const isPackageBMeRoute =
        /^\/me\/(partner-missions|scholarships|multiclass|studio-room|knowledge-relay|peer-reviews|guilds|squads\/matchmake|squads\/[^/]+\/(contributions|overnight-digest)|jams|freelance)(\/|$)/.test(
          path,
        );
      if (path.startsWith("/me/") && !isPackageBMeRoute) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        // S-6: POST /me/quests/:lessonId/advance {step}
        if (req.method === "POST" && path.startsWith("/me/quests/") && path.endsWith("/advance")) {
          const lid = path.split("/")[3] ?? "";
          const q = quests.get(user.id, lid);
          const r = advanceQuest(q, String(b.step ?? ""));
          if ("error" in r) return json(res, 400, { error: r.error });
          quests.put(r);
          if (r.done.length === r.steps.length) { // S-7: completion drops a card per knowledge unit of the lesson
            const pkgU = packages.forLesson(lid) as { manifest?: { unitIds?: string[] } } | undefined;
            // muse #86 🟡: every unitId of a multi-unit lesson drops — not just unitIds[0]
            const drops = (pkgU?.manifest?.unitIds ?? [])
              .map((uid) => units.unitById(uid))
              .filter((un): un is NonNullable<typeof un> => !!un)
              .map((un) => { const c = unitCardDrop(user.id, String(b.courseId ?? ""), lid, { id: un.id, title: un.title }); collection.add(user.id, c); return c; });
            return drops.length ? json(res, 200, { quest: r, cardDrop: drops[0], cardDrops: drops }) : json(res, 200, { quest: r });
          }
          return json(res, 200, { quest: r });
        }
        if (req.method === "GET" && path === "/me/quests")
          return json(res, 200, { quests: [] }); // list stays client-side cheap
        // ---- IN-2 team quests (student side): own class only, own team's
        // SUM only — per-student counters and other teams' totals never leave.
        if (path === "/me/class-teams" && req.method === "GET") {
          const st = schools.schoolStudentByUserId(user.id);
          if (!st?.classId) return json(res, 200, { team: null, quests: [] });
          const team = teamQuests.teamOfStudent(st.classId, user.id);
          if (!team) return json(res, 200, { team: null, quests: [] });
          const quests = teamQuests.questsOfClass(st.classId).map((q) => ({ id: q.id, title: q.title, metric: q.metric, goal: q.goal, total: teamTotal(teamQuests, q.id, team), done: q.doneAt !== null }));
          return json(res, 200, { team: { id: team.id, name: team.name, memberUserIds: team.memberUserIds, memberCount: team.memberUserIds.length }, quests });
        }
        if (req.method === "POST" && path.startsWith("/me/class-teams/quests/") && path.endsWith("/contribute")) {
          const st = schools.schoolStudentByUserId(user.id);
          if (!st?.classId) return json(res, 403, { error: "NOT_IN_CLASS" });
          const q = teamQuests.questById(path.split("/")[4] ?? "");
          if (!q || q.classId !== st.classId) return json(res, 404, { error: "NO_QUEST" });
          const team = teamQuests.teamOfStudent(st.classId, user.id);
          if (!team) return json(res, 403, { error: "NOT_IN_TEAM" });
          const n = Number(b.n);
          if (!Number.isInteger(n) || n < 1 || n > 100) return json(res, 400, { error: "BAD_COUNT" });
          teamQuests.contribute(q.id, user.id, n, Date.now());
          const total = teamTotal(teamQuests, q.id, team);
          if (q.doneAt === null && total >= q.goal) teamQuests.putQuest({ ...q, doneAt: Date.now() });
          return json(res, 200, { total, goal: q.goal, done: total >= q.goal });
        }
        // IN-3: скан + офлайн-решение QR-карточки (чужая/поддельная → отказ)
        if (req.method === "POST" && path === "/me/qr-cards/scan") {
          const st = schools.schoolStudentByUserId(user.id);
          if (!st?.classId) return json(res, 403, { error: "NOT_IN_CLASS" });
          const dec = decodeQrCard(identity, String(b.payload ?? ""));
          if ("error" in dec) return json(res, dec.error === "BAD_SIG" ? 403 : 400, { error: dec.error });
          if (dec.payload.schoolId !== st.schoolId) return json(res, 403, { error: "BAD_SIG" }); // чужая школа
          if (dec.payload.classId !== st.classId) return json(res, 403, { error: "NOT_FOR_YOU" }); // чужой класс
          return json(res, 200, { card: { id: dec.payload.id, title: dec.payload.title, prompt: dec.payload.prompt, lessonId: dec.payload.lessonId, questId: dec.payload.questId } });
        }
        if (req.method === "POST" && path.startsWith("/me/qr-cards/") && path.endsWith("/solve")) {
          const st = schools.schoolStudentByUserId(user.id);
          if (!st?.classId) return json(res, 403, { error: "NOT_IN_CLASS" });
          const c = qrCards.cardById(path.split("/")[3] ?? "");
          if (!c || c.classId !== st.classId) return json(res, 404, { error: "NO_CARD" });
          const already = qrCards.solveOf(c.id, user.id);
          if (already) return json(res, 200, { solved: true, already: true });
          // claude #107 🟡: unsalted answerMac is brute-forceable offline —
          // don't add an online dictionary on top; cap failed attempts.
          if (qrCards.attemptsOf(c.id, user.id) >= QR_SOLVE_ATTEMPTS) return json(res, 429, { error: "SOLVE_LOCKED" });
          if (!verifyQrAnswer(c, String(b.answer ?? ""))) {
            qrCards.setAttempts(c.id, user.id, qrCards.attemptsOf(c.id, user.id) + 1);
            return json(res, 200, { solved: false });
          }
          qrCards.putSolve({ cardId: c.id, userId: user.id, solvedAt: Date.now() });
          audit.add({ actorId: user.id, action: "qr.solve", targetType: "qr_card", targetId: c.id, meta: { lessonId: c.lessonId, questId: c.questId } });
          if (c.questId) {
            const team = teamQuests.teamOfStudent(st.classId, user.id);
            if (team) {
              teamQuests.contribute(c.questId, user.id, 1, Date.now());
              const tq = teamQuests.questById(c.questId);
              if (tq && tq.doneAt === null && teamTotal(teamQuests, tq.id, team) >= tq.goal) teamQuests.putQuest({ ...tq, doneAt: Date.now() });
            }
          }
          if (c.lessonId) {
            // карточка = офлайн-викторина урока: догоняем квест до шага "quiz"
            // (watch → quiz по порядку; уже пройденное пропускаем)
            let cur = quests.get(user.id, c.lessonId);
            for (const step of ["watch", "quiz"] as const) {
              if (cur.done.includes(step)) continue;
              const adv = advanceQuest(cur, step);
              if ("error" in adv) break;
              cur = adv;
            }
            quests.put(cur);
          }
          return json(res, 200, { solved: true, already: false });
        }
        // IN-6 «Отряд героя»: squad = class team (IN-2) + AI companions.
        // ---- V-6 lesson room: my team in this lesson + quick-phrase chat ----
        if (path === "/me/room" || path === "/me/room/beat" || path === "/me/room/chat" || /^\/me\/room\/chat\/[^/]+\/report$/.test(path)) {
          const q = new URL(req.url ?? "/", "http://x").searchParams;
          const courseId = String(b.courseId ?? q.get("courseId") ?? ""), lessonId = String(b.lessonId ?? q.get("lessonId") ?? "");
          const course = courses.courseById(courseId);
          const st = schools.schoolStudentByUserId(user.id);
          const raidRoom = dungeons.raids.raidById(lessonId);
          const lessonRoom = course?.lessons.some((l) => l.id === lessonId);
          // A raid id is a valid room scope only for students of the raid's own class.
          if (!course || (!lessonRoom && (!raidRoom || raidRoom.courseId !== courseId || !st?.classId || raidRoom.classId !== st.classId))) return json(res, 404, { error: "NOT_FOUND" });
          const en = courses.enrollmentOf(user.id, course.id);
          if (!en || en.status === "dropped") return json(res, 403, { error: "NOT_ENROLLED" });
          const team = st?.classId ? teamQuests.teamOfStudent(st.classId, user.id) : undefined;
          const firstName = (uid: string) => (store.userById(uid)?.displayName ?? "").trim().split(/\s+/)[0] || "—";
          if (req.method === "POST" && path === "/me/room/beat") {
            if (team) presence.beat(team.id, lessonId, user.id);
            return json(res, 200, { ok: true });
          }
          if (req.method === "GET" && path === "/me/room") {
            const cutoff = Date.now() - ROOM_RETENTION_MS;
            const msgs = team ? squad.room.ofTeamLesson(team.id, lessonId).filter((m) => m.createdAt >= cutoff).slice(-50) : [];
            return json(res, 200, {
              team: team ? { name: team.name } : null,
              // classmates: first name + in-lesson flag only — no ids, no results, no comparisons
              mates: team ? team.memberUserIds.filter((u) => u !== user.id).map((u) => ({ name: firstName(u), inLesson: presence.inLesson(team.id, lessonId, u), ...heroLooks(u) })) : [],
              companions: AI_COMPANIONS,
              phrases: QUICK_PHRASES, reactions: REACTIONS, freeText: false,
              messages: msgs.map((m) => ({ id: m.id, mine: m.authorUserId === user.id,
                who: m.authorUserId ? (m.authorUserId === user.id ? null : firstName(m.authorUserId)) : null,
                ...(m.companionId ? { companionId: m.companionId, tag: "ai" } : {}), phraseId: m.phraseId,
                ...(m.ref ? { ref: m.ref } : {}), at: m.createdAt })),
            });
          }
          if (req.method === "POST" && path === "/me/room/chat") {
            if (!team || !st) return json(res, 403, { error: "NO_TEAM" });
            if (!isPhrase(b.phraseId)) return json(res, 400, { error: "PHRASES_ONLY" }); // v1: no free text
            if (b.ref !== undefined && !isRoomRef(b.ref)) return json(res, 400, { error: "BAD_REF" }); // ADR-SKINS §5 object reference
            const school = schools.schoolById(st.schoolId);
            const quiet = school?.reminderPolicy?.quietFrom && school.reminderPolicy.quietTo
              ? { from: school.reminderPolicy.quietFrom, to: school.reminderPolicy.quietTo, tzOffsetMin: 330 } : DEFAULT_QUIET;
            // demo world: synthetic personas, quick phrases only — evening demos must be able to try the chat
            if (!demoOn() && inQuiet(Date.now(), quiet)) return json(res, 409, { error: "QUIET_HOURS" });
            if (!roomRate.allow(user.id)) return json(res, 429, { error: "RATE_LIMITED" });
            const base = { classId: st.classId, teamId: team.id, lessonId, reported: false };
            const m: RoomMessage = { id: uuid(), ...base, authorUserId: user.id, phraseId: b.phraseId, ...(isRoomRef(b.ref) ? { ref: b.ref } : {}), createdAt: Date.now() };
            squad.room.put(m);
            const ai = COMPANION_LINES[b.phraseId];
            if (ai) squad.room.put({ id: uuid(), ...base, authorUserId: null, companionId: ai.companionId, phraseId: ai.line, createdAt: m.createdAt });
            return json(res, 201, { id: m.id });
          }
          if (req.method === "POST" && path.endsWith("/report")) {
            const m = squad.room.byId(path.split("/")[4] ?? "");
            if (!m || !team || m.teamId !== team.id) return json(res, 404, { error: "NOT_FOUND" });
            squad.room.put({ ...m, reported: true });
            audit.add({ actorId: user.id, action: "room.report", targetType: "room_message", targetId: m.id, meta: { classId: m.classId } });
            return json(res, 200, { ok: true });
          }
          return json(res, 405, { error: "METHOD" });
        }
        // ---- V-11 homework (student side): my class's assignments; submit an own-task answer ----
        if (path === "/me/homework" || /^\/me\/homework\/[^/]+\/submit$/.test(path)) {
          const st = schools.schoolStudentByUserId(user.id);
          if (!st?.classId) return json(res, 200, { assignments: [] });
          if (req.method === "GET" && path === "/me/homework")
            return json(res, 200, { assignments: schools.homework.assignmentsOfClass(st.classId).map((a) => {
              const s2 = hwState(a, user.id);
              const lesson = a.courseId && a.lessonId ? courses.courseById(a.courseId)?.lessons.find((l) => l.id === a.lessonId) : undefined;
              // no «late» flag for the student — the deadline is shown, the judgement is not
              return { id: a.id, kind: a.kind, title: a.title, courseId: a.courseId, lessonId: a.lessonId, lessonTitle: lesson?.title ?? null,
                cards: a.cards, text: a.text, dueAt: a.dueAt, reward: a.reward, status: s2.status,
                ...(s2.sub ? { answer: s2.sub.text, comment: s2.sub.teacherComment } : {}) };
            }) });
          if (req.method === "POST") {
            const a = schools.homework.assignmentById(path.split("/")[3] ?? "");
            if (!a || a.classId !== st.classId) return json(res, 404, { error: "NOT_FOUND" });
            if (a.kind !== "custom") return json(res, 400, { error: "NOT_CUSTOM" });
            const prev = schools.homework.submissionOf(a.id, user.id);
            if (prev?.status === "accepted") return json(res, 409, { error: "ALREADY_ACCEPTED" });
            const text = String(b.text ?? "").trim();
            if (!text || text.length > HW_TEXT_MAX) return json(res, 400, { error: "BAD_TEXT" });
            // C-8 prefilter: danger signals → the class teacher's flagged queue; the child gets the soft line
            const flags = prefilter(text);
            const lang = (TUTOR_LANGS as readonly string[]).includes(user.locale) ? user.locale as TutorLang : "en";
            if (flags.length) {
              audit.add({ actorId: user.id, action: "homework.flagged", targetType: "user", targetId: user.id, meta: { flags, id: a.id } });
              tutor.add({ id: uuid(), studentId: user.id, courseId: a.courseId ?? "", question: text, lang,
                answer: null, source: null, aiMarked: false, flagged: true, flaggedReason: flags.join(","), at: Date.now() });
            }
            schools.homework.putSubmission({ id: prev?.id ?? uuid(), assignmentId: a.id, userId: user.id, text, status: "submitted",
              flagged: flags.length > 0, teacherComment: prev?.teacherComment ?? null, submittedAt: Date.now(), reviewedAt: null });
            return json(res, 201, { status: "submitted", ...(flags.length ? { note: dangerReply(lang) } : {}) });
          }
          return json(res, 405, { error: "METHOD" });
        }
        if (req.method === "GET" && path === "/me/squad") {
          const st = schools.schoolStudentByUserId(user.id);
          let team: { id: string; name: string } | null = null, nudge: { team: string; quest: string | null } | null = null;
          if (st?.classId) {
            const t = teamQuests.teamOfStudent(st.classId, user.id);
            if (t) {
              team = { id: t.id, name: t.name };
              const open = teamQuests.questsOfClass(st.classId).find((q) => q.doneAt === null);
              if (open) nudge = squadNudge(t.name, open.title); else nudge = squadNudge(t.name);
            }
          }
          return json(res, 200, { team, companions: AI_COMPANIONS, nudge });
        }
        if (req.method === "GET" && path === "/me/squad/messages") {
          const cutoff = Date.now() - SQUAD_RETENTION_MS;
          const msgs = squad.msgsOf(user.id).filter((m) => m.createdAt >= cutoff);
          return json(res, 200, { messages: msgs });
        }
        if (req.method === "POST" && path === "/me/squad/messages") {
          const comp = companionById(b.companionId);
          if (!comp) return json(res, 400, { error: "BAD_COMPANION" });
          const text = String(b.text ?? "").trim();
          if (!text || text.length > 1000) return json(res, 400, { error: "BAD_TEXT" });
          // 🔴 claude #110: an AI companion IS the AI — same ai_usage consent
          // gate as /tutor/ask before the student talks to it.
          const st = schools.schoolStudentByUserId(user.id);
          if (st && !hasActiveConsent(schools, user.id, "ai_usage"))
            return json(res, 403, { error: "AI_USAGE_CONSENT_REQUIRED" });
          const flags = prefilter(text);
          const inMsg: SquadMessage = { id: uuid(), userId: user.id, direction: "in", companionId: comp.id, body: text, flags, createdAt: Date.now() };
          squad.putMsg(inMsg);
          // muse #113 🟡 DEBT: profile language whitelisted over all TUTOR_LANGS
          // (was en/hi only); claude #110 🟡 DEBT: DANGER_REPLY localized too.
          const lang = (TUTOR_LANGS as readonly string[]).includes(user.locale) ? user.locale as TutorLang : "en";
          if (flags.length) {
            audit.add({ actorId: user.id, action: "squad.flagged", targetType: "user", targetId: user.id, meta: { flags } });
            // 🔴 claude #110: danger signals go to the CLASS TEACHER — the same
            // flagged queue /tutor/ask uses (tutorVisible: own class only).
            tutor.add({ id: uuid(), studentId: user.id, courseId: "", question: text, lang,
              answer: null, source: null, aiMarked: false, flagged: true, flaggedReason: flags.join(","), at: Date.now() });
            // …and the child gets the soft line, never a silent refusal.
            const outMsg: SquadMessage = { id: uuid(), userId: user.id, direction: "out", companionId: comp.id, body: dangerReply(lang), flags: [], createdAt: Date.now() };
            squad.putMsg(outMsg);
            return json(res, 201, { message: outMsg });
          }
          // grounding corpus: units of the BOOKS of the student's class
          // courses — same unitsOfBook scope as the tutor (claude #110).
          const unitSet: TutorUnit[] = [];
          if (st?.classId) {
            const g = schools.classGroupById(st.classId);
            for (const cid of g?.courseIds ?? [])
              unitSet.push(...units.unitsOfBook(cid).map((u) => ({ id: u.id, title: u.title, text: [u.summary, u.objective, ...(u.mistakes ?? [])].join(" "), ...(u.hi ? { hi: u.hi } : {}), ...(u.l10n ? { l10n: u.l10n } : {}) })));
          }
          const count = squad.msgsOf(user.id).filter((m) => m.direction === "in").length;
          const r = companionReply(comp.role, text, unitSet, count, lang);
          if ("refused" in r) return json(res, 200, { refused: true, reason: "filtered" });
          // every 4th message → pull the student back to classmates (spec: periodic invite)
          let body = r.body;
          if (st?.classId && count % 4 === 0) {
            const t = teamQuests.teamOfStudent(st.classId, user.id);
            if (t) { const open = teamQuests.questsOfClass(st.classId).find((q) => q.doneAt === null); body += " " + squadNudgeText(t.name, open?.title); }
          }
          if (!replyIsSafe(body)) return json(res, 200, { refused: true, reason: "filtered" });
          const outMsg: SquadMessage = { id: uuid(), userId: user.id, direction: "out", companionId: comp.id, body, flags: [], createdAt: Date.now() };
          squad.putMsg(outMsg);
          return json(res, 201, { message: outMsg });
        }
        // IN-8: student's dungeon view — own class only, no per-student rankings;
        // solo students (no class team) get an AI-companion contribution recorded
        // per room so the squad is real even without classmates online.
        // ---- V-10 course boss raid (student) ----
        if (path === "/me/raids" || path.startsWith("/me/raids/")) {
          const st = schools.schoolStudentByUserId(user.id);
          if (!st?.classId) return path === "/me/raids" && req.method === "GET" ? json(res, 200, { raids: [] }) : json(res, 403, { error: "NOT_IN_CLASS" });
          const school = schools.schoolById(st.schoolId);
          const today = useDayFor(school?.region ?? user.regionCode);
          const now = Date.now();
          if (req.method === "GET" && path === "/me/raids") {
            return json(res, 200, { raids: dungeons.raids.raidsOfClass(st.classId).map((r) => {
              const p = dungeons.raids.party(r.id, raidParty(r, user.id).key);
              return { id: r.id, title: r.title, bossName: r.bossName, creatureId: r.creatureId, courseId: r.courseId, opensAt: r.opensAt, closesAt: r.closesAt,
                open: isOpen(r, now), won: !!p?.wonAt, hpLeft: p ? p.hp : null, hpMax: p ? p.hpMax : null };
            }) });
          }
          const rm = /^\/me\/raids\/([^/]+)(?:\/(question|answer|role|item|move|tower|card-regroup|study(?:\/answer)?))?$/.exec(path);
          const cardRm = /^\/me\/raids\/([^/]+)\/card\/([^/]+)\/(question|answer)$/.exec(path);
          const reserveRm = /^\/me\/raids\/([^/]+)\/reserve\/([^/]+)\/(question|answer)$/.exec(path);
          const rescueRm = /^\/me\/raids\/([^/]+)\/rescue\/([^/]+)\/answer$/.exec(path);
          const teamHeroRm = /^\/me\/raids\/([^/]+)\/team-hero$/.exec(path);
          const eventsRm = /^\/me\/raids\/([^/]+)\/events$/.exec(path);
          const raidId = rm?.[1] ?? cardRm?.[1] ?? reserveRm?.[1] ?? rescueRm?.[1] ?? teamHeroRm?.[1] ?? eventsRm?.[1] ?? "";
          const r = raidId ? dungeons.raids.raidById(raidId) : undefined;
          if (!r || r.classId !== st.classId) return json(res, 404, { error: "NO_RAID" }); // another class's raid is invisible
          const { pt, party, me } = ensureRaidState(r, user.id, today);
          const battleMode=r.battleMode??'fighting';
          const crawlerLevel=r.crawlerLevel??DEFAULT_CRAWLER_LEVEL;
          if(battleMode==='roguelike'&&!party.tower){party.tower=towerFloor();dungeons.raids.putParty(party);}
          if(battleMode==='roguelike'&&!party.tower!.complete&&(cardRm||reserveRm||rescueRm||['question','answer','study','study/answer'].includes(rm?.[2]??'')))return json(res,409,{error:'TOWER_CLIMB_FIRST'});
          if(battleMode==='dungeon-crawler'&&!party.crawlerPosition){party.crawlerPosition=crawlerMarker(crawlerLevel.rows,'S');dungeons.raids.putParty(party);}
          if(battleMode==='card-battler'&&me.bossDue&&(cardRm||reserveRm||rm?.[2]==='study'))
            return json(res,409,{error:'BOSS_CARD_PENDING'});
          if(battleMode==='dungeon-crawler'&&!crawlerCanFight(party.crawlerPosition!,crawlerLevel.rows)&&((rm?.[2]==='question'&&!me.bossDue)||cardRm||reserveRm||rm?.[2]?.startsWith('study')))
            return json(res,409,{error:'BOSS_OUT_OF_REACH'});
          // a study text left open past its time is a used strike: no fresh text without the three actions
          if (me.study && now - me.study.openedAt > STUDY_TTL_MS) { me.study = null; me.lastStudyAt = me.stats?.actions ?? 0; dungeons.raids.putMember(me); }
          const streamKey = raidPartyKey(r.id, pt.key);
          // ---- instant updates: a party-scoped stream of "changed" signals ----
          if (eventsRm && req.method === "GET") {
            if (!raidStreams.tryOpen(user.id)) return json(res, 429, { error: "TOO_MANY_STREAMS" });
            serveRaidStream(res, () => raidStreams.close(user.id), raidBus, streamKey);
            return;
          }
          // any action in this raid (answer, card, rescue, item, role, team hero) tells the party at once
          if (req.method !== "GET") res.on("finish", () => { if (res.statusCode < 400) raidBus.publish(streamKey); });
          const handleMap = new Map(pt.memberIds.map((u) => [raidHandle(r.id, u), u]));
          const lessonCount = courses.courseById(r.courseId)?.lessons.length ?? 1;
          const log = (kind: import("./raid").LogKind, actor: string | null, target: string | null, detail?: string) =>
            dungeons.raids.addLog({ raidId: r.id, partyKey: pt.key, at: Date.now(), kind, actor, target, ...(detail ? { detail } : {}) });
          for (const uid of pt.memberIds) syncBattleCardsForScenario(collection, battleCards, uid, r.courseId, "raid");
          party.teamCards = syncTeamCardReserve(party.teamCards, pt.memberIds.map((ownerUserId) => ({
            ownerUserId,
            cards: collection.ofUser(ownerUserId).filter((card) => card.courseId === r.courseId).map((card) => ({
              card, template: card.templateId ? battleCards.byId(card.templateId) : undefined,
            })),
          })));
          if (!party.teamHero) party.teamHero = defaultTeamHero();
          const unexpiredTeamCards = expireOwnerRescues(party.teamCards, now);
          if (unexpiredTeamCards !== party.teamCards) party.teamCards = unexpiredTeamCards;
          dungeons.raids.putParty(party);
          /** The one victory path (answer, card, reserve, rescue, AI companion).
           *  Runs once per party: XP + streak, a team trophy for every member who
           *  acted, personal trophies for standout play. Every card is re-signed. */
          const settleVictory = (): { xp: number; card: string; personal: { userId: string; kind: PersonalTrophyKind }[] } | null => {
            if (party.wonAt === null || party.rewardedUserIds.length) return null;
            log("victory", null, null);
            const members = pt.memberIds.map((u) => u === user.id ? me : dungeons.raids.member(r.id, u)).filter((m): m is RaidMember => !!m);
            const plan = planRaidTrophies(members);
            for (const u of plan.team) {
              earn(u, "boss_down");
              collection.add(u, trophyCard(u, r.courseId, `raid:${r.id}`, { id: `boss:${r.creatureId}`, title: r.bossName }, { rarity: "epic", mastery: 90 }));
            }
            for (const t of plan.personal) {
              // The card title holds the boss's own name (a proper noun); the trophy
              // kind label is added on the client from the unitId suffix (ADR-SKINS §3).
              collection.add(t.userId, trophyCard(t.userId, r.courseId, `raid:${r.id}`,
                { id: `boss:${r.creatureId}:${t.kind}`, title: r.bossName }, { rarity: "rare", mastery: 60 }));
            }
            party.rewardedUserIds = plan.team;
            // missions rating: every party member gets a result — a member who
            // did nothing scores 0, which is what the team score sees
            for (const uid of pt.memberIds) {
              const m = members.find((x) => x.userId === uid);
              const st = m?.stats;
              const quality = st && st.actions > 0 ? Math.round(100 * Math.max(0, st.actions - st.misses) / st.actions) : 0;
              ratings.addMission({ userId: uid, courseId: r.courseId, missionId: `raid:${r.id}`, teamKey: pt.solo ? null : pt.key, quality, at: now, source: "raid" });
            }
            audit.add({ actorId: user.id, action: "raid.victory", targetType: "class", targetId: r.classId, meta: { raidId: r.id, party: pt.solo ? "solo" : pt.key } });
            return { xp: XP.boss_down, card: r.creatureId, personal: plan.personal };
          };
          // building content walks the course; a raid view asks per card per request
          const cardContentCache = new Map<string, CardContent>();
          const contentFor = (card: import("./rpg").UnitCard): CardContent => {
            const hit = cardContentCache.get(card.id);
            if (hit) return hit;
            const built = cardContent(card);
            cardContentCache.set(card.id, built);
            return built;
          };
          /** Every card must be able to ask something real. A card whose lesson was
           *  never published with quiz, moments or glossary cannot be played: it is
           *  reported as unanswerable instead of being given an invented question. */
          const canAsk = (card: import("./rpg").UnitCard, grade: ReturnType<typeof resolveBattleCardGrade>) =>
            !!grade.question
            || !cardQuestion(card, card.activationLevel, { content: contentFor(card) }, { questionType: grade.questionType, maxLevel: grade.maxLevel }).unavailable;
          const battleCardRuntime = (card: import("./rpg").UnitCard, actor: RaidMember = me) => {
            const template = card.templateId ? battleCards.byId(card.templateId) : undefined;
            const grade = resolveBattleCardGrade(template, card.activationLevel ?? 1);
            const staminaCost = template?.parameters.staminaCost ?? 1;
            const action = battleActionForRole(actor.role);
            const activationFailure = cardUseFailure(card, revocations) ?? (template?.archived ? "CARD_ARCHIVED"
              : template && !template.scenarios.includes("raid") ? "NOT_IN_SCENARIO"
              : roleCompatibilityFailure(template, action)
              ?? battleCardActivationFailure(template, {
                bossPhase: phaseOf(party), stamina: actor.stamina, grade: card.activationLevel ?? 1, uses: actor.cardUses?.[card.id] ?? 0,
              }) ?? (actor.stamina < staminaCost ? "NO_STAMINA" : null)
              ?? (canAsk(card, grade) ? null : "NO_CONTENT"));
            return { template, grade, staminaCost, action, compatibility: compatibilityOf(template), activationFailure };
          };
          /** Real content behind a card: the quiz and in-video moments of the lesson
           *  it dropped from, the unit's objective and summary, the course glossary
           *  and the titles of the course's other units. Nothing is invented. */
          const cardContent = (card: import("./rpg").UnitCard): CardContent => {
            const hit = cardContentCache.get(card.id);
            if (hit) return hit;
            const course = courses.courseById(r.courseId);
            const lessons = course?.lessons ?? [];
            const unitId = card.unitId.startsWith("lesson:") ? card.unitId.slice("lesson:".length) : card.unitId;
            const lesson = lessons.find((l) => l.id === card.droppedFrom) ?? lessons.find((l) => l.id === unitId);
            const pk = lesson ? packages.forLesson(lesson.id) : undefined;
            const queries = [
              ...(pk?.quiz?.questions ?? []).map((q) => ({ prompt: q.prompt, options: q.options, correct: q.correct, ...(lesson ? { lessonId: lesson.id } : {}) })),
              ...(pk?.moments ?? []).filter((m) => m.options.length >= 2).map((m) => ({ prompt: m.prompt, options: m.options, correct: m.correct, ...(lesson ? { lessonId: lesson.id } : {}) })),
            ];
            const unit = unitsForCourse(r.courseId).find((u) => u.id === unitId || u.id === lesson?.id);
            const glossary = course?.glossary ?? [];
            const statements = [
              ...(lesson?.summary ? [lesson.summary] : []),
              ...(unit?.objective && unit.objective !== lesson?.summary ? [unit.objective] : []),
              ...(unit ? [unit.summary] : []),
              ...glossary.map((g) => g.definition),
            ];
            const terms = [
              ...glossary.map((g) => g.term),
              ...(unit ? [unit.title] : []),
              ...(lesson ? [lesson.title] : []),
            ];
            const definitions = glossary.map((g) => ({ term: g.term, def: g.definition }));
            const otherTitles = lessons.filter((l) => l.id !== lesson?.id).map((l) => l.title);
            return buildCardContent({ queries, statements, terms, definitions, otherTitles });
          };
          const questionForCard = (card: import("./rpg").UnitCard, grade: ReturnType<typeof resolveBattleCardGrade>) =>
            cardQuestion(card, card.activationLevel, { content: contentFor(card), ...(grade.question ? { question: grade.question } : {}) }, { questionType: grade.questionType, maxLevel: grade.maxLevel });
          const publicCardQuestion = (q: CardQuestion) => {
            const { correctIndexMac: _ci, answerMac: _am, ...clientQ } = q;
            void _ci; void _am;
            return clientQ;
          };
          const answerCardQuestion = (q: CardQuestion) => q.options ? verifyChoice(q, Number(b.index)) : verifyAnswer(q, String(b.answer ?? ""));
          const applyCardEffect = (
            actorUserId: string, sourceCardId: string, template: BattleCardTemplate | undefined,
            grade: ReturnType<typeof resolveBattleCardGrade>, action: ReturnType<typeof battleActionForRole>, rescued = false,
            compatibility = compatibilityOf(template), cardLevel = grade.maxLevel,
          ) => {
            const actor = actorUserId === user.id ? me : refill(dungeons.raids.member(r.id, actorUserId) ?? newMember(r.id, actorUserId, pt.key, today), today);
            const effect = cardEffectForAction(template, compatibility, grade, action, rescued);
            const actorName = firstNameOf(actorUserId);
            let shieldGranted = false;
            let healingGranted = 0;
            // A knowledge card is the party's real weapon: its damage grows with the
            // activation level and always beats a plain attack, and it can be aimed
            // at a weak point for double damage.
            const zone = (party.zones ?? []).find((z) => z.id === me.open?.zoneId && z.hits < z.hp) ?? null;
            const basePower = template ? Math.max(effect.power, cardDamageForLevel(cardLevel)) : effect.power;
            const power = zone ? basePower * ZONE_DAMAGE_MULTIPLIER : basePower;
            if (zone) { zone.hits += 1; party.zoneBreak = { id: zone.id, broken: zone.hits >= zone.hp }; }
            party.hp = Math.max(0, party.hp - power);
            if (effect.rider === "scout" || effect.scout) actor.scoutNext = true;
            if (effect.shield) { actor.shield = true; shieldGranted = true; }
            if (effect.heal > 0) {
              const before = actor.stamina;
              actor.stamina = Math.min(MAX_STAMINA, actor.stamina + effect.heal);
              healingGranted = actor.stamina - before;
            }
            if (effect.rider === "summon") {
              const creature = CREATURE_ROSTER[hashStr(sourceCardId) % CREATURE_ROSTER.length]!;
              dungeons.raids.addSummon(r.id, pt.key, creature.name);
              party.hp = Math.max(0, party.hp - 1);
              actor.stamina = Math.min(MAX_STAMINA, actor.stamina + 1);
              log("summon", creature.name, null, "summon");
            }
            actor.acted = true;
            recordContribution(actor, { damage: effect.power + (effect.rider === "summon" ? 1 : 0), support: shieldGranted || healingGranted > 0 });
            dungeons.raids.putMember(actor);
            const kind = action === "attack" ? "hit" : action === "defense" ? "shield" : action === "move" ? "scout" : "heal";
            log(kind, actorName, null, rescued ? `team_card_assist:${grade.id}` : `team_card:${grade.id}`);
            if (party.hp <= 0 && party.wonAt === null) party.wonAt = now;
            settleVictory();
            dungeons.raids.putParty(party);
            return { power: effect.power, rider: effect.rider, shieldGranted, healingGranted, scoutGranted: effect.scout || effect.rider === "scout" };
          };

          /** What a study strike may read from: the course's own glossary, lesson summaries + quizzes, unit summaries. */
          const studySources = (): StudySources => {
            const course = courses.courseById(r.courseId);
            return {
              glossary: (course?.glossary ?? []).map((g) => ({ term: g.term, definition: g.definition })),
              lessons: (course?.lessons ?? []).map((l) => ({ lessonId: l.id, title: l.title, ...(l.summary ? { summary: l.summary } : {}),
                quiz: (packages.forLesson(l.id)?.quiz?.questions ?? []).map((q) => ({ prompt: q.prompt, options: q.options, correct: q.correct })) })),
              units: units.unitsOfBook(r.courseId).map((u) => ({ lessonId: null, title: u.title, summary: u.summary })),
            };
          };
          const view = () => {
            const teamCards = party.teamCards!;
            const mates = pt.memberIds.map((u) => {
              const m = u === user.id ? me : dungeons.raids.member(r.id, u);
              if (m) refill(m, today);
              return { handle: raidHandle(r.id, u), name: firstNameOf(u), me: u === user.id,
                role: m?.role ?? null, stamina: m ? m.stamina : MAX_STAMINA, shield: !!m?.shield, joined: !!m, ...heroLooks(u) };
            });
            const q = me.open ? r.questions.find((x) => x.id === me.open!.qid) : undefined;
            for (const pk of wornPerks(heroes.gear.loadout(user.id)))
              grantItem(gamify, { userId: user.id, courseId: r.courseId, kind: pk.kind, sourceId: `gear:${pk.itemId}:${isoWeek(now)}` });
            const items = itemsOf(gamify, user.id, r.courseId);
            // Passed lessons always have a knowledge card, including demo-seeded progress.
            const passedLessons = new Set(progress.all(user.id).filter((p) => p.courseId === r.courseId && (p.state === "passed" || p.state === "watched")).map((p) => p.lessonId));
            for (const lesson of courses.courseById(r.courseId)?.lessons ?? []) {
              if (passedLessons.has(lesson.id)) dropKnowledgeCard(collection, user.id, r.courseId, lesson.id, { id: lesson.id, title: lesson.title });
            }
            const allCourseCardIds = collection.ofUser(user.id).filter((c) => {
              if (c.courseId !== r.courseId) return false;
              const template = c.templateId ? battleCards.byId(c.templateId) : undefined;
              return !template || (!template.archived && template.scenarios.includes("raid"));
            }).map((c) => c.id);
            let deck = dungeons.raids.deck(r.id, user.id);
            const barren = !!deck && deck.hand.length + deck.deck.length + deck.discard.length === 0;
            if (!deck || (barren && allCourseCardIds.length > 0)) {
              deck = buildDeck(r.id, user.id, allCourseCardIds);
              dungeons.raids.putDeck(deck);
            } else {
              const known = new Set([...deck.deck, ...deck.hand, ...deck.discard]);
              const added = allCourseCardIds.filter((id) => !known.has(id));
              if (added.length) {
                const waiting = [...deck.deck, ...added];
                // A deck created before the teacher published its first card still needs an opening hand.
                deck = !deck.hand.length && waiting.length
                  ? { ...deck, hand: [waiting[0]!], deck: waiting.slice(1) }
                  : { ...deck, deck: waiting };
                dungeons.raids.putDeck(deck);
              }
            }
            const courseUnitOrder = (courses.courseById(r.courseId)?.lessons ?? []).map((lesson) => lesson.id);
            const cardView = (c: import("./rpg").UnitCard, runtime: ReturnType<typeof battleCardRuntime>) => ({
              id: c.id, unitId: c.unitId, courseId: c.courseId, title: c.title, rarity: c.rarity, artSvg: c.artSvg,
              mastery: c.mastery, templateId: c.templateId, type: runtime.template?.type ?? "knowledge",
              activationLevel: c.activationLevel ?? 1, maxLevel: runtime.grade.maxLevel, questionType: runtime.grade.questionType,
              power: runtime.grade.power, shield: runtime.grade.shield, heal: runtime.grade.heal, rider: runtime.grade.rider,
              staminaCost: runtime.staminaCost, conditions: runtime.template?.conditions ?? [],
              action: runtime.action, compatibility: runtime.compatibility, activationFailure: runtime.activationFailure,
              comboReady: isCurriculumSequenceCombo(me.lastPlayedUnitId, c.unitId, courseUnitOrder),
              keyId: c.keyId, signature: c.signature, issuedAt: c.issuedAt, evidenceHash: c.evidenceHash,
              resting: c.restingUntil !== null && c.restingUntil > now, failureStreak: c.failureStreak ?? 0,
            });
            const cardById = new Map(collection.ofUser(user.id).map((c) => [c.id, c]));
            const hand = deck.hand.map((id) => cardById.get(id)).filter((c): c is NonNullable<typeof c> => c !== undefined)
              .map((card) => cardView(card, battleCardRuntime(card)));
            const reserve = teamCards.reserve.map((entry) => {
              const ownerCard = collection.ofUser(entry.ownerUserId).find((card) => card.id === entry.sourceCardId && card.courseId === r.courseId);
              const runtime = ownerCard ? battleCardRuntime(ownerCard) : null;
              const own = entry.ownerUserId === user.id;
              const activationFailure = entry.status !== "available" ? "RESERVE_UNAVAILABLE"
                : own ? "OWN_RESERVE_CARD"
                : pendingRescueForActor(teamCards, user.id, now) ? "OPEN_CARD_ACTIVATION"
                : teamCards.cohesion < RESERVE_DRAW_COST ? "NO_COHESION"
                : runtime?.activationFailure ?? (ownerCard ? null : "NO_CARD");
              return {
                entryId: entry.id, ownerName: firstNameOf(entry.ownerUserId), own, status: entry.status,
                activationFailure, card: ownerCard && runtime ? cardView(ownerCard, runtime) : null,
              };
            });
            const myRescue = pendingRescueForOwner(teamCards, user.id, now);
            const rescueCard = myRescue ? collection.ofUser(myRescue.ownerUserId).find((card) => card.id === myRescue.sourceCardId) : undefined;
            const rescueQuestion = myRescue && rescueCard ? publicCardQuestion(questionForCard({ ...rescueCard, activationLevel: myRescue.level }, myRescue.effect)) : null;
            const myWait = pendingRescueForActor(teamCards, user.id, now);
            const hero = party.teamHero!;
            const publicTeamHero = {
              name: hero.name, look: hero.look, gear: hero.gear, updatedAt: hero.updatedAt,
              updatedByName: hero.updatedByUserId === "system" ? "Team" : firstNameOf(hero.updatedByUserId),
            };
            return {
              serverNow: now,
              raid: { id: r.id, title: r.title, bossName: r.bossName, creatureId: r.creatureId, courseId: r.courseId, opensAt: r.opensAt, closesAt: r.closesAt, open: isOpen(r, now), challenge: !!r.challengeAt, battleMode },
              tower: battleMode==='roguelike'?towerView(party.tower!,r):null,
              crawler: battleMode==='dungeon-crawler'?{level:crawlerLevel,position:party.crawlerPosition,canFight:crawlerCanFight(party.crawlerPosition!,crawlerLevel.rows)}:null,
              boss: {
                hp: party.hp, hpMax: party.hpMax, phase: phaseOf(party), won: party.wonAt !== null,
                // the party's weak points: real course topics, each broken by ZONE_HP hits
                zones: (party.zones ?? []).map((z) => ({ id: z.id, title: z.title, hits: z.hits, hp: z.hp, broken: z.hits >= z.hp })),
                actions: party.actions ?? 0,
              },
              party: { solo: pt.solo, mates, companions: pt.solo ? AI_COMPANIONS : [] },
              me: {
                role: me.role, basicAction: battleActionForRole(me.role), stamina: me.stamina, maxStamina: MAX_STAMINA + perksOf(user.id).maxStaminaBonus,
                shield: me.shield, scoutNext: me.scoutNext, sageNext: me.sageNext, canChangeRole: me.roleDay !== today, acted: me.acted,
                lastPlayedUnitId: me.lastPlayedUnitId ?? null, comboChainCount: me.comboChainCount ?? 0, ultimateCharge: me.ultimateCharge ?? 0,
                bossDue: !!me.bossDue, ultimateReady: (me.ultimateCharge ?? 0) >= 100,
              },
              team: {
                cohesion: teamCards.cohesion, cohesionMax: MAX_TEAM_COHESION, reserveCost: RESERVE_DRAW_COST, rescueWindowMs: OWNER_RESCUE_WINDOW_MS,
                hero: publicTeamHero, gearOptions: TEAM_HERO_GEAR_OPTIONS, reserve,
              },
              rescue: myRescue && rescueQuestion ? {
                id: myRescue.id, action: myRescue.action, level: myRescue.level, question: rescueQuestion,
                actorName: firstNameOf(myRescue.actorUserId), expiresAt: myRescue.expiresAt, remainingMs: Math.max(0, myRescue.expiresAt - now),
              } : null,
              activationWait: myWait ? { id: myWait.id, ownerName: firstNameOf(myWait.ownerUserId), expiresAt: myWait.expiresAt, remainingMs: Math.max(0, myWait.expiresAt - now) } : null,
              question: q && me.open ? { id: q.id, prompt: q.prompt, options: q.options, hard: q.hard || !!me.open.challenge, challenge: !!me.open.challenge, action: me.open.action, zoneId: me.open.zoneId ?? null,
                target: me.open.target ? pt.memberIds.includes(handleMap.get(me.open.target) ?? "") ? firstNameOf(handleMap.get(me.open.target)!) : null : null,
                hidden: me.open.hidden, hintLessonId: me.open.hintLessonId } : null,
              study: (() => {
                const open = me.study && now - me.study.openedAt <= STUDY_TTL_MS ? me.study : null;
                const gate = studyGate(me.stats?.actions ?? 0, me.lastStudyAt);
                const available = !!open || studyAvailable(studySources());
                return { available, open: open ? publicStudy(open, now) : null, ready: available && !open && gate.ready && party.wonAt === null, inActions: gate.inActions };
              })(),
              items: { potion: items.filter((x) => x.kind === "potion").length, shield: items.filter((x) => x.kind === "shield").length, insight: items.filter((x) => x.kind === "insight").length },
              hand, summons: dungeons.raids.summons(r.id, pt.key),
              log: dungeons.raids.logOf(r.id, pt.key).slice(-30),
            };
          };

          if(rm?.[2]==='tower'){
            if(req.method!=='POST')return json(res,405,{error:'METHOD'});
            if(battleMode!=='roguelike')return json(res,409,{error:'NOT_TOWER'});
            if(!isOpen(r,now)||party.wonAt!==null)return json(res,409,{error:'RAID_CLOSED'});
            const next=towerAction(party.tower!,r,b);
            if('error' in next)return json(res,409,next);
            party.tower=next;dungeons.raids.putParty(party);
            return json(res,200,view());
          }
          if (rm?.[2]==='move' && req.method==='POST') {
            if(battleMode!=='dungeon-crawler')return json(res,409,{error:'NOT_CRAWLER'});
            if(!isOpen(r,now)||party.wonAt!==null)return json(res,409,{error:party.wonAt!==null?'RAID_WON':'RAID_CLOSED'});
            if(pt.memberIds.some(uid=>{const member=dungeons.raids.member(r.id,uid);return !!member?.open||!!member?.study||!!member?.bossDue||!!pendingRescueForActor(party.teamCards!,uid,now)||!!pendingRescueForOwner(party.teamCards!,uid,now);} ))return json(res,409,{error:'FINISH_ENCOUNTER'});
            if(typeof b.x!=='number'||typeof b.y!=='number')return json(res,400,{error:'INVALID_MOVE'});
            const position=crawlerStep(party.crawlerPosition!,{x:b.x,y:b.y},crawlerLevel.rows);
            if(!position)return json(res,400,{error:'INVALID_MOVE'});
            party.crawlerPosition=position;dungeons.raids.putParty(party);
            return json(res,200,view());
          }
          if (teamHeroRm) {
            if (req.method !== "PUT") return json(res, 405, { error: "METHOD" });
            const checked = validateTeamHero(b, user.id, now);
            if ("error" in checked) return json(res, 400, { error: checked.error });
            party.teamHero = checked.value;
            dungeons.raids.putParty(party);
            return json(res, 200, view());
          }

          if (reserveRm) {
            const entry = party.teamCards!.reserve.find((candidate) => candidate.id === reserveRm[2]);
            if (!entry) return json(res, 404, { error: "NO_RESERVE_CARD" });
            const ownerCard = collection.ofUser(entry.ownerUserId).find((card) => card.id === entry.sourceCardId && card.courseId === r.courseId);
            if (!ownerCard) return json(res, 404, { error: "NO_CARD" });
            const runtime = battleCardRuntime(ownerCard);
            if (reserveRm[3] === "question") {
              if (entry.status !== "available") return json(res, 409, { error: "RESERVE_UNAVAILABLE" });
              if (entry.ownerUserId === user.id) return json(res, 409, { error: "OWN_RESERVE_CARD" });
              if (runtime.activationFailure) return json(res, 409, { error: runtime.activationFailure });
              ratings.markServed(`${r.id}:${user.id}:reserve:${entry.id}`, now);
              return json(res, 200, { question: publicCardQuestion(questionForCard(ownerCard, runtime.grade)) });
            }
            if (party.wonAt !== null) return json(res, 409, { error: "RAID_WON" });
            if (!isOpen(r, now)) return json(res, 409, { error: "RAID_CLOSED" });
            if (runtime.activationFailure) return json(res, 409, { error: runtime.activationFailure });
            const correct = answerCardQuestion(questionForCard(ownerCard, runtime.grade));
            if (!correct) recordContribution(me, { miss: true });
            {
              const servedAt = ratings.takeServed(`${r.id}:${user.id}:reserve:${entry.id}`);
              const lvl = ownerCard.activationLevel ?? 1;
              ratings.addAssessment({
                userId: user.id, courseId: r.courseId, itemId: `${ownerCard.unitId}:L${lvl}`,
                difficulty: difficultyForLevel(lvl), correct,
                responseMs: servedAt === undefined ? null : now - servedAt, independent: true, at: now,
              });
            }
            const outcome = resolveReserveAnswer(party.teamCards!, entry.id, user.id, correct, {
              sourceCardId: ownerCard.id, action: runtime.action, level: ownerCard.activationLevel ?? 1,
              effect: runtime.grade, compatibility: runtime.compatibility,
            }, now);
            if ("error" in outcome) return json(res, 409, { error: outcome.error });
            party.teamCards = outcome.state;
            me.stamina = Math.max(0, me.stamina - runtime.staminaCost);
            me.cardUses = { ...(me.cardUses ?? {}), [ownerCard.id]: (me.cardUses?.[ownerCard.id] ?? 0) + 1 };
            me.acted = true;
            dungeons.raids.putMember(me);
            if (outcome.rescue) {
              dungeons.raids.putParty(party);
              return json(res, 200, { correct: false, awaitingOwner: true, activationId: outcome.rescue.id, expiresAt: outcome.rescue.expiresAt, ...view() });
            }
            const applied = applyCardEffect(user.id, ownerCard.id, runtime.template, runtime.grade, runtime.action, false, runtime.compatibility, ownerCard.activationLevel ?? 1);
            return json(res, 200, { correct, level: ownerCard.activationLevel ?? 1, leveledUp: false, dropped: false, ...applied, ...view() });
          }

          if (rescueRm) {
            if (req.method !== "POST") return json(res, 405, { error: "METHOD" });
            const pending = party.teamCards!.pending.find((candidate) => candidate.id === rescueRm[2]);
            if (!pending) return json(res, 404, { error: "NO_RESCUE" });
            if (pending.ownerUserId !== user.id) return json(res, 403, { error: "NOT_CARD_OWNER" });
            const ownerCard = collection.ofUser(user.id).find((card) => card.id === pending.sourceCardId && card.courseId === r.courseId);
            if (!ownerCard) return json(res, 404, { error: "NO_CARD" });
            const rescueFail = cardUseFailure(ownerCard, revocations);
            if (rescueFail) return json(res, 409, { error: rescueFail });
            const q = questionForCard({ ...ownerCard, activationLevel: pending.level }, pending.effect);
            const correct = answerCardQuestion(q);
            const outcome = resolveOwnerRescue(party.teamCards!, pending.id, user.id, correct, now);
            if ("error" in outcome) {
              if (outcome.state) { party.teamCards = outcome.state; dungeons.raids.putParty(party); }
              return json(res, 409, { error: outcome.error });
            }
            party.teamCards = outcome.state;
            const template = ownerCard.templateId ? battleCards.byId(ownerCard.templateId) : undefined;
            const applied = correct ? applyCardEffect(pending.actorUserId, ownerCard.id, template, pending.effect, pending.action, true, pending.compatibility, pending.level) : null;
            dungeons.raids.putParty(party);
            return json(res, 200, { correct, rescued: correct, power: applied?.power ?? 0, rider: applied?.rider ?? null, ...view() });
          }

          if (cardRm) {
            const cardId = cardRm[2] ?? "";
            const card = collection.ofUser(user.id).find((c) => c.id === cardId && c.courseId === r.courseId);
            if (!card) return json(res, 404, { error: "NO_CARD" });
            if (card.restingUntil !== null && card.restingUntil > now) return json(res, 409, { error: "CARD_RESTING" });
            const runtime = battleCardRuntime(card);
            const stopwatchKey = `${r.id}:${user.id}:${card.id}`;
            if (cardRm[3] === "question") {
              if (runtime.activationFailure) return json(res, 409, { error: runtime.activationFailure });
              ratings.markServed(stopwatchKey, now); // response time is measured here, not by the client
              return json(res, 200, { question: publicCardQuestion(questionForCard(card, runtime.grade)) });
            }
            if (party.wonAt !== null) return json(res, 409, { error: "RAID_WON" });
            if (!isOpen(r, now)) return json(res, 409, { error: "RAID_CLOSED" });
            if (runtime.activationFailure) return json(res, 409, { error: runtime.activationFailure });
            const correct = answerCardQuestion(questionForCard(card, runtime.grade));
            if (!correct) recordContribution(me, { miss: true });
            const levelBefore = card.activationLevel ?? 1;
            {
              const servedAt = ratings.takeServed(stopwatchKey);
              ratings.addAssessment({
                userId: user.id, courseId: r.courseId, itemId: `${card.unitId}:L${levelBefore}`,
                difficulty: difficultyForLevel(levelBefore), correct,
                responseMs: servedAt === undefined ? null : now - servedAt, independent: true, at: now,
              });
            }
            const restUntil = correct ? null : (r.closesAt ?? now + 86_400_000);
            const updated = activateCard(card, correct, now, restUntil, runtime.grade.maxLevel);
            collection.replace(user.id, updated);
            me.stamina = Math.max(0, me.stamina - runtime.staminaCost);
            me.cardUses = { ...(me.cardUses ?? {}), [card.id]: (me.cardUses?.[card.id] ?? 0) + 1 };
            me.acted = true;
            const courseUnitOrder = (courses.courseById(r.courseId)?.lessons ?? []).map((lesson) => lesson.id);
            const combo = resolveCurriculumCombo(me, card.unitId, correct, courseUnitOrder);
            dungeons.raids.putMember(me);
            const curDeck = dungeons.raids.deck(r.id, user.id);
            if (curDeck) {
              const restingIds = new Set(collection.ofUser(user.id)
                .filter((c) => c.courseId === r.courseId && c.restingUntil !== null && c.restingUntil > now).map((c) => c.id));
              dungeons.raids.putDeck(playAndDraw(curDeck, card.id, Math.random, restingIds));
            }
            let applied: ReturnType<typeof applyCardEffect> | null = null;
            if (correct) {
              party.teamCards = addTeamCohesion(party.teamCards!);
              // Apply combo damage once; applyCardEffect owns the base effect and victory rewards.
              party.hp = Math.max(0, party.hp - combo.comboBonusDamage - (combo.comboTriggered ? perksOf(user.id).comboDamageBonus : 0));
              applied = applyCardEffect(user.id, card.id, runtime.template, runtime.grade, runtime.action, false, runtime.compatibility, levelBefore);
              if (combo.comboTriggered) {
                log("hit", firstNameOf(user.id), null, `combo:${combo.comboChainCount}:${combo.comboBonusDamage}`);
              }
            } else {
              log("miss", firstNameOf(user.id), null, "card_resting");
            }
            return json(res, 200, {
              correct,
              level: updated.activationLevel,
              leveledUp: correct && updated.activationLevel > levelBefore,
              dropped: !correct && updated.activationLevel < levelBefore,
              power: applied?.power ?? 0,
              rider: applied?.rider ?? null,
              shieldGranted: applied?.shieldGranted ?? false,
              healingGranted: applied?.healingGranted ?? 0,
              comboTriggered: combo.comboTriggered,
              comboBonusDamage: combo.comboBonusDamage,
              comboChainCount: combo.comboChainCount,
              synergy: combo.synergy,
              ultimateCharge: me.ultimateCharge ?? 0,
              cardSignature: updated.signature,
              cardEvidenceHash: updated.evidenceHash,
              ...view(),
            });
          }
          if (!rm) return json(res, 404, { error: "NO_RAID" });
          if (req.method === "GET" && !rm[2]) return json(res, 200, view());
          if (req.method !== "POST") return json(res, 405, { error: "METHOD" });
          if (rm[2] === "card-regroup") {
            for (const c of collection.ofUser(user.id).filter((x) => x.courseId === r.courseId && x.restingUntil !== null)) {
              collection.replace(user.id, wakeCard(c));
            }
            const curDeck = dungeons.raids.deck(r.id, user.id);
            if (curDeck) dungeons.raids.putDeck(regroupDeck(curDeck));
            return json(res, 200, view());
          }
          if (rm[2] === "role") {
            if (!isRaidRole(b.role)) return json(res, 400, { error: "BAD_ROLE" });
            if (me.roleDay === today && me.role !== b.role) return json(res, 409, { error: "ROLE_ONCE_A_DAY" });
            me.role = b.role; me.roleDay = today; dungeons.raids.putMember(me);
            return json(res, 200, view());
          }
          if (!isOpen(r, now)) return json(res, 409, { error: "RAID_CLOSED" });
          if (party.wonAt !== null) return json(res, 409, { error: "RAID_WON" });
          // ---- study strike: tap to unlock a passage, read it, answer about it (raid-study.ts) ----
          if (rm[2] === "study" && req.method === "POST") {
            const live = me.study && now - me.study.openedAt <= STUDY_TTL_MS ? me.study : null;
            if (b.cancel === true) {
              // giving up still uses the turn, so re-rolling for an easier question is not free
              if (live) { me.study = null; me.lastStudyAt = me.stats?.actions ?? 0; dungeons.raids.putMember(me); }
              return json(res, 200, view());
            }
            if (live) return json(res, 200, view()); // reopening resumes the same text and the same clock
            if (me.open) return json(res, 409, { error: "OPEN_QUESTION" });
            if (!studyGate(me.stats?.actions ?? 0, me.lastStudyAt).ready) return json(res, 409, { error: "STUDY_NOT_READY" });
            const st = buildStudy(studySources(), openZone(party)?.lessonId ?? null, now);
            if (!st) return json(res, 409, { error: "NOTHING_TO_READ" });
            me.study = st;
            dungeons.raids.putMember(me);
            return json(res, 200, view());
          }
          if (rm[2] === "study/answer" && req.method === "POST") {
            const st = me.study;
            if (!st || st.id !== String(b.studyId ?? "")) return json(res, 409, { error: "NO_OPEN_STUDY" });
            const out = checkStudy(st, b.answer, now);
            if ("error" in out) {
              if (out.error === "EXPIRED") { me.study = null; me.lastStudyAt = me.stats?.actions ?? 0; dungeons.raids.putMember(me); }
              return json(res, out.error === "BAD_OPTION" ? 400 : 409, out);
            }
            me.study = null;
            me.acted = true;
            let damage = 0;
            if (out.correct) {
              damage = STUDY_DAMAGE;
              party.hp = Math.max(0, party.hp - damage);
              recordContribution(me, { damage });
              log("study", firstNameOf(user.id), null, "read");
              if (party.hp === 0 && party.wonAt === null) party.wonAt = now;
            } else {
              // no stamina lost; it is still a miss for the battle record (no "flawless" trophy) and the learner's own review
              recordContribution(me, { miss: true });
              mistakes.recordMistake({ region: user.regionCode, userId: user.id, courseId: r.courseId, lessonId: st.lessonId, source: "raid",
                prompt: st.prompt, options: st.options, chosenIndex: Number(b.answer), correctIndex: out.rightIndex }, unitsForCourse(r.courseId));
            }
            me.lastStudyAt = me.stats?.actions ?? 0;
            const rewards = settleVictory();
            dungeons.raids.putMember(me);
            dungeons.raids.putParty(party);
            return json(res, 200, { correct: out.correct, rightIndex: out.rightIndex, explanation: out.explanation, quote: out.quote, damage, victory: party.wonAt !== null, rewards, ...view() });
          }
          if (rm[2] === "question") {
            if (me.open) return json(res, 409, { error: "OPEN_QUESTION", ...view() }); // one open question per student
            if (me.study && now - me.study.openedAt <= STUDY_TTL_MS) return json(res, 409, { error: "OPEN_STUDY", ...view() });
            if (me.stamina <= 0) return json(res, 409, { error: "NO_STAMINA" });

            // The boss's own attack: it asks a question from the topic this player
            // knows worst. Answering correctly repels it; a wrong answer costs a heart.
            if (me.bossDue) {
              const own = mistakes.listForUser(user.id, { courseId: r.courseId, status: "open" });
              const weakLesson = own.open[0]?.lessonId ?? null;
              const q = pickQuestionForTopics(r, me, weakLesson ? [weakLesson] : []) ?? pickQuestion(r, party, me, lessonCount);
              const hidden = me.scoutNext ? wrongOptionToHide(r, q) : null;
              const hint = me.sageNext ? q.lessonId : null;
              me.scoutNext = false; me.sageNext = false;
              me.open = { qid: q.id, action: "boss", target: null, hidden, hintLessonId: hint, at: now, challenge: !!r.challengeAt };
              dungeons.raids.putMember(me);
              return json(res, 200, view());
            }

            const action = b.action === "role" ? "role" : b.action === "support" ? "support" : "attack";
            let target: string | null = null;
            if (action === "support") {
              target = String(b.target ?? "");
              const tu = handleMap.get(target);
              if (!tu || tu === user.id || pt.solo) return json(res, 400, { error: "BAD_TARGET" });
            }
            // Aiming at a weak point: the question comes from that part's own topic,
            // so the choice of what to hit is a choice of what to study.
            let zoneId: string | null = null;
            if (action === "attack") {
              // Aiming is a choice, never a default: a plain attack keeps its own
              // (weaker) damage and the challenge rules still hold.
              const wanted = b.zoneId === undefined || b.zoneId === null ? null : (party.zones ?? []).find((z) => z.id === String(b.zoneId) && z.hits < z.hp) ?? null;
              if (b.zoneId !== undefined && b.zoneId !== null && !wanted) return json(res, 400, { error: "NO_SUCH_ZONE" });
              zoneId = wanted?.id ?? null;
            }
            const zone = zoneId ? (party.zones ?? []).find((z) => z.id === zoneId) : undefined;
            const q = (zone?.lessonId ? pickQuestionForTopics(r, me, [zone.lessonId]) : null) ?? pickQuestion(r, party, me, lessonCount);
            const hidden = me.scoutNext ? wrongOptionToHide(r, q) : null;
            const hint = me.sageNext ? q.lessonId : null;
            me.scoutNext = false; me.sageNext = false;
            me.open = { qid: q.id, action, target, hidden, hintLessonId: hint, at: now, challenge: !!r.challengeAt, zoneId };
            dungeons.raids.putMember(me);
            return json(res, 200, view());
          }
          if (rm[2] === "answer") {
            if (!me.open || me.open.qid !== String(b.qid ?? "")) return json(res, 409, { error: "NOT_OPEN_QUESTION" });
            const q = r.questions.find((x) => x.id === me.open!.qid)!;
            const action = me.open.action;
            const targetUid = me.open.target ? handleMap.get(me.open.target) ?? null : null;
            let target: RaidMember | null = null;
            if (action === "support" && targetUid) target = refill(dungeons.raids.member(r.id, targetUid) ?? newMember(r.id, targetUid, pt.key, today), today);
            const phaseBefore = phaseOf(party);
            const out = applyAnswer(r, party, me, target, q, Number(b.answer), now);
            const myName = firstNameOf(user.id), tName = targetUid ? firstNameOf(targetUid) : null;
            if (out.correct && action === "attack") log("hit", myName, null, out.zoneBroken ? "zone_broken" : out.zoneId ? "zone" : undefined);
            if (action === "boss") log(out.correct ? "shield" : "hit", "Boss", myName, out.correct ? "boss_repelled" : "boss_landed");
            if (out.zoneBroken && out.zoneId) log("phase", null, null, "zone_broken");
            if (out.correct && (action === "support" || action === "role")) {
              log(me.role === "healer" ? "heal" : me.role === "guardian" ? "shield" : me.role === "scout" ? "scout" : "sage", myName, tName, action === "role" ? "role_basic" : undefined);
              const lo = heroes.gear.loadout(user.id);
              heroes.gear.putLoadout({ ...lo, supports: { ...lo.supports, [me.role]: (lo.supports[me.role] ?? 0) + 1 } });
            }
            if (!out.correct) {
              log("miss", myName, null);
              mistakes.recordMistake({
                region: user.regionCode,
                userId: user.id,
                courseId: r.courseId,
                lessonId: q.lessonId ?? null,
                source: "raid",
                prompt: q.prompt,
                options: q.options,
                chosenIndex: Number(b.answer),
                correctIndex: out.rightIndex,
              }, unitsForCourse(r.courseId));
            }
            // The boss turns on the next player who has acted, once the rhythm comes round.
            if (out.bossNext) {
              const victim = bossTarget(dungeons.raids.membersOf(r.id, pt.key));
              if (victim) { victim.bossDue = true; dungeons.raids.putMember(victim); }
            }
            if (out.correct && (action === "attack" || action === "role") && pt.solo && party.wonAt === null && party.hp > 0) {
              const comp = AI_COMPANIONS[(dungeons.raids.logOf(r.id, pt.key).length) % AI_COMPANIONS.length]!;
              party.hp = Math.max(0, party.hp - 1); log("companion", comp.name, null, "ai_companion");
              if (party.hp === 0) party.wonAt = now;
            }
            if (party.wonAt === null && phaseOf(party) !== phaseBefore) log("phase", null, null, String(phaseOf(party)));
            const rewards = settleVictory();
            dungeons.raids.putMember(me);
            if (target) dungeons.raids.putMember(target);
            dungeons.raids.putParty(party);
            return json(res, 200, {
              correct: out.correct, rightIndex: out.rightIndex, lessonId: q.lessonId, shieldUsed: out.shieldUsed,
              staminaLost: out.staminaLost, victory: party.wonAt !== null, rewards,
              damage: out.damage, zoneId: out.zoneId ?? null, zoneBroken: !!out.zoneBroken,
              bossAttack: !!out.bossAttack, bossRepelled: !!out.bossRepelled, bossNext: !!out.bossNext,
              ...view(),
            });
          }
          if (rm[2] === "item") {
            if (!isItemKind(b.kind)) return json(res, 400, { error: "BAD_ITEM" });
            if (b.kind === "insight" && !me.open) return json(res, 409, { error: "NO_OPEN_QUESTION" });
            if (b.kind === "potion" && me.stamina >= MAX_STAMINA) return json(res, 409, { error: "STAMINA_FULL" });
            const it = useItem(gamify, user.id, r.courseId, b.kind);
            if (!it) return json(res, 409, { error: "NO_ITEM" });
            if (b.kind === "potion") me.stamina = Math.min(MAX_STAMINA, me.stamina + 1);
            if (b.kind === "shield") me.shield = true;
            if (b.kind === "insight") me.open = { ...me.open!, hintLessonId: r.questions.find((x) => x.id === me.open!.qid)?.lessonId ?? null };
            dungeons.raids.putMember(me);
            log("item", firstNameOf(user.id), null, b.kind);
            return json(res, 200, view());
          }
          return json(res, 404, { error: "NOT_FOUND" });
        }
        if (req.method === "GET" && path === "/me/dungeons") {
          const st = schools.schoolStudentByUserId(user.id);
          if (!st?.classId) return json(res, 200, { dungeons: [] });
          const out = dungeons.dungeonsOfClass(st.classId).map((d) => {
            const { boss, ...rest } = d;
            return { ...rest, boss: { name: boss.name, creatureId: boss.creatureId, prompt: boss.prompt }, rooms: d.rooms.map((r) => ({ id: r.id, ordinal: r.ordinal, title: r.title, prompt: r.prompt })), progress: dungeonProgress(d, dungeons.solvesOfDungeon(d.id), user.id) };
          });
          return json(res, 200, { dungeons: out });
        }
        const dMatch = path.match(/^\/me\/dungeons\/([^/]+)\/rooms\/([^/]+)\/solve$/) ?? path.match(/^\/me\/dungeons\/([^/]+)\/boss\/solve$/);
        if (req.method === "POST" && dMatch) {
          const st = schools.schoolStudentByUserId(user.id);
          const d = dungeons.dungeonById(dMatch[1] ?? "");
          if (!st?.classId || !d || d.classId !== st.classId) return json(res, 404, { error: "NO_DUNGEON" });
          const solves = dungeons.solvesOfDungeon(d.id);
          const prog = dungeonProgress(d, solves, user.id);
          const isBoss = dMatch[2] === undefined; // /boss/solve has no room id
          if (isBoss && !prog.bossOpen) return json(res, 400, { error: "BOSS_LOCKED" });
          const room = isBoss ? null : d.rooms.find((r) => r.id === dMatch[2]);
          if (!isBoss && !room) return json(res, 404, { error: "NO_ROOM" });
          const solveKey = isBoss ? "boss" : room!.id; // solves store roomId "boss" for the exam
          const verifyTarget = isBoss ? { id: `${d.id}-boss`, answerMac: d.boss.answerMac } : { id: room!.id, answerMac: room!.answerMac };
          if (!verifyRoomAnswer(verifyTarget, String(b.answer ?? ""))) return json(res, 200, { correct: false }); // no losers — the room just stays open
          if (!solves.some((s) => s.roomId === solveKey && s.userId === user.id)) dungeons.putSolve({ dungeonId: d.id, roomId: solveKey, userId: user.id, at: Date.now() });
          const teamless = !teamQuests.teamsOfClass(d.classId).some((t) => t.memberUserIds.includes(user.id));
          if (teamless && !isBoss && !solves.some((s) => s.roomId === solveKey && s.userId.startsWith("companion:"))) {
            const comp = AI_COMPANIONS[solves.length % AI_COMPANIONS.length]!;
            dungeons.putSolve({ dungeonId: d.id, roomId: solveKey, userId: `companion:${comp.id}`, at: Date.now() });
          }
          let grantedCard: { unitId: string; title: string; isNew: boolean } | null = null;
          if (!isBoss && room) {
            const dungeonCourseId = schools.classGroupById(d.classId)?.courseIds[0] ?? "";
            const unit = { id: `dungeon:${d.id}:${room.id}`, title: room.title };
            const drop = dropKnowledgeCard(collection, user.id, dungeonCourseId, `dungeon:${d.id}`, unit);
            grantedCard = { unitId: unit.id, title: unit.title, isNew: drop.isNew };
          }
          const prog2 = dungeonProgress(d, dungeons.solvesOfDungeon(d.id), user.id);
          if (!prog.done && prog2.done) audit.add({ actorId: user.id, action: "class.dungeon_done", targetType: "class", targetId: d.classId, meta: { dungeonId: d.id } });
          return json(res, 200, { correct: true, progress: prog2, grantedCard });
        }
        // S-7: collection + FSRS review (rarity from mastery, no purchases)
        // IN-7 «Питомцы знаний»: pets are the student's review cards seen as
        // creatures — stage comes from FSRS stability, feeding = reviewing.
        if (req.method === "GET" && path === "/me/deck") {
          // items and pets as cards (knowledge cards are in the course albums)
          const enrolledCourses = courses.enrollmentsOf(user.id).flatMap((e) => { const c = courses.courseById(e.courseId); return c ? [{ id: c.id, title: c.title }] : []; });
          const lessonTitle = (lid: string) => { for (const c of enrolledCourses) { const l = courses.courseById(c.id)?.lessons.find((x) => x.id === lid); if (l) return l.title; } return ""; };
          return json(res, 200, {
            items: itemCards(ofUser(gamify.items, user.id), enrolledCourses),
            companions: companionCards(ofUser(gamify.cards, user.id).map((c) => petOf(c, new Date(), false)), lessonTitle),
          });
        }
        if (req.method === "GET" && path === "/me/pets") {
          const modelArt = !!process.env.CARD_ART_MODEL_PATH;
          return json(res, 200, { pets: ofUser(gamify.cards, user.id).map((c) => petOf(c, new Date(), modelArt)) });
        }
        if (req.method === "GET" && path === "/me/collection") {
          const staff = store.rolesOf(user.id).some((r) => ["teacher", "teacher_pending", "school_admin", "platform_admin", "parent"].includes(r.kind));
          if (!staff) materializeKnowledgeCards(knowledge, collection, user.id);
          return json(res, 200, { cards: collection.ofUser(user.id).map((c) => revocations.get(c.id) ? { ...c, revoked: true } : c) });
        }
        if (req.method === "POST" && path.startsWith("/me/collection/") && path.endsWith("/review")) {
          const unitId = path.split("/")[3] ?? "";
          const c = collection.byUnit(user.id, unitId);
          if (!c) return json(res, 404, { error: "NO_CARD" });
          const useFail = cardUseFailure(c, revocations);
          if (useFail) return json(res, 409, { error: useFail });
          const g = Number(b.grade);
          if (![0, 1, 2, 3].includes(g)) return json(res, 400, { error: "BAD_GRADE" });
          const r = reviewUnitCard(c, g as 0 | 1 | 2 | 3);
          collection.replace(user.id, r);
          return json(res, 200, { card: r });
        }
        // DEBT S-6: accessibility is a persistent profile setting, set deliberately
        // and audited — a per-request flag let any client waive deadlines ad hoc.
        // Skins (ADR-SKINS): the picked skin follows the account. Ids only; display only.
        if (req.method === "PUT" && path === "/me/skin") {
          const skin = String(b.skin ?? "");
          if (!SKIN_IDS.includes(skin)) return json(res, 400, { error: "BAD_SKIN" });
          store.updateUser({ ...user, skin });
          return json(res, 200, { skin });
        }
        if (req.method === "PUT" && path === "/me/accessibility") {
          const enabled = b.enabled === true;
          store.updateUser({ ...user, accessibility: enabled });
          audit.add({ actorId: user.id, action: "me.accessibility", targetType: "user", targetId: user.id, meta: { enabled } });
          return json(res, 200, { accessibility: enabled });
        }
        // IN-11 «Голосовой ввод» — speech→text on the class-server; only in
        // accessibility mode. Audio is decoded in memory and NEVER stored
        // (no row, no audit payload); only the recognized text is returned.
        if (req.method === "POST" && path === "/me/voice/recognize") {
          if (user.accessibility !== true)
            return json(res, 403, { error: "ACCESSIBILITY_REQUIRED" }); // feature belongs to accessibility mode
          // 🔴 claude #115: a child's voice is personal data and recognition is
          // model processing — same ai_usage consent gate as tutor/companions.
          const vst = schools.schoolStudentByUserId(user.id);
          if (vst && !hasActiveConsent(schools, user.id, "ai_usage"))
            return json(res, 403, { error: "AI_USAGE_CONSENT_REQUIRED" });
          const b64 = String(b.audio ?? "");
          const wav = Buffer.from(b64, "base64");
          if (!wav.length || wav.length > 2 * 1024 * 1024)
            return json(res, 400, { error: "BAD_AUDIO" });
          // 🟡 claude #115: recognition language comes from the student's own
          // profile, whitelisted — never a free-form request field.
          const VOICE_LANGS = ["en", "hi", "ta", "bn", "mr"];
          const lang = VOICE_LANGS.includes(user.locale) ? user.locale : "en";
          const r = recognizeSpeech(wav, lang);
          if (!r) return json(res, 422, { error: "VOICE_NOT_RECOGNIZED" });
          audit.add({ actorId: user.id, action: "me.voice", targetType: "user", targetId: user.id,
            meta: { bytes: wav.length, lang } }); // no audio, no transcript in the audit
          return json(res, 200, { text: r.text, confidence: r.confidence });
        }
        // IN-12 «Здоровое использование»: counters + soft suggestions — the
        // route NEVER blocks; suggestBreak/suggestStop are advisory only.
        if (path === "/me/use-policy" || path === "/me/use/beat") {
          const stu = schools.schoolStudentByUserId(user.id);
          const school = stu ? schools.schoolById(stu.schoolId) : undefined;
          const policy = school?.usePolicy;
          // muse #116 🟡 DEBT: the school day is by the SCHOOL's timezone
          // (Asia/Kolkata for region "in"), not UTC.
          const day = useDayFor(school?.region ?? user.regionCode);
          let c = use.countersOf(user.id, day);
          if (req.method === "POST" && path === "/me/use/beat") {
            const sec = Math.min(600, Math.max(0, Math.floor(Number(b.seconds) || 0)));
            c = use.beat(user.id, day, sec);
          }
          if (req.method === "POST") audit.add({ actorId: user.id, action: "me.use_beat", targetType: "user", targetId: user.id, meta: { day } });
          return json(res, 200, {
            policy: policy ?? null, totalMin: c.totalMin, streakMin: c.streakMin,
            suggestBreak: policy !== undefined && c.streakMin >= policy.breakAfterMin,
            suggestStop: policy !== undefined && c.totalMin >= policy.dailyLimitMin,
          });
        }
        // S-6 mechanics: GET run (lazy-start from lesson marks), POST input
        if (path.startsWith("/me/mechanics/")) {
          const lid = path.split("/")[3] ?? "";
          // marks ship inside the lesson package manifest (script.marks)
          const pkg = packages.forLesson(lid) as { manifest?: { marks?: LessonMark[] } } | undefined;
          const marks = (pkg?.manifest?.marks ?? []) as LessonMark[];
          // DEBT S-6: A/B experiment on minors is OFF unless the school enables it.
          // Non-school users (self-registered adults) keep the deterministic arm.
          const stu = schools.schoolStudentByUserId(user.id);
          const abOn = !stu || schools.schoolById(stu.schoolId)?.contractFlags.abEnabled === true;
          const gatedStart = () => ({ ...startRun(user.id, lid, marks), variant: abOn ? mechanicsVariant(user.id, lid) : "control" as const });
          let run = mechanics.get(user.id, lid);
          if (req.method === "GET") {
            if (!run) { run = gatedStart(); mechanics.put(user.id, run); }
            return json(res, 200, { run: { ...run, marks }, stats: mechStats(run) });
          }
          // DEBT S-6: local stats join the sync journal as an event (device-side stats never compared)
          if (req.method === "POST" && path.endsWith("/stats")) {
            classServer.addSyncEvent({ id: uuid(), studentId: user.id, courseId: String(b.courseId ?? ""), lessonId: lid, kind: "mech_stats", at: Date.now(), deviceId: String(b.deviceId ?? ""), data: b.stats ?? null });
            return json(res, 200, { ok: true });
          }
          if (req.method === "POST" && path.endsWith("/input")) {
            if (!run) { run = gatedStart(); }
            const m = marks.find((x) => x.id === String(b.markId ?? ""));
            if (!m) return json(res, 404, { error: "NO_MARK" });
            // DEBT S-6: tSec REQUIRED — defaulting to atSec made "late" unreachable;
            // accessibility comes from the persistent profile flag, not the request.
            if (typeof b.tSec !== "number") return json(res, 400, { error: "TSEC_REQUIRED" });
            const r = applyInput(run, m,
              { ...(typeof b.tapAtSec === "number" ? { tapAtSec: b.tapAtSec } : {}), ...(typeof b.text === "string" ? { text: b.text } : {}) },
              b.tSec, { accessibility: user.accessibility === true });
            if ("error" in r) return json(res, 400, { error: r.error });
            mechanics.put(user.id, r);
            if (Object.values(r.results).every((x) => x.done)) { // run complete → hero grows
              const h = heroes.get(user.id); const st = mechStats(r);
              heroes.put({ ...h, chars: applyAction(h.chars, st.accuracy === 1 ? "mechanic_perfect" : "lesson_complete") });
            }
            return json(res, 200, { run: r, stats: mechStats(r) });
          }
        }
        // S-8: rendered motivational delivery — progress-driven; schedule, quiet
        // hours, school policy and daily cap all REALLY enforced (muse #87 🟠).
        if (req.method === "GET" && path === "/me/reminders/next") {
          const prefs = reminders.get(user.id);
          const acts = progress.all(user.id);
          const last = acts.length ? Math.max(...acts.map((a) => a.updatedAt)) : 0;
          const now = Date.now();
          const localNow = now + prefs.tzOffsetMin * 60000;
          const localDayStartUtc = Math.floor(localNow / 86400e3) * 86400e3 - prefs.tzOffsetMin * 60000; // the student's LOCAL day (muse #87 🟡, not rolling 24h)
          const completedToday = acts.filter((a) => a.updatedAt >= localDayStartUtc).length;
          // next lesson: first unfinished lesson (ordinal order) of the course the
          // student most recently touched — a real title, not "your lesson" (muse #87 🟡)
          let nextLessonTitle: string | null = null;
          const recent = [...acts].sort((x, y) => y.updatedAt - x.updatedAt)[0];
          if (recent) {
            const c = courses.courseById(recent.courseId);
            const done = new Set(acts.filter((a) => a.courseId === recent.courseId && (a.state === "passed" || a.state === "watched" || a.state === "skipped")).map((a) => a.lessonId));
            nextLessonTitle = c?.lessons.find((l) => !done.has(l.id))?.title ?? null;
          }
          const lang = new URL(req.url ?? "/", "http://x").searchParams.get("lang") === "hi" ? "hi" as const : "en" as const;
          const msg = renderReminder({ lastActiveAt: last, completedToday, nextLessonTitle, now }, lang);
          const stu = schools.schoolStudentByUserId(user.id);
          const policy = (stu ? schools.schoolById(stu.schoolId)?.reminderPolicy : undefined) ?? null; // real field now — muse #87
          const local = { min: new Date(localNow).getUTCHours() * 60 + new Date(localNow).getUTCMinutes(), weekday: new Date(localNow).getUTCDay() };
          const sentToday = reminders.deliveriesSince(user.id, localDayStartUtc);
          const allow = reminderAllowed(prefs, policy, local, sentToday);
          if (allow.ok && msg) reminders.logDelivery(user.id, now); // this GET is the pull-based delivery path — each delivery counts toward the cap
          return json(res, 200, { allowed: allow.ok, reason: allow.reason ?? null, sentToday: sentToday + (allow.ok && msg ? 1 : 0), message: allow.ok ? msg : null });
        }
        // S-8: GET/PUT /me/reminders
        if (path === "/me/reminders") {
          if (req.method === "GET") return json(res, 200, { reminder: reminders.get(user.id) });
          if (req.method === "PUT") {
            const r = setReminder(reminders.get(user.id), b.reminder as never);
            if ("error" in r) return json(res, 400, { error: r.error });
            reminders.put({ ...r, userId: user.id }); // 🔴 writes only to the caller's own record — never a body-supplied id
            return json(res, 200, { reminder: { ...r, userId: user.id } });
          }
        }
        // ---- IN-0 «Пролог героя»: classes the caller belongs to / teaches ----
        if (req.method === "GET" && path === "/me/classes") {
          const roles = store.rolesOf(user.id);
          const staffSchoolIds = [...new Set(roles.filter((r) => r.kind === "teacher" || r.kind === "school_admin").map((r) => r.scope.schoolId).filter((x): x is string => !!x))];
          const classes = staffSchoolIds.flatMap((sid) => schools.classGroupsOfSchool(sid))
            .filter((g) => g.teacherIds.includes(user.id) || roles.some((r) => r.kind === "school_admin" && r.scope.schoolId === g.schoolId));
          const stu = schools.schoolStudentByUserId(user.id);
          const own = stu?.classId ? schools.classGroupById(stu.classId) : undefined;
          const list = [...classes, ...(own && !classes.some((g) => g.id === own.id) ? [own] : [])];
          return json(res, 200, { classes: list.map((g) => ({ id: g.id, schoolId: g.schoolId, name: g.name, courseIds: g.courseIds, messaging: schools.schoolById(g.schoolId)?.contractFlags.messaging === true })), program: stu?.program ?? null });
        }
        // IN-0 «Пролог героя»: adaptive start test → placement on the hero path
        if (path === "/me/prologue" || path.startsWith("/me/prologue/")) {
          const myProgram = schools.schoolStudentByUserId(user.id)?.program ?? null;
          const myCourses = coursesForStudent(user.id, courses, schools, courses.enrollmentsOf(user.id));
          if (req.method === "GET" && path === "/me/prologue") {
            const profile = prologue.profileOf(user.id);
            const active = prologue.activeOf(user.id);
            if (active && !active.pending) {
              for (const r of active.runs) {
                if (r.answers.length < PER_SUBJECT) r.done = false;
              }
              nextTask(active, PROLOGUE_BANK);
              prologue.putSession(active);
            }
            const latest = prologue.finishedOf(user.id).at(-1) ?? null;
            const pendingTask = active?.pending ? publicTask(active.served[active.pending.taskId]!) : null;
            return json(res, 200, {
              profile, topicChoices: TOPIC_CHOICES, playStyles: PLAY_STYLES,
              active: active ? { id: active.id, subjects: active.subjects, answered: active.runs.reduce((n, r) => n + r.answers.length, 0), total: active.runs.length * PER_SUBJECT, pendingTask } : null,
              result: latest?.result ?? null, finishedCount: prologue.finishedOf(user.id).length,
            });
          }
          if (req.method === "POST" && path === "/me/prologue/start") {
            const s = startPrologue(prologue, user.id, subjectsForStudent(myCourses));
            const nxt = nextTask(s, PROLOGUE_BANK);
            prologue.putSession(s);
            const answered = s.runs.reduce((n, r) => n + r.answers.length, 0);
            return json(res, 200, { session: { id: s.id, subjects: s.subjects, answered, total: s.runs.length * PER_SUBJECT }, task: nxt ? publicTask(nxt.task) : null });
          }
          if (req.method === "GET" && path === "/me/prologue/task") {
            const s = prologue.activeOf(user.id);
            if (!s) return json(res, 404, { error: "NO_SESSION" });
            const nxt = nextTask(s, PROLOGUE_BANK);
            prologue.putSession(s);
            return json(res, 200, { task: nxt ? publicTask(nxt.task) : null });
          }
          if (req.method === "POST" && path === "/me/prologue/answer") {
            const s = prologue.activeOf(user.id);
            if (!s) return json(res, 404, { error: "NO_SESSION" });
            const r = answerTask(s, String(b.taskId ?? ""), Number(b.choice));
            if ("error" in r) return json(res, 400, { error: r.error });
            const nxt = nextTask(s, PROLOGUE_BANK);
            let result: PlacementResult | null = null;
            if (!nxt) {
              const prev = prologue.finishedOf(user.id).at(-1)?.result ?? null;
              result = finishPrologue(s, myCourses, gates, myProgram);
              applyPlacement(progress, user.id, result, prev); // credits → skipped; retake resets stale credits
            }
            prologue.putSession(s);
            return json(res, 200, { correct: r.correct, task: nxt ? publicTask(nxt.task) : null, done: !nxt, ...(result ? { result } : {}) });
          }
          if (req.method === "PUT" && path === "/me/prologue/profile") {
            const r = updateProfile(prologue.profileOf(user.id), { topics: b.topics, playStyle: b.playStyle, conveniences: b.conveniences });
            if ("error" in r) return json(res, 400, { error: r.error });
            prologue.putProfile(r);
            // IN-0 ↔ S-6: «no timers» IS the persistent accessibility mode — same flag.
            const conv = b.conveniences as { noTimers?: boolean } | undefined;
            if (conv?.noTimers !== undefined && r.conveniences.noTimers !== (user.accessibility === true)) {
              store.updateUser({ ...user, accessibility: r.conveniences.noTimers });
              audit.add({ actorId: user.id, action: "me.accessibility", targetType: "user", targetId: user.id, meta: { enabled: r.conveniences.noTimers, via: "prologue" } });
            }
            return json(res, 200, { profile: r });
          }
          return json(res, 404, { error: "NO_ROUTE" });
        }
      }
      // S-9: GET /units/:id/simple
      if (req.method === "GET" && path.startsWith("/units/") && path.endsWith("/simple")) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const u = units.unitById(path.split("/")[2] ?? "");
        if (!u) return json(res, 404, { error: "NO_UNIT" });
        const courseUnits = units.unitsOfBook(u.bookId);
        const gloss = buildGlossary(courseUnits);
        return json(res, 200, { unitId: u.id, ...simplifyRich(`${u.title}. ${u.summary} ${u.objective}`, gloss) });
      }
      // S-9 Studio: readability report per assembly lesson scripts
      if (req.method === "GET" && path.startsWith("/courses/") && path.endsWith("/readability")) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const cid = path.split("/")[2] ?? "";
        const asm = assemblies.assemblyById(cid);
        if (!asm) return json(res, 404, { error: "NO_ASSEMBLY" });
        if (asm.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" }); // Studio owner only
        const lessons = asm.lessons.map((l) => ({
          lessonId: l.id, title: l.title,
          ...readability(l.script.map((r) => r.presenter).join(" ")), // score the presenter's spoken text
        }));
        return json(res, 200, { courseId: cid, lessons });
      }
      // V-1: GET /courses/:id/evaluation — «Оценка курса»: mandatory gates +
      // scored blocks (0–5) on the assembled script (Studio owner only).
      if (req.method === "GET" && path.startsWith("/courses/") && path.endsWith("/evaluation")) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const cid = path.split("/")[2] ?? "";
        const asm = assemblies.assemblyById(cid);
        if (!asm) return json(res, 404, { error: "NO_ASSEMBLY" });
        if (asm.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const us = asm.lessons.flatMap((l) => l.unitIds).map((id) => units.unitById(id)).filter((u): u is NonNullable<typeof u> => !!u);
        return json(res, 200, { courseId: cid, ...evalAssembly(asm, us) });
      }
      // V-1: GET /courses/:id/metrics — «Метрики Класса» on a published course
      // (доходимость, время до первой победы, D1/D7, доля с проектом).
      if (req.method === "GET" && path.startsWith("/courses/") && path.endsWith("/metrics")) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2] ?? "");
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        return json(res, 200, { courseId: c.id, metrics: classMetrics(c, courses.enrollmentsByCourse(c.id), progress, projects) });
      }
      // ---- sign-in with VK ID / Yandex ID / Mail.ru / OnlyGames (social-auth.ts) ----
      if (path.startsWith("/auth/social/")) {
        const q = new URL(req.url ?? "/", "http://x").searchParams;
        const cookieOf = (name: string) => (req.headers.cookie ?? "").split(";").map((c) => c.trim().split("=")).find(([k]) => k === name)?.[1];
        const dropCookie = "saitory_social=; HttpOnly; SameSite=Lax; Secure; Path=/; Max-Age=0";
        if (req.method === "GET" && path === "/auth/social/providers") return json(res, 200, { providers: listSocial(process.env) });
        if (req.method === "POST" && path === "/auth/social/start") {
          if (!isSocialId(b.provider)) return json(res, 400, { error: "BAD_PROVIDER" });
          const region = String(b.region) as Region;
          if (!REGIONS.includes(region)) return json(res, 400, { error: "BAD_REGION" });
          if (wrongRegion(region)) return json(res, 400, { error: "WRONG_REGION" });
          const started = await socialFlows.start(b.provider, region, typeof req.headers.origin === "string" ? req.headers.origin : undefined);
          if ("error" in started) return json(res, 501, { error: started.error });
          // bind the flow to THIS browser: the callback must bring the same state back in a cookie
          res.setHeader("Set-Cookie", `saitory_social=${started.state}; HttpOnly; SameSite=Lax; Secure; Path=/; Max-Age=600`);
          return json(res, 200, { authorizeUrl: started.authorizeUrl });
        }
        if (req.method === "GET" && path === "/auth/social/stub") {
          const state = q.get("state") ?? "", flow = socialFlows.stubFlow(state);
          const origin = publicOrigin(process.env, typeof req.headers.origin === "string" ? req.headers.origin : `http://${req.headers.host ?? ""}`);
          if (!flow || !origin) return json(res, 404, { error: "NOT_FOUND" });
          res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'", "x-frame-options": "DENY" });
          return res.end(stubPage(flow.provider, state, `${apiBase(process.env, origin)}/auth/social/callback`));
        }
        if (req.method === "GET" && path === "/auth/social/callback") {
          const out = await socialFlows.callback(q, cookieOf("saitory_social"));
          res.setHeader("Set-Cookie", dropCookie);
          const to = "redirect" in out ? out.redirect : out.origin ? `${out.origin}/#/social?error=${out.error}` : null;
          if (!to) return json(res, 400, { error: "error" in out ? out.error : "STATE_INVALID" });
          res.writeHead(302, { location: to, "cache-control": "no-store" });
          return res.end();
        }
        if (req.method === "POST" && path === "/auth/social/finish") {
          const code = String(b.handoff ?? ""), h = socialFlows.handoff(code);
          if (!h) return json(res, 401, { error: "HANDOFF_INVALID" });
          const bound = store.identityOf(h.provider, h.profile.sub);
          const known = bound ? store.userById(bound.userId) : undefined;
          // a new account: the year of birth is asked here, whatever the provider knows
          if (!known && (b.birthYear === undefined || b.birthYear === null || b.birthYear === "")) return json(res, 200, { needs: "birthYear", name: h.profile.name, provider: h.button });
          let user = known;
          if (!user) {
            const year = Number(b.birthYear), month = b.birthMonth === undefined || b.birthMonth === null || b.birthMonth === "" ? null : Number(b.birthMonth);
            const thisYear = new Date().getUTCFullYear();
            if (!Number.isInteger(year) || year < thisYear - 120 || year > thisYear) return json(res, 400, { error: "BAD_BIRTH_YEAR" });
            if (month !== null && (!Number.isInteger(month) || month < 1 || month > 12)) return json(res, 400, { error: "BAD_BIRTH_MONTH" });
            socialFlows.consume(code); // one answer to the age question for each sign-in at the provider
            try {
              user = registerOidc(store, { region: h.region as Region, email: h.profile.email, displayName: h.profile.name, birthYear: year, ...(month !== null ? { birthMonth: month } : {}), provider: h.provider, sub: h.profile.sub });
            } catch (e) {
              if ((e as Error).message === "AGE_RESTRICTED") return json(res, 403, { error: "AGE_RESTRICTED" });
              throw e;
            }
          }
          socialFlows.consume(code);
          const { token } = issueSession(store, user, user.regionCode, schools);
          audit.add({ actorId: user.id, action: known ? "auth.social.login" : "auth.social.register", targetType: "user", targetId: user.id, meta: { provider: h.provider, button: h.button } });
          return json(res, 200, { token, user: publicUser(user, true) });
        }
        return json(res, 404, { error: "NOT_FOUND" });
      }
      if (path === "/auth/oidc/start" && (req.method === "GET" || req.method === "POST")) {
        // server-issued nonce: one-time, 10-min TTL, bound to the provider —
        // a client-supplied optional nonce protects against nothing (claude #57)
        const provider = String(b.provider ?? new URL(req.url ?? "/", "http://x").searchParams.get("provider") ?? "");
        if (!providerCfgFromEnv(provider)) return json(res, 501, { error: "OIDC_NOT_CONFIGURED" });
        const nonce = uuid() + uuid();
        store.putOidcNonce({ nonce, provider, expiresAt: Date.now() + 10 * 60_000, usedAt: null });
        // D-2: bind the nonce to THIS browser via an HttpOnly SameSite cookie —
        // a login-CSRF attacker can mint a nonce but cannot plant the cookie.
        res.setHeader("Set-Cookie", `saitory_oidc=${nonce}; HttpOnly; SameSite=Lax; Secure; Path=/; Max-Age=600`);
        return json(res, 200, { nonce, expiresInSec: 600 });
      }
      if (req.method === "POST" && path === "/auth/oidc") {
        const provider = String(b.provider ?? "");
        const oidcRegion = String(b.region) as Region;
        if (REGIONS.includes(oidcRegion) && wrongRegion(oidcRegion)) return json(res, 400, { error: "WRONG_REGION" });
        // real path: {provider, idToken, nonce} verified against the provider's JWKS
        if (typeof b.idToken === "string" && b.idToken) {
          const cfg = providerCfgFromEnv(provider);
          if (!cfg) return json(res, 501, { error: "OIDC_NOT_CONFIGURED" });
          const nonce = String(b.nonce ?? "");
          if (!nonce) return json(res, 401, { error: "NONCE_REQUIRED" });
          const n = store.oidcNonce(nonce);
          if (!n || n.usedAt !== null || n.expiresAt < Date.now() || n.provider !== provider)
            return json(res, 401, { error: "NONCE_INVALID" });
          // D-2: the cookie from /auth/oidc/start must echo the nonce —
          // proves the browser that began the flow is the one completing it.
          const cookies = Object.fromEntries((req.headers.cookie ?? "").split(";").map((c) => c.trim().split("=")) as [string, string][]);
          if (cookies["saitory_oidc"] !== nonce) return json(res, 401, { error: "STATE_MISMATCH" });
          store.consumeOidcNonce(nonce); // burn on accept — replay hits NONCE_INVALID above
          try {
            const claims = await verifyIdToken(cfg, b.idToken, nonce);
            const user = registerOidc(store, {
              region: String(b.region) as Region, email: claims.email ?? "",
              displayName: claims.name ?? claims.email ?? provider, birthYear: (b.birthYear as number) ?? null,
              provider, sub: claims.sub,
              ...(claims.emailVerified ? { emailVerified: true } : {}),
              ...(b.linkPassword ? { linkPassword: String(b.linkPassword) } : {}),
            });
            const { token } = issueSession(store, user, String(b.region) as Region, schools);
            return json(res, 200, { token, user: publicUser(user, true) });
          } catch (e) {
            const code = (e as Error).message;
            if (code === "BAD_ISSUER" || code === "BAD_AUDIENCE" || code === "TOKEN_EXPIRED" || code === "TOKEN_NOT_YET_VALID" || code === "BAD_NONCE" || code === "INVALID_TOKEN" || code === "LINK_DENIED")
              return json(res, 401, { error: code });
            throw e;
          }
        }
        // dev stub: synthetic claims, gated — never enabled implicitly
        if (process.env.OIDC_STUB !== "1") return json(res, 501, { error: "OIDC_NOT_IMPLEMENTED" });
        if (provider !== "google" && provider !== "apple") return json(res, 400, { error: "BAD_PROVIDER" });
        const user = registerOidc(store, {
          region: String(b.region) as Region, email: String(b.email ?? ""),
          displayName: String(b.displayName ?? ""), birthYear: (b.birthYear as number) ?? null,
          provider, sub: String(b.sub ?? ""),
        });
        const { token } = issueSession(store, user, String(b.region) as Region, schools);
        return json(res, 200, { token, user: publicUser(user, true) });
      }
      if (req.method === "POST" && path === "/me/agent-tokens") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!store.rolesOf(user.id).some((r) => r.kind === "teacher" || r.kind === "school_admin" || r.kind === "platform_admin"))
          return json(res, 403, { error: "NOT_TEACHER" });
        const allowed = new Set(["course:write", "package:write"]);
        const requested = Array.isArray(b.scopes) ? [...new Set((b.scopes as unknown[]).map(String))] : ["course:write", "package:write"];
        if (!requested.length || requested.some((s) => !allowed.has(s))) return json(res, 400, { error: "BAD_SCOPE" });
        const { token } = issueSession(store, user, user.regionCode, schools, requested);
        audit.add({ actorId: user.id, action: "auth.agent_token", targetType: "user", targetId: user.id, meta: { scopes: requested } });
        return json(res, 201, { token, scopes: requested });
      }
      if (req.method === "POST" && /^\/courses\/[^/]+\/lessons\/[^/]+\/sidecar$/.test(path)) {
        const user = authed(req);
        const [, , courseId, , lessonId] = path.split("/");
        const c = courses.courseById(courseId ?? "");
        const lesson = c?.lessons.find((l) => l.id === lessonId);
        if (!user || !c || !lesson || c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const chapters = Array.isArray(b.chapters) ? b.chapters.filter((ch) => ch && typeof ch === "object").map((ch) => {
          const row = ch as { title?: unknown; atSec?: unknown };
          return { title: String(row.title ?? "").slice(0, 120), atSec: Math.max(0, Number(row.atSec) || 0) };
        }) : undefined;
        const captions = Array.isArray(b.captions) ? cleanCaptions(b.captions) : undefined;
        const quiz = b.quiz && typeof b.quiz === "object" ? b.quiz as StoredPackage["quiz"] : undefined;
        const prev = packages.forLesson(lesson.id);
        const row: StoredPackage = {
          id: prev?.id ?? uuid(),
          courseId: c.id,
          lessonId: lesson.id,
          packageUri: prev?.packageUri ?? lesson.packageUri,
          manifest: { ...(prev?.manifest ?? {}), ...(chapters ? { chapters } : {}), ...(quiz ? { quiz } : {}), ...(captions ? { captions } : {}) },
          keyId: prev?.keyId ?? "owner-sidecar",
          signature: prev?.signature ?? "owner",
          uploadedBy: user.id,
          uploadedAt: Date.now(),
          ...(chapters ? { chapters } : prev?.chapters ? { chapters: prev.chapters } : {}),
          ...(quiz ? { quiz } : prev?.quiz ? { quiz: prev.quiz } : {}),
          ...(captions ? { captions } : prev?.captions ? { captions: prev.captions } : {}),
          ...(prev?.screens ? { screens: prev.screens } : {}),
          ...(prev?.moments ? { moments: prev.moments } : {}),
        };
        packages.put(row);
        audit.add({ actorId: user.id, action: "packages.sidecar", targetType: "lesson", targetId: lesson.id, meta: { chapters: chapters?.length ?? 0 } });
        return json(res, 200, { ok: true, chapters: row.chapters ?? [], captions: row.captions ?? [], hasQuiz: !!row.quiz });
      }
      if (req.method === "GET" && path === "/knowledge") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!store.rolesOf(user.id).some((r) => r.kind === "teacher")) return json(res, 403, { error: "NOT_TEACHER" });
        const library = knowledge.current();
        return library ? json(res, 200, { library }) : json(res, 404, { error: "KNOWLEDGE_NOT_IMPORTED" });
      }
      if (req.method === "GET" && path === "/me") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const staff = store.rolesOf(user.id).some((r) => ["teacher", "teacher_pending", "school_admin", "platform_admin", "parent"].includes(r.kind));
        if (!staff) materializeKnowledgeCards(knowledge, collection, user.id);
        // school-roster learners have no birth date, only the class age band: the app uses it to pick the art style
        const ageBand = schools.schoolStudentByUserId(user.id)?.ageBand ?? null;
        return json(res, 200, { user: { ...publicUser(user, true), ageBand }, roles: store.rolesOf(user.id) });
      }
      // ---- IN-1 board list (public for authed users) ----
      if (req.method === "GET" && path === "/boards")
        return json(res, 200, { boards: BOARDS.map((id) => ({ id, label: boardLabel(id) })) });
      // ---- C-2 catalog / course / enrollment ----
      if (req.method === "GET" && path === "/courses") {
        // R-5: repeatable ?tag=k:v course filters + ?lessonTag=k:v lesson filter
        const tags = u.searchParams.getAll("tag")
          .filter((x) => x.includes(":"))
          .map((x) => { const [k, v] = x.split(":"); return { k: k!, v: v! }; });
        // IN-1: ?board=CBSE is the named form of tag=board:CBSE
        const boardQ = u.searchParams.get("board");
        if (boardQ !== null) {
          if (!isBoard(boardQ)) return json(res, 400, { error: "BAD_BOARD" });
          tags.push({ k: "board", v: boardQ });
        }
        const lt = u.searchParams.get("lessonTag");
        const [lk, lv] = lt?.includes(":") ? lt.split(":") : [null, null];
        return json(res, 200, {
          courses: courses.catalog({
            region: (u.searchParams.get("region") as Region) ?? undefined,
            ...(tags.length ? { tags } : {}),
            ...(lk && lv ? { lessonTag: { k: lk, v: lv } } : {}),
          }),
        });
      }
      if (req.method === "GET" && /^\/courses\/[^/]+$/.test(path)) {
        const user = authed(req);
        const c = courses.courseById(path.split("/")[2] ?? "");
        if (!c || (c.status !== "published" && c.ownerUserId !== user?.id))
          return json(res, 404, { error: "NOT_FOUND" });
        // IN-1: a student's path shows only their program's lessons; the
        // course owner and users with no program see the whole path.
        // DEBT (muse #105): sections that end up holding only foreign-board
        // lessons would still leak the other program's structure — drop them.
        const program = c.ownerUserId === user?.id ? null : (user ? schools.schoolStudentByUserId(user.id)?.program : null);
        return json(res, 200, { course: { ...c, lessons: programPath(c.lessons, program), sections: programSections(c.sections, c.lessons, program) }, freshness: freshnessState(c) });
      }
      if (req.method === "POST" && path === "/courses") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!store.rolesOf(user.id).some((r) => r.kind === "teacher"))
          return json(res, 403, { error: "NOT_TEACHER" });
        try {
          const c = createCourse(courses, user.id, {
            title: String(b.title ?? ""), description: String(b.description ?? ""),
            ...(b.locale !== undefined ? { locale: String(b.locale) } : {}), curriculumTags: b.curriculumTags as never,
            region: (b.region as Region) ?? user.regionCode,
          });
          return json(res, 201, { course: c });
        } catch (e) {
          const code = (e as Error).message;
          if (code === "BAD_TITLE") return json(res, 400, { error: code, field: "title" });
          throw e;
        }
      }
      // Studio sends one lesson into a course that already has lessons: append, never replace.
      if (req.method === "POST" && /^\/courses\/[^/]+\/lessons$/.test(path)) {
        const user = authed(req);
        const c = courses.courseById(path.split("/")[2] ?? "");
        if (!user || !c || c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        try {
          const lesson = addLesson(courses, c, { title: String(b.title ?? ""), durationSec: Number(b.durationSec), packageUri: String(b.packageUri ?? ""), ...(typeof b.summary === "string" ? { summary: b.summary } : {}) });
          audit.add({ actorId: user.id, action: "courses.lesson.add", targetType: "course", targetId: c.id, meta: { lessonId: lesson.id } });
          return json(res, 201, { lesson, course: c });
        } catch (e) {
          const code = (e as Error).message;
          if (code === "BAD_TITLE" || code === "BAD_DURATION" || code === "BAD_PACKAGE_URI") return json(res, 400, { error: code });
          throw e;
        }
      }
      if (req.method === "POST" && path.endsWith("/publish") && path.startsWith("/courses/")) {
        const user = authed(req);
        const c = courses.courseById(path.split("/")[2] ?? "");
        if (!user || !c || c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        if (!Array.isArray(b.lessons)) return json(res, 400, { error: "BAD_LESSONS" });
        try {
          const pub = publishCourse(courses, c, b.lessons as never);
          audit.add({ actorId: user.id, action: "courses.publish", targetType: "course", targetId: c.id, meta: { lessons: pub.lessons.length } });
          return json(res, 200, { course: pub });
        } catch (e) {
          const err = e as Error & { details?: unknown };
          if (err.message === "COURSE_EMPTY" || err.message === "BAD_LESSON")
            return json(res, 400, { error: err.message, ...(err.details ? { details: err.details } : {}) });
          throw e;
        }
      }
      if ((req.method === "PUT" || req.method === "PATCH") && /^\/courses\/[^/]+\/lessons\/[^/]+$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const [, , courseId, , lessonId] = path.split("/");
        const c = courses.courseById(decodeURIComponent(courseId ?? ""));
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        try {
          const lesson = updateLesson(courses, c, decodeURIComponent(lessonId ?? ""), {
            ...(b.title !== undefined ? { title: String(b.title) } : {}),
            ...(b.packageUri !== undefined ? { packageUri: String(b.packageUri) } : {}),
            ...(b.durationSec !== undefined ? { durationSec: Number(b.durationSec) } : {}),
            ...(b.summary !== undefined ? { summary: b.summary === null ? null : String(b.summary) } : {}),
            ...(b.gateTask !== undefined ? { gateTask: b.gateTask === null ? null : String(b.gateTask) } : {}),
            ...(b.criteria !== undefined ? { criteria: b.criteria as string[] | string | null } : {}),
          });
          return json(res, 200, { lesson });
        } catch (e) {
          const code = (e as Error).message;
          return json(res, code === "NO_LESSON" ? 404 : 400, { error: code });
        }
      }
      // ---- SP learning spaces (ADR-SP) ----
      if (req.method === "POST" && path.endsWith("/spaces") && path.startsWith("/courses/")) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        try {
          const s = createSpace(courses, path.split("/")[2]!, user.id, String(b.kind ?? "text") as SpaceKind, String(b.title ?? ""), b.lessonId ? String(b.lessonId) : undefined);
          spaces.putSpace(s);
          return json(res, 201, { space: s });
        } catch (e) {
          const code = (e as Error).message;
          return json(res, code === "NOT_FOUND" ? 404 : code === "NOT_OWNER" ? 403 : 400, { error: code });
        }
      }
      if (req.method === "GET" && path.endsWith("/spaces") && path.startsWith("/courses/")) {
        const user = authed(req);
        const c = courses.courseById(path.split("/")[2]!);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!c || (c.status !== "published" && c.ownerUserId !== user.id)) return json(res, 404, { error: "NOT_FOUND" });
        const member = c.ownerUserId === user.id || courses.enrollmentsOf(user.id).some((e) => e.courseId === c.id);
        if (!member) return json(res, 403, { error: "FORBIDDEN" });
        return json(res, 200, { spaces: spaces.spacesOfCourse(c.id) });
      }
      if (req.method === "GET" && /^\/spaces\/[^/]+$/.test(path)) {
        const user = authed(req), s = spaces.spaceById(path.split("/")[2]!);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!s) return json(res, 404, { error: "NOT_FOUND" });
        const c = courses.courseById(s.courseId);
        const member = c && (c.ownerUserId === user.id || courses.enrollmentsOf(user.id).some((e) => e.courseId === c.id));
        if (!member) return json(res, 403, { error: "FORBIDDEN" });
        return json(res, 200, { space: s });
      }
      if (req.method === "PUT" && /^\/spaces\/[^/]+$/.test(path)) {
        const user = authed(req), s = spaces.spaceById(path.split("/")[2]!);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!s) return json(res, 404, { error: "NOT_FOUND" });
        if (s.createdBy !== user.id) return json(res, 403, { error: "NOT_OWNER" });
        const next = { ...s, title: String(b.title ?? s.title), config: (b.config ?? s.config) as Record<string, unknown> };
        spaces.putSpace(next);
        return json(res, 200, { space: next });
      }
      // session get-or-create: only the session's own user may open it
      if (req.method === "GET" && /^\/spaces\/[^/]+\/session$/.test(path)) {
        const user = authed(req), s = spaces.spaceById(path.split("/")[2]!);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!s) return json(res, 404, { error: "NOT_FOUND" });
        const c = courses.courseById(s.courseId);
        const member = c && (c.ownerUserId === user.id || courses.enrollmentsOf(user.id).some((e) => e.courseId === c.id));
        if (!member) return json(res, 403, { error: "FORBIDDEN" });
        return json(res, 200, { session: spaces.sessionFor(s.id, user.id) });
      }
      if (req.method === "PUT" && /^\/spaces\/[^/]+\/session$/.test(path)) {
        const user = authed(req), s = spaces.spaceById(path.split("/")[2]!);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!s) return json(res, 404, { error: "NOT_FOUND" });
        // REV-77#10: session writes need course membership too — GET checked
        // it but PUT didn't, so any authed stranger could mint+write a session.
        const c = courses.courseById(s.courseId);
        const member = c && (c.ownerUserId === user.id || courses.enrollmentsOf(user.id).some((e) => e.courseId === c.id));
        if (!member) return json(res, 403, { error: "FORBIDDEN" });
        const sess = spaces.sessionFor(s.id, user.id);
        if (sess.userId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const next = { ...sess, state: (b.state ?? {}) as Record<string, unknown>, updatedAt: Date.now() };
        spaces.putSession(next);
        return json(res, 200, { session: next });
      }
      // SP-4 AI space: adult self-consent (реш. 246 — everyone here is 18+)
      if (req.method === "POST" && /^\/spaces\/[^/]+\/ai\/consent$/.test(path)) {
        const user = authed(req), s = spaces.spaceById(path.split("/")[2]!);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!s) return json(res, 404, { error: "NOT_FOUND" });
        const courseOfSpace = courses.courseById(s.courseId);
        const spaceMember = courseOfSpace && (courseOfSpace.ownerUserId === user.id || courses.enrollmentsOf(user.id).some((e) => e.courseId === courseOfSpace.id));
        if (!spaceMember) return json(res, 403, { error: "FORBIDDEN" });
        try { selfConsent(store, user); audit.add({ actorId: user.id, action: "space.ai_consent", targetType: "space", targetId: s.id, meta: { courseId: s.courseId } }); return json(res, 200, { ok: true }); }
        catch { return json(res, 403, { error: "ACCOUNT_DISABLED" }); }
      }
      // SP-4 AI space: prompt call gated by ai_usage consent + class budget
      if (req.method === "POST" && /^\/spaces\/[^/]+\/ai\/call$/.test(path)) {
        const user = authed(req), s = spaces.spaceById(path.split("/")[2]!);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!s) return json(res, 404, { error: "NOT_FOUND" });
        const c = courses.courseById(s.courseId);
        const member = c && (c.ownerUserId === user.id || courses.enrollmentsOf(user.id).some((e) => e.courseId === c.id));
        if (!member) return json(res, 403, { error: "FORBIDDEN" });
        const consentOk = store.activeConsents(user.id, "ai_usage").length > 0;
        try {
          const r = await aiSpaceCallAsync(s, aiCalls, user.id, consentOk, String(b.prompt ?? ""));
          audit.add({ actorId: user.id, action: "ai.call", targetType: "space", targetId: s.id, meta: { courseId: s.courseId } });
          return json(res, 200, r);
        } catch (e) {
          const code = (e as Error).message;
          return json(res, code === "AI_BUDGET_EXHAUSTED" ? 429 : code === "BAD_KIND" ? 400 : 403, { error: code });
        }
      }
      // teacher sees aggregate spend only — prompts stay private (ADR-SP D4)
      if (req.method === "GET" && /^\/courses\/[^/]+\/ai-usage$/.test(path)) {
        const user = authed(req), c = courses.courseById(path.split("/")[2]!);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const rows = aiCalls.callsOf(c.id);
        return json(res, 200, { calls: rows.length, acuSpent: aiCalls.spentOn(c.id) });
      }
      // SP-1 text space: script-doctor + mentor (pure functions, no external calls)
      if (req.method === "POST" && /^\/spaces\/[^/]+\/(doctor|mentor)$/.test(path)) {
        const user = authed(req), s = spaces.spaceById(path.split("/")[2]!);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!s) return json(res, 404, { error: "NOT_FOUND" });
        if (s.kind !== "text") return json(res, 400, { error: "BAD_KIND" });
        const c = courses.courseById(s.courseId);
        const member = c && (c.ownerUserId === user.id || courses.enrollmentsOf(user.id).some((e) => e.courseId === c.id));
        if (!member) return json(res, 403, { error: "FORBIDDEN" });
        const text = String(b.text ?? "");
        return json(res, 200, path.endsWith("/doctor") ? { findings: scriptDoctor(text) } : { hints: mentorHints(text) });
      }
      if (req.method === "POST" && path.endsWith("/enroll") && path.startsWith("/courses/")) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (user.status !== "active") return json(res, 403, { error: "NOT_ACTIVE" });
        const e = enroll(courses, user.id, path.split("/")[2] ?? "", user.regionCode);
        return json(res, 201, { enrollment: e });
      }
      if (req.method === "GET" && path === "/enrollments") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        return json(res, 200, { enrollments: courses.enrollmentsOf(user.id) });
      }
      // ---- C-3 progress + dashboard ----
      if (req.method === "POST" && path === "/progress") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const course = courses.courseById(String(b.courseId ?? ""));
        if (!course) return json(res, 404, { error: "NOT_FOUND" });
        const lessonId = String(b.lessonId ?? "");
        const lesson = course.lessons.find((l) => l.id === lessonId);
        if (!lesson) return json(res, 404, { error: "LESSON_NOT_FOUND" });
        const en = courses.enrollmentOf(user.id, course.id);
        if (!en || en.status === "dropped") return json(res, 403, { error: "NOT_ENROLLED" });
        if (isLessonLocked(gates, course, lessonId, user.id)) return json(res, 403, { error: "LESSON_LOCKED" });
        // V-6 / SEC: the client reports watching only. "passed" comes from the
        // server-scored quiz — a client may claim it only for a lesson without a
        // quiz; "skipped" is set by the prologue on the server; quizScore is never
        // taken from the client.
        const state = String(b.state ?? "");
        const pk = packages.forLesson(lessonId);
        if (!["started", "watched", "passed"].includes(state) || (state === "passed" && pk?.quiz?.questions?.length))
          return json(res, 400, { error: "BAD_STATE" });
        const ms = pk?.moments ?? [];
        const done = momentsDone(user.id, lessonId);
        const limit = seekLimitSec(ms, done, lesson.durationSec);
        if (state !== "started" && ms.some((m) => !done.has(m.id))) return json(res, 409, { error: "MOMENTS_PENDING", seekLimitSec: limit });
        const cur = progress.get(user.id, lessonId);
        const pos = Math.max(0, Math.min(Number(b.positionSec) || 0, limit)); // seeking never jumps past a pending moment
        const keep = cur && (cur.state === "passed" || cur.state === "skipped") ? cur.state : undefined; // never downgrade
        const p = recordProgress(progress, {
          userId: user.id, courseId: course.id, lessonId, state: (keep ?? state) as never, positionSec: pos,
          courseLessonCount: course.lessons.length,
        });
        const xp = state !== "started" && (!cur || cur.state === "started") ? XP.lesson_watched : 0;
        if (xp) { earn(user.id, "lesson_watched"); bumpQuests(user.id, "watch_3_lessons"); }
        // a finished lesson always gives its knowledge card — at once, not only when a battle is opened
        if (p.state === "watched" || p.state === "passed") dropKnowledgeCard(collection, user.id, course.id, lesson.id, { id: lesson.id, title: lesson.title });
        return json(res, 200, { progress: p, seekLimitSec: limit, xp });
      }
      if (req.method === "GET" && path === "/dashboard") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        return json(res, 200, dashboard(progress, courses.enrollmentsOf(user.id),
          (id) => { const c = courses.courseById(id); return c ? { title: c.title, lessonCount: c.lessons.length } : undefined; },
          user.id));
      }
      // ---- R-3 learner report (self only, реш. 246) ----
      if (req.method === "GET" && /^\/learners\/[^/]+\/report$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const childId = path.split("/")[2]!;
        try {
          return json(res, 200, learnerReport(store, courses, progress, user.id, childId));
        } catch (e) {
          const code = (e as Error).message;
          return json(res, code === "NOT_FOUND" ? 404 : 403, { error: code });
        }
      }
      // ---- R-3 course certificate (Ed25519-signed) + public verify ----
      if (req.method === "POST" && /^\/courses\/[^/]+\/certificate$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const course = courses.courseById(path.split("/")[2]!);
        if (!course) return json(res, 404, { error: "NOT_FOUND" });
        if (!courses.enrollmentsOf(user.id).some((e) => e.courseId === course.id))
          return json(res, 403, { error: "NOT_ENROLLED" });
        if (!courseComplete(course, progress, user.id))
          return json(res, 409, { error: "COURSE_INCOMPLETE" });
        return json(res, 201, { certificate: issueCertificate(certs, course, user, progress) });
      }
      if (req.method === "GET" && /^\/certificates\/[^/]+\/verify$/.test(path)) {
        const cert = certs.byId(path.split("/")[2]!);
        if (!cert) return json(res, 404, { error: "NOT_FOUND" });
        // keyring lookup by the certificate's own keyId: rotation keeps old certificates valid
        const key = trustedKeyById(cert.keyId);
        return json(res, 200, {
          certificate: cert,
          keyId: cert.keyId,
          valid: verifyCertificateTrusted(cert),
          publicKey: key?.publicKey ?? null,
          keyStatus: key?.status ?? "unknown",
        });
      }
      if (req.method === "GET" && /^\/certificates\/[^/]+$/.test(path)) {
        const cert = certs.byId(path.split("/")[2]!);
        if (!cert) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, { certificate: cert, keyId: cert.keyId });
      }
      // ---- R-5 course tag editing (owner) ----
      if (req.method === "PUT" && /^\/courses\/[^/]+\/tags$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        try {
          const tags = (b.tags as Record<string, string>) ?? {};
          // ownership/outcome first (404/403 win over 400 — r5 contract), then
          // IN-1 value checks: a declared board must be real; grade is 1..12.
          const c0 = courses.courseById(path.split("/")[2]!);
          if (!c0) throw new Error("NOT_FOUND");
          if (c0.ownerUserId !== user.id) throw new Error("NOT_OWNER");
          if (tags.board !== undefined && !isBoard(tags.board)) return json(res, 400, { error: "BAD_BOARD" });
          if (tags.grade !== undefined && !/^(?:[1-9]|1[0-2])$/.test(tags.grade)) return json(res, 400, { error: "BAD_GRADE" });
          const c = setCurriculumTags(courses, c0.id, user.id, tags);
          return json(res, 200, { curriculumTags: c.curriculumTags });
        } catch (e) {
          const code = (e as Error).message;
          return json(res, code === "NOT_FOUND" ? 404 : code === "NOT_OWNER" ? 403 : 400, { error: code });
        }
      }
      // ---- IN-10 everyday-India course contexts: Studio whitelist ----
      if (req.method === "GET" && path === "/contexts") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        return json(res, 200, { contexts: COURSE_CONTEXTS });
      }
      if (req.method === "POST" && /^\/courses\/from-context$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!store.rolesOf(user.id).some((r) => r.kind === "teacher"))
          return json(res, 403, { error: "NOT_TEACHER" });
        const ctx = contextById(String(b.contextId ?? ""));
        if (!ctx) return json(res, 400, { error: "BAD_CONTEXT" });
        const banned = checkContext(ctx); // belt-and-braces: template itself passes the IN-4 scan
        if (banned) return json(res, 400, { error: "BANNED_STORY", term: banned.split(":")[1] });
        const c = createCourse(courses, user.id, {
          title: String(b.title ?? "") || ctx.name,
          description: String(b.description ?? "") || `${ctx.blurb} Template: ${ctx.id}`,
          curriculumTags: { context: ctx.id, ...(b.curriculumTags as Record<string, string> | undefined) },
          region: (b.region as Region) ?? user.regionCode,
        });
        const pub = publishCourse(courses, c, ctx.lessons.map((l) => ({
          title: l.title, durationSec: l.durationSec, packageUri: `context://${ctx.id}/${l.title.toLowerCase().replace(/\s+/g, "-")}`,
        })));
        audit.add({ actorId: user.id, action: "courses.from-context", targetType: "course", targetId: pub.id, meta: { contextId: ctx.id, lessons: pub.lessons.length } });
        return json(res, 201, { course: pub, context: ctx });
      }
      // ---- IN-4 story worlds: public template list + owner picker ----
      if (req.method === "GET" && path === "/storyworlds") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        return json(res, 200, { worlds: STORYWORLDS });
      }
      if (req.method === "PUT" && /^\/courses\/[^/]+\/story$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        try {
          const c = setStoryWorld(courses, path.split("/")[2]!, user.id, (b.worldId ?? null) as string | null, b.storyBlurb as string | undefined);
          return json(res, 200, { story: { worldId: c.storyWorld ?? null, blurb: c.storyBlurb ?? null } });
        } catch (e) {
          const code = (e as Error).message;
          const banned = code.startsWith("BANNED_STORY");
          return json(res, code === "NOT_FOUND" ? 404 : code === "NOT_OWNER" ? 403 : 400,
            { error: banned ? "BANNED_STORY" : code, ...(banned ? { term: code.split(":")[1] } : {}) });
        }
      }
      // ---- Shared battle-card catalog: one definition, many scenario adapters ----
      if (path === "/battle-cards" || path.startsWith("/battle-cards/")) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const roles = store.rolesOf(user.id);
        const isPlatform = roles.some((r) => r.kind === "platform_admin");
        const isStaff = isPlatform || roles.some((r) => r.kind === "teacher" || r.kind === "school_admin");
        const ownsCourse = (courseId: string | null) => courseId === null || courses.courseById(courseId)?.ownerUserId === user.id;
        const canRead = (card: BattleCardTemplate) => card.scope === "global" || isPlatform || courses.courseById(card.courseId ?? "")?.ownerUserId === user.id;
        const canEdit = (card: BattleCardTemplate) => isStaff && ownsCourse(card.courseId) && (isPlatform || card.createdByUserId === user.id);
        const redactSolutions = (card: BattleCardTemplate): BattleCardTemplate => ({
          ...card,
          grades: card.grades.map((grade) => {
            if (!grade.question) return grade;
            const { correctIndex: _correctIndex, answer: _answer, ...question } = grade.question;
            void _correctIndex; void _answer;
            return { ...grade, question };
          }),
        });

        if (req.method === "GET" && path === "/battle-cards") {
          const courseId = u.searchParams.get("courseId");
          if (courseId && !isPlatform && courses.courseById(courseId)?.ownerUserId !== user.id)
            return json(res, 403, { error: "NOT_OWNER" });
          const visible = battleCards.all().filter((card) => canRead(card) && (!courseId || card.courseId === courseId));
          return json(res, 200, { cards: isStaff ? visible : visible.map(redactSolutions) });
        }
        if (req.method === "POST" && path === "/battle-cards") {
          if (!isStaff) return json(res, 403, { error: "NOT_STAFF" });
          const checked = validateBattleCard(b);
          if ("error" in checked) return json(res, 400, { error: checked.error });
          if (!ownsCourse(checked.value.courseId)) return json(res, 403, { error: "NOT_OWNER" });
          const now = Date.now();
          const card: BattleCardTemplate = { ...checked.value, archived: false, id: uuid(), createdByUserId: user.id, createdAt: now, updatedAt: now, version: 1 };
          battleCards.put(card);
          audit.add({ actorId: user.id, action: "battle-card.create", targetType: "battle_card", targetId: card.id, meta: { scope: card.scope, courseId: card.courseId, scenarios: card.scenarios } });
          return json(res, 201, { card });
        }
        const match = path.match(/^\/battle-cards\/([^/]+)$/);
        const existing = match ? battleCards.byId(match[1]!) : undefined;
        if (match && !existing) return json(res, 404, { error: "NOT_FOUND" });
        if (existing && (req.method === "PUT" || req.method === "DELETE")) {
          if (!canEdit(existing)) return json(res, 403, { error: "NOT_OWNER" });
          if (req.method === "DELETE") {
            const card = { ...existing, archived: true, updatedAt: Date.now(), version: existing.version + 1 };
            battleCards.put(card);
            audit.add({ actorId: user.id, action: "battle-card.archive", targetType: "battle_card", targetId: card.id, meta: { version: card.version } });
            return json(res, 200, { card });
          }
          const checked = validateBattleCard(b);
          if ("error" in checked) return json(res, 400, { error: checked.error });
          if (checked.value.scope !== existing.scope || checked.value.courseId !== existing.courseId)
            return json(res, 400, { error: "IMMUTABLE_SCOPE" });
          const card: BattleCardTemplate = { ...existing, ...checked.value, archived: existing.archived, updatedAt: Date.now(), version: existing.version + 1 };
          battleCards.put(card);
          audit.add({ actorId: user.id, action: "battle-card.update", targetType: "battle_card", targetId: card.id, meta: { version: card.version, grades: card.grades.length } });
          return json(res, 200, { card });
        }
        return json(res, 404, { error: "NOT_FOUND" });
      }
      // ---- IN-13 bestiary (LORE.md): Studio creature cards + exam-frame bindings ----
      if (req.method === "GET" && (path === "/bestiary/creatures" || path === "/bestiary/ue-pilot")) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        return json(res, 200, path === "/bestiary/ue-pilot" ? { pilot: UE_PILOT } : { creatures: BESTIARY_CREATURES });
      }
      {
        const bm = path.match(/^\/courses\/([^/]+)\/bestiary(?:\/([^/]+)\/bind)?$/);
        if (bm) {
          const user = authed(req);
          if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
          const c = courses.courseById(bm[1]!);
          if (!c || (c.ownerUserId !== user.id && !store.rolesOf(user.id).some((r) => r.kind === "platform_admin")))
            return json(res, c ? 403 : 404, { error: c ? "NOT_OWNER" : "NOT_FOUND" });
          if (req.method === "GET" && !bm[2])
            return json(res, 200, { cards: bestiary.cardsOf(c.id), bindings: bestiary.bindingsInCourse(c.id) });
          if (req.method === "POST" && !bm[2]) {
            // named whitelist card OR original generator (LORE rule 4)
            const level = Math.floor(Number(b.level));
            if (!Number.isFinite(level) || level < 1 || level > 10) return json(res, 400, { error: "BAD_LEVEL" });
            let card: Omit<CreatureCard, "id" | "courseId" | "createdByUserId" | "createdAt" | "imageNote" | "kind">;
            if (b.creatureId) {
              const def = BESTIARY_CREATURES.find((d) => d.id === String(b.creatureId));
              if (!def) return json(res, 400, { error: "BAD_CREATURE" });
              card = { creatureId: def.id, name: def.name, source: def.source, mechanics: def.mechanics, attack: String(b.attack ?? ""), level, ...(b.specialization ? { specialization: String(b.specialization) } : {}) };
            } else if (b.parts) {
              const parts = b.parts as { body?: unknown; head?: unknown; tail?: unknown };
              const g = generateCreature({ body: String(parts.body ?? ""), head: String(parts.head ?? ""), tail: String(parts.tail ?? ""), attack: String(b.attack ?? "") });
              card = { ...g, source: "original", level, ...(b.specialization ? { specialization: String(b.specialization) } : {}) };
            } else return json(res, 400, { error: "BAD_CREATURE" });
            const banned = checkCard(card, bannedStoryText); // LORE «не берём» + banned-story scan
            if (banned) return json(res, 400, { error: banned });
            const full: CreatureCard = { ...card, id: uuid(), courseId: c.id, kind: card.creatureId ? "named" : "original", imageNote: "ai-picture", createdByUserId: user.id, createdAt: Date.now() };
            bestiary.putCard(full);
            audit.add({ actorId: user.id, action: "bestiary.card", targetType: "course", targetId: c.id, meta: { card: full.id, kind: full.kind } });
            return json(res, 201, { card: full });
          }
          if (req.method === "POST" && bm[2]) {
            const card = bestiary.cardById(bm[2]);
            if (!card || card.courseId !== c.id) return json(res, 404, { error: "NOT_FOUND" });
            const targetType = String(b.targetType ?? "") as CreatureBinding["targetType"];
            if (!["exam", "quiz", "final", "dungeon"].includes(targetType)) return json(res, 400, { error: "BAD_TARGET" });
            const err = canBind(bestiary, card, targetType, String(b.targetId ?? ""));
            if (err) return json(res, 400, { error: err }); // LORE distribution rules
            const binding: CreatureBinding = { id: uuid(), cardId: card.id, targetType, targetId: String(b.targetId), createdAt: Date.now() };
            bestiary.putBinding(binding);
            audit.add({ actorId: user.id, action: "bestiary.bind", targetType: "course", targetId: c.id, meta: { card: card.id, targetType } });
            return json(res, 201, { binding });
          }
          return json(res, 405, { error: "METHOD" });
        }
      }
      // ---- R-4 presenter presets: public list + owner picker ----
      if (req.method === "GET" && path === "/presenter-presets") {
        return json(res, 200, { presets: PRESENTER_PRESETS });
      }
      if (req.method === "PUT" && /^\/courses\/[^/]+\/presenter$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        try {
          const c = setPresenterPreset(courses, path.split("/")[2]!, user.id, String(b.presetId ?? ""));
          return json(res, 200, { presenterPreset: c.presenterPreset });
        } catch (e) {
          const code = (e as Error).message;
          return json(res, code === "NOT_FOUND" ? 404 : code === "NOT_OWNER" ? 403 : 400, { error: code });
        }
      }
      // ---- C-4 teacher dashboard + signed packages ----
      if (req.method === "GET" && path === "/teacher/dashboard") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!store.rolesOf(user.id).some((r) => r.kind === "teacher")) return json(res, 403, { error: "NOT_TEACHER" });
        return json(res, 200, teacherDashboard(courses, user.id));
      }
      if (req.method === "POST" && path.endsWith("/packages") && path.startsWith("/courses/")) {
        const user = authed(req);
        const courseId = path.split("/")[2] ?? "";
        const c = courses.courseById(courseId);
        if (!user || !c || c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const pkg = { packageUri: String(b.packageUri ?? ""), manifest: (b.manifest ?? {}) as Record<string, unknown>, keyId: String(b.keyId ?? ""), signature: String(b.signature ?? "") };
        const authorKeys: Record<string, string> = {};
        for (const k of skills.keys()) if (k.userId === user.id && k.status === "active") authorKeys[k.keyId] = k.publicKey;
        if (!verifyPackage(pkg, packageKeys, authorKeys)) return json(res, 400, { error: "BAD_SIGNATURE" });
        // hoist player-facing descriptors out of the signed manifest — without this
        // the player's chapters/quiz stay nested in `manifest` and never surface
        const lessonIdUp = String(b.lessonId ?? "");
        // V-6: in-video moments — malformed ⇒ reject, too dense ⇒ accept with a warning for Studio
        const mv = validateMoments(pkg.manifest.moments, c.lessons.find((l) => l.id === lessonIdUp)?.durationSec ?? 0);
        if (mv.errors.length) return json(res, 400, { error: "BAD_MOMENTS", details: mv.errors });
        const row = { id: uuid(), courseId, lessonId: lessonIdUp, uploadedBy: user.id, uploadedAt: Date.now(), ...pkg,
          ...(pkg.manifest.chapters ? { chapters: pkg.manifest.chapters as StoredPackage["chapters"] & {} } : {}),
          ...(pkg.manifest.quiz ? { quiz: pkg.manifest.quiz as StoredPackage["quiz"] & {} } : {}),
          // captions travel inside the signed manifest: no later call has to rewrite a signed package to add them
          ...(cleanCaptions(pkg.manifest.captions).length ? { captions: cleanCaptions(pkg.manifest.captions) } : {}),
          ...(cleanScreens(pkg.manifest.screens).length ? { screens: cleanScreens(pkg.manifest.screens) } : {}),
          ...(mv.moments.length ? { moments: mv.moments } : {}) };
        audit.add({ actorId: user.id, action: "packages.upload", targetType: "package", targetId: row.id, meta: { courseId, keyId: pkg.keyId } });
        packages.put(row);
        return json(res, 201, { package: row, warnings: mv.warnings });
      }
      if (req.method === "GET" && /^\/courses\/[^/]+\/videos$/.test(path)) {
        const user = authed(req);
        const c = courses.courseById(path.split("/")[2] ?? "");
        if (!user || !c || c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        return json(res, 200, {
          videos: c.lessons.flatMap((l) => {
            const v = packages.media.get(l.id);
            return v
              ? [{
                  lessonId: l.id,
                  hasVideo: true,
                  bytes: v.bytes,
                  mime: v.mime,
                  uploadedAt: v.uploadedAt,
                  ...(v.externalUrl ? { externalUrl: v.externalUrl } : {}),
                  ...(v.videoKind ? { videoKind: v.videoKind } : {}),
                  ...(v.embedUrl ? { embedUrl: v.embedUrl } : {}),
                  ...(v.vrmAvatar ? { vrmAvatar: v.vrmAvatar } : {}),
                  ...(v.vrmSummary ? { vrmSummary: v.vrmSummary } : {}),
                }]
              : [];
          }),
        });
      }
      if (req.method === "GET" && path.endsWith("/packages") && path.startsWith("/courses/")) {
        const user = authed(req);
        const c = courses.courseById(path.split("/")[2] ?? "");
        if (!user || !c || (c.ownerUserId !== user.id && c.status !== "published")) return json(res, 403, { error: "FORBIDDEN" });
        const rows = packages.forCourse(c.id);
        return json(res, 200, { packages: c.ownerUserId === user.id ? rows : rows.map(publicPackage) });
      }
      // ---- C-5 player ----
      if (req.method === "GET" && /\/courses\/[^/]+\/lessons\/[^/]+\/play$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const [, , courseId, , lessonId] = path.split("/");
        const c = courses.courseById(courseId ?? "");
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (isLessonLocked(gates, c, lessonId ?? "", user.id)) return json(res, 403, { error: "LESSON_LOCKED" });
        const m = playManifest(courses, c, lessonId ?? "", user.id, progress, (lid) => {
          const p = packages.forLesson(lid);
          return p?.quiz ? { quiz: p.quiz, chapters: p.chapters ?? [] } : p?.chapters ? { quiz: { questions: [], passScore: 1 }, chapters: p.chapters } : undefined;
        });
        const pk = packages.forLesson(lessonId ?? "");
        const ms = pk?.moments ?? [];
        const done = momentsDone(user.id, lessonId ?? "");
        // V-9d + external video URL + VRM Avatar support
        const med = packages.media.get(lessonId ?? "");
        const mExt = m as typeof m & {
          videoUrl?: string;
          externalVideoUrl?: string;
          videoKind?: string;
          embedUrl?: string;
          vrmAvatar?: VrmAvatarConfig;
          vrmSummary?: unknown;
        };
        if (med) {
          if (med.file) mExt.videoUrl = signedMediaPath(lessonId ?? "", user.id);
          if (med.externalUrl) mExt.externalVideoUrl = med.externalUrl;
          if (med.videoKind) mExt.videoKind = med.videoKind;
          if (med.embedUrl) mExt.embedUrl = med.embedUrl;
          if (med.vrmAvatar) mExt.vrmAvatar = med.vrmAvatar;
          if (med.vrmSummary) mExt.vrmSummary = med.vrmSummary;
        } else if (/^https?:\/\//i.test(m.packageUri) || m.packageUri.startsWith("/")) {
          try {
            const parsed = parseVideoSource(m.packageUri);
            mExt.externalVideoUrl = parsed.url;
            mExt.videoKind = parsed.kind;
            if (parsed.embedUrl) mExt.embedUrl = parsed.embedUrl;
          } catch { /* non-video packageUri */ }
        }
        return json(res, 200, { manifest: m, quiz: pk?.quiz ? publicQuiz(pk.quiz) : null,
          captions: pk?.captions ?? [],
          // a slide that names a stored file gets a signed URL for this learner; one that names a missing file is still a text slide
          screens: (pk?.screens ?? []).map((sc) => {
            const a = sc.asset ? lessonAssets.get(lessonId ?? "", sc.asset) : undefined;
            return a ? { atSec: sc.atSec, kind: sc.kind, text: sc.text, url: signedAssetPath(a.lessonId, a.id, user.id), mime: a.mime } : { atSec: sc.atSec, kind: sc.kind, text: sc.text };
          }),
          presenter: presenters.lesson(lessonId ?? "") ?? presenters.course(courseId ?? "") ?? null,
          moments: publicMoments(ms), momentsDone: [...done], seekLimitSec: seekLimitSec(ms, done, m.durationSec) });
      }
      // ---- V-6 in-video moments ----
      if (req.method === "POST" && /^\/courses\/[^/]+\/lessons\/[^/]+\/moments\/[^/]+$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const [, , courseId, , lessonId, , momentId] = path.split("/");
        const c = courses.courseById(courseId ?? "");
        const lesson = c?.lessons.find((l) => l.id === lessonId);
        if (!c || !lesson) return json(res, 404, { error: "NOT_FOUND" });
        const en = courses.enrollmentOf(user.id, c.id);
        if (!en || en.status === "dropped") return json(res, 403, { error: "NOT_ENROLLED" });
        if (isLessonLocked(gates, c, lesson.id, user.id)) return json(res, 403, { error: "LESSON_LOCKED" });
        const ms: LessonMoment[] = packages.forLesson(lesson.id)?.moments ?? [];
        const m = ms.find((x) => x.id === momentId);
        if (!m) return json(res, 404, { error: "NOT_FOUND" });
        const hasMechAns = b.mechanicAnswer !== undefined && m.mechanic !== undefined;
        const answer = Number(b.answer);
        if (!hasMechAns && (!Number.isInteger(answer) || answer < 0 || answer >= m.options.length)) return json(res, 400, { error: "BAD_ANSWER" });
        if (hasMechAns && !isWellFormedMechanicAnswer(m.mechanic!, b.mechanicAnswer)) return json(res, 400, { error: "BAD_ANSWER" });
        // moments are answered in order — the next one only after the previous is finished
        const doneBefore = momentsDone(user.id, lesson.id);
        if (ms.some((x) => x.atSec < m.atSec && !doneBefore.has(x.id))) return json(res, 409, { error: "MOMENT_OUT_OF_ORDER" });
        const prev = progress.momentsOf(user.id, lesson.id).find((a) => a.momentId === m.id);
        const r = answerMoment(prev, m, user.id, lesson.id, hasMechAns ? -1 : answer, Date.now(), hasMechAns ? b.mechanicAnswer : undefined);
        if (r.next !== prev) progress.putMoment(r.next);
        if (r.firstSolve) {
          const base = XP.moment_ok;
          const boosted = Math.round(base * perksOf(user.id).momentXpFactor);
          if (boosted === base) earn(user.id, "moment_ok");
          else { gamify.xpEvents.push({ id: uuid(), userId: user.id, kind: "moment_ok", xp: boosted, at: Date.now(), ref: lesson.id }); touchStreak(streakOf(gamify, user.id)); }
        }
        if (!r.correct) {
          mistakes.recordMistake({
            region: user.regionCode,
            userId: user.id,
            courseId: c.id,
            lessonId: lesson.id,
            source: "moment",
            prompt: m.prompt,
            options: m.options,
            chosenIndex: hasMechAns ? 0 : answer,
            correctIndex: m.correct,
          }, unitsForCourse(c.id));
        }
        gameMaster.recordTelemetry(lesson.id, r.correct ? "moment_pass" : "moment_fail", m.atSec);
        const done = momentsDone(user.id, lesson.id);
        return json(res, 200, { correct: r.correct, done: r.next.doneAt !== null, attempts: r.next.attempts,
          reveal: r.reveal, ...(r.mechanicReveal !== undefined ? { mechanicReveal: r.mechanicReveal } : {}),
          xp: r.firstSolve ? XP.moment_ok : 0, seekLimitSec: seekLimitSec(ms, done, lesson.durationSec) });
      }
      if (req.method === "POST" && /\/courses\/[^/]+\/lessons\/[^/]+\/quiz$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const [, , courseId, , lessonId] = path.split("/");
        const c = courses.courseById(courseId ?? ""), pk = packages.forLesson(lessonId ?? "");
        if (!c || !pk?.quiz) return json(res, 404, { error: "NOT_FOUND" });
        if (!courses.enrollmentOf(user.id, c.id)) return json(res, 403, { error: "NOT_ENROLLED" });
        const doneQ = momentsDone(user.id, lessonId ?? "");
        if ((pk.moments ?? []).some((m) => !doneQ.has(m.id))) return json(res, 409, { error: "MOMENTS_PENDING" });
        const givenAnswers = Array.isArray(b.answers) ? (b.answers as number[]) : [];
        const { score, passed } = scoreQuiz(pk.quiz, givenAnswers);
        pk.quiz.questions.forEach((q, qi) => {
          const chosen = Number(givenAnswers[qi]);
          if (Number.isInteger(chosen) && chosen >= 0 && chosen < q.options.length && chosen !== q.correct) {
            mistakes.recordMistake({
              region: user.regionCode,
              userId: user.id,
              courseId: c.id,
              lessonId: lessonId ?? null,
              source: "quiz",
              prompt: q.prompt,
              options: q.options,
              chosenIndex: chosen,
              correctIndex: q.correct,
            }, unitsForCourse(c.id));
          }
        });
        const wasPassed = progress.get(user.id, lessonId ?? "")?.state === "passed";
        if (passed && !wasPassed) { earn(user.id, "quiz_passed"); bumpQuests(user.id, "pass_2_quizzes"); }
        const p = recordProgress(progress, {
          userId: user.id, courseId: c.id, lessonId: lessonId ?? "",
          state: passed ? "passed" : "watched", quizScore: score, courseLessonCount: c.lessons.length,
        });
        return json(res, 200, { score, passed, progress: p, xp: passed && !wasPassed ? XP.quiz_passed : 0 });
      }
      // ---- V-13 Mistake Forge («Кузница ошибок») ----
      if (req.method === "GET" && path === "/mistakes") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const sp = new URL(req.url ?? "/", "http://x").searchParams;
        const courseId = sp.get("courseId")?.trim() || undefined;
        const statusParam = sp.get("status")?.trim();
        const status: MistakeStatus | undefined =
          statusParam === "open" || statusParam === "resolved" ? statusParam : undefined;
        const listed = mistakes.listForUser(user.id, {
          ...(courseId ? { courseId } : {}),
          ...(status ? { status } : {}),
        });
        return json(res, 200, {
          mistakes: listed.mistakes.map(metaForMistake),
          open: listed.open.map(metaForMistake),
          resolved: listed.resolved.map(metaForMistake),
          stats: listed.stats,
        });
      }
      if (req.method === "POST" && path === "/mistakes") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const courseId = String(b.courseId ?? "").trim();
        const lessonId = b.lessonId ? String(b.lessonId).trim() : null;
        const prompt = String(b.prompt ?? "").trim();
        const options = Array.isArray(b.options) ? b.options.map((x) => String(x)) : [];
        const chosenIndex = Number(b.chosenIndex ?? 0);
        const rawSource = String(b.source ?? "moment");
        const source: MistakeSource =
          rawSource === "quiz" || rawSource === "raid" || rawSource === "dungeon" ? rawSource : "moment";
        if (!courseId || !prompt || options.length < 2) {
          return json(res, 400, { error: "BAD_REQUEST" });
        }
        if (!Number.isInteger(chosenIndex) || chosenIndex < 0 || chosenIndex >= options.length) {
          return json(res, 400, { error: "BAD_ANSWER" });
        }
        let correctIndex = Number(b.correctIndex);
        if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
          const pk = lessonId ? packages.forLesson(lessonId) : undefined;
          const momentId = b.momentId ? String(b.momentId) : undefined;
          const mMatch =
            pk?.moments?.find((x) => (momentId && x.id === momentId) || x.prompt.trim() === prompt) ??
            pk?.quiz?.questions.find((x) => x.prompt.trim() === prompt);
          correctIndex =
            mMatch && mMatch.correct >= 0 && mMatch.correct < options.length
              ? mMatch.correct
              : chosenIndex === 0
                ? 1
                : 0;
        }
        const entry = mistakes.recordMistake(
          {
            region: user.regionCode,
            userId: user.id,
            courseId,
            lessonId,
            source,
            prompt,
            options,
            chosenIndex,
            correctIndex,
            ...(typeof b.hint === "string" && b.hint.trim() ? { hint: b.hint.trim() } : {}),
            ...(typeof b.explanation === "string" && b.explanation.trim() ? { explanation: b.explanation.trim() } : {}),
            ...(typeof b.dedupeWindowMs === "number" ? { dedupeWindowMs: b.dedupeWindowMs } : {}),
          },
          unitsForCourse(courseId),
        );
        const stats = mistakes.listForUser(user.id).stats;
        return json(res, 201, { mistake: metaForMistake(entry), stats });
      }
      if (req.method === "POST" && /^\/mistakes\/[^/]+\/resolve$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const id = path.split("/")[2] ?? "";
        const existing = mistakes.byId(id);
        if (!existing || existing.userId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        const answerIndex = Number(b.answerIndex ?? b.answer);
        const out = mistakes.resolveMistake(id, user.id, answerIndex, gamify, unitsForCourse(existing.courseId));
        if (!out.ok && "error" in out) {
          const code = out.error === "NOT_FOUND" ? 404 : out.error === "ALREADY_RESOLVED" ? 409 : 400;
          return json(res, code, { error: out.error });
        }
        const stats = mistakes.listForUser(user.id).stats;
        return json(res, 200, {
          ...out,
          mistake: metaForMistake(out.mistake),
          stats,
        });
      }
      // ---- C-6 gamification ----
      if (req.method === "POST" && path === "/xp") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        // SEC: XP is never awarded on the client's say-so — only by verified events
        return json(res, 410, { error: "XP_SERVER_ONLY" });
      }
      if (req.method === "GET" && path === "/gamify") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const total = ofUser(gamify.xpEvents, user.id).reduce((a, e) => a + e.xp, 0);
        return json(res, 200, { xp: total, ...levelForXp(total), streak: streakOf(gamify, user.id), quests: ofUser(gamify.quests, user.id), due: dueCards(ofUser(gamify.cards, user.id)).length });
      }
      if (req.method === "POST" && path === "/quests") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const goal = ({ watch_3_lessons: 3, pass_2_quizzes: 2, review_10_cards: 10 } as Record<string, number>)[String(b.kind)];
        if (!goal) return json(res, 400, { error: "BAD_KIND" });
        if (gamify.quests.some((x) => x.userId === user.id && x.kind === b.kind && x.doneAt === null)) return json(res, 409, { error: "QUEST_OPEN" });
        const q: Quest = { id: uuid(), userId: user.id, kind: b.kind as Quest["kind"], goal, count: 0, doneAt: null };
        gamify.quests.push(q);
        return json(res, 201, { quest: q });
      }
      if (req.method === "POST" && path.endsWith("/bump") && path.startsWith("/quests/")) {
        const user = authed(req);
        const q = gamify.quests.find((x) => x.id === path.split("/")[2] && x.userId === user?.id);
        if (!user || !q) return json(res, 404, { error: "NOT_FOUND" });
        // SEC: quest counters move only with server-verified events (watch / quiz / review)
        return json(res, 410, { error: "QUEST_SERVER_ONLY", quest: q });
      }
      if (req.method === "POST" && path === "/review/cards") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const cid = String(b.courseId ?? "");
        if (!courses.enrollmentOf(user.id, cid)) return json(res, 403, { error: "NOT_ENROLLED" });
        const rc = newReviewCard(user.id, cid, String(b.lessonId ?? ""));
        gamify.cards.push(rc);
        return json(res, 201, { card: rc });
      }
      if (req.method === "GET" && path === "/review/due") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        return json(res, 200, { cards: dueCards(ofUser(gamify.cards, user.id)) });
      }
      if (req.method === "POST" && path.endsWith("/grade") && path.startsWith("/review/")) {
        const user = authed(req);
        const rc = gamify.cards.find((x) => x.id === path.split("/")[2] && x.userId === user?.id);
        const g = b.grade as number;
        if (!user || !rc || typeof g !== "number" || g < 1 || g > 4) return json(res, 400, { error: "BAD_REQUEST" });
        const stageBefore = stageFor(rc.card.stability ?? 0);
        const out = review(rc, g as never);
        const reviewFactor = perksOf(user.id).reviewXpFactor;
        const reviewXp = Math.round(XP.review_done * reviewFactor);
        if (reviewXp === XP.review_done) awardXp(gamify, user.id, "review_done", rc.courseId);
        else gamify.xpEvents.push({ id: uuid(), userId: user.id, kind: "review_done", xp: reviewXp, at: Date.now(), ref: rc.courseId });
        bumpQuests(user.id, "review_10_cards");
        // IN-7: feeding the pet = reviewing the card; adult+ pets grant +10 % XP
        const stageAfter = stageFor(out.card.stability ?? 0);
        const boostXp = feedBonusXp(stageAfter, XP.review_done);
        if (boostXp) gamify.xpEvents.push({ id: uuid(), userId: user.id, kind: "pet_boost", xp: boostXp, at: Date.now() });
        return json(res, 200, { due: out.due, state: out.card.state, pet: { stage: stageAfter, grew: stageAfter !== stageBefore, boostXp } });
      }
      // ---- C-7 study projects ----
      if (req.method === "POST" && path.endsWith("/projects") && path.startsWith("/courses/")) {
        const user = authed(req);
        const c = courses.courseById(path.split("/")[2] ?? "");
        if (!user || !c || c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const p = createProject(projects, user.id, c.id, { title: String(b.title ?? ""), brief: String(b.brief ?? ""), rubric: (b.rubric as never) ?? [] });
        return json(res, 201, { project: p });
      }
      if (req.method === "GET" && path.endsWith("/projects") && path.startsWith("/courses/")) {
        const c = courses.courseById(path.split("/")[2] ?? "");
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        // draft courses keep their project briefs private — mirrors the /courses/:id rule
        if (c.status !== "published" && c.ownerUserId !== authed(req)?.id)
          return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, { projects: [...projects.projects.values()].filter((p) => p.courseId === c.id) });
      }
      if (req.method === "POST" && path.endsWith("/submissions") && path.startsWith("/projects/")) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const proj = projects.projects.get(path.split("/")[2] ?? "");
        if (!proj) return json(res, 404, { error: "NO_PROJECT" });
        // 🔴 fix: submission requires enrollment in the project's course
        if (!courses.enrollmentsOf(user.id).some((e) => e.courseId === proj.courseId))
          return json(res, 403, { error: "NOT_ENROLLED" });
        const s = submit(projects, proj.id, user.id, String(b.artifactUri ?? ""), String(b.note ?? ""));
        return json(res, 201, { submission: s });
      }
      if (req.method === "POST" && path.endsWith("/review") && path.startsWith("/submissions/")) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const sub = projects.submissions.find((x) => x.id === path.split("/")[2]);
        const proj = sub && projects.projects.get(sub.projectId);
        const c = proj && courses.courseById(proj.courseId);
        if (!sub || !proj || !c) return json(res, 404, { error: "NO_SUBMISSION" });
        if (sub.userId === user.id) return json(res, 403, { error: "OWN_SUBMISSION" }); // can't review own work
        // teacher review only from the teacher OF THIS COURSE (owner or role scoped to it)
        const isCourseTeacher = c.ownerUserId === user.id
          || store.rolesOf(user.id).some((r) => r.kind === "teacher" && r.scope?.courseId === c.id);
        let kind: "teacher" | "peer";
        if (isCourseTeacher) {
          kind = "teacher";
        } else {
          // peer review: must be enrolled in the same course
          if (!courses.enrollmentsOf(user.id).some((e) => e.courseId === c.id))
            return json(res, 403, { error: "NOT_ENROLLED" });
          kind = "peer";
        }
        const out = reviewSubmission(projects, sub.id, user.id, kind, (b.scores as never) ?? {}, String(b.comment ?? ""));
        return json(res, 201, out);
      }
      if (req.method === "GET" && path === "/portfolio") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        return json(res, 200, { portfolio: portfolio(projects, user.id) });
      }
      // ---- P-7: portfolio of another user — «only class» (self/teacher of a shared course/co-enrolled peer) ----
      if (req.method === "GET" && /^\/users\/[^/]+\/portfolio$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const targetId = path.split("/")[2]!;
        if (!store.userById(targetId)) return json(res, 404, { error: "NOT_FOUND" });
        if (!canViewPortfolio(store, courses, user.id, targetId)) return json(res, 403, { error: "FORBIDDEN" });
        return json(res, 200, { portfolio: portfolio(projects, targetId) });
      }
      // ---- P-7: course glossary (translation-consistent terms; owner writes) ----
      if (req.method === "PUT" && /^\/courses\/[^/]+\/glossary$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2]!);
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const terms = Array.isArray(b.terms) ? b.terms : [];
        if (terms.some((t: any) => typeof t?.term !== "string" || typeof t?.definition !== "string"))
          return json(res, 400, { error: "BAD_GLOSSARY" });
        setGlossary(courses, c, terms as { term: string; definition: string; aliases?: string[] }[]);
        return json(res, 200, { glossary: c.glossary });
      }
      if (req.method === "GET" && /^\/courses\/[^/]+\/glossary$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2]!);
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id && !courses.enrollmentOf(user.id, c.id))
          return json(res, 403, { error: "FORBIDDEN" });
        return json(res, 200, { glossary: c.glossary ?? [] });
      }
      // ---- UP-1 radar: tracked objects per course ----
      if (req.method === "GET" && /^\/courses\/[^/]+\/tracked$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2]!);
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id && !courses.enrollmentOf(user.id, c.id))
          return json(res, 403, { error: "FORBIDDEN" });
        return json(res, 200, { tracked: tracked.objectsOf(c.id) });
      }
      if (req.method === "POST" && /^\/courses\/[^/]+\/tracked$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2]!);
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const kind = String(b.kind ?? "tool");
        if (!["tool", "api", "service", "standard", "law", "price", "topic"].includes(kind))
          return json(res, 400, { error: "BAD_KIND" });
        const o = trackObject(tracked, c.id, {
          kind: kind as never, name: String(b.name ?? ""),
          ...(b.version !== undefined ? { version: String(b.version) } : {}),
          ...(Array.isArray(b.sources) ? { sources: b.sources as never } : {}),
        });
        return json(res, 201, { tracked: o });
      }
      if (req.method === "POST" && /^\/courses\/[^/]+\/tracked\/extract$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2]!);
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        return json(res, 200, { tracked: extractRadar(tracked, c), all: tracked.objectsOf(c.id) });
      }
      if (req.method === "PATCH" && /^\/tracked\/[^/]+$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const o = tracked.byId(path.split("/")[2]!);
        if (!o) return json(res, 404, { error: "NOT_FOUND" });
        const c = courses.courseById(o.courseId);
        if (!c || c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        setTrackedEnabled(tracked, o.id, b.enabled === true);
        return json(res, 200, { tracked: o });
      }
      // ---- UP-2 signals + sweep ----
      if (req.method === "GET" && /^\/courses\/[^/]+\/signals$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2]!);
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id && !courses.enrollmentOf(user.id, c.id))
          return json(res, 403, { error: "FORBIDDEN" });
        return json(res, 200, { signals: signals.signalsOf(c.id) });
      }
      if (req.method === "POST" && /^\/courses\/[^/]+\/radar\/sweep$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2]!);
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const out = await runRadarSweepBudgeted(tracked, signals, runs, c.id,
          undefined, c.radarBudgetAcu ?? 50);
        return json(res, 200, { checked: out.checked, emitted: out.emitted, kept: out.kept.length, skipped: out.skipped });
      }
      // ---- UP-3 review packs ----
      if (req.method === "POST" && /^\/courses\/[^/]+\/review-packs$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2]!);
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const p = buildReviewPack(courses, tracked, signals, packs, c.id);
        return json(res, 201, { pack: p });
      }
      if (req.method === "GET" && /^\/courses\/[^/]+\/review-packs$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2]!);
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        return json(res, 200, { packs: packs.packsOf(c.id) });
      }
      if (req.method === "GET" && /^\/courses\/[^/]+\/review-packs\/[^/]+$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2]!);
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const p = packs.packById(path.split("/")[4]!);
        if (!p || p.courseId !== c.id) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, { pack: p });
      }
      // ---- UP-4 approval flow ----
      if (req.method === "PATCH" && /^\/courses\/[^/]+\/review-packs\/[^/]+\/items\/[^/]+$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2]!);
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const p = packs.packById(path.split("/")[4]!);
        if (!p || p.courseId !== c.id) return json(res, 404, { error: "NOT_FOUND" });
        const status = String(b.status);
        if (status !== "accepted" && status !== "rejected" && status !== "edited")
          return json(res, 400, { error: "BAD_STATUS" });
        try {
          const out = resolveItem(packs, p.id, path.split("/")[6]!, status, b.patch as string | undefined);
          return json(res, 200, { pack: out });
        } catch (e) {
          const msg = (e as Error).message;
          return json(res, msg === "NOT_FOUND" ? 404 : 400, { error: msg });
        }
      }
      if (req.method === "POST" && /^\/courses\/[^/]+\/review-packs\/[^/]+\/apply$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2]!);
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const p = packs.packById(path.split("/")[4]!);
        if (!p || p.courseId !== c.id) return json(res, 404, { error: "NOT_FOUND" });
        const applied = applyPack(courses, packs, p.id);
        return json(res, 200, { freshnessStamp: applied.freshnessStamp, changelog: applied.changelog });
      }
      // ---- UP-5: radar budget + monthly report ----
      if (req.method === "PUT" && /^\/courses\/[^/]+\/radar\/budget$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2]!);
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const acu = b.acu === null || b.acu === undefined ? undefined : Number(b.acu);
        if (acu !== undefined && (!Number.isFinite(acu) || acu < 0)) return json(res, 400, { error: "BAD_BUDGET" });
        if (acu === undefined) delete c.radarBudgetAcu; else c.radarBudgetAcu = acu;
        courses.updateCourse(c);
        return json(res, 200, { radarBudgetAcu: c.radarBudgetAcu ?? null });
      }
      if (req.method === "GET" && /^\/courses\/[^/]+\/radar\/report$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2]!);
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        if (c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const period = u.searchParams.get("period") ?? new Date().toISOString().slice(0, 7);
        const report = monthlyReport(courses, signals, runs, packs, c.id, period);
        return json(res, 200, { report });
      }
      // ---- BC-1: book upload + rights ----
      if (req.method === "POST" && path === "/book-topics") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!store.rolesOf(user.id).some((r) => r.kind === "teacher")) return json(res, 403, { error: "NOT_TEACHER" });
        const t = createTopic(books, user.id, String(b.title ?? ""));
        return json(res, 201, { topic: t });
      }
      if (req.method === "GET" && path === "/book-topics") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        return json(res, 200, { topics: books.topicsOf(user.id).map((t) => ({ ...t, books: books.booksOfTopic(t.id).length, ready: topicReady(books, t.id) })) });
      }
      if (req.method === "POST" && path === "/books") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!store.rolesOf(user.id).some((r) => r.kind === "teacher")) return json(res, 403, { error: "NOT_TEACHER" });
        try {
          const bk = uploadBook(books, user.id, {
            title: String(b.title ?? ""), ...(b.author !== undefined ? { author: String(b.author) } : {}),
            format: String(b.format ?? ""), rights: String(b.rights ?? ""),
            ...(b.topicId !== undefined ? { topicId: String(b.topicId) } : {}),
          });
          return json(res, 201, { book: bk });
        } catch (e) {
          const m = (e as Error).message;
          return json(res, m === "TOPIC_NOT_FOUND" ? 404 : 400, { error: m });
        }
      }
      if (req.method === "GET" && path === "/books") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        return json(res, 200, { books: books.booksOf(user.id).map(({ id, title, author, format, rights, status, topicId }) => ({ id, title, author, format, rights, status, topicId })) });
      }
      if (req.method === "GET" && /^\/books\/[^/]+$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const bk = books.bookById(path.split("/")[2]!);
        if (!bk || bk.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, { book: bk, chapters: books.chaptersOf(bk.id).map(({ id, ordinal, title, locator }) => ({ id, ordinal, title, locator })) });
      }
      if (req.method === "POST" && /^\/books\/[^/]+\/chapters$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const bk = books.bookById(path.split("/")[2]!);
        if (!bk || bk.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        try {
          const c = addChapter(books, bk.id, {
            title: String(b.title ?? ""), ...(b.content !== undefined ? { content: String(b.content) } : {}),
            ...(b.locator !== undefined ? { locator: String(b.locator) } : {}),
          });
          return json(res, 201, { chapter: { id: c.id, ordinal: c.ordinal, title: c.title } });
        } catch (e) {
          return json(res, 400, { error: (e as Error).message });
        }
      }
      // ---- BC-8: author's own model config (key by env-ref, consent, budget) ----
      if (req.method === "GET" && path === "/author/model") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const m = books.authorModelOf(user.id);
        return json(res, 200, { model: m ? {
          provider: m.provider, endpoint: m.endpoint, model: m.model, keyEnv: m.keyEnv,
          keyPresent: !!process.env[m.keyEnv], textSendConsent: m.textSendConsent,
          consentedAt: m.consentedAt, maxCallsPerRun: m.maxCallsPerRun, maxCharsPerRun: m.maxCharsPerRun,
        } : null });
      }
      if (req.method === "PUT" && path === "/author/model") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!store.rolesOf(user.id).some((r) => r.kind === "teacher")) return json(res, 403, { error: "NOT_TEACHER" });
        const keyEnv = String(b.keyEnv ?? "");
        if (!KEY_ENV_RE.test(keyEnv)) return json(res, 400, { error: "BAD_KEY_ENV" });
        const endpoint = String(b.endpoint ?? "");
        if (!/^https?:\/\//.test(endpoint)) return json(res, 400, { error: "BAD_ENDPOINT" });
        const consent = b.textSendConsent === true;
        const prev = books.authorModelOf(user.id);
        const m: AuthorModel = {
          ownerUserId: user.id, provider: "openai-compatible",
          endpoint, model: String(b.model ?? ""), keyEnv,
          textSendConsent: consent,
          consentedAt: consent ? (prev?.textSendConsent ? prev.consentedAt : Date.now()) : null,
          maxCallsPerRun: Math.min(10_000, Math.max(1, Math.floor(Number(b.maxCallsPerRun ?? 24)) || 24)),
          maxCharsPerRun: Math.min(100_000_000, Math.max(1000, Math.floor(Number(b.maxCharsPerRun ?? 400_000)) || 400_000)),
          updatedAt: Date.now(),
        };
        books.putAuthorModel(m);
        return json(res, 200, { model: { provider: m.provider, endpoint: m.endpoint, model: m.model, keyEnv: m.keyEnv, keyPresent: !!process.env[m.keyEnv], textSendConsent: m.textSendConsent, consentedAt: m.consentedAt, maxCallsPerRun: m.maxCallsPerRun, maxCharsPerRun: m.maxCharsPerRun } });
      }
      // ---- BC-2: clean-room pipeline ----
      if (req.method === "POST" && /^\/books\/[^/]+\/pipeline$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const bk = books.bookById(path.split("/")[2]!);
        if (!bk || bk.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        try {
          // BC-8: author's real model if configured+consented — errors are explicit, never silent fallback
          const { agents, labels, meter } = resolveAgents(books, user.id);
          const opts = { ...agents, labels, ...(meter ? { meter } : {}) };
          // dev fixture: dirty:true swaps in the leaky reader (synthetic path only)
          // so OVERLAP_HIGH gate badges are reachable e2e — never overrides a real model
          if (b.dirty === true && !agents.reader) opts.reader = syntheticDirtyReader;
          const chapterId = b.chapterId ? String(b.chapterId) : undefined;
          if (chapterId) {
            const r = await runChapter(books, units, bk.id, chapterId, opts);
            return json(res, 200, { units: r.units.length, verdict: r.report.verdict });
          }
          const r = await runBook(books, units, bk.id, opts);
          return json(res, 200, r);
        } catch (e) {
          return json(res, 400, { error: (e as Error).message });
        }
      }
      if (req.method === "GET" && /^\/books\/[^/]+\/units$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const bk = books.bookById(path.split("/")[2]!);
        if (!bk || bk.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, { units: units.unitsOfBook(bk.id) });
      }
      if (req.method === "GET" && /^\/books\/[^/]+\/gates$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const bk = books.bookById(path.split("/")[2]!);
        if (!bk || bk.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, { gates: units.gatesOfBook(bk.id), jobs: units.jobsOfBook(bk.id) });
      }
      // ---- BC-3: cards + FSRS ----
      if (req.method === "POST" && /^\/books\/[^/]+\/cards\/generate$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const bk = books.bookById(path.split("/")[2]!);
        if (!bk || bk.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        const n = await generateCardsAsync(cardStore, units.unitsOfBook(bk.id), bk.id);
        return json(res, 200, { cards: n });
      }
      if (req.method === "GET" && /^\/books\/[^/]+\/cards$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const bk = books.bookById(path.split("/")[2]!);
        if (!bk || bk.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, { cards: cardStore.cardsOfBook(bk.id), due: dueBookCards(cardStore, user.id, bk.id).length });
      }
      if (req.method === "POST" && /^\/cards\/[^/]+\/review$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const card = cardStore.cardById(path.split("/")[2]!);
        const bk = card && books.bookById(card.bookId);
        if (!card || !bk || bk.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        const grade = Number(b.grade);
        if (![1, 2, 3, 4].includes(grade)) return json(res, 400, { error: "BAD_GRADE" });
        const r = reviewBookCard(cardStore, user.id, card.id, grade as 1 | 2 | 3 | 4);
        return json(res, 200, { due: r.card.due });
      }
      // ---- BC-4: course assembly ----
      if (req.method === "POST" && /^\/books\/[^/]+\/assemble$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const bk = books.bookById(path.split("/")[2]!);
        if (!bk || bk.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        try {
          const a = assembleCourse(books, units, assemblies, bk.id, b.title ? String(b.title) : undefined);
          return json(res, 200, a);
        } catch (e) {
          return json(res, 400, { error: (e as Error).message });
        }
      }
      if (req.method === "GET" && /^\/books\/[^/]+\/assembly$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const bk = books.bookById(path.split("/")[2]!);
        if (!bk || bk.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, { assemblies: assemblies.assembliesOfBook(bk.id) });
      }
      // ---- BC-5: generated tests ----
      if (req.method === "POST" && /^\/books\/[^/]+\/tests\/generate$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const bk = books.bookById(path.split("/")[2]!);
        if (!bk || bk.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        const latest = assemblies.assembliesOfBook(bk.id)[0];
        if (!latest) return json(res, 400, { error: "ASSEMBLE_FIRST" });
        const ts = generateTests(units, latest);
        for (const t of ts) tests.putTest(t);
        return json(res, 200, { tests: ts.length });
      }
      if (req.method === "GET" && /^\/books\/[^/]+\/tests$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const bk = books.bookById(path.split("/")[2]!);
        if (!bk || bk.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, { tests: tests.testsOfBook(bk.id) });
      }
      if (req.method === "POST" && /^\/tests\/[^/]+\/submit$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const t = tests.testById(path.split("/")[2]!);
        const bk = t && books.bookById(t.bookId);
        if (!t || !bk || bk.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, gradeTest(t, (b.answers as number[]) ?? []));
      }
      // ---- BC-6: author layer + approval ----
      if (req.method === "PATCH" && /^\/units\/[^/]+$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const u = units.unitById(path.split("/")[2]!);
        if (!u || u.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        const patch: any = {};
        for (const k of ["title","summary","objective","mistakes","examples","level","estMinutes","related"])
          if (b[k] !== undefined) patch[k] = b[k];
        return json(res, 200, editUnit(units, u.id, patch));
      }
      if (req.method === "POST" && /^\/units\/[^/]+\/approve$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const u = units.unitById(path.split("/")[2]!);
        if (!u || u.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, approveUnit(units, u.id));
      }
      if (req.method === "POST" && /^\/assemblies\/[^/]+\/reorder$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const a = assemblies.assemblyById(path.split("/")[2]!);
        if (!a || a.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        try { return json(res, 200, reorderLessons(assemblies, a.id, (b.order as string[]) ?? [])); }
        catch (e) { return json(res, 400, { error: (e as Error).message }); }
      }
      if (req.method === "POST" && /^\/assemblies\/[^/]+\/comments$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const a = assemblies.assemblyById(path.split("/")[2]!);
        if (!a || a.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        const n = { id: uuid(), targetType: String(b.targetType ?? "assembly") as any,
          targetId: String(b.targetId ?? a.id), text: String(b.text ?? "").slice(0, 2000),
          byUserId: user.id, at: Date.now() };
        if (!n.text) return json(res, 400, { error: "EMPTY" });
        notes.putNote(n);
        return json(res, 200, n);
      }
      if (req.method === "GET" && /^\/assemblies\/[^/]+\/comments$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const a = assemblies.assemblyById(path.split("/")[2]!);
        if (!a || a.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, { comments: notes.notesOf(a.id) });
      }
      // IN-1: declare the assembly's program tags (board/subject/grade…) —
      // copied onto the published Course; publishCheck blocks a hollow label.
      if (req.method === "PUT" && /^\/assemblies\/[^/]+\/tags$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const a = assemblies.assemblyById(path.split("/")[2]!);
        if (!a || a.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        const cleaned = cleanCurriculumTags(b.tags);
        if ("error" in cleaned) return json(res, 400, { error: cleaned.error });
        assemblies.putAssembly({ ...a, curriculumTags: cleaned });
        return json(res, 200, { curriculumTags: cleaned });
      }
      if (req.method === "GET" && /^\/assemblies\/[^/]+\/check$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const a = assemblies.assemblyById(path.split("/")[2]!);
        if (!a || a.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, publishCheck(books, units, a));
      }
      if (req.method === "POST" && /^\/assemblies\/[^/]+\/publish$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const a = assemblies.assemblyById(path.split("/")[2]!);
        if (!a || a.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        try {
          const c = publishAssembly(books, units, assemblies, courses, a.id);
          return json(res, 200, { courseId: c.id });
        } catch (e) {
          // V-1: mandatory-gate failures come back with explanations, not a bare 400
          const msg = (e as Error).message;
          if (msg.startsWith("EVAL_GATES:")) {
            const us = a.lessons.flatMap((l) => l.unitIds).map((id) => units.unitById(id)).filter((u): u is NonNullable<typeof u> => !!u);
            const failing = evalGates(a, us).filter((g) => !g.pass);
            return json(res, 422, { error: "EVAL_GATES", gates: failing });
          }
          return json(res, 400, { error: msg });
        }
      }
      // ---- BC-7: multi-book topic course ----
      if (req.method === "GET" && /^\/topics\/[^/]+\/merge$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const t = books.topicById(path.split("/")[2]!);
        if (!t || t.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        try {
          const m = mergeTopic(books, units, t.id);
          return json(res, 200, { bookIds: m.bookIds, shares: m.shares,
            agreements: m.agreements.length, disagreements: m.disagreements.length });
        } catch (e) { return json(res, 400, { error: (e as Error).message }); }
      }
      if (req.method === "POST" && /^\/topics\/[^/]+\/assemble$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const t = books.topicById(path.split("/")[2]!);
        if (!t || t.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        try {
          const a = assembleTopic(books, units, assemblies, t.id, b.title ? String(b.title) : undefined);
          const { merge, ...asm } = a;
          return json(res, 200, { ...asm, merge: { shares: merge.shares, agreements: merge.agreements, disagreements: merge.disagreements } });
        } catch (e) { return json(res, 400, { error: (e as Error).message }); }
      }
      // ---- P-1 programs: program → level → section → lesson ----
      if (req.method === "GET" && path === "/programs") {
        return json(res, 200, {
          programs: programs.list({ region: (u.searchParams.get("region") as Region) ?? undefined }).map((p) => ({
            id: p.id, title: p.title, description: p.description, locale: p.locale,
            regionCode: p.regionCode, levels: p.levels.length, routes: p.routes.length,
          })),
        });
      }
      if (req.method === "GET" && /^\/programs\/[^/]+$/.test(path)) {
        const p = programs.programById(path.split("/")[2] ?? "");
        if (!p) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, {
          program: {
            ...p,
            levels: p.levels.map((l) => ({
              ...l,
              course: (() => { const c = courses.courseById(l.courseId); return c ? { id: c.id, title: c.title, status: c.status, lessonCount: c.lessons.length } : null; })(),
            })),
          },
        });
      }
      if (req.method === "POST" && path === "/programs") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!store.rolesOf(user.id).some((r) => r.kind === "teacher")) return json(res, 403, { error: "NOT_TEACHER" });
        const p = createProgram(programs, user.id, {
          title: String(b.title ?? ""), description: String(b.description ?? ""),
          ...(b.locale !== undefined ? { locale: String(b.locale) } : {}),
          region: (b.region as Region) ?? user.regionCode,
        });
        return json(res, 201, { program: p });
      }
      if (req.method === "POST" && /^\/programs\/[^/]+\/levels$/.test(path)) {
        const user = authed(req);
        const p = programs.programById(path.split("/")[2] ?? "");
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!p || p.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        const courseId = String(b.courseId ?? "");
        if (!courses.courseById(courseId)) return json(res, 400, { error: "NO_COURSE" });
        const l = attachLevel(programs, p, {
          courseId, position: Number(b.position ?? p.levels.length + 1),
          prerequisites: Array.isArray(b.prerequisites) ? b.prerequisites.map(String) : [],
          ...(b.skillTag !== undefined ? { skillTag: String(b.skillTag) } : {}),
        });
        return json(res, 201, { level: l });
      }
      if (req.method === "POST" && /^\/programs\/[^/]+\/routes$/.test(path)) {
        const user = authed(req);
        const p = programs.programById(path.split("/")[2] ?? "");
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!p || p.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        const r = addRoute(programs, p, {
          title: String(b.title ?? ""),
          levelCourseIds: Array.isArray(b.levelCourseIds) ? b.levelCourseIds.map(String) : [],
          ...(b.accent !== undefined ? { accent: String(b.accent) } : {}),
        });
        return json(res, 201, { route: r });
      }
      if (req.method === "POST" && /^\/programs\/[^/]+\/levels\/[^/]+\/enroll$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const [programId, courseId] = [path.split("/")[2] ?? "", path.split("/")[4] ?? ""];
        const missing = missingPrerequisites(programs, progress, user.id, programId, courseId);
        if (missing === null) return json(res, 404, { error: "NO_LEVEL" });
        if (missing.length) return json(res, 400, { error: "LEVEL_LOCKED", missing });
        const e = enrollInLevel(programs, courses, progress, user.id, programId, courseId, user.regionCode);
        awardEnrollment(progress, user.id);
        return json(res, 201, { enrollment: e });
      }
      // ---- P-5 interest questionnaire → next-level recommendation ----
      if (req.method === "GET" && /^\/programs\/[^/]+\/interest-questions$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!programs.programById(path.split("/")[2] ?? "")) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, { questions: interests.questions() });
      }
      if (req.method === "POST" && /^\/programs\/[^/]+\/interest-answers$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const program = programs.programById(path.split("/")[2] ?? "");
        if (!program) return json(res, 404, { error: "NOT_FOUND" });
        const answers = Array.isArray(b.answers) ? (b.answers as InterestAnswer[]) : [];
        const profile = scoreAnswers(interests, user.id, program.id, answers);
        const completed = new Set(
          program.levels.map((l) => l.courseId).filter((cid) => progress.hasBadge(user.id, "course_complete", cid)),
        );
        return json(res, 200, { profile, recommendations: recommendLevels(profile, program, completed) });
      }
      if (req.method === "GET" && /^\/programs\/[^/]+\/recommendations$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const program = programs.programById(path.split("/")[2] ?? "");
        if (!program) return json(res, 404, { error: "NOT_FOUND" });
        const profile = interests.profileOf(user.id, program.id);
        if (!profile) return json(res, 200, { recommendations: [] });
        const completed = new Set(
          program.levels.map((l) => l.courseId).filter((cid) => progress.hasBadge(user.id, "course_complete", cid)),
        );
        return json(res, 200, { recommendations: recommendLevels(profile, program, completed) });
      }
      // ---- P-1 sections (stage/section inside a course level) ----
      if (req.method === "POST" && /^\/courses\/[^/]+\/sections$/.test(path)) {
        const user = authed(req);
        const c = courses.courseById(path.split("/")[2] ?? "");
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!c || c.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        const s = addSection(courses, c, String(b.title ?? ""));
        return json(res, 201, { section: s });
      }
      if (req.method === "POST" && /^\/courses\/[^/]+\/sections\/[^/]+\/lessons\/[^/]+$/.test(path)) {
        const user = authed(req);
        const c = courses.courseById(path.split("/")[2] ?? "");
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!c || c.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        const l = assignLessonToSection(courses, c, path.split("/")[6] ?? "", path.split("/")[4] ?? "");
        return json(res, 200, { lesson: l });
      }
      // ---- P-2 gates: checkpoint between stages ----
      if (req.method === "POST" && /^\/courses\/[^/]+\/gates$/.test(path)) {
        const user = authed(req);
        const c = courses.courseById(path.split("/")[2] ?? "");
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!c || c.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        const g = addGate(gates, c, String(b.afterSectionId ?? ""), String(b.title ?? ""),
          (b.requires as object | undefined) ?? {});
        return json(res, 201, { gate: g });
      }
      if (req.method === "GET" && /^\/courses\/[^/]+\/gates$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2] ?? "");
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, {
          gates: gates.gatesOf(c.id).map((g) => ({ ...g, mySubmission: gates.latestSubmission(g.id, user.id) ?? null })),
        });
      }
      if (req.method === "GET" && /^\/courses\/[^/]+\/sections$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2] ?? "");
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        // IN-1/DEBT: same program-path filter as on the course view — sections
        // whose every lesson is foreign-board are hidden from that student.
        const program = c.ownerUserId === user.id ? null : (schools.schoolStudentByUserId(user.id)?.program ?? null);
        return json(res, 200, {
          sections: programSections(c.sections, c.lessons, program).map((s) => ({ ...s, locked: sectionLocked(gates, c, s, user.id) })),
        });
      }
      if (req.method === "POST" && /^\/gates\/[^/]+\/submissions$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const gateId = path.split("/")[2] ?? "";
        const gate = gates.gateById(gateId);
        if (!gate) return json(res, 404, { error: "NOT_FOUND" });
        if (!courses.enrollmentOf(user.id, gate.courseId)) return json(res, 403, { error: "NOT_ENROLLED" });
        // P-4 auto-check: required files must be present (video / N images / project link-or-archive).
        const bundle = (b.artifacts ?? {}) as SubmissionBundle;
        const { artifactIds, missing } = checkBundle(artifacts, user.id, gate.requires, bundle);
        if (missing.length) return json(res, 400, { error: "MISSING_ARTIFACTS", missing });
        const primary = bundle.project ?? bundle.video ?? artifactIds[0] ?? String(b.artifactUri ?? "");
        const s = submitGate(gates, gateId, user.id, primary, b.partId !== undefined ? String(b.partId) : undefined, artifactIds);
        return json(res, 201, { submission: s });
      }
      // ---- P-4 artifacts: upload metadata (bytes stay external) ----
      if (req.method === "POST" && /^\/artifacts$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const kind = String(b.kind ?? "");
        if (!["video", "image", "archive", "link"].includes(kind)) return json(res, 400, { error: "BAD_KIND" });
        if (!String(b.uri ?? "")) return json(res, 400, { error: "BAD_REQUEST" });
        const a = uploadArtifact(artifacts, user.id, {
          kind: kind as "video" | "image" | "archive" | "link",
          uri: String(b.uri),
          sizeBytes: typeof b.sizeBytes === "number" ? b.sizeBytes : 0,
          ...(b.mime !== undefined ? { mime: String(b.mime) } : {}),
        });
        return json(res, 201, { artifact: a });
      }
      if (req.method === "POST" && /^\/gate-submissions\/[^/]+\/review$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const sub = gates.submissionById(path.split("/")[2] ?? "");
        if (!sub) return json(res, 404, { error: "NOT_FOUND" });
        const gate = gates.gateById(sub.gateId);
        const c = gate ? courses.courseById(gate.courseId) : undefined;
        if (!c || c.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        const s = reviewGate(gates, sub, Boolean(b.accept), b.note !== undefined ? String(b.note) : undefined);
        return json(res, 200, { submission: s });
      }
      // ---- P-3 exams: rubric + critical criteria ----
      if (req.method === "POST" && /^\/courses\/[^/]+\/exams$/.test(path)) {
        const user = authed(req);
        const c = courses.courseById(path.split("/")[2] ?? "");
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!c || c.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
        const e = createExam(exams, user.id, c.id, {
          title: String(b.title ?? ""),
          criteria: (Array.isArray(b.criteria) ? b.criteria : []) as ExamCriterion[],
          passScore: Number(b.passScore ?? 0),
        });
        return json(res, 201, { exam: e });
      }
      if (req.method === "GET" && /^\/courses\/[^/]+\/exams$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const c = courses.courseById(path.split("/")[2] ?? "");
        if (!c) return json(res, 404, { error: "NOT_FOUND" });
        return json(res, 200, {
          exams: exams.examsOf(c.id).map((e) => ({ ...e, myAttempt: exams.latestAttempt(e.id, user.id) ?? null })),
        });
      }
      if (req.method === "POST" && /^\/exams\/[^/]+\/attempts$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const e = exams.examById(path.split("/")[2] ?? "");
        if (!e) return json(res, 404, { error: "NOT_FOUND" });
        const c = courses.courseById(e.courseId);
        if (!c || c.ownerUserId !== user.id) return json(res, 404, { error: "NOT_FOUND" }); // teacher grades
        const studentId = String(b.userId ?? "");
        if (!courses.enrollmentOf(studentId, c.id)) return json(res, 403, { error: "NOT_ENROLLED" });
        const a = gradeExam(exams, e, studentId, (b.scores as Record<string, number>) ?? {});
        return json(res, 201, { attempt: a });
      }
      // ---- Teacher Game Master Console: Live Class Arena, Random Event Wheel, 1-Click Lesson Gamifier & Bottleneck Heatmap ----
      const isGmStaff = (u: User) => {
        const rs = store.rolesOf(u.id);
        return rs.some((r) => r.kind === "teacher" || r.kind === "school_admin" || r.kind === "platform_admin");
      };
      const resolveGmClassId = (rawClassId: string, u: User): string => {
        if (rawClassId === "me" || rawClassId === "current") {
          const st = schools.schoolStudentByUserId(u.id);
          if (st?.classId) return st.classId;
          const rs = store.rolesOf(u.id);
          const sids = [...new Set(rs.map((r) => r.scope.schoolId).filter((x): x is string => !!x))];
          for (const sid of sids) {
            const g = schools.classGroupsOfSchool(sid).find((c) => c.teacherIds.includes(u.id)) ?? schools.classGroupsOfSchool(sid)[0];
            if (g) return g.id;
          }
          const ev = gameMaster.allEvents().find((e) => e.region === u.regionCode && e.active);
          if (ev) return ev.classId;
          const ar = gameMaster.allArenas().find((a) => a.region === u.regionCode);
          if (ar) return ar.classId;
          return "7A";
        }
        if (schools.classGroupById(rawClassId)) return rawClassId;
        const rs = store.rolesOf(u.id);
        const sids = [...new Set(rs.map((r) => r.scope.schoolId).filter((x): x is string => !!x))];
        for (const sid of sids) {
          const byName = schools.classGroupsOfSchool(sid).find((c) => c.name.toLowerCase() === rawClassId.toLowerCase());
          if (byName) return byName.id;
        }
        return rawClassId;
      };
      if ((req.method === "GET" || req.method === "POST") && /^\/classes\/[^/]+\/live-event$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const rawClassId = decodeURIComponent(path.split("/")[2] ?? "");
        const classId = resolveGmClassId(rawClassId, user);
        if (req.method === "GET") {
          const ev = gameMaster.activeEventOf(classId)
            ?? (rawClassId === "me" ? gameMaster.allEvents().find((e) => e.region === user.regionCode && e.active && e.expiresAt > Date.now()) : undefined);
          return json(res, 200, { event: ev ?? null, presets: LIVE_EVENT_PRESETS, classId: ev?.classId ?? classId });
        }
        if (!isGmStaff(user)) return json(res, 403, { error: "FORBIDDEN" });
        const ev = spinClassLiveEvent(gameMaster, {
          region: user.regionCode,
          classId,
          ...(typeof b.eventKind === "string" && b.eventKind ? { eventKind: b.eventKind } : {}),
        });
        audit.add({ actorId: user.id, action: "gamemaster.live_event", targetType: "class", targetId: classId, meta: { eventKind: ev.eventKind } });
        return json(res, 201, { event: ev, presets: LIVE_EVENT_PRESETS, classId });
      }
      if (req.method === "POST" && /^\/classes\/[^/]+\/arena\/start$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!isGmStaff(user)) return json(res, 403, { error: "FORBIDDEN" });
        const rawClassId = decodeURIComponent(path.split("/")[2] ?? "");
        const classId = resolveGmClassId(rawClassId, user);
        const grp = schools.classGroupById(classId);
        const requestedCourseId = typeof b.courseId === "string" && b.courseId ? b.courseId : grp?.courseIds[0] ?? courses.catalog({ region: user.regionCode })[0]?.id ?? "demo-course";
        const course = courses.courseById(requestedCourseId);
        const session = startClassArena(gameMaster, {
          region: user.regionCode,
          classId,
          courseId: course?.id ?? requestedCourseId,
          ...(typeof b.bossName === "string" && b.bossName.trim() ? { bossName: b.bossName.trim() } : {}),
          course,
          units,
          packages,
        });
        audit.add({ actorId: user.id, action: "gamemaster.arena_start", targetType: "class", targetId: classId, meta: { sessionId: session.id, courseId: session.courseId } });
        return json(res, 200, { arena: formatArenaState(session, user.id, true), classId });
      }
      if (req.method === "GET" && /^\/classes\/[^/]+\/arena$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const rawClassId = decodeURIComponent(path.split("/")[2] ?? "");
        const classId = resolveGmClassId(rawClassId, user);
        const session = gameMaster.arenaOf(classId)
          ?? (rawClassId === "me" ? gameMaster.allArenas().find((a) => a.region === user.regionCode) : undefined);
        const staff = isGmStaff(user);
        return json(res, 200, { arena: session ? formatArenaState(session, user.id, staff) : null, classId: session?.classId ?? classId });
      }
      if (req.method === "POST" && /^\/classes\/[^/]+\/arena\/answer$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const rawClassId = decodeURIComponent(path.split("/")[2] ?? "");
        let classId = resolveGmClassId(rawClassId, user);
        if (!gameMaster.arenaOf(classId) && rawClassId === "me") {
          const fallback = gameMaster.allArenas().find((a) => a.region === user.regionCode);
          if (fallback) classId = fallback.classId;
        }
        const curSession = gameMaster.arenaOf(classId);
        const roundIndex = b.roundIndex !== undefined ? Number(b.roundIndex) : (curSession?.roundIndex ?? 0);
        const answerIndex = Number(b.answerIndex ?? b.answer ?? -1);
        const out = answerClassArena(gameMaster, {
          classId,
          userId: user.id,
          userName: (user.displayName ?? "Hero").trim().split(/\s+/)[0] || "Hero",
          roundIndex,
          answerIndex,
        });
        if ("error" in out) {
          const status = out.error === "NO_ARENA" ? 404 : out.error === "BAD_ROUND" || out.error === "BAD_ANSWER" || out.error === "ALREADY_ANSWERED" ? 400 : 409;
          return json(res, status, { error: out.error });
        }
        if (out.xpAwarded > 0) {
          gamify.xpEvents.push({ id: uuid(), userId: user.id, kind: "arena_hit", xp: out.xpAwarded, at: Date.now(), ref: out.session.courseId });
        }
        return json(res, 200, {
          correct: out.correct,
          damage: out.damage,
          damageDealt: out.damage,
          xpAwarded: out.xpAwarded,
          bossHp: out.session.bossHp,
          bossMaxHp: out.session.bossMaxHp,
          status: out.session.status,
          hit: out.hit,
          arena: formatArenaState(out.session, user.id, isGmStaff(user)),
        });
      }
      if (req.method === "POST" && /^\/classes\/[^/]+\/arena\/advance$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!isGmStaff(user)) return json(res, 403, { error: "FORBIDDEN" });
        const rawClassId = decodeURIComponent(path.split("/")[2] ?? "");
        const classId = resolveGmClassId(rawClassId, user);
        const action = b.action === "end" || b.end === true ? "end" : "next";
        const out = advanceClassArena(gameMaster, classId, action);
        if ("error" in out) return json(res, 404, { error: out.error });
        return json(res, 200, { arena: formatArenaState(out, user.id, true) });
      }
      if (req.method === "POST" && /^\/courses\/[^/]+\/lessons\/[^/]+\/gamify$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const [, , courseId, , lessonId] = path.split("/");
        const c = courses.courseById(courseId ?? "");
        if (!c) return json(res, 404, { error: "NO_COURSE" });
        if (c.ownerUserId !== user.id && !isGmStaff(user)) return json(res, 403, { error: "FORBIDDEN" });
        const resGm = gamifyLessonOneClick({
          courses, packages, units, cardStore, gamify,
          courseId: c.id, lessonId: lessonId ?? "", actorUserId: user.id,
        });
        audit.add({ actorId: user.id, action: "gamemaster.gamify_lesson", targetType: "lesson", targetId: lessonId ?? "", meta: { courseId: c.id, moments: resGm.momentsGenerated, cards: resGm.cardsGenerated } });
        return json(res, 200, resGm);
      }
      if ((req.method === "POST" || req.method === "GET") && /^\/courses\/[^/]+\/lessons\/[^/]+\/(telemetry|heatmap)$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const [, , courseId, , lessonId, actionKind] = path.split("/");
        const c = courses.courseById(courseId ?? "");
        const lesson = c?.lessons.find((l) => l.id === lessonId);
        if (!c || !lesson) return json(res, 404, { error: "NOT_FOUND" });
        const validKinds: TelemetryEventKind[] = ["pause", "rewind", "moment_fail", "moment_pass"];
        if (req.method === "POST" && actionKind === "telemetry") {
          const events = Array.isArray(b.events) ? b.events : [{ kind: b.kind, atSec: b.atSec, count: b.count }];
          for (const ev of events) {
            const k = String(ev?.kind ?? "") as TelemetryEventKind;
            if (!validKinds.includes(k)) return json(res, 400, { error: "BAD_TELEMETRY_KIND" });
            const atSec = Math.max(0, Number(ev?.atSec ?? 0) || 0);
            const count = Math.max(1, Math.min(200, Math.floor(Number(ev?.count ?? 1) || 1)));
            gameMaster.recordTelemetry(lesson.id, k, atSec, count);
          }
          const moments = packages.forLesson(lesson.id)?.moments ?? [];
          return json(res, 200, { ok: true, heatmap: computeLessonHeatmap(gameMaster, lesson.id, lesson.durationSec, moments) });
        }
        if (req.method === "GET" && actionKind === "heatmap") {
          const moments = packages.forLesson(lesson.id)?.moments ?? [];
          return json(res, 200, computeLessonHeatmap(gameMaster, lesson.id, lesson.durationSec, moments));
        }
      }
      // ---- Video URL & VRM Avatar from Video / Link ----
      if (req.method === "POST" && /^\/courses\/[^/]+\/lessons\/[^/]+\/video-url$/.test(path)) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const [, , rawCourseId, , rawLessonId] = path.split("/");
        const c = courses.courseById(decodeURIComponent(rawCourseId ?? ""));
        const lesson = c?.lessons.find((l) => l.id === decodeURIComponent(rawLessonId ?? ""));
        if (!c || !lesson) return json(res, 404, { error: "LESSON_NOT_FOUND" });
        if (c.ownerUserId !== user.id) return json(res, 403, { error: "FORBIDDEN" });
        const rawVideoUrl = String(b.videoUrl ?? b.url ?? "");
        const parsed = parseVideoSource(rawVideoUrl);
        const withVrm = b.generateVrm !== false;
        const rawAvatar = (b.vrmAvatar ?? b.avatar) as Partial<VrmAvatarConfig> | undefined;
        const vrmGen = withVrm
          ? generateVrmFromVideo({
              videoUrl: parsed.url,
              durationSec: Number(b.durationSec) || lesson.durationSec || 12,
              avatar: rawAvatar,
              transcript: lesson.summary ?? lesson.title,
            })
          : null;
        const prev = packages.media.get(lesson.id);
        const rec: LessonMedia = {
          lessonId: lesson.id,
          courseId: c.id,
          file: prev?.file ?? "",
          mime: (parsed.mime === "text/html" ? "video/mp4" : parsed.mime) as "video/webm" | "video/mp4" | "video/quicktime" | "video/ogg",
          bytes: prev?.bytes ?? 0,
          sha256: createHash("sha256").update(parsed.url).digest("hex"),
          uploadedBy: user.id,
          uploadedAt: Date.now(),
          externalUrl: parsed.url,
          // the uploaded file (if any) keeps priority in the player, so that is the playing kind
          videoKind: prev?.file ? "file" : parsed.kind,
          ...(parsed.embedUrl ? { embedUrl: parsed.embedUrl } : {}),
          ...(vrmGen ? { vrmAvatar: vrmGen.avatar, vrmSummary: vrmGen.manifest } : rawAvatar ? { vrmAvatar: normalizeVrmAvatar(rawAvatar) } : {}),
        };
        packages.media.put(rec);
        updateLesson(courses, c, lesson.id, { packageUri: parsed.url });
        audit.add({
          actorId: user.id,
          action: "media.video_url",
          targetType: "lesson",
          targetId: lesson.id,
          meta: { courseId: c.id, videoKind: parsed.kind, url: parsed.url },
        });
        return json(res, 201, {
          video: {
            lessonId: rec.lessonId,
            bytes: rec.bytes,
            mime: rec.mime,
            uploadedAt: rec.uploadedAt,
            externalUrl: rec.externalUrl,
            videoKind: rec.videoKind,
            ...(rec.embedUrl ? { embedUrl: rec.embedUrl } : {}),
            ...(rec.vrmAvatar ? { vrmAvatar: rec.vrmAvatar } : {}),
            ...(rec.vrmSummary ? { vrmSummary: rec.vrmSummary } : {}),
          },
          ...(rec.vrmAvatar ? { vrmAvatar: rec.vrmAvatar } : {}),
          ...(rec.vrmSummary ? { vrmSummary: rec.vrmSummary } : {}),
          ...(vrmGen ? { vrm: vrmGen } : {}),
        });
      }
      if (req.method === "POST" && path === "/vrm/from-video") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const rawUrl = typeof b.videoUrl === "string" ? b.videoUrl.trim() : typeof b.url === "string" ? b.url.trim() : "";
        const rawFile = typeof b.fileName === "string" ? b.fileName.trim() : "";
        if (!rawUrl && !rawFile) return json(res, 400, { error: "BAD_VIDEO_URL" });
        const rawAvatar = (b.vrmAvatar ?? b.avatar) as Partial<VrmAvatarConfig> | undefined;
        const generated = generateVrmFromVideo({
          videoUrl: rawUrl || undefined,
          fileName: rawFile || undefined,
          durationSec: Number(b.durationSec) || 12,
          fps: Number(b.fps) || 15,
          avatar: rawAvatar,
          transcript: typeof b.transcript === "string" ? b.transcript : undefined,
        });
        const courseId = typeof b.courseId === "string" ? b.courseId.trim() : "";
        const lessonId = typeof b.lessonId === "string" ? b.lessonId.trim() : "";
        if (courseId && lessonId) {
          const c = courses.courseById(courseId);
          const lesson = c?.lessons.find((l) => l.id === lessonId);
          if (c && lesson && (c.ownerUserId === user.id || isGmStaff(user))) {
            const prev = packages.media.get(lesson.id);
            packages.media.put({
              lessonId: lesson.id,
              courseId: c.id,
              file: prev?.file ?? "",
              mime: prev?.mime ?? "video/mp4",
              bytes: prev?.bytes ?? 0,
              sha256: prev?.sha256 ?? createHash("sha256").update(generated.source.url).digest("hex"),
              uploadedBy: user.id,
              uploadedAt: Date.now(),
              ...(rawUrl ? { externalUrl: generated.source.url, videoKind: generated.source.kind } : prev?.externalUrl ? { externalUrl: prev.externalUrl, ...(prev.videoKind ? { videoKind: prev.videoKind } : {}) } : {}),
              ...(generated.source.embedUrl ? { embedUrl: generated.source.embedUrl } : prev?.embedUrl ? { embedUrl: prev.embedUrl } : {}),
              vrmAvatar: generated.avatar,
              vrmSummary: generated.manifest,
            });
          }
        }
        return json(res, 200, { ok: true, ...generated });
      }
      // ---- Platform AI Assistant Bot (/assistant/config, /assistant/context, /assistant/chat, /assistant/quiz-complete) ----
      if (req.method === "GET" && path === "/assistant/config") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const full = difyConfig.getPublic();
        const admin = store.rolesOf(user.id).some((r) => r.kind === "platform_admin" || r.kind === "school_admin");
        const config = admin ? full : { mode: full.mode, provider: full.provider, hasApiKey: full.hasApiKey };
        return json(res, 200, { ok: true, config });
      }
      if (req.method === "POST" && path === "/assistant/config") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const admin = store.rolesOf(user.id).some((r) => r.kind === "platform_admin" || r.kind === "school_admin");
        if (!admin) return json(res, 403, { error: "NOT_ADMIN" });
        for (const key of ["difyApiUrl", "difyAppUrl"] as const) {
          if (typeof b[key] !== "string" || !b[key].trim()) continue;
          let parsed: URL;
          try { parsed = new URL(String(b[key]).trim()); }
          catch { return json(res, 400, { error: "BAD_URL" }); }
          if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return json(res, 400, { error: "BAD_URL" });
        }
        const rawMode = typeof b.mode === "string" ? b.mode : undefined;
        const mode: AssistantDifyMode | undefined =
          rawMode === "dify-api" || rawMode === "dify-webapp" || rawMode === "hybrid-local"
            ? rawMode
            : undefined;
        const updated = difyConfig.set({
          ...(mode ? { mode } : {}),
          ...(typeof b.difyApiUrl === "string" ? { difyApiUrl: b.difyApiUrl } : {}),
          ...(typeof b.difyApiKey === "string" ? { difyApiKey: b.difyApiKey } : {}),
          ...(typeof b.difyAppUrl === "string" ? { difyAppUrl: b.difyAppUrl } : {}),
        });
        audit.add({
          actorId: user.id,
          action: "assistant.dify_config",
          targetType: "user",
          targetId: user.id,
          meta: { mode: updated.mode, difyApiUrl: updated.difyApiUrl, hasApiKey: updated.hasApiKey },
        });
        return json(res, 200, { ok: true, config: updated });
      }
      if (req.method === "GET" && path === "/assistant/context") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const roles = store.rolesOf(user.id).map((r) => String(r.kind));
        const primaryRole = roles.includes("platform_admin") || roles.includes("school_admin")
          ? "admin"
          : roles.includes("teacher")
            ? "teacher"
            : roles.includes("parent") || roles.includes("guardian")
              ? "parent"
              : "student";
        const merch = merchantCampfire.getMerchant(user.id, heroes);
        const ctx = buildAssistantContext({
          user,
          role: primaryRole,
          courses,
          gamify,
          heroes,
          mistakes,
          coins: merch.coins,
          dify: difyConfig.getPublic(),
        });
        return json(res, 200, ctx);
      }
      if (req.method === "POST" && path === "/assistant/chat") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const msg = String(b.message ?? "").trim();
        const intent = typeof b.intent === "string" ? b.intent : undefined;
        if (!msg && !intent) return json(res, 400, { error: "EMPTY_QUESTION" });
        if (!aiTutorAllows(schools, user.id, schools.parentalConsentsOf(user.id, "ai_usage").some((c) => c.revokedAt === null)))
          return json(res, 403, { error: "AI_TUTOR_OFF" });
        const roles = store.rolesOf(user.id).map((r) => String(r.kind));
        const primaryRole = roles.includes("platform_admin") || roles.includes("school_admin")
          ? "admin"
          : roles.includes("teacher")
            ? "teacher"
            : roles.includes("parent") || roles.includes("guardian")
              ? "parent"
              : "student";
        const out = await replyAssistantChatWithDify({
          user,
          role: primaryRole,
          message: msg,
          intent,
          courseId: typeof b.courseId === "string" ? b.courseId : undefined,
          lessonId: typeof b.lessonId === "string" ? b.lessonId : undefined,
          videoUrl: typeof b.videoUrl === "string" ? b.videoUrl : undefined,
          conversationId: typeof b.conversationId === "string" ? b.conversationId : undefined,
          courses,
          gamify,
          heroes,
          mistakes,
          difyConfig: difyConfig.get(),
        });
        return json(res, 200, out);
      }
      if (req.method === "POST" && path === "/assistant/quiz-complete") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const total = Math.max(1, Math.min(10, Math.floor(Number(b.total ?? 3))));
        const score = Math.max(0, Math.min(total, Math.floor(Number(b.score ?? total))));
        const xpAwarded = score >= total ? 20 : Math.max(5, score * 5);
        const coinsAwarded = score * 3;
        gamify.xpEvents.push({ id: uuid(), userId: user.id, kind: "assistant_quiz", xp: xpAwarded, at: Date.now(), ref: String(b.courseId ?? "") || null });
        const totalXp = ofUser(gamify.xpEvents, user.id).reduce((a, e) => a + e.xp, 0);
        return json(res, 200, { ok: true, xpAwarded, coinsAwarded, totalXp });
      }
      // ---- Universal Course Importer, Curriculum Adapter & Full-Course RPG Gamifier ----
      if (req.method === "GET" && path === "/course-importer/presets") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const history = courseImporter.listJobs().filter((j) => !j.ownerUserId || j.ownerUserId === user.id);
        return json(res, 200, {
          presets: COURSE_IMPORTER_PRESETS.map((p) => ({
            id: p.id,
            badge: p.badge,
            title: p.title,
            subtitle: p.subtitle,
            sourceFormat: p.sourceFormat,
            defaultConfig: p.defaultConfig,
            bossCreatureId: p.bossCreatureId,
            bossName: p.bossName,
            bossLore: p.bossLore,
            modulesCount: p.modules.length,
            rawContent: p.rawContent,
          })),
          defaultConfig: DEFAULT_ADAPTATION_CONFIG,
          importHistory: history,
        });
      }
      if (req.method === "POST" && path === "/course-importer/preview") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const preview = buildCourseImportPreview({
          presetId: typeof b.presetId === "string" ? b.presetId : undefined,
          sourceFormat: typeof b.sourceFormat === "string" ? (b.sourceFormat as SourceFormat) : undefined,
          rawContent: typeof b.rawContent === "string" ? b.rawContent : undefined,
          adaptationConfig: b.adaptationConfig && typeof b.adaptationConfig === "object" ? (b.adaptationConfig as any) : undefined,
          lessonOverrides: Array.isArray(b.lessonOverrides) ? (b.lessonOverrides as any) : undefined,
        });
        return json(res, 200, { ok: true, preview });
      }
      if (req.method === "POST" && path === "/course-importer/commit") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        if (!isAuthor(user.id)) return json(res, 403, { error: "NOT_TEACHER" });
        const ownerUserId = user.id;
        const ownerRegion = user.regionCode;
        const committed = commitCourseImport(
          { courses, packages, dungeons, cards: cardStore, gamify, schools, courseImporter },
          {
            ownerUserId,
            ownerRegion,
            presetId: typeof b.presetId === "string" ? b.presetId : undefined,
            sourceFormat: typeof b.sourceFormat === "string" ? (b.sourceFormat as SourceFormat) : undefined,
            rawContent: typeof b.rawContent === "string" ? b.rawContent : undefined,
            adaptationConfig: b.adaptationConfig && typeof b.adaptationConfig === "object" ? (b.adaptationConfig as any) : undefined,
            lessonOverrides: Array.isArray(b.lessonOverrides) ? (b.lessonOverrides as any) : undefined,
            customCourseTitle: typeof b.customCourseTitle === "string" ? b.customCourseTitle : undefined,
          },
        );
        return json(res, 201, {
          ...committed,
          importHistory: courseImporter.listJobs().filter((j) => !j.ownerUserId || j.ownerUserId === user.id),
        });
      }
      // ---- Training Camp (#/training), Skill Mastery Constellation (#/constellation), & Knowledge Duels ----
      const campItems = (qs: { id: string; prompt: string; options: string[]; correctIndex: number; explanationRu?: string }[], prefix = ""): QuizItem[] =>
        qs.map((q, i) => ({ id: `${prefix}${i}:${q.id}`, prompt: q.prompt, options: q.options, correctIndex: q.correctIndex, ...(q.explanationRu ? { explanation: q.explanationRu } : {}) }));
      /** The questions of one activity, keys included — they stay in the session on the server. */
      const quizItemsFor = (kind: QuizKind, ref: string, courseId: string, userId: string): QuizItem[] | { error: string } => {
        if (kind === "drill" || kind === "boss_shadow" || kind === "sprint") {
          const ov = trainingCamp.getOverview(userId, courseId);
          if (kind === "drill") {
            const d = ov.drills.find((x) => x.id === ref);
            return d ? campItems(d.questions) : { error: "NOT_FOUND" };
          }
          if (kind === "boss_shadow") {
            const bp = ov.bossBlueprints.find((x) => x.id === ref);
            return bp ? bp.phases.map((p) => ({ id: `p${p.phase}`, prompt: p.prompt, options: p.options, correctIndex: p.correctIndex })) : { error: "NOT_FOUND" };
          }
          // sprint: ten questions the server picks from every drill
          const all = ov.drills.flatMap((d) => campItems(d.questions, `${d.id}/`));
          for (let i = all.length - 1; i > 0; i--) { const j = randomInt(i + 1); [all[i], all[j]] = [all[j]!, all[i]!]; }
          return all.slice(0, 10);
        }
        if (kind === "constellation_boost" || kind === "constellation_test_out") {
          const g = trainingCamp.buildConstellation(userId, courseId, courses, progress, gamify);
          const node = g.nodes.find((n) => n.id === ref);
          if (!node) return { error: "NOT_FOUND" };
          if (kind === "constellation_boost") return campItems(node.quickDrillQuestions);
          const preview = trainingCamp.testOutConstellationNode({ studentId: userId, courseId, nodeId: ref, courses, progress });
          return campItems(preview.quizQuestions);
        }
        if (kind === "internship_defense") {
          // ref = the learner's enrolment id; the questions are the company's, keys stay on the server
          const en = internships.enrollment(ref);
          const it = en && internships.internship(en.internshipId);
          if (!en || !it || en.userId !== userId) return { error: "NOT_FOUND" };
          const ds = defenseState(it, en, internships.submissionsOf(en.id));
          if (!ds.open) return { error: ds.reason ?? "DEFENSE_CLOSED" };
          return it.defense.questions;
        }
        if (kind === "mistake_boss") {
          if (!mistakes.listForUser(userId).open.length) return { error: "NO_MISTAKES" };
          return dualPetsAndSeason.getDualPets(userId, mistakes).mistakePet.bossQuestions
            .map((q) => ({ id: q.mistakeId, prompt: q.prompt, options: q.options, correctIndex: q.correctIndex, ...(q.hint ? { explanation: q.hint } : {}) }));
        }
        if (kind === "duel") {
          const d = trainingCamp.getDuel(ref);
          if (!d) return { error: "NOT_FOUND" };
          if (d.status !== "open") return { error: "DUEL_CLOSED" };
          return d.questions.map((q, i) => ({ id: `${i}:${q.id}`, prompt: q.prompt, options: q.options, correctIndex: q.correctIndex ?? q.correct }));
        }
        const m = partnerMissions.getMission(ref);
        return m ? m.guardianBoss.questions.map((q, i) => ({ id: `${i}:${q.id}`, prompt: q.prompt, options: q.options, correctIndex: q.correctIndex })) : { error: "NOT_FOUND" };
      };
      const xpOf = (userId: string) => ofUser(gamify.xpEvents, userId).reduce((a, e) => a + e.xp, 0);
      const pushXp = (userId: string, kind: string, xp: number, ref: string) => { if (xp > 0) gamify.xpEvents.push({ id: uuid(), userId, kind, xp, at: Date.now(), ref }); };
      /** Apply a finished session with the numbers the server measured — never the browser's. */
      const applyQuizResult = (qs: QuizSession, st: QuizStats, usr: User): Record<string, unknown> => {
        const { courseId, ref } = qs;
        if (qs.kind === "drill" || qs.kind === "boss_shadow" || qs.kind === "sprint") {
          const drill = qs.kind === "drill" ? trainingCamp.getOverview(usr.id, courseId).drills.find((d) => d.id === ref) : undefined;
          const out = trainingCamp.completeDrill({
            studentId: usr.id, courseId,
            mode: qs.kind === "drill" ? "target_dummy" : qs.kind === "boss_shadow" ? "boss_rehearsal" : "top100_blitz",
            mechanicType: drill?.mechanicType ?? "formula_blitz",
            scorePct: st.scorePct, avgResponseSec: Math.max(0.5, st.avgResponseSec), comboMax: st.comboMax, questionsAnswered: Math.max(1, st.answered),
            // the learner picks a stance for a drill; a boss stance is earned by a flawless rehearsal
            stance: qs.kind === "drill"
              ? ((["boss_slayer", "crit_precision", "mana_surge", "aegis_focus"].includes(String(b.stance)) ? String(b.stance) : drill?.recommendedStance) as CombatStanceId | undefined)
              : qs.kind === "boss_shadow" ? (st.correct === st.total ? "boss_slayer" : undefined) : "mana_surge",
          });
          pushXp(usr.id, "training_camp_drill", out.session.xpAwarded + out.petXpAdded, courseId);
          qs.passed = st.scorePct >= 60;
          return withoutAnswerKeys(out);
        }
        if (qs.kind === "constellation_boost") {
          const out = trainingCamp.boostConstellationNode({ studentId: usr.id, courseId, nodeId: ref, scorePct: st.scorePct, avgResponseSec: st.avgResponseSec }, courses, progress, gamify);
          pushXp(usr.id, "constellation_star_boost", out.session.xpAwarded, ref);
          qs.passed = out.goldenAligned;
          return withoutAnswerKeys(out);
        }
        if (qs.kind === "constellation_test_out") {
          const out = trainingCamp.testOutConstellationNode({ studentId: usr.id, courseId, nodeId: ref, scorePct: st.scorePct, courses, progress });
          if (out.passed) {
            pushXp(usr.id, "constellation_test_out", out.xpAwarded, ref);
            dualPetsAndSeason.recordMasteryGain(usr.id, out.xpAwarded, mistakes);
          }
          qs.passed = out.passed;
          return withoutAnswerKeys(out);
        }
        if (qs.kind === "internship_defense") {
          const en = internships.enrollment(ref)!, it = internships.internship(en.internshipId)!;
          // the world may have moved since the fight began (already passed, accepted, a new required task):
          // a late finish must not undo "completed" or award the result twice
          if (en.status !== "active" || !progressOf(it, en, internships.submissionsOf(en.id)).allStagesDone) {
            qs.passed = null; // not a lost fight: it must not start the retry wait (cooldownLeftMs counts only passed === false)
            return { passed: false, counted: false, scorePct: st.scorePct, requiredPct: it.defense.passPct, status: en.status, message: "Этот бой больше не засчитывается: стажировка ушла вперёд, пока он шёл." };
          }
          const pass = st.scorePct >= it.defense.passPct;
          const next: Enrollment = { ...en, defense: { attempts: en.defense.attempts + 1, lastFailedAt: pass ? null : Date.now(), passedAt: pass ? Date.now() : en.defense.passedAt, scorePct: st.scorePct }, status: pass ? "defense_passed" : en.status };
          internships.putEnrollment(next);
          qs.passed = pass;
          return { passed: pass, scorePct: st.scorePct, requiredPct: it.defense.passPct, status: next.status,
            message: pass ? "Босс повержен. Теперь куратор примет результат." : "Пока нет. Пересмотрите свою работу и возвращайтесь через несколько минут." };
        }
        if (qs.kind === "mistake_boss") {
          // item ids are mistake ids; too-fast right answers were turned into -1 by the session
          const answersByMistakeId = Object.fromEntries(qs.items.map((it, i) => [it.id, st.counted[i]!]));
          const out = dualPetsAndSeason.fightMistakeBoss(usr.id, mistakes, { answersByMistakeId });
          qs.passed = out.victory;
          if (!out.victory) return { ...out, dualPets: publicDualPets(out.dualPets) };
          const signedTrophy = trophyCard(usr.id, "course-math-5", "mistake-boss:victory", {
            id: "mistake-boss-trophy",
            title: out.trophyEarned?.titleRu ?? "Трофей Укротителя Тени Ошибок",
          }, { rarity: "rare", mastery: 75, activationLevel: 3 });
          collection.replace(usr.id, signedTrophy);
          const hudBefore = unifiedLoop.getUnifiedHud(usr.id, unifiedDeps);
          if (hudBefore.onboarding.completedSteps.includes("first_lesson_card")) unifiedLoop.completeOnboardingStep(usr.id, "alchemy_or_pet", unifiedDeps);
          return { ...out, dualPets: publicDualPets(out.dualPets), trophyCard: signedTrophy };
        }
        if (qs.kind === "duel") {
          const out = trainingCamp.playDuel({ duelId: ref, playerId: usr.id, playerName: usr.displayName ?? "Hero", answers: st.counted, elapsedSec: st.elapsedSec });
          pushXp(usr.id, "knowledge_duel_win", out.tokensEarned, out.duel.id);
          qs.passed = out.duel.winnerSide === "challenger";
          return withoutAnswerKeys({ ...out, leaderboard: trainingCamp.duelLeaderboard() });
        }
        // guardian: the hero level is the learner's real level, not a number from the request
        const heroLevel = levelForXp(xpOf(usr.id)).level;
        const out = partnerMissions.fightEntranceGuardian({ userId: usr.id, missionId: ref, answers: st.counted, squadId: typeof b.squadId === "string" && b.squadId.trim() ? b.squadId.trim() : null, heroLevel });
        if (out.guardianDefeated) {
          const hudBefore = unifiedLoop.getUnifiedHud(usr.id, unifiedDeps);
          if (hudBefore.onboarding.completedSteps.includes("creative_sandbox")) unifiedLoop.completeOnboardingStep(usr.id, "partner_mission_guardian", unifiedDeps);
        }
        qs.passed = out.guardianDefeated;
        return withoutAnswerKeys({
          ...out,
          defeated: out.guardianDefeated,
          requiredScore: Math.ceil(out.totalQuestions * 0.66),
          feedback: out.guardianDefeated ? "Страж ворот повержен." : out.gateError ?? "Недостаточно верных ответов.",
          overview: partnerMissions.getOverview(usr.id),
        });
      };
      // Read views: your own data. Staff may look at a learner with ?studentId=. Answer keys never leave the server.
      const campStaff = (usr: User | null | undefined) => !!usr && store.rolesOf(usr.id).some((r) => r.kind === "teacher" || r.kind === "school_admin" || r.kind === "platform_admin");
      const campViewer = (usr: User | null | undefined) => (campStaff(usr) && u.searchParams.get("studentId")) || usr?.id || "default-student";
      if (req.method === "GET" && path === "/training-camp/overview") {
        const user = authed(req);
        const courseId = campCourse(campViewer(user), u.searchParams.get("courseId"));
        return json(res, 200, withoutAnswerKeys(trainingCamp.getOverview(campViewer(user), courseId)));
      }
      if (req.method === "GET" && path === "/training-camp/constellation") {
        const user = authed(req);
        const courseId = campCourse(campViewer(user), u.searchParams.get("courseId"));
        return json(res, 200, withoutAnswerKeys(trainingCamp.buildConstellation(campViewer(user), courseId, courses, progress, gamify)));
      }
      if (req.method === "GET" && path === "/training-camp/duels") {
        const user = authed(req);
        const asked = u.searchParams.get("courseId");
        const own = campCourse(campViewer(user), asked);
        const courseId = asked || own !== LEGACY_CAMP_COURSE ? own : undefined;
        return json(res, 200, withoutAnswerKeys({
          duels: trainingCamp.listDuels(courseId),
          leaderboard: trainingCamp.duelLeaderboard(),
          studentId: campViewer(user),
        }));
      }
      // Scores used to come from the browser. They are now computed by the quiz session (POST /quiz/...).
      if (req.method === "POST" && (path === "/training-camp/complete-drill" || path === "/training-camp/constellation/boost" || /^\/training-camp\/duels\/[^/]+\/play$/.test(path))) {
        return json(res, 410, { error: "USE_QUIZ_SESSION", hint: "POST /quiz/start, then /quiz/:id/answer for each question, then /quiz/:id/finish" });
      }
      if (req.method === "POST" && path === "/training-camp/duels/create") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const courseId = campCourse(user.id, b.courseId);
        const topicTitle = String(b.topicTitle ?? "").slice(0, 120);
        const duelType: DuelType = b.duelType === "squad_clash" ? "squad_clash" : "1v1";
        const challengerSquad = b.challengerSquad ? String(b.challengerSquad).slice(0, 60) : null;
        const opponentId = b.opponentId ? String(b.opponentId) : undefined;
        const opponentName = b.opponentName ? String(b.opponentName).slice(0, 60) : undefined;
        const opponentSquad = b.opponentSquad ? String(b.opponentSquad).slice(0, 60) : null;
        const duel = trainingCamp.createDuel({
          courseId,
          topicTitle,
          duelType,
          challengerId: user.id,
          challengerName: user.displayName ?? "Hero",
          challengerSquad,
          opponentId,
          opponentName,
          opponentSquad,
        });
        return json(res, 201, withoutAnswerKeys({ duel, leaderboard: trainingCamp.duelLeaderboard() }));
      }
      // ---- Server-graded quiz sessions (Camp drills, boss rehearsal, sprint, constellation, test-out, duels, guardians) ----
      if (req.method === "POST" && path === "/quiz/start") {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const kind = String(b.kind) as QuizKind;
        if (!QUIZ_KINDS.includes(kind)) return json(res, 400, { error: "BAD_KIND" });
        const ref = String(b.ref ?? "");
        const courseId = campCourse(user.id, b.courseId);
        const items = quizItemsFor(kind, ref, courseId, user.id);
        if ("error" in items) return json(res, items.error === "NOT_FOUND" ? 404 : 409, items);
        // only a start that is allowed closes the earlier attempt: a refused start changes nothing
        if (EXAM_KINDS.has(kind) && forfeitOpenExam(quizzes, user.id, kind, ref) > 0 && kind === "internship_defense") {
          // an abandoned boss fight with answers is a lost fight: the enrolment's retry wait starts now
          const en = internships.enrollment(ref);
          if (en && en.userId === user.id && en.status === "active") internships.putEnrollment({ ...en, defense: { ...en.defense, attempts: en.defense.attempts + 1, lastFailedAt: Date.now() } });
        }
        if (!items.length) return json(res, 404, { error: "NO_QUESTIONS" });
        if (kind === "guardian") {
          // the level gate is checked before the fight, not after the learner has answered
          const need = partnerMissions.getMission(ref)?.minHeroLevel ?? 0;
          const level = levelForXp(xpOf(user.id)).level;
          if (level < need) return json(res, 403, { error: "LEVEL_LOCKED", needLevel: need, level });
        }
        if (EXAM_KINDS.has(kind)) {
          const wait = cooldownLeftMs(quizzes, user.id, kind, ref);
          if (wait > 0) return json(res, 429, { error: "COOLDOWN", retryInSec: Math.ceil(wait / 1000) });
        }
        const s = startQuiz(quizzes, { userId: user.id, kind, ref, courseId, items });
        return json(res, 201, { sessionId: s.id, kind, ref, questions: publicQuestions(s), total: s.items.length });
      }
      const quizM = /^\/quiz\/([0-9a-f]{24})\/(answer|finish)$/.exec(path);
      if (req.method === "POST" && quizM) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const qs = quizzes.get(quizM[1]!);
        if (!qs || qs.userId !== user.id) return json(res, 404, { error: "NO_SUCH_SESSION" });
        if (quizM[2] === "answer") {
          const out = answerQuestion(qs, String(b.questionId ?? ""), Number(b.index));
          if ("error" in out) return json(res, out.error === "NO_SUCH_QUESTION" ? 404 : out.error === "BAD_OPTION" ? 400 : 409, out);
          // the internship defense is an exam on the company's own fixed questions: no right answer, and not
          // even right/wrong, until the end — otherwise one try teaches the whole key for the next one
          if (qs.kind === "internship_defense") return json(res, 200, { answered: out.answered, total: out.total });
          return json(res, 200, out);
        }
        const stats = finishSession(qs);
        if ("error" in stats) return json(res, 409, stats);
        return json(res, 200, { stats: { ...stats, counted: undefined }, ...applyQuizResult(qs, stats, user) });
      }
      // Public check of a signed report: the signature AND that the stored content still matches it. Shows only what the report itself states.
      const vr = /^\/verify\/internship-report\/([^/]+)$/.exec(path);
      if (req.method === "GET" && vr) {
        const r = internships.reportById(vr[1]!);
        const v = verifyReport(r);
        if (!v.valid || !r?.snapshot || !r.signature) return json(res, 200, { valid: false, reason: v.reason ?? "NOT_FOUND" });
        return json(res, 200, { valid: true, company: r.snapshot.internship.companyName, internship: r.snapshot.internship.title, intern: r.snapshot.intern.name, defensePassed: !!r.snapshot.defense.passedAt, tasksAccepted: r.snapshot.stats.accepted, tasksTotal: r.snapshot.stats.total, signedBy: r.signature.signedByName, signedAt: r.signature.signedAt, hash: r.hash, keyId: r.signature.keyId });
      }
      // ---- Company internships (docs/ADR-INTERNSHIPS.md) ----
      if (path === "/internships" || path.startsWith("/internships/") || path.startsWith("/internship-files/") || path === "/me/internships" || path.startsWith("/me/internships/")) {
        const user = authed(req);
        if (!user) return json(res, 401, { error: "UNAUTHORIZED" });
        const roles = store.rolesOf(user.id);
        const isAdmin = roles.some((r) => r.kind === "platform_admin");
        const canCreate = isAdmin || roles.some((r) => r.kind === "sponsor");
        const rosterOf = () => { const st = schools.schoolStudentByUserId(user.id); return st ? { schoolId: st.schoolId, ageBand: st.ageBand } : null; };
        const nameOf = (id: string) => store.userById(id)?.displayName ?? "—";
        /** what a non-curator may see of an internship: no defense answers, no task bodies of locked stages */
        const summary = (i: Internship) => ({ id: i.id, companyName: i.companyName, title: i.title, brief: i.brief, status: i.status, audience: i.audience, rewards: i.rewards,
          stages: i.stages.map((x) => ({ id: x.id, title: x.title, dueDays: x.dueDays, prize: x.prize, tasks: x.tasks.filter((t) => t.scope === "common").length })),
          defense: { bossName: i.defense.bossName, passPct: i.defense.passPct, questions: i.defense.questions.length } });
        const getI = (id: string) => internships.internship(id);
        /** Roster (school) learners need the school's ai_usage consent before anything goes to an external model — the same gate as the tutor. */
        const schoolAiOk = (uid: string) => !schools.schoolStudentByUserId(uid) || hasActiveConsent(schools, uid, "ai_usage");
        const internAiAllowed = (en: Enrollment) => !!en.ai?.consent && schoolAiOk(en.userId);
        /** A school internship lets a company see that school's learners, so only the school (its admin) or a platform admin may name a school. */
        const maySchool = (i: Internship) => i.audience.kind !== "school" || isAdmin || roles.some((r) => r.kind === "school_admin" && r.scope.schoolId === (i.audience as { schoolId: string }).schoolId);

        if (req.method === "POST" && path === "/internships") {
          if (!canCreate) return json(res, 403, { error: "FORBIDDEN" });
          const built = buildInternship(user.id, b);
          if ("error" in built) return json(res, 400, built);
          if (!maySchool(built)) return json(res, 403, { error: "SCHOOL_CONSENT_REQUIRED" });
          internships.putInternship(built);
          audit.add({ actorId: user.id, action: "internship.create", targetType: "internship", targetId: built.id, meta: {} });
          return json(res, 201, { internship: built });
        }
        if (req.method === "GET" && path === "/internships") {
          const mine = canCreate ? internships.allInternships().filter((i) => isCurator(i, user.id, isAdmin)) : [];
          const open = internships.allInternships().filter((i) => i.status === "open").map((i) => ({ ...summary(i), eligibility: eligibility(i, user, rosterOf()), enrolled: !!internships.enrollmentOf(i.id, user.id) }));
          return json(res, 200, { open, managed: mine });
        }
        // chat moderation (platform admin): held messages and the reported ones
        if (req.method === "GET" && path === "/internships/messages/attention") {
          if (!isAdmin) return json(res, 403, { error: "FORBIDDEN" });
          const all = internships.allInternships().flatMap((it2) => internships.enrollmentsOf(it2.id).flatMap((en) => internships.messagesOf(en.id).filter((m) => m.status === "held" || m.reported || m.flags.includes("self_harm")).map((m) => ({ ...m, internshipId: it2.id, internship: it2.title }))));
          return json(res, 200, { messages: all });
        }
        const mod = /^\/internships\/messages\/([^/]+)\/moderate$/.exec(path);
        if (req.method === "POST" && mod) {
          if (!isAdmin) return json(res, 403, { error: "FORBIDDEN" });
          const m = internships.message(mod[1]!);
          if (!m) return json(res, 404, { error: "NOT_FOUND" });
          const action = String(b.action ?? "");
          if (action !== "release" && action !== "reject") return json(res, 400, { error: "BAD_ACTION" });
          internships.putMessage({ ...m, status: action === "release" ? "released" : "rejected" });
          audit.add({ actorId: user.id, action: `internship.message_${action}`, targetType: "message", targetId: m.id, meta: {} });
          return json(res, 200, { status: action === "release" ? "released" : "rejected" });
        }
        const fl = /^\/internship-files\/([^/]+)\/link$/.exec(path);
        if (fl && req.method === "GET") {
          const sub = internships.submission(decodeURIComponent(fl[1]!));
          const en = sub && internships.enrollment(sub.enrollmentId);
          const it = en && getI(en.internshipId);
          if (!sub?.file || !en || !it || !(en.userId === user.id || isCurator(it, user.id, isAdmin))) return json(res, 404, { error: "NOT_FOUND" });
          return json(res, 200, { url: signedMediaPath(`if-${sub.id}`, user.id).replace(/^\/media\/if-/, "/internship-file/"), name: sub.file.name, bytes: sub.file.bytes, ttlSeconds: 7200 });
        }
        const im = /^\/internships\/([^/]+)(?:\/(publish|close|curators|private-tasks|enroll|review|submissions\/([^/]+)\/(?:review|ai\/draft)|enrollments\/([^/]+)\/(?:accept|messages(?:\/[^/]+\/report)?|report(?:\/review)?)))?$/.exec(path);
        /** one chat thread (intern ↔ curators): read, write, report. Same rules for both sides. */
        const chatHandler = (it: Internship, en: Enrollment, reportId?: string) => {
          if (!chatAllowed(it)) return json(res, 403, { error: "CHAT_NOT_AVAILABLE" });
          const all = internships.messagesOf(en.id);
          if (req.method === "GET") return json(res, 200, { messages: visibleMessages(all, user.id), names: { [en.userId]: nameOf(en.userId) }, closed: en.status === "completed" });
          if (req.method === "POST" && reportId) {
            const m = internships.message(reportId);
            if (!m || m.enrollmentId !== en.id) return json(res, 404, { error: "NOT_FOUND" });
            internships.putMessage({ ...m, reported: true });
            return json(res, 200, { reported: true });
          }
          if (req.method === "POST") {
            const sent = all.filter((m) => m.authorUserId === user.id && Date.now() - m.at < 3600_000).length;
            const out = postInternMessage(it, en, user.id, b.body, sent);
            if ("error" in out) return json(res, out.error === "RATE_LIMITED" ? 429 : out.error === "CLOSED" ? 409 : 400, out);
            internships.putMessage(out);
            return json(res, 201, { message: visibleMessages([out], user.id)[0], held: out.status === "held" });
          }
          return json(res, 404, { error: "NO_ROUTE" });
        };
        if (im) {
          const it = getI(decodeURIComponent(im[1]!));
          if (!it) return json(res, 404, { error: "NOT_FOUND" });
          const action = im[2];
          const curator = isCurator(it, user.id, isAdmin);
          if (!curator && it.status === "draft") return json(res, 404, { error: "NOT_FOUND" }); // a draft is the company's own
          if (req.method === "GET" && !action) return json(res, 200, { internship: curator ? it : { ...summary(it), eligibility: eligibility(it, user, rosterOf()), enrolled: !!internships.enrollmentOf(it.id, user.id) } });
          if (req.method === "PUT" && !action) {
            if (!curator) return json(res, 403, { error: "FORBIDDEN" });
            if (it.status !== "draft") return json(res, 409, { error: "ONLY_DRAFT_EDITABLE" });
            const built = buildInternship(user.id, b, Date.now(), it);
            if ("error" in built) return json(res, 400, built);
            if (!maySchool(built)) return json(res, 403, { error: "SCHOOL_CONSENT_REQUIRED" });
            internships.putInternship(built); return json(res, 200, { internship: built });
          }
          if (req.method === "POST" && (action === "publish" || action === "close")) {
            if (!curator) return json(res, 403, { error: "FORBIDDEN" });
            if (action === "publish" && (!it.defense.questions.length)) return json(res, 409, { error: "DEFENSE_QUESTIONS_REQUIRED" });
            internships.putInternship({ ...it, status: action === "publish" ? "open" : "closed", updatedAt: Date.now() });
            return json(res, 200, { status: action === "publish" ? "open" : "closed" });
          }
          if (req.method === "POST" && action === "curators") {
            if (!(isAdmin || it.ownerUserId === user.id)) return json(res, 403, { error: "FORBIDDEN" });
            const cu = store.userById(String(b.userId ?? ""));
            if (!cu) return json(res, 404, { error: "NO_SUCH_USER" });
            internships.putInternship({ ...it, curatorIds: [...new Set([...it.curatorIds, cu.id])], updatedAt: Date.now() });
            return json(res, 200, { curatorIds: [...new Set([...it.curatorIds, cu.id])] });
          }
          if (req.method === "POST" && action === "private-tasks") {
            if (!curator) return json(res, 403, { error: "FORBIDDEN" });
            const en = internships.enrollmentOf(it.id, String(b.userId ?? ""));
            const stage = it.stages.find((x) => x.id === String(b.stageId ?? ""));
            if (!en || !stage) return json(res, 404, { error: "NOT_FOUND" });
            // after the boss (or acceptance) the result is fixed: a new required task would reopen a stage nobody can finish
            if (en.status !== "active") return json(res, 409, { error: "NOT_ACTIVE" });
            const tmp = buildInternship(user.id, { ...it, stages: [{ id: stage.id, title: stage.title, tasks: [{ title: b.title, description: b.description, required: b.required, criteria: b.criteria, submit: b.submit }] }] }, Date.now(), it);
            if ("error" in tmp) return json(res, 400, tmp);
            const task = { ...tmp.stages[0]!.tasks[0]!, id: internshipId(), scope: "private" as const, assigneeId: en.userId };
            internships.putInternship({ ...it, stages: it.stages.map((x) => x.id === stage.id ? { ...x, tasks: [...x.tasks, task] } : x), updatedAt: Date.now() });
            return json(res, 201, { task });
          }
          if (req.method === "POST" && action === "enroll") {
            if (it.status !== "open") return json(res, 409, { error: "NOT_OPEN" });
            const el = eligibility(it, user, rosterOf());
            if (!el.ok) return json(res, 403, { error: el.reason });
            const have = internships.enrollmentOf(it.id, user.id);
            if (have) return json(res, 200, { enrollment: have });
            const en: Enrollment = { id: internshipId(), internshipId: it.id, userId: user.id, startedAt: Date.now(), status: "active", defense: { attempts: 0, lastFailedAt: null, passedAt: null, scorePct: null }, acceptedBy: null, completedAt: null };
            internships.putEnrollment(en);
            return json(res, 201, { enrollment: en });
          }
          if (req.method === "GET" && action === "review") {
            if (!curator) return json(res, 403, { error: "FORBIDDEN" });
            const interns = internships.enrollmentsOf(it.id).map((en) => {
              const subs = internships.submissionsOf(en.id);
              const prog = progressOf(it, en, subs);
              const pending = subs.filter((x) => x.status === "submitted").map((x) => ({ ...x, taskTitle: it.stages.flatMap((st) => st.tasks).find((t) => t.id === x.taskId)?.title ?? "" }));
              return { enrollmentId: en.id, userId: en.userId, name: nameOf(en.userId), status: en.status, percent: prog.percent, defense: en.defense, overdue: prog.stages.some((x) => x.overdue), pending, assistantLog: (en.ai?.log ?? []).slice(-10) };
            });
            return json(res, 200, { internship: { id: it.id, title: it.title }, interns });
          }
          const dr = /^submissions\/([^/]+)\/ai\/draft$/.exec(action ?? "");
          if (req.method === "POST" && dr) {
            if (!curator) return json(res, 403, { error: "FORBIDDEN" });
            const sub = internships.submission(dr[1]!);
            const en = sub && internships.enrollment(sub.enrollmentId);
            const task = sub && it.stages.flatMap((st) => st.tasks).find((t) => t.id === sub.taskId);
            if (!sub || !en || en.internshipId !== it.id || !task) return json(res, 404, { error: "NOT_FOUND" });
            if (!takeQuota(`draft:${user.id}`, AI_DRAFTS_PER_DAY)) return json(res, 429, { error: "AI_QUOTA" });
            const draft = await draftReview(task, sub, internAiAllowed(en));
            return json(res, 200, { draft: { ...draft, modelUsed: draft.source === "model" }, note: internAiAllowed(en) ? null : en.ai?.consent ? "Школа стажёра не дала согласия на ИИ, поэтому черновик собран по простым правилам." : "Стажёр не согласился на внешнюю модель, поэтому черновик собран по простым правилам." });
          }
          const rv = /^submissions\/([^/]+)\/review$/.exec(action ?? "");
          if (req.method === "POST" && rv) {
            if (!curator) return json(res, 403, { error: "FORBIDDEN" });
            const sub = internships.submission(rv[1]!);
            const en = sub && internships.enrollment(sub.enrollmentId);
            if (!sub || !en || en.internshipId !== it.id) return json(res, 404, { error: "NOT_FOUND" });
            const out = reviewWork(it, sub, internships.submissionsOf(en.id), user.id, b);
            if ("error" in out) return json(res, out.error === "BAD_STATUS" || out.error === "COMMENT_REQUIRED" ? 400 : 409, out);
            internships.putSubmission(out);
            return json(res, 200, { submission: out });
          }
          const chatM = /^enrollments\/([^/]+)\/messages(?:\/([^/]+)\/report)?$/.exec(action ?? "");
          if (chatM) {
            if (!curator) return json(res, 403, { error: "FORBIDDEN" });
            const en = internships.enrollment(chatM[1]!);
            if (!en || en.internshipId !== it.id) return json(res, 404, { error: "NOT_FOUND" });
            return chatHandler(it, en, chatM[2]);
          }
          const repM = /^enrollments\/([^/]+)\/report(\/review)?$/.exec(action ?? "");
          if (repM) {
            if (!curator) return json(res, 403, { error: "FORBIDDEN" });
            const en = internships.enrollment(repM[1]!);
            if (!en || en.internshipId !== it.id) return json(res, 404, { error: "NOT_FOUND" });
            const rep = internships.reportOf(en.id);
            // drafts are the intern's own; the curator sees a report once it is sent
            if (req.method === "GET") return json(res, 200, { report: rep && rep.status !== "draft" ? rep : null, form: rep ? formById(rep.formId) ?? null : null, intern: nameOf(en.userId) });
            if (req.method === "POST" && repM[2]) {
              if (!rep || rep.status !== "submitted") return json(res, 409, { error: "NOT_SUBMITTED" });
              const act = String(b.action ?? "");
              if (act === "return") {
                const comment = String(b.comment ?? "").trim().slice(0, 2000);
                if (!comment) return json(res, 400, { error: "COMMENT_REQUIRED" });
                const next = { ...rep, status: "returned" as const, returnComment: comment, updatedAt: Date.now() };
                internships.putReport(next); return json(res, 200, { report: next });
              }
              if (act === "sign") {
                const signature = signReport(rep, user.id, user.displayName ?? "Curator");
                const next = { ...rep, status: "signed" as const, signature, returnComment: null, updatedAt: Date.now() };
                internships.putReport(next);
                audit.add({ actorId: user.id, action: "internship.report_sign", targetType: "report", targetId: rep.id, meta: { internshipId: it.id } });
                return json(res, 200, { report: next });
              }
              return json(res, 400, { error: "BAD_ACTION" });
            }
          }
          const ac = /^enrollments\/([^/]+)\/accept$/.exec(action ?? "");
          if (req.method === "POST" && ac) {
            if (!curator) return json(res, 403, { error: "FORBIDDEN" });
            const en = internships.enrollment(ac[1]!);
            if (!en || en.internshipId !== it.id) return json(res, 404, { error: "NOT_FOUND" });
            if (en.status !== "defense_passed") return json(res, 409, { error: "DEFENSE_NOT_PASSED" });
            const done: Enrollment = { ...en, status: "completed", acceptedBy: user.id, completedAt: Date.now() };
            internships.putEnrollment(done);
            const card = trophyCard(en.userId, `internship-${it.id}`, `internship:${it.id}`, { id: `internship-${it.id}`, title: it.rewards.cardTitle }, { rarity: "epic", mastery: 90, activationLevel: 4 });
            collection.replace(en.userId, card);
            pushXp(en.userId, "internship_complete", 200, it.id);
            audit.add({ actorId: user.id, action: "internship.accept", targetType: "enrollment", targetId: en.id, meta: { internshipId: it.id } });
            return json(res, 200, { enrollment: done, card, prizes: it.rewards.prizes });
          }
        }
        if (req.method === "GET" && path === "/me/internships") {
          return json(res, 200, { enrollments: internships.enrollmentsOfUser(user.id).map((en) => {
            const it = getI(en.internshipId)!; const prog = progressOf(it, en, internships.submissionsOf(en.id));
            return { enrollmentId: en.id, internshipId: it.id, title: it.title, companyName: it.companyName, status: en.status, percent: prog.percent };
          }) });
        }
        const me = /^\/me\/internships\/([^/]+)(?:\/tasks\/([^/]+)\/submit|\/messages(?:\/([^/]+)\/report)?|\/report(?:\/submit)?|\/ai\/(?:consent|ask|nudges))?$/.exec(path);
        if (me) {
          const en = internships.enrollment(decodeURIComponent(me[1]!));
          const it = en && getI(en.internshipId);
          if (!en || !it || en.userId !== user.id) return json(res, 404, { error: "NOT_FOUND" });
          if (/\/ai\/(consent|ask|nudges)$/.test(path)) {
            const act = path.slice(path.lastIndexOf("/") + 1);
            const aiOn = internAiProvider() !== null;
            if (act === "nudges" && req.method === "GET") return json(res, 200, { nudges: nudgesFor(it, en, internships.submissionsOf(en.id)), model: { available: aiOn && schoolAiOk(en.userId), consent: !!en.ai?.consent, schoolConsentMissing: !schoolAiOk(en.userId) } });
            if (act === "consent" && req.method === "POST") {
              const allow = b.allow === true;
              // a school learner's own tick is not enough: the school's ai_usage consent comes first, as for the tutor
              if (allow && !schoolAiOk(en.userId)) return json(res, 403, { error: "AI_CONSENT_REQUIRED" });
              internships.putEnrollment({ ...en, ai: { consent: allow, consentedAt: allow ? Date.now() : null, log: en.ai?.log ?? [] } });
              return json(res, 200, { consent: allow });
            }
            if (act === "ask" && req.method === "POST") {
              const q = String(b.question ?? "").trim();
              if (!q) return json(res, 400, { error: "EMPTY" });
              if (q.length > AI_QUESTION_MAX) return json(res, 400, { error: "TOO_LONG" });
              if (en.status === "completed" || en.status === "withdrawn") return json(res, 409, { error: "CLOSED" });
              const taskId = b.taskId ? String(b.taskId) : null;
              const ctx = contextFor(it, en, internships.submissionsOf(en.id), taskId);
              if (!ctx) return json(res, 404, { error: "NO_SUCH_TASK" });
              if (!takeQuota(`ask:${en.id}`, AI_ASKS_PER_DAY)) return json(res, 429, { error: "AI_QUOTA" });
              const out = await askAssistant(q, ctx, internAiAllowed(en));
              const fresh = internships.enrollment(en.id) ?? en; // consent may have changed during the call
              const turn = { at: Date.now(), taskId, q, a: out.answer.slice(0, AI_ANSWER_MAX), source: out.source };
              internships.putEnrollment({ ...fresh, ai: { consent: !!fresh.ai?.consent, consentedAt: fresh.ai?.consentedAt ?? null, log: [...(fresh.ai?.log ?? []), turn].slice(-AI_LOG_KEEP) } });
              return json(res, 200, { answer: turn.a, source: turn.source, left: undefined });
            }
            return json(res, 405, { error: "METHOD_NOT_ALLOWED" });
          }
          if (path.includes("/messages")) return chatHandler(it, en, me[3]);
          const subs = internships.submissionsOf(en.id);
          if (/\/report(\/submit)?$/.test(path)) {
            const cur = internships.reportOf(en.id);
            if (req.method === "GET") return json(res, 200, { forms: formsMeta(), report: cur ?? null, preview: buildSnapshot(it, en, subs, nameOf(user.id)), canSubmit: canSubmitReport(it, en, subs) });
            if (req.method === "PUT") {
              const form = formById(String(b.formId ?? cur?.formId ?? ""));
              if (!form) return json(res, 400, { error: "UNKNOWN_FORM" });
              if (cur && (cur.status === "submitted" || cur.status === "signed")) return json(res, 409, { error: "LOCKED" });
              const cs = cleanSections(form, b.sections);
              if ("error" in cs) return json(res, 400, cs);
              const next = { ...(cur ?? newReport(en, form.id, {})), formId: form.id, sections: cs.sections, updatedAt: Date.now() };
              internships.putReport(next);
              return json(res, 200, { report: next });
            }
            if (req.method === "POST") {
              if (!cur) return json(res, 400, { error: "NOT_SUBMITTED" });
              if (cur.status === "submitted" || cur.status === "signed") return json(res, 409, { error: "LOCKED" });
              const form = formById(cur.formId)!;
              const miss = missingRequired(form, cur.sections);
              if (miss.length) return json(res, 400, { error: "MISSING_SECTIONS", sections: miss });
              if (!canSubmitReport(it, en, subs)) return json(res, 409, { error: "STAGES_NOT_DONE" });
              const snapshot = buildSnapshot(it, en, subs, nameOf(user.id));
              const version = cur.version + 1;
              const next = { ...cur, snapshot, version, status: "submitted" as const, returnComment: null, submittedAt: Date.now(), hash: reportHash(cur.formId, cur.sections, snapshot, version), updatedAt: Date.now() };
              internships.putReport(next);
              return json(res, 200, { report: next });
            }
          }
          if (req.method === "GET" && !me[2]) {
            const prog = progressOf(it, en, subs);
            const visible = new Set(prog.stages.flatMap((x) => x.tasks.map((t) => t.id)));
            return json(res, 200, { internship: summary(it), enrollment: en, progress: prog, defense: defenseState(it, en, subs), submissions: subs.filter((x) => visible.has(x.taskId)) });
          }
          if (req.method === "POST" && me[2]) {
            // a file result is created only by the upload route (bytes received and checked by the server);
            // here only link/text, and nothing the client sends can set the stored file record
            if (b.kind === "file") return json(res, 400, { error: "USE_UPLOAD" });
            const out = submitWork(it, en, subs, decodeURIComponent(me[2]), { kind: b.kind, content: b.content, note: b.note });
            if ("error" in out) return json(res, out.error === "NO_SUCH_TASK" ? 404 : out.error === "STAGE_LOCKED" || out.error === "WAITING_FOR_REVIEW" || out.error === "ALREADY_ACCEPTED" || out.error === "NOT_ACTIVE" ? 409 : 400, out);
            internships.putSubmission(out);
            return json(res, 201, { submission: out });
          }
        }
        return json(res, 404, { error: "NO_ROUTE" });
      }
      // ---- Hero's Path, Dungeon Floor & Arena Architect (#/campaign-architect) ----
      if (req.method === "GET" && path === "/campaign-architect/overview") {
        const courseId = u.searchParams.get("courseId") ? String(u.searchParams.get("courseId")) : undefined;
        return json(res, 200, campaignArchitect.getOverview(courseId));
      }
      if (req.method === "POST" && path === "/campaign-architect/hero-paths/save") {
        const title = String(b.title ?? "").trim();
        if (!title) return json(res, 400, { error: "TITLE_REQUIRED" });
        const saved = campaignArchitect.saveHeroPath({
          id: typeof b.id === "string" ? b.id : undefined,
          courseId: typeof b.courseId === "string" ? b.courseId : undefined,
          title,
          subtitle: typeof b.subtitle === "string" ? b.subtitle : undefined,
          themeStyle: typeof b.themeStyle === "string" ? (b.themeStyle as any) : undefined,
          difficultyTier: typeof b.difficultyTier === "string" ? (b.difficultyTier as any) : undefined,
          nodes: Array.isArray(b.nodes) ? (b.nodes as any) : undefined,
          edges: Array.isArray(b.edges) ? (b.edges as any) : undefined,
        });
        const simulation = campaignArchitect.simulateHeroPath(saved.id);
        return json(res, 200, {
          heroPath: saved,
          simulation,
          overview: campaignArchitect.getOverview(),
        });
      }
      if (req.method === "POST" && /^\/campaign-architect\/hero-paths\/[^/]+\/simulate$/.test(path)) {
        const [, , , campaignId] = path.split("/");
        const simulation = campaignArchitect.simulateHeroPath(campaignId ?? "");
        return json(res, 200, { simulation });
      }
      if (req.method === "POST" && path === "/campaign-architect/dungeons/save") {
        const title = String(b.title ?? "").trim();
        if (!title) return json(res, 400, { error: "TITLE_REQUIRED" });
        const saved = campaignArchitect.saveDungeon({
          id: typeof b.id === "string" ? b.id : undefined,
          courseId: typeof b.courseId === "string" ? b.courseId : undefined,
          title,
          biomeStyle: typeof b.biomeStyle === "string" ? (b.biomeStyle as any) : undefined,
          floorsCount: b.floorsCount !== undefined ? Number(b.floorsCount) : undefined,
          partySizeRecommended: b.partySizeRecommended !== undefined ? Number(b.partySizeRecommended) : undefined,
          modifiers: Array.isArray(b.modifiers) ? (b.modifiers as any) : undefined,
          rooms: Array.isArray(b.rooms) ? (b.rooms as any) : undefined,
        });
        return json(res, 200, {
          dungeon: saved,
          overview: campaignArchitect.getOverview(),
        });
      }
      if (req.method === "POST" && path === "/campaign-architect/arenas/save") {
        const title = String(b.title ?? "").trim();
        if (!title) return json(res, 400, { error: "TITLE_REQUIRED" });
        const saved = campaignArchitect.saveArena({
          id: typeof b.id === "string" ? b.id : undefined,
          title,
          arenaMode: typeof b.arenaMode === "string" ? (b.arenaMode as any) : undefined,
          environmentStyle: typeof b.environmentStyle === "string" ? (b.environmentStyle as any) : undefined,
          roundsCount: b.roundsCount !== undefined ? Number(b.roundsCount) : undefined,
          timePerQuestionSec: b.timePerQuestionSec !== undefined ? Number(b.timePerQuestionSec) : undefined,
          hazardRule: typeof b.hazardRule === "string" ? (b.hazardRule as any) : undefined,
          allowedMechanics: Array.isArray(b.allowedMechanics) ? (b.allowedMechanics as any) : undefined,
          allowStancesAndPotions: b.allowStancesAndPotions !== undefined ? Boolean(b.allowStancesAndPotions) : undefined,
          prizePoolTokens: b.prizePoolTokens !== undefined ? Number(b.prizePoolTokens) : undefined,
          trophyTitle: typeof b.trophyTitle === "string" ? b.trophyTitle : undefined,
        });
        let spawnedDuel = null;
        if (b.spawnChallenge) {
          const user = authed(req);
          const duelType: DuelType = saved.arenaMode === "squad_clash_4v4" || saved.arenaMode === "class_battle_royale" ? "squad_clash" : "1v1";
          spawnedDuel = trainingCamp.createDuel({
            courseId: typeof b.courseId === "string" ? b.courseId : "course-math-5",
            topicTitle: `${saved.title} · ${saved.trophyTitle}`,
            duelType,
            challengerId: user?.id ?? "arena-architect-host",
            challengerName: user?.displayName ?? "Архитектор Арены",
            challengerSquad: duelType === "squad_clash" ? "Гвардия Архитектора" : null,
          });
        }
        return json(res, 200, {
          arena: saved,
          spawnedDuel,
          overview: campaignArchitect.getOverview(),
        });
      }
      // ---- World Forge: Monster, Boss & Loot Editor + Platform Narrative Style / Setting Engine (#/world-forge) ----
      // The app shell needs only the active theme (≈1 KB, not the 16 KB overview), and it rarely changes.
      if (req.method === "GET" && path === "/world-forge/theme") {
        res.setHeader("cache-control", "public, max-age=300");
        return json(res, 200, { activeTheme: worldForge.activeTheme() });
      }
      if (req.method === "GET" && path === "/world-forge/overview") {
        const courseId = u.searchParams.get("courseId") ? String(u.searchParams.get("courseId")) : undefined;
        return json(res, 200, getWorldForgeOverview(worldForge, courseId));
      }
      if (req.method === "POST" && path === "/world-forge/theme/activate") {
        const out = activateNarrativeTheme(worldForge, {
          themeId: String(b.themeId ?? ""),
          title: typeof b.title === "string" ? b.title : undefined,
          subtitle: typeof b.subtitle === "string" ? b.subtitle : undefined,
          narratorTone: typeof b.narratorTone === "string" ? b.narratorTone : undefined,
          palette: b.palette && typeof b.palette === "object" ? (b.palette as any) : undefined,
          lexicon: b.lexicon && typeof b.lexicon === "object" ? (b.lexicon as any) : undefined,
          customPatch: b.customPatch && typeof b.customPatch === "object" ? (b.customPatch as any) : undefined,
        });
        if ("error" in out) return json(res, 400, out);
        return json(res, 200, { ...out, overview: getWorldForgeOverview(worldForge) });
      }
      if (req.method === "POST" && path === "/world-forge/monsters/save") {
        const out = saveCustomMonsterBoss(worldForge, b as any);
        if ("error" in out) return json(res, 400, out);
        return json(res, 200, { ...out, overview: getWorldForgeOverview(worldForge) });
      }
      if (req.method === "POST" && path === "/world-forge/loot/save") {
        const out = saveCustomLootItem(worldForge, b as any);
        if ("error" in out) return json(res, 400, out);
        return json(res, 200, { ...out, overview: getWorldForgeOverview(worldForge) });
      }
      if (req.method === "POST" && /^\/world-forge\/monsters\/[^/]+\/simulate-drops$/.test(path)) {
        const [, , , rawMonsterId] = path.split("/");
        const monsterId = decodeURIComponent(rawMonsterId ?? "");
        const kills = b.kills !== undefined ? Number(b.kills) : 10;
        const seed = typeof b.seed === "string" && b.seed.trim() ? b.seed.trim() : "saitory-sim-v1";
        const out = simulateMonsterDrops(worldForge, monsterId, kills, seed);
        if ("error" in out) return json(res, 404, out);
        return json(res, 200, out);
      }
      if (req.method === "POST" && /^\/world-forge\/monsters\/[^/]+\/spawn-raid$/.test(path)) {
        const [, , , rawMonsterId] = path.split("/");
        const monsterId = decodeURIComponent(rawMonsterId ?? "");
        const user = authed(req);
        const out = spawnMonsterIntoRaid(worldForge, monsterId, {
          userId: user?.id ?? "world-forge-gm",
          userRegion: user?.regionCode,
          store,
          schools,
          courses,
          dungeons,
        });
        if ("error" in out) return json(res, 404, out);
        return json(res, 200, out);
      }
      // ---- Package B: Partner Missions, Multiclass Studio Room, Knowledge Relay, Guilds/Squads & Micro-Freelance Economy (#/partner-missions) ----
      if (req.method === "GET" && path === "/partner-missions/overview") {
        const user = authed(req);
        const qUser = u.searchParams.get("userId");
        const userId = user?.id ?? (qUser && qUser.trim() ? qUser.trim() : "stu-amara-lagos");
        return json(res, 200, withoutAnswerKeys(partnerMissions.getOverview(userId)));
      }
      if (req.method === "POST" && /^\/me\/partner-missions\/[^/]+\/guardian-fight$/.test(path)) {
        return json(res, 410, { error: "USE_QUIZ_SESSION", hint: "POST /quiz/start {kind:'guardian', ref:missionId}" });
      }
      if (req.method === "POST" && /^\/me\/partner-missions\/[^/]+\/submit$/.test(path)) {
        const [, , , rawMissionId] = path.split("/");
        const missionId = decodeURIComponent(rawMissionId ?? "");
        const user = authed(req);
        const userId = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "stu-amara-lagos");
        try {
          const out = partnerMissions.submitPartnerMission({
            userId,
            missionId,
            artifactUri: String(b.artifactUri ?? ""),
            processNotes: String(b.processNotes ?? ""),
            oralDefenseText: String(b.oralDefenseText ?? ""),
          });
          return json(res, 200, {
            ...out,
            ed25519Badge: out.attempt.ed25519Badge,
            badgeVerified: out.ed25519Verified,
            overview: partnerMissions.getOverview(userId),
          });
        } catch (err) {
          return json(res, 400, { error: err instanceof Error ? err.message : "SUBMIT_MISSION_FAILED" });
        }
      }
      if (req.method === "POST" && /^\/me\/scholarships\/[^/]+\/claim$/.test(path)) {
        const [, , , rawPoolId] = path.split("/");
        const poolId = decodeURIComponent(rawPoolId ?? "");
        const user = authed(req);
        const userId = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "stu-amara-lagos");
        try {
          const pool = partnerMissions.claimScholarshipSeat(poolId, userId);
          return json(res, 200, {
            pool,
            grantUsd: 180,
            subscriptionMonthsUnlocked: pool.subscriptionMonthsPerSeat,
            overview: partnerMissions.getOverview(userId),
          });
        } catch (err) {
          return json(res, 400, { error: err instanceof Error ? err.message : "SCHOLARSHIP_CLAIM_FAILED" });
        }
      }
      if (req.method === "POST" && path === "/me/multiclass/update") {
        const user = authed(req);
        const userId = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "stu-amara-lagos");
        const primaryClass = String(b.primaryClass ?? "code_mage") as HeroMulticlassId;
        const secondaryClass = b.secondaryClass ? (String(b.secondaryClass) as HeroMulticlassId) : null;
        const studioRoomTheme = typeof b.studioRoomTheme === "string" ? (b.studioRoomTheme as any) : undefined;
        const displayName = typeof b.displayName === "string" ? b.displayName : undefined;
        const profile = partnerMissions.updateMulticlass({
          userId,
          ...(displayName !== undefined ? { displayName } : {}),
          primaryClass,
          secondaryClass,
          ...(studioRoomTheme !== undefined ? { studioRoomTheme } : {}),
        });
        return json(res, 200, { profile, overview: partnerMissions.getOverview(userId) });
      }
      if (req.method === "POST" && path === "/me/studio-room/place") {
        const user = authed(req);
        const userId = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "stu-amara-lagos");
        const out = partnerMissions.placeStudioExhibit({
          userId,
          slot: (String(b.slot ?? "main_desk") as any),
          title: String(b.title ?? "Авторский проект"),
          projectType: (String(b.projectType ?? b.kind ?? "code_app") as any),
          artifactUri: String(b.artifactUri ?? "https://github.com/example/studio-artifact"),
        });
        return json(res, 200, { ...out, overview: partnerMissions.getOverview(userId) });
      }
      if (req.method === "GET" && path === "/me/studio-room/export") {
        const user = authed(req);
        const qUser = u.searchParams.get("userId");
        const userId = user?.id ?? (qUser && qUser.trim() ? qUser.trim() : "stu-amara-lagos");
        return json(res, 200, partnerMissions.exportStudioPortfolio(userId));
      }
      if (req.method === "POST" && path === "/me/knowledge-relay/advance") {
        const user = authed(req);
        const userId = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "stu-amara-lagos");
        const relay = partnerMissions.advanceKnowledgeRelay({
          seniorUserId: userId,
          ...(typeof b.relayId === "string" ? { relayId: b.relayId } : {}),
          ...(typeof b.topicId === "string" ? { topicId: b.topicId } : {}),
          ...(typeof b.topicTitle === "string" ? { topicTitle: b.topicTitle } : {}),
          ...(typeof b.courseId === "string" ? { courseId: b.courseId } : {}),
          targetStage: (typeof b.targetStage === "string" ? b.targetStage : "passed_on") as any,
          ...(typeof b.explanationTip === "string" ? { explanationTip: b.explanationTip } : {}),
          ...(typeof b.miniTaskPrompt === "string" ? { miniTaskPrompt: b.miniTaskPrompt } : {}),
          ...(typeof b.juniorUserId === "string" ? { juniorUserId: b.juniorUserId } : {}),
          ...(typeof b.juniorName === "string" ? { juniorName: b.juniorName } : {}),
        });
        return json(res, 200, { relay, overview: partnerMissions.getOverview(userId) });
      }
      if (req.method === "POST" && /^\/me\/knowledge-relay\/[^/]+\/verify$/.test(path)) {
        const [, , , rawRelayId] = path.split("/");
        const relayId = decodeURIComponent(rawRelayId ?? "");
        const user = authed(req);
        const userId = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "stu-amara-lagos");
        try {
          const out = partnerMissions.verifyJuniorKnowledgeRelay({
            relayId,
            juniorUserId: typeof b.juniorUserId === "string" ? b.juniorUserId : "stu-tunde-lagos",
            juniorSolution: String(b.juniorSolution ?? "Решение проверено"),
            seniorReviewNote: String(b.seniorReviewNote ?? ""),
          });
          return json(res, 200, {
            ...out,
            dualBonus: out.relay.bonusSummary,
            overview: partnerMissions.getOverview(userId),
          });
        } catch (err) {
          return json(res, 400, { error: err instanceof Error ? err.message : "RELAY_VERIFY_FAILED" });
        }
      }
      if (req.method === "POST" && path === "/me/peer-reviews") {
        const user = authed(req);
        const reviewerUserId = user?.id ?? (typeof b.reviewerId === "string" && b.reviewerId.trim() ? b.reviewerId.trim() : "stu-amara-lagos");
        try {
          const out = partnerMissions.submitPeerReview({
            reviewerUserId,
            ...(typeof b.reviewerName === "string" ? { reviewerName: b.reviewerName } : {}),
            authorUserId: String(b.authorUserId ?? "stu-tunde-lagos"),
            authorName: String(b.authorName ?? "Тимур К."),
            projectTitle: String(b.projectTitle ?? b.artifactTitle ?? "Проектный артефакт"),
            rubricScores: {
              architecture: Number(b.rubricCorrectness ?? 5),
              uxClarity: Number(b.rubricClarity ?? 5),
              originality: Number(b.rubricCreativity ?? 5),
              documentation: 5,
            },
            feedbackText: `${String(b.strengthsNote ?? "")} ${String(b.improvementSuggestion ?? "")}`.trim() || "Отличная архитектура!",
          });
          return json(res, 200, { ...out, overview: partnerMissions.getOverview(reviewerUserId) });
        } catch (err) {
          return json(res, 400, { error: err instanceof Error ? err.message : "PEER_REVIEW_FAILED" });
        }
      }
      if (req.method === "POST" && /^\/me\/guilds\/[^/]+\/join$/.test(path)) {
        const [, , , rawGuildId] = path.split("/");
        const guildId = decodeURIComponent(rawGuildId ?? "");
        const user = authed(req);
        const userId = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "stu-amara-lagos");
        try {
          const guild = partnerMissions.joinGuild(guildId, userId);
          return json(res, 200, { guild, overview: partnerMissions.getOverview(userId) });
        } catch (err) {
          return json(res, 400, { error: err instanceof Error ? err.message : "JOIN_GUILD_FAILED" });
        }
      }
      if (req.method === "POST" && path === "/me/squads/matchmake") {
        const user = authed(req);
        const userId = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "stu-amara-lagos");
        const sq = partnerMissions.matchmakeSquad({
          userId,
          preferredRole: (typeof b.preferredClass === "string" ? b.preferredClass : "code_mage") as HeroMulticlassId,
          timezone: typeof b.timezoneCity === "string" ? b.timezoneCity : "Moscow_UTC+3",
          ...(typeof b.missionId === "string" ? { missionId: b.missionId } : {}),
        });
        return json(res, 200, { squad: sq, overview: partnerMissions.getOverview(userId) });
      }
      if (req.method === "POST" && /^\/me\/squads\/[^/]+\/contributions$/.test(path)) {
        const [, , , rawSquadId] = path.split("/");
        const squadId = decodeURIComponent(rawSquadId ?? "");
        const user = authed(req);
        const userId = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "stu-amara-lagos");
        try {
          const out = partnerMissions.recordSquadContribution({
            squadId,
            memberUserId: userId,
            memberName: user?.displayName ?? (typeof b.userName === "string" ? b.userName : "Алина Орлова"),
            roleClass: (typeof b.roleClass === "string" ? b.roleClass : "code_mage") as HeroMulticlassId,
            timezone: typeof b.timezoneCity === "string" ? b.timezoneCity : "Moscow_UTC+3",
            kind: "code_commit",
            title: String(b.actionSummary ?? "Squad contribution"),
            artifactUri: String(b.artifactDeltaUri ?? "git://commit/delta"),
          });
          return json(res, 200, { squad: out.squad, entry: out.contribution, overview: partnerMissions.getOverview(userId) });
        } catch (err) {
          return json(res, 400, { error: err instanceof Error ? err.message : "CONTRIBUTION_LOG_FAILED" });
        }
      }
      if (req.method === "GET" && /^\/me\/squads\/[^/]+\/overnight-digest$/.test(path)) {
        const [, , , rawSquadId] = path.split("/");
        const squadId = decodeURIComponent(rawSquadId ?? "");
        try {
          return json(res, 200, partnerMissions.buildSquadOvernightDigest(squadId));
        } catch (err) {
          return json(res, 404, { error: err instanceof Error ? err.message : "SQUAD_NOT_FOUND" });
        }
      }
      if (req.method === "POST" && /^\/me\/jams\/[^/]+\/submit$/.test(path)) {
        const [, , , rawJamId] = path.split("/");
        const jamId = decodeURIComponent(rawJamId ?? "");
        const user = authed(req);
        const userId = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "stu-amara-lagos");
        try {
          const jam = partnerMissions.submitJamEntry({
            jamId,
            squadOrUserId: String(b.squadId ?? userId),
            title: String(b.projectTitle ?? "Офлайн-атлас города"),
            artifactUri: String(b.artifactUri ?? "https://example.com/jams/offline-civic-atlas"),
          });
          return json(res, 200, { jam, submission: jam.submissions.at(-1), overview: partnerMissions.getOverview(userId) });
        } catch (err) {
          return json(res, 400, { error: err instanceof Error ? err.message : "JAM_SUBMIT_FAILED" });
        }
      }
      if (req.method === "POST" && path === "/me/freelance/orders") {
        const user = authed(req);
        const userId = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "stu-amara-lagos");
        const order = partnerMissions.createFreelanceOrder({
          studentUserId: userId,
          studentName: user?.displayName ?? (typeof b.userName === "string" ? b.userName : "Алина Орлова"),
          title: String(b.title ?? "Разработка интерактивного модуля"),
          clientName: String(b.clientName ?? "Амина Белова"),
          clientOrg: String(b.clientOrg ?? "Городская студия «Атлас»"),
          budgetUsd: Number(b.budgetUsd ?? 150),
          platformFeePct: b.platformFeePct !== undefined ? Number(b.platformFeePct) : 10,
          workToPayApplied: Boolean(b.workToPayApplied),
        });
        return json(res, 200, { order, overview: partnerMissions.getOverview(userId) });
      }
      if (req.method === "POST" && /^\/me\/freelance\/orders\/[^/]+\/fund-escrow$/.test(path)) {
        const [, , , , rawOrderId] = path.split("/");
        const orderId = decodeURIComponent(rawOrderId ?? "");
        const user = authed(req);
        const userId = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "stu-amara-lagos");
        try {
          const order = partnerMissions.fundFreelanceEscrow(orderId);
          return json(res, 200, { order, overview: partnerMissions.getOverview(userId) });
        } catch (err) {
          return json(res, 400, { error: err instanceof Error ? err.message : "ESCROW_FUND_FAILED" });
        }
      }
      if (req.method === "POST" && /^\/me\/freelance\/orders\/[^/]+\/deliver$/.test(path)) {
        const [, , , , rawOrderId] = path.split("/");
        const orderId = decodeURIComponent(rawOrderId ?? "");
        const user = authed(req);
        const userId = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "stu-amara-lagos");
        try {
          const order = partnerMissions.deliverFreelanceOrder(
            orderId,
            String(b.deliverableUri ?? "https://github.com/example/freelance-deliverable"),
            String(b.deliveryNotes ?? "Артефакт протестирован и проверен ментором"),
          );
          return json(res, 200, { order, overview: partnerMissions.getOverview(userId) });
        } catch (err) {
          return json(res, 400, { error: err instanceof Error ? err.message : "DELIVER_ORDER_FAILED" });
        }
      }
      if (req.method === "POST" && /^\/me\/freelance\/orders\/[^/]+\/release-escrow$/.test(path)) {
        const [, , , , rawOrderId] = path.split("/");
        const orderId = decodeURIComponent(rawOrderId ?? "");
        const user = authed(req);
        const userId = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "stu-amara-lagos");
        try {
          const out = partnerMissions.releaseFreelanceEscrow(orderId);
          return json(res, 200, { order: out.order, profile: out.studentProfile, overview: partnerMissions.getOverview(userId) });
        } catch (err) {
          return json(res, 400, { error: err instanceof Error ? err.message : "RELEASE_ESCROW_FAILED" });
        }
      }
      if (req.method === "GET" && path === "/employer/talent-search") {
        const roleClass = u.searchParams.get("classId") ? String(u.searchParams.get("classId")) : undefined;
        const minCompletedProjects = u.searchParams.get("minProjects") ? Number(u.searchParams.get("minProjects")) : undefined;
        const minReputation = u.searchParams.get("minReputation") ? Number(u.searchParams.get("minReputation")) : undefined;
        return json(
          res,
          200,
          partnerMissions.searchEmployerTalent({
            ...(roleClass !== undefined ? { roleClass } : {}),
            ...(minCompletedProjects !== undefined ? { minCompletedProjects } : {}),
            ...(minReputation !== undefined ? { minReputation } : {}),
          }),
        );
      }
      if (req.method === "POST" && path === "/employer/hire-request") {
        const user = authed(req);
        const userId = user?.id ?? (typeof b.userId === "string" && b.userId.trim() ? b.userId.trim() : "stu-amara-lagos");
        try {
          const hireRequest = partnerMissions.createEmployerHireRequest({
            employerName: String(b.employerName ?? "Технологический партнёр"),
            employerOrg: String(b.employerOrg ?? "Отдел найма партнёра"),
            candidateUserId: String(b.candidateUserId ?? "stu-amara-lagos"),
            roleOffered: String(b.roleOffered ?? "Младший продуктовый инженер"),
            offerType: "internship_fast_track",
            message: String(b.message ?? "Приглашаем на фаст-трек интервью по результатам верифицированных партнёрских миссий."),
          });
          return json(res, 200, { hireRequest, overview: partnerMissions.getOverview(userId) });
        } catch (err) {
          return json(res, 400, { error: err instanceof Error ? err.message : "HIRE_REQUEST_FAILED" });
        }
      }
      if (req.method === "GET" && path === "/analytics/platform-impact") {
        return json(res, 200, partnerMissions.getPlatformImpactMetrics());
      }
      return json(res, 404, { error: path.startsWith("/me/") ? "NO_ROUTE" : "NOT_FOUND" });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "ERR";
      if (msg === "CONSENT_REQUIRED") return json(res, 403, { error: msg });
      if (msg === "ACCOUNT_DISABLED") return json(res, 403, { error: msg, message: "Аккаунт заблокирован. Обратитесь в свою школу." });
      const client = ["AGE_RESTRICTED", "AI_USAGE_CONSENT_REQUIRED", "BAD_AGE_BAND", "BAD_BIRTH_YEAR", "BAD_CODE", "BAD_CREDENTIALS", "BAD_DOC", "BAD_EMAIL", "BAD_ITEM", "BAD_JSON", "BAD_KIND", "BAD_LESSON", "BAD_LESSONS", "BAD_LINK_CODE", "BAD_NAME", "BAD_PRESET", "BAD_REMINDER", "BAD_SIZE", "BAD_THRESHOLD", "BAD_TITLE", "BAD_VIDEO_URL", "BODY_TOO_LARGE", "CODE_EXPIRED", "COURSE_EMPTY", "EMAIL_TAKEN", "EMPTY_QUESTION", "ITEM_LOCKED", "LESSON_LOCKED", "LEVEL_LOCKED", "MISSING_ARTIFACTS", "NOTE_REQUIRED", "NOT_STAFF", "NO_BOOK", "NO_CLASS", "NO_COURSE", "NO_LESSON", "NO_LEVEL", "NO_PACKAGE", "NO_RUBRIC", "NO_SCHOOL", "NO_SECTION", "NO_STUDENT", "NO_UNIT", "OVERSIZE", "PREREQ_NOT_LEVEL", "QUEST_DONE", "ROLE_FORBIDDEN", "ROUTE_UNKNOWN_LEVEL", "WRONG_STEP"].includes(msg) || msg.startsWith("FORBIDDEN");
      if (!/^[A-Z][A-Z0-9_]{0,80}$/.test(msg)) {
        console.error(e);
        return json(res, 500, { error: "INTERNAL" });
      }
      return json(res, client ? 400 : 500, { error: msg });
    }
  });
}
