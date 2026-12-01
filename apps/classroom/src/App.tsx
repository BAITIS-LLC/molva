import { ApprovedVisualReview } from "./ApprovedVisualReview";
/**
 * Saitory Classroom — web client for server/classroom (C-1…C-7, P-queue, BC).
 * Hash-routed SPA: #/login #/catalog #/course/:id #/play/:cid/:lid
 * #/dashboard #/teacher #/books (BC wizard). Synthetic data only.
 * All strings via @saitory/i18n (R-1); dir mirrors on RTL locales.
 */
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { get, post, put, patch, setToken, getToken } from "./api";
import { IS_DEMO, DEMO_HREF } from "./apiContext";
import { isAuthoringRoute } from "./authoring";
import { CampRestAndShop, CollectionPage, Home, TeamPage } from "./Home";
import { FeatureGate, FeatureIntro } from "./Guides";
import { DemoSignIn, Discover } from "./Discover";
import { CardsLink, Raid } from "./Raid";
import { AiAssistantFab, AiAssistantPage } from "./AiAssistant";
import { UnifiedHudBar } from "./UnifiedHudBar";
import {
  PlatformTutorialHub,
  PlatformTourOverlay,
  TUTORIAL_FEATURES,
  type StartTourOptions,
  type TutorialTrackId,
} from "./PlatformTutorial";
import { getWorldTheme, type PlatformNarrativeTheme } from "./api";
import { useI18n } from "@saitory/i18n/react";
import { breathAt, DEFAULT_CYCLES } from "./breathing";
import { Icon, type IconName } from "./icons";
import { Hint } from "./Hint";
import { CreatureArt } from "./creatureart";
import { getTheme, setTheme, systemTheme } from "./theme";
import { readArtChoice, setLearnerBirth, writeArtChoice, type ArtChoice } from "./artStyle";
import { BRAND } from "./brand";
import { BrandLogo } from "./BrandLogo";
import { useNavText } from "./navText";
import { rememberAfterLogin, takeAfterLogin } from "./afterLogin";
import { DISCIPLINES as DISCIPLINE_KEYS, useLeagueText, type LeagueKey } from "./leagueText";
import { pickSkin, SkinPicker } from "./SkinPicker";
import { getSkinId, isSkin, setSkin } from "./skin";
import { SiteContentHeader, SiteEditorial } from "./siteContent";
import { league as leagueApi, type LeagueMe } from "./leagueApi";
import { Library } from "./Library";

// Screens below load on demand: the first page must not pull the code editor,
// 3D engine, diagram and whiteboard libraries (several MB on a 3G phone).
const CodeSpace = lazy(() => import("./CodeSpace").then((m) => ({ default: m.CodeSpace })));
const Messages = lazy(() => import("./Messages").then((m) => ({ default: m.Messages })));
const Family = lazy(() => import("./Family").then((m) => ({ default: m.Family })));
const Admin = lazy(() => import("./Admin").then((m) => ({ default: m.Admin })));
const InternshipsPage = lazy(() => import("./Internships").then((m) => ({ default: m.Internships })));
const InternshipPathPage = lazy(() => import("./Internships").then((m) => ({ default: m.InternshipPath })));
const InternshipManagePage = lazy(() => import("./Internships").then((m) => ({ default: m.InternshipManage })));
const InternshipBuilderPage = lazy(() => import("./Internships").then((m) => ({ default: m.InternshipBuilder })));
const ReportDocPage = lazy(() => import("./InternshipReport").then((m) => ({ default: m.ReportDocument })));
const ReportCheckPage = lazy(() => import("./InternshipReport").then((m) => ({ default: m.ReportCheck })));
const Prologue = lazy(() => import("./Prologue").then((m) => ({ default: m.Prologue })));
const Player = lazy(() => import("./Player").then((m) => ({ default: m.Player })));
const Teacher = lazy(() => import("./Teacher").then((m) => ({ default: m.Teacher })));
const Knowledge = lazy(() => import("./Knowledge").then((m) => ({ default: m.Knowledge })));
const Hero = lazy(() => import("./Hero").then((m) => ({ default: m.Hero })));
const MistakeForge = lazy(() => import("./MistakeForge").then((m) => ({ default: m.MistakeForge })));
const CourseImporter = lazy(() => import("./CourseImporter").then((m) => ({ default: m.CourseImporter })));
const TrainingCamp = lazy(() => import("./TrainingCamp").then((m) => ({ default: m.TrainingCamp })));
const Studio = lazy(() => import("./Studio").then((m) => ({ default: m.Studio })));
const Workbench = lazy(() => import("./Workbench").then((m) => ({ default: m.Workbench })));
const SkillConstellation = lazy(() => import("./SkillConstellation").then((m) => ({ default: m.SkillConstellation })));
const CampaignArchitect = lazy(() => import("./CampaignArchitect").then((m) => ({ default: m.CampaignArchitect })));
const WorldForge = lazy(() => import("./WorldForge").then((m) => ({ default: m.WorldForge })));
const PartnerMissionsHub = lazy(() => import("./PartnerMissionsHub").then((m) => ({ default: m.PartnerMissionsHub })));
const AlchemyPets = lazy(() => import("./AlchemyPets").then((m) => ({ default: m.AlchemyPets })));
const MyGrowth = lazy(() => import("./Growth").then((m) => ({ default: m.MyGrowth })));
const MySkills = lazy(() => import("./Growth").then((m) => ({ default: m.MySkills })));
const SponsorRatings = lazy(() => import("./Growth").then((m) => ({ default: m.SponsorRatings })));
const CourseGames = lazy(() => import("./SpotDifference").then((m) => ({ default: m.CourseGames })));
const SpotPlay = lazy(() => import("./SpotDifference").then((m) => ({ default: m.SpotPlay })));
const Ui = lazy(() => import("./Ui").then((m) => ({ default: m.Ui })));
// the league build's own screens (BRAND.league)
const MolvaLanding = lazy(() => import("./MolvaLanding").then((m) => ({ default: m.MolvaLanding })));
const SiteContentAdmin = lazy(() => import("./siteContent").then((m) => ({ default: m.SiteContentAdmin })));
const SiteAdminBootstrap = lazy(() => import("./siteContent").then((m) => ({ default: m.SiteAdminBootstrap })));
const OpportunityBoard = lazy(() => import("./League").then((m) => ({ default: m.OpportunityBoard })));
const Showcase = lazy(() => import("./League").then((m) => ({ default: m.Showcase })));
const PartnerPortal = lazy(() => import("./League").then((m) => ({ default: m.PartnerPortal })));
const LeagueModeration = lazy(() => import("./League").then((m) => ({ default: m.LeagueModeration })));
const LeagueEvents = lazy(() => import("./LeagueEvents").then((m) => ({ default: m.LeagueEvents })));
const Journal = lazy(() => import("./Journal").then((m) => ({ default: m.Journal })));
const LeaguePeople = lazy(() => import("./LeagueCommunity").then((m) => ({ default: m.LeaguePeople })));
const LeagueHelp = lazy(() => import("./LeagueCommunity").then((m) => ({ default: m.LeagueHelp })));
const LeagueBase = lazy(() => import("./LeagueBase").then((m) => ({ default: m.LeagueBase })));
const LeagueAbout = lazy(() => import("./LeagueAbout").then((m) => ({ default: m.LeagueAbout })));
const SocialButtons = lazy(() => import("./LeagueCommunity").then((m) => ({ default: m.SocialButtons })));
const SocialReturn = lazy(() => import("./LeagueCommunity").then((m) => ({ default: m.SocialReturn })));

type User = { id: string; displayName: string; regionCode: string; accessibility?: boolean; birthYear?: number; birthMonth?: number | null; ageBand?: number | null };
type Course = { id: string; title: string; description: string; status: string; lessons: Lesson[]; sections: { id: string; ordinal: number; title: string }[]; glossary?: { term: string; definition: string }[] };
type Lesson = { id: string; ordinal: number; title: string; durationSec: number; sectionId?: string; summary?: string; gateTask?: string; criteria?: string[] };

