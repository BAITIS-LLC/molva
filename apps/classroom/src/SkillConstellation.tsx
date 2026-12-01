import React, { useEffect, useMemo, useState } from "react";
import {
  answerQuiz,
  finishQuiz,
  getSkillConstellation,
  startQuiz,
  type QuizRun,
  type StarBoostResult,
  type TestOutResult,
  type ConstellationStarNode,
  type ConstellationStarStatus,
  type SkillConstellationGraph,
} from "./api";

const STATUS_META: Record<
  ConstellationStarStatus,
  {
    labelRu: string;
    badgeEmoji: string;
    color: string;
    glow: string;
    bg: string;
  }
> = {
  mastered: {
    labelRu: "Освоено (золотая звезда)",
    badgeEmoji: "",
    color: "var(--genda)",
    glow: "var(--genda)",
    bg: "var(--genda)",
  },
  fading_review_due: {
    labelRu: "Пора повторить (интервальное повторение)",
    badgeEmoji: "",
    color: "var(--genda)",
    glow: "var(--genda)",
    bg: "var(--genda)",
  },
  in_progress: {
    labelRu: "В процессе",
    badgeEmoji: "",
    color: "var(--mor)",
    glow: "var(--mor)",
    bg: "var(--mor)",
  },
  locked: {
    labelRu: "Закрыто до освоения предыдущей темы",
    badgeEmoji: "",
    color: "var(--neel-muted)",
    glow: "var(--neel-muted)",
    bg: "var(--neel)",
  },
};

// The star pill in the side panel: tinted fill + accent text (the .badge.amber
// idiom). STATUS_META.color/bg are the SVG star fill — as a pill they made the
// label invisible (text and fill are the same variable).
const STATUS_BADGE: Record<ConstellationStarStatus, React.CSSProperties> = {
  mastered: {
    background: "color-mix(in srgb, var(--genda) 24%, var(--surface))",
    color: "var(--neel)",
    border: "1px solid color-mix(in srgb, var(--genda) 40%, var(--hairline))",
  },
  fading_review_due: {
    background: "color-mix(in srgb, var(--genda) 24%, var(--surface))",
    color: "var(--neel)",
    border: "1px solid color-mix(in srgb, var(--genda) 40%, var(--hairline))",
  },
  in_progress: {
    background: "color-mix(in srgb, var(--mor) 16%, var(--surface))",
    color: "var(--mor)",
    border: "1px solid color-mix(in srgb, var(--mor) 35%, var(--hairline))",
  },
  locked: {
    background: "var(--surface-sunk)",
    color: "var(--neel-muted)",
    border: "1px solid var(--hairline)",
  },
};

