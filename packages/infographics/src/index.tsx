import React from "react";
import { ChartCard } from "./ChartCard";
import { SchemeCard } from "./SchemeCard";
import { StepsCard } from "./StepsCard";
import type { Infographic } from "./types";
import { THEME as C } from "./theme";

export * from "./types";
export * from "./theme";
export { ChartCard, SchemeCard, StepsCard };

export function InfographicCard({
  data,
  width = 560,
  height = 300,
}: {
  data: Infographic;
  width?: number;
  height?: number;
}) {
  if (data.type === "chart") return <ChartCard data={data} width={width} height={height} />;
  if (data.type === "scheme") return <SchemeCard data={data} width={width} height={height} />;
  return <StepsCard data={data} width={width} height={height} />;
}

/** Fallback when a name can't be resolved — never a blank screen. */
export function InfographicFallback({ args, width = 560, height = 300 }: { args: string; width?: number; height?: number }) {
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <rect x={0} y={0} width={width} height={height} rx={16} fill={C.bg} stroke={C.border} strokeDasharray="8 6" />
      <text x={width / 2} y={height / 2 - 10} textAnchor="middle" fill={C.muted} fontFamily={C.font} fontSize={15} letterSpacing={2}>
        INFOGRAPHIC
      </text>
      <text x={width / 2} y={height / 2 + 22} textAnchor="middle" fill={C.dim} fontFamily={C.font} fontSize={17}>
        {args}
      </text>
    </svg>
  );
}