const REGIONS = ["us", "eu", "ru", "br", "jp"];
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function useRoute() {
  const [hash, setHash] = useState(location.hash.slice(1) || "/");
  useEffect(() => { const f = () => setHash(location.hash.slice(1) || "/"); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  return hash;
}

export default function App() {
  const { t } = useI18n();
  const route = useRoute();
  const [me, setMe] = useState<{ user: User; roles: { kind: string }[]; minor: boolean } | null>(null);
  const [err, setErr] = useState("");
  const [, setTick] = useState(0);
  const [worldTheme, setWorldTheme] = useState<PlatformNarrativeTheme | null>(null);
  useEffect(() => { if (getToken()) get<{ user: User; roles: any[]; minor: boolean }>("/me").then(setMe).catch(() => setToken("")); }, []);
  // Skins: the account's choice wins on sign-in; a choice made before signing in is saved to the account.
  useEffect(() => {
    const saved = (me?.user as { skin?: string } | undefined)?.skin;
    if (!me) return;
    if (isSkin(saved)) { if (saved !== getSkinId()) setSkin(saved); }
    else if (getSkinId() !== "neutral") pickSkin(getSkinId());
  }, [me]);
  useEffect(() => { if (isAuthoringRoute(route) && !getToken()) location.hash = "#/login"; }, [route]);
  // heroes and creatures are drawn in the style for the learner's age (kids / teen)
  useEffect(() => { setLearnerBirth(me?.user.birthYear, me?.user.birthMonth, me?.user.ageBand); }, [me?.user.birthYear, me?.user.birthMonth, me?.user.ageBand]);
  useEffect(() => {
    getWorldTheme()
      .then((ov) => {
        setWorldTheme(ov.activeTheme);
        if (ov.activeTheme?.palette?.primary) {
          document.documentElement.style.setProperty("--wf-accent", ov.activeTheme.palette.primary);
        }
      })
      .catch(() => {});
    const onThemeChange = (ev: Event) => {
      const custom = ev as CustomEvent<PlatformNarrativeTheme>;
      if (custom.detail) {
        setWorldTheme(custom.detail);
        if (custom.detail.palette?.primary) {
          document.documentElement.style.setProperty("--wf-accent", custom.detail.palette.primary);
        }
      }
    };
    window.addEventListener("saitory:world-theme-changed", onThemeChange);
    return () => window.removeEventListener("saitory:world-theme-changed", onThemeChange);
  }, []);
  const n = useNavText();
  const { L } = useLeagueText();
  // the league build shows a partner their cabinet and a moderator their queue
  const [leagueMe, setLeagueMe] = useState<LeagueMe | null>(null);
  useEffect(() => {
    if (!BRAND.league || !me) { setLeagueMe(null); return; }
    leagueApi.me().then(setLeagueMe).catch(() => setLeagueMe(null));
  }, [me, route.startsWith("/partners")]);
  const roleKinds = me?.roles?.map((r) => r.kind) ?? [];
  const isTeacher = roleKinds.includes("teacher");
  const isParent = roleKinds.includes("parent");
  const isAdmin = roleKinds.includes("school_admin") || roleKinds.includes("platform_admin");
  const isPlatformAdmin = roleKinds.includes("platform_admin");
  // the site's pages, texts and pictures: the platform admin and the league's moderators
  const isSiteEditor = isPlatformAdmin || roleKinds.includes("league_moderator");
  // Author tools belong to teachers and school admins. Students and signed-out
  // visitors are sent to sign-in or shown "Teacher role required".
  const isCompany = roleKinds.includes("sponsor") || roleKinds.includes("platform_admin");
  const isAuthor = isTeacher || roleKinds.includes("school_admin") || roleKinds.includes("platform_admin");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [studying, setStudying] = useState(false);

  // Interactive Platform Tutorial & Guided Tour State
  const [tourActive, setTourActive] = useState(false);
  const [tourTrack, setTourTrack] = useState<TutorialTrackId>("all");
  const [tourStepId, setTourStepId] = useState<string>("discover");
  const [tourAutoNavigate, setTourAutoNavigate] = useState(true);

  const handleStartTour = (opts: StartTourOptions = {}) => {
    const nextTrack = opts.track ?? "all";
    const trackSteps = TUTORIAL_FEATURES.filter((f) => f.tracks.includes(nextTrack));
    const targetStep =
      (opts.stepId && TUTORIAL_FEATURES.find((f) => f.id === opts.stepId)) ||
      trackSteps[0] ||
      TUTORIAL_FEATURES[0]!;
    setTourTrack(nextTrack);
    setTourStepId(targetStep.id);
    if (opts.autoNavigate !== undefined) {
      setTourAutoNavigate(opts.autoNavigate);
    }
    setTourActive(true);
    if (opts.autoNavigate !== false && location.hash !== targetStep.route) {
      location.hash = targetStep.route;
    }
  };

  const handleChangeTourStep = (stepId: string, navigateNow = tourAutoNavigate) => {
    setTourStepId(stepId);
    const target = TUTORIAL_FEATURES.find((f) => f.id === stepId);
    if (navigateNow && target && location.hash !== target.route) {
      location.hash = target.route;
    }
  };

  const handleChangeTourTrack = (nextTrack: TutorialTrackId) => {
    setTourTrack(nextTrack);
    const trackSteps = TUTORIAL_FEATURES.filter((f) => f.tracks.includes(nextTrack));
    const first = trackSteps[0] ?? TUTORIAL_FEATURES[0]!;
    setTourStepId(first.id);
    if (tourAutoNavigate && location.hash !== first.route) {
      location.hash = first.route;
    }
  };

  useEffect(() => {
    const onCustomStart = (ev: Event) => {
      const custom = ev as CustomEvent<StartTourOptions>;
      handleStartTour(custom.detail ?? {});
    };
    window.addEventListener("saitory:tutorial-start", onCustomStart);
    return () => window.removeEventListener("saitory:tutorial-start", onCustomStart);
  }, []);

  useEffect(() => { setMenuOpen(false); }, [route]);
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.("[data-menu-toggle]")) return; // the bottom "More" tab toggles itself
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    addEventListener("mousedown", onDown);
    addEventListener("keydown", onKey);
    return () => { removeEventListener("mousedown", onDown); removeEventListener("keydown", onKey); };
  }, [menuOpen]);
  useEffect(() => {
    if (!me) { setStudying(false); return; }
    if (route.startsWith("/play/")) { setStudying(true); return; }
    get<{ courses: { completed?: number; resumePositionSec?: number; pct?: number }[] }>("/dashboard")
      .then((d) => setStudying(d.courses.some((c) => (c.completed ?? 0) > 0 || (c.resumePositionSec ?? 0) > 0 || (c.pct ?? 0) > 0)))
      .catch(() => setStudying(false));
  }, [me, route]);
  // the tour overlay is shown over every screen, the full-screen battle included
  const tourOverlay = (
    <PlatformTourOverlay
      active={tourActive}
      track={tourTrack}
      currentStepId={tourStepId}
      autoNavigate={tourAutoNavigate}
      onChangeStep={handleChangeTourStep}
      onChangeTrack={handleChangeTourTrack}
      onToggleAutoNavigate={() => setTourAutoNavigate((v) => !v)}
      onClose={() => setTourActive(false)}
    />
  );
  const nav = (
    <>
      <nav className={me ? "has-tabs" : undefined}>
        <a className="brand" href="#/"><BrandLogo /></a>
        <div className="nav-menu" ref={menuRef}>
          <button type="button" className="theme-toggle nav-menu-btn" aria-expanded={menuOpen} aria-controls="header-menu" onClick={() => setMenuOpen((v) => !v)}>☰ {t("classroom.nav.menu")}</button>
          {menuOpen && (
            <div id="header-menu" className="nav-menu-panel" data-testid="five-pillar-nav" role="menu">
              {BRAND.league && <SkinPicker inMenu />}
              {BRAND.league && <>
                <p className="nav-menu-label" data-testid="nav-pillar-league">{n("League")}</p>
                <a role="menuitem" href="#/library" aria-current={route === "/library" ? "page" : undefined}>Библиотека</a>
                <a role="menuitem" className={route === "/league/about" ? "active" : ""} href="#/league/about" data-testid="nav-league-about">О Лиге</a>
                {me && <a role="menuitem" className={route.startsWith("/league/practice") ? "active" : ""} href="#/league/practice">{L("board.practice.h")}</a>}
                {me && <a role="menuitem" className={route.startsWith("/league/jobs") ? "active" : ""} href="#/league/jobs">{L("nav.jobs")}</a>}
                {me && <a role="menuitem" className={route.startsWith("/league/showcase") ? "active" : ""} href="#/league/showcase">{L("nav.showcase")}</a>}
                <a role="menuitem" className={route.startsWith("/league/events") ? "active" : ""} href="#/league/events">{L("ev.h")}</a>
                <a role="menuitem" className={route.startsWith("/league/journal") ? "active" : ""} href="#/league/journal" data-testid="nav-league-journal-menu">Журнал ГИКИ</a>
                <a role="menuitem" className={route.startsWith("/league/people") ? "active" : ""} href="#/league/people">{L("nav.people")}</a>
                <a role="menuitem" className={route.startsWith("/base") ? "active" : ""} href="#/base">База</a>
                <a role="menuitem" className={route.startsWith("/league/help") ? "active" : ""} href="#/league/help">{L("nav.help")}</a>
                <a role="menuitem" className={route.startsWith("/partners") ? "active" : ""} href="#/partners">{leagueMe?.partner ? L("p.cab") : L("nav.partners")}</a>
                {(leagueMe?.moderator || leagueMe?.teacher) && <a role="menuitem" className={route.startsWith("/league/moderation") ? "active" : ""} href="#/league/moderation">{L("nav.moderation")}</a>}
                {isSiteEditor && <a role="menuitem" className={route === "/site-admin" ? "active" : ""} href="#/site-admin" data-testid="nav-site-content-admin">Управление содержимым сайта</a>}
              </>}
              <p className="nav-menu-label" data-testid="nav-pillar-path">{n("Path")}</p>
              <a role="menuitem" className={route.startsWith("/tutorial") ? "active" : ""} href="#/tutorial" data-testid="nav-menu-tutorial">{n("🎓 Platform tutorial")}</a>
              {me && <a role="menuitem" className={route === "/dashboard" ? "active" : ""} href="#/dashboard">{t("classroom.nav.myLearning")}</a>}
              <a role="menuitem" className={route.startsWith("/catalog") ? "active" : ""} href="#/catalog">{t("classroom.nav.catalog")}</a>
              {me && <a role="menuitem" className={route.startsWith("/studio") ? "active" : ""} href="#/studio" data-testid="nav-studio">{n("Atelier")}</a>}
              {me && <a role="menuitem" className={route.startsWith("/workbench") ? "active" : ""} href="#/workbench" data-testid="nav-workbench">{n("Workbench")}</a>}
              {me && <a role="menuitem" className={route.startsWith("/training") ? "active" : ""} href="#/training" data-testid="nav-training-camp">{n("Camp")}</a>}
              {me && <a role="menuitem" className={route.startsWith("/constellation") ? "active" : ""} href="#/constellation" data-testid="nav-constellation">{n("Skill map")}</a>}
              {me && <a role="menuitem" className={route.startsWith("/internship") ? "active" : ""} href="#/internships" data-testid="nav-internships">{n("Internships")}</a>}

              {me && <p className="nav-menu-label" data-testid="nav-pillar-deck-pets">{n("Deck and pets")}</p>}
              {me && !isTeacher && <a role="menuitem" className={route.startsWith("/collection") ? "active" : ""} href="#/collection">{n("Cards and pets")}</a>}
              {me && !isTeacher && <a role="menuitem" className={route.startsWith("/team") ? "active" : ""} href="#/team">{n("Team")}</a>}
              {me && <a role="menuitem" className={route.startsWith("/alchemy-pets") ? "active" : ""} href="#/alchemy-pets" data-testid="nav-alchemy-pets">{n("Alchemy and pets")}</a>}
              {me && !isTeacher && <CardsLink menu />}
              {me && <a role="menuitem" className={route.startsWith("/review") ? "active" : ""} href="#/review">{t("classroom.nav.review")}</a>}
              {me && !isTeacher && <a role="menuitem" className={route.startsWith("/mistakes") ? "active" : ""} href="#/mistakes">{t("classroom.nav.mistakes")}</a>}

              {me && <p className="nav-menu-label" data-testid="nav-pillar-studio">{n("Workshop")}</p>}

              <p className="nav-menu-label" data-testid="nav-pillar-guild-missions">{n("Guild and missions")}</p>
              <a role="menuitem" className={route.startsWith("/partner-missions") ? "active" : ""} href="#/partner-missions" data-testid="nav-partner-missions">{n("Partner missions")}</a>
              {me && <a role="menuitem" className={route.startsWith("/messages") ? "active" : ""} href="#/messages">{t("classroom.nav.messages")}</a>}
              {isParent && <a role="menuitem" className={route.startsWith("/family") ? "active" : ""} href="#/family">{t("classroom.family.title")}</a>}
              {isAdmin && <a role="menuitem" className={route.startsWith("/admin") ? "active" : ""} href="#/admin">{t("classroom.admin.title")}</a>}

              {me && <p className="nav-menu-label" data-testid="nav-pillar-hero">{n("Hero")}</p>}
              {me && !isTeacher && <a role="menuitem" className={route.startsWith("/hero") ? "active" : ""} href="#/hero">{t("classroom.nav.hero")}</a>}
              {me && !isTeacher && <a role="menuitem" className={route.startsWith("/prologue") ? "active" : ""} href="#/prologue">{t("classroom.nav.prologue")}</a>}
              {me && <a role="menuitem" href="#/assistant" className={`nav-assistant-link${route.startsWith("/assistant") ? " active" : ""}`} data-testid="nav-assistant"><Icon name="bot" size={16} />{t("classroom.nav.assistant")}</a>}

              {isAuthor ? (
                <>
                  <p className="nav-menu-label" data-testid="nav-pillar-author-studio">{n("Author workshop")}</p>
                  <a role="menuitem" className={route.startsWith("/course-import") ? "active" : ""} href="#/course-import" data-testid="nav-course-import">{n("Import courses")}</a>
                  <a role="menuitem" className={route.startsWith("/world-forge") ? "active" : ""} href="#/world-forge" data-testid="nav-world-forge">{n("World forge")}</a>
                  <a role="menuitem" className={route.startsWith("/campaign-architect") ? "active" : ""} href="#/campaign-architect" data-testid="nav-campaign-architect">{n("Map and arenas")}</a>
                  <a role="menuitem" className={route.startsWith("/teacher") ? "active" : ""} href="#/teacher">{t("classroom.nav.teacher")}</a>
                  {isTeacher && <a role="menuitem" className={route.startsWith("/knowledge") ? "active" : ""} href="#/knowledge" data-testid="nav-knowledge">Знания</a>}
                  {isTeacher && <a role="menuitem" className={route.startsWith("/books") ? "active" : ""} href="#/books">{t("classroom.nav.bookToCourse")}</a>}
                </>
              ) : null}
              {isAuthor && worldTheme && (
                <a role="menuitem" href="#/world-forge" data-testid="active-universe-theme-badge" title={`${worldTheme.title} (${worldTheme.lexicon.hero} · ${worldTheme.lexicon.boss})`}>
                  {worldTheme.title.split(":")[0]}
                </a>
              )}
            </div>
          )}
        </div>
        <a href="#/igrodel" className={route === "/igrodel" ? "active" : ""} aria-current={route === "/igrodel" ? "page" : undefined}>Игродел</a>
        {BRAND.league ? <div className="nav-quick" aria-label={n("Quick navigation")} data-testid="league-nav">
          <a href="#/library" className={route === "/library" ? "active" : ""} aria-current={route === "/library" ? "page" : undefined}>Библиотека</a>
          <a className={route === "/dashboard" || route.startsWith("/catalog") || route.startsWith("/course/") ? "active" : ""} href={me ? "#/dashboard" : "#/catalog"}>{L("nav.learn")}</a>
          {me && <a className={route.startsWith("/studio") ? "active" : ""} href="#/studio" data-testid="nav-studio-link">{L("nav.atelier")}</a>}
          {me && <a className={route.startsWith("/league/practice") ? "active" : ""} href="#/league/practice" data-testid="nav-league-practice">{L("nav.practice")}</a>}
          {me && <a className={route.startsWith("/league/jobs") ? "active" : ""} href="#/league/jobs" data-testid="nav-league-jobs">{L("nav.jobs")}</a>}
          {me && <a className={route.startsWith("/league/showcase") ? "active" : ""} href="#/league/showcase" data-testid="nav-league-showcase">{L("nav.showcase")}</a>}
          <a className={route.startsWith("/league/events") ? "active" : ""} href="#/league/events" data-testid="nav-league-events">{L("nav.events")}</a>
          <a className={route.startsWith("/league/journal") ? "active" : ""} href="#/league/journal" data-testid="nav-league-journal">Журнал</a>
          <a className={route.startsWith("/league/people") ? "active" : ""} href="#/league/people" data-testid="nav-league-people">{L("nav.people")}</a>
          <a className={route.startsWith("/base") ? "active" : ""} href="#/base" data-testid="nav-league-base">База</a>
          <a className={route.startsWith("/league/help") ? "active" : ""} href="#/league/help" data-testid="nav-league-help">{L("nav.help")}</a>
          <a className={route.startsWith("/partners") ? "active" : ""} href="#/partners" data-testid="nav-league-partners">{leagueMe?.partner ? L("p.cab") : L("nav.partners")}</a>
          {(leagueMe?.moderator || leagueMe?.teacher) && <a className={route.startsWith("/league/moderation") ? "active" : ""} href="#/league/moderation" data-testid="nav-league-moderation">{L("nav.moderation")}</a>}
          {isTeacher && <a className={route.startsWith("/teacher") ? "active" : ""} href="#/teacher">{t("classroom.nav.teacher")}</a>}
          {isTeacher && <a className={route.startsWith("/knowledge") ? "active" : ""} href="#/knowledge" data-testid="nav-knowledge-desktop">Знания</a>}
        </div> : <div className="nav-quick" aria-label="Quick navigation">
          {me && <a className={route === "/dashboard" ? "active" : ""} href="#/dashboard">{t("classroom.nav.myLearning")}</a>}
          <a className={route.startsWith("/catalog") || route.startsWith("/course/") ? "active" : ""} href="#/catalog">{t("classroom.nav.catalog")}</a>
          {me && <a className={route.startsWith("/studio") ? "active" : ""} href="#/studio" data-testid="nav-studio-link">Цех</a>}
          {me && <a className={route.startsWith("/workbench") ? "active" : ""} href="#/workbench">Тренажёр</a>}
          {me && <a className={route.startsWith("/training") ? "active" : ""} href="#/training">Лагерь</a>}
          {me && <a className={route.startsWith("/constellation") ? "active" : ""} href="#/constellation">Карта навыков</a>}
          <a className={route.startsWith("/tutorial") ? "active" : ""} href="#/tutorial" data-testid="nav-tutorial-link">🎓 О платформе</a>
          {me && !isTeacher && <a className={route.startsWith("/hero") ? "active" : ""} href="#/hero">{t("classroom.nav.hero")}</a>}
          {isTeacher && <a className={route.startsWith("/teacher") ? "active" : ""} href="#/teacher">{t("classroom.nav.teacher")}</a>}
        </div>}
        <span className="spacer" />
        {BRAND.league && <SkinPicker />}
        <AccountMenu
          me={me}
          tourActive={tourActive}
          onTour={() => {
            if (tourActive) {
              setTourActive(false);
            } else {
              const matched = TUTORIAL_FEATURES.find((f) => f.route === `#${route}`);
              handleStartTour({ track: "all", stepId: matched?.id ?? "discover", autoNavigate: !matched });
            }
          }}
          onTheme={() => { const next = (getTheme() ?? systemTheme()) === "day" ? "night" : "day"; setTheme(next); setTick((x) => x + 1); }}
          onThemeAuto={() => { setTheme(null); setTick((x) => x + 1); }}
          onLogout={() => {
            const done = () => { setToken(""); setMe(null); location.hash = "#/login"; };
            post("/auth/logout", {}).then(done, done);
          }}
        />
      </nav>
      {studying && !route.startsWith("/league") && !route.startsWith("/partners") && <UnifiedHudBar route={route} signedIn={!!me} />}
      {me && <BottomTabs route={route} isTeacher={isTeacher} isPartner={!!leagueMe?.partner} menuOpen={menuOpen} onMore={() => setMenuOpen((v) => !v)} />}
      {tourOverlay}
    </>
  );
  if (route === "/library") {
    return <>{nav}<Library /></>;
  }
  if (route === "/igrodel") {
    const editorUrl = import.meta.env.VITE_SOBIXEL_EDITOR_URL?.trim();
    return <>{nav}<main>
      <h1>Игродел</h1>
      <p>Создавай игры без кода в веб-редакторе Sobixel.</p>
      {editorUrl ? <a href={editorUrl}>Открыть редактор Sobixel</a> : <p className="muted">Редактор пока не подключён.</p>}
    </main></>;
  }
  if (route.startsWith("/tutorial")) {
    return (
      <>
        {nav}
        <main><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}>
          <PlatformTutorialHub onStartTour={handleStartTour} />
        </Suspense></main>
      </>
    );
  }
  // battle is a full-screen game screen: no site header, HUD, tabs or assistant button
  if (route.startsWith("/raid/") && getToken() && me) {
    const parts = route.split("/");
    return <><main className="immersive"><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}><Raid id={parts[2]!} openCards={parts[3] === "cards"} immersive /></Suspense></main>{tourOverlay}</>;
  }
  const loading = <p className="muted page-loading" role="status">{t("common.loading")}</p>;
  if (BRAND.league) {
    if (route === "/") return <>{nav}<main><Suspense fallback={loading}><MolvaLanding signedIn={!!me} onLogin={setMe} /></Suspense></main></>;
    if (route === "/site-admin") {
      if (getToken() && !me) return <>{nav}<main>{loading}</main></>;
      if (!me) return <>{nav}<main><AuthPage onLogin={setMe} /></main></>;
      if (!isSiteEditor) return <>{nav}<main><Suspense fallback={loading}><SiteAdminBootstrap onActivated={async () => setMe(await get("/me"))} /></Suspense></main></>;
      return <>{nav}<Suspense fallback={loading}><SiteContentAdmin /></Suspense></>;
    }
    if (route === "/league/about") return <>{nav}<main><Suspense fallback={loading}><LeagueAbout /></Suspense></main></>;
    // the partners' entrance is its own page: it signs a person in by itself
    if (route.startsWith("/partners")) return <>{nav}<main><Suspense fallback={loading}>{getToken() && !me ? loading : <PartnerPortal me={me} onLogin={setMe} />}</Suspense></main></>;
    if (route.startsWith("/social")) return <>{nav}<main><Suspense fallback={loading}><SocialReturn onLogin={setMe} /></Suspense></main></>;
    if (route.startsWith("/base")) return <>{nav}<main><Suspense fallback={loading}><LeagueBase /></Suspense></main></>;
    // who stands behind the league and what help there is can be read without an account
    // the journal can be read without an account; its lab asks for one
    if (route.startsWith("/league/journal") && (!getToken() || me)) return <>{nav}<main><Suspense fallback={loading}><Journal me={me} route={route} /></Suspense></main></>;
    if (route.startsWith("/league/events") && (!getToken() || me)) return <>{nav}<main><Suspense fallback={loading}><LeagueEvents me={me} route={route} /></Suspense></main></>;
    if (route.startsWith("/league/people") && (!getToken() || me)) return <>{nav}<main><Suspense fallback={loading}><LeaguePeople me={me} /></Suspense></main></>;
    if (route.startsWith("/league/help") && (!getToken() || me)) return <>{nav}<main><Suspense fallback={loading}><LeagueHelp key={route} me={me} /></Suspense></main></>;
    if (route.startsWith("/league/") && !getToken()) {
      rememberAfterLogin(`#${route}`);
      return <>{nav}<main><Suspense fallback={loading}><p className="lg-note">{L("c.signin")}</p><AuthPage onLogin={setMe} /></Suspense></main></>;
    }
  }
  if (route === "/" || route === "/discover") return <>{nav}<main className="discover-main"><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}><Discover signedIn={!!me} onLogin={setMe} /></Suspense></main></>;
  if (route === "/ui/approved") return <>{nav}<main><ApprovedVisualReview /></main></>;
  let page: JSX.Element;
  if (route === "/knowledge") {
    if (!getToken()) {
      rememberAfterLogin("#/knowledge");
      page = <AuthPage onLogin={setMe} />;
      return <>{nav}<main><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}>{page}</Suspense></main></>;
    }
    if (!me) return <>{nav}<main><p className="muted">{t("common.loading")}</p></main></>;
    if (!isTeacher) return <>{nav}<main><p className="err">{t("common.teacherRequired")}</p></main></>;
    return <>{nav}<main><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}><Knowledge /></Suspense></main></>;
  }
  if (isAuthoringRoute(route)) {
    if (!getToken()) {
      page = <AuthPage onLogin={setMe} />;
      return <>{nav}<main><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}>{page}</Suspense></main></>;
    }
    if (!me) return <>{nav}<main><p className="muted">{t("common.loading")}</p></main></>;
    if (!isAuthor) return <>{nav}<main><p className="err">{t("common.teacherRequired")}</p></main></>;
  }
  if (route.startsWith("/course-import")) {
    return <>{nav}<main><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}><CourseImporter me={me?.user ?? null} /></Suspense></main></>;
  }
  if (route.startsWith("/world-forge")) {
    return <>{nav}<main><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}><WorldForge /></Suspense></main></>;
  }
  if (route.startsWith("/campaign-architect")) {
    return <>{nav}<main><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}><CampaignArchitect /></Suspense></main></>;
  }
  if (route.startsWith("/partner-missions")) {
    return <>{nav}<main><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}>{me && <FeatureIntro id="missions" />}<PartnerMissionsHub /></Suspense></main></>;
  }
  if (route.startsWith("/training")) {
    return (
      <>
        {nav}
        <main><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}>
          {me && <FeatureIntro id="camp" />}
          <TrainingCamp
            studentId={me?.user.id}
            studentName={me?.user.displayName}
            onNavigate={(hash) => {
              location.hash = hash;
            }}
          />
          {me && <CampRestAndShop />}
        </Suspense></main>
      </>
    );
  }
  if (route.startsWith("/constellation")) {
    return (
      <>
        {nav}
        <main><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}>
          {me && <FeatureIntro id="constellation" />}
          <SkillConstellation
            studentId={me?.user.id}
            onNavigate={(hash) => {
              location.hash = hash;
            }}
          />
        </Suspense></main>
      </>
    );
  }
  if (route.startsWith("/alchemy-pets")) {
    return (
      <>
        {nav}
        <main><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}>
          <FeatureGate feature="alchemy"><FeatureIntro id="alchemy" /><AlchemyPets /></FeatureGate>
        </Suspense></main>
      </>
    );
  }
  if (route.startsWith("/prologue")) {
    return (
      <>
        {nav}
        <main><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}>
          <Prologue />
        </Suspense></main>
      </>
    );
  }
  if (!getToken() || !me) {
    page = route === "/login" ? <AuthPage onLogin={setMe} /> : route === "/catalog" ? BRAND.league ? <PublicLearningCatalog /> : <Catalog /> : route.startsWith("/report-check/") ? <ReportCheckPage id={route.split("/")[2]!} /> : BRAND.league ? <MolvaLanding signedIn={false} onLogin={setMe} /> : <Discover signedIn={false} onLogin={setMe} />;
    if (!getToken()) return <>{nav}<main><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}>{page}</Suspense></main></>;
    if (!me) return <>{nav}<main><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}><p className="muted">{t("common.loading")}</p>{err && <p className="err">{err}</p>}</Suspense></main></>;
  }
  if (route.startsWith("/login")) page = <AuthPage onLogin={setMe} />;
  else if (route.startsWith("/course-import")) page = <CourseImporter me={me?.user ?? null} />;
  else if (route.startsWith("/world-forge")) page = <WorldForge />;
  else if (route.startsWith("/campaign-architect")) page = <CampaignArchitect />;
  else if (route.startsWith("/partner-missions")) page = <PartnerMissionsHub />;
  else if (route.startsWith("/team")) page = <TeamPage />;
  else if (route.startsWith("/collection")) page = <CollectionPage />;
  else if (route.startsWith("/constellation")) page = <SkillConstellation studentId={me?.user.id} />;
  else if (route.startsWith("/alchemy-pets")) page = <AlchemyPets />;
  else if (route.startsWith("/catalog")) page = BRAND.league ? <PublicLearningCatalog /> : <Catalog />;
  else if (route.startsWith("/course/")) page = <CoursePage id={route.split("/")[2]!} me={me} />;
  else if (route.startsWith("/spot/")) page = <SpotPlay id={route.split("/")[2]!} />;
  else if (route.startsWith("/sponsor")) page = <SponsorRatings />;
  else if (route.startsWith("/mistakes")) page = <MistakeForge />;
  else if (BRAND.league && route.startsWith("/league/practice")) page = <OpportunityBoard key="practice" mode="practice" me={me} />;
  else if (BRAND.league && route.startsWith("/league/jobs")) page = <OpportunityBoard key="jobs" mode="jobs" me={me} />;
  else if (BRAND.league && route.startsWith("/league/showcase")) page = <Showcase me={me} />;
  else if (BRAND.league && route.startsWith("/league/moderation")) page = <LeagueModeration me={me} />;
  else if (route.startsWith("/studio")) page = <Studio />;
  else if (route.startsWith("/workbench")) page = <Workbench />;
  else if (route.startsWith("/hero")) page = <Hero />;
  else if (route.startsWith("/raid/")) { const parts = route.split("/"); page = <Raid id={parts[2]!} openCards={parts[3] === "cards"} />; }
  else if (route.startsWith("/play/")) { const [, , cid, lid] = route.split("/"); page = <Player key={`${cid}/${lid}`} cid={cid!} lid={lid!} a11y={!!me?.user.accessibility} />; }
  else if (route.startsWith("/space/")) page = <CodeSpace spaceId={route.split("/")[2]!} />;
  else if (route.startsWith("/review")) page = <Review />;
  else if (route.startsWith("/messages")) page = <Messages me={me} />;
  else if (route.startsWith("/assistant")) page = <AiAssistantPage />;
  else if (route.startsWith("/prologue")) page = <Prologue />;
  else if (route === "/internships") page = me ? <InternshipsPage isCompany={isCompany} /> : <p className="err">Войдите, чтобы просмотреть стажировки.</p>;
  else if (route.startsWith("/report-check/")) page = <ReportCheckPage id={route.split("/")[2]!} />;
  else if (route.startsWith("/internship-report/")) page = <ReportDocPage id={route.split("/")[2]!} />;
  else if (route.startsWith("/internship/")) page = <InternshipPathPage id={route.split("/")[2]!} />;
  else if (route.startsWith("/internship-manage/")) page = <InternshipManagePage id={route.split("/")[2]!} />;
  else if (route === "/internship-new") page = isCompany ? <InternshipBuilderPage /> : <p className="err">Создавать стажировки могут только компании и администраторы.</p>;
  else if (route.startsWith("/family")) page = isParent ? <Family /> : <p className="err">{t("classroom.family.parentsOnly")}</p>;
  else if (route.startsWith("/admin")) page = isAdmin ? <Admin /> : <p className="err">{t("classroom.admin.adminsOnly")}</p>;
  else if (route.startsWith("/teacher")) page = isTeacher ? <Teacher me={me} /> : <p className="err">{t("common.teacherRequired")}</p>;
  else if (route.startsWith("/books")) page = isTeacher ? <Books /> : <p className="err">{t("common.teacherRequired")}</p>;
  else if (route.startsWith("/ui")) page = <Ui />;
  else if (route.startsWith("/cert/")) page = <CertVerify id={route.split("/")[2]!} />;
  else page = <Home me={me} />;
  return <>{nav}<main><Suspense fallback={<p className="muted page-loading" role="status">{t("common.loading")}</p>}>{page}</Suspense></main>{me && <AiAssistantFab currentRoute={route.startsWith("/assistant") ? "assistant" : route} />}</>;
}

