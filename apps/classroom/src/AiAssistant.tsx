import React, { useEffect, useState } from "react";
import { useI18n } from "@saitory/i18n/react";
import { get, post } from "./api";
import { GameButton } from "./game";
import { Icon, type IconName } from "./icons";
import { Hint } from "./Hint";
import { useDismiss } from "./useDismiss";
import { VoiceRecorderButton } from "./VoiceRecorderButton";

type DifyMode = "dify-api" | "dify-webapp" | "hybrid-local";
type ProviderKind = "dify-agent" | "built-in-hybrid";

interface DifyPublicConfig {
  mode: DifyMode;
  difyApiUrl: string;
  hasApiKey: boolean;
  maskedApiKey: string;
  difyAppUrl: string;
  provider: ProviderKind;
}

interface AssistantCourse {
  id: string;
  title: string;
  status: string;
  lessons: {
    id: string;
    ordinal: number;
    title: string;
    summary?: string;
    gateTask?: string;
    packageUri: string;
  }[];
}

interface AssistantContext {
  dify?: DifyPublicConfig;
  user: { id: string; displayName: string; role: string; region: string };
  stats: {
    xp: number;
    level: number;
    coins: number;
    streakDays: number;
    openMistakesCount: number;
    coursesCount: number;
    heroPreset: string;
  };
  courses: AssistantCourse[];
  activeCourse: {
    id: string;
    title: string;
    lessonId: string;
    lessonTitle: string;
    lessonSummary: string;
    lessonGateTask: string;
  } | null;
  openMistakes: {
    id: string;
    courseId: string;
    lessonId: string;
    prompt: string;
    pickedOption: string;
    hint: string;
  }[];
}

interface QuizItem {
  id: string;
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
}

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  intent?: string;
  provider?: ProviderKind;
  conversationId?: string;
  citations?: { title: string; snippet: string; href?: string }[];
  actions?: { label: string; href: string; icon: string }[];
  quiz?: QuizItem[];
  vrmPreview?: {
    sourceUrl?: string;
    videoKind?: string;
    titleHint?: string;
    source?: { kind: string; url: string; titleHint: string; embedUrl?: string };
    avatar: { outfit: string; hairStyle: string; bindi: boolean; sariColor: string; borderColor: string; blouseColor: string };
    manifest?: {
      framesAnalyzed: number;
      fps: number;
      visemes: unknown[];
      blinks: number[];
      gestures: { kind: string }[];
      synthetic?: boolean;
    };
  };
}

