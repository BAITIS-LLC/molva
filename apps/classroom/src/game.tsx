/**
 * V-2 game components — docs/design/game/components/*. Stateless; the
 * consumer supplies all content (QuestPath keeps one local bit: which node's
 * label is expanded). No emoji (icon set only), reduced-motion
 * honoured in CSS, nothing flashes more than the README allows.
 */
import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";

/* ---------- GameButton ---------- */
export type GameButtonVariant = "primary" | "reward" | "hero" | "quiet";
export function GameButton({ variant = "primary", icon, children, disabled, reason, onClick }:
  { variant?: GameButtonVariant; icon?: IconName; children: ReactNode; disabled?: boolean; reason?: string; onClick?: () => void }) {
  return (
    <span className="gb-wrap">
      <button className={`gb gb-${variant}`} disabled={disabled} onClick={onClick}>
        {icon && <Icon name={icon} />}<span>{children}</span>
      </button>
      {disabled && reason && <span className="gb-reason">{reason}</span>}
    </span>
  );
}

/* ---------- XPBar ---------- */
export function XPBar({ level, xp, target, next, leveledUp }:
  { level: number; xp: number; target: number; next?: string; leveledUp?: boolean }) {
  const pct = Math.max(0, Math.min(100, Math.round((xp / Math.max(1, target)) * 100)));
  const fmt = (n: number) => n.toLocaleString("ru-RU");
  return (
    <div className="xpbar">
      <span className={`xpbar-kite${leveledUp ? " leveled" : ""}`} aria-label={`Уровень ${level}`}>{level}</span>
      <div className="xpbar-body">
        <div className="xpbar-track" role="progressbar" aria-label="Опыт" aria-valuenow={xp} aria-valuemin={0} aria-valuemax={target}>
          <div className="xpbar-fill" style={{ width: `${pct}%` }} />
        </div>
        <span className="xpbar-text">{fmt(xp)} / {fmt(target)} опыта{next ? ` · ${next}` : ""}</span>
      </div>
    </div>
  );
}

/* ---------- QuestPath ---------- */
export type QuestNode = {
  id: string; title: string;
  /** open = playable but not the suggested next step (V-3) */
  state: "done" | "current" | "open" | "locked" | "boss";
  reason?: string;
  /** small icon inside open/done kites, e.g. a check node (V-3) */
  icon?: IconName;
  /** extra line under the title: "Start here", "Cleared" … (V-3) */
  note?: string;
};
export type QuestArc = { id: string; title: string; story?: string; nodes: QuestNode[] };