export function SkillConstellation({
  studentId,
  courseId = "course-math-5",
  onNavigate,
}: {
  studentId?: string;
  courseId?: string;
  onNavigate?: (hash: string) => void;
}) {
  const [graph, setGraph] = useState<SkillConstellationGraph | null>(null);
  // #/constellation?node=<id> opens a star directly (e.g. "Test out" from the Alchemy screen)
  const [selectedNodeId, setSelectedNodeId] = useState<string>(() => new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("node") ?? "star-fractions-add");
  const [statusFilter, setStatusFilter] = useState<ConstellationStarStatus | "all">("all");
  const [loading, setLoading] = useState(true);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // 3-question Star Alignment Micro-Drill state
  const [drillOpen, setDrillOpen] = useState(false);
  const [drillStep, setDrillStep] = useState(0);
  const [drillCorrect, setDrillCorrect] = useState(0);
  const [drillRun, setDrillRun] = useState<QuizRun | null>(null);
  const [drillNote, setDrillNote] = useState<string | null>(null);
  const [boosting, setBoosting] = useState(false);

  const loadGraph = async () => {
    setLoading(true);
    try {
      const g = await getSkillConstellation(studentId, courseId);
      setGraph(g);
      if (g.nodes.length > 0 && !g.nodes.some((n) => n.id === selectedNodeId)) {
        setSelectedNodeId(g.nodes[0]!.id);
      }
    } catch {
      // fallback handled gracefully
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadGraph();
  }, [studentId, courseId]);

  const selectedNode: ConstellationStarNode | undefined = useMemo(() => {
    if (!graph) return undefined;
    return graph.nodes.find((n) => n.id === selectedNodeId) ?? graph.nodes[0];
  }, [graph, selectedNodeId]);

  const nodeById = useMemo(() => {
    const m = new Map<string, ConstellationStarNode>();
    for (const n of graph?.nodes ?? []) m.set(n.id, n);
    return m;
  }, [graph]);

  const visibleNodes = useMemo(() => {
    if (!graph) return [];
    if (statusFilter === "all") return graph.nodes;
    return graph.nodes.filter((n) => n.status === statusFilter);
  }, [graph, statusFilter]);

  // Both "Strengthen" and "Test out" are server-graded sessions: the questions come without answers.
  const openDrill = async (kind: "constellation_boost" | "constellation_test_out") => {
    if (!selectedNode) return;
    setBoosting(true);
    setDrillNote(null);
    try {
      const run = await startQuiz(kind, selectedNode.id, courseId);
      setDrillRun(run);
      setDrillOpen(true);
      setDrillStep(0);
      setDrillCorrect(0);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setBannerMsg(msg === "COOLDOWN" ? "Сделайте короткую паузу и повторите предыдущие темы — проверить знания снова можно через несколько минут." : "Не удалось начать. Проверьте подключение и попробуйте ещё раз.");
    } finally {
      setBoosting(false);
    }
  };
  const startStarDrill = () => void openDrill("constellation_boost");

  const handleDrillAnswer = async (optIdx: number) => {
    const q = drillRun?.questions[drillStep];
    if (!selectedNode || !drillRun || !q || boosting) return;
    setBoosting(true);
    try {
      const out = await answerQuiz(drillRun, q.id, optIdx);
      setDrillCorrect(drillCorrect + (out.correct ? 1 : 0));
      setDrillNote(out.correct ? "Верно!" : `Не совсем. Правильный ответ: «${q.options[out.correctIndex] ?? ""}».`);
      if (out.answered < out.total) {
        setDrillStep(drillStep + 1);
        return;
      }
      if (drillRun.kind === "constellation_test_out") {
        const res = await finishQuiz<TestOutResult>(drillRun);
        setGraph(res.graph);
        setBannerMsg(res.passed
          ? `Проверка знаний пройдена (${res.scorePct}%): тема «${res.targetNode.titleRu}» и ещё ${res.masteredPrereqIds.length} предыдущих тем освоены. +${res.xpAwarded} ед. опыта`
          : `Проверка знаний не пройдена (${res.scorePct}% при необходимых ${res.requiredScorePct}%). Повторите предыдущие темы и попробуйте позже.`);
      } else {
        const res = await finishQuiz<StarBoostResult>(drillRun);
        setGraph(res.graph);
        setBannerMsg(res.boostedNode.status === "mastered"
          ? `Тема «${res.boostedNode.titleRu}» освоена! Результат: ${res.boostedNode.masteryPct}% · +${res.session.xpAwarded} ед. опыта`
          : `Правильных ответов: ${res.stats.correct} из ${res.stats.total}. Результат улучшен до ${res.boostedNode.masteryPct}%. Ответьте на все три вопроса, чтобы освоить тему.`);
      }
      setDrillOpen(false);
      setDrillRun(null);
    } catch {
      setDrillOpen(false);
      setDrillRun(null);
    } finally {
      setBoosting(false);
    }
  };

  return (
    <div
      className="game-screen"
      style={{
        minHeight: "100vh",
        background: "radial-gradient(circle at 30% 15%, var(--surface) 0%, var(--surface) 60%, var(--surface) 100%)",
        color: "var(--neel)",
        padding: "20px 16px 48px",
        borderRadius: "var(--radius-lg)",
        fontFamily: "var(--sans)",
        minWidth: 0,
      }}
    >
      <div style={{ width: "100%", margin: "0 auto" }}>
        {/* Top Astral Header */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 16,
            padding: "20px 24px",
            borderRadius: 18,
            background: "linear-gradient(135deg, var(--surface), var(--surface))",
            border: "1px solid color-mix(in srgb, var(--mor) 38%, transparent)",
            boxShadow: "0 18px 45px rgba(0,0,0,0.55)",
            marginBottom: 20,
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
              <span
                style={{
                  background: "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 18%, transparent)",
                  border: "1px solid color-mix(in srgb, var(--mor) 50%, transparent)",
                  color: "var(--mor)",
                  fontSize: 12,
                  fontWeight: 700,
                  padding: "4px 10px",
                  borderRadius: 999,
                }}
              >
                Карта
              </span>
              <span
                style={{
                  background: "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 20%, transparent)",
                  border: "1px solid color-mix(in srgb, var(--genda) 45%, transparent)",
                  color: "var(--neel)",
                  fontSize: 12,
                  lineHeight: 1.3,
                  fontWeight: 700,
                  padding: "4px 10px",
                  borderRadius: 999,
                }}
              >
                Гармония созвездия: {graph ? `${graph.summary.overallHarmonyPct}%` : "…"}
              </span>
            </div>
            <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800 }}>
              Моя карта навыков{graph?.discipline ? ` · ${graph.discipline.title}` : ""}
            </h1>
            <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.4 }}>
              Каждая звезда — навык. Золотые открывают следующие звёзды. Янтарные просят освежить память.
            </p>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => {
                if (onNavigate) onNavigate("#/training");
                else window.location.hash = "#/training";
              }}
              style={{
                padding: "10px 16px",
                borderRadius: 12,
                border: "1px solid color-mix(in srgb, var(--genda) 50%, transparent)",
                background: "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 18%, transparent)",
                color: "var(--neel)",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Лагерь
            </button>
            {/* no shortcut to a public Top-100 (ratings policy) */}
          </div>
        </div>

        {bannerMsg && (
          <div
            style={{
              marginBottom: 18,
              padding: "14px 18px",
              borderRadius: 14,
              background: "linear-gradient(90deg, color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 24%, transparent), color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 20%, transparent))",
              border: "1px solid color-mix(in srgb, var(--genda) 55%, transparent)",
              color: "var(--neel)",
              fontWeight: 700,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span>{bannerMsg}</span>
            <button
              type="button"
              onClick={() => setBannerMsg(null)}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--neel)",
                cursor: "pointer",
                fontWeight: 800,
              }}
            >
                          </button>
          </div>
        )}

        {/* Filter Bar & Legend */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
            marginBottom: 18,
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              style={{
                padding: "8px 14px",
                borderRadius: 999,
                fontWeight: 700,
                fontSize: 13,
                lineHeight: 1.3,
                cursor: "pointer",
                border: statusFilter === "all" ? "1px solid var(--mor)" : "1px solid var(--hairline)",
                background: statusFilter === "all" ? "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 22%, transparent)" : "var(--surface)",
                color: "var(--neel)",
              }}
            >
              Все ({graph?.summary.totalStars ?? 10})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("mastered")}
              style={{
                padding: "8px 14px",
                borderRadius: 999,
                fontWeight: 700,
                fontSize: 13,
                lineHeight: 1.3,
                cursor: "pointer",
                border: statusFilter === "mastered" ? "1px solid var(--genda)" : "1px solid var(--hairline)",
                background: statusFilter === "mastered" ? "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 24%, transparent)" : "var(--surface)",
                color: "var(--neel)",
              }}
            >
              Освоены ({graph?.summary.masteredCount ?? 3})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("fading_review_due")}
              style={{
                padding: "8px 14px",
                borderRadius: 999,
                fontWeight: 700,
                fontSize: 13,
                lineHeight: 1.3,
                cursor: "pointer",
                border: statusFilter === "fading_review_due" ? "1px solid var(--genda)" : "1px solid var(--hairline)",
                background: statusFilter === "fading_review_due" ? "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 24%, transparent)" : "var(--surface)",
                color: "var(--neel)",
              }}
            >
              Пора повторить ({graph?.summary.fadingCount ?? 2})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("in_progress")}
              style={{
                padding: "8px 14px",
                borderRadius: 999,
                fontWeight: 700,
                fontSize: 13,
                lineHeight: 1.3,
                cursor: "pointer",
                border: statusFilter === "in_progress" ? "1px solid var(--mor)" : "1px solid var(--hairline)",
                background: statusFilter === "in_progress" ? "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 30%, transparent)" : "var(--surface)",
                color: "var(--mor)",
              }}
            >
              В работе ({graph?.summary.inProgressCount ?? 3})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("locked")}
              style={{
                padding: "8px 14px",
                borderRadius: 999,
                fontWeight: 700,
                fontSize: 13,
                lineHeight: 1.3,
                cursor: "pointer",
                border: statusFilter === "locked" ? "1px solid var(--hairline)" : "1px solid var(--hairline)",
                background: statusFilter === "locked" ? "var(--surface-sunk)" : "var(--surface)",
                color: "var(--neel)",
              }}
            >
              Закрыты ({graph?.summary.lockedCount ?? 2})
            </button>
          </div>
        </div>

        {loading && (
          <div style={{ padding: 30, textAlign: "center", color: "var(--neel-muted)" }}>
            Building the astral map of the Constellation of Mastery...
          </div>
        )}

        {/* Main Constellation Canvas + Right Inspector Panel */}
        {!loading && graph && (
          <div className="resp-sidebar-right">
            {/* Interactive SVG Star Map */}
            <div
              style={{
                borderRadius: 20,
                background:
                  "radial-gradient(circle at 50% 45%, var(--surface) 0%, var(--surface) 75%)",
                border: "1px solid color-mix(in srgb, var(--mor) 32%, transparent)",
                padding: 16,
                position: "relative",
                overflow: "hidden",
                boxShadow: "inset 0 0 60px color-mix(in srgb, var(--mor) 30%, transparent)",
              }}
            >
              <svg
                viewBox="0 0 100 100"
                style={{
                  width: "100%",
                  height: 520,
                  display: "block",
                  userSelect: "none",
                }}
              >
                <defs>
                  <radialGradient id="goldStarGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="var(--genda)" stopOpacity="0.95" />
                    <stop offset="55%" stopColor="var(--genda)" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="var(--genda)" stopOpacity="0" />
                  </radialGradient>
                  <radialGradient id="amberStarGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="var(--genda)" stopOpacity="0.95" />
                    <stop offset="55%" stopColor="var(--genda)" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="var(--genda)" stopOpacity="0" />
                  </radialGradient>
                  <radialGradient id="cyanStarGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="var(--mor)" stopOpacity="0.9" />
                    <stop offset="55%" stopColor="var(--mor)" stopOpacity="0.3" />
                    <stop offset="100%" stopColor="var(--mor)" stopOpacity="0" />
                  </radialGradient>
                </defs>

                {/* Subtle background decorative stars */}
                {[
                  { cx: 8, cy: 14, r: 0.35 },
                  { cx: 22, cy: 88, r: 0.4 },
                  { cx: 45, cy: 8, r: 0.3 },
                  { cx: 67, cy: 92, r: 0.45 },
                  { cx: 82, cy: 12, r: 0.35 },
                  { cx: 93, cy: 84, r: 0.4 },
                  { cx: 14, cy: 48, r: 0.3 },
                ].map((bgStar, idx) => (
                  <circle
                    key={idx}
                    cx={bgStar.cx}
                    cy={bgStar.cy}
                    r={bgStar.r}
                    fill="var(--neel-muted)"
                    opacity={0.45}
                  />
                ))}

                {/* Directed Constellation Edges */}
                {graph.edges.map((edge) => {
                  const fromNode = nodeById.get(edge.from);
                  const toNode = nodeById.get(edge.to);
                  if (!fromNode || !toNode) return null;
                  return (
                    <g key={`${edge.from}->${edge.to}`}>
                      <line
                        x1={fromNode.x}
                        y1={fromNode.y}
                        x2={toNode.x}
                        y2={toNode.y}
                        stroke={edge.unlocked ? "var(--mor)" : "var(--neel-muted)"}
                        strokeWidth={edge.unlocked ? 0.65 : 0.4}
                        strokeDasharray={edge.unlocked ? undefined : "1.4 1.2"}
                        opacity={edge.unlocked ? 0.85 : 0.5}
                      />
                    </g>
                  );
                })}

                {/* Constellation Star Nodes */}
                {visibleNodes.map((node) => {
                  const isSelected = selectedNode?.id === node.id;
                  const meta = STATUS_META[node.status];
                  const baseRadius = node.magnitude === 3 ? 3.2 : node.magnitude === 2 ? 2.6 : 2.2;
                  const glowId =
                    node.status === "mastered"
                      ? "url(#goldStarGlow)"
                      : node.status === "fading_review_due"
                        ? "url(#amberStarGlow)"
                        : node.status === "in_progress"
                          ? "url(#cyanStarGlow)"
                          : undefined;

                  return (
                    <g
                      key={node.id}
                      onClick={() => {
                        setSelectedNodeId(node.id);
                        setDrillOpen(false);
                      }}
                      style={{ cursor: "pointer" }}
                    >
                      {glowId && (
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r={baseRadius * 2.8}
                          fill={glowId}
                        />
                      )}
                      {isSelected && (
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r={baseRadius + 1.9}
                          fill="none"
                          stroke="var(--neel)"
                          strokeWidth={0.55}
                          strokeDasharray="1.2 0.8"
                        />
                      )}
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={baseRadius}
                        fill={meta.color}
                        stroke="var(--neel)"
                        strokeWidth={0.45}
                      />
                      <text
                        x={node.x}
                        y={node.y - baseRadius - 1.8}
                        textAnchor="middle"
                        fill="var(--neel)"
                        // font size is in viewBox units (the map is 100x100), not CSS pixels
                        fontSize={2.5}
                        fontWeight={isSelected ? 800 : 600}
                        paintOrder="stroke"
                        stroke="var(--surface)"
                        strokeWidth={0.7}
                        strokeLinejoin="round"
                      >
                        <title>{node.titleRu}</title>
                        {node.titleRu.length > 24 ? `${node.titleRu.slice(0, 23).trimEnd()}…` : node.titleRu}
                      </text>
                      <text
                        x={node.x}
                        y={node.y + baseRadius + 3.4}
                        textAnchor="middle"
                        fill="var(--neel-muted)"
                        fontSize={2.3}
                        fontWeight={700}
                        paintOrder="stroke"
                        stroke="var(--surface)"
                        strokeWidth={0.7}
                        strokeLinejoin="round"
                      >
                        {node.masteryPct}%
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Right Panel: Selected Star Details & 3-Question Alignment Drill */}
            {selectedNode && (
              <div
                style={{
                  borderRadius: 20,
                  background: "var(--surface)",
                  border: "1px solid color-mix(in srgb, var(--mor) 35%, transparent)",
                  padding: 22,
                  display: "flex",
                  flexDirection: "column",
                  gap: 16,
                  alignSelf: "start",
                }}
              >
                <div>
                  <div
                    style={{
                      display: "inline-block",
                      padding: "4px 10px",
                      borderRadius: 999,
                      fontSize: 12,
                      lineHeight: 1.3,
                      fontWeight: 700,
                      ...STATUS_BADGE[selectedNode.status],
                      marginBottom: 8,
                    }}
                  >
                    {STATUS_META[selectedNode.status].badgeEmoji} {STATUS_META[selectedNode.status].labelRu}
                  </div>
                  <div style={{ fontSize: 12, lineHeight: 1.35, color: "var(--neel-muted)", fontWeight: 600 }}>
                    {selectedNode.constellationSectorRu}{selectedNode.lessonId ? ` · урок ${selectedNode.lessonId}` : ""}
                  </div>
                  <h2 style={{ margin: "4px 0 0", fontSize: 22, color: "var(--neel)" }}>{selectedNode.titleRu}</h2>
                  <p style={{ margin: "8px 0 0", fontSize: 13, color: "var(--neel)", lineHeight: 1.45 }}>
                    {selectedNode.summaryRu}
                  </p>
                </div>

                {/* Mastery & FSRS Memory Stability Bars */}
                <div
                  style={{
                    padding: 14,
                    borderRadius: 14,
                    background: "var(--surface)",
                    border: "1px solid var(--hairline)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                    <span>Уровень освоения темы</span>
                    <span style={{ color: STATUS_META[selectedNode.status].color }}>{selectedNode.masteryPct}%</span>
                  </div>
                  <div style={{ height: 10, borderRadius: 999, background: "var(--surface)", overflow: "hidden", marginBottom: 12 }}>
                    <div
                      style={{
                        width: `${selectedNode.masteryPct}%`,
                        height: "100%",
                        background: STATUS_META[selectedNode.status].color,
                      }}
                    />
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, lineHeight: 1.35, color: "var(--neel-muted)" }}>
                    <span>Устойчивость памяти: <b>{selectedNode.fsrsStabilityDays} дн.</b></span>
                    <span>
                      Повторение:{" "}
                      <b>
                        {selectedNode.lastReviewedDaysAgo !== null
                          ? `${selectedNode.lastReviewedDaysAgo} дн. назад`
                          : "Пока не пройдена"}
                      </b>
                    </span>
                  </div>
                </div>

                {/* Prerequisite & Unlocks Chain */}
                <div
                  style={{
                    padding: 14,
                    borderRadius: 14,
                    background: "var(--surface-sunk)",
                    border: "1px solid var(--hairline)",
                    fontSize: 12,
                    lineHeight: 1.45,
                  }}
                >
                  <div style={{ fontWeight: 700, color: "var(--neel)", marginBottom: 6 }}>
                    Связи между темами:
                  </div>
                  <div style={{ color: "var(--neel-muted)", marginBottom: 4 }}>
                    <b>Сначала нужно освоить:</b>{" "}
                    {selectedNode.prereqIds.length === 0
                      ? "Базовая тема (доступна сразу)"
                      : selectedNode.prereqIds.map((id) => nodeById.get(id)?.titleRu ?? id).join(", ")}
                  </div>
                  <div style={{ color: "var(--neel-muted)" }}>
                    <b>Откроет темы:</b>{" "}
                    {selectedNode.unlocksIds.length === 0
                      ? "Вершина созвездия (финальный босс)"
                      : selectedNode.unlocksIds.map((id) => nodeById.get(id)?.titleRu ?? id).join(", ")}
                  </div>
                </div>

                {/* 3-Question Star Alignment Micro-Drill */}
                {!drillOpen ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <button
                      type="button"
                      onClick={startStarDrill}
                      style={{
                        padding: "13px 16px",
                        borderRadius: 12,
                        border: "1px solid var(--genda)",
                        background: "linear-gradient(135deg, color-mix(in srgb, var(--genda) 18%, var(--surface)), color-mix(in srgb, var(--genda) 18%, var(--surface)))",
                        color: "var(--neel)",
                        fontWeight: 800,
                        fontSize: 14,
                        cursor: "pointer",
                      }}
                    >
                      Укрепить
                    </button>
                    <p className="muted" style={{ margin: "-4px 0 0", fontSize: 12, lineHeight: 1.35 }}>
                      Блиц из трёх вопросов. Звезда станет золотой.
                    </p>
                    {selectedNode.status !== "mastered" && (
                      <>
                      <button
                        type="button"
                        data-testid="constellation-test-out-btn"
                        disabled={boosting}
                        onClick={() => void openDrill("constellation_test_out")}
                        style={{
                          padding: "11px 16px",
                          borderRadius: 12,
                          border: "1px solid color-mix(in srgb, var(--neel) 55%, transparent)",
                          background: "color-mix(in srgb, color-mix(in srgb, var(--neel) 18%, var(--surface)) 28%, transparent)",
                          color: "var(--neel)",
                          fontWeight: 800,
                          fontSize: 13,
                          cursor: "pointer",
                        }}
                      >
                        Сдать экстерном
                      </button>
                      <p className="muted" style={{ margin: "-4px 0 0", fontSize: 12, lineHeight: 1.35 }}>
                        Сдайте с любой звезды и получите зачёт за предыдущие темы.
                      </p>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (onNavigate) onNavigate("#/training");
                        else window.location.hash = "#/training";
                      }}
                      style={{
                        padding: "11px 16px",
                        borderRadius: 12,
                        border: "1px solid color-mix(in srgb, var(--mor) 45%, transparent)",
                        background: "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 25%, transparent)",
                        color: "var(--mor)",
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: "pointer",
                      }}
                    >
                      Лагерь
                    </button>
                  </div>
                ) : (
                  <div
                    style={{
                      padding: 16,
                      borderRadius: 14,
                      background: "var(--surface)",
                      border: "1px solid color-mix(in srgb, var(--genda) 55%, transparent)",
                    }}
                  >
                    <div style={{ fontSize: 12, color: "var(--neel)", fontWeight: 700, marginBottom: 6 }}>
                      {drillRun?.kind === "constellation_test_out" ? "ПРОВЕРКА ЗНАНИЙ" : "ТРЕНИРОВКА ТЕМЫ"} · ВОПРОС {drillStep + 1} ИЗ {drillRun?.total ?? 0}
                    </div>
                    {(() => {
                      const q = drillRun?.questions[drillStep];
                      if (!q) return null;
                      return (
                        <div>
                          {drillNote && <div role="status" style={{ fontSize: 13, marginBottom: 8, color: "var(--neel-muted)" }}>{drillNote}</div>}
                          <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 12 }}>{q.prompt}</div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            {q.options.map((opt, idx) => (
                              <button
                                key={opt}
                                type="button"
                                disabled={boosting}
                                onClick={() => void handleDrillAnswer(idx)}
                                style={{
                                  padding: "10px 12px",
                                  borderRadius: 10,
                                  textAlign: "left",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                  border: "1px solid color-mix(in srgb, var(--genda) 35%, transparent)",
                                  background: "var(--surface)",
                                  color: "var(--neel)",
                                }}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
export default SkillConstellation;
