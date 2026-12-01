/**
 * V-13 Mistake forge and adaptive error remediation.
 *
 * Students revisit questions they missed in lesson moments, quizzes, boss raids,
 * or dungeons. Each open mistake displays a deterministic Sage's Hint (`hint`)
 * and trap explanation (`explanation`) without giving away the answer index.
 * Picking the right answer reforges the mistake into +15 XP and a Raid Battle
 * Item (`potion` | `shield` | `insight`).
 */
import { useEffect, useState } from "react";
import { useI18n } from "@saitory/i18n/react";
import { get, post } from "./api";
import { GameButton } from "./game";
import { Icon, type IconName } from "./icons";

export type MistakeItem = {
  id: string;
  courseId: string;
  courseTitle?: string;
  lessonId: string | null;
  lessonTitle?: string | null;
  source: "moment" | "quiz" | "raid" | "dungeon";
  prompt: string;
  options: string[];
  chosenIndex: number;
  correctIndex?: number;
  hint: string;
  explanation: string;
  missCount: number;
  status: "open" | "resolved";
  createdAt: number;
  resolvedAt: number | null;
};

export type MistakeStats = {
  openCount: number;
  resolvedCount: number;
  streakRepairedCount: number;
};

type MistakeListResponse = {
  mistakes: MistakeItem[];
  open: MistakeItem[];
  resolved: MistakeItem[];
  stats: MistakeStats;
};

type ResolveResponse = {
  ok: boolean;
  correct: boolean;
  xpAwarded?: number;
  itemGranted?: "potion" | "shield" | "insight";
  hint?: string;
  explanation?: string;
  missCount?: number;
  mistake: MistakeItem;
  stats: MistakeStats;
};

const SOURCE_ICON: Record<MistakeItem["source"], IconName> = {
  moment: "play",
  quiz: "star",
  raid: "swords",
  dungeon: "door",
};

/** Prominent widget on `#/dashboard` showing open mistakes ready to be reforged into raid items. */
export function MistakeForgeCard() {
  const { t } = useI18n();
  const [stats, setStats] = useState<MistakeStats | null>(null);
  useEffect(() => {
    get<MistakeListResponse>("/mistakes")
      .then((r) => setStats(r.stats))
      .catch(() => {});
  }, []);
  if (!stats) return null;
  const hasOpen = stats.openCount > 0;
  return (
    <section className={`forge-banner ${hasOpen ? "has-open" : "all-clear"}`} aria-label={t("classroom.mistakes.homeTitle")}>
      <div className="forge-banner-ic">
        <Icon name="flame" size={26} />
      </div>
      <div className="forge-banner-body">
        <h2>{t("classroom.mistakes.homeTitle")}</h2>
        <p className="muted">
          {hasOpen
            ? t("classroom.mistakes.homePending", { n: stats.openCount })
            : t("classroom.mistakes.homeClear")}
        </p>
      </div>
      <div className="forge-banner-act">
        <a href="#/mistakes">
          <GameButton variant={hasOpen ? "primary" : "quiet"} icon="arrow">
            {t("classroom.mistakes.homeBtn")}
          </GameButton>
        </a>
      </div>
    </section>
  );
}

