import { useEffect, useState } from "react";
import { Hint } from "./Hint";
import { Icon } from "./icons";
import { errorText } from "./api";
import {
  activateConnectivityShield,
  buyMarketMnemonic,
  campfireSleepAlchemy,
  checkInKindStreak,
  checkMnemonicContext,
  completeCommuteQuest,
  contributeSeason,
  craftAlchemySpell,
  earnAlchemyReputation,
  equipAlchemySpell,
  answerQuiz,
  finishQuiz,
  startQuiz,
  type QuizRun,
  getAlchemyState,
  getDualPets,
  getSeasonHub,
  myCollection,
  verifyCardById,
  publishMarketMnemonic,
  rechargeAlchemySpell,
  recordMarketMnemonicOutcome,
  seedMistakeBoss,
  upgradeAlchemySlots,
  type AlchemyStateResponse,
  type DualPetsSnapshot,
  type MnemonicSchoolId,
  type SeasonHubResponse,
  type VerifiableCardResponse,
} from "./api";

type ActiveTab = "alchemy" | "dual-pets" | "crypto-season";

const RARITY_RANK: Record<string, number> = { common: 0, uncommon: 1, rare: 2, epic: 3 };
const LANGUAGE_LABEL: Record<string, string> = { ru: "русский", en: "английский" };
const MASTERY_PET_STAGE_LABELS: Record<DualPetsSnapshot["masteryPet"]["stage"], string> = {
  egg: "яйцо",
  baby: "малыш",
  adult: "взрослый",
  legendary: "легендарный",
};
const MISTAKE_PET_STAGE_LABELS: Record<DualPetsSnapshot["mistakePet"]["stage"], string> = {
  dormant: "спит",
  spark: "искра",
  imp: "бесёнок",
  gremlin: "гремлин",
  gatekeeper_boss: "босс-страж",
};
/** The student's strongest card (rarity, then level), verified by the server. Null when they own none. */
async function bestCardPassport(): Promise<VerifiableCardResponse | null> {
  const { cards } = await myCollection();
  const best = [...cards].sort((a, b) =>
    (RARITY_RANK[b.rarity] ?? 0) - (RARITY_RANK[a.rarity] ?? 0) || (b.activationLevel ?? 1) - (a.activationLevel ?? 1))[0];
  return best ? verifyCardById(best.id) : null;
}

