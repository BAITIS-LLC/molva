/**
 * Collectible knowledge-card hand for cooperative course boss raids.
 * Card grades select question types; role actions, team reserve, curriculum
 * combos and card signatures are resolved by the server.
 */
import { useEffect, useId, useState } from "react";
import { Moment } from "./Moment";
import { useI18n } from "@saitory/i18n/react";
import { get, post, verifyCardById, verifyCardPayload, type VerifiableCardResponse } from "./api";
import { GameButton } from "./game";
import { Icon, type IconName } from "./icons";
import { Hint } from "./Hint";
import type {
  ActivationWaitState,
  CardQuestion,
  CoreBattleAction,
  HandCard,
  OwnerRescueState,
  TeamBattleState,
  TeamReserveEntry,
} from "./teamBattle";

export type { HandCard, QuestionType } from "./teamBattle";

type MobilePlayStep = "tap" | "inspect" | "target" | "confirm";
type CardTargetMode = "boss_direct" | "curriculum_combo" | "party_shield";

const RARITY_COLOR: Record<string, string> = {
  common: "#9aa", uncommon: "#4caf50", rare: "#3d5afe", epic: "#aa00ff", legendary: "#ff9800",
};
const RARITY_LABEL: Record<string, string> = {
  common: "Обычная", uncommon: "Необычная", rare: "Редкая", epic: "Эпическая", legendary: "Легендарная",
};
const ACTION_LABEL: Record<CoreBattleAction, string> = {
  attack: "Атака", defense: "Защита", support: "Поддержка", move: "Перемещение",
};
const ACTION_ICON: Record<CoreBattleAction, IconName> = {
  attack: "swords", defense: "shield", support: "heart", move: "compass",
};
const ACTION_DESCRIPTION: Record<CoreBattleAction, string> = {
  attack: "Нанесите 1 единицу урона без карточки.",
  defense: "Получите щит без карточки.",
  support: "Восстановите 1 единицу выносливости без карточки.",
  move: "Подготовьтесь разведать следующий вопрос.",
};

const svgDataUri = (art: string) => art.startsWith("data:image/")
  ? art
  : `data:image/svg+xml;utf8,${encodeURIComponent(art)}`;

export const activationFailureLabel = (code: string) => {
  if (code.startsWith("BOSS_PHASE_")) return `Доступно во время фазы босса ${code.slice(11)}`;
  if (code.startsWith("MIN_STAMINA_")) return `Требуется выносливость: ${code.slice(12)}`;
  if (code.startsWith("MIN_GRADE_")) return `Требуется уровень ${code.slice(10)}`;
  if (code.startsWith("ROLE_ACTION_REQUIRED_")) {
    const action = code.replace("ROLE_ACTION_REQUIRED_", "") as CoreBattleAction;
    return `Требуется роль с действием «${ACTION_LABEL[action] ?? action}»`;
  }
  if (code === "USES_EXHAUSTED") return "Лимит активаций исчерпан";
  if (code === "NO_STAMINA") return "Недостаточно выносливости";
  if (code === "CARD_ARCHIVED") return "Карточка находится в архиве";
  if (code === "NOT_IN_SCENARIO") return "Недоступно в этом игровом режиме";
  if (code === "NO_COHESION") return "Недостаточно сплочённости";
  if (code === "OWN_RESERVE_CARD") return "Активируйте свою карточку из личной руки";
  if (code === "OPEN_CARD_ACTIVATION") return "Сначала завершите текущую активацию";
  if (code === "RESERVE_UNAVAILABLE") return "Эта временная карточка уже использована";
  return "Условия активации не выполнены";
};

interface CardAnswerResult {
  correct: boolean;
  level: number;
  leveledUp: boolean;
  dropped: boolean;
  power: number;
  rider: "scout" | "summon" | null;
  shieldGranted?: boolean;
  healingGranted?: number;
  awaitingOwner?: boolean;
  comboTriggered?: boolean;
  comboBonusDamage?: number;
  comboChainCount?: number;
  synergy?: "chain" | "surge" | null;
  ultimateCharge?: number;
  cardSignature?: string;
  cardEvidenceHash?: string;
}