/** Smooth cubic path through the kite points (Catmull-Rom → Bézier). */
function stringPath(pts: { x: number; y: number }[]): string {
  if (pts.length < 2) return "";
  let d = `M${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    d += ` C${(p1.x + (p2.x - p0.x) / 6).toFixed(1)} ${(p1.y + (p2.y - p0.y) / 6).toFixed(1)} ${(p2.x - (p3.x - p1.x) / 6).toFixed(1)} ${(p2.y - (p3.y - p1.y) / 6).toFixed(1)} ${p2.x} ${p2.y}`;
  }
  return d;
}

/** "0.1 · Epic Games account" → { num: "0.1", name: "Epic Games account" } (num empty when there is no ordinal). */
const splitOrdinal = (t: string): { num: string; name: string } => {
  const m = t.match(/^(\d+(?:\.\d+)?)\s*·\s*(.+)$/);
  return m ? { num: m[1]!, name: m[2]! } : { num: "", name: t };
};
/** Collapsed node name: at most three words. */
const words3 = (name: string) => {
  const w = name.split(/\s+/);
  return w.length <= 3 ? name : `${w.slice(0, 3).join(" ")}…`;
};
/** Wrap a long title into ≤2 svg label lines (greedy, ~20 chars); overflow becomes an ellipsis. */
const wrap2 = (s: string, max = 20): string[] => {
  if (s.length <= max) return [s];
  const lines: string[] = [];
  for (const w of s.split(/\s+/)) {
    const li = lines.length - 1;
    if (li >= 0 && (lines[li] === "" || `${lines[li]} ${w}`.length <= max)) lines[li] = lines[li] ? `${lines[li]} ${w}` : w;
    else if (li < 1) lines.push(w);
    else { lines[li] = `${lines[li]}…`; break; }
  }
  return lines;
};

export function QuestPath({ arcs, onLocked, onSelect, hereLabel = "Вы здесь", arcLabel = (i) => `Этап ${i}`, lockedLabel = (r) => `Закрыто: ${r}`, openHint = "открыть →" }:
  { arcs: QuestArc[]; onLocked?: (n: QuestNode) => void; onSelect?: (n: QuestNode) => void; hereLabel?: string;
    arcLabel?: (i: number) => string; lockedLabel?: (reason: string) => string; openHint?: string }) {
  // a11y (muse #133 🟠): every node is a real keyboard target — Tab focus,
  // Enter/Space acts; open nodes go to the lesson (onSelect), locked ones are
  // aria-disabled and only explain why (onLocked).
  // Labels stay short (≤3 words + the ordinal under the kite); the first click
  // expands the full title, the second goes to the lesson.
  const [openId, setOpenId] = useState<string | null>(null);
  const act = (n: QuestNode) => {
    if (n.state === "locked") { onLocked?.(n); return; }
    if (openId === n.id) { onSelect?.(n); return; }
    setOpenId(n.id);
  };
  const H = 216;
  return (
    <div className="qpath">
      {arcs.map((a, ai) => {
        // long arcs get a wider map (≈110 px per kite) so labels on the same side stay ≥2 kites apart
        const W = Math.max(640, 110 * a.nodes.length + 80), span = W - 80;
        const pts = a.nodes.map((n, i) => ({
          n,
          x: Math.round(40 + (a.nodes.length > 1 ? (span * i) / (a.nodes.length - 1) : span / 2)),
          // the route sits slightly below the middle: label blocks (up to 3 lines) must fit
          // above the highest node without the top line clipping at the viewBox edge
          y: Math.round(103 + Math.sin(i * 1.35) * 40),
        }));
        return (
          <section className="qpath-arc" key={a.id}>
            <h3 className="qpath-arc-title">{arcLabel(ai + 1)} · {a.title}</h3>
            {a.story && <p className="qpath-arc-story">{a.story}</p>}
            {/* never scaled above 1:1 — scaling made 13 px labels ~19 px and they ran over the route */}
            <div className="qpath-scroll"><svg className="qpath-map" viewBox={`0 0 ${W} ${H}`} role="img" style={{ maxWidth: W }}
              aria-label={a.nodes.map((n, i) => `${i + 1} ${n.title} ${n.state}`).join(", ")}>
              <path className="qpath-str" d={stringPath(pts)} />
              {pts.map(({ n, x, y }, i) => {
                const labelY = i % 2 === 0 ? y + 46 : y - 34;
                // edge nodes: anchor labels inward so they never run off the map (claude #133)
                const last = i === a.nodes.length - 1 && a.nodes.length > 1;
                const anchor = i === 0 && a.nodes.length > 1 ? "start" : last ? "end" : "middle";
                const lx = anchor === "start" ? -16 : anchor === "end" ? 16 : 0;
                // collapsed: ≤3-word name with the ordinal under it; expanded: the full title.
                // "You are here" is not part of the block: it always sits right under the kite.
                const { num, name } = splitOrdinal(n.title);
                const expanded = openId === n.id;
                const isCurrent = n.state === "current";
                const titleLines = expanded ? wrap2(`${num ? `${num} · ` : ""}${name}`) : [words3(name)];
                const meta = expanded ? openHint
                  : isCurrent ? ""
                  : n.state === "locked" && n.reason ? lockedLabel(n.reason)
                  : n.note && n.state !== "locked" ? n.note
                  : "";
                const lines: { text: string; cls: string }[] = [
                  ...titleLines.map((t) => ({ text: t, cls: n.state === "locked" ? "qpath-lblm" : "qpath-lbl" })),
                  ...(num && !expanded ? [{ text: num, cls: "qpath-lblm" }] : []),
                  ...(meta ? [{ text: meta, cls: "qpath-note" }] : []),
                ];
                const blockH = (lines.length - 1) * 13;
                // below-path labels grow down from labelY; above-path ones hang down to it, clear of the kite.
                // Baselines keep room for Mukta's tall ascenders above the viewBox top and descenders below.
                // "You are here" sits under the kite clear of the ring's bottom vertex (~y+30), pushing a below-path block further down.
                const hereY = 46;
                let top = labelY > y ? (isCurrent && !expanded ? Math.max(labelY, hereY + 13) : labelY) : labelY - blockH;
                top = Math.max(15, Math.min(top, H - 8 - blockH));
                return (
                  <g key={n.id} transform={`translate(${x} ${y})`} className={`qpath-node qpath-${n.state}`}
                    role="button" tabIndex={0} aria-disabled={n.state === "locked" ? true : undefined}
                    aria-expanded={n.state === "locked" ? undefined : expanded}
                    aria-label={`${n.title} — ${n.state}${n.reason ? ` (${n.reason})` : ""}`}
                    onClick={() => act(n)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(n); } }}
                    style={{ cursor: "pointer" }}>
                    {n.state === "current" && <rect className="qpath-ring" x="-21" y="-21" width="42" height="42" rx="8" transform="rotate(45)" />}
                    <rect className="qpath-kite"
                      x={n.state === "boss" ? -22 : n.state === "locked" ? -13 : -14}
                      y={n.state === "boss" ? -22 : n.state === "locked" ? -13 : -14}
                      width={n.state === "boss" ? 44 : n.state === "locked" ? 26 : 28}
                      height={n.state === "boss" ? 44 : n.state === "locked" ? 26 : 28}
                      rx="8" transform="rotate(45)" />
                    {n.state === "done" && !n.icon && <path className="qpath-tick" d="M-7 0l5 5 9-9" />}
                    {(n.state === "done" || n.state === "open") && n.icon && <g transform="translate(-8 -8) scale(0.8)"><Icon name={n.icon} size={20} /></g>}
                    {n.state === "current" && <g transform="translate(-9 -9) scale(0.9)"><Icon name="kite" size={20} /></g>}
                    {n.state === "boss" && <g transform="translate(-10 -10)"><Icon name="crown" size={20} /></g>}
                    {n.state === "locked" && <g transform="translate(-7 -8) scale(0.7)"><Icon name="lock" size={20} /></g>}
                    <title>{n.title}</title>
                    {lines.map((l, k) => (
                      <text key={k} className={l.cls} x={lx} y={top - y + k * 13} textAnchor={anchor}>{l.text}</text>
                    ))}
                    {isCurrent && !expanded && <text className="qpath-here" x={lx} y={hereY} textAnchor={anchor}>{hereLabel}</text>}
                  </g>
                );
              })}
            </svg></div>
            {/* narrow screens: the same path as a vertical list — big labels, real buttons */}
            <ol className="qpath-list">
              {a.nodes.map((n) => {
                const { num, name } = splitOrdinal(n.title);
                const expanded = openId === n.id;
                const liSub = expanded ? openHint : num;
                return (
                <li key={n.id} className={`qpath-li qpath-${n.state}`}>
                  <button type="button" className="qpath-libtn" aria-disabled={n.state === "locked" ? true : undefined}
                    aria-expanded={n.state === "locked" ? undefined : expanded} onClick={() => act(n)}>
                    <span className="qpath-likite" aria-hidden>
                      <Icon name={n.state === "done" ? (n.icon ?? "tick") : n.state === "boss" ? "crown" : n.state === "locked" ? "lock" : n.state === "current" ? "kite" : (n.icon ?? "kite")} size={16} />
                    </span>
                    <span className="qpath-litext">
                      <span className="qpath-lititle">{expanded ? n.title : words3(name)}</span>
                      {liSub && <span className="qpath-lisub">{liSub}</span>}
                      {n.state === "current" && <span className="qpath-lisub">{hereLabel}</span>}
                      {n.state === "locked" && n.reason && <span className="qpath-lisub">{lockedLabel(n.reason)}</span>}
                      {n.note && n.state !== "locked" && n.state !== "current" && <span className="qpath-lisub">{n.note}</span>}
                    </span>
                  </button>
                </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

/* ---------- CollectibleCard ---------- */
export type Rarity = "common" | "rare" | "epic" | "legendary";
/** Server card rarities (common < uncommon < rare < epic) onto the kit's four colour tiers.
 *  Only the colour is mapped — the printed label stays the server's word (see `label`). */
export const SERVER_RARITY_TIER: Record<string, Rarity> = { common: "common", uncommon: "rare", rare: "epic", epic: "legendary" };
export function CollectibleCard({ title, idea, rarity, label, picture, aiPicture, rewardGlow }:
  { title: string; idea: string; rarity: Rarity; label?: string; picture?: ReactNode; aiPicture?: boolean; rewardGlow?: boolean }) {
  return (
    <div className={`ccard rarity-${rarity}${rewardGlow ? " glow" : ""}`} tabIndex={0}>
      <div className="ccard-pic">{picture ?? <Icon name="gem" size={40} />}{aiPicture && <span className="ccard-aitag">Изображение создано ИИ</span>}</div>
      <div className="ccard-rarity">{label ?? rarity}</div>
      <div className="ccard-title">{title}</div>
      <div className="ccard-idea">{idea}</div>
    </div>
  );
}

/* ---------- HeroStats ---------- */
export type HeroStat = { name: string; icon: IconName; value: number; reason?: string };
export function HeroStats({ alias, level, avatar, stats }:
  { alias: string; level: number; avatar?: ReactNode; stats: HeroStat[] }) {
  return (
    <section className="hstats" aria-label="Характеристики героя — их видите только вы">
      <header className="hstats-head">
        <span className="hstats-avatar">{avatar ?? <Icon name="star" size={28} />}</span>
        <span><span className="hstats-name">{alias}</span><span className="hstats-level">Уровень {level}</span></span>
      </header>
      <ul className="hstats-list">
        {stats.map((s) => (
          <li key={s.name} className="hstat">
            <Icon name={s.icon} size={18} />
            <span className="hstat-name">{s.name}</span>
            <span className="hstat-value">{s.value}</span>
            {s.reason && <span className="hstat-reason">{s.reason}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
