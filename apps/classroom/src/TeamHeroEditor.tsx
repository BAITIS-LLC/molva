import { ApprovedFigure } from "./ApprovedArt";
import { useArtStyle } from "./artStyle";
import { useEffect, useState, type FormEvent } from "react";
import { HeroFigure } from "./heroart";
import { Icon } from "./icons";
import type { TeamHeroAppearance, TeamHeroGearSlot, TeamHeroLook } from "./teamBattle";

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const BODY = { slim: "Стройное", sturdy: "Крепкое", tall: "Высокое" } as const;
const HAIR = { short: "Короткие", braid: "Коса", curly: "Кудрявые", turban: "Головной убор", shaved: "Бритая голова" } as const;
const COLOR = { amber: "Янтарный", teal: "Бирюзовый", crimson: "Алый", indigo: "Индиго", olive: "Оливковый" } as const;
const OUTFIT = { tunic: "Туника", robe: "Мантия", armor: "Доспехи", explorer: "Исследователь" } as const;
const EXPRESSION = { neutral: "Спокойное", happy: "Радостное", angry: "Решительное", sad: "Грустное", relaxed: "Расслабленное", surprised: "Удивлённое" } as const;
const SLOT_LABEL: Record<TeamHeroGearSlot, string> = { head: "Головной убор", armor: "Одежда", cloak: "Плащ", main: "Правая рука", off: "Левая рука" };
const GEAR_LABEL: Record<string, string> = {
  "headband:teal": "Бирюзовая повязка", "hood:indigo": "Индиговый капюшон", "circlet:gold": "Золотой обруч", "crest:crimson": "Алый герб",
  "tunic:teal": "Бирюзовая туника", "jerkin:wood": "Походный жилет", "scale:silver": "Серебряные доспехи",
  "cloak:indigo": "Индиговый плащ", "cloak:crimson": "Алый плащ",
  "staff:wood": "Деревянный посох", "bow:wood": "Деревянный лук", "book:indigo": "Индиговая книга", "lantern:brass": "Латунный фонарь",
  "shield:teal": "Бирюзовый щит", "compass:brass": "Латунный компас",
};

function options(labels: Record<string, string>) {
  return Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>);
}