function PublicLearningCatalog() {
  return <div className="lg" data-testid="league-learning">
    <SiteContentHeader pageId="learn" title="Обучение" intro="Каталог образовательных программ лиги." />
    <SiteEditorial pageId="learn" />
    <Catalog />
  </div>;
}

// ---------- auth (C-1) ----------
function AuthPage({ onLogin }: { onLogin: (m: any) => void }) {
  const { t } = useI18n();
  const { L } = useLeagueText();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [f, setF] = useState(() => ({
    region: BRAND.league ? BRAND.defaultRegion : (typeof localStorage !== "undefined" && localStorage.getItem("saitory-region")) || BRAND.defaultRegion,
    email: "", password: "", displayName: "", birthYear: "", birthMonth: "", role: "student",
  }));
  const [err, setErr] = useState(""); const [note, setNote] = useState("");
  const upd = (k: string, v: string) => {
    if (k === "region") { try { localStorage.setItem("saitory-region", v); } catch { /* private mode */ } }
    setF({ ...f, [k]: v });
  };
  const submit = async () => {
    setErr(""); setNote("");
    try {
      if (mode === "register") {
        await post("/auth/register", {
          region: f.region, email: f.email, password: f.password, displayName: f.displayName,
          birthYear: f.birthYear ? Number(f.birthYear) : null, ...(f.birthMonth ? { birthMonth: Number(f.birthMonth) } : {}),
          roles: f.role === "student" ? [] : [f.role],
        });
        setNote(t("classroom.auth.createdLogin")); setMode("login"); return;
      }
      const r = await post<{ token: string; user: User }>("/auth/login", { region: f.region, email: f.email, password: f.password });
      setToken(r.token); const me = await get("/me"); onLogin(me); location.hash = takeAfterLogin("#/dashboard");
    } catch (e) {
      const msg = (e as Error).message;
      setErr(msg === "BAD_CREDENTIALS" ? t("classroom.auth.badCredentials") : msg);
    }
  };
  // D-2: SSO buttons run the full server flow — /auth/oidc/start mints a
  // one-time nonce + sets the HttpOnly SameSite state cookie, then /auth/oidc
  // must echo nonce via cookie. Real provider id_tokens plug in here; under
  // OIDC_STUB=1 the dev stub accepts synthetic claims instead.
  const sso = async (provider: "google" | "apple") => {
    setErr(""); setNote("");
    try {
      const s = await post<{ nonce: string }>("/auth/oidc/start", { provider });
      // decision 246: OIDC needs the birthdate too — providers may not send it.
      const r = await post<{ token: string; user: User }>("/auth/oidc", {
        provider, region: f.region, nonce: s.nonce, birthYear: f.birthYear ? Number(f.birthYear) : null,
        ...(f.birthMonth ? { birthMonth: Number(f.birthMonth) } : {}),
        sub: `${provider}-demo`, email: `${provider}.demo@example.local`, displayName: `${provider[0]!.toUpperCase()}${provider.slice(1)} Demo`,
      });
      setToken(r.token); const me = await get("/me"); onLogin(me);
      location.hash = "#/dashboard";
    } catch (e) { setErr((e as Error).message); }
  };
  if (IS_DEMO) return <section data-testid="demo-login-page">
    <h1>{L("demo.h")}</h1>
    <p>{L("demo.p")}</p>
    <div className="auth-grid">
      <DemoSignIn onLogin={onLogin} />
      <div className="card"><Suspense fallback={null}><SocialButtons region={BRAND.defaultRegion} /></Suspense></div>
    </div>
  </section>;
  return <>
    <h1>{mode === "login" ? t("classroom.auth.signIn") : <>{t("classroom.auth.createAccount")} <Hint text={t("classroom.auth.createAccountHint")} /></>}</h1>
    {BRAND.league && <p><a href={DEMO_HREF} data-testid="auth-demo-entry">{L("l.demo")} →</a></p>}
    <div className="auth-grid">
      <div key={mode} className="card" style={{ margin: 0 }}>
        <div className="tabs"><button className={mode === "login" ? "on" : ""} onClick={() => setMode("login")}>{t("classroom.auth.loginTab")}</button>
          <button className={mode === "register" ? "on" : ""} onClick={() => setMode("register")}>{t("classroom.auth.registerTab")}</button></div>
        {!BRAND.league && <select aria-label={t("classroom.auth.region")} value={f.region} onChange={(e) => upd("region", e.target.value)}>{REGIONS.map((r) => <option key={r} value={r}>{r.toUpperCase()}</option>)}</select>}
        <input placeholder={t("classroom.auth.emailPh")} value={f.email} onChange={(e) => upd("email", e.target.value)} />
        {mode === "register" && <input placeholder={t("classroom.auth.displayNamePh")} value={f.displayName} onChange={(e) => upd("displayName", e.target.value)} />}
        <div className="row">
          <div className="auth-field-inline">
            <input placeholder={t("classroom.auth.birthYearPh")} value={f.birthYear} onChange={(e) => upd("birthYear", e.target.value)} />
            <Hint text={t("classroom.auth.birthYearHint")} />
          </div>
          <div className="auth-field-inline">
            <input placeholder={t("classroom.auth.birthMonthPh")} value={f.birthMonth} onChange={(e) => upd("birthMonth", e.target.value)} />
            <Hint text={t("classroom.auth.birthMonthHint")} />
          </div>
        </div>
        {mode === "register" && <select aria-label={t("classroom.auth.role")} value={f.role} onChange={(e) => upd("role", e.target.value)}>
          <option value="student">{t("classroom.auth.roleStudent")}</option>
          <option value="teacher">{t("classroom.auth.roleTeacher")}</option>
          <option value="parent">{t("classroom.auth.roleParent")}</option>
        </select>}
        <input placeholder={t("classroom.auth.passwordPh")} type="password" value={f.password} onChange={(e) => upd("password", e.target.value)} />
        {err && <p className="err">{err}</p>}{note && <p className="ok">{note}</p>}
        <button onClick={submit} style={{ width: "100%", marginTop: 8 }}>{mode === "login" ? t("classroom.auth.signIn") : t("classroom.auth.registerBtn")}</button>
        {mode === "login" && !BRAND.league && <div className="row" style={{ marginTop: ".5rem" }}>
          <button className="ghost" style={{ flex: 1, margin: 0 }} onClick={() => sso("google")}>{t("classroom.auth.continueGoogle")}</button>
          <button className="ghost" style={{ flex: 1, margin: 0 }} onClick={() => sso("apple")}>{t("classroom.auth.continueApple")}</button>
        </div>}
        {BRAND.league && <Suspense fallback={null}><SocialButtons region={f.region} /></Suspense>}
      </div>
      {mode === "login" && <div><DemoSignIn onLogin={onLogin} /></div>}
    </div>
  </>;
}

