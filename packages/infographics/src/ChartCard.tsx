import React from "react";
import type { ChartData } from "./types";
import { THEME as C } from "./theme";

export function ChartCard({ data, width = 560, height = 300 }: { data: ChartData; width?: number; height?: number }) {
  const padL = 56;
  const padB = 52;
  const padT = 40;
  const plotW = width - padL - 16;
  const plotH = height - padT - padB;
  const max = Math.max(...data.series.map((s) => s.value), 1);
  const n = data.series.length;
  const slot = plotW / Math.max(n, 1);
  const barW = Math.min(slot * 0.62, 72);

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <rect width={width} height={height} fill={C.bg} />
      <text x={width / 2} y={24} textAnchor="middle" fill={C.muted} fontFamily={C.font} fontSize={14} letterSpacing={2}>
        {data.title.toUpperCase()}
      </text>
      {/* baseline */}
      <line x1={padL} y1={padT + plotH} x2={width - 16} y2={padT + plotH} stroke={C.border} strokeWidth={2} />
      {/* gridlines at 25/50/75/100% of max */}
      {[0.25, 0.5, 0.75, 1].map((g) => (
        <g key={g}>
          <line
            x1={padL}
            y1={padT + plotH - plotH * g}
            x2={width - 16}
            y2={padT + plotH - plotH * g}
            stroke={C.border}
            strokeWidth={1}
            strokeDasharray="3 5"
          />
          <text x={padL - 8} y={padT + plotH - plotH * g + 4} textAnchor="end" fill={C.muted} fontFamily={C.font} fontSize={13}>
            {Math.round(max * g)}
            {data.unit ?? ""}
          </text>
        </g>
      ))}
      {data.series.map((s, i) => {
        const h = Math.max(2, (s.value / max) * plotH);
        const x = padL + slot * i + (slot - barW) / 2;
        const y = padT + plotH - h;
        const top = i % 3 === 0 ? C.accent : i % 3 === 1 ? C.violet : C.blue;
        return (
          <g key={i}>
            <rect x={x} y={y} width={barW} height={h} rx={8} fill={top} opacity={0.9} />
            <text x={x + barW / 2} y={y - 6} textAnchor="middle" fill={C.text} fontFamily={C.font} fontSize={13} fontWeight={600}>
              {s.value}
              {data.unit ?? ""}
            </text>
            <text x={x + barW / 2} y={padT + plotH + 20} textAnchor="middle" fill={C.dim} fontFamily={C.font} fontSize={13}>
              {s.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