export function MistakeForge() {
  const { t } = useI18n();
  const [data, setData] = useState<MistakeListResponse | null>(null);
  const [courseFilter, setCourseFilter] = useState<string>("");
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<Record<string, { ok: boolean; xp?: number; item?: "potion" | "shield" | "insight" }>>({});
  const [err, setErr] = useState("");

  const load = () => {
    get<MistakeListResponse>("/mistakes")
      .then((r) => {
        setData(r);
        setErr("");
      })
      .catch((e) => setErr((e as Error).message));
  };

  useEffect(() => {
    load();
  }, []);

  if (!data) {
    return err ? <p className="err">{err}</p> : <p className="muted">{t("common.loading")}</p>;
  }

  const allItems = [...data.open, ...data.resolved];
  const coursesMap = new Map<string, string>();
  for (const m of allItems) {
    if (!coursesMap.has(m.courseId)) {
      coursesMap.set(m.courseId, m.courseTitle || m.courseId);
    }
  }
  const courses = [...coursesMap.entries()].map(([id, title]) => ({ id, title }));

  const openList = courseFilter ? data.open.filter((m) => m.courseId === courseFilter) : data.open;
  const resolvedList = courseFilter ? data.resolved.filter((m) => m.courseId === courseFilter) : data.resolved;

  const submitReforge = async (m: MistakeItem) => {
    const choice = picked[m.id];
    if (choice === undefined) return;
    setErr("");
    try {
      const r = await post<ResolveResponse>(`/mistakes/${m.id}/resolve`, { answerIndex: choice });
      if (r.correct) {
        setFeedback((prev) => ({
          ...prev,
          [m.id]: { ok: true, xp: r.xpAwarded ?? 15, item: r.itemGranted ?? "insight" },
        }));
      } else {
        setFeedback((prev) => ({ ...prev, [m.id]: { ok: false } }));
      }
      load();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const recentRewards = Object.entries(feedback).filter(([, v]) => v.ok);

  return (
    <div className="forge-page">
      <header className="forge-head">
        <div>
          <h1>{t("classroom.mistakes.title")}</h1>
          <p className="muted">{t("classroom.mistakes.subtitle")}</p>
        </div>
      </header>

      {/* Summary stats */}
      <section className="forge-stats" aria-label={t("classroom.mistakes.title")}>
        <div className="forge-stat">
          <span className="forge-stat-ic open">
            <Icon name="flame" size={20} />
          </span>
          <div>
            <div className="forge-stat-val">{data.stats.openCount}</div>
            <div className="muted">{t("classroom.mistakes.statOpen")}</div>
          </div>
        </div>
        <div className="forge-stat">
          <span className="forge-stat-ic resolved">
            <Icon name="tick" size={20} />
          </span>
          <div>
            <div className="forge-stat-val">{data.stats.resolvedCount}</div>
            <div className="muted">{t("classroom.mistakes.statResolved")}</div>
          </div>
        </div>
        <div className="forge-stat">
          <span className="forge-stat-ic streak">
            <Icon name="gem" size={20} />
          </span>
          <div>
            <div className="forge-stat-val">{data.stats.streakRepairedCount}</div>
            <div className="muted">{t("classroom.mistakes.statStreak")}</div>
          </div>
        </div>
      </section>

      {/* Reward celebration banner when a mistake was just reforged */}
      {recentRewards.map(([id, rw]) => (
        <div key={id} className="forge-reward-toast" role="status">
          <Icon name={rw.item ?? "gem"} size={22} />
          <span>
            {t("classroom.mistakes.reforgedBanner", {
              xp: rw.xp ?? 15,
              item: t(`classroom.raid.item.${rw.item ?? "insight"}`),
            })}
          </span>
        </div>
      ))}

      {/* Course filter chips */}
      {courses.length > 1 && (
        <div className="chips" role="tablist" aria-label={t("classroom.mistakes.filterAll")}>
          <button
            role="tab"
            aria-selected={courseFilter === ""}
            className={`chip ${courseFilter === "" ? "sel" : ""}`}
            onClick={() => setCourseFilter("")}
          >
            {t("classroom.mistakes.filterAll")}
          </button>
          {courses.map((c) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={courseFilter === c.id}
              className={`chip ${courseFilter === c.id ? "sel" : ""}`}
              onClick={() => setCourseFilter(c.id)}
            >
              {c.title}
            </button>
          ))}
        </div>
      )}

      {err && <p className="err">{err}</p>}

      {/* Open mistakes on the anvil */}
      <section className="forge-section">
        <h2>
          <Icon name="flame" size={20} /> {t("classroom.mistakes.openH")} ({openList.length})
        </h2>
        {openList.length === 0 ? (
          <div className="card">
            <p className="muted">{t("classroom.mistakes.emptyOpen")}</p>
          </div>
        ) : (
          <div className="forge-list">
            {openList.map((m) => {
              const sel = picked[m.id];
              const fb = feedback[m.id];
              const lastChosenText = m.options[m.chosenIndex] ?? `#${m.chosenIndex + 1}`;
              return (
                <article key={m.id} className="card forge-card">
                  <div className="forge-card-meta">
                    <span className="forge-badge source">
                      <Icon name={SOURCE_ICON[m.source] ?? "star"} size={14} />
                      {t(`classroom.mistakes.source.${m.source}`)}
                    </span>
                    <span className="muted">{m.courseTitle || m.courseId}</span>
                    {m.lessonTitle && <span className="muted">· {m.lessonTitle}</span>}
                    <span className="forge-badge misses">
                      <Icon name="flame" size={14} />
                      {t("classroom.mistakes.misses", { n: m.missCount })}
                    </span>
                  </div>

                  <h3 className="forge-prompt">{m.prompt}</h3>

                  <p className="forge-last-pick">
                    <Icon name="cross" size={14} />
                    {t("classroom.mistakes.yourPick", { opt: lastChosenText })}
                  </p>

                  {/* Sage's Hint & Trap Explanation */}
                  <div className="forge-scaffolding">
                    <div className="forge-hint-box">
                      <p className="forge-box-title">
                        <Icon name="insight" size={16} />
                        {t("classroom.mistakes.sageHintH")}
                      </p>
                      <p>{m.hint}</p>
                    </div>
                    {m.explanation && (
                      <div className="forge-trap-box">
                        <p className="forge-box-title">
                          <Icon name="eye" size={16} />
                          {t("classroom.mistakes.trapWhyH")}
                        </p>
                        <p>{m.explanation}</p>
                      </div>
                    )}
                  </div>

                  {/* Options to reforge */}
                  <div className="forge-opts" role="radiogroup" aria-label={m.prompt}>
                    {m.options.map((opt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className={`opt forge-opt ${sel === idx ? "sel" : ""} ${idx === m.chosenIndex ? "was-wrong" : ""}`}
                        onClick={() => setPicked((prev) => ({ ...prev, [m.id]: idx }))}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>

                  {fb && !fb.ok && (
                    <p className="forge-try-again" role="status">
                      <Icon name="insight" size={16} />
                      {t("classroom.mistakes.tryAgain")}
                    </p>
                  )}

                  <div className="forge-card-actions">
                    <GameButton
                      variant="primary"
                      icon="flame"
                      disabled={sel === undefined}
                      onClick={() => submitReforge(m)}
                    >
                      {t("classroom.mistakes.reforgeBtn")}
                    </GameButton>
                    {m.lessonId && (
                      <a href={`#/play/${m.courseId}/${m.lessonId}`}>
                        <GameButton variant="quiet" icon="arrow">
                          {t("classroom.mistakes.revisitLesson")}
                        </GameButton>
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Recently resolved mistakes */}
      <section className="forge-section">
        <h2>
          <Icon name="tick" size={20} /> {t("classroom.mistakes.resolvedH")} ({resolvedList.length})
        </h2>
        {resolvedList.length === 0 ? (
          <div className="card">
            <p className="muted">{t("classroom.mistakes.emptyResolved")}</p>
          </div>
        ) : (
          <div className="forge-list">
            {resolvedList.slice(0, 10).map((m) => (
              <article key={m.id} className="card forge-card resolved">
                <div className="forge-card-meta">
                  <span className="forge-badge done">
                    <Icon name="tick" size={14} />
                    {t("classroom.mistakes.resolvedBadge")}
                  </span>
                  <span className="muted">{m.courseTitle || m.courseId}</span>
                  {m.lessonTitle && <span className="muted">· {m.lessonTitle}</span>}
                </div>
                <h3 className="forge-prompt">{m.prompt}</h3>
                {m.correctIndex !== undefined && m.options[m.correctIndex] && (
                  <p className="forge-correct-ans">
                    <Icon name="tick" size={16} /> {m.options[m.correctIndex]}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