// ---------- C-2 catalog ----------
function Catalog() {
  const { t } = useI18n();
  const [courses, setCourses] = useState<Course[]>([]); const [err, setErr] = useState("");
  // R-5: the exam filter → repeatable ?tag=k:v params. МОЛВА has one region and no
  // school boards, so the catalog shows neither filter.
  const [exam, setExam] = useState("");
  const { L } = useLeagueText();
  const tagText = (k: string, v: unknown): string | null => {
    const value = String(v);
    if (k === "subject" || k === "discipline") return (DISCIPLINE_KEYS as readonly string[]).includes(value) ? L(`d.${value}` as LeagueKey) : value.replace(/-/g, " ");
    if (k === "level") return `уровень ${value}`;
    if (k === "exam") return `экзамен: ${value}`;
    return null; // internal tags (demo, board, …) are not for learners
  };
  const load = () => {
    const q = new URLSearchParams();
    if (exam.trim()) q.append("tag", `exam:${exam.trim()}`);
    const qs = q.toString();
    get<{ courses: Course[] }>(`/courses${qs ? `?${qs}` : ""}`).then((r) => setCourses(r.courses)).catch((e) => setErr(e.message));
  };
  useEffect(() => { load(); }, [exam]);
  return <>
    <div className="catalog-header">
      <h1>{t("classroom.catalog.title")}</h1>
      <span className="badge">{courses.length} {t("common.published")}</span>
    </div>
    <div className="catalog-filters">
      <input placeholder={t("classroom.catalog.examPh")} value={exam} onChange={(e) => setExam(e.target.value)} />
    </div>
    {err && <p className="err">{err}</p>}
    <div className="grid">{courses.map((c) => <div className="card course-card" key={c.id} style={{ margin: 0 }}>
      <div>
        <h3 className="course-card-title"><a href={`#/course/${c.id}`}>{c.title}</a></h3>
        <p className="muted course-card-desc">{c.description}</p>
      </div>
      <div>
        <div className="row" style={{ gap: 4, marginBottom: 8 }}>
          {Object.entries((c as any).curriculumTags ?? {}).map(([k, v]) => { const text = tagText(k, v); return text ? <span key={k} className="badge">{text}</span> : null; })}
        </div>
        <div className="course-card-footer">
          <div className="row" style={{ gap: 4 }}>
            <span className="badge">{t("common.lessonsBadge", { n: c.lessons?.length ?? 0 })}</span>
            <span className="badge green">{t("common.published")}</span>
          </div>
          <a href={`#/course/${c.id}`} style={{ fontWeight: 700, fontSize: 14, textDecoration: "none" }}>{t("classroom.path.open")} →</a>
        </div>
      </div>
    </div>)}</div>
    {courses.length === 0 && <p className="muted">{t("classroom.catalog.none")}</p>}
  </>;
}

