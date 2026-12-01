/**
 * V-3 Student home is the hero map (queue 10).
 *
 * Top: the hero (portrait from the S-5 editor, private stats that only grow)
 * and the XP bar. Centre: the current course as a QuestPath — states come
 * from the server (/me/map): done, the suggested next lesson, open lessons,
 * checks, locked ones with the reason, the boss exam, the prologue start.
 * An open node goes straight to the player. Around it: squad (team-mates
 * "in the lesson / not" + labelled AI companions), pets, the card
 * collection, the class dungeon and the team quest. QR is a button that
 * opens a scanner (camera where the browser can read QR, paste otherwise).
 * No rankings, no comparisons, no emoji.
 */
import { useEffect, useRef, useState } from "react";
import { useNavText } from "./navText";
import { Moment } from "./Moment";
import { useI18n } from "@saitory/i18n/react";
import { get, getStudio, post } from "./api";
import { SquadPanel } from "./App";
import { CollectibleCard, SERVER_RARITY_TIER, GameButton, HeroStats, QuestPath, XPBar, type QuestArc, type QuestNode, type Rarity } from "./game";
import { Icon, type IconName } from "./icons";
import { Hint } from "./Hint";
import { HeroPortrait, type PortraitLook } from "./heroart";
import { CreatureArt } from "./creatureart";
import { BossFigure } from "./BossFigure";
import { CardsLink, RaidCard } from "./Raid";
import { CampfireRestWidget, KnowledgeMerchantPanel } from "./MerchantCampfire";
import { FeatureGate, FeatureIntro } from "./Guides";
import { Albums } from "./Albums";
import { Deck } from "./Deck";

type MapNode = { id: string; kind: "lesson" | "check" | "boss"; title: string; state: "done" | "current" | "open" | "locked" | "boss"; lessonId?: string; reason?: string; reasonTitle?: string; cleared?: boolean; start?: boolean };
type HeroMap = { courseId: string; title: string; arcs: { id: string; title: string; nodes: MapNode[] }[]; currentLessonId: string | null; doneLessons: number; totalLessons: number };
type Gamify = { xp: number; level: number; into: number; toNext: number; due: number; streak?: { current: number; best: number } };