function QuestionFields({ q, text, setText, submit, busy, disabled = false }: {
  q: CardQuestion;
  text: string;
  setText: (value: string) => void;
  submit: (answer: string | number) => void;
  busy: boolean;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const inputId = useId();
  return <>
    <p className="vcard-prompt"><b>{q.prompt}</b></p>
    {q.wrongExample && <div className="vcard-wrong"><Icon name="cross" size={16} />{q.wrongExample}</div>}
    {q.options ? (
      <div className="vcard-opts">
        {q.options.map((option, index) => (
          <button type="button" key={index} className="opt" disabled={busy || disabled} onClick={() => submit(index)}>{option}</button>
        ))}
      </div>
    ) : (
      <div className="vcard-free">
        <label className="sr-only" htmlFor={inputId}>{t("classroom.cards.typeAnswer")}</label>
        <input
          id={inputId}
          className="vcard-input"
          value={text}
          disabled={busy || disabled}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && text.trim() && !busy && !disabled) submit(text);
          }}
          placeholder={t("classroom.cards.typeAnswer")}
          autoFocus
        />
        <GameButton variant="primary" icon="arrow" disabled={!text.trim() || busy || disabled} onClick={() => submit(text)}>
          {t("classroom.player.submit")}
        </GameButton>
      </div>
    )}
    {q.hint && <p className="vcard-hint"><Icon name="insight" size={14} />{q.hint}</p>}
  </>;
}

function useRemaining(id: string | undefined, initialMs: number | undefined) {
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    if (!id || initialMs === undefined) { setRemaining(0); return; }
    const deadline = Date.now() + initialMs;
    const update = () => setRemaining(Math.max(0, deadline - Date.now()));
    update();
    const timer = setInterval(update, 100);
    return () => clearInterval(timer);
  }, [id, initialMs]);
  return remaining;
}