// ---------- C-2 course page ----------
function CoursePage({ id, me }: { id: string; me: any }) {
  const { t } = useI18n();
  const [c, setC] = useState<Course | null>(null); const [fresh, setFresh] = useState(""); const [enrolled, setEnrolled] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    get<{ course: Course; freshness: string }>(`/courses/${id}`).then((r) => { setC(r.course); setFresh(r.freshness); }).catch((e) => setErr(e.message));
    get<{ enrollments: { courseId: string }[] }>("/enrollments").then((r) => setEnrolled(r.enrollments.some((e) => e.courseId === id))).catch(() => {});
  }, [id]);
  if (!c) return err ? <p className="err">{err}</p> : <p className="muted">{t("common.loading")}</p>;
  const enroll = async () => { try { await post(`/courses/${id}/enroll`); setEnrolled(true); } catch (e) { setErr((e as Error).message); } };
  return <>
    <h1>{c.title} {fresh === "checking" && <span className="badge amber">{t("classroom.course.updatedOld")}</span>}</h1>
    <p className="muted">{c.description}</p>
    {!enrolled ? <button onClick={enroll}>{t("common.enroll")}</button> : <span className="badge green">{t("common.enrolled")}</span>}
    {(c as any).storyWorld && <p className="muted"><StoryBadge id={(c as any).storyWorld} />{(c as any).storyBlurb ? ` — ${(c as any).storyBlurb}` : ""}</p>}
    {me && (c as any).ownerUserId === me.id && <StoryPanel course={c} onSaved={(nc) => setC(nc)} />}
    {me && (c as any).ownerUserId === me.id && <ContextPanel />}
    {me && (c as any).ownerUserId === me.id && <BestiaryPanel course={c} me={me} />}
    {enrolled && <TutorBox courseId={c.id} a11y={me?.user?.accessibility === true} />}
    {enrolled && <MyGrowth courseId={c.id} />}
    {enrolled && <CourseGames courseId={c.id} />}
    {enrolled && <MySkills courseId={c.id} />}
    {err && <p className="err">{err}</p>}
    {c.sections?.length > 0 && c.sections.map((s) => <div key={s.id}>
      <h2>{s.ordinal}. {s.title}</h2>
      {c.lessons.filter((l) => l.sectionId === s.id).map((l) => <LessonRow key={l.id} c={c} l={l} enrolled={enrolled} />)}
    </div>)}
    {(!c.sections || c.sections.length === 0) && c.lessons.map((l) => <LessonRow key={l.id} c={c} l={l} enrolled={enrolled} />)}
    {c.glossary && c.glossary.length > 0 && <><h2>{t("classroom.course.glossary")}</h2>
      <div className="card">{c.glossary.map((g) => <p key={g.term}><b>{g.term}</b> — {g.definition}</p>)}</div></>}
  </>;
}
function StoryBadge({ id }: { id: string }) {
  const { t } = useI18n();
  const [w, setW] = useState<any>(null);
  useEffect(() => { get<{ worlds: any[] }>("/storyworlds").then((r) => setW(r.worlds.find((x) => x.id === id))).catch(() => {}); }, [id]);
  return <span className="badge">{w ? w.name : id} {t("classroom.story.world")}</span>;
}

