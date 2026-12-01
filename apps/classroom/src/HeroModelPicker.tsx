import { useArtStyle } from "./artStyle";
import { useState } from "react";
import { put } from "./api";
import { ApprovedFigure } from "./ApprovedArt";
import type { PortraitLook } from "./heroart";
export function HeroModelPicker({ look, onSaved }: { look: PortraitLook; onSaved: (look: PortraitLook) => void }) {
  const style = useArtStyle();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const choose = async (model: "scout" | "mage" | "custom") => {
    setBusy(true); setError("");
    try { const r = await put<{ hero: { look: PortraitLook } }>("/me/hero", { look: { ...look, model } }); onSaved(r.hero.look); }
    catch { setError("Не удалось сохранить героя. Повторите выбор."); }
    finally { setBusy(false); }
  };
  if (style !== "teen") return null;
  return <fieldset disabled={busy} style={{ minWidth: 0 }}><legend>Образ героя</legend><div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
    {([['scout','Разведчик'],['mage','Волшебница']] as const).map(([model,label]) => <button key={model} type="button" aria-pressed={(look.model ?? 'scout') === model} onClick={() => void choose(model)}><ApprovedFigure model={model} size={64} /><span>{label}</span></button>)}
    <button type="button" aria-pressed={look.model === 'custom'} onClick={() => void choose('custom')}>Настраиваемый образ</button>
  </div><p>Оружие, щит и головной убор видны на герое, цвет одежды и тон кожи берутся из настроек героя. Свойства экипировки действуют для любого образа.</p>{error && <p role="alert">{error}</p>}</fieldset>;
}
