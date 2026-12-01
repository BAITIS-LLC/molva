import { useEffect, useState } from "react";
import { useI18n } from "@saitory/i18n/react";
import { GameButton } from "./game";
import { Icon } from "./icons";
import { Hint } from "./Hint";

export interface PublicMatchingMechanic {
  type: "matching";
  left: string[];
  right: string[];
  hint?: string;
}

export interface PublicOrderMechanic {
  type: "order";
  items: string[];
  hint?: string;
}

export interface PublicClozeMechanic {
  type: "cloze";
  template: string;
  tokens: string[];
  blankCount?: number;
  hint?: string;
}

export interface PublicExplorableMechanic {
  type: "explorable";
  paramLabel: string;
  outputLabel: string;
  unit?: string;
  min: number;
  max: number;
  step: number;
  initial: number;
  target: number;
  tolerance?: number;
  curve?: "linear" | "saturation" | "resonance";
  hint?: string;
}

export type PublicMomentMechanic =
  | PublicMatchingMechanic
  | PublicOrderMechanic
  | PublicClozeMechanic
  | PublicExplorableMechanic;

export function computeExplorableOutput(m: PublicExplorableMechanic, x: number): number {
  const span = Math.max(1e-6, m.max - m.min);
  const norm = Math.max(0, Math.min(1, (x - m.min) / span));
  if (m.curve === "saturation") {
    return Math.round(((1 - Math.exp(-3.2 * norm)) / (1 - Math.exp(-3.2))) * 100);
  }
  if (m.curve === "resonance") {
    const tNorm = (m.target - m.min) / span;
    const d = (norm - tNorm) / 0.28;
    return Math.round(Math.exp(-d * d) * 100);
  }
  return Math.round(norm * 100);
}

export function MomentMechanicView({
  mechanic,
  onSubmit,
  showHint = false,
}: {
  mechanic: PublicMomentMechanic;
  onSubmit: (mechanicAnswer: unknown) => void;
  showHint?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className={`mech-box mech-${mechanic.type}`} data-testid={`mechanic-${mechanic.type}`}>
      {mechanic.type === "matching" && <MatchingView mechanic={mechanic} onSubmit={onSubmit} />}
      {mechanic.type === "order" && <OrderView mechanic={mechanic} onSubmit={onSubmit} />}
      {mechanic.type === "cloze" && <ClozeView mechanic={mechanic} onSubmit={onSubmit} />}
      {mechanic.type === "explorable" && <ExplorableView mechanic={mechanic} onSubmit={onSubmit} />}
      {showHint && mechanic.hint && (
        <p className="scaffold-hint" data-testid="mechanic-scaffold-hint">
          <Icon name="insight" size={16} /> <span>{t("classroom.player.scaffoldHint")}: {mechanic.hint}</span>
        </p>
      )}
    </div>
  );
}