// ---------- IN-4 story worlds: owner picks an arc template for the course ----------
function StoryPanel({ course, onSaved }: { course: Course; onSaved: (c: Course) => void }) {
  const { t } = useI18n();
  const [worlds, setWorlds] = useState<any[]>([]);
  const [worldId, setWorldId] = useState((course as any).storyWorld ?? "");
  const [blurb, setBlurb] = useState((course as any).storyBlurb ?? "");
  const [note, setNote] = useState("");
  useEffect(() => { get<{ worlds: any[] }>("/storyworlds").then((r) => setWorlds(r.worlds)).catch(() => {}); }, []);
  const save = async () => {
    try {
      const r = await put<{ story: { worldId: string | null; blurb: string | null } }>(`/courses/${course.id}/story`, { worldId: worldId || null, storyBlurb: blurb });
      onSaved({ ...course, storyWorld: r.story.worldId ?? undefined, storyBlurb: r.story.blurb ?? undefined } as Course);
      setNote(t("classroom.story.saved"));
    } catch (e) { setNote((e as Error).message); }
  };
  if (worlds.length === 0) return null;
  const w = worlds.find((x) => x.id === worldId);
  return <div className="card"><h3>{t("classroom.story.h")}</h3>
    <div className="row"><select value={worldId} onChange={(e) => setWorldId(e.target.value)}>
      <option value="">{t("classroom.story.none")}</option>
      {worlds.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
    </select></div>
    {w && <p className="muted">{w.blurb}</p>}
    {w && <p className="muted">{w.beats.join(" → ")}</p>}
    <input placeholder={t("classroom.story.blurbPh")} value={blurb} onChange={(e) => setBlurb(e.target.value)} />
    <button className="ghost" onClick={save}>{t("classroom.story.save")}</button>
    {note && <p className="muted">{note}</p>}</div>;
}

// ---------- IN-10 contexts: pick an everyday-life template, then create ----------
function ContextPanel() {
  const { t } = useI18n();
  const [ctxs, setCtxs] = useState<any[]>([]); const [note, setNote] = useState("");
  useEffect(() => { get<{ contexts: any[] }>("/contexts").then((r) => setCtxs(r.contexts)).catch(() => {}); }, []);
  if (!ctxs.length) return null;
  const create = async (id: string) => {
    try { const r = await post<{ course: Course }>("/courses/from-context", { contextId: id }); location.hash = `#/course/${r.course.id}`; }
    catch (e) { setNote((e as Error).message); }
  };
  return <div className="card"><h3>{t("classroom.ctx.h")}</h3>
    {ctxs.map((x) => <p key={x.id} className="row" style={{ justifyContent: "space-between" }}>
      <span><b>{x.name}</b> — <span className="muted">{x.blurb}</span></span>
      <button className="ghost" onClick={() => create(x.id)}>{t("classroom.ctx.create")}</button></p>)}
    {note && <p className="err">{note}</p>}</div>;
}

// ---------- IN-13 bestiary (LORE.md): owner manages creature cards + bindings ----------
function BestiaryPanel({ course, me }: { course: Course; me: any }) {
  const { t } = useI18n();
  const [defs, setDefs] = useState<any[]>([]);
  const [cards, setCards] = useState<any[]>([]);
  const [bindings, setBindings] = useState<any[]>([]);
  const [mode, setMode] = useState<"named" | "original">("named");
  const [creatureId, setCreatureId] = useState("");
  const [attack, setAttack] = useState(""); const [level, setLevel] = useState("1"); const [spec, setSpec] = useState("");
  const [body, setBody] = useState(""); const [head, setHead] = useState(""); const [tail, setTail] = useState("");
  const [targetType, setTargetType] = useState("exam"); const [targetId, setTargetId] = useState(""); const [bindCard, setBindCard] = useState("");
  const [note, setNote] = useState("");
  const reload = () => get<{ cards: any[]; bindings: any[] }>(`/courses/${course.id}/bestiary`).then((r) => { setCards(r.cards); setBindings(r.bindings); }).catch(() => {});
  useEffect(() => { get<{ creatures: any[] }>("/bestiary/creatures").then((r) => setDefs(r.creatures)).catch(() => {}); reload(); }, [course.id]);
  const create = async () => {
    try {
      const lvl = Number(level);
      const payload: any = mode === "named"
        ? { creatureId, attack, level: lvl, ...(spec ? { specialization: spec } : {}) }
        : { parts: { body, head, tail }, attack, level: lvl, ...(spec ? { specialization: spec } : {}) };
      await post(`/courses/${course.id}/bestiary`, payload);
      setNote(""); setAttack(""); setSpec(""); await reload();
    } catch (e) { setNote((e as Error).message); }
  };
  const bind = async () => {
    try { await post(`/courses/${course.id}/bestiary/${bindCard}/bind`, { targetType, targetId }); setNote(""); setTargetId(""); await reload(); }
    catch (e) { setNote((e as Error).message); }
  };
  return <div className="card"><h3>{t("classroom.bestiary.h")}</h3>
    {cards.length === 0 && <p className="muted">{t("classroom.bestiary.empty")}</p>}
    {cards.map((c) => <p key={c.id} className="row bestiary-row" style={{ justifyContent: "space-between" }}>
      <CreatureArt creatureId={c.creatureId ?? c.id} name={c.name} size={80} label={c.name} />
      <span><b>{c.name}</b> <span className="badge">{c.kind === "named" ? c.creatureId : t("classroom.bestiary.original")}</span> <span className="muted">L{c.level} · {c.attack}</span>
        {bindings.filter((b) => b.cardId === c.id).map((b) => <span key={b.id} className="badge green"> {t("classroom.bestiary.bound")} {b.targetType}:{b.targetId}</span>)}</span>
      <button className="ghost" onClick={() => setBindCard(c.id)}>{t("classroom.bestiary.bind")}</button></p>)}
    {bindCard && <div className="row">
      <select value={targetType} onChange={(e) => setTargetType(e.target.value)}>{["exam", "quiz", "final", "dungeon"].map((x) => <option key={x} value={x}>{x}</option>)}</select>
      <input placeholder={t("classroom.bestiary.targetPh")} value={targetId} onChange={(e) => setTargetId(e.target.value)} />
      <button onClick={bind}>{t("classroom.bestiary.bind")}</button>
      <button className="ghost" onClick={() => setBindCard("")}>{t("common.dismiss")}</button></div>}
    <div className="row">
      <select value={mode} onChange={(e) => setMode(e.target.value as any)}>
        <option value="named">{t("classroom.bestiary.named")}</option>
        <option value="original">{t("classroom.bestiary.original")}</option>
      </select>
      {mode === "named" && <select value={creatureId} onChange={(e) => setCreatureId(e.target.value)}>
        <option value="">—</option>
        {defs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select>}
      {mode === "original" && <>
        <input placeholder={t("classroom.bestiary.bodyPh")} value={body} onChange={(e) => setBody(e.target.value)} />
        <input placeholder={t("classroom.bestiary.headPh")} value={head} onChange={(e) => setHead(e.target.value)} />
        <input placeholder={t("classroom.bestiary.tailPh")} value={tail} onChange={(e) => setTail(e.target.value)} /></>}
    </div>
    <div className="row">
      <input placeholder={t("classroom.bestiary.attackPh")} value={attack} onChange={(e) => setAttack(e.target.value)} />
      <input placeholder={t("classroom.bestiary.levelPh")} value={level} onChange={(e) => setLevel(e.target.value)} style={{ width: "7em" }} />
      <input placeholder={t("classroom.bestiary.specPh")} value={spec} onChange={(e) => setSpec(e.target.value)} />
      <button onClick={create}>{t("classroom.bestiary.create")}</button>
    </div>
    {note && <p className="err">{note}</p>}</div>;
}

// ---------- IN-10 tutor: grounded answer + "explain simpler" one level lower ----------
export function TutorBox({ courseId, a11y = false }: { courseId: string; a11y?: boolean }) {
  const { t } = useI18n();
  const [q, setQ] = useState(""); const [ans, setAns] = useState<string | null>(null); const [note, setNote] = useState("");
  const [rec, setRec] = useState(false);
  const ask = async (simpler = false) => {
    try {
      const r = await post<{ entry: { answer: string | null; flagged: boolean } }>("/tutor/ask", { bookId: courseId, question: q, ...(simpler ? { simpler: true } : {}) });
      if (r.entry.answer) { setAns(r.entry.answer); setNote(""); } else { setAns(null); setNote(t("classroom.tutor.refused")); }
    } catch (e) { setNote((e as Error).message); }
  };
  // IN-11: record PCM on-device, send the WAV to the class-server recognizer
  // (accessibility mode only); the recognized text becomes the question.
  const mic = async () => {
    if (rec) return;
    setRec(true); setNote("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      const chunks: Float32Array[] = [];
      proc.onaudioprocess = (e) => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      src.connect(proc); proc.connect(ctx.destination);
      await new Promise((r) => setTimeout(r, 3000)); // fixed 3 s utterance
      proc.disconnect(); src.disconnect(); stream.getTracks().forEach((x) => x.stop());
      const pcm = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
      let o = 0; for (const c of chunks) { pcm.set(c, o); o += c.length; }
      const wav = new ArrayBuffer(44 + pcm.length * 2); const dv = new DataView(wav);
      const ws = (p: number, s: string) => { for (let i = 0; i < s.length; i++) dv.setUint8(p + i, s.charCodeAt(i)); };
      ws(0, "RIFF"); dv.setUint32(4, 36 + pcm.length * 2, true); ws(8, "WAVE"); ws(12, "fmt ");
      dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
      dv.setUint32(24, ctx.sampleRate, true); dv.setUint32(28, ctx.sampleRate * 2, true);
      dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); ws(36, "data"); dv.setUint32(40, pcm.length * 2, true);
      for (let i = 0; i < pcm.length; i++) dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i]!)) * 32767, true);
      let bin = ""; const bytes = new Uint8Array(wav);
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
      const r = await post<{ text: string }>("/me/voice/recognize", { audio: btoa(bin) });
      if (r.text) { setQ(r.text); setNote(""); } else setNote(t("classroom.tutor.voiceEmpty"));
      await ctx.close();
    } catch { setNote(t("classroom.tutor.voiceErr")); }
    setRec(false);
  };
  return <div className="card"><h3>{t("classroom.tutor.h")}</h3>
    <div className="row"><input placeholder={t("classroom.tutor.askPh")} value={q} onChange={(e) => setQ(e.target.value)} />
      <button onClick={() => ask()} disabled={!q.trim()}>{t("classroom.tutor.askBtn")}</button>
      {a11y && <button className="ghost" onClick={mic} disabled={rec} title={t("classroom.tutor.mic")}>{rec ? "…" : <Icon name="mic" size={18} />}</button>}</div>
    {ans && <><pre className="card" style={{ whiteSpace: "pre-wrap" }}>{ans}</pre>
      <button className="ghost" onClick={() => ask(true)}>{t("classroom.tutor.simpler")}</button></>}
    {note && <p className="muted">{note}</p>}</div>;
}

function LessonRow({ c, l, enrolled }: { c: Course; l: Lesson; enrolled: boolean }) {
  const { t } = useI18n();
  return <div className="card lesson-row-card">
    <div className="lesson-row-info">
      <span className="lesson-num-badge">{l.ordinal}</span>
      <div style={{ minWidth: 0 }}>
        <div><b>{l.ordinal}. {l.title}</b> <span className="badge">{fmt(l.durationSec)}</span></div>
        {l.summary && <p className="muted" style={{ margin: "4px 0 0" }}>{l.summary}</p>}
        {l.gateTask && <p style={{ margin: "4px 0 0" }}><b>{t("classroom.player.gateTask")}:</b> {l.gateTask}</p>}
        {l.criteria && l.criteria.length > 0 && <ul className="muted" style={{ margin: "4px 0 0", paddingInlineStart: 18 }}>
          {l.criteria.map((cr, i) => <li key={i}>{cr}</li>)}
        </ul>}
      </div>
    </div>
    {enrolled ? <a href={`#/play/${c.id}/${l.id}`}><button className="ghost" style={{ margin: 0 }}>{t("common.play")} →</button></a> : <span className="badge">{t("common.enrollToPlay")}</span>}
  </div>;
}

// ---------- C-5 player ----------
// ---------- IN-5 breathing pause — guided box breathing, strictly local (no mood data) ----------
export function BreathPause({ title, onDone, onSkip }: { title: string; onDone: () => void; onSkip: () => void }) {
  const { t } = useI18n();
  const [st, setSt] = useState(() => breathAt(0));
  useEffect(() => {
    const t0 = Date.now();
    const id = setInterval(() => {
      const s = breathAt(Date.now() - t0);
      setSt(s);
      if (s.done) { clearInterval(id); onDone(); }
    }, 120);
    return () => clearInterval(id);
  }, []);
  const label = st.phase === "inhale" ? t("classroom.breath.in") : st.phase === "hold" ? t("classroom.breath.hold") : t("classroom.breath.out");
  return <div className="card" style={{ textAlign: "center" }}>
    <h3>{title}</h3>
    <div style={{ width: 120, height: 120, margin: "10px auto", borderRadius: "50%",
      background: "radial-gradient(circle, var(--mor) 0%, var(--surface) 100%)",
      transform: `scale(${st.scale})`, transition: "transform 120ms linear" }} />
    <p><b>{label}</b> — {st.secLeft}s <span className="muted">({t("classroom.breath.cycleFmt", { i: st.cycle, n: DEFAULT_CYCLES })})</span></p>
    <button className="ghost" onClick={onSkip}>{t("classroom.breath.skip")}</button></div>;
}

