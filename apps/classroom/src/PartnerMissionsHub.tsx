import React, { useEffect, useState } from "react";
import { Hint } from "./Hint";
import {
  advanceKnowledgeRelay,
  claimSponsorScholarship,
  createEmployerHireRequest,
  createFreelanceEscrowOrder,
  deliverFreelanceEscrowOrder,
  exportStudioRoomPortfolio,
  answerQuiz,
  finishQuiz,
  startQuiz,
  type GuardianResult,
  type QuizRun,
  fundFreelanceEscrowOrder,
  getPartnerMissionsOverview,
  getSquadOvernightDigest,
  joinRegionalGuild,
  logSquadContribution,
  matchmakeCrossDisciplinarySquad,
  placeStudioRoomExhibit,
  releaseFreelanceEscrowOrder,
  submitPartnerMission,
  submitSeasonalJamEntry,
  submitStructuredPeerReview,
  updateHeroMulticlass,
  verifyKnowledgeRelayJunior,
  type HeroMulticlassId,
  type PartnerMissionsOverview,
} from "./api";

type HubTab = "missions" | "studio" | "relay" | "guilds" | "economy";

const localizeTierTitle = (title?: string) =>
  title?.replace(/^Rank \d+ · [^(]+ \(([^)]+)\)$/, "$1") || title || "Начальный уровень";
const localizeExhibitSlot = (value?: string) => ({
  main_desk: "главный стол",
  left_wall: "левая стена",
  right_wall: "правая стена",
  hologram_desk: "голографический стол",
  wall_frame: "настенная рамка",
  audio_pedestal: "аудиоподиум",
  audio_rack: "аудиостойка",
  trophy_shelf: "полка для наград",
  trophy_pedestal: "пьедестал для наград",
  holo_pedestal: "голографический пьедестал",
  sound_corner: "звуковая зона",
}[value ?? ""] ?? value ?? "раздел");
const localizeExhibitKind = (value?: string) => ({
  code_app: "приложение",
  visual_design: "визуальный дизайн",
  ui_design: "дизайн интерфейса",
  audio_soundtrack: "саундтрек и звуковые эффекты",
  soundtrack_sfx: "саундтрек и звуковые эффекты",
  audio_track: "аудиодорожка",
  narrative_world: "мир и сценарий",
  narrative_script: "сценарий",
  interactive_story: "интерактивная история",
  product_case: "кейс продукта",
  ed25519_badge: "подтверждённая отметка",
}[value ?? ""] ?? value ?? "работа");
const localizeRelayStage = (value?: string) => ({
  received: "получено",
  learned: "изучено",
  repeated: "повторено",
  passed_on: "передано дальше",
  verified: "проверено",
}[value ?? ""] ?? value ?? "");
const localizeStatus = (value?: string) => ({
  created: "создан",
  funded: "оплачен",
  escrow_funded: "средства внесены",
  submitted: "отправлен",
  delivered: "на проверке",
  in_review: "на проверке",
  paid: "выплачен",
  released: "оплачен",
  sent: "отправлено",
  accepted: "принято",
}[value ?? ""] ?? value ?? "");

