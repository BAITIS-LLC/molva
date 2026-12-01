import { useEffect } from "react";
import { Moment } from "./Moment";
import { useI18n } from "@saitory/i18n/react";
import { GameButton, XPBar } from "./game";
import { Icon } from "./icons";
import { playSfx } from "./sfx";
import { Hint } from "./Hint";

export interface VictoryModalProps {
  open: boolean;
  lessonTitle: string;
  xpEarned: number;
  maxCombo: number;
  quizScore?: number | null;
  totalXp?: number;
  level?: number;
  into?: number;
  toNext?: number;
  nextLessonTitle?: string | null;
  onNextLesson?: () => void;
  onOpenRaid?: () => void;
  onOpenHeroMap?: () => void;
  onClose: () => void;
}

export function comboMultiplierFor(streak: number): number {
  if (streak >= 4) return 3;
  if (streak === 3) return 2;
  if (streak === 2) return 1.5;
  return 1;
}

export function VictoryModal({
  open,
  lessonTitle,
  xpEarned,
  maxCombo,
  quizScore,
  totalXp = 0,
  level = 1,
  into,
  toNext,
  nextLessonTitle,
  onNextLesson,
  onOpenRaid,
  onOpenHeroMap,
  onClose,
}: VictoryModalProps) {
  const { t } = useI18n();

  useEffect(() => {
    if (open) {
      playSfx("victory");
    }
  }, [open]);

  if (!open) return null;

  const mult = comboMultiplierFor(maxCombo);
  const barXp = into ?? (totalXp % 100);
  const barTarget = toNext ?? 100;

  return (
    <div
      className="victory-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("classroom.player.victoryTitle")}
      data-testid="victory-modal"
    >
      <div className="victory-card">
        <div className="moment-overlay moment-top"><Moment kind="victory" size={240} /></div>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <span className="victory-badge">
            <Icon name="crown" size={18} /> {t("classroom.player.victoryTitle")}
          </span>
          {mult > 1 && (
            <span className="combo-badge" data-testid="victory-combo-badge">
              <Icon name="flame" size={16} /> {t("classroom.player.victoryComboMax", { mult: String(mult) })}
            </span>
          )}
        </div>

        <h2 className="victory-title">{lessonTitle}</h2>

        <div className="victory-stats-grid">
          <div className="victory-stat-box" data-testid="victory-xp-box">
            <div className="muted" style={{ fontSize: 13 }}>{t("classroom.player.victoryXpLabel")}</div>
            <div className="victory-stat-val">
              <Icon name="gem" size={18} /> +{xpEarned} XP
            </div>
          </div>

          <div className="victory-stat-box">
            <div className="muted" style={{ fontSize: 13 }}>{t("classroom.player.comboStreakLabel")}</div>
            <div className="victory-stat-val">
              <Icon name="bolt" size={18} /> x{mult}
            </div>
          </div>

          {quizScore !== undefined && quizScore !== null && (
            <div className="victory-stat-box">
              <div className="muted" style={{ fontSize: 13 }}>{t("classroom.player.victoryQuizScore")}</div>
              <div className="victory-stat-val">
                <Icon name="tick" size={18} /> {Math.round(quizScore * 100)}%
              </div>
            </div>
          )}
        </div>

        <div style={{ margin: "14px 0" }}>
          <XPBar level={level} xp={barXp} target={barTarget} />
        </div>

        <div className="victory-loot-banner" data-testid="victory-loot-banner">
          <Icon name="shield" size={20} />
          <span>Loot <Hint text={t("classroom.player.victoryLootHint")} /></span>
        </div>

        <div className="row" style={{ marginTop: 16, gap: 8, flexWrap: "wrap" }}>
          {onNextLesson && nextLessonTitle && (
            <GameButton
              variant="reward"
              icon="play"
              onClick={onNextLesson}
            >
              {t("classroom.player.victoryNextLesson")}: {nextLessonTitle}
            </GameButton>
          )}
          {onOpenRaid && (
            <GameButton
              variant="hero"
              icon="swords"
              onClick={onOpenRaid}
            >
              {t("classroom.player.victoryRaidBtn")}
            </GameButton>
          )}
          {onOpenHeroMap && (
            <GameButton
              variant="primary"
              icon="compass"
              onClick={onOpenHeroMap}
            >
              {t("classroom.player.victoryHeroMapBtn")}
            </GameButton>
          )}
          <button
            type="button"
            className="ghost"
            data-testid="victory-close"
            onClick={onClose}
          >
            {t("classroom.player.victoryCloseBtn")}
          </button>
        </div>
      </div>
    </div>
  );
}