const CHAR_ICON: Record<string, IconName> = { accuracy: "star", speed: "bolt", persistence: "flame", attentiveness: "eye", creativity: "compass" };
const RARITY: Record<string, Rarity> = SERVER_RARITY_TIER;
const svgUri = (art: string) => art.startsWith("data:image/") ? art : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(art)}`;

function TeacherHome() {
  const [courses, setCourses] = useState<{ courseId: string; title: string; status: string }[]>([]);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    get<{ courses: { courseId: string; title: string; status: string }[] }>("/teacher/dashboard").then((d) => setCourses(d.courses)).catch(() => setCourses([]));
    get<{ classes: { id: string; name: string }[] }>("/me/classes").then((d) => setClasses(d.classes)).catch(() => setClasses([]));
  }, []);
  return <div>
    <h2>Мои классы</h2>
    {classes.length === 0 ? <p className="muted">Пока нет классов.</p> : classes.map((c) => <p key={c.id}>{c.name}</p>)}
    <h2>Мои курсы</h2>
    {courses.length === 0 ? <p className="muted">Пока нет курсов.</p> : courses.map((c) => <p key={c.courseId}>{c.title} <span className="badge">{c.status}</span></p>)}
    <p><a href="#/teacher">Открыть кабинет преподавателя</a></p>
  </div>;
}

export function Home({ me }: { me: any }) {
  const tr = useNavText();
  const { t } = useI18n();
  const isTeacher = (me?.roles ?? []).some((r: { kind: string }) => r.kind === "teacher");
  const [map, setMap] = useState<HeroMap | null>(null);
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);
  const [pct, setPct] = useState<Record<string, number>>({});
  const [dash, setDash] = useState<{ completed?: number; resumePositionSec?: number; pct?: number }[]>([]);
  const [g, setG] = useState<Gamify | null>(null);
  // celebrate a new hero level once: compare with the last level this device has shown
  const [levelUp, setLevelUp] = useState(false);
  useEffect(() => {
    if (!g) return;
    let seen = 0;
    try { seen = Number(localStorage.getItem("hero_level_seen") ?? 0); } catch { /* private mode */ }
    if (seen && g.level > seen) setLevelUp(true);
    try { localStorage.setItem("hero_level_seen", String(g.level)); } catch { /* private mode */ }
  }, [g?.level]);
  const [hero, setHero] = useState<{ look: PortraitLook; chars: Record<string, number> } | null>(null);
  const [lockNote, setLockNote] = useState("");
  const [loaded, setLoaded] = useState(false);
  const loadMap = (courseId?: string) =>
    get<{ map: HeroMap | null; courses: { id: string; title: string }[] }>(`/me/map${courseId ? `?courseId=${encodeURIComponent(courseId)}` : ""}`)
      .then((r) => { setMap(r.map); setCourses(r.courses); setLoaded(true); }).catch(() => setLoaded(true));
  useEffect(() => {
    loadMap();
    get<Gamify>("/gamify").then(setG).catch(() => {});
    get<{ hero: { look: PortraitLook; chars: Record<string, number> } }>("/me/hero").then((r) => setHero(r.hero)).catch(() => {});
    get<{ courses: { courseId: string; pct: number; completed?: number; resumePositionSec?: number }[] }>("/dashboard").then((d) => { setDash(d.courses); setPct(Object.fromEntries(d.courses.map((c) => [c.courseId, c.pct]))); }).catch(() => {});
  }, []);

  const lockReason = (n: MapNode) => n.reason === "prev_gate" || n.reason === "gate" ? t("classroom.home.lockedGate", { title: n.reasonTitle ?? "" }) : "";
  // the lock reason is written once per chapter (on its first locked step) —
  // repeating it under every node made the map unreadable; tapping any lock still explains it
  const arcs: QuestArc[] = (map?.arcs ?? []).map((a) => ({
    id: a.id, title: a.title,
    nodes: a.nodes.map((n, i): QuestNode => ({
      id: n.id, title: n.title, state: n.state,
      ...(n.state === "locked" && !a.nodes.slice(0, i).some((m) => m.state === "locked") ? { reason: n.reasonTitle ?? "" } : {}),
      ...(n.kind === "check" ? { icon: "eye" as IconName } : {}),
      ...(n.start && n.state !== "locked" ? { note: t("classroom.home.startHere") } : n.cleared ? { note: t("classroom.home.cleared") } : {}),
    })),
  }));
  const byId = new Map((map?.arcs ?? []).flatMap((a) => a.nodes).map((n) => [n.id, n]));
  const select = (q: QuestNode) => {
    const n = byId.get(q.id);
    if (!n || !map) return;
    if (n.lessonId) location.hash = `#/play/${map.courseId}/${n.lessonId}`;
    else location.hash = `#/course/${map.courseId}`; // checks and the boss live on the course page
  };
  const locked = (q: QuestNode) => { const n = byId.get(q.id); if (n) setLockNote(lockReason(n)); };
  const name = (me?.user?.displayName ?? "").trim().split(/\s+/)[0] ?? "";
  const studying = (map?.doneLessons ?? 0) > 0 || dash.some((c) => (c.completed ?? 0) > 0 || (c.resumePositionSec ?? 0) > 0 || (c.pct ?? 0) > 0);

  const current = map?.currentLessonId ? (map.arcs.flatMap((x) => x.nodes).find((n) => n.lessonId === map.currentLessonId) ?? null) : null;
  const refreshXp = () => get<Gamify>("/gamify").then(setG).catch(() => {});
  void refreshXp;

  // "Today": who I am, ONE next step, at most three things for today, the path.
  // Everything else lives on its own page (Team, Cards & pets, Camp).
  return <div className="home today">
    <section className="home-hero">
      <div className="home-hero-id">
        {hero && <a href="#/hero" className="home-hero-link" aria-label={t("classroom.gear.open")}><HeroPortrait look={hero.look} size={72} label={t("classroom.squad.you")} /></a>}
        <div>
          <h1 className="home-hi">{t("classroom.dash.hi", { name })}</h1>
          {g?.streak && g.streak.current > 0 && <p className="home-streak"><Icon name="flame" size={16} />{t("classroom.home.streak", { n: g.streak.current })}</p>}
        </div>
      </div>
      {studying && g && <div className="home-xp"><XPBar level={g.level} xp={g.into} target={g.toNext} next={t("classroom.home.toNext", { n: g.toNext - g.into })} leveledUp={levelUp} /></div>}
      {levelUp && <div className="moment-overlay"><Moment kind="levelup" onDone={() => setLevelUp(false)} /></div>}
    </section>

    {studying && <ClassLiveEventBanner />}

    {!loaded ? <p className="muted">{t("common.loading")}</p> : <section className="today-next" aria-labelledby="today-next-h">
      <p className="today-eyebrow" id="today-next-h">{tr(studying ? "Your next step" : "Start here")}</p>
      {map?.currentLessonId ? <>
        <h2 className="today-next-title">{current?.title ?? map.title}</h2>
        <p className="muted">{map.title} · {t("classroom.dash.lessonsFmt", { done: map.doneLessons, total: map.totalLessons })}</p>
        <GameButton variant="primary" icon="arrow" onClick={() => { location.hash = `#/play/${map.courseId}/${map.currentLessonId}`; }}>
          {studying ? t("classroom.home.continue") : t("classroom.home.startEntry")}
        </GameButton>
      </> : isTeacher ? <TeacherHome /> : <p className="muted">{t("classroom.dash.noEnroll")}<a href="#/catalog">{t("classroom.dash.browseCatalog")}</a>.</p>}
    </section>}

    {studying && <TodayTiles due={g?.due ?? 0} />}
    {studying && <HomeworkCard />}

    {studying && map && <section className="home-map">
      <div className="home-map-head">
        <h2>{tr("Your path")}</h2>
        <span className="muted">{t("classroom.dash.lessonsFmt", { done: map.doneLessons, total: map.totalLessons })}</span>
      </div>
      {courses.length > 1 && <div className="chips" role="tablist" aria-label={t("classroom.dash.myCourses")}>
        {courses.map((c) => <button key={c.id} role="tab" aria-selected={map?.courseId === c.id} className={`chip ${map?.courseId === c.id ? "sel" : ""}`} onClick={() => loadMap(c.id)}>
          {c.title}{pct[c.id] !== undefined ? ` · ${pct[c.id]}%` : ""}</button>)}
      </div>}
      <QuestPath arcs={arcs} onSelect={select} onLocked={locked} hereLabel={t("classroom.home.next")}
        arcLabel={(i) => t("classroom.home.arc", { n: i })} lockedLabel={(r) => t("classroom.home.lockedGate", { title: r })} />
      {lockNote && <p className="home-lock" role="status"><Icon name="lock" size={16} />{lockNote}</p>}
    </section>}

    {studying && <div className="today-more" role="navigation" aria-label={tr("More places")}>
      <a href="#/team"><Icon name="flag" size={20} /><span><b>{tr("Team")}</b><small>{tr("Squad, team quest, class arena")}</small></span></a>
      <a href="#/collection"><Icon name="cards" size={20} /><span><b>{tr("Cards & pets")}</b><small>{tr("Your collection")}</small></span></a>
      <a href="#/studio"><Icon name="sparkle" size={20} /><span><b>{tr("Atelier")}</b><small>{tr("Briefs, critique, your work")}</small></span></a>
      <a href="#/workbench"><Icon name="eye" size={20} /><span><b>{tr("Workbench")}</b><small>{tr("Train your eye and ear")}</small></span></a>
      <a href="#/training"><Icon name="flame" size={20} /><span><b>{tr("Camp")}</b><small>{tr("Practice, campfire, merchant")}</small></span></a>
    </div>}
  </div>;
}