export function PartnerMissionsHub({ onBack }: { onBack?: () => void }) {
  const [data, setData] = useState<PartnerMissionsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<HubTab>("missions");
  const [toast, setToast] = useState<string | null>(null);

  // B1: Mission & Guardian Boss state
  const [selectedMissionId, setSelectedMissionId] = useState<string>("pm-lagos-fintech-landing");
  // the guardian is a server-graded session: one question at a time, no answers in the page
  const [guardianRun, setGuardianRun] = useState<QuizRun | null>(null);
  const [guardianStep, setGuardianStep] = useState(0);
  const [guardianBusy, setGuardianBusy] = useState(false);
  const [guardianFeedback, setGuardianFeedback] = useState<string | null>(null);
  const [artifactUri, setArtifactUri] = useState("https://github.com/example/offline-pwa");
  const [processNotes, setProcessNotes] = useState(
    "Оптимизировал критические стили (14 КБ), добавил Service Worker с фоновой очередью чеков USSD и проверил контрастность по WCAG AAA.",
  );
  const [oralDefenseText, setOralDefenseText] = useState(
    "Если соединение 3G пропадает, операция сохраняется в IndexedDB с ключом идемпотентности, а после восстановления связи синхронизируется без дубликатов.",
  );
  const [applyWorkToPay, setApplyWorkToPay] = useState(true);
  const [lastSignedBadge, setLastSignedBadge] = useState<any | null>(null);

  // B2: Multiclass & Studio Room state
  const [exhibitSlot, setExhibitSlot] = useState<"wall_frame" | "hologram_desk" | "audio_pedestal" | "trophy_shelf">("hologram_desk");
  const [exhibitTitle, setExhibitTitle] = useState("Офлайн-PWA и симулятор USSD");
  const [exhibitKind, setExhibitKind] = useState<"code_app" | "visual_design" | "audio_soundtrack" | "narrative_world" | "product_case">("code_app");
  const [exhibitUri, setExhibitUri] = useState("https://github.com/example/offline-pwa");
  const [exportedPortfolio, setExportedPortfolio] = useState<any | null>(null);

  // B3: Knowledge Relay & Peer Review state
  const [relayVerifyNote, setRelayVerifyNote] = useState(
    "Решение проверено: составной индекс по merchant_id и created_at вместе с пагинацией по курсору устраняет полный просмотр таблицы.",
  );
  const [relayJuniorSolution, setRelayJuniorSolution] = useState(
    "Добавлен индекс CREATE INDEX idx_tx_merchant_date ON tx(merchant_id, created_at DESC), а OFFSET заменён пагинацией по ключу.",
  );
  const [lastDualBonus, setLastDualBonus] = useState<any | null>(null);
  const [prAuthorName, setPrAuthorName] = useState("Тимур К. (младший код-маг)");
  const [prArtifactTitle, setPrArtifactTitle] = useState("Модуль офлайн-синхронизации USSD");
  const [prClarity, setPrClarity] = useState(5);
  const [prCorrectness, setPrCorrectness] = useState(5);
  const [prCreativity, setPrCreativity] = useState(4);
  const [prStrengths, setPrStrengths] = useState("Очередь событий разделена на понятные части, есть тесты для обрыва соединения.");
  const [prImprove, setPrImprove] = useState("Добавить экспоненциальную задержку со случайным интервалом при повторной отправке пакета.");

  // B4: Guilds, Squads & Overnight Digest state
  const [selectedSquadId, setSelectedSquadId] = useState("squad-aurora-6");
  const [overnightDigest, setOvernightDigest] = useState<any | null>(null);
  const [contribSummary, setContribSummary] = useState("Создал интерактивный шейдер для карты микросети и подключил звуковые события.");
  const [contribCity, setContribCity] = useState("Москва");
  const [jamProjectTitle, setJamProjectTitle] = useState("Симулятор устойчивой солнечной сети");

  // B5: Freelance Escrow & Employer Portal state
  const [flTitle, setFlTitle] = useState("Адаптивный экран знакомства с сервисом для местного кооператива");
  const [flClientOrg, setFlClientOrg] = useState("Кооператив городской мобильности");
  const [flBudget, setFlBudget] = useState(160);
  const [hireOrg, setHireOrg] = useState("Финтех-центр партнёров");
  const [hireRole, setHireRole] = useState("Стажёр-разработчик PWA полного цикла");
  const [hireStipend, setHireStipend] = useState(950);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 5000);
  };

  useEffect(() => {
    getPartnerMissionsOverview()
      .then((res) => {
        setData(res);
        if (res.missions?.[0]?.id) setSelectedMissionId(res.missions[0].id);
        if (res.squads?.[0]?.id) setSelectedSquadId(res.squads[0].id);
      })
      .catch((e) => notify(`Не удалось загрузить данные: ${e.message}`))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--surface)", color: "var(--neel)", padding: 32, fontFamily: "system-ui, sans-serif" }}>
        <div style={{ maxWidth: 1180, margin: "0 auto", textAlign: "center", paddingTop: 80 }}>
          <div style={{ fontSize: 42, marginBottom: 12 }}></div>
          <h2 style={{ margin: 0, color: "var(--genda-deep)" }}>Загрузка</h2>
        </div>
      </div>
    );
  }

  const selectedMission = data.missions.find((m) => m.id === selectedMissionId) ?? data.missions[0];
  const selectedAttempt = data.attempts.find((a) => a.missionId === selectedMission?.id);
  const profile = data.profile;
  const impact = data.impactMetrics;

  const handleFightGuardian = async () => {
    if (!selectedMission || guardianBusy) return;
    setGuardianBusy(true);
    setGuardianFeedback(null);
    try {
      setGuardianRun(await startQuiz("guardian", selectedMission.id));
      setGuardianStep(0);
    } catch (e: any) {
      notify(e.message === "COOLDOWN" ? "Страж отдыхает. Повторите тему и попробуйте ещё раз через несколько минут."
        : e.message === "LEVEL_LOCKED" ? `Сначала достигните ${selectedMission.minHeroLevel ?? ""}-го уровня. Завершите уроки и разборы работ, чтобы повысить уровень.`
        : `Не удалось пройти испытание стража: ${e.message}`);
    } finally {
      setGuardianBusy(false);
    }
  };

  const handleGuardianAnswer = async (idx: number) => {
    const q = guardianRun?.questions[guardianStep];
    if (!guardianRun || !q || guardianBusy) return;
    setGuardianBusy(true);
    try {
      const out = await answerQuiz(guardianRun, q.id, idx);
      if (out.answered < out.total) {
        setGuardianStep(guardianStep + 1);
        return;
      }
      const res = await finishQuiz<GuardianResult>(guardianRun, { squadId: selectedSquadId || null });
      setGuardianRun(null);
      setData(res.overview);
      setGuardianFeedback(res.feedback);
      notify(res.defeated ? `Страж побеждён (${res.score}/${res.requiredScore})! Миссия открыта.` : res.passedGate ? `Не удалось пройти стража (${res.score}/${res.requiredScore}).` : res.feedback);
    } catch (e: any) {
      notify(`Не удалось пройти испытание стража: ${e.message}`);
    } finally {
      setGuardianBusy(false);
    }
  };

  const handleSubmitMission = async () => {
    if (!selectedMission) return;
    try {
      const res = await submitPartnerMission(selectedMission.id, {
        artifactUri,
        processNotes,
        oralDefenseText,
        applyWorkToPay,
      });
      setData(res.overview);
      setLastSignedBadge(res.ed25519Badge);
      notify(`Работа отправлена! Выдана партнёрская отметка Ed25519 для «${selectedMission.partnerName}», прогресс персонажа обновлён.`);
    } catch (e: any) {
      notify(`Не удалось отправить работу: ${e.message}`);
    }
  };

  const handleLoadOvernightDigest = async (sqId: string) => {
    try {
      const d = await getSquadOvernightDigest(sqId);
      setOvernightDigest(d);
      notify(`Подготовлена ночная сводка ИИ для команды «${d.squadName}».`);
    } catch (e: any) {
      notify(`Не удалось подготовить сводку: ${e.message}`);
    }
  };

  const cardStyle: React.CSSProperties = {
    background: "var(--surface)",
    border: "1px solid var(--hairline)",
    borderRadius: 16,
    padding: 20,
    boxShadow: "0 10px 28px rgba(0,0,0,0.35)",
  };

  const btnPrimary: React.CSSProperties = {
    background: "linear-gradient(135deg, color-mix(in srgb, var(--genda) 18%, var(--surface)) 0%, color-mix(in srgb, var(--genda) 18%, var(--surface)) 100%)",
    color: "var(--neel)",
    border: "none",
    borderRadius: 10,
    padding: "10px 16px",
    fontWeight: 800,
    cursor: "pointer",
    fontSize: 13,
  };

  const btnSecondary: React.CSSProperties = {
    background: "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 16%, transparent)",
    color: "var(--mor)",
    border: "1px solid color-mix(in srgb, var(--mor) 40%, transparent)",
    borderRadius: 10,
    padding: "8px 14px",
    fontWeight: 700,
    cursor: "pointer",
    fontSize: 13,
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    boxSizing: "border-box",
    background: "var(--surface)",
    color: "var(--neel)",
    border: "1px solid var(--hairline)",
    borderRadius: 8,
    padding: "8px 12px",
    fontSize: 13,
  };

  return (
    <div className="game-screen" style={{ minHeight: "100vh", background: "radial-gradient(circle at top, var(--surface) 0%, var(--surface) 70%)", color: "var(--neel)", padding: "20px 16px 48px", borderRadius: "var(--radius-lg)", fontFamily: "var(--sans)", minWidth: 0 }}>
      <div style={{ width: "100%", margin: "0 auto" }}>
        {/* Top Banner */}
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 16, marginBottom: 20, padding: "18px 22px", borderRadius: 18, background: "linear-gradient(135deg, var(--surface), var(--surface))", border: "1px solid color-mix(in srgb, var(--genda) 40%, transparent)" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
              <span style={{ background: "color-mix(in srgb, var(--genda) 18%, var(--surface))", color: "var(--neel)", fontWeight: 900, fontSize: 13, padding: "3px 9px", borderRadius: 99 }}>СТУДИЯ И ГИЛЬДИИ</span>
              <span style={{ color: "var(--neel-muted)", fontSize: 12 }}>Миссии · Студия 5+1 · Эстафета · Гильдии · Безопасные сделки</span>
            </div>
            <h1 style={{ margin: 0, fontSize: 25, fontWeight: 900, color: "var(--genda-deep)" }}>
              Миссии <Hint text="Проекты партнёров, личная студия и система развития навыков." />
            </h1>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ background: "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 15%, transparent)", border: "1px solid color-mix(in srgb, var(--success) 40%, transparent)", borderRadius: 10, padding: "6px 12px", fontSize: 12 }}>
              <div style={{ color: "var(--success)", fontWeight: 800 }}>Уровень развития: {localizeTierTitle(profile.visualTierTitle)}</div>
              <div style={{ color: "var(--neel)" }}>Завершено проектов: <b>{profile.completedRealProjectsCount}</b> · Репутация: <b>{profile.reputationScore}</b> · Доступ за работу: <b>{profile.workToPayMonthsEarned} мес.</b></div>
            </div>
            {onBack && (
              <button onClick={onBack} style={{ ...btnSecondary, color: "var(--neel)", borderColor: "var(--hairline)" }}>
                ← На главную
              </button>
            )}
          </div>
        </div>

        {toast && (
          <div data-testid="partner-hub-toast" style={{ marginBottom: 18, padding: "12px 18px", borderRadius: 12, background: "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 20%, transparent)", border: "1px solid var(--success)", color: "var(--success)", fontWeight: 700, fontSize: 14 }}>
            {toast}
          </div>
        )}

        {/* Navigation Tabs */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 22 }}>
          {[
            { id: "missions", label: "1. Миссии" },
            { id: "studio", label: "2. Студия 5+1" },
            { id: "relay", label: "3. Эстафета и разбор" },
            { id: "guilds", label: "4. Гильдии и команды" },
            { id: "economy", label: "5. Работа и найм" },
          ].map((t) => (
            <button
              key={t.id}
              data-testid={`tab-${t.id}`}
              onClick={() => setTab(t.id as HubTab)}
              style={{
                padding: "11px 16px",
                borderRadius: 12,
                border: tab === t.id ? "2px solid var(--genda)" : "1px solid var(--hairline)",
                background: tab === t.id ? "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 20%, transparent)" : "var(--surface)",
                color: tab === t.id ? "var(--genda-deep)" : "var(--neel)",
                fontWeight: 800,
                cursor: "pointer",
                fontSize: 13,
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* TAB 1: PARTNER MISSIONS & GUARDIAN BOSS */}
        {tab === "missions" && (
          <div className="resp-two-col">
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={cardStyle}>
                <h3 style={{ marginTop: 0, color: "var(--genda-deep)" }}>Задания партнёров <Hint text="Компании, стартапы и некоммерческие организации предлагают задачи. Перед началом миссии нужно пройти испытание стража без подсказок." /></h3>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {data.missions.map((m) => {
                    const active = m.id === selectedMission?.id;
                    return (
                      <div
                        key={m.id}
                        data-testid={`mission-card-${m.id}`}
                        onClick={() => {
                          setSelectedMissionId(m.id);
                          setGuardianFeedback(null);
                        }}
                        style={{
                          padding: 14,
                          borderRadius: 12,
                          cursor: "pointer",
                          border: active ? "2px solid var(--genda)" : "1px solid var(--hairline)",
                          background: active ? "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 12%, transparent)" : "var(--surface-sunk)",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 13, fontWeight: 800, color: "var(--mor)", textTransform: "uppercase" }}>
                            {m.unchartedZoneName} · {m.partnerName}
                          </span>
                          <span style={{ fontSize: 13, background: "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 20%, transparent)", color: "var(--genda-deep)", padding: "2px 8px", borderRadius: 99 }}>
                            Срок: {m.durationHours} ч · уровень от {m.minHeroLevel}
                          </span>
                        </div>
                        <div style={{ fontWeight: 800, fontSize: 15, marginTop: 6, color: "var(--neel)" }}>{m.title}</div>
                        <div style={{ fontSize: 12, color: "var(--neel)", marginTop: 4 }}>{m.briefSummary}</div>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8, fontSize: 13, color: "var(--success)" }}>
                          <span>Вознаграждение: {m.rewards?.bountyUsd ?? m.rewards?.bountyPayoutUsd ?? 0} $</span>
                          <span>
                            Промокод:{" "}
                            {typeof m.rewards?.discountCode === "object" && m.rewards?.discountCode !== null
                              ? `${m.rewards.discountCode.code} (-${m.rewards.discountCode.pctOff}%)`
                              : String(m.rewards?.discountCode ?? "PARTNER-PRO")}
                          </span>
                          <span>Доступ за работу: +{m.workToPayMonths} мес.</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Sponsor Scholarship Pools */}
              <div style={cardStyle}>
                <h3 style={{ marginTop: 0, color: "var(--success)" }}>Стипендии <Hint text="Партнёры финансируют обучение и грантовые программы." /></h3>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {data.scholarshipPools.map((pool) => (
                    <div key={pool.id} style={{ padding: 12, borderRadius: 10, background: "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 8%, transparent)", border: "1px solid color-mix(in srgb, var(--success) 30%, transparent)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 14, color: "var(--success)" }}>{pool.sponsorName} ({pool.regionFocus})</div>
                        <div style={{ fontSize: 12, color: "var(--neel-muted)" }}>
                          {pool.criteriaSummary ?? (Array.isArray(pool.priorityTalentDomains) ? pool.priorityTalentDomains.join(" · ") : pool.sponsorOrg)}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--success)", marginTop: 4 }}>
                          Осталось: <b>{pool.remainingPoolUsd !== undefined ? `${pool.remainingPoolUsd} $` : `${Math.max(0, (pool.totalSeats ?? 0) - (pool.claimedSeats ?? 0))} мест`}</b> / {pool.totalPoolUsd !== undefined ? `${pool.totalPoolUsd} $` : `${pool.totalSeats ?? 0} мест`} · Выдано стипендий: <b>{pool.recipientsCount ?? pool.claimedSeats ?? 0}</b> (+{pool.perStudentGrantUsd !== undefined ? `${pool.perStudentGrantUsd} $` : `${pool.subscriptionMonthsPerSeat ?? 6} мес.`} на участника)
                        </div>
                      </div>
                      <button
                        data-testid={`claim-scholarship-${pool.id}`}
                        onClick={async () => {
                          try {
                            const r = await claimSponsorScholarship(pool.id);
                            setData(r.overview);
                            notify(`Получена стипендия партнёра «${pool.sponsorName}»: ${r.grantUsd} $.`);
                          } catch (e: any) {
                            notify(`Ошибка: ${e.message}`);
                          }
                        }}
                        style={btnSecondary}
                      >
                        Подать заявку
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: Entrance Guardian Boss + Mission Deliverable Submission */}
            {selectedMission && (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div style={{ ...cardStyle, border: "1px solid color-mix(in srgb, var(--danger) 45%, transparent)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span style={{ background: "color-mix(in srgb, color-mix(in srgb, var(--danger) 18%, var(--surface)) 20%, transparent)", color: "var(--danger)", fontWeight: 800, fontSize: 13, padding: "3px 9px", borderRadius: 99 }}>
                      ПОДСКАЗКИ ОТКЛЮЧЕНЫ · СТРАЖ ВХОДА
                    </span>
                    <span style={{ fontSize: 12, color: "var(--neel-muted)" }}>
                      Статус: <b>{selectedAttempt?.guardianDefeated ? "Страж побеждён" : "Вход закрыт"}</b>
                    </span>
                  </div>
                  <h3 style={{ margin: "8px 0 4px", color: "var(--danger)" }}>
                    {selectedMission.guardianBoss.bossName ?? selectedMission.guardianBoss.name} — {selectedMission.guardianBoss.bossTitle ?? selectedMission.guardianBoss.epithet}
                  </h3>
                  <p style={{ fontSize: 12, color: "var(--neel)", margin: "0 0 12px" }}>
                    {selectedMission.guardianBoss.loreIntro ?? selectedMission.guardianBoss.epithet} (Подсказки и мнемонические приёмы отключены.)
                  </p>

                  {guardianRun && guardianRun.questions[guardianStep] && (() => {
                    const q = guardianRun.questions[guardianStep]!;
                    return (
                      <div style={{ padding: 10, borderRadius: 10, background: "var(--surface)", border: "1px solid var(--hairline)" }}>
                        <div style={{ fontSize: 12, color: "var(--neel-muted)", marginBottom: 4 }}>Вопрос {guardianStep + 1} из {guardianRun.total}</div>
                        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8, color: "var(--neel)" }}>{q.prompt}</div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                          {q.options.map((opt, oIdx) => (
                            <button key={oIdx} type="button" disabled={guardianBusy} onClick={() => void handleGuardianAnswer(oIdx)}
                              style={{ textAlign: "left", padding: "9px 12px", borderRadius: 8, border: "1px solid var(--hairline)", background: "var(--surface)", color: "var(--neel)", cursor: "pointer", fontSize: 13 }}>
                              {opt}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {guardianFeedback && (
                    <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 14%, transparent)", fontSize: 12, color: "var(--mor)" }}>
                      {guardianFeedback}
                    </div>
                  )}

                  <div style={{ marginTop: 12, display: "flex", gap: 10, alignItems: "center" }}>
                    {!guardianRun && (
                      <button data-testid="fight-guardian-btn" disabled={guardianBusy} onClick={() => void handleFightGuardian()} style={btnPrimary}>
                        Пройти испытание
                      </button>
                    )}
                    <Hint text="Страж входа проверяет знания. Подсказок нет." />
                  </div>
                </div>

                {/* Deliverable & Oral Defense Submission */}
                <div style={cardStyle}>
                  <h3 style={{ marginTop: 0, color: "var(--genda-deep)" }}>Отправить работу <Hint text="Приложите готовый результат, заметки о процессе и устную или письменную защиту решения." /></h3>
                  <div style={{ fontSize: 12, color: "var(--neel-muted)", marginBottom: 10 }}>
                    Требования партнёра: {selectedMission.deliverableSpec}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div>
                      <label style={{ fontSize: 12, color: "var(--neel)", display: "block", marginBottom: 4 }}>Ссылка на готовую работу (GitHub, Behance или опубликованную PWA):</label>
                      <input value={artifactUri} onChange={(e) => setArtifactUri(e.target.value)} style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, color: "var(--neel)", display: "block", marginBottom: 4 }}>Описание процесса работы:</label>
                      <textarea rows={2} value={processNotes} onChange={(e) => setProcessNotes(e.target.value)} style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, color: "var(--neel)", display: "block", marginBottom: 4 }}>Устная или письменная защита архитектурного решения:</label>
                      <textarea rows={2} value={oralDefenseText} onChange={(e) => setOralDefenseText(e.target.value)} style={inputStyle} />
                    </div>
                    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--success)", cursor: "pointer" }}>
                      <input type="checkbox" checked={applyWorkToPay} onChange={(e) => setApplyWorkToPay(e.target.checked)} />
                      Получить доступ за выполненную работу <Hint text={`За работу начисляется ${selectedMission.workToPayMonths} мес. доступа.`} />
                    </label>
                    <button data-testid="submit-partner-mission-btn" onClick={handleSubmitMission} style={btnPrimary}>
                      Отправить
                    </button>
                  </div>

                  {(lastSignedBadge || selectedAttempt?.ed25519Badge) && (() => {
                    const badge = lastSignedBadge ?? selectedAttempt?.ed25519Badge;
                    const digest = String(badge?.artifactSha256 ?? badge?.badgeId ?? badge?.keyId ?? "ed25519-verified");
                    const sig = String(badge?.signatureHex ?? badge?.signature ?? "");
                    return (
                      <div data-testid="ed25519-partner-badge" style={{ marginTop: 14, padding: 12, borderRadius: 12, background: "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 12%, transparent)", border: "1px solid var(--success)", fontSize: 12 }}>
                        <div style={{ fontWeight: 800, color: "var(--success)" }}>
                          Подтверждённая отметка партнёра Ed25519 ({badge?.partnerName ?? selectedMission.partnerName})
                        </div>
                        <div style={{ color: "var(--neel)", marginTop: 4 }}>
                          Награда: {badge?.badgeLabel ?? selectedMission.rewards?.badgeTitle ?? "Отметка подтверждённого партнёра"} · SHA-256 работы: <code>{digest.slice(0, 20)}…</code>
                        </div>
                        <div style={{ color: "var(--neel-muted)", marginTop: 2, wordBreak: "break-all" }}>
                          Подпись Ed25519: <code>{sig.slice(0, 44)}…</code>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: MULTICLASS IDENTITY (5+1), VISUAL EVOLUTION & PERSONAL STUDIO ROOM */}
        {tab === "studio" && (
          <div className="resp-two-col">
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={cardStyle}>
                <h3 style={{ marginTop: 0, color: "var(--genda-deep)" }}>Специализации <Hint text="Пять творческих и технических направлений и роль наставника. Можно выбрать основное и дополнительное направление; прогресс сохраняется." /></h3>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 10 }}>
                  {data.multiclassCatalog.map((cls: any) => {
                    const isPrimary = profile.primaryClass === cls.id;
                    const isSecondary = profile.secondaryClass === cls.id;
                    const classTitle = cls.titleRu ?? cls.titleEn;
                    return (
                      <div
                        key={cls.id}
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          border: isPrimary ? "2px solid var(--genda)" : isSecondary ? "2px solid var(--mor)" : "1px solid var(--hairline)",
                          background: isPrimary ? "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 14%, transparent)" : "var(--surface-sunk)",
                        }}
                      >
                        <div style={{ fontWeight: 800, fontSize: 14 }}>
                          {cls.iconEmoji ?? cls.icon} {classTitle}
                        </div>
                        <div style={{ fontSize: 13, color: "var(--neel-muted)", marginTop: 4 }}>{cls.descriptionRu ?? cls.domains}</div>
                        <div style={{ fontSize: 13, color: "var(--genda-deep)", marginTop: 6 }}>
                          Опыт специализации: <b>{profile.classesXp?.[cls.id] ?? 0}</b>
                        </div>
                        <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                          <button
                            data-testid={`select-primary-${cls.id}`}
                            onClick={async () => {
                              const r = await updateHeroMulticlass({ primaryClass: cls.id, secondaryClass: profile.secondaryClass });
                              setData(r.overview);
                              notify(`Основная специализация изменена: «${classTitle}».`);
                            }}
                            style={{ ...btnSecondary, padding: "4px 8px", fontSize: 11 }}
                          >
                            {isPrimary ? "Основная" : "Сделать основной"}
                          </button>
                          <button
                            onClick={async () => {
                              const r = await updateHeroMulticlass({ primaryClass: profile.primaryClass, secondaryClass: cls.id });
                              setData(r.overview);
                              notify(`Дополнительная специализация: «${classTitle}».`);
                            }}
                            style={{ ...btnSecondary, padding: "4px 8px", fontSize: 13, color: "var(--neel)" }}
                          >
                            {isSecondary ? "Дополнительная" : "+ Дополнительная"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 5 RPG Characteristics */}
                <div style={{ marginTop: 16, padding: 12, borderRadius: 12, background: "var(--surface)", border: "1px solid var(--hairline)" }}>
                  <div style={{ fontWeight: 800, fontSize: 13, color: "var(--mor)", marginBottom: 8 }}>
                    5 характеристик персонажа (зависят от проектов, качества работ, разборов и сроков)
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(110px, 100%), 1fr))", gap: 8, textAlign: "center", fontSize: 12 }}>
                    <div>Интеллект<br /><b>{profile.heroStats?.intellect ?? profile.heroStats?.architecture ?? 0}</b></div>
                    <div>Мастерство<br /><b>{profile.heroStats?.mastery ?? profile.heroStats?.aesthetics ?? 0}</b></div>
                    <div>Обаяние<br /><b>{profile.heroStats?.charisma ?? profile.heroStats?.storytelling ?? 0}</b></div>
                    <div>Стойкость<br /><b>{profile.heroStats?.resilience ?? profile.heroStats?.soundcraft ?? 0}</b></div>
                    <div>Репутация<br /><b>{profile.heroStats?.reputation ?? profile.heroStats?.leadership ?? 0}</b></div>
                  </div>
                </div>

                {/* Visual Evolution Ladder (Strictly Project-Gated, Never Raw XP) */}
                <div style={{ marginTop: 14, padding: 12, borderRadius: 12, background: "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 8%, transparent)", border: "1px solid color-mix(in srgb, var(--genda) 35%, transparent)" }}>
                  <div style={{ fontWeight: 800, fontSize: 13, color: "var(--genda-deep)", marginBottom: 6 }}>
                    Развитие аватара (уровни 1–5 открываются за завершённые проекты)
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {data.visualEvolutionTiers.map((tier: any) => {
                      const minProjects = tier.minRealProjects ?? tier.minCompletedProjects ?? 0;
                      const unlocked = profile.completedRealProjectsCount >= minProjects;
                      return (
                        <div key={tier.rank} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, padding: "6px 10px", borderRadius: 8, background: unlocked ? "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 16%, transparent)" : "var(--surface-sunk)", color: unlocked ? "var(--success)" : "var(--neel-muted)" }}>
                          <span>{unlocked ? "" : ""} <b>{tier.titleRu ?? tier.title}</b> ({tier.outfitUnlock ?? tier.silhouetteDesc})</span>
                          <span>Проектов: от {minProjects}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Personal Studio Room & 1-Click Portfolio Export */}
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={cardStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <h3 style={{ margin: 0, color: "var(--genda-deep)" }}>Студия</h3>
                  <p className="muted" style={{ margin: 0 }}>Личное пространство для интерактивного портфолио.</p>
                  <button
                    data-testid="export-portfolio-btn"
                    onClick={async () => {
                      const exp = await exportStudioRoomPortfolio();
                      setExportedPortfolio(exp);
                      notify("Портфолио подготовлено для GitHub, Behance и карточки для публикации.");
                    }}
                    style={btnPrimary}
                  >
                    Экспортировать
                  </button>
                </div>
                <Hint text="Разместите здесь приложения, саундтреки и дизайн-системы. Портфолио можно экспортировать в GitHub или Behance." />

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 10, marginTop: 10 }}>
                  {profile.studioExhibits.map((ex: any) => (
                    <div key={ex.id} style={{ padding: 12, borderRadius: 12, background: "var(--surface)", border: "1px solid color-mix(in srgb, var(--mor) 35%, transparent)" }}>
                      <div style={{ fontSize: 13, color: "var(--mor)", fontWeight: 800, textTransform: "uppercase" }}>
                        Раздел: {localizeExhibitSlot(ex.slot)} · {localizeExhibitKind(ex.kind ?? ex.projectType)}
                      </div>
                      <div style={{ fontWeight: 800, fontSize: 14, marginTop: 4, color: "var(--neel)" }}>{ex.title}</div>
                      <div style={{ fontSize: 12, color: "var(--neel)", marginTop: 4 }}>{ex.previewSubtitle ?? ex.artifactUri}</div>
                      {(ex.verifiedByPartner || ex.verifiedSignature) && (
                        <div style={{ fontSize: 13, color: "var(--success)", marginTop: 6 }}>
                          Проверено партнёром: <b>{ex.verifiedByPartner ?? ex.verifiedSignature}</b>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Place New Exhibit Form */}
                <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--hairline)" }}>
                  <div style={{ fontWeight: 800, fontSize: 13, color: "var(--genda-deep)", marginBottom: 8 }}>
                    Добавить работу в студию
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 8, marginBottom: 8 }}>
                    <select value={exhibitSlot} onChange={(e) => setExhibitSlot(e.target.value as any)} style={inputStyle}>
                      <option value="hologram_desk">Голографический стол (код / PWA)</option>
                      <option value="wall_frame">Настенная рамка (интерфейс / арт)</option>
                      <option value="audio_pedestal">Аудиоподиум (саундтрек)</option>
                      <option value="trophy_shelf">Полка для наград (кейс / отметка)</option>
                    </select>
                    <select value={exhibitKind} onChange={(e) => setExhibitKind(e.target.value as any)} style={inputStyle}>
                      <option value="code_app">Рабочее приложение</option>
                      <option value="visual_design">Дизайн-система</option>
                      <option value="audio_soundtrack">Саундтрек и звуковые эффекты</option>
                      <option value="narrative_world">Мир и сценарий</option>
                      <option value="product_case">Кейс продукта</option>
                    </select>
                  </div>
                  <div style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                    <input value={exhibitTitle} onChange={(e) => setExhibitTitle(e.target.value)} placeholder="Название работы" style={{ ...inputStyle, flex: "1 1 180px" }} />
                    <input value={exhibitUri} onChange={(e) => setExhibitUri(e.target.value)} placeholder="Ссылка на работу" style={{ ...inputStyle, flex: "1 1 180px" }} />
                  </div>
                  <button
                    data-testid="place-exhibit-btn"
                    onClick={async () => {
                      const r = await placeStudioRoomExhibit({
                        slot: exhibitSlot,
                        title: exhibitTitle,
                        kind: exhibitKind,
                        artifactUri: exhibitUri,
                        previewSubtitle: "Интерактивная работа в личной студии",
                        verifiedByPartner: "Проверка студии",
                      });
                      setData(r.overview);
                      notify(`Работа «${r.exhibit.title}» добавлена в студию.`);
                    }}
                    style={btnSecondary}
                  >
                    Добавить работу в студию
                  </button>
                </div>

                {exportedPortfolio && (
                  <div data-testid="exported-portfolio-box" style={{ marginTop: 14, padding: 12, borderRadius: 10, background: "var(--surface)", border: "1px solid var(--mor)", fontSize: 12 }}>
                    <div style={{ fontWeight: 800, color: "var(--mor)" }}>Карточка для публикации: {exportedPortfolio.shareCardUrl ?? exportedPortfolio.exportTargets?.standaloneShareCardUrl}</div>
                    <pre style={{ marginTop: 6, whiteSpace: "pre-wrap", color: "var(--neel)", maxHeight: 150, overflowY: "auto", fontSize: 11 }}>
                      {exportedPortfolio.githubReadmeMarkdown ?? exportedPortfolio.exportTargets?.githubReadmeMarkdown}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: SENIORITY KNOWLEDGE RELAY (1→2→3→4→5) & PEER REVIEW */}
        {tab === "relay" && (
          <div className="resp-two-col">
            <div style={cardStyle}>
              <h3 style={{ marginTop: 0, color: "var(--genda-deep)" }}>
                Эстафета знаний <Hint text="Получите знания, изучите их, примените на практике, передайте младшему участнику и проверьте его работу. Тема считается закрытой после передачи знаний." />
              </h3>

              <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 12 }}>
                {data.relays.map((rel: any) => (
                  <div key={rel.id} style={{ padding: 14, borderRadius: 12, background: "var(--surface-sunk)", border: "1px solid color-mix(in srgb, var(--genda) 35%, transparent)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontWeight: 800, fontSize: 15, color: "var(--genda-deep)" }}>{rel.topicTitle}</span>
                      <span style={{ fontSize: 13, padding: "3px 9px", borderRadius: 99, background: rel.dualBonusAwarded ? "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 20%, transparent)" : "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 20%, transparent)", color: rel.dualBonusAwarded ? "var(--success)" : "var(--genda-deep)", fontWeight: 800 }}>
                        Этап {rel.stageOrder}/5: {localizeRelayStage(rel.stage)}
                      </span>
                    </div>

                    {/* 5-Stage Progress Bar */}
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(110px, 100%), 1fr))", gap: 6, marginTop: 10, fontSize: 13, textAlign: "center" }}>
                      {[
                        { n: 1, label: "1. Получено" },
                        { n: 2, label: "2. Изучено" },
                        { n: 3, label: "3. Применено" },
                        { n: 4, label: "4. Передано" },
                        { n: 5, label: "5. Проверено" },
                      ].map((st) => (
                        <div
                          key={st.n}
                          style={{
                            padding: "5px 4px",
                            borderRadius: 6,
                            background: rel.stageOrder >= st.n ? "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 25%, transparent)" : "var(--surface)",
                            border: rel.stageOrder >= st.n ? "1px solid var(--success)" : "1px solid var(--hairline)",
                            color: rel.stageOrder >= st.n ? "var(--success)" : "var(--neel-muted)",
                            fontWeight: 700,
                          }}
                        >
                          {st.label}
                        </div>
                      ))}
                    </div>

                    <div style={{ fontSize: 12, color: "var(--neel)", marginTop: 10 }}>
                      <div><b>Подсказка наставника ({rel.seniorName}):</b> {rel.explanationTip}</div>
                      <div style={{ marginTop: 4 }}><b>Задание младшему участнику ({rel.juniorName}):</b> {rel.miniTaskPrompt}</div>
                    </div>

                    {!rel.dualBonusAwarded && (
                      <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--hairline)", display: "flex", flexDirection: "column", gap: 8 }}>
                        <input
                          value={relayJuniorSolution}
                          onChange={(e) => setRelayJuniorSolution(e.target.value)}
                          placeholder="Решение младшего участника"
                          style={inputStyle}
                        />
                        <input
                          value={relayVerifyNote}
                          onChange={(e) => setRelayVerifyNote(e.target.value)}
                          placeholder="Комментарий наставника"
                          style={inputStyle}
                        />
                        <button
                          data-testid={`verify-relay-${rel.id}`}
                          onClick={async () => {
                            try {
                              const r = await verifyKnowledgeRelayJunior(rel.id, {
                                juniorSolution: relayJuniorSolution,
                                seniorReviewNote: relayVerifyNote,
                              });
                              setData(r.overview);
                              setLastDualBonus(r.dualBonus);
                              notify("Пятый этап завершён: работа младшего участника проверена. Оба участника получили бонус за эстафету.");
                            } catch (e: any) {
                              notify(`Ошибка: ${e.message}`);
                            }
                          }}
                          style={btnPrimary}
                        >
                          Завершить пятый этап и начислить бонус обоим участникам
                        </button>
                      </div>
                    )}

                    {(rel.bonusSummary || lastDualBonus) && (
                      <div data-testid="relay-dual-bonus-banner" style={{ marginTop: 10, padding: 10, borderRadius: 8, background: "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 14%, transparent)", border: "1px solid var(--success)", fontSize: 12, color: "var(--success)" }}>
                        <b>Бонус за эстафету:</b> наставнику +{rel.bonusSummary?.seniorMentorXp ?? rel.bonusSummary?.seniorMentorXpDelta ?? lastDualBonus?.seniorMentorXp ?? lastDualBonus?.seniorMentorXpDelta ?? 120} опыта наставника и +{rel.bonusSummary?.seniorReputation ?? rel.bonusSummary?.seniorReputationDelta ?? lastDualBonus?.seniorReputation ?? lastDualBonus?.seniorReputationDelta ?? 45} репутации · младшему участнику +{rel.bonusSummary?.juniorMasteryXp ?? rel.bonusSummary?.juniorReputationDelta ?? lastDualBonus?.juniorMasteryXp ?? lastDualBonus?.juniorReputationDelta ?? 30} опыта мастерства.
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div style={cardStyle}>
              <h3 style={{ marginTop: 0, color: "var(--mor)" }}>Разбор работы <Hint text="Оцените работу участника по заданным критериям и оставьте отзыв." /></h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
                <input value={prAuthorName} onChange={(e) => setPrAuthorName(e.target.value)} placeholder="Автор работы" style={inputStyle} />
                <input value={prArtifactTitle} onChange={(e) => setPrArtifactTitle(e.target.value)} placeholder="Название работы" style={inputStyle} />
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(120px, 100%), 1fr))", gap: 8 }}>
                  <input type="number" min={1} max={5} value={prClarity} onChange={(e) => setPrClarity(Number(e.target.value))} style={inputStyle} title="Ясность" />
                  <input type="number" min={1} max={5} value={prCorrectness} onChange={(e) => setPrCorrectness(Number(e.target.value))} style={inputStyle} title="Корректность" />
                  <input type="number" min={1} max={5} value={prCreativity} onChange={(e) => setPrCreativity(Number(e.target.value))} style={inputStyle} title="Оригинальность" />
                </div>
                <input value={prStrengths} onChange={(e) => setPrStrengths(e.target.value)} placeholder="Сильные стороны" style={inputStyle} />
                <input value={prImprove} onChange={(e) => setPrImprove(e.target.value)} placeholder="Что можно улучшить" style={inputStyle} />
                <button
                  data-testid="submit-peer-review-btn"
                  onClick={async () => {
                    const r = await submitStructuredPeerReview({
                      authorName: prAuthorName,
                      artifactTitle: prArtifactTitle,
                      rubricClarity: prClarity,
                      rubricCorrectness: prCorrectness,
                      rubricCreativity: prCreativity,
                      strengthsNote: prStrengths,
                      improvementSuggestion: prImprove,
                    });
                    setData(r.overview);
                    notify("Разбор опубликован! Начислены репутация и опыт наставника.");
                  }}
                  style={btnSecondary}
                >
                  Опубликовать разбор
                </button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {data.peerReviews.map((pr: any) => (
                  <div key={pr.id} style={{ padding: 10, borderRadius: 8, background: "var(--surface)", border: "1px solid var(--hairline)", fontSize: 12 }}>
                    <div style={{ fontWeight: 800, color: "var(--neel)" }}>{pr.projectTitle || pr.artifactTitle} · {pr.authorName}</div>
                    <div style={{ color: "var(--neel-muted)", marginTop: 4 }}>{pr.feedbackText || pr.strengthsNote}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: GUILDS, SQUADS & OVERNIGHT DIGEST */}
        {tab === "guilds" && (
          <div className="resp-two-col">
            <div style={cardStyle}>
              <h3 style={{ marginTop: 0, color: "var(--genda-deep)" }}>Гильдии <Hint text="Региональные и тематические сообщества, включая безопасное сообщество женщин в технологиях." /></h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {data.guilds.map((g: any) => (
                  <div key={g.id} style={{ padding: 12, borderRadius: 10, background: "var(--surface-sunk)", border: "1px solid var(--hairline)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <div>
                      <div style={{ fontWeight: 800, color: "var(--neel)", fontSize: 14 }}>{g.name}</div>
                      <div style={{ fontSize: 12, color: "var(--neel-muted)" }}>{g.region} · Участников: {g.memberCount} {g.safeWomenInTech ? "· Безопасное сообщество женщин в технологиях" : ""}</div>
                    </div>
                    <button
                      data-testid={`join-guild-${g.id}`}
                      onClick={async () => {
                        const r = await joinRegionalGuild(g.id);
                        setData(r.overview);
                        notify(`Вы вступили в гильдию «${g.name}».`);
                      }}
                      style={btnSecondary}
                    >
                      Вступить
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div style={cardStyle}>
              <h3 style={{ marginTop: 0, color: "var(--mor)" }}>Команды <Hint text="Междисциплинарные команды из 3–6 человек и утренняя сводка о проделанной за ночь работе." /></h3>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                <button
                  data-testid="matchmake-squad-btn"
                  onClick={async () => {
                    const r = await matchmakeCrossDisciplinarySquad({
                      preferredClass: profile.primaryClass as HeroMulticlassId,
                      timezoneCity: contribCity,
                    });
                    setData(r.overview);
                    notify(`Сформирована команда «${r.squad.name}».`);
                  }}
                  style={btnPrimary}
                >
                  Подобрать команду
                </button>
                <button
                  data-testid="load-overnight-digest-btn"
                  onClick={() => handleLoadOvernightDigest(selectedSquadId)}
                  style={btnSecondary}
                >
                  Сводка ИИ о работе за ночь
                </button>
              </div>
              <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                <input value={contribCity} onChange={(e) => setContribCity(e.target.value)} placeholder="Часовой пояс или город" style={{ ...inputStyle, flex: "1 1 160px" }} />
                <input value={contribSummary} onChange={(e) => setContribSummary(e.target.value)} placeholder="Ваш вклад в общий проект" style={{ ...inputStyle, flex: "2 1 220px" }} />
                <button
                  data-testid="log-squad-contrib-btn"
                  onClick={async () => {
                    const r = await logSquadContribution(selectedSquadId, {
                      timezoneCity: contribCity,
                      actionSummary: contribSummary,
                      artifactDeltaUri: "https://github.com/example/squad-delta",
                    });
                    setData(r.overview);
                    notify("Вклад записан и подтверждён криптографическим хешем.");
                  }}
                  style={btnSecondary}
                >
                  Записать вклад
                </button>
              </div>
              {overnightDigest && (
                <div data-testid="overnight-digest-box" style={{ padding: 12, borderRadius: 10, background: "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 12%, transparent)", border: "1px solid var(--success)", fontSize: 12, color: "var(--success)", marginBottom: 12 }}>
                  <div style={{ fontWeight: 800 }}>{overnightDigest.aiMorningSummaryRu || overnightDigest.headline || overnightDigest.aiMorningSummaryEn}</div>
                </div>
              )}
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
                <input value={jamProjectTitle} onChange={(e) => setJamProjectTitle(e.target.value)} placeholder="Название проекта для сезонного джема" style={{ ...inputStyle, flex: "1 1 200px" }} />
                <button
                  data-testid="submit-jam-btn"
                  onClick={async () => {
                    const jamId = data.jams[0]?.id ?? "jam-afrofuturism-48h";
                    const r = await submitSeasonalJamEntry(jamId, {
                      squadId: selectedSquadId,
                      squadName: data.squads[0]?.name ?? "Команда «Аврора»",
                      projectTitle: jamProjectTitle,
                      artifactUri: "https://example.com/jam-entry",
                      classesUsed: ["code_mage", "visual_architect", "sound_alchemist"],
                    });
                    setData(r.overview);
                    notify("Заявка отправлена на сезонный фестиваль-джем.");
                  }}
                  style={btnSecondary}
                >
                  Отправить на джем
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: FREELANCE ESCROW & EMPLOYER HIRING */}
        {tab === "economy" && (
          <div className="resp-two-col">
            <div style={cardStyle}>
              <h3 style={{ marginTop: 0, color: "var(--genda-deep)" }}>Заказы <Hint text="Небольшие заказы с безопасной сделкой и проверкой наставником." /></h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
                <input value={flTitle} onChange={(e) => setFlTitle(e.target.value)} placeholder="Название заказа" style={inputStyle} />
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(160px, 100%), 1fr))", gap: 8 }}>
                  <input value={flClientOrg} onChange={(e) => setFlClientOrg(e.target.value)} placeholder="Заказчик" style={inputStyle} />
                  <input type="number" value={flBudget} onChange={(e) => setFlBudget(Number(e.target.value))} placeholder="Бюджет, $" style={inputStyle} />
                </div>
                <button
                  data-testid="create-escrow-order-btn"
                  onClick={async () => {
                    const r = await createFreelanceEscrowOrder({
                      title: flTitle,
                      clientName: "Партнёр",
                      clientOrg: flClientOrg,
                      budgetUsd: flBudget,
                      platformFeePct: 10,
                      workToPayApplied: true,
                    });
                    setData(r.overview);
                    notify(`Заказ «${r.order.title}» создан.`);
                  }}
                  style={btnPrimary}
                >
                  Создать безопасную сделку (комиссия 10%)
                </button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {data.freelanceOrders.map((ord: any) => (
                  <div key={ord.id} style={{ padding: 12, borderRadius: 10, background: "var(--surface-sunk)", border: "1px solid var(--hairline)", fontSize: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, color: "var(--neel)" }}>
                      <span>{ord.title} ({ord.clientOrg})</span>
                      <span style={{ color: "var(--success)" }}>{ord.budgetUsd} $ (к выплате: {ord.netPayoutUsd} $) · {localizeStatus(ord.escrowStatus)}</span>
                    </div>
                    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                      <button
                        onClick={async () => {
                          const r = await fundFreelanceEscrowOrder(ord.id);
                          setData(r.overview);
                          notify("Средства внесены на защищённый счёт.");
                        }}
                        style={btnSecondary}
                      >
                        1. Внести средства
                      </button>
                      <button
                        onClick={async () => {
                          const r = await deliverFreelanceEscrowOrder(ord.id, {
                            deliverableUri: "https://github.com/example/escrow-delivery",
                            deliveryNotes: "Работа проверена наставником, все критерии выполнены.",
                          });
                          setData(r.overview);
                          notify("Работа отправлена на проверку.");
                        }}
                        style={btnSecondary}
                      >
                        2. Отправить работу
                      </button>
                      <button
                        data-testid={`release-escrow-${ord.id}`}
                        onClick={async () => {
                          const r = await releaseFreelanceEscrowOrder(ord.id);
                          setData(r.overview);
                          notify("Оплата перечислена с защищённого счёта.");
                        }}
                        style={btnPrimary}
                      >
                        3. Перечислить оплату
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div style={cardStyle}>
              <h3 style={{ marginTop: 0, color: "var(--success)" }}>Работодатели <Hint text="Витрина талантов и статистика карьерных результатов." /></h3>
              {impact && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 8, marginBottom: 14, fontSize: 12 }}>
                  <div style={{ padding: 10, borderRadius: 8, background: "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 10%, transparent)", border: "1px solid color-mix(in srgb, var(--success) 30%, transparent)" }}>
                    Предложение работы или первый заказ: <b>{impact.jobOrFirstPaidOrderPct}%</b>
                  </div>
                  <div style={{ padding: 10, borderRadius: 8, background: "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 10%, transparent)", border: "1px solid color-mix(in srgb, var(--mor) 30%, transparent)" }}>
                    Рост дохода за 6–12 мес.: <b>+{impact.incomeGrowth6To12mPct}%</b>
                  </div>
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <input value={hireOrg} onChange={(e) => setHireOrg(e.target.value)} placeholder="Компания" style={inputStyle} />
                <input value={hireRole} onChange={(e) => setHireRole(e.target.value)} placeholder="Предлагаемая роль" style={inputStyle} />
                <input type="number" value={hireStipend} onChange={(e) => setHireStipend(Number(e.target.value))} placeholder="Стипендия или зарплата, $ в месяц" style={inputStyle} />
                <button
                  data-testid="send-hire-request-btn"
                  onClick={async () => {
                    const r = await createEmployerHireRequest({
                      employerName: "Партнёр по найму",
                      employerOrg: hireOrg,
                      candidateUserId: profile.userId,
                      roleOffered: hireRole,
                      offerType: "paid_internship",
                      stipendUsdMonthly: hireStipend,
                      message: "Приглашаем на оплачиваемую стажировку по результатам подтверждённых проектов!",
                    });
                    setData(r.overview);
                    notify(`Предложение о работе отправлено от «${r.hireRequest.employerOrg}».`);
                  }}
                  style={btnPrimary}
                >
                  Отправить предложение о стажировке
                </button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
                {data.hireRequests.map((hr: any) => (
                  <div key={hr.id} style={{ padding: 10, borderRadius: 8, background: "var(--surface)", border: "1px solid var(--hairline)", fontSize: 12 }}>
                    <b>{hr.employerOrg}</b> → {hr.candidateName}: {hr.roleOffered} ({localizeStatus(hr.status)})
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