export function OwnerRescuePanel({ raidId, rescue, onResolved, onEffect }: {
  raidId: string;
  rescue: OwnerRescueState;
  onResolved: () => void;
  onEffect?: (action: CoreBattleAction, correct: boolean) => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const remaining = useRemaining(rescue.id, rescue.remainingMs);
  const expired = remaining <= 0;

  const submit = async (answer: string | number) => {
    if (busy || expired) return;
    setBusy(true);
    setError("");
    try {
      const body = rescue.question.options ? { index: answer } : { answer: String(answer) };
      const result = await post<{ correct: boolean }>(`/me/raids/${raidId}/rescue/${rescue.id}/answer`, body);
      onEffect?.(rescue.action, result.correct);
      onResolved();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return <section className="owner-rescue" aria-labelledby="owner-rescue-title">
    <div className="owner-rescue-head">
      <div>
        <p className="team-panel-kicker"><Icon name="cards" size={17} />Помощь владельца карточки</p>
        <h3 id="owner-rescue-title">Тот же вопрос, половина эффекта</h3>
      </div>
      <strong className={`rescue-clock ${expired ? "expired" : ""}`} role="timer" aria-live="off">
        {(remaining / 1000).toFixed(1)} с
      </strong>
    </div>
    <p>Команда ждёт вашего ответа. Дополнительные эффекты карточки не сработают, а её уровень не изменится.</p>
    <div className="vcard-level">Уровень {rescue.level} · {t(`classroom.cards.type.${rescue.question.type}`)}</div>
    <QuestionFields q={rescue.question} text={text} setText={setText} submit={submit} busy={busy} disabled={expired} />
    {expired && <p className="raid-sub" role="status">Время вышло. Дополнительного штрафа нет.</p>}
    {error && <p className="err" role="alert">{error}</p>}
  </section>;
}

function BattleCardButton({ card, reserve, disabled, busy, verifying, onOpen }: {
  card: HandCard;
  reserve?: TeamReserveEntry;
  disabled: boolean;
  busy: boolean;
  verifying: boolean;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  const failure = reserve?.activationFailure ?? card.activationFailure;
  const unavailable = card.resting || !!failure || disabled || busy;
  const maxLevel = card.maxLevel ?? 10;
  const compatibility = card.compatibility ?? { kind: "universal" as const, actions: [] };
  const power = card.power ?? (card.activationLevel >= 7 ? 2 : 1);
  const rider = card.rider ?? (card.activationLevel >= 9 ? "summon" : card.activationLevel >= 4 ? "scout" : null);
  const hasShieldBonus = card.activationLevel >= 7 && card.activationLevel <= 8;
  return <button
    type="button"
    className={`vcard ${unavailable ? "resting" : ""} ${card.comboReady ? "combo-ready" : ""}`}
    style={{
      borderColor: card.comboReady ? "#f59e0b" : (RARITY_COLOR[card.rarity] ?? RARITY_COLOR.common),
      boxShadow: card.comboReady ? "0 0 12px rgba(245, 158, 11, 0.45)" : undefined,
    }}
    disabled={unavailable}
    onClick={onOpen}
    title={failure ? activationFailureLabel(failure) : card.resting ? t("classroom.cards.restingTitle") : ""}
  >
    <div className="vcard-top-row">
      <span className="vcard-rarity" style={{ color: RARITY_COLOR[card.rarity] ?? RARITY_COLOR.common }}>{RARITY_LABEL[card.rarity] ?? "Обычная"}</span>
      <span className="vcard-stats-badge">
        ⚔️{power}{rider === "scout" ? " · 👁️" : ""}{hasShieldBonus ? " · 🛡️" : ""}{rider === "summon" ? " · 🐾" : ""}
      </span>
    </div>
    <span className="vcard-cost">
      {compatibility.kind === "universal" ? "Для любой роли" : compatibility.actions.map((action) => ACTION_LABEL[action as CoreBattleAction] ?? action).join(", ")}
    </span>
    {card.comboReady && <span className="vcard-condition" style={{ color: "#fbbf24" }}>⚡ Связь с учебной темой</span>}
    {card.artSvg && <img className="vcard-art" src={svgDataUri(card.artSvg)} alt="" aria-hidden />}
    <span className="vcard-title">{card.title}</span>
    {reserve && <span className="vcard-owner">Владелец: {reserve.ownerName}</span>}
    <span className="vcard-lvl">Ур. {card.activationLevel}/{maxLevel} · {t(`classroom.cards.type.${card.questionType}`)}</span>
    <span className="vcard-cost">
      <Icon name={reserve ? "cards" : "bolt"} size={13} />
      {reserve ? `Сплочённость: 1 · Выносливость: ${card.staminaCost ?? 1}` : `Выносливость: ${card.staminaCost ?? 1}`}
    </span>
    <div
      className="vcard-mastery-bar"
      style={{ gridTemplateColumns: `repeat(${maxLevel}, minmax(0, 1fr))`, gap: maxLevel > 16 ? 0 : 2 }}
      aria-hidden
    >
      {Array.from({ length: maxLevel }, (_, index) => (
        <span key={index} className={`vcard-pip ${index < card.activationLevel ? "on" : ""}`} />
      ))}
    </div>
    <span style={{ fontSize: "10px", color: "#34d399", marginTop: "2px" }}>
      {verifying ? "Проверка…" : "🔐 Проверить подпись"}
    </span>
    {failure && <span className="vcard-condition">{activationFailureLabel(failure)}</span>}
    {card.failureStreak > 0 && <span className="vcard-streak">{card.failureStreak}/2</span>}
    {card.resting && <span className="vcard-rest-badge">{t("classroom.cards.restingBadge")}</span>}
  </button>;
}

export function CardHand({
  raidId, courseId, hand, team, basicAction = "attack", activationWait,
  onBasicAction, onResolved, onEffect, disabled, battlefield=false,
}: {
  raidId: string;
  courseId?: string;
  hand: HandCard[];
  team?: TeamBattleState;
  basicAction?: CoreBattleAction;
  activationWait?: ActivationWaitState | null;
  onBasicAction?: () => void;
  onResolved: () => void;
  onEffect?: (action: CoreBattleAction, correct: boolean) => void;
  disabled: boolean;
  battlefield?: boolean;
}) {
  const { t } = useI18n();
  const [active, setActive] = useState<{ card: HandCard; reserve?: TeamReserveEntry } | null>(null);
  const [q, setQ] = useState<CardQuestion | null>(null);
  const [text, setText] = useState("");
  const [result, setResult] = useState<CardAnswerResult | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [playStep, setPlayStep] = useState<MobilePlayStep>("tap");
  const [targetMode, setTargetMode] = useState<CardTargetMode>("boss_direct");
  const [verifyModal, setVerifyModal] = useState<VerifiableCardResponse | null>(null);
  const [verifyingCardId, setVerifyingCardId] = useState<string | null>(null);
  const remaining = useRemaining(activationWait?.id, activationWait?.remainingMs);

  const openCard = async (card: HandCard, reserve?: TeamReserveEntry) => {
    if (card.resting || card.activationFailure || reserve?.activationFailure || disabled || busy) return;
    setErr("");
    setResult(null);
    setText("");
    setQ(null);
    setActive(reserve ? { card, reserve } : { card });
    setPlayStep("inspect");
    setTargetMode(!reserve && card.comboReady ? "curriculum_combo" : "boss_direct");
    const path = reserve
      ? `/me/raids/${raidId}/reserve/${reserve.entryId}/question`
      : `/me/raids/${raidId}/card/${card.id}/question`;
    setBusy(true);
    try {
      const response = await get<{ question: CardQuestion }>(path);
      setQ(response.question);
    } catch (cause) {
      setErr((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const inspectCardSignature = async (card: HandCard) => {
    setVerifyingCardId(card.id);
    setErr("");
    try {
      const response = await verifyCardById(card.id).catch(() => verifyCardPayload({
        cardId: card.id,
        id: card.id,
        courseId: card.courseId ?? courseId ?? "",
        unitId: card.unitId,
        title: card.title,
        rarity: card.rarity,
        activationLevel: card.activationLevel,
        mastery: card.mastery ?? 0,
        keyId: card.keyId,
        signature: card.signature,
        issuedAt: card.issuedAt,
        evidenceHash: card.evidenceHash,
      }));
      setVerifyModal(response);
    } catch (cause) {
      setErr((cause as Error).message);
    } finally {
      setVerifyingCardId(null);
    }
  };

  const submit = async (answer: string | number) => {
    if (!active || !q || busy) return;
    setBusy(true);
    setErr("");
    setPlayStep("confirm");
    try {
      const body = q.options
        ? { index: answer, targetMode }
        : { answer: String(answer), targetMode };
      const path = active.reserve
        ? `/me/raids/${raidId}/reserve/${active.reserve.entryId}/answer`
        : `/me/raids/${raidId}/card/${active.card.id}/answer`;
      const response = await post<CardAnswerResult>(path, body);
      if (response.awaitingOwner) {
        setActive(null);
        setQ(null);
        setResult(null);
        setPlayStep("tap");
        onResolved();
        return;
      }
      setResult(response);
      setQ(null);
      onEffect?.(active.card.action ?? basicAction, response.correct);
      onResolved();
    } catch (cause) {
      setErr((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const regroupHand = async () => {
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      await post(`/me/raids/${raidId}/card-regroup`, {});
      onResolved();
    } catch (cause) {
      setErr((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (activationWait) return <div className="vcard-hand">
    <section className="activation-wait" role="status">
      <Icon name="cards" size={28} />
      <div>
        <h3>Владелец карточки может помочь</h3>
        <p>{activationWait.ownerName} получил тот же вопрос. Правильный ответ применит половину числового эффекта без бонусов.</p>
      </div>
      <strong className="rescue-clock" role="timer" aria-live="off">{(remaining / 1000).toFixed(1)} с</strong>
    </section>
    {remaining <= 0 && <GameButton variant="quiet" icon="arrow" onClick={onResolved}>Продолжить бой</GameButton>}
  </div>;

  if (!hand.length && !team && !onBasicAction) return <Hint text={t("classroom.cards.empty")} />;

  const comboReadyCount = hand.filter((card) => card.comboReady && !card.resting).length;
  const closeActive = () => {
    setActive(null);
    setQ(null);
    setResult(null);
    setErr("");
    setPlayStep("tap");
  };

  return <div className="vcard-hand">
    {(!battlefield||active)&&<div
      className="vcard-mobile-stepper"
      data-testid="mobile-4step-bar"
      style={{
        display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", justifyContent: "space-between",
        padding: "8px 12px", marginBottom: "10px", borderRadius: "10px",
        background: "rgba(30, 41, 59, 0.72)", border: "1px solid rgba(148, 163, 184, 0.25)", fontSize: "12px",
      }}
    >
      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ fontWeight: 700, color: !active ? "#38bdf8" : "#94a3b8" }}>1. Выбор</span><span>→</span>
        <span style={{ fontWeight: 700, color: active && playStep === "inspect" ? "#38bdf8" : "#94a3b8" }}>2. Просмотр</span><span>→</span>
        <span style={{ fontWeight: 700, color: active && playStep === "target" ? "#38bdf8" : "#94a3b8" }}>3. Цель</span><span>→</span>
        <span style={{ fontWeight: 700, color: active && playStep === "confirm" ? "#38bdf8" : "#94a3b8" }}>4. Активация</span>
      </div>
      {comboReadyCount > 0 && <span
        data-testid="curriculum-combo-ready-banner"
        style={{
          background: "rgba(245, 158, 11, 0.2)", color: "#fbbf24", border: "1px solid rgba(245, 158, 11, 0.5)",
          padding: "2px 8px", borderRadius: "999px", fontWeight: 700,
        }}
      >⚡ Доступна цепная реакция ({comboReadyCount})</span>}
    </div>}

    {!battlefield && onBasicAction && <section className="basic-role-action">
      <span className="basic-role-icon"><Icon name={ACTION_ICON[basicAction]} size={23} /></span>
      <div><h3>Действие роли: {ACTION_LABEL[basicAction]}</h3><p>{ACTION_DESCRIPTION[basicAction]}</p></div>
      <GameButton variant="primary" icon={ACTION_ICON[basicAction]} disabled={disabled || busy} onClick={onBasicAction}>Применить</GameButton>
    </section>}

    {active && q && <section className="vcard-question" role="dialog" aria-live="polite" aria-labelledby="card-question-title">
      <div className="vcard-q-head">
        <span className="vcard-level">
          L{q.level} · {t(`classroom.cards.type.${q.type}`)}
          {!active.reserve && active.card.comboReady ? " · ⚡ Цепная реакция (+1…+2 к урону)" : ""}
        </span>
        <button type="button" className="link" disabled={busy} onClick={closeActive}>{t("common.back")}</button>
      </div>
      <h3 id="card-question-title" className="sr-only">Активировать карточку {active.card.title}</h3>
      <div style={{
        display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", marginBottom: "10px",
        padding: "8px 10px", borderRadius: "8px", background: "rgba(15, 23, 42, 0.55)",
      }}>
        <span style={{ fontSize: "12px", color: "#cbd5e1" }}><b>Карточка:</b> {active.card.title} ({active.card.rarity.toUpperCase()})</span>
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginLeft: "auto" }}>
          {!active.reserve && <>
            <button type="button" className="link" disabled={busy} onClick={() => { setTargetMode("boss_direct"); setPlayStep("target"); }} style={{
              padding: "3px 8px", borderRadius: "6px", fontSize: "11px", color: "#fff",
              background: targetMode === "boss_direct" ? "#2563eb" : "rgba(51,65,85,0.6)",
            }}>🎯 Прямой удар</button>
            <button type="button" className="link" disabled={busy} onClick={() => { setTargetMode("curriculum_combo"); setPlayStep("target"); }} style={{
              padding: "3px 8px", borderRadius: "6px", fontSize: "11px", color: "#fff",
              background: targetMode === "curriculum_combo" ? "#d97706" : "rgba(51,65,85,0.6)",
            }}>⚡ Связь с учебной темой</button>
            <button type="button" className="link" disabled={busy} onClick={() => { setTargetMode("party_shield"); setPlayStep("target"); }} style={{
              padding: "3px 8px", borderRadius: "6px", fontSize: "11px", color: "#fff",
              background: targetMode === "party_shield" ? "#059669" : "rgba(51,65,85,0.6)",
            }}>🛡️ Щит команды</button>
          </>}
          <button type="button" className="link" disabled={busy} onClick={() => inspectCardSignature(active.card)} style={{
            padding: "3px 8px", borderRadius: "6px", background: "rgba(16, 185, 129, 0.2)", color: "#34d399", fontSize: "11px",
          }}>🔐 Ed25519</button>
        </div>
      </div>
      <QuestionFields q={q} text={text} setText={setText} submit={submit} busy={busy} />
      {err && <p className="err" role="alert">{err}</p>}
    </section>}

    {active && !q && !result && <section className="team-loading" role="status">
      {err ? <><p className="err" role="alert">{err}</p><GameButton variant="quiet" onClick={closeActive}>Вернуться к карточкам</GameButton></> : <p>{t("common.loading")}</p>}
    </section>}

    {active && result && <div className={`vcard-result ${result.correct ? "ok" : "miss"}`} role="status">
      {result.correct && result.leveledUp && <div className="moment-overlay"><Moment kind="cardup" size={200} /></div>}
      {result.correct
        ? <p className="reward"><Icon name="gem" />{t("classroom.cards.correct")}{result.leveledUp ? ` → L${result.level}` : ""}</p>
        : <p className="raid-sub"><b>{t("classroom.cards.wrong")}</b>{result.dropped ? ` ${t("classroom.cards.dropped", { lvl: result.level })}` : ` ${t("classroom.cards.resting")}`}</p>}
      {result.comboTriggered && <p data-testid="curriculum-combo-triggered" style={{ color: "#fbbf24", fontWeight: 700, margin: "4px 0" }}>
         ⚡ {t(result.synergy === "surge" ? "classroom.raid.combo.surge" : "classroom.raid.combo.chain", { chain: result.comboChainCount ?? 2, bonus: result.comboBonusDamage ?? 0 })}
      </p>}
      <p className="muted">
        {t("classroom.cards.power", { n: result.power + (result.comboBonusDamage ?? 0) })}
        {result.rider === "scout" ? ` · ${t("classroom.cards.scoutRider")}` : result.rider === "summon" ? ` · ${t("classroom.cards.summonRider")}` : ""}
        {result.shieldGranted ? ` · ${t("classroom.cards.shieldRider")}` : ""}
         {result.healingGranted ? ` · Восстановлено выносливости: ${result.healingGranted}` : ""}
         {result.cardSignature ? ` · 🔐 Подпись Ed25519 обновлена (${result.cardSignature.slice(0, 10)}…)` : ""}
      </p>
      <GameButton variant="primary" icon="arrow" onClick={() => { closeActive(); onResolved(); }}>{t("classroom.player.moment.continue")}</GameButton>
    </div>}

    {!active && <>
      <section className="personal-hand" aria-labelledby="personal-hand-title">
        <div className="team-section-head">
          <div><h3 id="personal-hand-title">Личная рука</h3>{!battlefield&&<p>Универсальные карточки подходят текущей роли. Специализированные усиливают только указанные действия.</p>}</div>
          {hand.some((card) => card.resting) && <GameButton variant="quiet" icon="cards" disabled={busy} onClick={regroupHand}>{t("classroom.cards.regroup")}</GameButton>}
        </div>
        {hand.length ? <div className="vcard-cards">
          {hand.map((card) => <BattleCardButton
            key={card.id} card={card} disabled={disabled} busy={busy} verifying={verifyingCardId === card.id} onOpen={() => openCard(card)}
          />)}
        </div> : <p className="team-empty">{t("classroom.cards.empty")} {onBasicAction ? "Базовое действие роли всё ещё доступно." : ""}</p>}
      </section>

      {battlefield&&onBasicAction&&<GameButton variant="quiet" icon={ACTION_ICON[basicAction]} disabled={disabled||busy} onClick={onBasicAction}>Действие роли: {ACTION_LABEL[basicAction]} · карточка не нужна</GameButton>}
      {team && <section className="team-reserve" aria-labelledby="team-reserve-title">
        <div className="team-section-head">
          <div><h3 id="team-reserve-title">Запас команды</h3><p>Временный доступ к карточкам товарищей. Их оригинальные карточки и уровни не меняются.</p></div>
          <div className="cohesion-meter" role="meter" aria-label="Сплочённость команды" aria-valuemin={0} aria-valuemax={team.cohesionMax} aria-valuenow={team.cohesion}>
            <Icon name="heart" size={17} /><strong>{team.cohesion}/{team.cohesionMax}</strong><span>сплочённость</span>
          </div>
        </div>
        {team.reserve.length ? <div className="vcard-cards team-reserve-cards">
          {team.reserve.map((entry) => entry.card
            ? <BattleCardButton
                key={entry.entryId} card={entry.card} reserve={entry} disabled={disabled} busy={busy}
                verifying={verifyingCardId === entry.card.id} onOpen={() => openCard(entry.card!, entry)}
              />
            : <p className="team-empty" key={entry.entryId}>Карточка участника {entry.ownerName} больше недоступна.</p>)}
        </div> : <p className="team-empty">Запас пуст. Участникам нужны карточки из курса этого рейда.</p>}
        <p className="team-reserve-rule"><Icon name="insight" size={15} />Использование карточки товарища расходует {team.reserveCost} ед. сплочённости. После ошибки у владельца есть {(team.rescueWindowMs / 1000).toFixed(0)} с, чтобы помочь.</p>
      </section>}
    </>}

    {verifyModal && <div
      className="vcard-verify-modal"
      role="dialog"
      aria-label="Криптографическая проверка карточки Ed25519"
      style={{
        marginTop: "12px", padding: "14px", borderRadius: "10px", background: "rgba(15, 23, 42, 0.92)",
        border: `1px solid ${verifyModal.valid ? "#10b981" : "#ef4444"}`,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
        <strong style={{ color: verifyModal.valid ? "#34d399" : "#f87171" }}>
          {verifyModal.valid ? "Подпись верна" : "Подпись неверна"} <Hint text={verifyModal.valid ? "Форматы Ed25519 и W3C OpenBadge 3.0." : "Подпись Ed25519 не совпадает."} />
        </strong>
        <button type="button" className="link" onClick={() => setVerifyModal(null)}>Закрыть</button>
      </div>
      <Hint text={verifyModal.antiForgeryProof.noteRu} />
      <div style={{ fontSize: "11px", color: "#94a3b8", fontFamily: "monospace", wordBreak: "break-all" }}>
        <div>Идентификатор ключа: {verifyModal.keyId} (отпечаток: {verifyModal.publicKeyFingerprint})</div>
        <div>Контрольная сумма SHA-256: {verifyModal.antiForgeryProof.evidenceHash}</div>
        <div>Подпись Ed25519: {verifyModal.antiForgeryProof.signatureHex.slice(0, 48)}…</div>
      </div>
    </div>}
    {err && !active && <p className="err" role="alert">{err}</p>}
  </div>;
}
