import React from "react";
import type { AvatarSpec } from "./spec";

/** Stylized student avatar portrait — same visual family as the presenter. */
export function AvatarSvg({ spec, size = 120 }: { spec: AvatarSpec; size?: number }) {
  const hair =
    spec.hairStyle === "bun" ? (
      <>
        <circle cx={50} cy={14} r={7} fill={spec.hairColor} />
        <path d="M33 34 Q33 18 50 18 Q67 18 67 34 Z" fill={spec.hairColor} />
      </>
    ) : spec.hairStyle === "mohawk" ? (
      <path d="M45 30 L50 12 L55 30 Z" fill={spec.hairColor} />
    ) : spec.hairStyle === "bangs" ? (
      <path d="M34 32 Q34 18 50 18 Q66 18 66 32 L62 32 Q62 24 50 24 Q38 24 38 32 Z" fill={spec.hairColor} />
    ) : spec.hairStyle === "short" ? (
      <path d="M35 32 Q36 19 50 19 Q64 19 65 32 L61 32 Q61 25 50 25 Q39 25 39 32 Z" fill={spec.hairColor} />
    ) : null;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`Avatar of ${spec.name}`}>
      <circle cx={50} cy={50} r={47} fill="none" stroke="#2E2E2E" strokeWidth={3} />
      {/* head */}
      <circle cx={50} cy={38} r={17} fill={spec.skin} />
      {hair}
      {/* eyes + mouth */}
      <circle cx={44} cy={36} r={1.8} fill="#141414" />
      <circle cx={56} cy={36} r={1.8} fill="#141414" />
      <ellipse cx={50} cy={46} rx={4.5} ry={2.4} fill="#141414" />
      {/* accessory */}
      {spec.accessory === "glasses" && (
        <g stroke="#141414" strokeWidth={1.4} fill="none">
          <circle cx={44} cy={36} r={4.5} />
          <circle cx={56} cy={36} r={4.5} />
          <path d="M48.5 36 h3" />
        </g>
      )}
      {spec.accessory === "cap" && (
        <path d="M34 30 Q34 18 50 18 Q66 18 66 30 L68 30 L68 33 L32 33 L32 30 Z" fill={spec.palette} />
      )}
      {spec.accessory === "star-pin" && (
        <path d="M70 78 l1.6 3.2 3.4 .4 -2.5 2.4 .7 3.4 -3.2 -1.7 -3.1 1.7 .6 -3.4 -2.4 -2.4 3.4 -.4 Z" fill="#F29A45" />
      )}
      {spec.accessory === "headphones" && (
        <g stroke="#141414" strokeWidth={3} fill="none">
          <path d="M34 40 Q34 22 50 22 Q66 22 66 40" />
          <rect x={30} y={38} width={7} height={12} rx={3} fill="#141414" />
          <rect x={63} y={38} width={7} height={12} rx={3} fill="#141414" />
        </g>
      )}
      {/* torso */}
      <path d="M22 88 Q22 62 50 62 Q78 62 78 88 Z" fill={spec.palette} opacity={0.9} />
    </svg>
  );
}
