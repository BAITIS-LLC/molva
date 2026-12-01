import { useEffect, useRef } from "react";
import { mountVrmCompanion } from "@saitory/presenter3d";

/** The lesson presenter, drawn with the same pose function as the rendered video. */
export function VrmCompanion({
  playing,
  sariColor,
  borderColor,
}: {
  playing: boolean;
  sariColor?: string | undefined;
  borderColor?: string | undefined;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const speaking = useRef(playing);
  speaking.current = playing;
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    return mountVrmCompanion(el, {
      url: `${import.meta.env.BASE_URL}presenter/animebase_v4_neutral.vrm`,
      speaking: () => speaking.current,
      look: {
        ...(sariColor ? { outfit: sariColor } : {}),
        ...(borderColor ? { accessory: borderColor } : {}),
      },
    });
  }, [sariColor, borderColor]);
  return <canvas ref={canvas} data-testid="player-vrm-mesh" aria-hidden="true" />;
}