export function TeamHeroEditor({ hero, gearOptions, onSave, onClose }: {
  hero: TeamHeroAppearance;
  gearOptions: Record<TeamHeroGearSlot, string[]>;
  onSave: (hero: TeamHeroAppearance) => Promise<void>;
  onClose: () => void;
}) {
  const approved = useArtStyle() === "teen";
  const [draft, setDraft] = useState(() => clone(hero));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => { setDraft(clone(hero)); setDirty(false); setError(""); }, [hero.updatedAt]);
  const update = (patch: Partial<TeamHeroAppearance>) => { setDraft((current) => ({ ...current, ...patch })); setDirty(true); setNotice(""); };
  const updateLook = (patch: Partial<TeamHeroLook>) => update({ look: { ...draft.look, ...patch } });
  const updateParam = (key: keyof TeamHeroLook["params"], value: number) => updateLook({ params: { ...draft.look.params, [key]: value } });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim()) { setError("Укажите имя общего героя."); return; }
    setSaving(true); setError(""); setNotice("");
    try {
      await onSave(clone(draft));
      setDirty(false); setNotice("Общий герой сохранён для всей команды.");
    } catch (cause) { setError((cause as Error).message); }
    finally { setSaving(false); }
  };

  return <form className="team-hero-editor" onSubmit={submit} aria-labelledby="team-hero-editor-title">
    <div className="team-hero-editor-head"><div><p className="team-panel-kicker"><Icon name="star" size={17} />Внешний вид команды</p><h2 id="team-hero-editor-title">Настройка общего героя</h2><p>Изменения увидит вся команда. Личные герои и индивидуальные награды останутся без изменений.</p></div>
      <button type="button" className="ghost" disabled={saving} onClick={onClose}>Закрыть</button></div>
    <div className="team-hero-editor-grid">
       <div className="team-hero-preview">{approved ? <ApprovedFigure model="robot" look={draft.look} gear={draft.gear} size={280} label={`Общий герой: ${draft.name}`} /> : <HeroFigure look={draft.look} gear={draft.gear} size={280} label={`Общий герой: ${draft.name}`} />}
        <strong>{draft.name || "Без имени"}</strong><span>Один герой на арене — вся команда за ним</span></div>
      <fieldset className="team-hero-fields" disabled={saving}>
        <label>Имя героя<input value={draft.name} maxLength={40} required onChange={(event) => update({ name: event.target.value })} /></label>
        {approved && <p>Общий герой команды — волшебный робот. Шарниры и шарф окрашиваются в основной цвет, броня меняет цвет пластин, а предмет в правой руке подсвечивает кристалл.</p>}
        <div className="team-hero-two">
          <label>Телосложение<select value={draft.look.body} onChange={(event) => updateLook({ body: event.target.value })}>{options(BODY)}</select></label>
          <label>Причёска<select value={draft.look.hair} onChange={(event) => updateLook({ hair: event.target.value })}>{options(HAIR)}</select></label>
          <label>Основной цвет<select value={draft.look.color} onChange={(event) => updateLook({ color: event.target.value })}>{options(COLOR)}</select></label>
          <label>Одежда<select value={draft.look.outfit} onChange={(event) => updateLook({ outfit: event.target.value })}>{options(OUTFIT)}</select></label>
          <label>Выражение лица<select value={draft.look.expression} onChange={(event) => updateLook({ expression: event.target.value })}>{options(EXPRESSION)}</select></label>
        </div>
        <div className="team-hero-sliders" style={{ display: approved ? "none" : undefined }} /* a robot has no skin or face sliders */>
          <label>Тон кожи<input type="range" min={0} max={1} step={0.05} value={draft.look.params.skinTone ?? 0.5} onChange={(event) => updateParam("skinTone", Number(event.target.value))} /></label>
          <label>Размер глаз<input type="range" min={0.75} max={1.45} step={0.05} value={draft.look.params.irisScale ?? 1} onChange={(event) => updateParam("irisScale", Number(event.target.value))} /></label>
          <label>Размер рта<input type="range" min={0.7} max={1.5} step={0.05} value={draft.look.params.lipScale ?? 1} onChange={(event) => updateParam("lipScale", Number(event.target.value))} /></label>
          <label>Наклон бровей<input type="range" min={-1} max={1} step={0.1} value={draft.look.params.browTilt ?? 0} onChange={(event) => updateParam("browTilt", Number(event.target.value))} /></label>
        </div>
        <div className="team-hero-gear"><h3>Снаряжение общего героя</h3><p>Общий комплект для команды, не связанный с личными предметами участников.</p>
          {(Object.keys(gearOptions) as TeamHeroGearSlot[]).map((slot) => <label key={slot}>{SLOT_LABEL[slot]}<select value={draft.gear[slot] ?? ""} onChange={(event) => {
            const gear = { ...draft.gear };
            if (event.target.value) gear[slot] = event.target.value;
            else delete gear[slot];
            update({ gear });
          }}>
            <option value="">Нет</option>{gearOptions[slot].map((visual) => <option key={visual} value={visual}>{GEAR_LABEL[visual] ?? visual}</option>)}
          </select></label>)}
        </div>
      </fieldset>
    </div>
    {error && <p className="err" role="alert">{error}</p>}
    {notice && <p className="bcs-notice" role="status"><Icon name="tick" size={17} />{notice}</p>}
    <div className="team-hero-save"><button className="primary" type="submit" disabled={saving || !dirty}>{saving ? "Сохранение…" : "Сохранить общего героя"}</button>
      <button className="ghost" type="button" disabled={saving || !dirty} onClick={() => { setDraft(clone(hero)); setDirty(false); setError(""); }}>Отменить изменения</button>
      <span>{dirty ? "Есть несохранённые изменения" : "Текущий внешний вид команды"}</span></div>
  </form>;
}
