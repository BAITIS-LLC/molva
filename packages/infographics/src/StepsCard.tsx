import React from "react";
import type { StepsData } from "./types";
import { THEME as C } from "./theme";

const STEP_COLORS = [C.accent, C.violet, C.blue, C.green, C.orange];

export function StepsCard({ data, width = 560, height = 300 }: { data: StepsData; width?: number; height?: number }) {
  const padT = 48;
  const n = data.steps.length;
  const slotW = (width - 60) / Math.max(n, 1);
  const cy = padT + 52;
  const r = 26;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <rect width={width} height={height} fill={C.bg} />
      <text x={width / 2} y={26} textAnchor="middle" fill={C.muted} fontFamily={C.font} fontSize={14} letterSpacing={2}>
        {data.title.toUpperCase()}
      </text>
      {n > 1 && (
        <line x1={30 + slotW / 2} y1={cy} x2={width - 30 - slotW / 2} y2={cy} stroke={C.border} strokeWidth={3} />
      )}
      {data.steps.map((s, i) => {
        const x = 30 + slotW * i + slotW / 2;
        const color = STEP_COLORS[i % STEP_COLORS.length]!;
        return (
          <g key={i}>
            <circle cx={x} cy={cy} r={r} fill={C.card} stroke={color} strokeWidth={3} />
            <text x={x} y={cy + 7} textAnchor="middle" fill={C.text} fontFamily={C.font} fontSize={20} fontWeight={700}>
              {i + 1}
            </text>
            <text x={x} y={cy + r + 30} textAnchor="middle" fill={C.text} fontFamily={C.font} fontSize={15} fontWeight={600}>
              {s.label}
            </text>
            {s.desc && (
              <text x={x} y={cy + r + 52} textAnchor="middle" fill={C.muted} fontFamily={C.font} fontSize={13}>
                {s.desc}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
