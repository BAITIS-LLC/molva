import React, { useEffect, useState } from "react";
import { Hint } from "./Hint";
import { useDismiss } from "./useDismiss";
import {
  completeOnboardingStep,
  getUnifiedHud,
  seedMistakeBoss,
  syncUnifiedHudEvent,
  type OnboardingStepId,
  type UnifiedHudResponse,
} from "./api";

const PET_STAGE_LABELS: Record<string, string> = {
  egg: "яйцо",
  baby: "малыш",
  adult: "взрослый",
  legendary: "легендарный",
  sprout: "росток",
  companion: "спутник",
  guardian: "хранитель",
};

export interface UnifiedHudBarProps {
  route: string;
  signedIn: boolean;
}

export function UnifiedHudBar({ route, signedIn }: UnifiedHudBarProps) {
  const [hud, setHud] = useState<UnifiedHudResponse | null>(null);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false);
  const [showRepTooltip, setShowRepTooltip] = useState<boolean>(false);
  const [interceptDismissed, setInterceptDismissed] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [toastRu, setToastRu] = useState<string>("");

  // popovers close on outside click and Escape (useDismiss); a route change closes them too
  const repRef = useDismiss(showRepTooltip, () => setShowRepTooltip(false));
  useDismiss(showOnboarding, () => setShowOnboarding(false), "[data-onboarding-pop]");

  const refreshHud = async () => {
    try {
      const data = await getUnifiedHud();
      setHud(data);
    } catch {
      /* non-blocking HUD load */
    }
  };

  useEffect(() => {
    void refreshHud();
    setInterceptDismissed(false);
    setShowOnboarding(false);
    setShowRepTooltip(false);
  }, [route, signedIn]);

  if (!hud) return null;
  if (route === "/login") return null;

  const { wallet, petGate, onboarding } = hud;
  const isExpeditionRoute =
    route.startsWith("/raid/") || route.startsWith("/partner-missions");
  const showExpeditionInterceptor =
    isExpeditionRoute && petGate.blockingExpeditions && !interceptDismissed;

  const handleCompleteStep = async (stepId: OnboardingStepId, targetHref: string) => {
    setBusy(true);
    try {
      const res = await completeOnboardingStep(stepId);
      setHud(res.hud);
      setToastRu(
        res.alreadyCompleted
          ? "Этот шаг уже выполнен."
          : `Шаг выполнен. Открыт уровень ${res.onboarding.unlockedTier} из 4.`,
      );
      if (targetHref && location.hash !== targetHref) {
        location.hash = targetHref;
      }
    } catch {
      location.hash = targetHref;
    } finally {
      setBusy(false);
    }
  };

  // The fight is a real quiz over your own mistakes (graded on the server) — it lives on the Pets screen.
  const handleQuickBossBattle = async () => {
    location.hash = "#/alchemy-pets";
  };

  const handleQuickDemoSync = async (
    eventKind: "lesson_completed" | "sandbox_artifact_saved" | "peer_review_completed" | "mistake_recorded",
  ) => {
    setBusy(true);
    try {
      if (eventKind === "mistake_recorded") {
        await seedMistakeBoss(5, "course-math-5");
        await refreshHud();
        setToastRu("Набралось пять ошибок. Тень ошибок стала боссом-стражем.");
      } else {
        const res = await syncUnifiedHudEvent({
          eventKind,
          title:
            eventKind === "lesson_completed"
              ? "Adding fractions (Ed25519)"
              : eventKind === "sandbox_artifact_saved"
              ? "Интерактивный симулятор в мастерской"
              : "Разбор проекта однокурсника",
        });
        setHud(res.hud);
        setToastRu(res.event.summaryRu);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="unified-hud-bar"
      className="hud-bar"
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          width: "100%",
          maxWidth: 1440,
          margin: "0 auto",
        }}
      >
        {/* Left: Live Unified Wallet (Coins + Cross-Module Reputation) */}
        <div className="hud-group">
          <span
            data-testid="hud-wallet-coins"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              background: "var(--genda)",
              border: "1px solid var(--genda-deep)",
              color: "var(--on-genda)",
              padding: "4px 12px",
              borderRadius: "var(--radius-pill)",
              fontWeight: 700,
            }}
          >
            🪙 Монеты: <b>{wallet.coins}</b>
          </span>

          <div className="hud-item-wrap" ref={repRef} style={{ position: "relative" }}>
            <button
              type="button"
              className="hud-pill"
              data-testid="hud-wallet-reputation"
              aria-expanded={showRepTooltip}
              onClick={() => setShowRepTooltip((v) => !v)}
            >
              ⭐ Репутация: <b>{wallet.reputation}</b> {showRepTooltip ? "▴" : "▾"}
            </button>
            {showRepTooltip && (
              <div
                data-testid="hud-reputation-breakdown"
                style={{
                  position: "absolute",
                  top: "calc(100% + 6px)",
                  left: 0,
                  zIndex: 60,
                  minWidth: 270,
                  background: "var(--surface)",
                  border: "1.5px solid var(--mor)",
                  borderRadius: "var(--radius-md)",
                  padding: 12,
                  boxShadow: "0 10px 28px rgba(0,0,0,0.22)",
                  color: "var(--neel)",
                  fontSize: 13,
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: 6, color: "var(--neel)" }}>
                  Репутация наставника (используется в алхимии и гильдии):
                </div>
                <div>Алхимия и магазин: <b>{wallet.reputationBreakdown.alchemy}</b></div>
                <div>Разбор работ: <b>+{wallet.reputationBreakdown.peerReview}</b></div>
                <div>Обмен знаниями: <b>+{wallet.reputationBreakdown.knowledgeRelay}</b></div>
                <div>Помощь отряду: <b>+{wallet.reputationBreakdown.squadHelp}</b></div>
                <div style={{ marginTop: 6, color: "var(--neel-muted)", fontSize: 13 }}>
                  Ячейки заклинаний: {wallet.maxActiveSlots} · Ранг: {wallet.shopkeeperTitleRu}
                </div>
              </div>
            )}
          </div>

          {/* Center: Dual Pets Indicator & Mistake Gatekeeper Alert */}
          <span
            data-testid="hud-pet-indicator"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              background: petGate.blockingExpeditions
                ? "color-mix(in srgb, var(--danger) 16%, var(--surface))"
                : "color-mix(in srgb, var(--success) 14%, var(--surface))",
              border: `1px solid ${
                petGate.blockingExpeditions ? "var(--danger)" : "var(--success)"
              }`,
              color: "var(--neel)",
              padding: "4px 12px",
              borderRadius: "var(--radius-pill)",
              fontWeight: 700,
            }}
          >
            🐾 Питомец <small style={{ fontWeight: 500 }}>{PET_STAGE_LABELS[petGate.masteryPetStage] ?? petGate.masteryPetStage} · ошибки {petGate.unresolvedMistakes}/{petGate.bossThreshold}</small>
          </span>

          {petGate.blockingExpeditions && (
            <span className="hud-item-wrap">
              <button
                type="button"
                className="hud-pill"
                data-testid="hud-mistake-boss-alert-btn"
                onClick={() => {
                  location.hash = "#/alchemy-pets";
                }}
                style={{
                  background: "var(--mor)",
                  color: "var(--on-mor)",
                  borderColor: "var(--danger)",
                }}
              >
                ⚔️ В бой
              </button>
            </span>
          )}
        </div>

        {/* Right: progressive onboarding (first 5 minutes) toggle */}
        <div className="hud-item-wrap" data-onboarding-pop="">
          <button
            type="button"
            className="hud-pill hud-pill-accent"
            data-testid="hud-onboarding-toggle"
            aria-expanded={showOnboarding}
            onClick={() => setShowOnboarding((v) => !v)}
          >
            🧭 Шаги {onboarding.completedSteps.length}/4 {showOnboarding ? "▴" : "▾"}
          </button>
        </div>
      </div>

      {toastRu && (
        <div
          data-testid="hud-toast"
          style={{
            maxWidth: 1440,
            margin: "6px auto 0",
            padding: "5px 10px",
            borderRadius: "var(--radius-sm)",
            background: "var(--night-sky)",
            border: "1px solid var(--hairline)",
            color: "var(--on-night)",
            fontSize: 13,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{toastRu}</span>
          <button
            type="button"
            onClick={() => setToastRu("")}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--on-night-muted)",
              cursor: "pointer",
              fontSize: 13,
            }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Collapsible 4-Step Progressive Onboarding Checklist & Cross-Loop Quick Sync */}
      {showOnboarding && (
        <div
          data-onboarding-pop=""
          data-testid="hud-onboarding-drawer"
          style={{
            maxWidth: 1440,
            margin: "10px auto 4px",
            padding: 12,
            borderRadius: "var(--radius-md)",
            background: "var(--night-sky)",
            border: "1px solid var(--hairline)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
              marginBottom: 10,
            }}
          >
            <div>
              <strong style={{ color: "var(--on-night)" }}>Знакомство с платформой · {onboarding.progressPct}%</strong>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                data-testid="hud-sync-lesson-btn"
                disabled={busy}
                onClick={() => void handleQuickDemoSync("lesson_completed")}
                style={{
                  background: "var(--night-sky)",
                  color: "var(--on-night)",
                  border: "1px solid var(--mor)",
                  borderRadius: "var(--radius-sm)",
                  padding: "3px 8px",
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                Урок
              </button>
              <button
                type="button"
                data-testid="hud-sync-sandbox-btn"
                disabled={busy}
                onClick={() => void handleQuickDemoSync("sandbox_artifact_saved")}
                style={{
                  background: "var(--night-sky)",
                  color: "var(--on-night)",
                  border: "1px solid var(--rani)",
                  borderRadius: "var(--radius-sm)",
                  padding: "3px 8px",
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                Мастерская
              </button>
              <button
                type="button"
                data-testid="hud-sync-review-btn"
                disabled={busy}
                onClick={() => void handleQuickDemoSync("peer_review_completed")}
                style={{
                  background: "var(--night-sky)",
                  color: "var(--on-night)",
                  border: "1px solid var(--genda)",
                  borderRadius: "var(--radius-sm)",
                  padding: "3px 8px",
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                Разбор
              </button>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              gap: 10,
            }}
          >
            {onboarding.steps.map((step) => (
              <div
                key={step.id}
                data-testid={`onboarding-step-${step.id}`}
                style={{
                  padding: 10,
                  borderRadius: "var(--radius-sm)",
                  background: "var(--night-sky)",
                  border: `1px solid ${
                    step.completed
                      ? "rgba(16, 185, 129, 0.5)"
                      : step.unlocked
                      ? "rgba(99, 102, 241, 0.45)"
                      : "rgba(71, 85, 105, 0.35)"
                  }`,
                  opacity: step.unlocked ? 1 : 0.65,
                }}
              >
                <div style={{ fontWeight: 700, color: "var(--on-night)", marginBottom: 4 }}>
                  {step.completed ? "✅ " : step.unlocked ? "🟢 " : "🔒 "}
                  {step.titleRu}
                </div>
                {step.descriptionRu ? <Hint text={step.descriptionRu} /> : null}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ color: "var(--on-night)", fontSize: 13 }}>
                    +{step.rewardCoins} 🪙 · +{step.rewardReputation} 🌟
                  </span>
                  <button
                    type="button"
                    data-testid={`onboarding-action-${step.id}`}
                    disabled={busy}
                    onClick={() => void handleCompleteStep(step.id, step.targetHref)}
                    style={{
                      background: "var(--mor)",
                      color: "var(--on-mor)",
                      border: "none",
                      borderRadius: "var(--radius-sm)",
                      padding: "4px 10px",
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {step.completed ? "Открыть" : "Далее"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Mistake-Boss Expedition Interceptor when navigating to #/raid/ or #/partner-missions */}
      {showExpeditionInterceptor && (
        <div
          data-testid="mistake-boss-expedition-interceptor"
          style={{
            maxWidth: 1440,
            margin: "10px auto 2px",
            padding: "12px 16px",
            borderRadius: "var(--radius-md)",
            background: "var(--night-sky)",
            border: "2px solid var(--danger)",
            color: "var(--on-night)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontWeight: 800, fontSize: 15, color: "var(--on-night)" }}>
              Экспедиции закрыты <Hint text={`Босс ошибок: ${petGate.unresolvedMistakes}/${petGate.bossThreshold}. Пока его не победить, питомец ослаблен, а рейды и командные экспедиции недоступны.`} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              data-testid="interceptor-quick-fight-btn"
              disabled={busy}
              onClick={() => void handleQuickBossBattle()}
              style={{
                background: "var(--danger)",
                color: "var(--on-mor)",
                border: "1px solid var(--hairline)",
                borderRadius: "var(--radius-sm)",
                padding: "6px 12px",
                fontWeight: 700,
                fontSize: 13,
                cursor: "pointer",
              }}
              >
                Победить
              </button>
            <a
              href="#/alchemy-pets"
              data-testid="interceptor-goto-pets-link"
              style={{
                background: "var(--night-sky)",
                color: "var(--on-night)",
                border: "1px solid var(--hairline)",
                borderRadius: "var(--radius-sm)",
                padding: "6px 12px",
                fontWeight: 700,
                fontSize: 13,
                textDecoration: "none",
              }}
            >
              Питомцы
            </a>
            <button
              type="button"
              data-testid="interceptor-dismiss-btn"
              onClick={() => setInterceptDismissed(true)}
              style={{
                background: "transparent",
                color: "var(--on-night)",
                border: "1px solid var(--hairline)",
                borderRadius: "var(--radius-sm)",
                padding: "6px 10px",
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              Скрыть
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
