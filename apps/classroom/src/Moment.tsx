/**
 * Short celebration animations (Lottie) for moments that are the same for every
 * learner: a boss beaten, a lesson finished, the hero levelling up, a card going
 * up a level. The hero and creatures stay procedural SVG (they are built from
 * each learner's look and gear; a fixed animation could not cover that).
 *
 * Cost control for slow phones and metered data:
 * - the player (lottie light, canvas renderer, ~54 KB gzip) and the animation
 *   (1–3 KB gzip) load only when a moment fires, never with the page;
 * - nothing plays with "reduce motion" or the browser's data saver: a still
 *   badge is shown instead;
 * - one moment at a time; the canvas is destroyed when the animation ends.
 */
import { useEffect, useRef, useState } from "react";
import { useArtStyle } from "./artStyle";
import { Icon, type IconName } from "./icons";

export type MomentKind = "victory" | "levelup" | "cardup";
const LOADERS: Record<string, () => Promise<{ default: unknown }>> = {
  "kids-victory": () => import("./moments/kids-victory.json"),
  "kids-levelup": () => import("./moments/kids-levelup.json"),
  "kids-cardup": () => import("./moments/kids-cardup.json"),
  "teen-victory": () => import("./moments/teen-victory.json"),
  "teen-levelup": () => import("./moments/teen-levelup.json"),
  "teen-cardup": () => import("./moments/teen-cardup.json"),
};
const STILL: Record<MomentKind, IconName> = { victory: "crown", levelup: "star", cardup: "cards" };

export function motionAllowed(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !conn?.saveData;
}

let busy = false; // one moment on screen at a time

export function Moment({ kind, size = 260, onDone }: { kind: MomentKind; size?: number; onDone?: () => void }) {
  const style = useArtStyle();
  const box = useRef<HTMLDivElement>(null);
  const [still, setStill] = useState(() => !motionAllowed());
  useEffect(() => {
    if (still || busy) { if (busy) setStill(true); const t = window.setTimeout(() => onDone?.(), 1600); return () => window.clearTimeout(t); }
    busy = true;
    let anim: { destroy(): void; addEventListener(e: string, f: () => void): void } | null = null;
    let cancelled = false;
    Promise.all([import("lottie-web/build/player/lottie_light_canvas"), LOADERS[`${style}-${kind}`]!()])
      .then(([lottie, data]) => {
        if (cancelled || !box.current) return;
        anim = lottie.default.loadAnimation({
          container: box.current, renderer: "canvas", loop: false, autoplay: true, animationData: data.default,
          rendererSettings: { clearCanvas: true, progressiveLoad: false, preserveAspectRatio: "xMidYMid meet" },
        }) as unknown as typeof anim;
        anim!.addEventListener("complete", () => { anim?.destroy(); anim = null; busy = false; onDone?.(); });
      })
      .catch(() => { busy = false; setStill(true); });
    return () => { cancelled = true; anim?.destroy(); busy = false; };
  }, [kind, style, still]);
  if (still) return <div className={`moment-still moment-${kind}`} aria-hidden="true"><Icon name={STILL[kind]} size={Math.round(size / 4)} /></div>;
  return <div ref={box} className={`moment-anim moment-${kind}`} style={{ width: size, height: size }} aria-hidden="true" data-testid={`moment-${kind}`} />;
}
