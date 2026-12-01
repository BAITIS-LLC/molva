import { useEffect, useState } from "react";
import { useI18n } from "@saitory/i18n/react";
import { get } from "./api";
import { GameButton } from "./game";
import { Raid } from "./Raid";

type LessonRaid = { id: string; courseId: string; title: string; open: boolean; won: boolean };

export function LessonBattle({ cid, active, onEnter, onLeave, disabled }: {
  cid: string; active: boolean; onEnter: () => void; onLeave: () => void; disabled: boolean;
}) {
  const { t } = useI18n();
  const [raids, setRaids] = useState<LessonRaid[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    get<{ raids: LessonRaid[] }>("/me/raids").then((r) => {
      if (cancelled) return;
      setRaids(r.raids.filter((raid) => raid.courseId === cid && (raid.open || raid.won)));
      setStatus("ready");
    }).catch(() => { if (!cancelled) setStatus("error"); });
    return () => { cancelled = true; };
  }, [cid, retry]);

  if (active && selected) return <section className="lesson-battle" aria-label={t("classroom.battle.title")}>
    <div className="lesson-battle-bar">
      <div><b>{t("classroom.battle.title")}</b><p>{t("classroom.battle.paused")}</p></div>
      <GameButton variant="quiet" onClick={onLeave}>{t("classroom.battle.return")}</GameButton>
    </div>
    <Raid key={selected} id={selected} embedded />
  </section>;

  if (status === "loading") return <p className="muted" role="status">{t("classroom.battle.loading")}</p>;
  if (status === "error") return <div className="row"><p role="status">{t("classroom.battle.error")}</p>
    <GameButton variant="quiet" onClick={() => setRetry((n) => n + 1)}>{t("classroom.battle.retry")}</GameButton></div>;
  if (!raids.length) return null;
  return <section className="lesson-battle-invite">
    <div><b>{t("classroom.battle.title")}</b><p>{t("classroom.battle.intro")}</p></div>
    {raids.map((raid) => <GameButton key={raid.id} variant="hero" icon="swords" disabled={disabled}
      reason={disabled ? t("classroom.battle.finishQuestion") : undefined}
      onClick={() => { setSelected(raid.id); onEnter(); }}>{raid.title}</GameButton>)}
  </section>;
}