export function AiAssistantPage() {
  const { t } = useI18n();
  const [ctx, setCtx] = useState<AssistantContext | null>(null);
  const [courseId, setCourseId] = useState("");
  const [lessonId, setLessonId] = useState("");
  const [input, setInput] = useState("");
  const [vrmUrl, setVrmUrl] = useState("https://www.youtube.com/watch?v=M7lc1UVf-VE");
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [conversationId, setConversationId] = useState("");
  const [quizPicks, setQuizPicks] = useState<Record<string, number>>({});
  const [quizBanner, setQuizBanner] = useState<string>("");

  // Dify Agent configuration & UI state
  const [difyConfig, setDifyConfig] = useState<DifyPublicConfig>({
    mode: "hybrid-local",
    difyApiUrl: "",
    hasApiKey: false,
    maskedApiKey: "",
    difyAppUrl: "",
    provider: "built-in-hybrid",
  });
  const [showDifySettings, setShowDifySettings] = useState(false);
  // the settings panel closes on outside click and Escape, like every other popover
  useDismiss(showDifySettings, () => setShowDifySettings(false), "[data-dify-settings-pop]");
  const [difyModeDraft, setDifyModeDraft] = useState<DifyMode>("hybrid-local");
  const [difyApiUrlDraft, setDifyApiUrlDraft] = useState("");
  const [difyApiKeyDraft, setDifyApiKeyDraft] = useState("");
  const [difyAppUrlDraft, setDifyAppUrlDraft] = useState("");
  const [difyStatusMsg, setDifyStatusMsg] = useState("");
  const [viewMode, setViewMode] = useState<"native" | "webapp">("native");

  useEffect(() => {
    get<AssistantContext>("/assistant/context")
      .then((r) => {
        setCtx(r);
        if (r.dify) {
          setDifyConfig(r.dify);
          setDifyModeDraft(r.dify.mode);
          setDifyApiUrlDraft(r.dify.difyApiUrl && !/dify/i.test(r.dify.difyApiUrl) ? r.dify.difyApiUrl : "");
          setDifyAppUrlDraft(r.dify.difyAppUrl && !/dify|udify/i.test(r.dify.difyAppUrl) ? r.dify.difyAppUrl : "");
          if (r.dify.mode === "dify-webapp" && r.dify.difyAppUrl) {
            setViewMode("webapp");
          }
        }
        const cId = r.activeCourse?.id ?? r.courses[0]?.id ?? "";
        const lId = r.activeCourse?.lessonId ?? r.courses[0]?.lessons[0]?.id ?? "";
        setCourseId(cId);
        setLessonId(lId);
        setTurns([
          {
            id: "welcome",
            role: "assistant",
            provider: r.dify?.provider ?? "built-in-hybrid",
            text: t("classroom.assistant.welcome"),
            citations: r.activeCourse
              ? [
                  {
                    title: `${r.activeCourse.title} · ${r.activeCourse.lessonTitle}`,
                    snippet: r.activeCourse.lessonSummary,
                    href: `#/play/${r.activeCourse.id}/${r.activeCourse.lessonId}`,
                  },
                ]
              : [],
            actions: [
              ...(r.activeCourse
                ? [
                    {
                      label: `${r.activeCourse.lessonTitle}`,
                      href: `#/play/${r.activeCourse.id}/${r.activeCourse.lessonId}`,
                      icon: "play",
                    },
                  ]
                : []),
              { label: t("classroom.assistant.chipMistakes", { n: r.stats.openMistakesCount }), href: "#/mistakes", icon: "flame" },
              { label: t("classroom.assistant.openStudioBtn"), href: "/studio/", icon: "sparkle" },
            ],
          },
        ]);
      })
      .catch(() => {});
  }, []);

  const selectedCourse = ctx?.courses.find((c) => c.id === courseId) ?? ctx?.courses[0];
  const selectedLesson = selectedCourse?.lessons.find((l) => l.id === lessonId) ?? selectedCourse?.lessons[0];

  const saveDifySettings = async () => {
    setBusy(true);
    setDifyStatusMsg("");
    try {
      const res = await post<{ ok: boolean; config: DifyPublicConfig }>("/assistant/config", {
        mode: difyModeDraft,
        difyApiUrl: difyApiUrlDraft.trim(),
        ...(difyApiKeyDraft.trim() ? { difyApiKey: difyApiKeyDraft.trim() } : {}),
        difyAppUrl: difyAppUrlDraft.trim(),
      });
      if (res.config) {
        setDifyConfig(res.config);
        setDifyApiKeyDraft("");
        if (res.config.mode === "dify-webapp" && res.config.difyAppUrl) {
          setViewMode("webapp");
        } else {
          setViewMode("native");
        }
        setDifyStatusMsg(
          res.config.provider === "dify-agent"
            ? "Подключено"
            : res.config.mode === "dify-webapp" && res.config.difyAppUrl
              ? "Веб-приложение включено"
              : "Включён встроенный наставник",
        );
      }
    } catch (e) {
      setDifyStatusMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const sendPrompt = async (opts: { message: string; intent?: string; videoUrl?: string; displayUserText?: string }) => {
    const textToShow = opts.displayUserText ?? opts.message;
    if (!textToShow.trim() && !opts.intent) return;
    setBusy(true);
    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: "user",
      text: textToShow,
    };
    setTurns((prev) => [...prev, userTurn]);
    setInput("");
    try {
      const res = await post<{
        reply: string;
        intent: string;
        provider: ProviderKind;
        conversationId: string;
        citations: ChatTurn["citations"];
        actions: ChatTurn["actions"];
        quiz?: QuizItem[];
        vrmPreview?: ChatTurn["vrmPreview"];
      }>("/assistant/chat", {
        message: opts.message,
        intent: opts.intent,
        courseId: selectedCourse?.id,
        lessonId: selectedLesson?.id,
        videoUrl: opts.videoUrl,
        conversationId: conversationId || undefined,
      });
      if (res.conversationId) {
        setConversationId(res.conversationId);
      }
      if (res.provider) {
        setDifyConfig((prev) => ({ ...prev, provider: res.provider }));
      }
      setTurns((prev) => [
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.reply,
          intent: res.intent,
          provider: res.provider,
          conversationId: res.conversationId,
          citations: res.citations,
          actions: res.actions,
          quiz: res.quiz,
          vrmPreview: res.vrmPreview,
        },
        userTurn,
        ...prev.filter((x) => x.id !== userTurn.id),
      ]);
    } catch (e) {
      setTurns((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          text: (e as Error).message,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const pickQuizOption = async (turnQuiz: QuizItem[], qId: string, optIdx: number) => {
    const next = { ...quizPicks, [qId]: optIdx };
    setQuizPicks(next);
    const allAnswered = turnQuiz.every((q) => next[q.id] !== undefined);
    if (allAnswered && !quizBanner) {
      const correctCount = turnQuiz.filter((q) => next[q.id] === q.answerIndex).length;
      try {
        const r = await post<{ ok: boolean; xpAwarded: number; coinsAwarded: number; totalXp: number }>("/assistant/quiz-complete", {
          score: correctCount,
          total: turnQuiz.length,
          courseId: selectedCourse?.id,
        });
        setQuizBanner(`+${r.xpAwarded} XP & +${r.coinsAwarded} Coins (${correctCount}/${turnQuiz.length})`);
        if (ctx) setCtx({ ...ctx, stats: { ...ctx.stats, xp: r.totalXp, coins: ctx.stats.coins + r.coinsAwarded } });
      } catch {
        // ignore
      }
    }
  };

  return (
    <div className="ai-assistant-page" data-testid="ai-assistant-page">
      <header className="ai-assistant-hero card">
        <div className="ai-assistant-hero-main">
          <div className="ai-bot-avatar" aria-hidden="true">
            <Icon name="bot" size={28} />
          </div>
          <div>
            <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <span className="eyebrow" style={{ margin: 0 }}>{t("classroom.nav.assistant")}</span>
              <span
                className={`badge ${difyConfig.provider === "dify-agent" ? "green" : "amber"}`}
                data-testid="assistant-engine-badge"
              >
                <Icon name="sparkle" size={13} />{" "}
                {difyConfig.provider === "dify-agent"
                  ? "Агент"
                  : "Наставник"}
              </span>
            </div>
      <h1 style={{ margin: "2px 0 4px" }}>{t("classroom.assistant.title")} <Hint text="Задайте вопрос об уроке, тесте, ошибке или видеоаватаре." /></h1>
            <p className="muted" style={{ margin: 0 }}>{t("classroom.assistant.sub")}</p>
          </div>
        </div>
        <div className="chips ai-assistant-stats" data-testid="assistant-stats-bar">
          {ctx && (
            <>
              <span className="badge amber">
                <Icon name="star" size={14} /> Lv.{ctx.stats.level} · {ctx.stats.xp} XP
              </span>
              <span className="badge">
                <Icon name="gem" size={14} /> {t("classroom.merchant.coins", { n: ctx.stats.coins })}
              </span>
              <span className="badge">
                <Icon name="flame" size={14} /> {t("classroom.assistant.chipMistakes", { n: ctx.stats.openMistakesCount })}
              </span>
            </>
          )}
          <button
            type="button"
            className="chip"
            data-testid="assistant-dify-settings-toggle"
            data-dify-settings-pop=""
            aria-expanded={showDifySettings}
            onClick={() => setShowDifySettings((v) => !v)}
          >
            <Icon name="sparkle" size={14} /> Помощник {showDifySettings ? "▴" : "▾"}
          </button>
          {difyConfig.difyAppUrl && (
            <button
              type="button"
              className="chip"
              data-testid="dify-view-toggle"
              onClick={() => setViewMode((m) => (m === "native" ? "webapp" : "native"))}
            >
              <Icon name="compass" size={14} />{" "}
              {viewMode === "native" ? "Веб-приложение" : "Чат"}
            </button>
          )}
        </div>
      </header>

      {/* Collapsible Dify Agent / Chatflow Settings Panel */}
      {showDifySettings && (
        <section
          className="card"
          data-testid="assistant-dify-settings-panel"
          data-dify-settings-pop=""
          style={{ border: "1px solid var(--line-strong, #cbd5e1)", display: "flex", flexDirection: "column", gap: 10 }}
        >
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <div>
              <strong>Помощник <Hint text="Подключите агента или веб-приложение. Если оно недоступно, ответит встроенный помощник." /></strong>
            </div>
            <span className="badge green">
              {difyConfig.hasApiKey ? `Ключ API: ${difyConfig.maskedApiKey}` : "Встроенный помощник"}
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
              <span style={{ fontWeight: 600 }}>Режим работы</span>
              <select
                data-testid="dify-mode-select"
                value={difyModeDraft}
                onChange={(e) => setDifyModeDraft(e.target.value as DifyMode)}
              >
                <option value="hybrid-local">Встроенный помощник</option>
                <option value="dify-api">API агента</option>
                <option value="dify-webapp">Веб-приложение</option>
              </select>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
              <span style={{ fontWeight: 600 }}>Адрес API</span>
              <input
                type="url"
                data-testid="dify-api-url-input"
                value={difyApiUrlDraft}
                onChange={(e) => setDifyApiUrlDraft(e.target.value)}
                placeholder="https://example.com/v1"
              />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
              <span style={{ fontWeight: 600 }}>Ключ API</span>
              <input
                type="password"
                data-testid="dify-api-key-input"
                value={difyApiKeyDraft}
                onChange={(e) => setDifyApiKeyDraft(e.target.value)}
                placeholder={difyConfig.maskedApiKey || "app-xxxxxxxxxxxxxxxx"}
              />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
              <span style={{ fontWeight: 600 }}>Адрес веб-приложения</span>
              <input
                type="url"
                data-testid="dify-app-url-input"
                value={difyAppUrlDraft}
                onChange={(e) => setDifyAppUrlDraft(e.target.value)}
                placeholder="https://example.com/chat"
              />
            </label>
          </div>

          <div className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <GameButton
              variant="primary"
              icon="check"
              data-testid="dify-save-config-btn"
              disabled={busy}
              onClick={saveDifySettings}
            >
              Сохранить
            </GameButton>
            {difyStatusMsg && (
              <span className="tc-ok" data-testid="dify-status-msg" style={{ fontSize: 13 }}>
                {difyStatusMsg}
              </span>
            )}
          </div>
        </section>
      )}

      {/* Embedded Dify WebApp View */}
      {viewMode === "webapp" && difyConfig.difyAppUrl ? (
        <section className="card" data-testid="dify-webapp-container">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <strong>Веб-приложение</strong>
            <button type="button" className="chip" onClick={() => setViewMode("native")}>
              Назад к чату
            </button>
          </div>
          <iframe
            data-testid="dify-webapp-iframe"
            src={difyConfig.difyAppUrl}
              title="Помощник"
            style={{ width: "100%", height: 520, border: "1px solid #cbd5e1", borderRadius: 12, background: "#fff" }}
            allow="microphone; clipboard-write"
          />
        </section>
      ) : (
        <>
          {/* Course & Lesson Grounding Bar + 1-Click Prompt Chips */}
          <section className="card ai-assistant-controls">
            {ctx && ctx.courses.length > 0 && (
              <div className="ai-context-selectors">
                <label className="ai-select-field">
                  <span>{t("classroom.assistant.courseContext")}:</span>
                  <select
                    data-testid="assistant-course-select"
                    value={selectedCourse?.id ?? ""}
                    onChange={(e) => {
                      const c = ctx.courses.find((x) => x.id === e.target.value);
                      setCourseId(e.target.value);
                      setLessonId(c?.lessons[0]?.id ?? "");
                    }}
                  >
                    {ctx.courses.map((c) => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))}
                  </select>
                </label>
                <label className="ai-select-field">
                  <span>{t("classroom.assistant.lessonContext")}:</span>
                  <select
                    data-testid="assistant-lesson-select"
                    value={selectedLesson?.id ?? ""}
                    onChange={(e) => setLessonId(e.target.value)}
                  >
                    {selectedCourse?.lessons.map((l) => (
                      <option key={l.id} value={l.id}>{l.ordinal}. {l.title}</option>
                    ))}
                  </select>
                </label>
              </div>
            )}

        <div className="ai-prompt-chips" role="group" aria-label="Быстрые вопросы">
              <button
                type="button"
                className="chip ai-chip"
                data-testid="assistant-chip-explain"
                disabled={busy}
                onClick={() =>
                  sendPrompt({
                    message: t("classroom.assistant.chipExplain"),
                    intent: "explain_concept",
                  })
                }
              >
                <Icon name="compass" size={15} /> {t("classroom.assistant.chipExplain")}
              </button>
              <button
                type="button"
                className="chip ai-chip"
                data-testid="assistant-chip-mistakes"
                disabled={busy}
                onClick={() =>
                  sendPrompt({
                    message: t("classroom.assistant.chipMistakes", { n: ctx?.stats.openMistakesCount ?? 0 }),
                    intent: "review_mistakes",
                  })
                }
              >
                <Icon name="flame" size={15} /> {t("classroom.assistant.chipMistakes", { n: ctx?.stats.openMistakesCount ?? 0 })}
              </button>
              <button
                type="button"
                className="chip ai-chip"
                data-testid="assistant-chip-quiz"
                disabled={busy}
                onClick={() =>
                  sendPrompt({
                    message: t("classroom.assistant.chipQuiz"),
                    intent: "mini_quiz",
                  })
                }
              >
                <Icon name="bolt" size={15} /> {t("classroom.assistant.chipQuiz")}
              </button>
              <button
                type="button"
                className="chip ai-chip"
                data-testid="assistant-chip-vrm"
                disabled={busy}
                onClick={() =>
                  sendPrompt({
                    message: `${t("classroom.assistant.chipVrm")} (${vrmUrl})`,
                    intent: "vrm_video_guide",
                    videoUrl: vrmUrl,
                  })
                }
              >
                <Icon name="sparkle" size={15} /> {t("classroom.assistant.chipVrm")}
              </button>
            </div>

            {/* Direct Video Link -> VRM Avatar Instant Tester */}
            <div className="ai-vrm-quickbar" data-testid="assistant-vrm-quickbar">
              <Icon name="video" size={16} />
              <input
                type="url"
                data-testid="assistant-vrm-url-input"
                value={vrmUrl}
                onChange={(e) => setVrmUrl(e.target.value)}
                placeholder={t("classroom.assistant.vrmUrlPh")}
              />
              <GameButton
                variant="quiet"
                icon="sparkle"
                data-testid="assistant-vrm-test-btn"
                disabled={busy || !vrmUrl.trim()}
                onClick={() =>
                  sendPrompt({
                    message: `Generate 3D VRM Avatar mocap from video link: ${vrmUrl}`,
                    intent: "vrm_video_guide",
                    videoUrl: vrmUrl.trim(),
                  })
                }
              >
                {t("classroom.assistant.vrmGenBtn")}
              </GameButton>
            </div>
          </section>

          {/* Conversation Stream */}
          <section className="card ai-chat-feed" data-testid="assistant-chat-feed" aria-live="polite">
            {turns.map((turn) => {
              const vrmKind = turn.vrmPreview?.source?.kind ?? turn.vrmPreview?.videoKind ?? "video";
              const vrmTitle = turn.vrmPreview?.source?.titleHint ?? turn.vrmPreview?.titleHint ?? "";
              return (
                <article key={turn.id} className={`ai-turn ai-turn-${turn.role}`} data-testid={`assistant-turn-${turn.role}`}>
                  <div className="ai-turn-head" style={{ justifyContent: "space-between" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Icon name={turn.role === "assistant" ? "bot" : "star"} size={16} />
                      <strong>{turn.role === "assistant" ? t("classroom.assistant.botName") : ctx?.user.displayName ?? t("classroom.assistant.you")}</strong>
                    </span>
                    {turn.role === "assistant" && (
                      <span className="badge" style={{ fontSize: 11 }}>
                        {turn.provider === "dify-agent" ? "Агент" : "Наставник"}
                      </span>
                    )}
                  </div>
                  <div className="ai-turn-body">
                    {turn.text.split("\n").map((line, idx) => (
                      <p key={idx} style={{ margin: "4px 0" }}>{line}</p>
                    ))}
                  </div>

                  {/* VRM Video Link Preview Card */}
                  {turn.vrmPreview && (
                    <div className="ai-vrm-card" data-testid="assistant-vrm-preview-card">
                      <div className="row" style={{ alignItems: "center", gap: 12 }}>
                        <svg width="52" height="52" viewBox="0 0 64 64" aria-hidden="true" style={{ borderRadius: 12, background: "#1b2234", flexShrink: 0 }}>
                          <circle cx="32" cy="22" r="11" fill="#e8b89a" />
                          <path d="M21 20 C21 10, 43 10, 43 20 Z" fill="#1a1410" />
                          {turn.vrmPreview.avatar.bindi && <circle cx="32" cy="18" r="1.8" fill={turn.vrmPreview.avatar.sariColor} />}
                          <ellipse cx="32" cy="26" rx="3.2" ry="1.8" fill="#8b2635" />
                          <path d="M16 58 C16 38, 48 38, 48 58 Z" fill={turn.vrmPreview.avatar.blouseColor} />
                          <path d="M18 58 L38 38 L48 58 Z" fill={turn.vrmPreview.avatar.sariColor} stroke={turn.vrmPreview.avatar.borderColor} strokeWidth="2.5" />
                        </svg>
                        <div>
                          <div>
                            <strong>3D VRM Avatar Ready</strong> · <span className="badge green">{vrmKind.toUpperCase()}</span>{" "}
                            <span className="muted">{vrmTitle}</span>
                          </div>
                          {turn.vrmPreview.manifest && (
                            <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                              Движение сгенерировано: оно не копирует человека с видео.
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Interactive Mini-Quiz Cards */}
                  {turn.quiz && turn.quiz.length > 0 && (
                    <div className="ai-quiz-list" data-testid="assistant-quiz-list">
                      {turn.quiz.map((q, qIdx) => {
                        const picked = quizPicks[q.id];
                        return (
                          <div key={q.id} className="ai-quiz-card" data-testid={`assistant-quiz-card-${qIdx}`}>
                            <p style={{ margin: "0 0 8px", fontWeight: 700 }}>
                              {qIdx + 1}. {q.question}
                            </p>
                            <div className="ai-quiz-opts">
                              {q.options.map((opt, oIdx) => {
                                const isPicked = picked === oIdx;
                                const isRight = oIdx === q.answerIndex;
                                const cls =
                                  picked !== undefined
                                    ? isRight
                                      ? "ai-quiz-opt ok"
                                      : isPicked
                                        ? "ai-quiz-opt wrong"
                                        : "ai-quiz-opt"
                                    : "ai-quiz-opt";
                                return (
                                  <button
                                    key={oIdx}
                                    type="button"
                                    className={cls}
                                    onClick={() => pickQuizOption(turn.quiz!, q.id, oIdx)}
                                  >
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                            {picked !== undefined && (
                              <p className="muted" style={{ margin: "6px 0 0", fontSize: 13 }}>
                                <Icon name="insight" size={14} /> {q.explanation}
                              </p>
                            )}
                          </div>
                        );
                      })}
                      {quizBanner && (
                        <p className="tc-ok" data-testid="assistant-quiz-reward">
                          <Icon name="star" size={15} /> {quizBanner}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Grounded Citations */}
                  {turn.citations && turn.citations.length > 0 && (
                    <div className="ai-citations">
                      {turn.citations.map((c, idx) => (
                        <div key={idx} className="ai-citation-item">
                          <Icon name="book" size={14} />
                          <div>
                            <strong>{c.title}:</strong> <span>{c.snippet}</span>
                            {c.href && (
                              <>
                                {" "}
                                <a href={c.href}>{t("classroom.path.open")} →</a>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Quick Action Links */}
                  {turn.actions && turn.actions.length > 0 && (
                    <div className="chips" style={{ marginTop: 8 }}>
                      {turn.actions.map((act, idx) => (
                        <a key={idx} href={act.href} className="chip">
                          <Icon name={(act.icon as IconName) || "arrow"} size={14} /> {act.label}
                        </a>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </section>

          {/* Composer */}
          <form
            className="card ai-composer"
            onSubmit={(e) => {
              e.preventDefault();
              if (input.trim()) void sendPrompt({ message: input.trim() });
            }}
          >
            <VoiceRecorderButton
              compact
              testIdPrefix="assistant-voice"
              onTranscript={(txt) => setInput(txt)}
            />
            <input
              data-testid="assistant-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t("classroom.assistant.askPh")}
            />
            <GameButton
              variant="primary"
              icon="arrow"
              data-testid="assistant-send-btn"
              disabled={busy || !input.trim()}
              onClick={() => {
                if (input.trim()) void sendPrompt({ message: input.trim() });
              }}
            >
              {busy ? "…" : t("classroom.assistant.sendBtn")}
            </GameButton>
          </form>
        </>
      )}
    </div>
  );
}

/** Floating Quick-Open AI Assistant button + compact slide-over drawer available from any screen. */
export function AiAssistantFab({ currentRoute }: { currentRoute: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [reply, setReply] = useState<string>("");
  const [busy, setBusy] = useState(false);

  if (currentRoute === "assistant") return null;

  const askQuick = async (msg: string, intent?: string) => {
    setBusy(true);
    try {
      const r = await post<{ reply: string }>("/assistant/chat", { message: msg, intent });
      setReply(r.reply);
      setPrompt("");
    } catch (e) {
      setReply((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="ai-fab-btn"
        data-testid="ai-assistant-fab"
        aria-label={t("classroom.nav.assistant")}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="bot" size={20} />
        <span>{t("classroom.nav.assistant")}</span>
      </button>
      {open && (
        <aside className="ai-drawer card" data-testid="ai-assistant-drawer" aria-label={t("classroom.assistant.title")}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Icon name="bot" size={18} /> {t("classroom.assistant.botName")}
            </strong>
            <div className="row" style={{ gap: 6 }}>
              <a href="#/assistant" className="chip" onClick={() => setOpen(false)}>
                {t("classroom.assistant.openFull")}
              </a>
              <button type="button" className="tc-x" aria-label={t("common.dismiss")} onClick={() => setOpen(false)}>
                <Icon name="cross" size={15} />
              </button>
            </div>
          </div>
          <p className="muted" style={{ fontSize: 13, margin: "6px 0" }}>{t("classroom.assistant.sub")}</p>
          <div className="chips" style={{ marginBottom: 8 }}>
            <button type="button" className="chip" disabled={busy} onClick={() => askQuick(t("classroom.assistant.chipExplain"), "explain_concept")}>
              <Icon name="compass" size={13} /> {t("classroom.assistant.chipExplain")}
            </button>
            <button type="button" className="chip" disabled={busy} onClick={() => askQuick(t("classroom.assistant.chipMistakes", { n: 0 }), "review_mistakes")}>
              <Icon name="flame" size={13} /> {t("classroom.assistant.chipMistakes", { n: 0 })}
            </button>
            <button type="button" className="chip" disabled={busy} onClick={() => askQuick(t("classroom.assistant.chipVrm"), "vrm_video_guide")}>
              <Icon name="sparkle" size={13} /> {t("classroom.assistant.chipVrm")}
            </button>
          </div>
          {reply && (
            <div className="ai-drawer-reply" data-testid="ai-drawer-reply">
              {reply.split("\n").map((l, i) => (
                <p key={i} style={{ margin: "3px 0", fontSize: 13 }}>{l}</p>
              ))}
            </div>
          )}
          <div className="row" style={{ gap: 6, marginTop: 8 }}>
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t("classroom.assistant.askPh")}
              style={{ flex: 1 }}
            />
            <GameButton
              variant="primary"
              icon="arrow"
              disabled={busy || !prompt.trim()}
              onClick={() => askQuick(prompt.trim())}
            >
              {busy ? "…" : t("classroom.assistant.sendBtn")}
            </GameButton>
          </div>
        </aside>
      )}
    </>
  );
}
