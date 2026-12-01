import React from "react";
import type { SchemeData } from "./types";
import { THEME as C } from "./theme";

/** Column = longest path from a source node → layered left→right layout. */
function columns(nodes: SchemeData["nodes"], edges: SchemeData["edges"]): Map<string, number> {
  const col = new Map<string, number>();
  const targets = new Set(edges.map(([, t]) => t));
  const queue = nodes.filter((n) => !targets.has(n.id)).map((n) => n.id);
  for (const id of queue) col.set(id, 0);
  let guard = nodes.length * 4;
  while (queue.length && guard-- > 0) {
    const id = queue.shift()!;
    for (const [f, t] of edges) {
      if (f !== id) continue;
      const next = Math.max(col.get(t) ?? 0, (col.get(id) ?? 0) + 1);
      if (next !== col.get(t)) {
        col.set(t, next);
        queue.push(t);
      }
    }
  }
  for (const n of nodes) if (!col.has(n.id)) col.set(n.id, 0);
  return col;
}

export function SchemeCard({ data, width = 560, height = 300 }: { data: SchemeData; width?: number; height?: number }) {
  const padT = 44;
  const cols = columns(data.nodes, data.edges);
  const nCols = Math.max(...cols.values(), 0) + 1;
  const colW = (width - 60) / nCols;
  const byCol = new Map<number, SchemeData["nodes"]>();
  for (const n of data.nodes) {
    const c = cols.get(n.id)!;
    if (!byCol.has(c)) byCol.set(c, []);
    byCol.get(c)!.push(n);
  }
  const pos = new Map<string, { x: number; y: number }>();
  const boxW = Math.min(colW - 46, 170);
  const boxH = 64;
  for (const [c, ns] of byCol) {
    const totalH = ns.length * boxH + (ns.length - 1) * 26;
    const y0 = padT + Math.max(0, (height - padT - totalH) / 2);
    ns.forEach((n, i) => {
      pos.set(n.id, { x: 30 + c * colW + (colW - boxW) / 2, y: y0 + i * (boxH + 26) });
    });
  }
  const cx = (id: string) => pos.get(id)!;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <rect width={width} height={height} fill={C.bg} />
      <defs>
        <marker id="arr" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
          <path d="M0 0 L8 4 L0 8 Z" fill={C.accent} />
        </marker>
      </defs>
      <text x={width / 2} y={24} textAnchor="middle" fill={C.muted} fontFamily={C.font} fontSize={14} letterSpacing={2}>
        {data.title.toUpperCase()}
      </text>
      {data.edges.map(([f, t], i) => {
        const a = cx(f);
        const b = cx(t);
        if (!a || !b) return null;
        const x1 = a.x + boxW;
        const y1 = a.y + boxH / 2;
        const x2 = b.x - 6;
        const y2 = b.y + boxH / 2;
        const mx = (x1 + x2) / 2;
        return (
          <path
            key={i}
            d={`M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`}
            fill="none"
            stroke={C.accent}
            strokeWidth={2}
            markerEnd="url(#arr)"
          />
        );
      })}
      {data.nodes.map((n, i) => {
        const p = pos.get(n.id);
        if (!p) return null;
        const accent = i === 0 || i === data.nodes.length - 1;
        return (
          <g key={n.id}>
            <rect
              x={p.x}
              y={p.y}
              width={boxW}
              height={boxH}
              rx={8}
              fill={C.card}
              stroke={accent ? C.accent : C.border}
              strokeWidth={2}
            />
            <text
              x={p.x + boxW / 2}
              y={p.y + boxH / 2 + 5}
              textAnchor="middle"
              fill={C.dim}
              fontFamily={C.font}
              fontSize={15}
            >
              {n.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