type Tile = { key: string; icon: IconName; title: string; sub: string; href: string; tone: "battle" | "review" | "mistakes" | "quest" };
/** Up to three things worth doing today, most useful first. */
function TodayTiles({ due }: { due: number }) {
  const { t } = useI18n();
  const tr = useNavText();
  const [raid, setRaid] = useState<{ id: string; title: string; open: boolean; won: boolean; hpLeft: number | null; hpMax: number | null } | null | undefined>(undefined);
  const [openMistakes, setOpenMistakes] = useState(0);
  const [quest, setQuest] = useState<{ title?: string } | null>(null);
  const [brief, setBrief] = useState<{ title: string; waiting: number } | null>(null);
  useEffect(() => {
    // today's warm-up, if the course has a studio and the learner has not shared yet; else works waiting for a critique
    getStudio().then((s) => {
      const warmup = s.discipline ? s.briefs.find((b) => b.kind === "warmup" && !b.mine) : undefined;
      setBrief(warmup ? { title: warmup.title, waiting: 0 } : s.discipline && s.critQueue.length ? { title: "", waiting: s.critQueue.length } : null);
    }).catch(() => {});
    get<{ raids: any[] }>("/me/raids").then((r) => setRaid(r.raids.find((x) => x.open && !x.won) ?? null)).catch(() => setRaid(null));
    get<{ stats: { openCount: number } }>("/mistakes").then((r) => setOpenMistakes(r.stats?.openCount ?? 0)).catch(() => {});
    get<{ team: { name: string } | null; quests: { title: string; total: number; goal: number; done: boolean }[] }>("/me/class-teams").then((r) => {
      const q = r?.team ? r.quests.find((x) => !x.done) : undefined;
      setQuest(q ? { title: `${q.title} · ${q.total}/${q.goal}` } : null); // only an unfinished quest is a "today" item
    }).catch(() => {});
  }, []);
  const tiles: Tile[] = [];
  if (raid) tiles.push({
    key: "battle", icon: "swords", tone: "battle", title: raid.title, href: `#/raid/${raid.id}`,
    sub: raid.hpMax ? tr("Boss strength {n}% — help your team").replace("{n}", String(Math.round(100 * (raid.hpLeft ?? 0) / Math.max(1, raid.hpMax)))) : t("classroom.raid.toBattle"),
  });
  if (brief) tiles.push(brief.title
    ? { key: "studio", icon: "sparkle", tone: "quest", title: tr("Today's warm-up"), sub: brief.title, href: "#/studio" }
    : { key: "studio", icon: "eye", tone: "quest", title: tr("Give a critique"), sub: tr(brief.waiting === 1 ? "{n} work is waiting in your class" : "{n} works are waiting in your class").replace("{n}", String(brief.waiting)), href: "#/studio" });
  if (due > 0) tiles.push({ key: "review", icon: "book", tone: "review", title: tr("Review"), sub: t(due === 1 ? "classroom.dash.cardsDue_one" : "classroom.dash.cardsDue", { n: due }), href: "#/review" });
  if (openMistakes > 0) tiles.push({ key: "mistakes", icon: "flame", tone: "mistakes", title: t("classroom.mistakes.homeTitle"), sub: t("classroom.mistakes.homePending", { n: openMistakes }), href: "#/mistakes" });
  if (quest) tiles.push({ key: "quest", icon: "flag", tone: "quest", title: tr("Team quest"), sub: quest.title ?? tr("Your team is waiting"), href: "#/team" });
  if (raid === undefined || !tiles.length) return null;
  return <section className="today-tiles" aria-label={tr("Today")}>
    {tiles.slice(0, 3).map((x) => <a key={x.key} href={x.href} className={`today-tile tone-${x.tone}`}>
      <span className="today-tile-ic"><Icon name={x.icon} size={22} /></span>
      <span className="today-tile-txt"><b>{x.title}</b><small>{x.sub}</small></span>
      <Icon name="arrow" size={18} />
    </a>)}
  </section>;
}

/** #/team — everything about playing together, moved off the home page. */
export function TeamPage() {
  const { t } = useI18n();
  const [map, setMap] = useState<{ courseId: string; currentLessonId: string | null } | null>(null);
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);
  const [hero, setHero] = useState<{ look: PortraitLook; chars: Record<string, number> } | null>(null);
  const [g, setG] = useState<Gamify | null>(null);
  useEffect(() => {
    get<{ map: { courseId: string; currentLessonId: string | null } | null; courses: { id: string; title: string }[] }>("/me/map").then((r) => { setMap(r.map); setCourses(r.courses); }).catch(() => {});
    get<{ hero: { look: PortraitLook; chars: Record<string, number> } }>("/me/hero").then((r) => setHero(r.hero)).catch(() => {});
    get<Gamify>("/gamify").then(setG).catch(() => {});
  }, []);
  const refresh = () => get<Gamify>("/gamify").then(setG).catch(() => {});
  return <div className="home team-page">
    <h1>Команда</h1>
    <div className="home-grid">
      <SquadCard courseId={map?.courseId ?? null} lessonId={map?.currentLessonId ?? null} />
      <TeamQuestCard />
      {hero && <HeroStats alias={t("classroom.squad.you")} level={g?.level ?? 0} avatar={<HeroPortrait look={hero.look} size={40} />}
        stats={Object.entries(hero.chars).map(([k, v]) => ({ name: t(`classroom.home.char.${k}`), icon: CHAR_ICON[k] ?? "star", value: v }))} />}
    </div>
    <LiveClassArenaCard onXpEarned={refresh} />
    <DungeonCard />
    <CoopSocialPanel courseId={map?.courseId ?? null} lessonId={map?.currentLessonId ?? null} courses={courses} onXpChange={refresh} />
    <details className="card home-ask"><summary><Icon name="star" size={18} />{t("classroom.home.askCompanion")}</summary><SquadPanel t={t} /></details>
  </div>;
}

/** #/collection — knowledge cards and pets, with a way into the card game. */
export function CollectionPage() {
  return <div className="home collection-page">
      <div className="home-map-head"><h1>Карточки и питомцы</h1><CardsLink /></div>
    <FeatureIntro id="albums" />
    <Albums />
      <h2 className="deck-h">Предметы и питомцы</h2>
    <FeatureGate feature="pets"><FeatureIntro id="pets" /><Deck /></FeatureGate>
    <QrButton />
  </div>;
}