// ---------- review queue (C-6 FSRS) ----------
function Review() {
  const { t } = useI18n();
  const [cards, setCards] = useState<any[]>([]); const [i, setI] = useState(0); const [done, setDone] = useState(0); const [err, setErr] = useState("");
  const load = () => get<{ cards: any[] }>("/review/due").then((r) => { setCards(r.cards); setI(0); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const grade = async (g: number) => {
    const c = cards[i];
    try { await post(`/review/${c.id}/grade`, { grade: g }); setDone(done + 1); setI(i + 1); if (i + 1 >= cards.length) load(); }
    catch (e) { setErr((e as Error).message); }
  };
  const c = cards[i];
  return <><h1>{t("classroom.review.h", { n: cards.length - i })}</h1>
    {err && <p className="err">{err}</p>}
    {!c && <p className="muted">{t("classroom.review.caughtUp")} {done > 0 && t("classroom.review.reviewedFmt", { n: done })}</p>}
    {c && <div className="card" style={{ width: "100%", maxWidth: 860 }}>
      <p className="muted">{t("classroom.review.cardFmt", { i: i + 1, n: cards.length, lesson: c.lessonId })}</p>
      <h3>{t("classroom.review.recall")}</h3>
      <div className="row">{[1, 2, 3, 4].map((g) => <button key={g} onClick={() => grade(g)}>{[t("classroom.review.again"), t("classroom.review.hard"), t("classroom.review.good"), t("classroom.review.easy")][g - 1]}</button>)}</div>
    </div>}
  </>;
}

// ---------- IN-8 coop dungeon — rooms, boss-exam, no losers ----------
export function DungeonsPanel({ t }: { t: any }) {
  const [ds, setDs] = useState<any[]>([]); const [ans, setAns] = useState<Record<string, string>>({}); const [note, setNote] = useState("");
  const load = () => get<{ dungeons: any[] }>("/me/dungeons").then((r) => setDs(r.dungeons)).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!ds.length) return null;
  const solve = async (dId: string, roomId?: string) => {
    const key = `${dId}:${roomId ?? "boss"}`;
    const r = await post<any>(roomId ? `/me/dungeons/${dId}/rooms/${roomId}/solve` : `/me/dungeons/${dId}/boss/solve`, { answer: ans[key] ?? "" });
    setNote(r.correct ? "" : r.error === "BOSS_LOCKED" ? t("classroom.dgn.locked") : t("classroom.dgn.wrong"));
    setAns({ ...ans, [key]: "" }); load();
  };
  return <>{ds.map((d) => <div key={d.id} className="card"><h3>{d.title}</h3>
    {d.rooms.map((r: any) => {
      const cleared = d.progress.clearedRoomIds.includes(r.id);
      return <div key={r.id} className="row" style={{ justifyContent: "space-between" }}>
        <span><Icon name={cleared ? "tick" : "door"} size={16} /> {r.title} — <span className="muted">{r.prompt}</span></span>
        {!cleared && <span className="row"><input value={ans[`${d.id}:${r.id}`] ?? ""} placeholder={t("classroom.dgn.answerPh")} onChange={(e) => setAns({ ...ans, [`${d.id}:${r.id}`]: e.target.value })} />
          <button className="ghost" onClick={() => solve(d.id, r.id)}>{t("classroom.dgn.solve")}</button></span>}</div>;
    })}
    <div className="row" style={{ justifyContent: "space-between" }}>
      <span><Icon name={d.progress.bossCleared ? "crown" : "swords"} size={18} /> <b>{d.boss.name}</b> — <span className="muted">{d.boss.prompt}</span></span>
      {!d.progress.bossCleared && <span className="row"><input value={ans[`${d.id}:boss`] ?? ""} placeholder={t("classroom.dgn.answerPh")} onChange={(e) => setAns({ ...ans, [`${d.id}:boss`]: e.target.value })} disabled={!d.progress.bossOpen} />
        <button className="ghost" onClick={() => solve(d.id)} disabled={!d.progress.bossOpen}>{t("classroom.dgn.solve")}</button></span>}
    </div>
    <p className="muted">{t("classroom.dgn.roomsFmt", { cleared: d.progress.clearedRoomIds.length, total: d.rooms.length })} · {t("classroom.dgn.contribFmt", { n: d.progress.contributions.length })}</p>
    {note && <p className="err">{note}</p>}</div>)}
  </>;
}

// ---------- IN-6 squad — classmates (IN-2 team) + AI companions ----------
export function SquadPanel({ t }: { t: any }) {
  const [squad, setSquad] = useState<any>(null); const [msgs, setMsgs] = useState<any[]>([]);
  const [comp, setComp] = useState("hoot"); const [text, setText] = useState(""); const [note, setNote] = useState("");
  const load = () => {
    get<{ team: any; companions: any[]; nudge: string | null }>("/me/squad").then(setSquad).catch(() => {});
    get<{ messages: any[] }>("/me/squad/messages").then((r) => setMsgs(r.messages)).catch(() => {});
  };
  useEffect(load, []);
  if (!squad) return null;
  const send = async () => {
    try {
      const r = await post<any>("/me/squad/messages", { companionId: comp, text });
      if (r.refused) setNote(t("classroom.squad.refused")); else setNote("");
      setText(""); load();
    } catch (e) { setNote((e as Error).message); }
  };
  const c = squad.companions.find((x: any) => x.id === comp);
  return <div className="card"><h3>{t("classroom.squad.h")}</h3>
    {squad.team && <p className="muted">{t("classroom.squad.teamFmt", { team: squad.team.name })}</p>}
    {squad.nudge && <p className="muted">{squad.nudge.quest ? t("classroom.squad.nudgeQuest", squad.nudge) : t("classroom.squad.nudge", { team: squad.nudge.team })}</p>}
    <div className="row">{squad.companions.map((x: any) =>
      <button key={x.id} className={`opt ${comp === x.id ? "sel" : ""}`} onClick={() => setComp(x.id)}>{x.name}</button>)}</div>
    <p className="muted">{c ? t("classroom.chat.tag.ai") : ""}</p>
    <div style={{ maxHeight: 180, overflowY: "auto" }}>
      {msgs.map((m) => <p key={m.id} className="muted">
        <b>{m.direction === "in" ? t("classroom.squad.you") : squad.companions.find((x: any) => x.id === m.companionId)?.name}</b>: {m.body}</p>)}
    </div>
    <div className="row"><input value={text} placeholder={t("classroom.squad.ph")} onChange={(e) => setText(e.target.value)} />
      <button onClick={send} disabled={!text.trim()}>{t("classroom.squad.send")}</button></div>
    {note && <p className="muted">{note}</p>}</div>;
}

// ---------- C-4 teacher → V-7 Teacher.tsx ----------
// ---------- BC wizard: book → units → assembly → tests → approve → publish ----------
function Books() {
  const { t } = useI18n();
  const [topics, setTopics] = useState<any[]>([]); const [books, setBooks] = useState<any[]>([]);
  const [sel, setSel] = useState(""); const [view, setView] = useState<any>({});
  const [f, setF] = useState({ title: "", format: "txt", rights: "mine", topicId: "" });
  const [ch, setCh] = useState({ title: "", content: "" });
  const [tf, setTf] = useState({ title: "" });
  const [model, setModel] = useState<any>(null);
  const [mf, setMf] = useState({ endpoint: "", model: "", keyEnv: "", textSendConsent: false, maxCallsPerRun: "24", maxCharsPerRun: "400000" });
  const [err, setErr] = useState(""); const [msg, setMsg] = useState("");
  const load = async () => {
    try {
      setTopics((await get<{ topics: any[] }>("/book-topics")).topics);
      setBooks((await get<{ books: any[] }>("/books")).books);
      const m = (await get<{ model: any }>("/author/model")).model;
      setModel(m);
      if (m) setMf({ endpoint: m.endpoint, model: m.model, keyEnv: m.keyEnv, textSendConsent: m.textSendConsent, maxCallsPerRun: String(m.maxCallsPerRun), maxCharsPerRun: String(m.maxCharsPerRun) });
    } catch (e) { setErr((e as Error).message); }
  };
  useEffect(() => { load(); }, []);
  const act = async (fn: () => Promise<any>, ok: string) => { setErr(""); setMsg(""); try { const r = await fn(); setMsg(ok + (typeof r === "object" ? ` — ${JSON.stringify(r).slice(0, 140)}` : "")); load(); } catch (e) { setErr((e as Error).message); } };
  const refreshBook = async (bid: string) => {
    setSel(bid); setErr("");
    try {
      const [u, g, a, tt, bk] = await Promise.all([
        get<{ units: any[] }>(`/books/${bid}/units`), get<{ gates: any[] }>(`/books/${bid}/gates`),
        get<{ assemblies: any[] }>(`/books/${bid}/assembly`).catch(() => ({ assemblies: [] })),
        get<{ tests: any[] }>(`/books/${bid}/tests`).catch(() => ({ tests: [] })),
        get<{ chapters: any[] }>(`/books/${bid}`).catch(() => ({ chapters: [] }))]);
      setView({ units: u.units, gates: g.gates, assemblies: a.assemblies, tests: tt.tests, chapters: bk.chapters });
    } catch { setView({ units: [], gates: [], assemblies: [], tests: [], chapters: [] }); }
  };
  const asm = view.assemblies?.[0];
  return <><h1>{t("classroom.books.h1")}</h1>
    {err && <p className="err">{err}</p>}{msg && <p className="ok">{msg}</p>}
    <div className="grid">
      <div className="card"><h3>{t("classroom.books.modelCard")} <Hint text={t("classroom.books.modelHint")} /></h3>
        <input placeholder={t("classroom.books.endpointPh")} value={mf.endpoint} onChange={(e) => setMf({ ...mf, endpoint: e.target.value })} />
        <div className="row"><input style={{ flex: 1 }} placeholder={t("classroom.books.modelPh")} value={mf.model} onChange={(e) => setMf({ ...mf, model: e.target.value })} />
          <input style={{ flex: 1 }} placeholder={t("classroom.books.keyEnvPh")} value={mf.keyEnv} onChange={(e) => setMf({ ...mf, keyEnv: e.target.value.toUpperCase() })} /></div>
        <div className="row"><input style={{ flex: 1 }} placeholder={t("classroom.books.maxCallsPh")} value={mf.maxCallsPerRun} onChange={(e) => setMf({ ...mf, maxCallsPerRun: e.target.value })} />
          <input style={{ flex: 1 }} placeholder={t("classroom.books.maxCharsPh")} value={mf.maxCharsPerRun} onChange={(e) => setMf({ ...mf, maxCharsPerRun: e.target.value })} /></div>
        <label className="row" style={{ gap: 6 }}><input type="checkbox" style={{ width: "auto" }} checked={mf.textSendConsent} onChange={(e) => setMf({ ...mf, textSendConsent: e.target.checked })} />
          <span className="muted">{t("classroom.books.consentLabel")}</span></label>
        <button onClick={() => act(() => put("/author/model", { ...mf, maxCallsPerRun: Number(mf.maxCallsPerRun), maxCharsPerRun: Number(mf.maxCharsPerRun) }), t("classroom.books.msgModelSaved"))}>{t("classroom.books.saveModel")}</button>
        {model && <div className="row">
          <span className={`badge ${model.keyPresent ? "green" : "red"}`}>{model.keyPresent ? t("classroom.books.keyPresent") : t("classroom.books.keyMissing")}</span>
          <span className={`badge ${model.textSendConsent ? "green" : "amber"}`}>{model.textSendConsent ? t("classroom.books.consentGranted") : t("classroom.books.noConsent")}</span>
          <span className="badge">{model.model}</span></div>}
      </div>
      <div className="card"><h3>{t("classroom.books.topicCard")} <Hint text={t("classroom.books.topicHint")} /></h3>
        <input placeholder={t("classroom.books.topicPh")} value={tf.title} onChange={(e) => setTf({ title: e.target.value })} />
        <button onClick={() => act(() => post("/book-topics", { title: tf.title }), t("classroom.books.msgTopicCreated"))}>{t("classroom.books.createTopic")}</button>
        {topics.map((tt) => <p key={tt.id} className="muted">{tt.title} <span className="badge">{tt.id.slice(0, 8)}</span></p>)}</div>
      <div className="card"><h3>{t("classroom.books.uploadCard")}</h3>
        <input placeholder={t("classroom.books.titlePh")} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <div className="row"><select aria-label="Формат" style={{ flex: "1 1 110px" }} value={f.format} onChange={(e) => setF({ ...f, format: e.target.value })}>
          {["epub", "pdf", "docx", "fb2", "txt"].map((x) => <option key={x} value={x}>{x.toUpperCase()}</option>)}</select>
          <select aria-label="Права на текст" style={{ flex: "1 1 150px" }} value={f.rights} onChange={(e) => setF({ ...f, rights: e.target.value })}>
            {([["mine", "Моя книга"], ["licensed", "Есть лицензия"], ["public_domain", "Общественное достояние"], ["other", "Другое"]] as const).map(([x, label]) => <option key={x} value={x}>{label}</option>)}</select>
          <select aria-label="Тема" style={{ flex: "2 1 180px" }} value={f.topicId} onChange={(e) => setF({ ...f, topicId: e.target.value })}>
            <option value="">{t("classroom.books.noTopic")}</option>{topics.map((tt) => <option key={tt.id} value={tt.id}>{tt.title}</option>)}</select></div>
        <label>Файл книги
          <input type="file" accept=".txt,.epub,text/plain,application/epub+zip" onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            const title = f.title.trim() || file.name.replace(/\.[^.]+$/, "");
            const format = file.name.toLowerCase().endsWith(".epub") ? "epub" : "txt";
            const raw = file.name.toLowerCase().endsWith(".txt") || file.type.startsWith("text")
              ? await file.text()
              : new TextDecoder("latin1").decode(await file.arrayBuffer());
            const runs = raw.match(/[ -~\n\r\t\u0400-\u04FF]{40,}/g);
            const content = (file.name.toLowerCase().endsWith(".txt") ? raw : (runs ?? []).join("\n")).slice(0, 100_000);
            await act(async () => {
              const created = await post<{ book: { id: string } }>("/books", { ...f, title, format });
              if (content.trim()) await post(`/books/${created.book.id}/chapters`, { title: file.name, content });
              return created;
            }, t("classroom.books.msgBookUploaded"));
          }} />
        </label>
        <button onClick={() => act(() => post("/books", f), t("classroom.books.msgBookUploaded"))}>{t("classroom.books.upload")}</button>
        {books.map((b) => <p key={b.id} className="muted" style={{ cursor: "pointer" }} onClick={() => refreshBook(b.id)}>
          {sel === b.id ? "▸ " : ""}{b.title} <span className="badge">{b.rights}</span><span className="badge green">{b.status}</span></p>)}</div>
      <div className="card"><h3>{t("classroom.books.chapterCard")}</h3>
        <input placeholder={t("classroom.books.chTitlePh")} value={ch.title} onChange={(e) => setCh({ ...ch, title: e.target.value })} />
        <textarea rows={4} placeholder={t("classroom.books.chTextPh")} value={ch.content} onChange={(e) => setCh({ ...ch, content: e.target.value })} />
        <button disabled={!sel} onClick={() => act(async () => { const r = await post(`/books/${sel}/chapters`, ch); refreshBook(sel); return r; }, t("classroom.books.msgChapterAdded"))}>{t("classroom.books.addChapter")}</button>
        <button disabled={!sel} onClick={() => act(async () => { const r = await post(`/books/${sel}/pipeline`, {}); refreshBook(sel); return r; }, t("classroom.books.msgPipelineRan"))}>{t("classroom.books.runPipeline")}</button>
        {view.chapters?.map((c: any) => <p key={c.id} className="muted">{c.ordinal}. {c.title}</p>)}</div>
    </div>
    {sel && <>
      <h2>{t("classroom.books.unitsGates")}</h2>
      {view.gates?.length > 0 && <div>{view.gates.map((g: any) => <div key={g.id} className="row">
        <span className={`badge ${g.verdict === "pass" ? "green" : "red"}`}>{t("classroom.books.gateBadge", { v: g.verdict, score: g.ngramScore.toFixed(2) })}</span>
        {g.perUnit?.flatMap((p: any) => p.issues).map((i: string, k: number) => <span key={k} className="badge red">{i}</span>)}
      </div>)}</div>}
      <div className="grid">{view.units?.map((u: any) => <div className="card" key={u.id}>
        <h3>{u.title}</h3><p className="muted">{u.summary}</p>
        <span className="badge">{u.provenance}</span><span className={`badge ${u.status === "approved" ? "green" : "amber"}`}>{u.status}</span>
        {u.status !== "approved" && <button className="ghost" onClick={() => act(async () => { const r = await post(`/units/${u.id}/approve`); refreshBook(sel); return r; }, t("classroom.books.msgApproved"))}>{t("classroom.books.approve")}</button>}
      </div>)}</div>
      <h2>{t("classroom.books.assembleH")}</h2>
      <button disabled={!sel} onClick={() => act(async () => { const r = await post(`/books/${sel}/assemble`, {}); refreshBook(sel); return r; }, t("classroom.books.msgAssemblyBuilt"))}>{t("classroom.books.assemble")}</button>
      {asm && <div className="card"><h3>{asm.title}</h3>
        <span className="badge">{t("classroom.books.modulesN", { n: asm.modules.length })}</span><span className="badge">{t("classroom.books.lessonsN", { n: asm.lessons.length })}</span>
        <span className="badge">{t("classroom.books.tocSim", { s: asm.tocSimilarity.toFixed(2) })}</span><span className="badge amber">{asm.status}</span>
        <h3>{t("classroom.books.lessonsH")}</h3>{asm.lessons.map((l: any) => <p key={l.id} className="muted">{l.ordinal + 1}. {l.title} — {fmt(l.durationSec)} · {t("classroom.books.unitsFmt", { n: l.unitIds.length })}</p>)}
      </div>}
      <h2>{t("classroom.books.testsH")}</h2>
      <button disabled={!asm} onClick={() => act(async () => { const r = await post(`/books/${sel}/tests/generate`, {}); refreshBook(sel); return r; }, t("classroom.books.msgTestsGenerated"))}>{t("classroom.books.genTests")}</button>
      {view.tests?.length > 0 && <p className="muted">{t("classroom.books.testsFmt", { n: view.tests.length, scopes: view.tests.map((x: any) => x.scope).join(", ") })}</p>}
      <h2>{t("classroom.books.publishH")}</h2>
      <button className="ghost" disabled={!asm} onClick={() => act(() => get(`/assemblies/${asm.id}/check`), t("classroom.books.msgCheck"))}>{t("classroom.books.runCheck")}</button>
      <button disabled={!asm || asm.status === "published"} onClick={() => act(() => post(`/assemblies/${asm.id}/publish`), t("classroom.books.msgPublished"))}>{t("classroom.books.approvePublish")}</button>
    </>}
  </>;
}

