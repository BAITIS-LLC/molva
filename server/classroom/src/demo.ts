/**
 * V-0 «Демо-сид» (очередь 10): `npm run demo` — Classroom API in memory with a
 * fully synthetic league world for screenshots and manual checks.
 * Synthetic data only (no real people, no authored course material).
 * Refuses to run with DATABASE_URL or NODE_ENV=production.
 */
import { makeApi } from "./api";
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
import { memTutorStore, setTutorEmbedder, TUTOR_RETENTION_MS } from "./tutor";
import { memHeroStore } from "./hero";
import { memQuestStore, memCollectionStore, memReminderStore, memMechanicsStore, setCardArtModel } from "./rpg";
import { memBattleCardStore } from "./battle-cards";
import { memTeamQuestStore } from "./teamquests";
import { memQrCardStore } from "./qrcards";
import { memSquadStore } from "./squad";
import { memDungeonStore } from "./dungeons";
import { serverIdentity } from "./classerver";
import { memMessagingStore } from "./messaging";
import { memPrologueStore } from "./prologue";
import { memGameMasterStore } from "./gamemaster";
import { createCourse, publishCourse } from "./courses";
import { seedDemo } from "./demo-seed";
import { bundledKnowledgeLibrary, memKnowledgeStore } from "./knowledge";

if (process.env.DATABASE_URL || process.env.NODE_ENV === "production") {
  console.error("demo: refusing to run with DATABASE_URL or NODE_ENV=production — memory only");
  process.exit(1);
}
const port = Number(process.env.PORT ?? 8787);
process.env.RATE_LIMIT_PER_MIN ??= "5000";
// local demo always offers the passwordless demo personas (DEMO_MODE=0 to opt out)
process.env.DEMO_MODE ??= "1";
// The league demo offers its four sign-in services against a stand-in page (no keys needed).
process.env.SOCIAL_STUB ??= "1";
// The league seed lives in region `ru`. healthz must not advertise the US default.
process.env.REGION ??= "ru";
async function main() {
  const store = memStore(), courses = memCourseStore(), progress = memProgressStore(),
    packages = memPackageStore(), gamify = memGamifyStore(), projects = memProjectStore(), programs = memProgramStore(), gates = memGateStore(), artifacts = memArtifactStore(), interests = memInterestStore(), exams = memExamStore(), tracked = memTrackedStore(), signals = memSignalStore(), packs = memReviewPackStore(), runs = memRunStore(), books = memBookStore(), units = memUnitStore(), cardStore = memCardStore(), assemblies = memAssemblyStore(), tests = memTestStore(), notes = memNoteStore(),
    certs = memCertStore(), audit = memAuditStore(), spaces = memSpaceStore(), aiCalls = memAiCallStore(), schools = memSchoolStore(), classServer = memClassServerStore(), tutor = memTutorStore(), heroes = memHeroStore(),
    // DEBT S-5..S-8: explicit stores so hydrate/pg write-through can reach them
    quests = memQuestStore(), collection = memCollectionStore(), reminders = memReminderStore(), mechanics = memMechanicsStore(), messaging = memMessagingStore(), teamQuests = memTeamQuestStore(), qrCards = memQrCardStore(), prologue = memPrologueStore(), squad = memSquadStore(), dungeons = memDungeonStore(), gameMaster = memGameMasterStore(), gradingPortal = undefined, battleCards = memBattleCardStore();
  const knowledge = memKnowledgeStore();
  knowledge.put(bundledKnowledgeLibrary());
  const server = makeApi(store, courses, progress, packages, {}, gamify, projects, programs, gates, artifacts, interests, exams, tracked, signals, packs, runs, books, units, cardStore, assemblies, tests, notes, certs, audit, spaces, aiCalls, schools, classServer, tutor, heroes, quests, collection, reminders, mechanics, serverIdentity(), messaging, teamQuests, qrCards, prologue, squad, dungeons, undefined, undefined, undefined, gameMaster, heroes.merchantCampfire, gradingPortal, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, battleCards, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, knowledge);
  server.prependListener("request", (req) => {
    const url = req.url ?? "/";
    if (url === "/api" || url.startsWith("/api/") || url.startsWith("/api?")) {
      req.url = url.slice(4) || "/";
    }
  });
  server.listen(port, async () => {
    console.log(`demo api on :${port} (memory, synthetic)`);
    try { await seedDemo(port, store, courses, createCourse, publishCourse, { packages, gameMaster, gates, battleCards }); }
    catch (e) { console.error("demo seed failed", e); process.exit(1); }
  });
}
main();
