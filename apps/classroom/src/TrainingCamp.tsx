import React, { useEffect, useMemo, useRef, useState } from "react";
import { Hint } from "./Hint";
import { ApprovedFigure } from "./ApprovedArt";
import './training-camp.css';
import {
  answerQuiz,
  createKnowledgeDuel,
  finishQuiz,
  getKnowledgeDuels,
  getTrainingCampOverview,
  startQuiz,
  type DrillResult,
  type DuelResult,
  type QuizRun,
  type BossShadowBlueprint,
  type CampMechanicType,
  type CombatStanceId,
  type DuelLeaderboardRow,
  type DuelType,
  type KnowledgeDuel,
  type SponsorTierQualification,
  type TargetDummyDrill,
  type TrainingCampOverview,
} from "./api";

type CampTab = "dummies" | "boss_shadow" | "top100_blitz" | "duels";

function computeClientDps(scorePct: number, comboMax: number, avgResponseSec: number): number {
  const safeSec = Math.max(1.2, avgResponseSec);
  const comboMult = 1 + Math.min(20, comboMax) * 0.15;
  return Math.round(((scorePct * comboMult) / safeSec) * 10);
}

export function TrainingCamp({
  studentId,
  studentName,
  courseId = "course-math-5",
  onNavigate,
}: {
  studentId?: string;
  studentName?: string;
  courseId?: string;
  onNavigate?: (hash: string) => void;
}) {
  const [overview, setOverview] = useState<TrainingCampOverview | null>(null);
  const [duels, setDuels] = useState<KnowledgeDuel[]>([]);
  const [duelLeaderboard, setDuelLeaderboard] = useState<DuelLeaderboardRow[]>([]);
  const [activeTab, setActiveTab] = useState<CampTab>("dummies");
  const [selectedStance, setSelectedStance] = useState<CombatStanceId>("boss_slayer");
  const [loading, setLoading] = useState(true);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  // Tab 1: Target Dummies state
  const [selectedMechanic, setSelectedMechanic] = useState<CampMechanicType>("matching");
  const [dummyQIdx, setDummyQIdx] = useState(0);
  const [dummyCombo, setDummyCombo] = useState(0);
  const [dummyMaxCombo, setDummyMaxCombo] = useState(0);
  const [dummyCorrectCount, setDummyCorrectCount] = useState(0);
  const [dummyAnsweredCount, setDummyAnsweredCount] = useState(0);
  const [dummyTotalTimeSec, setDummyTotalTimeSec] = useState(0);
  const [dummyHpPct, setDummyHpPct] = useState(100);
  const [floatingHit, setFloatingHit] = useState<{ text: string; isCrit: boolean } | null>(null);
  const [lastExplanation, setLastExplanation] = useState<string | null>(null);
  // one server session per activity; questions arrive without keys
  const [dummyRun, setDummyRun] = useState<QuizRun | null>(null);
  const [bossRun, setBossRun] = useState<QuizRun | null>(null);
  const [blitzRun, setBlitzRun] = useState<QuizRun | null>(null);
  const [duelRun, setDuelRun] = useState<QuizRun | null>(null);
  const busyRef = useRef(false);

  // Tab 2: Boss Shadow state
  const [selectedBossId, setSelectedBossId] = useState<string>("shadow-archivist-fractions");
  const [bossPhaseIdx, setBossPhaseIdx] = useState(0);
  const [bossShadowHp, setBossShadowHp] = useState(1200);
  const [bossCombo, setBossCombo] = useState(0);
  const [bossFeedback, setBossFeedback] = useState<string | null>(null);
  const [bossVictory, setBossVictory] = useState(false);

  // Tab 3: 60-second sprint state (personal best only — no public ranking)
  const [blitzRunning, setBlitzRunning] = useState(false);
  const [blitzSecondsLeft, setBlitzSecondsLeft] = useState(60);
  const [blitzQIdx, setBlitzQIdx] = useState(0);
  const [blitzCorrect, setBlitzCorrect] = useState(0);
  const [blitzTotal, setBlitzTotal] = useState(0);
  const [blitzCombo, setBlitzCombo] = useState(0);
  const [blitzBestCombo, setBlitzBestCombo] = useState(0);
  const [blitzTierResult, setBlitzTierResult] = useState<SponsorTierQualification | null>(null);

  // Tab 4: Knowledge Duels & Squad Clash state
  const [newDuelType, setNewDuelType] = useState<DuelType>("1v1");
  const [newDuelTopic, setNewDuelTopic] = useState("Дроби, уравнения и устный счёт");
  const [newDuelOpponentName, setNewDuelOpponentName] = useState("Максим Орлов");
  const [newDuelChallengerSquad, setNewDuelChallengerSquad] = useState("Орден мудрой совы");
  const [newDuelOpponentSquad, setNewDuelOpponentSquad] = useState("Легион киберыси");
  const [activeDuel, setActiveDuel] = useState<KnowledgeDuel | null>(null);
  const [duelQIdx, setDuelQIdx] = useState(0);
  const [duelSummary, setDuelSummary] = useState<{
    playerScore: number;
    opponentScore: number;
    playerTimeSec: number;
    opponentTimeSec: number;
    winnerSide: "challenger" | "opponent" | "draw" | null;
    tokensEarned: number;
  } | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ov, dl] = await Promise.all([
        getTrainingCampOverview(studentId, courseId),
        getKnowledgeDuels(studentId, courseId),
      ]);
      setOverview(ov);
      setSelectedStance(ov.stance.activeStance);
      // a duel in a creative course is about that course's craft, not the old maths default
      if (ov.discipline) setNewDuelTopic(`${ov.discipline.title} duel`);
      setDuels(dl.duels);
      setDuelLeaderboard(dl.leaderboard);
      if (ov.bossBlueprints[0]) {
        setSelectedBossId(ov.bossBlueprints[0].id);
        setBossShadowHp(ov.bossBlueprints[0].maxShadowHp);
      }
    } catch {
      // Fallback handled gracefully
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [studentId, courseId]);

  useEffect(() => {
    if (!blitzRunning) return;
    const timer = window.setInterval(() => {
      setBlitzSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          setBlitzRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [blitzRunning]);

  const currentDrill: TargetDummyDrill | undefined = useMemo(() => {
    return overview?.drills.find((d) => d.mechanicType === selectedMechanic) ?? overview?.drills[0];
  }, [overview, selectedMechanic]);

  const currentBoss: BossShadowBlueprint | undefined = useMemo(() => {
    return overview?.bossBlueprints.find((b) => b.id === selectedBossId) ?? overview?.bossBlueprints[0];
  }, [overview, selectedBossId]);

  // Start a fresh dummy session whenever the drill changes (and after each finished round).
  const newDummyRun = (drillId: string) => {
    setDummyRun(null);
    startQuiz("drill", drillId, courseId).then(setDummyRun).catch(() => setDummyRun(null));
  };
  useEffect(() => {
    if (currentDrill?.id) newDummyRun(currentDrill.id);
  }, [currentDrill?.id, courseId]);
  useEffect(() => {
    if (currentBoss?.id) startQuiz("boss_shadow", currentBoss.id, courseId).then(setBossRun).catch(() => setBossRun(null));
  }, [currentBoss?.id, courseId]);

  const liveDummyAvgSec = dummyAnsweredCount > 0 ? +(dummyTotalTimeSec / dummyAnsweredCount).toFixed(1) : 0;
  const liveDummyScorePct = dummyAnsweredCount > 0 ? Math.round((dummyCorrectCount / dummyAnsweredCount) * 100) : 0;
  const liveDummyDps = dummyAnsweredCount > 0 ? computeClientDps(liveDummyScorePct, dummyMaxCombo, liveDummyAvgSec) : 0;
  const [questionShownAt, setQuestionShownAt] = useState(Date.now());

  const handleDummyAnswer = async (optIndex: number) => {
    const q = dummyRun?.questions[dummyQIdx];
    if (!currentDrill || !dummyRun || !q || busyRef.current) return;
    busyRef.current = true;
    try {
      const elapsed = Math.max(0.5, Math.min(60, (Date.now() - questionShownAt) / 1000));
      const out = await answerQuiz(dummyRun, q.id, optIndex);
      const isCorrect = out.correct;
      const nextCombo = isCorrect ? dummyCombo + 1 : 0;
      setDummyCombo(nextCombo);
      setDummyMaxCombo(Math.max(dummyMaxCombo, nextCombo));
      setDummyCorrectCount(dummyCorrectCount + (isCorrect ? 1 : 0));
      setDummyAnsweredCount(dummyAnsweredCount + 1);
      setDummyTotalTimeSec(dummyTotalTimeSec + elapsed);
      setLastExplanation(isCorrect ? out.explanation : `Верный ответ: ${q.options[out.correctIndex] ?? "—"}. ${out.explanation ?? ""}`);
      const damageValue = currentDrill.questions[dummyQIdx]?.damageValue ?? 20;
      if (isCorrect) {
        const dmg = Math.round(damageValue * (1 + nextCombo * 0.15));
        setFloatingHit({ text: `-${dmg} ед. здоровья ${nextCombo >= 2 ? `СЕРИЯ x${nextCombo}!` : "ПРЯМОЕ ПОПАДАНИЕ!"}`, isCrit: nextCombo >= 2 });
        setDummyHpPct((prev) => Math.max(0, prev - 34));
      } else {
        setFloatingHit({ text: "ПРОМАХ! Щит манекена выдержал", isCrit: false });
      }
      setQuestionShownAt(Date.now());
      if (out.answered < out.total) {
        setDummyQIdx(dummyQIdx + 1);
        return;
      }
      // the score below is the server's, computed from what it saw
      const res = await finishQuiz<DrillResult>(dummyRun, { stance: selectedStance });
      setBannerNotice(
        `Тренировка с манекеном окончена: верно ${res.stats.correct} из ${res.stats.total} · результат ${res.session.dpsRating} · +${res.session.xpAwarded} опыта (питомцу +${res.petXpAdded})`,
      );
      setDummyQIdx(0);
      setDummyHpPct(100);
      newDummyRun(currentDrill.id);
      await loadAll();
    } catch {
      // network hiccup: keep the screen as is
    } finally {
      busyRef.current = false;
    }
  };

  const handleBossPhaseAnswer = async (optIndex: number) => {
    if (!currentBoss || !bossRun || busyRef.current) return;
    const phaseObj = currentBoss.phases[bossPhaseIdx];
    const q = bossRun.questions[bossPhaseIdx];
    if (!phaseObj || !q) return;
    busyRef.current = true;
    try {
      const out = await answerQuiz(bossRun, q.id, optIndex);
      if (out.correct) {
        setBossCombo(bossCombo + 1);
        setBossShadowHp((hp) => Math.max(0, hp - phaseObj.counterDamage));
        setBossFeedback(`Фаза ${phaseObj.phase} пройдена. ${phaseObj.roleCalloutRu}: −${phaseObj.counterDamage} к тени босса.`);
      } else {
        setBossCombo(0);
        setBossFeedback(`Фаза ${phaseObj.phase} не пройдена — босс применил «${phaseObj.bossAttackRu}». Верный ответ: ${q.options[out.correctIndex] ?? "—"}.`);
      }
      if (out.answered < out.total) {
        setBossPhaseIdx(bossPhaseIdx + 1);
        return;
      }
      const res = await finishQuiz<DrillResult>(bossRun);
      setBossVictory(true);
      const won = res.stats.correct === res.stats.total;
      if (won) setSelectedStance("boss_slayer");
      setBannerNotice(
        won
          ? `Тень босса «${currentBoss.bossNameRu}» побеждена. +${res.session.xpAwarded} опыта.`
          : `Репетиция окончена: фаз пройдено ${res.stats.correct} из ${res.stats.total}. +${res.session.xpAwarded} опыта. Попробуйте ещё раз, чтобы победить тень.`,
      );
      await loadAll();
    } catch {
      // ignore
    } finally {
      busyRef.current = false;
    }
  };

  const resetBossRehearsal = (boss: BossShadowBlueprint) => {
    setSelectedBossId(boss.id);
    setBossPhaseIdx(0);
    setBossShadowHp(boss.maxShadowHp);
    setBossCombo(0);
    setBossVictory(false);
    setBossFeedback(null);
    setBossRun(null);
    startQuiz("boss_shadow", boss.id, courseId).then(setBossRun).catch(() => setBossRun(null));
  };

  const startTop100Blitz = async () => {
    setBlitzQIdx(0);
    setBlitzCorrect(0);
    setBlitzTotal(0);
    setBlitzCombo(0);
    setBlitzBestCombo(0);
    setBlitzTierResult(null);
    try {
      // the server picks the questions; the browser has no answer list
      setBlitzRun(await startQuiz("sprint", "sprint", courseId));
      setBlitzSecondsLeft(60);
      setBlitzRunning(true);
    } catch {
      setBannerNotice("Не удалось начать спринт. Проверьте подключение и попробуйте ещё раз.");
    }
  };

  const finishTop100Blitz = async (run = blitzRun) => {
    setBlitzRunning(false);
    if (!run) return;
    setBlitzRun(null);
    try {
      const res = await finishQuiz<DrillResult>(run);
      setBlitzTierResult(res.top100Qualification);
      setBannerNotice(`Минутный спринт окончен: верно ${res.stats.correct} из ${res.stats.total} · результат ${res.session.dpsRating}. Сравните с прошлым спринтом.`);
      await loadAll();
    } catch {
      // ignore
    }
  };
  // time is up → close the session
  useEffect(() => {
    if (!blitzRunning && blitzSecondsLeft === 0 && blitzRun) void finishTop100Blitz(blitzRun);
  }, [blitzRunning, blitzSecondsLeft]);

  const handleBlitzAnswer = async (optIdx: number) => {
    const q = blitzRun?.questions[blitzQIdx];
    if (!blitzRun || !q || busyRef.current) return;
    busyRef.current = true;
    try {
      const out = await answerQuiz(blitzRun, q.id, optIdx);
      const nextCombo = out.correct ? blitzCombo + 1 : 0;
      setBlitzCorrect(blitzCorrect + (out.correct ? 1 : 0));
      setBlitzTotal(blitzTotal + 1);
      setBlitzCombo(nextCombo);
      setBlitzBestCombo(Math.max(blitzBestCombo, nextCombo));
      if (out.answered < out.total) setBlitzQIdx(blitzQIdx + 1);
      else await finishTop100Blitz(blitzRun);
    } catch {
      // ignore
    } finally {
      busyRef.current = false;
    }
  };

  const openDuel = async (duel: KnowledgeDuel) => {
    setActiveDuel(duel);
    setDuelQIdx(0);
    setDuelSummary(null);
    setDuelRun(null);
    try {
      setDuelRun(await startQuiz("duel", duel.id, courseId));
    } catch {
      setBannerNotice("Эта дуэль уже завершена.");
    }
  };

  const handleCreateDuel = async () => {
    try {
      const res = await createKnowledgeDuel({
        courseId,
        topicTitle: newDuelTopic,
        duelType: newDuelType,
        challengerSquad: newDuelType === "squad_clash" ? newDuelChallengerSquad : null,
        opponentName: newDuelOpponentName,
        opponentSquad: newDuelType === "squad_clash" ? newDuelOpponentSquad : null,
      });
      setDuels((prev) => [res.duel, ...prev]);
      setDuelLeaderboard(res.leaderboard);
      await openDuel(res.duel);
      setBannerNotice(`Вызов «${res.duel.topicTitle}» создан. Начинаем блиц из 5 вопросов.`);
    } catch {
      // ignore
    }
  };

  const handleStartExistingDuel = (duel: KnowledgeDuel) => {
    void openDuel(duel);
  };

  const handleDuelStepAnswer = async (optIdx: number) => {
    const q = duelRun?.questions[duelQIdx];
    if (!activeDuel || !duelRun || !q || busyRef.current) return;
    busyRef.current = true;
    try {
      const out = await answerQuiz(duelRun, q.id, optIdx);
      if (out.answered < out.total) {
        setDuelQIdx(duelQIdx + 1);
        return;
      }
      // score and time are measured by the server
      const res = await finishQuiz<DuelResult>(duelRun);
      setDuelRun(null);
      setDuels((prev) => prev.map((d) => (d.id === res.duel.id ? res.duel : d)));
      setDuelLeaderboard(res.leaderboard);
      setActiveDuel(res.duel);
      setDuelSummary({
        playerScore: res.playerScore,
        opponentScore: res.duel.opponentScore,
        playerTimeSec: res.playerTimeSec,
        opponentTimeSec: res.duel.opponentTimeSec,
        winnerSide: res.duel.winnerSide,
        tokensEarned: res.tokensEarned,
      });
      setBannerNotice(`Дуэль окончена: ${res.playerScore} против ${res.duel.opponentScore} · +${res.tokensEarned} жетонов дуэлянта.`);
    } catch {
      // ignore
    } finally {
      busyRef.current = false;
    }
  };

  const activeStanceSpec = overview?.stanceSpecs.find((s) => s.id === selectedStance) ?? overview?.stanceSpecs[0];

  return (
    <div
      className="game-screen training-camp"
      style={{
        minHeight: "100vh",
        background: "var(--surface)",
        color: "var(--neel)",
        padding: "20px 16px 48px",
        borderRadius: "var(--radius-lg)",
        fontFamily: "var(--sans)",
        minWidth: 0,
      }}
    >
      <div style={{ width: "100%", margin: "0 auto" }}>
        {/* Header & Top Navigation Banner */}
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
            border: "1px solid color-mix(in srgb, var(--genda) 35%, transparent)",
            boxShadow: "0 3px 0 var(--hairline)",
            marginBottom: 20,
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
              <span
                style={{
                  background: "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 18%, transparent)",
                  border: "1px solid color-mix(in srgb, var(--genda) 50%, transparent)",
                  color: "var(--genda-deep)",
                  fontSize: 12,
                  fontWeight: 700,
                  padding: "4px 10px",
                  borderRadius: 999,
                }}
              >
                Лагерь
              </span>
              <span
                style={{
                  background: "color-mix(in srgb, color-mix(in srgb, var(--neel) 18%, var(--surface)) 20%, transparent)",
                  border: "1px solid color-mix(in srgb, var(--neel) 45%, transparent)",
                  color: "var(--neel)",
                  fontSize: 12,
                  fontWeight: 600,
                  padding: "4px 10px",
                  borderRadius: 999,
                }}
              >
                Тренировок подряд, дней: {overview?.stats.sparringStreak ?? 3}
              </span>
            </div>
            <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800, letterSpacing: "-0.02em" }}>
              Тренировочный лагерь{overview?.discipline ? ` · ${overview.discipline.title}` : ""} <Hint text="Тренировки без потери здоровья, фазы боссов, проверка урона и дуэли." />
            </h1>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <button
              type="button"
              onClick={() => {
                if (onNavigate) onNavigate("#/constellation");
                else window.location.hash = "#/constellation";
              }}
              style={{
                padding: "10px 16px",
                borderRadius: 12,
                border: "1px solid color-mix(in srgb, var(--mor) 50%, transparent)",
                background: "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 25%, transparent)",
                color: "var(--mor)",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Созвездие навыков
            </button>
            {/* the public Top-100 with prizes is gone (ratings policy): no shortcut to it */}
          </div>
        </div>

        {bannerNotice && (
          <div
            style={{
              marginBottom: 18,
              padding: "14px 18px",
              borderRadius: 14,
              background: "linear-gradient(90deg, color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 22%, transparent), color-mix(in srgb, color-mix(in srgb, var(--neel) 18%, var(--surface)) 18%, transparent))",
              border: "1px solid color-mix(in srgb, var(--success) 50%, transparent)",
              color: "var(--success)",
              fontWeight: 600,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span>{bannerNotice}</span>
            <button
              type="button"
              onClick={() => setBannerNotice(null)}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--success)",
                cursor: "pointer",
                fontWeight: 700,
              }}
            >
                          </button>
          </div>
        )}

        {/* Top Metrics + Combat Stance Selector */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))",
            gap: 14,
            marginBottom: 22,
          }}
        >
          <div
            style={{
              padding: 16,
              borderRadius: 16,
              background: "var(--surface)",
              border: "1px solid color-mix(in srgb, var(--genda) 35%, transparent)",
            }}
          >
            <div style={{ fontSize: 12, color: "var(--genda-deep)", fontWeight: 700, textTransform: "uppercase" }}>
              Активная боевая стойка (бонус на 24 часа)
            </div>
            <div style={{ fontSize: 17, fontWeight: 800, marginTop: 6 }}>
              {activeStanceSpec?.badgeEmoji ?? ""} {activeStanceSpec?.titleRu ?? "Стойка охотника на боссов"}
            </div>
            <div style={{ fontSize: 12, color: "var(--neel)", marginTop: 4 }}>
              {activeStanceSpec?.effectRu ?? "+15% к урону по боссу в следующем рейде"}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
              {(overview?.stanceSpecs ?? []).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setSelectedStance(st.id)}
                  style={{
                    padding: "4px 9px",
                    borderRadius: 8,
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                    border:
                      selectedStance === st.id
                        ? "1px solid color-mix(in srgb, var(--genda) 45%, transparent)"
                        : "1px solid var(--hairline)",
                    background:
                      selectedStance === st.id ? "color-mix(in srgb, var(--genda) 18%, var(--surface))" : "var(--surface)",
                    color: selectedStance === st.id ? "var(--genda-deep)" : "var(--neel-muted)",
                  }}
                >
                  {st.badgeEmoji} +{st.bonusPct}%
                </button>
              ))}
            </div>
          </div>

          <div
            style={{
              padding: 16,
              borderRadius: 16,
              background: "var(--surface)",
              border: "1px solid color-mix(in srgb, var(--mor) 30%, transparent)",
            }}
          >
            <div style={{ fontSize: 12, color: "var(--mor)", fontWeight: 700, textTransform: "uppercase" }}>
              Лучший тренировочный результат
            </div>
            <div style={{ fontSize: 28, fontWeight: 900, marginTop: 6, color: "var(--neel)" }}>
              {Math.max(overview?.stats.peakDps ?? 420, liveDummyDps)}{" "}
              <span style={{ fontSize: 14, color: "var(--mor)", fontWeight: 600 }}>баллов</span>
            </div>
            <div style={{ fontSize: 12, color: "var(--neel-muted)", marginTop: 4 }}>
              Точность: {overview?.stats.avgScorePct ?? 92}% · Время ответа: {overview?.stats.avgResponseSec ?? 2.6} с · Максимальная серия: x
              {overview?.stats.bestCombo ?? 6}
            </div>
          </div>


          <div
            style={{
              padding: 16,
              borderRadius: 16,
              background: "var(--surface)",
              border: "1px solid color-mix(in srgb, var(--neel) 35%, transparent)",
            }}
          >
            <div style={{ fontSize: 12, color: "var(--neel)", fontWeight: 700, textTransform: "uppercase" }}>
              Бонус опыта питомцу и спарринг
            </div>
            <div style={{ fontSize: 26, fontWeight: 900, marginTop: 6, color: "var(--neel)" }}>
              +{overview?.stats.petXpEarned ?? 95} ед. опыта
            </div>
            <div style={{ fontSize: 12, color: "var(--neel)", marginTop: 4 }}>
              Завершено тренировочных раундов: <b>{overview?.stats.totalDrills ?? 2}</b> · Командных дуэлей:{" "}
              <b>{duels.length}</b>
            </div>
          </div>
        </div>

        {/* 4 Interactive Mode Tabs */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
            marginBottom: 22,
            borderBottom: "1px solid var(--hairline)",
            paddingBottom: 14,
          }}
        >
          {(
            [
              { id: "dummies", label: "1. Тренировочные манекены" },
              { id: "boss_shadow", label: "2. Тренировка против тени босса" },
              { id: "top100_blitz", label: "3. Спринт на 60 секунд" },
              { id: "duels", label: "4. Дуэли и команды" },
            ] as { id: CampTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={activeTab === t.id}
              onClick={() => setActiveTab(t.id)}
              style={{
                padding: "11px 18px",
                borderRadius: 12,
                fontWeight: 700,
                fontSize: 14,
                cursor: "pointer",
                border:
                  activeTab === t.id
                    ? "1px solid color-mix(in srgb, var(--genda) 45%, transparent)"
                    : "1px solid var(--hairline)",
                background:
                  activeTab === t.id
                    ? "linear-gradient(135deg, color-mix(in srgb, var(--genda) 18%, var(--surface)), var(--surface))"
                    : "var(--surface)",
                color: activeTab === t.id ? "var(--genda-deep)" : "var(--neel)",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading && (
          <div style={{ padding: 24, textAlign: "center", color: "var(--neel-muted)" }}>
            Загружаем тренировочную площадку…
          </div>
        )}

        {/* TAB 1: TARGET DUMMIES */}
        {!loading && activeTab === "dummies" && currentDrill && (
          <div className="resp-sidebar-left">
            {/* Mechanic Selector Column */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
                background: "var(--surface)",
                padding: 16,
                borderRadius: 16,
                border: "1px solid var(--hairline)",
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4, color: "var(--genda-deep)" }}>
                Выберите тренировочный манекен:
              </div>
              {(overview?.drills ?? []).map((d) => (
                <button
                  key={d.mechanicType}
                  type="button"
                  onClick={() => {
                    setSelectedMechanic(d.mechanicType);
                    setDummyQIdx(0);
                    setDummyHpPct(100);
                    setFloatingHit(null);
                    setLastExplanation(null);
                    setQuestionShownAt(Date.now());
                    if (d.id === currentDrill?.id) newDummyRun(d.id);
                  }}
                  style={{
                    textAlign: "left",
                    padding: "12px 14px",
                    borderRadius: 12,
                    cursor: "pointer",
                    border:
                      selectedMechanic === d.mechanicType
                        ? "1px solid color-mix(in srgb, color-mix(in srgb, var(--mor) 45%, transparent) 45%, transparent)"
                        : "1px solid var(--hairline)",
                    background:
                      selectedMechanic === d.mechanicType
                        ? "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 18%, var(--surface))"
                        : "var(--surface)",
                    color: "var(--neel)",
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    {d.icon} {d.titleRu}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--neel-muted)", marginTop: 4 }}>{d.subtitleRu}</div>
                </button>
              ))}
            </div>

            {/* Target Dummy Combat Arena */}
            <div
              style={{
                background: "var(--surface)",
                borderRadius: 18,
                padding: 24,
                border: "1px solid color-mix(in srgb, var(--mor) 30%, transparent)",
                display: "flex",
                flexDirection: "column",
                gap: 18,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: "var(--mor)",
                      textTransform: "uppercase",
                    }}
                  >
                    Безопасная зона · здоровье и энергия не расходуются
                  </span>
                  <h2 style={{ margin: "4px 0 0", fontSize: 22 }}>
                    {currentDrill.icon} {currentDrill.titleRu}
                  </h2>
                </div>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <div
                    style={{
                      padding: "8px 14px",
                      borderRadius: 12,
                      background: "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 18%, transparent)",
                      border: "1px solid color-mix(in srgb, var(--genda) 45%, transparent)",
                      color: "var(--genda-deep)",
                      fontWeight: 800,
                    }}
                  >
                    Серия: ×{dummyCombo} (лучшая ×{dummyMaxCombo})
                  </div>
                  <div
                    style={{
                      padding: "8px 14px",
                      borderRadius: 12,
                      background: "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 18%, transparent)",
                      border: "1px solid color-mix(in srgb, var(--mor) 45%, transparent)",
                      color: "var(--mor)",
                      fontWeight: 800,
                    }}
                  >
                    Результат: {liveDummyDps}
                  </div>
                </div>
              </div>

              {/* Target Dummy Visual & HP Bar */}
              <div
                style={{
                  padding: 18,
                  borderRadius: 14,
                  background: "var(--surface)",
                  border: "1px solid var(--hairline)",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 16,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 16, flex: "1 1 220px", minWidth: 0 }}>
                  <div
                    style={{
                      width: 120,
                      height: 140,
                      borderRadius: 16,
                      background: "radial-gradient(circle, color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 30%, transparent), var(--surface))",
                      border: "2px solid var(--genda)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 34,
                    }}
                  >
                    <ApprovedFigure model="robot" size={120} label="Тренировочный робот" />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                      <span>Механический манекен гильдии</span>
                      <span style={{ color: "var(--genda-deep)" }}>Броня: {dummyHpPct}%</span>
                    </div>
                    <div
                      style={{
                        height: 12,
                        borderRadius: 999,
                        background: "var(--surface)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${dummyHpPct}%`,
                          height: "100%",
                          background: "linear-gradient(90deg, color-mix(in srgb, var(--danger) 18%, var(--surface)), color-mix(in srgb, var(--genda) 18%, var(--surface)))",
                          transition: "width 0.25s ease",
                        }}
                      />
                    </div>
                  </div>
                </div>

                {floatingHit && (
                  <div
                    style={{
                      padding: "10px 16px",
                      borderRadius: 12,
                      background: floatingHit.isCrit ? "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 28%, transparent)" : "color-mix(in srgb, color-mix(in srgb, var(--neel) 18%, var(--surface)) 22%, transparent)",
                      border: floatingHit.isCrit ? "1px solid var(--genda)" : "1px solid var(--neel)",
                      color: floatingHit.isCrit ? "var(--genda-deep)" : "var(--neel)",
                      fontWeight: 900,
                      fontSize: 15,
                    }}
                  >
                    {floatingHit.text}
                  </div>
                )}
              </div>

              {/* Active Question Card */}
              {(() => {
                const q = dummyRun?.questions[dummyQIdx];
                if (!q) return <p className="muted" role="status">Загружаем следующий удар…</p>;
                const damageValue = currentDrill.questions[dummyQIdx]?.damageValue ?? 20;
                return (
                  <div
                    style={{
                      padding: 20,
                      borderRadius: 16,
                      background: "var(--surface)",
                      border: "1px solid color-mix(in srgb, var(--neel) 35%, transparent)",
                    }}
                  >
                    <div style={{ fontSize: 12, color: "var(--neel)", fontWeight: 700, marginBottom: 8 }}>
                      УДАР {dummyQIdx + 1} ИЗ {dummyRun?.total ?? currentDrill.questions.length} · Базовый урон: {damageValue}
                    </div>
                    <div style={{ fontSize: 19, fontWeight: 800, marginBottom: 16, color: "var(--neel)" }}>
                      {q.prompt}
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                      {q.options.map((opt, idx) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => void handleDummyAnswer(idx)}
                          style={{
                            padding: "14px 16px",
                            borderRadius: 12,
                            textAlign: "left",
                            fontWeight: 700,
                            fontSize: 15,
                            cursor: "pointer",
                            border: "1px solid var(--hairline)",
                            background: "var(--surface)",
                            color: "var(--neel)",
                          }}
                        >
                          <span style={{ color: "var(--mor)", marginRight: 8 }}>[{idx + 1}]</span> {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {lastExplanation && (
                <div
                  style={{
                    padding: "12px 16px",
                    borderRadius: 12,
                    background: "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 14%, transparent)",
                    border: "1px solid color-mix(in srgb, var(--mor) 35%, transparent)",
                    fontSize: 13,
                    color: "var(--mor)",
                  }}
                >
                  <b>Расчёт удара:</b> {lastExplanation}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: BOSS SHADOW REHEARSAL */}
        {!loading && activeTab === "boss_shadow" && currentBoss && (
          <div
            style={{
              background: "var(--surface)",
              borderRadius: 18,
              padding: 24,
              border: "1px solid color-mix(in srgb, var(--neel) 40%, transparent)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
              <div>
                <div style={{ fontSize: 12, color: "var(--neel)", fontWeight: 700, textTransform: "uppercase" }}>
                  Тренировка фаз босса · билеты и выносливость не расходуются
                </div>
                <h2 style={{ margin: "4px 0 0", fontSize: 23 }}>
                  {currentBoss.avatarEmoji} {currentBoss.bossNameRu} — <span style={{ color: "var(--neel)", fontSize: 16 }}>{currentBoss.bossTitleRu}</span>
                </h2>
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                {(overview?.bossBlueprints ?? []).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => resetBossRehearsal(b)}
                    style={{
                      padding: "9px 14px",
                      borderRadius: 10,
                      cursor: "pointer",
                      fontWeight: 700,
                      border: selectedBossId === b.id ? "1px solid var(--neel)" : "1px solid var(--hairline)",
                      background: selectedBossId === b.id ? "color-mix(in srgb, color-mix(in srgb, var(--neel) 18%, var(--surface)) 25%, transparent)" : "var(--surface)",
                      color: "var(--neel)",
                    }}
                  >
                    {b.avatarEmoji} {b.bossNameRu}
                  </button>
                ))}
              </div>
            </div>

            {/* Boss HP & Phase Progress */}
            <div className="training-boss-art"><ApprovedFigure model="monster" size={220} label="Тренировочный страж" /></div>
            <div
              style={{
                padding: 18,
                borderRadius: 14,
                background: "var(--surface)",
                border: "1px solid color-mix(in srgb, var(--neel) 35%, transparent)",
                marginBottom: 18,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, marginBottom: 8 }}>
                <span>
                  {currentBoss.avatarEmoji} Здоровье тени босса: {bossShadowHp} / {currentBoss.maxShadowHp}
                </span>
                <span style={{ color: "var(--genda-deep)" }}>
                  Фаза {Math.min(3, bossPhaseIdx + 1)} из {currentBoss.phases.length}
                </span>
              </div>
              <div style={{ height: 14, borderRadius: 999, background: "var(--surface)", overflow: "hidden" }}>
                <div
                  style={{
                    width: `${Math.round((bossShadowHp / currentBoss.maxShadowHp) * 100)}%`,
                    height: "100%",
                    background: "linear-gradient(90deg, color-mix(in srgb, var(--neel) 18%, var(--surface)), color-mix(in srgb, var(--rani) 18%, var(--surface)))",
                    transition: "width 0.3s ease",
                  }}
                />
              </div>
            </div>

            {bossVictory ? (
              <div
                style={{
                  padding: 24,
                  borderRadius: 16,
                  background: "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 16%, transparent)",
                  border: "1px solid color-mix(in srgb, var(--success) 50%, transparent)",
                  textAlign: "center",
                }}
              >
                <div style={{ fontSize: 38, marginBottom: 8 }}></div>
                <h3 style={{ margin: 0, fontSize: 22, color: "var(--success)" }}>
                  Победа <Hint text="Все три фазы тренировки пройдены без ошибок." />
                </h3>
                <p style={{ color: "var(--success)", marginTop: 8 }}>
                  Бонус активирован: <b>«Стойка охотника на боссов» (+15% к урону в настоящем рейде на 24 часа)</b>.
                </p>
                <button
                  type="button"
                  onClick={() => resetBossRehearsal(currentBoss)}
                  style={{
                    marginTop: 12,
                    padding: "10px 18px",
                    borderRadius: 12,
                    border: "1px solid var(--success)",
                    background: "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 25%, transparent)",
                    color: "var(--success)",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  Repeat Boss Shadow sparring
                </button>
              </div>
            ) : (
              (() => {
                const ph = currentBoss.phases[bossPhaseIdx];
                const phq = bossRun?.questions[bossPhaseIdx];
                if (!ph || !phq) return <p className="muted" role="status">Загрузка…</p>;
                return (
                  <div
                    style={{
                      padding: 20,
                      borderRadius: 16,
                      background: "var(--surface)",
                      border: "1px solid color-mix(in srgb, var(--genda) 35%, transparent)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                      <span
                        style={{
                          padding: "4px 10px",
                          borderRadius: 8,
                          background: "color-mix(in srgb, color-mix(in srgb, var(--danger) 18%, var(--surface)) 20%, transparent)",
                          color: "var(--danger)",
                          fontWeight: 700,
                          fontSize: 12,
                        }}
                      >
                        {ph.phaseTitleRu}: {ph.bossAttackRu}
                      </span>
                      <span
                        style={{
                          padding: "4px 10px",
                          borderRadius: 8,
                          background: "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 20%, transparent)",
                          color: "var(--mor)",
                          fontWeight: 700,
                          fontSize: 12,
                        }}
                      >
                        Role move: {ph.roleCalloutRu} (-{ph.counterDamage} HP)
                      </span>
                    </div>
                    <div style={{ fontSize: 19, fontWeight: 800, marginBottom: 16 }}>{phq.prompt}</div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                      {phq.options.map((opt, idx) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => void handleBossPhaseAnswer(idx)}
                          style={{
                            padding: "14px 16px",
                            borderRadius: 12,
                            textAlign: "left",
                            fontWeight: 700,
                            fontSize: 15,
                            cursor: "pointer",
                            border: "1px solid color-mix(in srgb, var(--neel) 35%, transparent)",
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
              })()
            )}

            {bossFeedback && (
              <div
                style={{
                  marginTop: 14,
                  padding: "12px 16px",
                  borderRadius: 12,
                  background: "color-mix(in srgb, color-mix(in srgb, var(--neel) 18%, var(--surface)) 16%, transparent)",
                  border: "1px solid color-mix(in srgb, var(--neel) 40%, transparent)",
                  color: "var(--neel)",
                  fontWeight: 600,
                }}
              >
                {bossFeedback}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: 60-SEC SPRINT FOR TOP-100 SPONSOR PRIZES */}
        {!loading && activeTab === "top100_blitz" && (
          <div
            style={{
              background: "var(--surface)",
              borderRadius: 18,
              padding: 24,
              border: "1px solid color-mix(in srgb, var(--genda) 40%, transparent)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
              <div>
                <div style={{ fontSize: 12, color: "var(--genda-deep)", fontWeight: 700, textTransform: "uppercase" }}>
                  Quick practice: 60 seconds
                </div>
                <h2 style={{ margin: "4px 0 0", fontSize: 22 }}>
                  Спринт <Hint text="Короткие вопросы за 60 секунд. Попробуйте улучшить собственный результат." />
                </h2>
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                {!blitzRunning ? (
                  <button
                    type="button"
                    onClick={() => void startTop100Blitz()}
                    style={{
                      padding: "11px 18px",
                      borderRadius: 12,
                      border: "1px solid var(--genda)",
                      background: "linear-gradient(135deg, color-mix(in srgb, var(--genda) 18%, var(--surface)), color-mix(in srgb, var(--genda) 18%, var(--surface)))",
                      color: "var(--neel)",
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    Start 60-sec Sprint
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void finishTop100Blitz()}
                    style={{
                      padding: "11px 18px",
                      borderRadius: 12,
                      border: "1px solid var(--success)",
                      background: "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 25%, transparent)",
                      color: "var(--success)",
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    Finish Sprint
                  </button>
                )}
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginBottom: 18 }}>
              <div style={{ padding: 14, borderRadius: 12, background: "var(--surface)", border: "1px solid color-mix(in srgb, var(--genda) 30%, transparent)" }}>
                <div style={{ fontSize: 12, color: "var(--neel-muted)" }}>Таймер спринта</div>
                <div style={{ fontSize: 26, fontWeight: 900, color: "var(--genda-deep)" }}>{blitzSecondsLeft} с</div>
              </div>
              <div style={{ padding: 14, borderRadius: 12, background: "var(--surface)", border: "1px solid color-mix(in srgb, var(--mor) 30%, transparent)" }}>
                <div style={{ fontSize: 12, color: "var(--neel-muted)" }}>Точность ответов</div>
                <div style={{ fontSize: 26, fontWeight: 900, color: "var(--mor)" }}>
                  {blitzTotal > 0 ? Math.round((blitzCorrect / blitzTotal) * 100) : 0}%
                </div>
              </div>
              <div style={{ padding: 14, borderRadius: 12, background: "var(--surface)", border: "1px solid color-mix(in srgb, var(--success) 30%, transparent)" }}>
                <div style={{ fontSize: 12, color: "var(--neel-muted)" }}>Решено заданий</div>
                <div style={{ fontSize: 26, fontWeight: 900, color: "var(--success)" }}>
                  {blitzCorrect} / {blitzTotal}
                </div>
              </div>
              <div style={{ padding: 14, borderRadius: 12, background: "var(--surface)", border: "1px solid color-mix(in srgb, var(--neel) 30%, transparent)" }}>
                <div style={{ fontSize: 12, color: "var(--neel-muted)" }}>Серия без ошибок</div>
                <div style={{ fontSize: 26, fontWeight: 900, color: "var(--neel)" }}>x{blitzBestCombo}</div>
              </div>
            </div>

            {(() => {
              const q = blitzRunning ? blitzRun?.questions[blitzQIdx] : undefined;
              if (!q) return null;
              return (
                <div
                  style={{
                    padding: 20,
                    borderRadius: 16,
                    background: "var(--surface)",
                    border: "1px solid color-mix(in srgb, var(--genda) 35%, transparent)",
                    marginBottom: 18,
                  }}
                >
                  <div style={{ fontSize: 12, color: "var(--genda-deep)", fontWeight: 700, marginBottom: 6 }}>
                    BLITZ QUESTION #{blitzQIdx + 1} · Tap the correct answer as fast as you can
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 14 }}>{q.prompt}</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
                    {q.options.map((opt, idx) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => void handleBlitzAnswer(idx)}
                        style={{
                          padding: "13px 16px",
                          borderRadius: 12,
                          fontWeight: 700,
                          fontSize: 15,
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

        {/* TAB 4: 1v1 KNOWLEDGE DUELS & SQUAD CLASH */}
        {!loading && activeTab === "duels" && (
          <div className="resp-sidebar-right">
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {/* Create Duel Card */}
              <div
                style={{
                  padding: 20,
                  borderRadius: 16,
                  background: "var(--surface)",
                  border: "1px solid color-mix(in srgb, var(--genda) 35%, transparent)",
                }}
              >
                <div style={{ fontSize: 12, color: "var(--genda-deep)", fontWeight: 700, textTransform: "uppercase" }}>
                  Issue a 1v1 Challenge or Squad Battle (5 speed blitz questions)
                </div>
                <div style={{ display: "flex", gap: 10, marginTop: 12, marginBottom: 12 }}>
                  <button
                    type="button"
                    onClick={() => setNewDuelType("1v1")}
                    style={{
                      padding: "8px 14px",
                      borderRadius: 10,
                      fontWeight: 700,
                      cursor: "pointer",
                      border: newDuelType === "1v1" ? "1px solid var(--genda)" : "1px solid var(--hairline)",
                      background: newDuelType === "1v1" ? "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 25%, transparent)" : "var(--surface)",
                      color: "var(--neel)",
                    }}
                  >
                    1-on-1 Duel
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewDuelType("squad_clash")}
                    style={{
                      padding: "8px 14px",
                      borderRadius: 10,
                      fontWeight: 700,
                      cursor: "pointer",
                      border: newDuelType === "squad_clash" ? "1px solid var(--neel)" : "1px solid var(--hairline)",
                      background: newDuelType === "squad_clash" ? "color-mix(in srgb, color-mix(in srgb, var(--neel) 18%, var(--surface)) 25%, transparent)" : "var(--surface)",
                      color: "var(--neel)",
                    }}
                  >
                    Командный бой
                  </button>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10, marginBottom: 12 }}>
                  <input
                    value={newDuelTopic}
                    onChange={(e) => setNewDuelTopic(e.target.value)}
                    placeholder="Тема дуэли"
                    style={{
                      padding: "10px 12px",
                      borderRadius: 10,
                      border: "1px solid var(--hairline)",
                      background: "var(--surface)",
                      color: "var(--neel)",
                    }}
                  />
                  <input
                    value={newDuelOpponentName}
                    onChange={(e) => setNewDuelOpponentName(e.target.value)}
                    placeholder="Имя соперника"
                    style={{
                      padding: "10px 12px",
                      borderRadius: 10,
                      border: "1px solid var(--hairline)",
                      background: "var(--surface)",
                      color: "var(--neel)",
                    }}
                  />
                  {newDuelType === "squad_clash" && (
                    <>
                      <input
                        value={newDuelChallengerSquad}
                        onChange={(e) => setNewDuelChallengerSquad(e.target.value)}
                        placeholder="Ваша команда"
                        style={{
                          padding: "10px 12px",
                          borderRadius: 10,
                          border: "1px solid var(--hairline)",
                          background: "var(--surface)",
                          color: "var(--neel)",
                        }}
                      />
                      <input
                        value={newDuelOpponentSquad}
                        onChange={(e) => setNewDuelOpponentSquad(e.target.value)}
                        placeholder="Команда соперника"
                        style={{
                          padding: "10px 12px",
                          borderRadius: 10,
                          border: "1px solid var(--hairline)",
                          background: "var(--surface)",
                          color: "var(--neel)",
                        }}
                      />
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleCreateDuel()}
                  style={{
                    padding: "11px 18px",
                    borderRadius: 12,
                    border: "1px solid var(--genda)",
                    background: "linear-gradient(135deg, color-mix(in srgb, var(--genda) 18%, var(--surface)), color-mix(in srgb, var(--genda) 18%, var(--surface)))",
                    color: "var(--neel)",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  Начать дуэль из 5 вопросов
                </button>
              </div>

              {/* Active Duel Play Arena */}
              {activeDuel && (
                <div
                  style={{
                    padding: 20,
                    borderRadius: 16,
                    background: "var(--surface)",
                    border: "1px solid color-mix(in srgb, var(--mor) 45%, transparent)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                    <div>
                      <span style={{ fontSize: 12, color: "var(--mor)", fontWeight: 700 }}>
                        {activeDuel.duelType === "squad_clash" ? "КОМАНДНЫЙ БОЙ" : "ДУЭЛЬ 1 НА 1"} · Награда: +{activeDuel.rewardTokens} жетонов
                      </span>
                      <h3 style={{ margin: "4px 0 0", fontSize: 19 }}>{activeDuel.topicTitle}</h3>
                    </div>
                    <div style={{ fontSize: 13, color: "var(--neel)" }}>
                      <b>{activeDuel.challengerName}</b> против <b>{activeDuel.opponentName}</b>
                    </div>
                  </div>

                  {duelSummary ? (
                    <div
                      style={{
                        padding: 16,
                        borderRadius: 12,
                        background: "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 16%, transparent)",
                        border: "1px solid color-mix(in srgb, var(--success) 45%, transparent)",
                      }}
                    >
                      <div style={{ fontSize: 18, fontWeight: 800, color: "var(--success)" }}>
                        Результат дуэли: ваш счёт — {duelSummary.playerScore}/5 ({duelSummary.playerTimeSec} с), соперника — {duelSummary.opponentScore}/5 ({duelSummary.opponentTimeSec} с)
                      </div>
                      <div style={{ fontSize: 14, color: "var(--success)", marginTop: 6 }}>
                        Начислено <b>+{duelSummary.tokensEarned} жетонов дуэлянта</b>, эмблема команды обновлена!
                      </div>
                    </div>
                  ) : (
                    (() => {
                      const dq = duelRun?.questions[duelQIdx];
                      if (!dq) return <p className="muted" role="status">Загружаем дуэль…</p>;
                      return (
                        <div>
                          <div style={{ fontSize: 12, color: "var(--genda-deep)", fontWeight: 700, marginBottom: 8 }}>
                            ВОПРОС {duelQIdx + 1} ИЗ {duelRun?.total ?? activeDuel.questions.length}
                          </div>
                          <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 14 }}>{dq.prompt}</div>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
                            {dq.options.map((opt, idx) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => void handleDuelStepAnswer(idx)}
                                style={{
                                  padding: "12px 14px",
                                  borderRadius: 10,
                                  fontWeight: 700,
                                  cursor: "pointer",
                                  border: "1px solid color-mix(in srgb, var(--mor) 35%, transparent)",
                                  background: "var(--surface)",
                                  color: "var(--neel)",
                                  textAlign: "left",
                                }}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })()
                  )}
                </div>
              )}

              {/* Open & Completed Duels Feed */}
              <div
                style={{
                  padding: 20,
                  borderRadius: 16,
                  background: "var(--surface)",
                  border: "1px solid var(--hairline)",
                }}
              >
                <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 12 }}>
                  Open Challenges and Recent Class Duels
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {duels.map((d) => (
                    <div
                      key={d.id}
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        background: "var(--surface)",
                        border:
                          d.status === "open"
                            ? "1px solid color-mix(in srgb, var(--genda) 45%, transparent)"
                            : "1px solid var(--hairline)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 10,
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 12, color: d.duelType === "squad_clash" ? "var(--neel)" : "var(--genda-deep)", fontWeight: 700 }}>
                          {d.duelType === "squad_clash" ? "Командный бой" : "Дуэль 1 на 1"} · +{d.rewardTokens} жетонов
                        </div>
                        <div style={{ fontWeight: 800, fontSize: 15, marginTop: 2 }}>{d.topicTitle}</div>
                        <div style={{ fontSize: 12, color: "var(--neel-muted)", marginTop: 4 }}>
                          {d.challengerName} {d.challengerSquad ? `(${d.challengerSquad})` : ""} ({d.challengerScore}/5 за {d.challengerTimeSec} с) против{" "}
                          {d.opponentName} {d.opponentSquad ? `(${d.opponentSquad})` : ""}{" "}
                          {d.status === "completed" ? `(${d.opponentScore}/5 за ${d.opponentTimeSec} с)` : "· Ждёт принятия вызова"}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleStartExistingDuel(d)}
                        style={{
                          padding: "8px 14px",
                          borderRadius: 10,
                          border: "1px solid var(--mor)",
                          background: "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 30%, transparent)",
                          color: "var(--mor)",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {d.status === "open" ? "Принять вызов" : "Повторить дуэль"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: Duel Champions & Squad Trophy Banners */}
            <div
              style={{
                padding: 20,
                borderRadius: 16,
                background: "var(--surface)",
                border: "1px solid color-mix(in srgb, var(--genda) 35%, transparent)",
                alignSelf: "start",
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 16, color: "var(--genda-deep)", marginBottom: 12 }}>
                Победители дуэлей и командные эмблемы
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {duelLeaderboard.map((row, idx) => (
                  <div
                    key={row.participantId}
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      background: "var(--surface)",
                      border: idx === 0 ? "1px solid color-mix(in srgb, var(--genda) 50%, transparent)" : "1px solid var(--hairline)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, fontSize: 14 }}>
                      <span>
                        #{idx + 1} {row.participantName}
                      </span>
                      <span style={{ color: "var(--genda-deep)" }}>{row.totalTokens} </span>
                    </div>
                    {row.squadName && (
                      <div style={{ fontSize: 13, color: "var(--neel)", marginTop: 2 }}>Команда: {row.squadName}</div>
                    )}
                    <div style={{ fontSize: 12, color: "var(--neel-muted)", marginTop: 4 }}>
                      Побед: <b>{row.wins}</b> из {row.duelsPlayed} · Лучшее время: <b>{row.fastestSec} с</b>
                    </div>
                    <div style={{ fontSize: 13, color: "var(--mor)", marginTop: 4 }}>{row.bannerTrophyRu}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
export default TrainingCamp;