// ---------- R-3 certificate verify page (public, no auth) ----------
function CertVerify({ id }: { id: string }) {
  const { t, fmtDate } = useI18n();
  const [v, setV] = useState<any>(null); const [err, setErr] = useState("");
  useEffect(() => { get(`/certificates/${id}/verify`).then(setV).catch((e) => setErr(e.message)); }, [id]);
  if (err) return <p className="err">{err}</p>;
  if (!v) return <p className="muted">{t("common.loading")}</p>;
  const c = v.certificate;
  return <div className="card" style={{ width: "100%", maxWidth: 860 }}>
    <h2>{t("classroom.cert.title")}</h2>
    <span className={`badge ${v.valid ? "green" : "red"}`}>{v.valid ? t("classroom.cert.valid") : t("classroom.cert.invalid")}</span>
    <p><b>{c.displayName}</b> — {c.courseTitle}</p>
    <p className="muted">{t("classroom.cert.issued", { d: fmtDate(c.issuedAt as number) })} · {t("classroom.cert.lessons", { n: c.lessonsDone })}</p>
    <p className="muted" style={{ wordBreak: "break-all" }}>{t("classroom.cert.key", { id: c.keyId })}</p>
  </div>;
}

// ---------- app shell: account menu + bottom tabs (phone) ----------
function AccountMenu({ me, tourActive, onTour, onTheme, onThemeAuto, onLogout }: {
  me: { user: User; minor: boolean } | null;
  tourActive: boolean; onTour: () => void; onTheme: () => void; onThemeAuto: () => void; onLogout: () => void;
}) {
  const { t } = useI18n();
  const n = useNavText();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("mousedown", onDown); addEventListener("keydown", onKey);
    return () => { removeEventListener("mousedown", onDown); removeEventListener("keydown", onKey); };
  }, [open]);
  const [artChoice, setArtChoice] = useState<ArtChoice>(readArtChoice); // before any early return (hook order)
  if (!me) return <div key="signed-out" className="account-out"><a className="account-signin" href="#/login">{t("classroom.nav.signIn")}</a></div>;
  const name = me.user.displayName;
  const theme = (getTheme() ?? systemTheme()) === "day" ? t("classroom.theme.day") : t("classroom.theme.night");
  return <div key="signed-in" className="account" ref={ref}>
    {tourActive && <button type="button" className="theme-toggle" data-testid="nav-guided-tour-btn" onClick={onTour}>✕ {t("classroom.nav.stopTour")}</button>}
    <button type="button" className="account-btn" aria-expanded={open} aria-haspopup="menu" aria-label={`Account: ${name}`} onClick={() => setOpen((v) => !v)} data-testid="account-menu-btn">
      <span className="account-avatar" aria-hidden>{name.trim().charAt(0).toUpperCase() || "?"}</span>
      <span className="account-name">{name}</span>
    </button>
    {open && <div className="account-panel" role="menu">
      <p className="account-who"><b>{name}</b>{me.minor ? <span className="muted">{t("classroom.nav.minor")}</span> : null}</p>
      {!BRAND.theme && <button type="button" role="menuitem" className="account-item" onClick={onTheme}>{t("classroom.nav.themeMenu", { theme })}</button>}
      {!BRAND.theme && getTheme() && <button type="button" role="menuitem" className="account-item" onClick={onThemeAuto}>{t("classroom.nav.followDevice")}</button>}
      <label className="account-row">{t("classroom.nav.artStyle")}
        <select value={artChoice} onChange={(e) => { const v = e.target.value as ArtChoice; setArtChoice(v); writeArtChoice(v); }} aria-label={t("classroom.nav.artStyle")}>
          <option value="auto">{t("classroom.nav.artAuto")}</option><option value="kids">{t("classroom.nav.artKids")}</option><option value="teen">{t("classroom.nav.artTeen")}</option>
        </select></label>
      {!tourActive && <button type="button" role="menuitem" className="account-item" data-testid="nav-guided-tour-btn" onClick={() => { setOpen(false); onTour(); }}>{n("Guided tour")}</button>}
      <a role="menuitem" className="account-item" href="#/tutorial" onClick={() => setOpen(false)}>{n("Platform tutorial")}</a>
      <button type="button" role="menuitem" className="account-item danger" onClick={onLogout}>{t("classroom.nav.logOut")}</button>
    </div>}
  </div>;
}

/** Phone navigation: the four places a learner goes most + "More" (the full menu). */
function BottomTabs({ route, isTeacher, isPartner, menuOpen, onMore }: { route: string; isTeacher: boolean; isPartner: boolean; menuOpen: boolean; onMore: () => void }) {
  const { t } = useI18n();
  const n = useNavText();
  const { L } = useLeagueText();
  const [raidId, setRaidId] = useState<string | null>(null);
  useEffect(() => {
    if (isTeacher) return;
    get<{ raids: { id: string; open: boolean; won: boolean }[] }>("/me/raids")
      .then((r) => setRaidId(r.raids.find((x) => x.open)?.id ?? r.raids.find((x) => x.won)?.id ?? null)).catch(() => setRaidId(null));
  }, [isTeacher]);
  const learning = route === "/dashboard" || route.startsWith("/course/") || route.startsWith("/play/") || route.startsWith("/catalog");
  // the league build: a member's four places are learning and the league's three sections
  const leagueTabs: { href: string; icon: IconName; label: string; on: boolean }[] = [
    isPartner
      ? { href: "#/partners", icon: "flag", label: L("p.cab"), on: route.startsWith("/partners") }
      : { href: "#/dashboard", icon: "book", label: L("nav.learn"), on: learning },
    { href: "#/league/practice", icon: "compass", label: L("nav.practice"), on: route.startsWith("/league/practice") },
    { href: "#/league/jobs", icon: "cards", label: L("nav.jobs"), on: route.startsWith("/league/jobs") },
    { href: "#/league/showcase", icon: "star", label: L("nav.showcase"), on: route.startsWith("/league/showcase") },
  ];
  const tabs: { href: string; icon: IconName; label: string; on: boolean }[] = BRAND.league ? leagueTabs : isTeacher
    ? [
      { href: "#/dashboard", icon: "book", label: t("classroom.nav.myLearning"), on: route === "/dashboard" },
      { href: "#/teacher", icon: "flag", label: t("classroom.nav.teacher"), on: route.startsWith("/teacher") },
      { href: "#/catalog", icon: "compass", label: t("classroom.nav.catalog"), on: route.startsWith("/catalog") || route.startsWith("/course/") },
      { href: "#/messages", icon: "chat", label: t("classroom.nav.messages"), on: route.startsWith("/messages") },
    ]
    : [
      { href: "#/dashboard", icon: "book", label: n("Learn"), on: route === "/dashboard" || route.startsWith("/course/") || route.startsWith("/play/") },
      { href: raidId ? `#/raid/${raidId}` : "#/dashboard", icon: "swords", label: n("Battle"), on: route.startsWith("/raid/") && !route.endsWith("/cards") },
      { href: "#/collection", icon: "cards", label: n("Cards"), on: route.startsWith("/collection") || route.endsWith("/cards") || route.startsWith("/review") },
      { href: "#/hero", icon: "star", label: t("classroom.nav.hero"), on: route.startsWith("/hero") },
    ];
  return <nav className="bottom-tabs" aria-label={n("Main")}>
    {tabs.map((x) => <a key={x.label} href={x.href} className={x.on ? "on" : ""} aria-current={x.on ? "page" : undefined}><Icon name={x.icon} size={22} /><span>{x.label}</span></a>)}
    <button type="button" data-menu-toggle className={menuOpen ? "on" : ""} aria-expanded={menuOpen} aria-controls="header-menu" onClick={onMore}><Icon name="menu" size={22} /><span>{n("More")}</span></button>
  </nav>;
}