export function AlchemyPetsPage(_props?: { token?: string | null }) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("alchemy");
  // mistake boss: a server-graded session, one question at a time
  const [bossRun, setBossRun] = useState<QuizRun | null>(null);
  const [bossStep, setBossStep] = useState(0);
  const [bossNote, setBossNote] = useState<string | null>(null);
  const [bossBusy, setBossBusy] = useState(false);
  const [alchemy, setAlchemy] = useState<AlchemyStateResponse | null>(null);
  const [dualPets, setDualPets] = useState<DualPetsSnapshot | null>(null);
  const [seasonHub, setSeasonHub] = useState<SeasonHubResponse | null>(null);
  const [verifiedCard, setVerifiedCard] = useState<VerifiableCardResponse | null>(null);
  const [statusBanner, setStatusBanner] = useState<string>("");
  const [errorBanner, setErrorBanner] = useState<string>("");

  // Tab 1: Craft Mnemonic form state
  const [selectedSchool, setSelectedSchool] = useState<MnemonicSchoolId>("loci");
  const [craftUnitId, setCraftUnitId] = useState<string>("les-3");
  const [craftUnitTitle, setCraftUnitTitle] = useState<string>("Линейные уравнения и перенос слагаемых");
  const [craftTitle, setCraftTitle] = useState<string>("Мост равенства и правила знаков");
  const [craftText, setCraftText] = useState<string>(
    "Знак «=» — это мост равновесия: при переносе через него слагаемое меняет знак на противоположный.",
  );
  const [contextCheckResult, setContextCheckResult] = useState<{
    allowed: boolean;
    contextKind: string;
    mottoRu: string;
    reasonRu: string;
  } | null>(null);

  // Tab 2: Skill Graph Test-Out state
  const [testOutNodeId, setTestOutNodeId] = useState<string>("star-linear-eq");
  const [testOutResult, setTestOutResult] = useState<{
    passed: boolean;
    scorePct: number;
    targetTitle: string;
    prereqCount: number;
    xpAwarded: number;
    messageRu: string;
  } | null>(null);

  const loadAll = async () => {
    try {
      const [a, dp, sh, vc] = await Promise.all([
        getAlchemyState(),
        getDualPets(),
        getSeasonHub(),
        bestCardPassport(),
      ]);
      setAlchemy(a);
      setDualPets(dp);
      setSeasonHub(sh);
      setVerifiedCard(vc);
    } catch (e) {
      setErrorBanner(errorText(e));
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleCraft = async () => {
    setErrorBanner("");
    setStatusBanner("");
    try {
      const res = await craftAlchemySpell({
        unitId: craftUnitId,
        unitTitle: craftUnitTitle,
        courseId: "course-math-5",
        school: selectedSchool,
        language: "ru",
        title: craftTitle,
        mnemonicText: craftText,
        equipImmediately: true,
      });
      setAlchemy(res.state);
      setStatusBanner(`Создана и экипирована мнемоника «${res.spell.title}».`);
    } catch (e) {
      setErrorBanner(errorText(e));
    }
  };

  const handleToggleEquip = async (spellId: string, nextEquip: boolean) => {
    setErrorBanner("");
    try {
      const res = await equipAlchemySpell(spellId, nextEquip);
      setAlchemy(res.state);
      setStatusBanner(nextEquip ? "Мнемоника добавлена в активную ячейку памяти." : "Мнемоника удалена из ячейки памяти.");
    } catch (e) {
      setErrorBanner(errorText(e));
    }
  };

  const handleRecharge = async (spellId: string) => {
    setErrorBanner("");
    try {
      const res = await rechargeAlchemySpell(spellId, "Вспоминание без подсказки");
      setAlchemy(res.state);
      setStatusBanner(`Память укреплена! Устойчивость выросла до ${res.stabilityDays} дн.`);
    } catch (e) {
      setErrorBanner(errorText(e));
    }
  };

  const handleCampfireSleep = async () => {
    setErrorBanner("");
    try {
      const res = await campfireSleepAlchemy();
      setAlchemy(res.state);
      setStatusBanner(res.messageRu);
    } catch (e) {
      setErrorBanner(errorText(e));
    }
  };

  const handleUpgradeSlots = async () => {
    setErrorBanner("");
    try {
      const res = await upgradeAlchemySlots();
      setAlchemy(res.state);
      setStatusBanner(`Активных ячеек памяти стало больше: ${res.previousSlots} → ${res.newSlots}.`);
    } catch (e) {
      setErrorBanner(errorText(e));
    }
  };

  const handleEarnReputation = async (source: "peer_review" | "knowledge_relay" | "squad_help") => {
    setErrorBanner("");
    try {
      const res = await earnAlchemyReputation(source);
      setAlchemy(res.state);
      setStatusBanner(`За помощь другим участникам начислено +${res.addedReputation} репутации наставника.`);
    } catch (e) {
      setErrorBanner(errorText(e));
    }
  };

  const handlePublishSpell = async (spellId: string) => {
    setErrorBanner("");
    try {
      const res = await publishMarketMnemonic({
        spellId,
        priceReputation: 12,
      });
      setAlchemy(res.state);
      setStatusBanner(`Мнемоника «${res.listing.title}» опубликована в региональном магазине.`);
    } catch (e) {
      setErrorBanner(errorText(e));
    }
  };

  const handleBuyListing = async (listingId: string) => {
    setErrorBanner("");
    try {
      const res = await buyMarketMnemonic(listingId);
      setAlchemy(res.state);
      setStatusBanner(
        `Куплена мнемоника «${res.listing.title}». Автор получил +${res.royaltyPaidToAuthor} репутации.`,
      );
    } catch (e) {
      setErrorBanner(errorText(e));
    }
  };

  const handleRecordLift = async (listingId: string) => {
    setErrorBanner("");
    try {
      const res = await recordMarketMnemonicOutcome(listingId, {
        baselineRecallPct: 54,
        postMnemonicRecallPct: 86,
        recalledCorrectly: true,
      });
      setAlchemy(res.state);
      setStatusBanner(
        `Зафиксировано улучшение запоминания на ${res.measuredLiftPct}%. Автор получил +${res.royaltyAwarded} репутации.`,
      );
    } catch (e) {
      setErrorBanner(errorText(e));
    }
  };

  const handleCheckContext = async (ctx: string) => {
    try {
      const res = await checkMnemonicContext(ctx);
      setContextCheckResult(res);
    } catch (e) {
      setErrorBanner(errorText(e));
    }
  };

  const handleSeedMistakeBoss = async () => {
    setErrorBanner("");
    try {
      const snap = await seedMistakeBoss(5, "course-math-5");
      setDualPets(snap);
      setStatusBanner(
        "5 unresolved mistakes have piled up: the Mistake Pet mutated into an Interceptor Boss and blocked expeditions!",
      );
    } catch (e) {
      setErrorBanner(errorText(e));
    }
  };

  const handleFightMistakeBoss = async () => {
    setErrorBanner("");
    setBossNote(null);
    try {
      setBossRun(await startQuiz("mistake_boss", "mistakes"));
      setBossStep(0);
    } catch (e) {
      const m = (e as Error).message;
      if (m === "NO_MISTAKES") setStatusBanner("Нет ошибок для повторения — биться с боссом не нужно. Отлично!");
      else setErrorBanner(m);
    }
  };

  const handleBossAnswer = async (idx: number) => {
    const q = bossRun?.questions[bossStep];
    if (!bossRun || !q || bossBusy) return;
    setBossBusy(true);
    try {
      const out = await answerQuiz(bossRun, q.id, idx);
      setBossNote(out.correct ? "Верно — ошибка исправлена." : `Пока нет. Правильный ответ: «${q.options[out.correctIndex] ?? ""}».${out.explanation ? ` ${out.explanation}` : ""}`);
      if (out.answered < out.total) {
        setBossStep(bossStep + 1);
        return;
      }
      const res = await finishQuiz<{ dualPets: DualPetsSnapshot; messageRu: string; victory: boolean }>(bossRun);
      setBossRun(null);
      setDualPets(res.dualPets);
      setStatusBanner(res.messageRu);
    } catch (e) {
      setErrorBanner(errorText(e));
    } finally {
      setBossBusy(false);
    }
  };

  // The test-out is a real, server-graded quiz on the constellation map.
  const handleSkillTestOut = () => {
    window.location.hash = `#/constellation?node=${encodeURIComponent(testOutNodeId)}`;
  };

  const selectedSchoolObj = alchemy?.schools.find((s) => s.id === selectedSchool) ?? alchemy?.schools[0];

  return (
    <div className="alchemy-pets-page" style={{ width: "100%", margin: "0 auto", padding: "8px 0" }}>
      <header
        style={{
          padding: "20px 24px",
          borderRadius: "16px",
          background: "linear-gradient(135deg, var(--surface) 0%, var(--surface) 55%, color-mix(in srgb, var(--neel) 18%, var(--surface)) 100%)",
          color: "var(--neel)",
          marginBottom: "18px",
          border: "1px solid color-mix(in srgb, var(--neel) 35%, transparent)",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "12px", alignItems: "center" }}>
          <div>
            <span
              style={{
                display: "inline-block",
                padding: "3px 10px",
                borderRadius: "999px",
                background: "color-mix(in srgb, color-mix(in srgb, var(--neel) 18%, var(--surface)) 28%, transparent)",
                color: "var(--neel)",
                fontSize: "12px",
                fontWeight: 700,
                marginBottom: "6px",
              }}
            >
              Алхимия
            </span>
            <h1 style={{ margin: "0 0 6px 0", fontSize: "24px" }}>
              Алхимия <Hint text={alchemy?.bossMottoRu ?? "Приём запоминания помогает вспомнить правило. Понять его и применить в задании можете только вы. Здесь также есть питомцы и работа над ошибками."} />
            </h1>
          </div>

          {alchemy && (
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <div
                style={{
                  padding: "8px 14px",
                  borderRadius: "10px",
                  background: "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 16%, transparent)",
                  border: "1px solid color-mix(in srgb, var(--genda) 40%, transparent)",
                }}
              >
                <div style={{ fontSize: "11px", color: "var(--genda-deep)" }}>Монеты</div>
                <div style={{ fontSize: "18px", fontWeight: 800, color: "var(--genda-deep)" }}>{alchemy.wallet.coins}</div>
              </div>
              <div
                style={{
                  padding: "8px 14px",
                  borderRadius: "10px",
                  background: "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 16%, transparent)",
                  border: "1px solid color-mix(in srgb, var(--success) 40%, transparent)",
                }}
              >
                <div style={{ fontSize: "11px", color: "var(--success)" }}>Репутация</div>
                <div style={{ fontSize: "18px", fontWeight: 800, color: "var(--success)" }}>{alchemy.wallet.reputation}</div>
              </div>
              <div
                style={{
                  padding: "8px 14px",
                  borderRadius: "10px",
                  background: "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 16%, transparent)",
                  border: "1px solid color-mix(in srgb, var(--mor) 40%, transparent)",
                }}
              >
                <div style={{ fontSize: "11px", color: "var(--mor)" }}>Мана и звание</div>
                <div style={{ fontSize: "14px", fontWeight: 700, color: "var(--mor)" }}>
                  {alchemy.wallet.manaCurrent}/{alchemy.wallet.manaMax} маны · {alchemy.wallet.shopkeeperTitleRu}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Navigation Tabs */}
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "16px" }}>
          <button
            type="button"
            data-testid="tab-alchemy-mnemonics"
            onClick={() => setActiveTab("alchemy")}
            style={{
              padding: "9px 16px",
              borderRadius: "10px",
              border: "none",
              cursor: "pointer",
              fontWeight: 700,
              background: activeTab === "alchemy" ? "color-mix(in srgb, var(--neel) 18%, var(--surface))" : "var(--surface)",
              color: "var(--neel)",
            }}
          >
            1. Алхимия и 10 школ
          </button>
          <button
            type="button"
            data-testid="tab-dual-pets"
            onClick={() => setActiveTab("dual-pets")}
            style={{
              padding: "9px 16px",
              borderRadius: "10px",
              border: "none",
              cursor: "pointer",
              fontWeight: 700,
              background: activeTab === "dual-pets" ? "color-mix(in srgb, var(--neel) 18%, var(--surface))" : "var(--surface)",
              color: "var(--neel)",
            }}
          >
            2. Два питомца и проверка навыков
          </button>
          <button
            type="button"
            data-testid="tab-crypto-season"
            onClick={() => setActiveTab("crypto-season")}
            style={{
              padding: "9px 16px",
              borderRadius: "10px",
              border: "none",
              cursor: "pointer",
              fontWeight: 700,
              background: activeTab === "crypto-season" ? "color-mix(in srgb, var(--neel) 18%, var(--surface))" : "var(--surface)",
              color: "var(--neel)",
            }}
          >
            3. Защищённые карточки и лига
          </button>
        </div>
      </header>

      {statusBanner && (
        <div
          role="status"
          style={{
            padding: "12px 16px",
            borderRadius: "10px",
            background: "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 14%, transparent)",
            border: "1px solid color-mix(in srgb, var(--success) 45%, transparent)",
            color: "var(--success)",
            marginBottom: "14px",
            fontWeight: 600,
          }}
        >
          {statusBanner}
        </div>
      )}
      {errorBanner && (
        <div
          role="alert"
          style={{
            padding: "12px 16px",
            borderRadius: "10px",
            background: "color-mix(in srgb, color-mix(in srgb, var(--danger) 18%, var(--surface)) 14%, transparent)",
            border: "1px solid color-mix(in srgb, var(--danger) 45%, transparent)",
            color: "var(--danger)",
            marginBottom: "14px",
            fontWeight: 600,
          }}
        >
          {errorBanner}
        </div>
      )}

      {/* TAB 1: ALCHEMY MNEMONICS & 10 COGNITIVE SCHOOLS */}
      {activeTab === "alchemy" && alchemy && (
        <div style={{ display: "grid", gap: "18px" }}>
          {/* 4 Safeguards & Two-Currency Ethical Economy Bar */}
          <section
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: "12px",
            }}
          >
            <div className="card" style={{ padding: "14px" }}>
              <h3 style={{ marginTop: 0 }}>Ячейки <Hint text="Правило 1: число активных ячеек ограничено." /></h3>
              <p style={{ fontSize: "13px", margin: "6px 0" }}>
                Активные ячейки: <b>{alchemy.equippedSpells.length} / {alchemy.wallet.maxActiveSlots}</b> (максимум 5).
              </p>
              <button
                type="button"
                className="btn"
                onClick={handleUpgradeSlots}
                disabled={alchemy.wallet.maxActiveSlots >= 5}
              >
                Добавить ячейку
              </button>
              <Hint text="Ещё одна ячейка стоит 35 единиц репутации." />
            </div>

            <div className="card" style={{ padding: "14px" }}>
              <h3 style={{ marginTop: 0 }}>Отдых <Hint text="Правило 2: кривая забывания и восстановление у костра." /></h3>
              <p style={{ fontSize: "13px", margin: "6px 0" }}>
                Заклинания тускнеют, если не повторять их 7 дней. Отдых у костра восстанавливает ману и помогает закрепить материал.
              </p>
              <button type="button" className="btn" onClick={handleCampfireSleep}>
                Отдохнуть
              </button>
              <Hint text="Восстановление маны и усиление памяти." />
            </div>

            <div className="card" style={{ padding: "14px" }}>
              <h3 style={{ marginTop: 0 }}>Проверка знаний <Hint text="Правило 3: проверка навыка в задании." /></h3>
              <p style={{ fontSize: "12px", fontStyle: "italic", margin: "6px 0" }}>
                “{alchemy.bossMottoRu}”
              </p>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                <button type="button" className="btn" onClick={() => handleCheckContext("practice")}>
                  Тренировка
                </button>
                <Hint text="Проверьте приём во время тренировки." />
                <button type="button" className="btn" onClick={() => handleCheckContext("boss")}>
                  Проверить в задании
                </button>
              </div>
              {contextCheckResult && (
                <div
                  style={{
                    marginTop: "8px",
                    fontSize: "12px",
                    fontWeight: 700,
                    color: contextCheckResult.allowed ? "var(--success)" : "var(--danger)",
                  }}
                >
                  {contextCheckResult.allowed ? "Доступно: " : "Недоступно: "}
                  {contextCheckResult.reasonRu}
                </div>
              )}
            </div>

            <div className="card" style={{ padding: "14px" }}>
              <h3 style={{ marginTop: 0 }}>Репутация <Hint text="Репутацию можно получить, помогая другим участникам." /></h3>
              <p style={{ fontSize: "12px", margin: "6px 0" }}>
                Репутация начисляется за помощь другим участникам, а не за готовые ответы.
              </p>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                <button type="button" className="btn" onClick={() => handleEarnReputation("peer_review")}>
                  +15 за отзыв на работу
                </button>
                <button type="button" className="btn" onClick={() => handleEarnReputation("knowledge_relay")}>
                  +20 за обмен знаниями
                </button>
              </div>
            </div>
          </section>

          {/* 10 Schools of Cognitive Magic Grid */}
          <section className="card" style={{ padding: "16px" }}>
            <h2 style={{ marginTop: 0 }}>Школы <Hint text="Десять способов запоминания." /></h2>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(min(210px, 100%), 1fr))",
                gap: "10px",
                marginBottom: "16px",
              }}
            >
              {alchemy.schools.map((sch) => {
                const isSelected = sch.id === selectedSchool;
                return (
                  <button
                    key={sch.id}
                    type="button"
                    onClick={() => setSelectedSchool(sch.id)}
                    style={{
                      textAlign: "left",
                      padding: "10px 12px",
                      borderRadius: "10px",
                      border: isSelected ? "2px solid var(--neel)" : "1px solid var(--hairline)",
                      background: isSelected ? "color-mix(in srgb, color-mix(in srgb, var(--neel) 18%, var(--surface)) 14%, transparent)" : "transparent",
                      color: "inherit",
                      cursor: "pointer",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <strong>
                        {sch.order}. {sch.icon} {sch.titleRu}
                      </strong>
                      <span style={{ fontSize: "11px", color: "var(--success)", fontWeight: 700 }}>
                        +{sch.retentionBoostPct}%
                      </span>
                    </div>
                    <div style={{ fontSize: "12px", marginTop: "6px" }}>{sch.descriptionRu}</div>
                  </button>
                );
              })}
            </div>

            {/* Craft New Mnemonic Form */}
            {selectedSchoolObj && (
              <div
                style={{
                  padding: "14px",
                  borderRadius: "12px",
                  background: "var(--surface-sunk)",
                  border: "1px solid color-mix(in srgb, var(--neel) 35%, transparent)",
                }}
              >
                <h3 style={{ marginTop: 0 }}>
                  Создание приёма запоминания: {selectedSchoolObj.icon} {selectedSchoolObj.titleRu} ({selectedSchoolObj.manaCost} маны)
                </h3>
                <p style={{ fontSize: "13px", margin: "4px 0 10px 0" }}>
                  <b>Подсказка школы:</b> {selectedSchoolObj.templatePromptRu} <i>Пример: {selectedSchoolObj.exampleRu}</i>
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "10px" }}>
                  <label style={{ display: "flex", flexDirection: "column", fontSize: "12px", gap: "4px" }}>
                    Раздел курса (идентификатор)
                    <input value={craftUnitId} onChange={(e) => setCraftUnitId(e.target.value)} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", fontSize: "12px", gap: "4px" }}>
                    Тема урока
                    <input value={craftUnitTitle} onChange={(e) => setCraftUnitTitle(e.target.value)} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", fontSize: "12px", gap: "4px" }}>
                    Название приёма
                    <input value={craftTitle} onChange={(e) => setCraftTitle(e.target.value)} />
                  </label>
                </div>
                <label style={{ display: "flex", flexDirection: "column", fontSize: "12px", gap: "4px", marginTop: "8px" }}>
                  Формула или образ для запоминания
                  <textarea
                    rows={2}
                    value={craftText}
                    onChange={(e) => setCraftText(e.target.value)}
                  />
                </label>
                <div style={{ marginTop: "10px" }}>
                  <button type="button" className="btn" data-testid="btn-craft-mnemonic" onClick={handleCraft}>
                    Создать приём запоминания (−{selectedSchoolObj.manaCost} маны)
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Student's Spellbook & Active Slots */}
          <section className="card" style={{ padding: "16px" }}>
            <h2 style={{ marginTop: 0 }}>
              Книга приёмов ({alchemy.equippedSpells.length}/{alchemy.wallet.maxActiveSlots})
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "12px" }}>
              {alchemy.spells.map((sp) => (
                <div
                  key={sp.id}
                  style={{
                    padding: "12px",
                    borderRadius: "10px",
                    border: sp.isEquipped ? "2px solid var(--success)" : "1px solid var(--hairline)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong>{sp.title}</strong>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: sp.decayed ? "var(--danger)" : "var(--success)" }}>
                      {sp.decayed ? "Неактивен" : `Стабильность: ${sp.stabilityDays} дн.`}
                    </span>
                  </div>
                  <div style={{ fontSize: "12px", opacity: 0.8, margin: "4px 0" }}>
                    {sp.unitTitle} · Школа: <b>{sp.school}</b> · Язык: {LANGUAGE_LABEL[sp.language] ?? sp.language}
                  </div>
                  <p style={{ fontSize: "13px", margin: "6px 0" }}>{sp.mnemonicText}</p>
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "8px" }}>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => handleToggleEquip(sp.id, !sp.isEquipped)}
                    >
                      {sp.isEquipped ? "Убрать из ячейки" : "Добавить в активную ячейку"}
                    </button>
                    <button type="button" className="btn" onClick={() => handleRecharge(sp.id)}>
                      Повторить
                    </button>
                    <Hint text="Попробуйте вспомнить без подсказки." />
                    <button type="button" className="btn" onClick={() => handlePublishSpell(sp.id)}>
                      Опубликовать в магазине
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Safeguard 4: UGC Regional Student Mnemonic Marketplace */}
          <section className="card" style={{ padding: "16px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", alignItems: "center" }}>
              <div>
                <h2 style={{ margin: 0 }}>Справедливый рынок <Hint text="Раздел, где участники делятся приёмами запоминания." /></h2>
                <p style={{ fontSize: "13px", margin: "4px 0 12px 0", opacity: 0.85 }}>
                  Список отсортирован по результатам повторения (<b>прирост запоминания, %</b>). Авторы получают репутацию за свои материалы.
                </p>
              </div>
              <span
                style={{
                  padding: "4px 10px",
                  borderRadius: "999px",
                  background: "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 20%, transparent)",
                  color: "var(--success)",
                  fontWeight: 700,
                  fontSize: "12px",
                }}
              >
                Ваш статус: {alchemy.wallet.shopkeeperTitleRu}
              </span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "12px" }}>
              {alchemy.marketListings.map((m) => (
                <div
                  key={m.id}
                  style={{
                    padding: "12px",
                    borderRadius: "10px",
                    border: "1px solid var(--hairline)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: "var(--neel)" }}>{m.regionTag}</span>
                    <span style={{ fontSize: "12px", fontWeight: 800, color: "var(--success)" }}>
                      +{m.avgRetentionLiftPct}% к результату повторения
                    </span>
                  </div>
                  <h4 style={{ margin: "6px 0 4px 0" }}>{m.title}</h4>
                  <div style={{ fontSize: "12px", opacity: 0.75 }}>
                    Автор: {m.authorName} · Школа: {m.school} · Начислено репутации: {m.royaltiesPaidReputation}
                  </div>
                  <p style={{ fontSize: "13px", margin: "8px 0" }}>{m.mnemonicText}</p>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button type="button" className="btn" onClick={() => handleBuyListing(m.id)}>
                      Купить за {m.priceReputation} репутации
                    </button>
                    <button type="button" className="btn" onClick={() => handleRecordLift(m.id)}>
                      Результат
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: DUAL PETS & SKILL GRAPH TEST-OUT */}
      {activeTab === "dual-pets" && dualPets && (
        <div style={{ display: "grid", gap: "18px" }}>
          {/* Expedition Gatekeeper Alert Banner */}
          <div
            data-testid="expedition-guard-banner"
            style={{
              padding: "14px 18px",
              borderRadius: "12px",
              background: dualPets.mistakePet.blockingExpeditions
                ? "color-mix(in srgb, color-mix(in srgb, var(--danger) 18%, var(--surface)) 18%, var(--surface))"
                : "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 18%, var(--surface))",
              border: `2px solid ${dualPets.mistakePet.blockingExpeditions ? "var(--danger)" : "var(--success)"}`,
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <div>
              <strong style={{ fontSize: "16px" }}>
                {dualPets.mistakePet.blockingExpeditions
                  ? "ПУТЬ ЗАКРЫТ: сначала разберите накопившиеся ошибки."
                  : "ПУТЬ ОТКРЫТ: можно продолжить задания."}
              </strong>
              <p style={{ margin: "4px 0 0 0", fontSize: "13px" }}>{dualPets.expeditionGuard.reasonRu}</p>
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn"
                data-testid="btn-seed-mistake-boss"
                onClick={handleSeedMistakeBoss}
              >
                Добавить 5 ошибок
              </button>
              <Hint text="Добавляет пять тестовых ошибок. Они могут превратиться в игрового босса." />
              <button
                type="button"
                className="btn"
                data-testid="btn-fight-mistake-boss"
                disabled={!!bossRun}
                onClick={() => void handleFightMistakeBoss()}
              >
                Начать бой
              </button>
              <Hint text="Победа в задании помогает снять блокировку." />
            </div>
          </div>

          {/* Side-by-Side Dual Pets */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))", gap: "16px" }}>
            {/* Mastery Pet Card */}
            <section className="card" style={{ padding: "18px", borderTop: "4px solid var(--mor)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h2 style={{ margin: 0 }}>{dualPets.masteryPet.nameRu}</h2>
                <span style={{ fontWeight: 700, color: "var(--mor)" }}>
                  Этап: {MASTERY_PET_STAGE_LABELS[dualPets.masteryPet.stage]}
                </span>
              </div>
              <p style={{ fontSize: "13px", margin: "8px 0" }}>
                Опыт: <b>{dualPets.masteryPet.xp} / {dualPets.masteryPet.nextStageXp} ед.</b> · Бонус:{" "}
                <b>+{dualPets.masteryPet.xpMultiplierPct}% к опыту</b> · Дополнительные карточки:{" "}
                <b>+{dualPets.masteryPet.bonusCardDraw}</b>
              </p>
              <div
                style={{
                  padding: "10px",
                  borderRadius: "8px",
                  background: dualPets.masteryPet.weakened ? "color-mix(in srgb, color-mix(in srgb, var(--genda) 18%, var(--surface)) 15%, transparent)" : "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 12%, transparent)",
                  fontSize: "13px",
                }}
              >
                {dualPets.masteryPet.combatBuffRu}
                {dualPets.masteryPet.weakenedReasonRu && (
                  <div style={{ marginTop: "4px", color: "var(--genda-deep)", fontWeight: 600 }}>
                    {dualPets.masteryPet.weakenedReasonRu}
                  </div>
                )}
              </div>
            </section>

            {/* Mistake Pet Card */}
            <section className="card" style={{ padding: "18px", borderTop: "4px solid var(--danger)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h2 style={{ margin: 0 }}>{dualPets.mistakePet.nameRu}</h2>
                <span
                  data-testid="mistake-pet-stage"
                  style={{
                    fontWeight: 700,
                    color: dualPets.mistakePet.blockingExpeditions ? "var(--danger)" : "var(--genda-deep)",
                  }}
                >
                  Этап: {MISTAKE_PET_STAGE_LABELS[dualPets.mistakePet.stage]}
                </span>
              </div>
              <p style={{ fontSize: "13px", margin: "8px 0" }}>
                Неразобранные ошибки: <b>{dualPets.mistakePet.unresolvedCount} / {dualPets.mistakePet.bossThreshold}</b>{" "}
                · Здоровье босса: <b>{dualPets.mistakePet.bossHp} / {dualPets.mistakePet.bossMaxHp}</b>
              </p>
              <p style={{ fontSize: "13px", margin: "8px 0" }}>{dualPets.mistakePet.statusBannerRu}</p>
              {bossRun && bossRun.questions[bossStep] && (() => {
                const q = bossRun.questions[bossStep]!;
                return (
                  <div style={{ marginTop: "10px" }} data-testid="mistake-boss-question">
                    <div style={{ fontSize: "12px", color: "var(--neel-muted)", marginBottom: "4px" }}>Ошибка {bossStep + 1} из {bossRun.total}</div>
                    <div style={{ fontSize: "13px", fontWeight: 700, marginBottom: "8px" }}>{q.prompt}</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      {q.options.map((opt, i) => (
                        <button key={i} type="button" className="btn" disabled={bossBusy} onClick={() => void handleBossAnswer(i)} style={{ textAlign: "left" }}>{opt}</button>
                      ))}
                    </div>
                  </div>
                );
              })()}
              {bossNote && <p role="status" style={{ fontSize: "12px", margin: "8px 0 0" }}>{bossNote}</p>}
            </section>
          </div>

          {/* Skill Graph Prerequisite Test-Out */}
          <section className="card" style={{ padding: "18px" }}>
            <h2 style={{ marginTop: 0 }}>Проверка навыков <Hint text="Перейдите к любой теме, успешно пройдя проверочное задание." /></h2>
            <p style={{ fontSize: "13px", margin: "4px 0 12px 0" }}>
              Необязательно заново проходить знакомые темы: выполните проверочное задание и начните с подходящего раздела карты знаний.
            </p>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
              <select value={testOutNodeId} onChange={(e) => setTestOutNodeId(e.target.value)}>
                <option value="star-linear-eq">Тема: линейные уравнения и равновесие (средний уровень)</option>
                <option value="star-ratios-prop">Тема: отношения и масштаб (средний уровень)</option>
                <option value="star-geometry-area">Тема: площадь и периметр фигур (продвинутый уровень)</option>
                <option value="star-word-problems">Тема: задачи на движение (итоговый уровень)</option>
              </select>
              <button
                type="button"
                className="btn"
                data-testid="btn-constellation-test-out"
                onClick={handleSkillTestOut}
              >
                Пройти проверку
              </button>
            </div>
            {testOutResult && (
              <div
                style={{
                  marginTop: "12px",
                  padding: "12px",
                  borderRadius: "10px",
                  background: "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 14%, transparent)",
                  border: "1px solid color-mix(in srgb, var(--success) 40%, transparent)",
                  fontSize: "13px",
                }}
              >
                <b>{testOutResult.messageRu}</b> (Автоматически учтено тем: {testOutResult.prereqCount}; начислено опыта: +{testOutResult.xpAwarded} ед.).
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: CRYPTO CARD VERIFIER (ED25519) & SEASON / TIERED LEAGUE / KIND STREAKS */}
      {activeTab === "crypto-season" && (
        <div style={{ display: "grid", gap: "18px" }}>
          {/* Card passport: the student's best real card and its signature check */}
          <section className="card passport" aria-labelledby="passport-title">
            <h2 id="passport-title">Паспорт карточки</h2>
            {verifiedCard === null ? (
              <p className="muted">Получите карточку или повысьте её уровень в игровом задании. Здесь появится ваша лучшая карточка и сведения о её проверке.</p>
            ) : (
              <>
                <p className="passport-card">
                  <b>{verifiedCard.payload.title}</b>
                  <span className="muted"> · Уровень {verifiedCard.payload.activationLevel} из 10 · {verifiedCard.payload.rarity}</span>
                </p>
                <p className={verifiedCard.valid ? "ok" : "err"} data-testid="card-crypto-status" role="status">
                  <Icon name={verifiedCard.valid ? "tick" : "cross"} size={16} />{" "}
                  {verifiedCard.valid
                    ? "Подлинная карточка: сервер школы подтвердил её данные, поэтому уровень и редкость нельзя изменить вручную."
                    : "Подпись карточки не совпадает. Попросите преподавателя проверить её."}
                </p>
                <details className="passport-details">
                  <summary>Технические сведения</summary>
                  <dl>
                    <dt>Идентификатор карточки</dt><dd>{verifiedCard.payload.cardId}</dd>
                    <dt>Идентификатор ключа</dt><dd>{verifiedCard.keyId}</dd>
                    <dt>Контрольная сумма (SHA-256)</dt><dd>{verifiedCard.antiForgeryProof.evidenceHash}</dd>
                    <dt>Подпись (Ed25519)</dt><dd>{verifiedCard.antiForgeryProof.signatureHex}</dd>
                  </dl>
                </details>
              </>
            )}
          </section>

          {/* Seasons, Tiered Leagues & Kind Streaks */}
          {seasonHub && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))", gap: "16px" }}>
                {/* Season 6-10 Weeks */}
                <section className="card" style={{ padding: "18px" }}>
                  <h2 style={{ marginTop: 0 }}>{seasonHub.season.titleRu}</h2>
                  <p style={{ fontSize: "13px", margin: "4px 0 10px 0" }}>
                    Длительность: <b>{seasonHub.season.durationWeeks} нед.</b> (неделя {seasonHub.season.currentWeek}) · Ваш вклад: <b>{seasonHub.season.userSeasonXp} ед. опыта</b>
                  </p>
                  <div style={{ fontSize: "13px", fontWeight: 700, marginBottom: "6px" }}>
                    {seasonHub.season.communityGoalTitleRu}: {seasonHub.season.communityCurrentPoints} / {seasonHub.season.communityTargetPoints} ({seasonHub.season.communityProgressPct}%)
                  </div>
                  <div style={{ display: "grid", gap: "6px", marginBottom: "12px" }}>
                    {seasonHub.season.chapters.map((ch) => (
                      <div
                        key={ch.chapterNumber}
                        style={{
                          fontSize: "12px",
                          padding: "6px 10px",
                          borderRadius: "8px",
                          background: ch.completed ? "color-mix(in srgb, color-mix(in srgb, var(--success) 18%, var(--surface)) 14%, transparent)" : "var(--surface-sunk)",
                        }}
                      >
                        {ch.completed ? "" : ""} <b>{ch.titleRu}</b> — {ch.subtitleRu} ({ch.targetXp} ед. опыта)
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn"
                    onClick={async () => {
                      const res = await contributeSeason(60);
                      setSeasonHub({ ...seasonHub, season: res.season, league: res.league });
                       setStatusBanner(`Добавлено ${res.communityPointsAdded} искр в общую цель сезона.`);
                    }}
                  >
                    Добавить 60 искр к общей цели сезона
                  </button>
                </section>

                {/* Level-Tiered Fair League */}
                <section className="card" style={{ padding: "18px" }}>
                  <h2 style={{ marginTop: 0 }}>{seasonHub.league.tierNameRu}</h2>
                  <p style={{ fontSize: "12px", margin: "4px 0 10px 0" }}>
                    <b>{seasonHub.league.tierRangeLabelRu}.</b> {seasonHub.league.fairnessRuleRu}
                  </p>
                  <div style={{ display: "grid", gap: "6px" }}>
                    {seasonHub.league.peers.map((p) => (
                      <div
                        key={p.userId}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          padding: "7px 10px",
                          borderRadius: "8px",
                          background: p.isCurrentUser ? "color-mix(in srgb, color-mix(in srgb, var(--neel) 18%, var(--surface)) 20%, transparent)" : "var(--surface-sunk)",
                          fontWeight: p.isCurrentUser ? 700 : 400,
                          fontSize: "13px",
                        }}
                      >
                        <span>
                          #{p.rank} {p.displayName} (Lv. {p.skillLevel})
                        </span>
                        <span>{p.seasonXp} ед. опыта</span>
                      </div>
                    ))}
                  </div>
                </section>
              </div>

              {/* Kind Streaks, Connectivity Shield & Commute Micro-Quests */}
              <section className="card" style={{ padding: "18px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
                  <div>
                    <h2 style={{ margin: 0 }}>Серии активности <Hint text="Полезные привычки и защита при нестабильном подключении." /></h2>
                    <p style={{ fontSize: "13px", margin: "4px 0" }}>{seasonHub.kindStreak.kindMottoRu}</p>
                  </div>
                  <div style={{ fontSize: "14px", fontWeight: 700, color: "var(--success)" }}>
                    Активных дней на этой неделе: {seasonHub.kindStreak.activeDaysCount} / {seasonHub.kindStreak.weeklyTargetDays} · Недель подряд: {seasonHub.kindStreak.weeksCompletedStreak}
                  </div>
                </div>

                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", margin: "12px 0" }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={async () => {
                      const res = await checkInKindStreak("Fri");
                      setSeasonHub({ ...seasonHub, kindStreak: res.kindStreak });
                      setStatusBanner(res.messageRu);
                    }}
                  >
                    Отметить четвёртый активный день недели (пт)
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={async () => {
                      const res = await activateConnectivityShield("A trip outside network coverage / weak mobile internet");
                      setSeasonHub({ ...seasonHub, kindStreak: res.kindStreak });
                      setStatusBanner(res.messageRu);
                    }}
                  >
                    Включить защиту при слабом интернете ({seasonHub.kindStreak.connectivityShieldAvailable}/{seasonHub.kindStreak.connectivityShieldMax})
                  </button>
                </div>

                <h3 style={{ marginBottom: "8px" }}>В дороге <Hint text="Короткие задания на 5–15 минут." /></h3>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "10px" }}>
                  {seasonHub.kindStreak.commuteQuests.map((cq) => (
                    <div
                      key={cq.id}
                      style={{
                        padding: "12px",
                        borderRadius: "10px",
                        border: "1px solid var(--hairline)",
                      }}
                    >
                      <div style={{ fontSize: "11px", color: "var(--mor)", fontWeight: 700 }}>
                        {cq.durationMinutes} мин. · {cq.modeLabelRu}
                      </div>
                      <div style={{ fontWeight: 700, margin: "4px 0" }}>{cq.titleRu}</div>
                      <div style={{ fontSize: "12px", marginBottom: "8px" }}>
                        Награда: +{cq.xpReward} ед. опыта и +{cq.coinsReward} монет
                      </div>
                      <button
                        type="button"
                        className="btn"
                        disabled={cq.completedToday}
                        onClick={async () => {
                          const res = await completeCommuteQuest(cq.id);
                          setSeasonHub({ ...seasonHub, kindStreak: res.kindStreak });
                          setStatusBanner(`Выполнено короткое задание «${res.quest.titleRu}» (+${res.xpAwarded} ед. опыта).`);
                        }}
                      >
                        {cq.completedToday ? "Выполнено сегодня" : "Выполнить"}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export { AlchemyPetsPage as AlchemyPets };
export default AlchemyPetsPage;
