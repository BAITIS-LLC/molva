import { CreatureArt } from "./creatureart";

/** Shared flat-vector creature art for encounters, dungeons and earned cards. */
export function BossFigure({ creatureId, size = 220, phase = 1, defeated = false, label, facing }: {
  creatureId: string; size?: number; phase?: number; defeated?: boolean; label?: string; facing?: "left";
}) {
  const currentPhase = Math.min(3, Math.max(1, Math.round(phase))) as 1 | 2 | 3;
  return <div className="boss-figure" data-boss-figure={creatureId} data-phase={phase} data-defeated={defeated}>
    <CreatureArt creatureId={creatureId} name={label} size={size} phase={currentPhase} won={defeated} label={label} facing={facing}
      className={creatureId === "dustmoth"
        ? `dust-moth phase-${currentPhase} ${defeated ? "is-won" : ""}`
        : "raid-creature-art"} />
  </div>;
}
