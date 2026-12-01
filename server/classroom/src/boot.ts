// boot.ts — one place that builds every store and (optionally) attaches Postgres:
// migrate → hydrate → write-through. main.ts and the pg-real integration test
// both use it, so the test exercises exactly the production wiring.
import { makeApi } from "./api";
import type { ServerIdentity } from "./classerver";
import { memStore } from "./store";
import { memCourseStore } from "./courses";
import { memProgressStore } from "./progress";
import { memPackageStore } from "./teacher";
import { memGamifyStore } from "./gamify";
import { memProjectStore } from "./projects";
import { memProgramStore } from "./programs";
import { memGateStore } from "./gates";
import { memArtifactStore } from "./artifacts";
import { memInterestStore } from "./interests";
import { memExamStore } from "./exam";
import { memTrackedStore } from "./tracked";
import { memSignalStore, memRunStore } from "./signals";
import { memReviewPackStore } from "./reviewpacks";
import { memBookStore } from "./books";
import { memUnitStore } from "./bookpipe";
import { memCardStore } from "./bookcards";
import { memAssemblyStore } from "./bookcourse";
import { memTestStore } from "./booktests";
import { memNoteStore } from "./bookauthor";
import { memCertStore } from "./cert";
import { memAuditStore } from "./obs";
import { memSpaceStore } from "./spaces";
import { memAiCallStore } from "./aispace";
import { memSchoolStore } from "./schools";
import { memClassServerStore } from "./classerver";
import { memTutorStore } from "./tutor";
import { memHeroStore } from "./hero";
import { memQuestStore, memCollectionStore, memReminderStore, memMechanicsStore } from "./rpg";
import { memTeamQuestStore } from "./teamquests";
import { memQrCardStore } from "./qrcards";
import { memSquadStore } from "./squad";
import { memDungeonStore } from "./dungeons";
import { memBestiaryStore } from "./bestiary";
import { memMistakeStore } from "./mistakes";
import { memMerchantCampfireStore } from "./merchant-campfire";
import { memCourseImporterStore } from "./course-importer";
import { memUseStore } from "./usepolicy";
import { memMessagingStore } from "./messaging";
import { memPrologueStore } from "./prologue";
import { memGameMasterStore } from "./gamemaster";
import { memTrainingCampStore } from "./training-camp";
import { memCampaignArchitectStore } from "./campaign-architect";
import { memWorldForgeStore } from "./world-forge";
import { memBattleCardStore } from "./battle-cards";
import { memPartnerMissionsStore } from "./partner-missions";
import { hydrate, hydrateCardTrust, hydrateRatings, hydrateSkills, hydrateMiniGames, hydrateInternships, hydratePresenters, hydrateStudio, hydrateCampStars, wireCampStars, hydrateWorkbench, wireWorkbench, hydrateLessonAssets, wireLessonAssets, hydrateLeague, wireLeague, hydrateKnowledge, wireKnowledge, wireInternships, wirePresenters, wireStudio, migrate, PgWriter, wireCardTrust, wireRatings, wireSkills, wireMiniGames, wireWriteThrough, type Q } from "./pg";
import { memRevocationStore } from "./card-trust";
import { memRatingsStore } from "./ratings";
import { memSkillStore } from "./skill-cards";
import { memMiniGameStore } from "./minigames";
import { memQuizStore } from "./quiz";
import { memInternshipStore } from "./internships";
import { memPresenterStore } from "./presenters";
import { memStudioStore } from "./studio";
import { memWorkbenchStore } from "./workbench";
import { memAssetStore } from "./lesson-assets";
import { memLeagueStore } from "./league";
import { memKnowledgeStore } from "./knowledge";


export function makeStores() {
  const heroes = memHeroStore();
  const merchantCampfire = memMerchantCampfireStore();
  heroes.merchantCampfire = merchantCampfire;
  const trainingCamp = memTrainingCampStore();
  const campaignArchitect = memCampaignArchitectStore();
  const worldForge = memWorldForgeStore();
  const partnerMissions = memPartnerMissionsStore();
  return {
    store: memStore(), courses: memCourseStore(), progress: memProgressStore(),
    packages: memPackageStore(), gamify: memGamifyStore(), projects: memProjectStore(), programs: memProgramStore(), gates: memGateStore(), artifacts: memArtifactStore(), interests: memInterestStore(), exams: memExamStore(), tracked: memTrackedStore(), signals: memSignalStore(), packs: memReviewPackStore(), runs: memRunStore(), books: memBookStore(), units: memUnitStore(), cardStore: memCardStore(), assemblies: memAssemblyStore(), tests: memTestStore(), notes: memNoteStore(),
    certs: memCertStore(), audit: memAuditStore(), spaces: memSpaceStore(), aiCalls: memAiCallStore(), schools: memSchoolStore(), classServer: memClassServerStore(), tutor: memTutorStore(), heroes,
    // DEBT S-5..S-8: explicit stores so hydrate/pg write-through can reach them
    quests: memQuestStore(), collection: memCollectionStore(), reminders: memReminderStore(), mechanics: memMechanicsStore(), messaging: memMessagingStore(), teamQuests: memTeamQuestStore(), qrCards: memQrCardStore(), prologue: memPrologueStore(), squad: memSquadStore(), dungeons: memDungeonStore(),
    // IN-12/IN-13: use counters stay mem-only (day-scoped); game content persists via pg write-through.
    use: memUseStore(), bestiary: memBestiaryStore(), mistakes: memMistakeStore(), gameMaster: memGameMasterStore(), merchantCampfire, gradingPortal: undefined, courseImporter: memCourseImporterStore(), trainingCamp, campaignArchitect, worldForge, partnerMissions, battleCards: memBattleCardStore(), revocations: memRevocationStore(), ratings: memRatingsStore(), skills: memSkillStore(), minigames: memMiniGameStore(), quizzes: memQuizStore(), internships: memInternshipStore(), presenters: memPresenterStore(), studio: memStudioStore(), workbench: memWorkbenchStore(), lessonAssets: memAssetStore(), league: memLeagueStore(), knowledge: memKnowledgeStore(),
  };
}
export type Stores = ReturnType<typeof makeStores>;