/** Campfire and merchant now live in the Camp. */
export function CampRestAndShop() {
  return <div className="camp-extras">
    <CampfireRestWidget />
    <KnowledgeMerchantPanel />
  </div>;
}

/** Proposal #5: Class community goal and squad SOS beacon */
function CoopSocialPanel({
  courseId,
  lessonId,
  courses,
  onXpChange,
}: {
  courseId: string | null;
  lessonId: string | null;
  courses: { id: string; title: string }[];
  onXpChange: () => void;
}) {
  const { t } = useI18n();
  const [data, setData] = useState<{
    classId: string | null;
    beacons: {
      id: string;
      requesterName: string;
      requesterRole: string;
      helperName: string | null;
      courseId: string;
      courseTitle: string;
      lessonTitle: string | null;
      teamName: string | null;
      topic: string;
      status: "open" | "assisted";
      assistCardCode: string | null;
      mine: boolean;
      canAssist: boolean;
    }[];
    topics: { code: string; labelKey: string; labelEn: string }[];
    assistCards: { code: string; labelKey: string; noteEn: string; itemKind: string }[];
    communityGoal: {
      id: string;
      classId: string;
      title: string;
      targetXp: number;
      currentXp: number;
      rewardTitle: string;
      contributions: Record<string, number>;
      status: "active" | "completed";
    } | null;
  } | null>(null);
  const [selectedTopic, setSelectedTopic] = useState("stuck_concept");
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [cardChoice, setCardChoice] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [flash, setFlash] = useState("");

  const reload = () => {
    get<any>("/squads/sos")
      .then((r) => {
        setData(r);
        if (!selectedCourseId && (courseId || courses[0]?.id)) {
          setSelectedCourseId(courseId ?? courses[0]?.id ?? "");
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    reload();
  }, [courseId, courses.length]);

  if (!data || !data.classId) return null;

  const sendSos = () => {
    const cid = selectedCourseId || courseId || courses[0]?.id || "";
    if (!cid || sending) return;
    setSending(true);
    post<any>("/squads/sos", { courseId: cid, lessonId, topic: selectedTopic })
      .then(() => {
        setSending(false);
        reload();
      })
      .catch(() => setSending(false));
  };

  const assistBeacon = (beaconId: string) => {
    const assistCardCode = cardChoice[beaconId] || "card_step_by_step";
    post<any>(`/squads/sos/${encodeURIComponent(beaconId)}/assist`, { assistCardCode })
      .then((res) => {
        setFlash(`+${res.xpAwarded ?? 20} опыта`);
        reload();
        onXpChange();
      })
      .catch(() => {});
  };

  const rallyGoal = () => {
    if (!data.classId) return;
    post<any>(`/classes/${encodeURIComponent(data.classId)}/community-goal/contribute`, { xp: 15 })
      .then(() => reload())
      .catch(() => {});
  };

  const goal = data.communityGoal;
  const goalPct = goal ? Math.min(100, Math.round((goal.currentXp / Math.max(1, goal.targetXp)) * 100)) : 0;

  return (
    <div className="home-grid" style={{ marginBottom: 16 }}>
      {goal && (
        <section className="panel home-card" data-testid="class-community-goal-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
            <div>
              <h3><Icon name="flag" />{t("classroom.communityGoal.h")} <Hint text={t("classroom.communityGoal.eyebrow")} /></h3>
            </div>
            <span className="pill" data-testid="community-goal-xp">
              <Icon name="flame" size={14} /> {t("classroom.communityGoal.progress", { curr: goal.currentXp, target: goal.targetXp, pct: goalPct })}
            </span>
          </div>
          <p style={{ margin: "6px 0", fontWeight: 600 }}>{goal.title}</p>
          <div
            className="track home-tq-track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={goal.targetXp}
            aria-valuenow={goal.currentXp}
            style={{ margin: "8px 0" }}
          >
            <div className="track-fill" style={{ width: `${goalPct}%` }} />
          </div>
          <p className="muted" style={{ margin: "6px 0" }}>
            <Icon name="crown" size={14} /> {t("classroom.communityGoal.reward", { reward: goal.rewardTitle })}
          </p>
          {Object.keys(goal.contributions ?? {}).length > 0 && (
            <div className="chips" style={{ marginTop: 8, marginBottom: 8 }}>
              {Object.entries(goal.contributions).map(([sqName, xpVal]) => (
                <span key={sqName} className="pill">
                  <Icon name="shield" size={13} /> {sqName}: {xpVal} XP
                </span>
              ))}
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 8 }}>
            {goal.status === "completed" ? (
              <span className="pill"><Icon name="tick" size={14} /> {t("classroom.communityGoal.completed")}</span>
            ) : (
              <span className="row"><GameButton variant="quiet" icon="flame" data-testid="community-goal-boost-btn" onClick={rallyGoal}>
                {t("classroom.communityGoal.boostBtn")}
              </GameButton></span>
            )}
            <a className="home-link" href="#/hero">
              <Icon name="star" size={14} /> {t("classroom.skills.h")}
            </a>
          </div>
        </section>
      )}

      <section className="panel home-card" data-testid="squad-sos-beacon-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
          <div>
            <h3><Icon name="flame" />{t("classroom.sos.h")} <Hint text={`${t("classroom.sos.eyebrow")}. ${t("classroom.sos.sub")}`} /></h3>
          </div>
          {flash && (
            <span className="pill" role="status" data-testid="sos-assist-xp-flash">
              <Icon name="star" size={14} /> {flash}
            </span>
          )}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 12 }}>
          {courses.length > 1 && (
            <select
              aria-label={t("classroom.dash.myCourses")}
              value={selectedCourseId || courseId || courses[0]?.id || ""}
              onChange={(e) => setSelectedCourseId(e.target.value)}
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          )}
          <select
            aria-label={t("classroom.sos.eyebrow")}
            data-testid="sos-topic-select"
            value={selectedTopic}
            onChange={(e) => setSelectedTopic(e.target.value)}
          >
            {data.topics.map((tp) => {
              const label = t(tp.labelKey).startsWith("⟦") ? tp.labelEn : t(tp.labelKey);
              return <option key={tp.code} value={tp.code}>{label}</option>;
            })}
          </select>
          <GameButton
            variant="primary"
            icon="flame"
            data-testid="sos-send-btn"
            disabled={sending}
            onClick={sendSos}
          >
            {sending ? t("classroom.sos.sending") : t("classroom.sos.sendBtn")}
          </GameButton>
        </div>

        {data.beacons.length === 0 ? (
          <p className="muted">{t("classroom.sos.empty")}</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {data.beacons.slice(0, 6).map((b) => {
              const topicLabel = t(`classroom.sos.topic.${b.topic}`).startsWith("⟦")
                ? b.topic
                : t(`classroom.sos.topic.${b.topic}`);
              return (
                <div
                  key={b.id}
                  data-testid={`sos-beacon-${b.id}`}
                  className="card"
                  style={{ padding: 10, display: "flex", flexDirection: "column", gap: 6 }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span>
                      <b>{b.requesterName}</b>
                      {b.teamName ? <span className="muted"> · {b.teamName}</span> : null}
                      {" — "}
                      <span>{b.courseTitle}</span>
                      {b.lessonTitle ? <span className="muted"> ({b.lessonTitle})</span> : null}
                    </span>
                    <span className="pill">
                      <Icon name={b.status === "assisted" ? "tick" : "flame"} size={13} /> {topicLabel}
                    </span>
                  </div>
                  {b.status === "assisted" ? (
                    <p className="muted" style={{ margin: 0 }}>
                      <Icon name="heart" size={14} /> {t("classroom.sos.assisted", { name: b.helperName ?? "" })}
                      {b.assistCardCode ? ` · ${t(`classroom.sos.card.${b.assistCardCode}`)}` : ""}
                    </p>
                  ) : b.canAssist ? (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                      <select
                        aria-label={t("classroom.sos.assistBtn")}
                        data-testid={`sos-card-select-${b.id}`}
                        value={cardChoice[b.id] ?? "card_step_by_step"}
                        onChange={(e) => setCardChoice({ ...cardChoice, [b.id]: e.target.value })}
                      >
                        {data.assistCards.map((c) => {
                          const cl = t(c.labelKey).startsWith("⟦") ? c.noteEn : t(c.labelKey);
                          return <option key={c.code} value={c.code}>{cl}</option>;
                        })}
                      </select>
                      <GameButton
                        variant="primary"
                        icon="heart"
                        data-testid={`sos-assist-btn-${b.id}`}
                        onClick={() => assistBeacon(b.id)}
                      >
                        {t("classroom.sos.assistBtn")}
                      </GameButton>
                    </div>
                  ) : (
                    <span className="muted"><Icon name="compass" size={14} /> {t("classroom.sos.mine")}</span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

/** Squad on the home screen: team-mates in the current lesson + labelled AI companions. */
function SquadCard({ courseId, lessonId }: { courseId: string | null; lessonId: string | null }) {
  const { t } = useI18n();
  const [sq, setSq] = useState<{ team: { name: string } | null; companions: { id: string; name: string; tag: string }[]; nudge: { team: string; quest: string | null } | null } | null>(null);
  const [mates, setMates] = useState<{ name: string; inLesson: boolean }[]>([]);
  useEffect(() => { get<any>("/me/squad").then(setSq).catch(() => {}); }, []);
  useEffect(() => {
    if (!courseId || !lessonId) return;
    get<{ mates: { name: string; inLesson: boolean }[] }>(`/me/room?courseId=${encodeURIComponent(courseId)}&lessonId=${encodeURIComponent(lessonId)}`)
      .then((r) => setMates(r.mates)).catch(() => {});
  }, [courseId, lessonId]);
  if (!sq) return null;
  return <section className="panel home-card home-squad">
    <h3><Icon name="compass" />{t("classroom.panel.squad")}</h3>
    {sq.team ? <p className="sq-team"><Icon name="flag" size={16} />{sq.team.name}</p> : <p className="muted">{t("classroom.squad.noTeam")}</p>}
    {mates.map((x, i) => <div key={i} className={`sq-mate ${x.inLesson ? "on" : ""}`}>
      <span className="sq-ava">{x.name.slice(0, 1)}</span><span className="sq-name">{x.name}</span>
      <span className="sq-state">{x.inLesson ? t("classroom.squad.inLesson") : t("classroom.squad.notIn")}</span></div>)}
    {sq.companions.map((c) => <div key={c.id} className="sq-mate ai">
      <span className="sq-ava"><Icon name="star" size={16} /></span><span className="sq-name">{c.name}</span><span className="tag">{t("classroom.chat.tag.ai")}</span></div>)}
    {sq.nudge && <p className="muted home-nudge">{sq.nudge.quest ? t("classroom.squad.nudgeQuest", { team: sq.nudge.team, quest: sq.nudge.quest }) : t("classroom.squad.nudge", { team: sq.nudge.team })}</p>}
  </section>;
}

/** IN-2 team quest: team sums only, never per-student counters. */
function TeamQuestCard() {
  const { t } = useI18n();
  const [tq, setTq] = useState<{ team: { name: string } | null; quests: { id: string; title: string; total: number; goal: number; done: boolean }[] } | null>(null);
  useEffect(() => { get<any>("/me/class-teams").then(setTq).catch(() => {}); }, []);
  if (!tq?.team) return null;
  return <section className="panel home-card">
    <h3><Icon name="flag" />{t("classroom.home.teamQuest")}</h3>
    {tq.quests.length === 0 && <p className="muted">{t("classroom.dash.noTeamQuests")}</p>}
    {tq.quests.map((q) => <div key={q.id} className="home-tq">
      <p className="home-tq-title">{q.done && <Icon name="tick" size={16} />}{q.title}</p>
      <div className="track home-tq-track" role="progressbar" aria-valuemin={0} aria-valuemax={q.goal} aria-valuenow={q.total}>
        <div className="track-fill" style={{ width: `${Math.min(100, (q.total / Math.max(1, q.goal)) * 100)}%` }} /></div>
      <p className="muted">{t("classroom.home.teamSum", { total: q.total, goal: q.goal })}</p>
    </div>)}
  </section>;
}

function PetsCard() {
  const { t } = useI18n();
  const [pets, setPets] = useState<any[]>([]);
  useEffect(() => { get<{ pets: any[] }>("/me/pets").then((r) => setPets(r.pets)).catch(() => {}); }, []);
  return <section className="panel home-card">
    <h3><Icon name="paw" />{t("classroom.pets.h")}</h3>
    {pets.length === 0 && <p className="muted">{t("classroom.inv.noPet")}</p>}
    {pets.slice(0, 5).map((p) => <p key={p.id} className="inv-row"><Icon name="paw" size={18} />{p.name}
      <span className="muted">· {t(`classroom.pets.stage.${p.stage}`)}{p.resting ? ` · ${t("classroom.pets.resting")}` : ""}</span>
      {p.boosts?.includes("xp_plus10") && <span className="tag">+10% опыта</span>}</p>)}
    <div className="row" style={{ gap: ".5rem", flexWrap: "wrap", marginTop: ".4rem" }}>
      {pets.length > 0 && <a href="#/review" className="home-link">{t("classroom.home.feedPets")}</a>}
      <a href="#/alchemy-pets" className="home-link" data-testid="home-alchemy-pets-link">Алхимия</a>
    </div>
  </section>;
}

function CollectionCard() {
  const { t } = useI18n();
  const [cards, setCards] = useState<any[]>([]);
  useEffect(() => { get<{ cards: any[] }>("/me/collection").then((r) => setCards(r.cards)).catch(() => {}); }, []);
  if (!cards.length) return null;
  return <section className="home-collection">
    <h2><Icon name="gem" />{t("classroom.home.collection", { n: cards.length })}</h2>
    <div className="home-cards">
      {cards.slice(0, 8).map((c) => <CollectibleCard key={c.id} title={c.title} idea={`L${c.activationLevel ?? 1} · ${t("classroom.home.mastery", { n: Math.round(c.mastery) })}`}
        rarity={RARITY[c.rarity] ?? "common"} label={t(`classroom.rarity.${RARITY[c.rarity] ? c.rarity : "common"}`)}
        picture={c.unitId?.startsWith("boss:")
          ? <CreatureArt creatureId={c.unitId.slice(5)} name={c.title} size={160} won />
          : c.artSvg ? <img src={svgUri(c.artSvg)} alt="" /> : undefined} />)}
    </div>
  </section>;
}

/** IN-8 class dungeon: rooms cleared together, then the boss (team effort, no rankings). */
function DungeonCard() {
  const { t } = useI18n();
  const [ds, setDs] = useState<any[]>([]);
  const [open, setOpen] = useState<string | null>(null); const [ans, setAns] = useState(""); const [note, setNote] = useState("");
  const load = () => get<{ dungeons: any[] }>("/me/dungeons").then((r) => setDs(r.dungeons)).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!ds.length) return null;
  const solve = async (dId: string, roomId: string | null) => {
    try {
      const r = await post<any>(roomId ? `/me/dungeons/${dId}/rooms/${roomId}/solve` : `/me/dungeons/${dId}/boss/solve`, { answer: ans });
      setNote(r.correct ? t("classroom.home.dgnOk") : r.error === "BOSS_LOCKED" ? t("classroom.dgn.locked") : t("classroom.dgn.wrong"));
      if (r.correct) { setOpen(null); setAns(""); }
      load();
    } catch (e) { setNote((e as Error).message); }
  };
  return <>{ds.map((d) => {
    const cleared = new Set<string>(d.progress.clearedRoomIds);
    const row = (key: string, icon: IconName, title: string, prompt: string, done: boolean, locked: boolean, roomId: string | null) =>
      <div key={key} className={`dgn-room ${done ? "done" : ""} ${locked ? "locked" : ""}`}>
        <span className={roomId === null ? "dgn-boss-art" : "dgn-ico"}>{roomId === null ? <BossFigure creatureId={d.boss.creatureId} size={72} defeated={done} /> : <Icon name={done ? "tick" : locked ? "lock" : icon} size={18} />}</span>
        <div className="dgn-body">
          <p className="dgn-title">{title}</p>
          <p className="muted">{prompt}</p>
          {open === key && <div className="row"><input aria-label={t("classroom.dgn.answerPh")} placeholder={t("classroom.dgn.answerPh")} value={ans} onChange={(e) => setAns(e.target.value)} />
            <button onClick={() => solve(d.id, roomId)} disabled={!ans.trim()}>{t("classroom.dgn.solve")}</button></div>}
        </div>
        {!done && !locked && open !== key && <button className="chip" onClick={() => { setOpen(key); setAns(""); setNote(""); }}>{t("classroom.dgn.solve")}</button>}
      </div>;
    return <section key={d.id} className="panel home-dgn">
      <h3><Icon name="door" />{d.title}</h3>
      <p className="muted">{t("classroom.dgn.roomsFmt", { cleared: cleared.size, total: d.rooms.length })} · {t("classroom.dgn.contribFmt", { n: d.progress.contributions.length })}</p>
      {d.rooms.map((r: any) => row(`${d.id}:${r.id}`, "door", r.title, r.prompt, cleared.has(r.id), false, r.id))}
      {row(`${d.id}:boss`, "swords", d.boss.name, d.boss.prompt, d.progress.bossCleared, !d.progress.bossOpen && !d.progress.bossCleared, null)}
      {note && <p className="muted" role="status">{note}</p>}
    </section>;
  })}</>;
}

/** QR quest card: a button, not a field. Camera scan where the browser can read QR; paste as a fallback. */
function QrButton() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState(""); const [card, setCard] = useState<any>(null); const [answer, setAnswer] = useState(""); const [note, setNote] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const canCamera = typeof window !== "undefined" && "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia;
  const [cam, setCam] = useState(false);
  useEffect(() => {
    if (!open || !cam || !canCamera) return;
    let stop = false; let stream: MediaStream | null = null;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (video.current) { video.current.srcObject = stream; await video.current.play(); }
        const det = new (window as any).BarcodeDetector({ formats: ["qr_code"] });
        while (!stop) {
          const codes = video.current ? await det.detect(video.current).catch(() => []) : [];
          if (codes[0]?.rawValue) { await scan(codes[0].rawValue); break; }
          await new Promise((r) => setTimeout(r, 300));
        }
      } catch { setNote(t("classroom.home.qrNoCamera")); setCam(false); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((x) => x.stop()); };
  }, [open, cam]);
  const scan = async (payload: string) => {
    try { const r = await post<{ card: any }>("/me/qr-cards/scan", { payload: payload.trim() }); setCard(r.card); setNote(""); setCam(false); }
    catch (e) { setCard(null); setNote((e as Error).message); }
  };
  const solve = async () => {
    try {
      const r = await post<{ solved: boolean; already?: boolean }>(`/me/qr-cards/${card.id}/solve`, { answer });
      setAnswer("");
      if (r.solved) { setCard(null); setRaw(""); setNote(r.already ? t("classroom.qr.already") : t("classroom.qr.solved")); } else setNote(t("classroom.qr.wrong"));
    } catch (e) { setNote((e as Error).message); }
  };
  const close = () => { setOpen(false); setCam(false); setCard(null); setNote(""); setRaw(""); };
  return <>
    <GameButton variant="quiet" icon="compass" onClick={() => { setOpen(true); setCam(canCamera); }}>{t("classroom.home.qr")}</GameButton>
    {open && <div className="home-dialog" role="dialog" aria-modal="true" aria-label={t("classroom.qr.scanH")} onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
      <div className="home-dialog-card">
        <h3>{t("classroom.qr.scanH")}</h3>
        {!card && cam && <video ref={video} className="home-qr-video" muted playsInline />}
        {!card && <>
          {canCamera && !cam && <button className="ghost" onClick={() => setCam(true)}>{t("classroom.home.qrCamera")}</button>}
          <label className="muted" htmlFor="qr-raw">{t("classroom.home.qrPaste")}</label>
          <textarea id="qr-raw" rows={2} placeholder={t("classroom.qr.pastePh")} value={raw} onChange={(e) => setRaw(e.target.value)} />
          <button className="ghost" onClick={() => scan(raw)} disabled={!raw.trim()}>{t("classroom.qr.scanBtn")}</button>
        </>}
        {card && <><p><b>{card.title}</b> — {card.prompt}</p>
          <div className="row"><input aria-label={t("classroom.qr.answerPh")} placeholder={t("classroom.qr.answerPh")} value={answer} onChange={(e) => setAnswer(e.target.value)} />
            <button onClick={solve} disabled={!answer.trim()}>{t("classroom.qr.solveBtn")}</button></div></>}
        {note && <p className="muted" role="status">{note}</p>}
        <button className="ghost" onClick={close}>{t("classroom.home.close")}</button>
      </div>
    </div>}
  </>;
}

/* ---------- V-11 Homework: my class's assignments ---------- */
type Hw = { id: string; kind: "lesson" | "quiz" | "review" | "custom"; title: string; courseId: string | null; lessonId: string | null; lessonTitle: string | null;
  cards: number | null; text: string | null; dueAt: string; reward: "potion" | "shield" | "insight" | null; status: "todo" | "submitted" | "returned" | "done"; answer?: string; comment?: string | null };
const HW_ICON: Record<Hw["kind"], IconName> = { lesson: "play", quiz: "star", review: "book", custom: "flag" };
const fmtDue = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function HomeworkCard() {
  const { t } = useI18n();
  const [list, setList] = useState<Hw[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const load = () => get<{ assignments: Hw[] }>("/me/homework").then((r) => setList(r.assignments)).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  if (!list || !list.length) return null;
  const todo = list.filter((a) => a.status !== "done");
  const label = (a: Hw) => a.title || (a.kind === "review" ? t("classroom.hw.reviewN", { n: a.cards ?? 1 }) : a.kind === "quiz" ? t("classroom.hw.quizOf", { lesson: a.lessonTitle ?? "" }) : t("classroom.hw.watchOf", { lesson: a.lessonTitle ?? "" }));
  return <section className="home-hw" aria-label={t("classroom.hw.h")}>
    <div className="home-map-head">
      <h2><Icon name="flag" size={20} /> {t("classroom.hw.h")}</h2>
      <span className="muted">{todo.length ? t("classroom.hw.leftN", { n: todo.length }) : t("classroom.hw.allDone")}</span>
    </div>
    <div className="hw-list">
      {[...todo, ...list.filter((a) => a.status === "done")].map((a) => <article key={a.id} className={`hw-item hw-${a.status}`}>
        <span className="hw-kind"><Icon name={a.status === "done" ? "tick" : HW_ICON[a.kind]} size={18} /></span>
        <div className="hw-main">
          <p className="hw-title">{label(a)}</p>
          {a.kind !== "custom" && a.title && a.lessonTitle && <p className="muted">{a.lessonTitle}</p>}
          <p className="hw-meta">
            <span>{t("classroom.hw.due", { d: fmtDue(a.dueAt) })}</span>
            <span className={`hw-status s-${a.status}`}>{t(`classroom.hw.status.${a.status}`)}</span>
            {a.reward && <span className="hw-reward" title={t(`classroom.hw.reward.${a.reward}`)}><Icon name={a.reward} size={16} />{t(`classroom.hw.reward.${a.reward}`)}</span>}
          </p>
          {a.kind === "custom" && a.comment && <p className="hw-comment"><Icon name="chat" size={14} /> {a.comment}</p>}
          {open === a.id && a.kind === "custom" && <HwAnswer a={a} onDone={() => { setOpen(null); load(); }} />}
        </div>
        <div className="hw-act">
          {a.status !== "done" && (a.kind === "lesson" || a.kind === "quiz") && a.courseId && a.lessonId &&
            <a href={`#/play/${a.courseId}/${a.lessonId}`}><GameButton variant="quiet" icon="arrow">{t(a.kind === "quiz" ? "classroom.hw.openQuiz" : "classroom.hw.openLesson")}</GameButton></a>}
          {a.status !== "done" && a.kind === "review" && <a href="#/review"><GameButton variant="quiet" icon="book">{t("classroom.hw.openReview")}</GameButton></a>}
          {a.status !== "done" && a.kind === "custom" && open !== a.id &&
            <GameButton variant="quiet" icon="arrow" onClick={() => setOpen(a.id)}>{t(a.status === "todo" ? "classroom.hw.answer" : "classroom.hw.edit")}</GameButton>}
        </div>
      </article>)}
    </div>
  </section>;
}

function HwAnswer({ a, onDone }: { a: Hw; onDone: () => void }) {
  const { t } = useI18n();
  const [text, setText] = useState(a.answer ?? ""); const [note, setNote] = useState("");
  const send = async () => {
    try {
      const r = await post<{ note?: string }>(`/me/homework/${a.id}/submit`, { text });
      if (r.note) setNote(r.note); else onDone();
    } catch (e) { setNote((e as Error).message); }
  };
  return <div className="hw-answer">
    <p className="hw-task">{a.text}</p>
    <label className="sr-only" htmlFor={`hw-${a.id}`}>{t("classroom.hw.answer")}</label>
    <textarea id={`hw-${a.id}`} rows={4} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("classroom.hw.answerPh")} />
    <div className="row">
      <GameButton variant="primary" icon="arrow" disabled={!text.trim()} onClick={send}>{t("classroom.hw.send")}</GameButton>
      <span className="muted">{text.length}/4000</span>
    </div>
    {note && <p className="muted">{note}</p>}
  </div>;
}

/* ---------- Teacher Game Master Console (student side): Live Event Banner & Live Boss Blitz ---------- */
function ClassLiveEventBanner() {
  const { t } = useI18n();
  const [ev, setEv] = useState<{ id: string; eventKind: string; title: string; description: string; bonusXp: number } | null>(null);
  useEffect(() => {
    get<{ event: any }>("/classes/me/live-event").then((r) => setEv(r.event ?? null)).catch(() => {});
  }, []);
  if (!ev) return null;
  return <section className="panel gm-event-banner" aria-label={t("classroom.gm.activeEvent")}>
    <div className="gm-event-head">
      <span className="badge green"><Icon name="bolt" size={14} />{t("classroom.gm.activeEvent")}</span>
      <strong className="gm-event-title">{ev.title}</strong>
      <span className="badge amber">{t("classroom.gm.bonusXp", { xp: ev.bonusXp })}</span>
    </div>
    <p className="muted gm-event-desc">{ev.description}</p>
  </section>;
}

function LiveClassArenaCard({ onXpEarned }: { onXpEarned: () => void }) {
  const { t } = useI18n();
  const [arena, setArena] = useState<any>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => get<{ arena: any }>("/classes/me/arena").then((r) => setArena(r.arena ?? null)).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!arena) return null;
  const hpPct = Math.max(0, Math.min(100, Math.round((arena.bossHp / Math.max(1, arena.bossMaxHp)) * 100)));
  const submitAnswer = async (answerIndex: number) => {
    if (busy || !arena.currentQuestion) return;
    setBusy(true); setNote(null);
    try {
      const r = await post<{ correct: boolean; damage: number; xpAwarded: number; arena: any }>(`/classes/${encodeURIComponent(arena.classId)}/arena/answer`, {
        roundIndex: arena.roundIndex,
        answerIndex,
      });
      setArena(r.arena);
      if (r.correct) {
        setNote({ ok: true, text: t("classroom.gm.studentHitOk", { dmg: r.damage, xp: r.xpAwarded }) });
        onXpEarned();
      } else {
        setNote({ ok: false, text: t("classroom.gm.studentHitMiss") });
      }
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const q = arena.currentQuestion;
  const myAns = arena.myRoundAnswer;
  return <section className="panel gm-arena-card" aria-label={t("classroom.gm.arenaH")}>
    <div className="home-map-head">
      <h3><Icon name="swords" />{t("classroom.gm.arenaH")}: {arena.bossName}</h3>
      <div className="chips">
        <span className="badge amber">{t("classroom.gm.roundOf", { round: arena.roundIndex + 1, total: arena.totalRounds })}</span>
        <span className="badge">{t("classroom.gm.participants", { n: arena.participantCount })}</span>
      </div>
    </div>
    <div className="gm-boss-bar">
      <div className="gm-boss-bar-label">
        <span><Icon name="flame" size={16} />{t("classroom.gm.bossHp", { hp: arena.bossHp, max: arena.bossMaxHp })}</span>
        <span>{hpPct}%</span>
      </div>
      <div className="track gm-hp-track" role="progressbar" aria-valuemin={0} aria-valuemax={arena.bossMaxHp} aria-valuenow={arena.bossHp}>
        <div className="track-fill gm-hp-fill" style={{ width: `${hpPct}%` }} />
      </div>
    </div>
    {arena.status === "victory" ? (
      <p className="tc-ok gm-victory"><Icon name="crown" size={18} /> {t("classroom.gm.victoryBanner", { boss: arena.bossName })}</p>
    ) : q ? (
      <div className="gm-arena-q">
        <p className="gm-q-prompt"><b>{q.prompt}</b></p>
        {myAns ? (
          <p className="muted"><Icon name="tick" size={16} /> {t("classroom.gm.alreadyAnswered")}</p>
        ) : (
          <div className="gm-q-options">
            {q.options.map((opt: string, idx: number) => (
              <GameButton key={idx} variant="quiet" icon="bolt" disabled={busy} onClick={() => submitAnswer(idx)}>
                {opt}
              </GameButton>
            ))}
          </div>
        )}
      </div>
    ) : null}
    {note && <p className={note.ok ? "tc-ok" : "muted"} role="status">{note.text}</p>}
    {Array.isArray(arena.damageLog) && arena.damageLog.length > 0 && (
      <div className="gm-feed">
        <p className="tc-label">{t("classroom.gm.damageFeed")}</p>
        <ul className="gm-feed-list">
          {arena.damageLog.slice(0, 4).map((h: any, i: number) => (
            <li key={i} className={h.correct ? "hit" : "miss"}>
              <Icon name={h.correct ? "bolt" : "shield"} size={14} />
              <span>{h.correct ? t("classroom.gm.hitLog", { name: h.userName, dmg: h.damage, xp: h.xpAwarded }) : t("classroom.gm.missLog", { name: h.userName })}</span>
            </li>
          ))}
        </ul>
      </div>
    )}
  </section>;
}