function MatchingView({
  mechanic,
  onSubmit,
}: {
  mechanic: PublicMatchingMechanic;
  onSubmit: (ans: number[]) => void;
}) {
  const { t } = useI18n();
  const [selectedLeft, setSelectedLeft] = useState<number>(0);
  const [pairs, setPairs] = useState<(number | null)[]>(() => mechanic.left.map(() => null));

  useEffect(() => {
    setSelectedLeft(0);
    setPairs(mechanic.left.map(() => null));
  }, [mechanic]);

  const assignRight = (rIdx: number) => {
    setPairs((prev) => {
      const next = prev.map((v, i) => (v === rIdx && i !== selectedLeft ? null : v));
      next[selectedLeft] = rIdx;
      const nextEmpty = next.findIndex((v) => v === null);
      if (nextEmpty >= 0) setSelectedLeft(nextEmpty);
      return next;
    });
  };

  const allPaired = pairs.every((p) => p !== null);

  return (
    <div className="mech-matching">
      <Hint text={t("classroom.player.mechanic.matchingHelp")} />
      <div className="mech-match-cols">
        <div className="mech-col">
          {mechanic.left.map((item, lIdx) => {
            const pairedR = pairs[lIdx];
            return (
              <button
                key={lIdx}
                type="button"
                className={`opt mech-item ${selectedLeft === lIdx ? "sel" : ""}`}
                data-testid={`match-left-${lIdx}`}
                onClick={() => setSelectedLeft(lIdx)}
              >
                <span className="mech-tag">#{lIdx + 1}</span>
                <span>{item}</span>
                {pairedR !== null && pairedR !== undefined && (
                  <span className="mech-pair-pill">→ {mechanic.right[pairedR]}</span>
                )}
              </button>
            );
          })}
        </div>
        <div className="mech-col">
          {mechanic.right.map((item, rIdx) => {
            const ownerLeft = pairs.findIndex((p) => p === rIdx);
            return (
              <button
                key={rIdx}
                type="button"
                className={`opt mech-item ${ownerLeft >= 0 ? "paired" : ""}`}
                data-testid={`match-right-${rIdx}`}
                onClick={() => assignRight(rIdx)}
              >
                {ownerLeft >= 0 && <span className="mech-tag">#{ownerLeft + 1}</span>}
                <span>{item}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="row" style={{ marginTop: 10, gap: 8 }}>
        <GameButton
          variant="primary"
          icon="tick"
          disabled={!allPaired}
          onClick={() => allPaired && onSubmit(pairs as number[])}
        >
          {t("classroom.player.mechanic.check")}
        </GameButton>
        <button
          type="button"
          className="ghost"
          onClick={() => {
            setPairs(mechanic.left.map(() => null));
            setSelectedLeft(0);
          }}
        >
          {t("classroom.player.mechanic.reset")}
        </button>
      </div>
    </div>
  );
}

function OrderView({
  mechanic,
  onSubmit,
}: {
  mechanic: PublicOrderMechanic;
  onSubmit: (ans: number[]) => void;
}) {
  const { t } = useI18n();
  const [order, setOrder] = useState<number[]>(() => mechanic.items.map((_, i) => i));

  useEffect(() => {
    setOrder(mechanic.items.map((_, i) => i));
  }, [mechanic]);

  const move = (pos: number, delta: -1 | 1) => {
    const target = pos + delta;
    if (target < 0 || target >= order.length) return;
    setOrder((prev) => {
      const next = [...prev];
      const tmp = next[pos]!;
      next[pos] = next[target]!;
      next[target] = tmp;
      return next;
    });
  };

  return (
    <div className="mech-order">
      <Hint text={t("classroom.player.mechanic.orderHelp")} />
      <ol className="mech-order-list">
        {order.map((itemIdx, pos) => (
          <li key={itemIdx} className="mech-order-row" data-testid={`order-row-${pos}`}>
            <span className="mech-step-num">{pos + 1}</span>
            <span className="mech-step-txt">{mechanic.items[itemIdx]}</span>
            <span className="mech-step-btns">
              <button
                type="button"
                className="ghost mech-arrow"
                disabled={pos === 0}
                aria-label={t("classroom.player.mechanic.moveUp")}
                data-testid={`order-up-${pos}`}
                onClick={() => move(pos, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="ghost mech-arrow"
                disabled={pos === order.length - 1}
                aria-label={t("classroom.player.mechanic.moveDown")}
                data-testid={`order-down-${pos}`}
                onClick={() => move(pos, 1)}
              >
                ↓
              </button>
            </span>
          </li>
        ))}
      </ol>
      <div className="row" style={{ marginTop: 10 }}>
        <GameButton variant="primary" icon="tick" onClick={() => onSubmit(order)}>
          {t("classroom.player.mechanic.check")}
        </GameButton>
      </div>
    </div>
  );
}

function ClozeView({
  mechanic,
  onSubmit,
}: {
  mechanic: PublicClozeMechanic;
  onSubmit: (ans: number[]) => void;
}) {
  const { t } = useI18n();
  const parts = mechanic.template.split(/(\[___\])/g);
  const blankCount = mechanic.blankCount ?? (mechanic.template.match(/\[___\]/g)?.length ?? 1);
  const [filled, setFilled] = useState<(number | null)[]>(() => new Array(blankCount).fill(null));

  useEffect(() => {
    setFilled(new Array(blankCount).fill(null));
  }, [mechanic, blankCount]);

  const pickToken = (tokIdx: number) => {
    setFilled((prev) => {
      const emptySlot = prev.findIndex((v) => v === null);
      const slot = emptySlot >= 0 ? emptySlot : prev.length - 1;
      const next = [...prev];
      next[slot] = tokIdx;
      return next;
    });
  };

  const clearSlot = (slotIdx: number) => {
    setFilled((prev) => prev.map((v, i) => (i === slotIdx ? null : v)));
  };

  let slotCursor = 0;
  const allFilled = filled.every((v) => v !== null);

  return (
    <div className="mech-cloze">
      <Hint text={t("classroom.player.mechanic.clozeHelp")} />
      <div className="mech-cloze-sentence">
        {parts.map((part, idx) => {
          if (part !== "[___]") return <span key={idx}>{part}</span>;
          const sIdx = slotCursor++;
          const tokIdx = filled[sIdx];
          return (
            <button
              key={idx}
              type="button"
              className={`mech-blank ${tokIdx !== null && tokIdx !== undefined ? "filled" : ""}`}
              data-testid={`cloze-slot-${sIdx}`}
              onClick={() => clearSlot(sIdx)}
            >
              {tokIdx !== null && tokIdx !== undefined ? mechanic.tokens[tokIdx] : "___"}
            </button>
          );
        })}
      </div>
      <div className="chips" style={{ marginTop: 10 }}>
        {mechanic.tokens.map((tok, tokIdx) => (
          <button
            key={tokIdx}
            type="button"
            className={`chip ${filled.includes(tokIdx) ? "sel" : ""}`}
            data-testid={`cloze-token-${tokIdx}`}
            onClick={() => pickToken(tokIdx)}
          >
            {tok}
          </button>
        ))}
      </div>
      <div className="row" style={{ marginTop: 10, gap: 8 }}>
        <GameButton
          variant="primary"
          icon="tick"
          disabled={!allFilled}
          onClick={() => allFilled && onSubmit(filled as number[])}
        >
          {t("classroom.player.mechanic.check")}
        </GameButton>
        <button
          type="button"
          className="ghost"
          onClick={() => setFilled(new Array(blankCount).fill(null))}
        >
          {t("classroom.player.mechanic.reset")}
        </button>
      </div>
    </div>
  );
}

function ExplorableView({
  mechanic,
  onSubmit,
}: {
  mechanic: PublicExplorableMechanic;
  onSubmit: (ans: number) => void;
}) {
  const { t } = useI18n();
  const [val, setVal] = useState<number>(mechanic.initial);

  useEffect(() => {
    setVal(mechanic.initial);
  }, [mechanic]);

  const tol = mechanic.tolerance ?? mechanic.step;
  const inTarget = Math.abs(val - mechanic.target) <= tol + 1e-9;
  const outPct = computeExplorableOutput(mechanic, val);
  const span = Math.max(1e-6, mechanic.max - mechanic.min);
  const xPos = (v: number) => Math.round(24 + ((v - mechanic.min) / span) * 232);
  const yPos = (v: number) => Math.round(92 - (computeExplorableOutput(mechanic, v) / 100) * 68);

  const samplePts: string[] = [];
  for (let i = 0; i <= 24; i++) {
    const sv = mechanic.min + (span * i) / 24;
    samplePts.push(`${i === 0 ? "M" : "L"}${xPos(sv)} ${yPos(sv)}`);
  }

  const targetLeft = xPos(Math.max(mechanic.min, mechanic.target - Math.max(tol, mechanic.step * 0.5)));
  const targetRight = xPos(Math.min(mechanic.max, mechanic.target + Math.max(tol, mechanic.step * 0.5)));

  return (
    <div className="mech-explorable">
      <Hint text={t("classroom.player.mechanic.explorableHelp")} />
      <div className="mech-gauge-wrap">
        <svg className="mech-gauge-svg" viewBox="0 0 280 110" role="img" aria-label={mechanic.outputLabel}>
          <rect x="20" y="16" width="240" height="82" rx="8" fill="rgba(255,255,255,0.04)" stroke="currentColor" strokeOpacity="0.2" />
          <rect
            x={targetLeft}
            y="18"
            width={Math.max(8, targetRight - targetLeft)}
            height="78"
            rx="4"
            fill="rgba(46, 204, 113, 0.22)"
          />
          <path d={samplePts.join(" ")} fill="none" stroke="currentColor" strokeWidth="2.2" />
          <circle
            cx={xPos(val)}
            cy={yPos(val)}
            r="6.5"
            fill={inTarget ? "#2ecc71" : "#f5a623"}
            stroke="#fff"
            strokeWidth="1.8"
          />
        </svg>
        <div className="row" style={{ justifyContent: "space-between", fontSize: 13 }}>
          <span>
            <b>{mechanic.paramLabel}:</b> {val}
            {mechanic.unit ? ` ${mechanic.unit}` : ""}
          </span>
          <span>
            <b>{mechanic.outputLabel}:</b> {outPct}%
          </span>
        </div>
      </div>

      <div className="row" style={{ alignItems: "center", gap: 8, marginTop: 8 }}>
        <input
          type="range"
          min={mechanic.min}
          max={mechanic.max}
          step={mechanic.step}
          value={val}
          aria-label={mechanic.paramLabel}
          data-testid="explorable-slider"
          style={{ flex: 1 }}
          onChange={(e) => setVal(Number(e.target.value))}
        />
        <span className={`mech-target-badge ${inTarget ? "ok" : ""}`} data-testid="explorable-target-state">
          {inTarget ? t("classroom.player.mechanic.inTarget") : t("classroom.player.mechanic.tunePrompt")}
        </span>
      </div>

      <div className="row" style={{ marginTop: 10 }}>
        <GameButton variant="primary" icon="tick" onClick={() => onSubmit(val)}>
          {t("classroom.player.mechanic.check")}
        </GameButton>
      </div>
    </div>
  );
}