/** Postgres mode: migrate (each file once, in a transaction) → hydrate mem stores → write-through all mutations. */
export async function attachPg(q: Q, s: Stores, migrationsDir: string, onError?: (e: unknown, sql: string) => void, options?: { migrate?: boolean }): Promise<{ applied: string[]; writer: PgWriter }> {
  // Replit Publish owns production DDL. Runtime only hydrates an existing schema.
  const shouldMigrate = options?.migrate ?? process.env.NODE_ENV !== "production";
  if (shouldMigrate && process.env.NODE_ENV === "production") throw new Error("Production schema changes must be applied through Publish");
  const applied = shouldMigrate ? await migrate(q, migrationsDir) : [];
  await hydrate(q, s.store, s.courses, s.progress, s.packages, s.gamify, s.projects, s.programs, s.gates, s.artifacts, s.interests, s.exams, s.tracked, s.signals, s.packs, s.runs, s.books, s.units, s.cardStore, s.assemblies, s.tests, s.notes, s.spaces, s.certs, s.aiCalls, s.schools, s.classServer, s.tutor, s.heroes, s.quests, s.collection, s.reminders, s.mechanics, s.messaging, s.teamQuests, s.qrCards, s.prologue, s.squad, s.dungeons, s.bestiary, s.mistakes, s.gameMaster, s.merchantCampfire, s.gradingPortal, s.courseImporter, s.trainingCamp, s.campaignArchitect, s.worldForge, s.partnerMissions, s.battleCards);
  await hydrateCardTrust(q, s.revocations);
  await hydrateRatings(q, s.ratings);
  await hydrateSkills(q, s.skills);
  await hydrateMiniGames(q, s.minigames);
  await hydrateInternships(q, s.internships);
  await hydratePresenters(q, s.presenters);
  await hydrateStudio(q, s.studio);
  await hydrateCampStars(q, s.trainingCamp);
  await hydrateWorkbench(q, s.workbench);
  await hydrateLessonAssets(q, s.lessonAssets);
  await hydrateLeague(q, s.league);
  const knowledgeHydrated = await hydrateKnowledge(q, s.knowledge);
  const writer = new PgWriter(q, onError);
  wireWriteThrough(writer, s.store, s.courses, s.progress, s.packages, s.gamify, s.projects, s.programs, s.gates, s.artifacts, s.interests, s.exams, s.tracked, s.signals, s.packs, s.runs, s.books, s.units, s.cardStore, s.assemblies, s.tests, s.notes, s.spaces, s.certs, s.aiCalls, s.schools, s.classServer, s.tutor, s.heroes, s.quests, s.collection, s.reminders, s.mechanics, s.messaging, s.teamQuests, s.qrCards, s.prologue, s.squad, s.dungeons, s.bestiary, s.mistakes, s.gameMaster, s.merchantCampfire, s.gradingPortal, s.courseImporter, s.trainingCamp, s.campaignArchitect, s.worldForge, s.partnerMissions, s.battleCards);
  wireCardTrust(writer, s.revocations);
  // CARD_LEGACY_SEAL: hydrate sealed the old unsigned rows in memory before
  // write-through existed — write every card back once so the seal persists
  if (process.env.CARD_LEGACY_SEAL === "1") for (const c of s.collection.allCards?.() ?? []) s.collection.replace(c.userId ?? "", c);
  wireRatings(writer, s.ratings);
  wireSkills(writer, s.skills);
  wireMiniGames(writer, s.minigames);
  wireInternships(writer, s.internships);
  wirePresenters(writer, s.presenters);
  wireStudio(writer, s.studio);
  wireCampStars(writer, s.trainingCamp);
  wireWorkbench(writer, s.workbench);
  wireLessonAssets(writer, s.lessonAssets);
  wireLeague(writer, s.league);
  wireKnowledge(writer, s.knowledge);
  const bundledKnowledge = s.knowledge.current();
  if (!knowledgeHydrated && bundledKnowledge) s.knowledge.put(bundledKnowledge);
  return { applied, writer };
}

export function apiFor(s: Stores, packageKeys: Record<string, string>, identity: ServerIdentity) {
  return makeApi(s.store, s.courses, s.progress, s.packages, packageKeys, s.gamify, s.projects, s.programs, s.gates, s.artifacts, s.interests, s.exams, s.tracked, s.signals, s.packs, s.runs, s.books, s.units, s.cardStore, s.assemblies, s.tests, s.notes, s.certs, s.audit, s.spaces, s.aiCalls, s.schools, s.classServer, s.tutor, s.heroes, s.quests, s.collection, s.reminders, s.mechanics, identity, s.messaging, s.teamQuests, s.qrCards, s.prologue, s.squad, s.dungeons, s.use, s.bestiary, s.mistakes, s.gameMaster, s.merchantCampfire, s.gradingPortal, s.courseImporter, s.trainingCamp, s.campaignArchitect, s.worldForge, s.partnerMissions, undefined, undefined, undefined, undefined, undefined, s.battleCards, s.revocations, s.ratings, s.skills, s.minigames, undefined, undefined, s.quizzes, s.internships, s.presenters, s.studio, s.workbench, s.lessonAssets, s.league, s.knowledge);
}
