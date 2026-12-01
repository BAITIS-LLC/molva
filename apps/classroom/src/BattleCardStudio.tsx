import { useEffect, useMemo, useState, type FormEvent } from "react";
import { del, get, post, put } from "./api";
import { Icon } from "./icons";

type QuestionType = "truefalse" | "choice2" | "choice3" | "choice4" | "choice5" | "choice6" | "freetext" | "fixerror" | "solve" | "riddle";
type Rarity = "common" | "uncommon" | "rare" | "epic";

type Grade = {
  id: string;
  label: string;
  questionType: QuestionType;
  power: number;
  shield: number;
  heal: number;
  rider: "scout" | "summon" | null;
  values: Record<string, number>;
  question?: {
    prompt: string;
    options?: string[];
    correctIndex?: number;
    answer?: string;
    wrongExample?: string;
    hint?: string;
  };
};

type BattleCard = {
  id: string;
  scope: "global" | "course";
  courseId: string | null;
  title: string;
  description: string;
  type: string;
  rarity: Rarity;
  cover: string;
  compatibility: { kind: "universal" | "specialized"; actions: string[] };
  scenarios: string[];
  conditions: { kind: string; value: number }[];
  parameters: { staminaCost: number; values: Record<string, number>; tags: string[] };
  grades: Grade[];
  archived: boolean;
  createdByUserId: string;
  createdAt: number;
  updatedAt: number;
  version: number;
};

type CourseOption = { courseId: string; title: string };

const QUESTION_TYPES: QuestionType[] = ["truefalse", "choice2", "choice3", "choice4", "choice5", "choice6", "freetext", "fixerror", "solve", "riddle"];
const QUESTION_LABELS: Record<QuestionType, string> = {
  truefalse: "Верно или неверно", choice2: "Выбор из 2", choice3: "Выбор из 3", choice4: "Выбор из 4",
  choice5: "Выбор из 5", choice6: "Выбор из 6", freetext: "Свободный ответ", fixerror: "Исправить ошибку",
  solve: "Решить задачу", riddle: "Загадка по теме",
};
const CARD_TYPES = ["attack", "defense", "support", "summon", "knowledge", "unit", "special", "weather"];
const CARD_TYPE_LABELS: Record<string, string> = {
  attack: "Атака", defense: "Защита", support: "Поддержка", summon: "Призыв",
  knowledge: "Знание", unit: "Навык", special: "Особая", weather: "Погода",
};
const CORE_ACTIONS = [["attack", "Атака"], ["defense", "Защита"], ["support", "Поддержка"], ["move", "Перемещение"]] as const;
const SCENARIOS = ["raid", "dungeon", "dungeon_crawler", "duel", "roguelike", "deckbuilder", "expedition", "castle_siege", "gwent", "campaign", "training"];
const SCENARIO_LABELS: Record<string, string> = {
  raid: "Рейд", dungeon: "Подземелье", dungeon_crawler: "Исследование подземелья",
  duel: "Дуэль", roguelike: "Рогалик", deckbuilder: "Карточная игра",
  expedition: "Экспедиция", castle_siege: "Осада замка", gwent: "Гвинт",
  campaign: "Кампания", training: "Тренировка",
};
const CONDITIONS = ["always", "boss_phase", "min_stamina", "min_grade", "uses_less_than"];
const CONDITION_LABELS: Record<string, string> = {
  always: "Всегда", boss_phase: "Фаза босса", min_stamina: "Минимум выносливости",
  min_grade: "Минимальный уровень", uses_less_than: "Число применений меньше",
};
const RARITY_LABELS: Record<Rarity, string> = {
  common: "Обычная", uncommon: "Необычная", rare: "Редкая", epic: "Эпическая",
};
const DEFAULT_COVER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 300"><rect width="240" height="300" rx="20" fill="#23215e"/><circle cx="120" cy="118" r="62" fill="#0e7c86"/><path d="M120 58l18 42 45 5-34 31 10 45-39-23-39 23 10-45-34-31 45-5z" fill="#f5a400"/><text x="120" y="242" text-anchor="middle" fill="#fffbf4" font-family="sans-serif" font-size="20">MOLVA</text></svg>`;

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const coverUri = (cover: string) => cover.startsWith("data:image/") ? cover : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cover)}`;
const asInt = (value: string) => Number.isFinite(Number(value)) ? Math.trunc(Number(value)) : 0;

function defaultGrades(): Grade[] {
  return QUESTION_TYPES.map((questionType, index) => {
    const level = index + 1;
    return {
      id: `grade-${level}`,
      label: `Уровень ${level}`,
      questionType,
      power: level >= 7 ? 2 : 1,
      shield: level >= 7 && level <= 8 ? 1 : 0,
      heal: 0,
      rider: level >= 9 ? "summon" : level >= 4 ? "scout" : null,
      values: {},
    };
  });
}

function blankCard(courses: CourseOption[]): BattleCard {
  const courseId = courses[0]?.courseId ?? "";
  return {
    id: "", scope: courseId ? "course" : "global", courseId: courseId || null,
    title: "", description: "", type: "knowledge", rarity: "common", cover: DEFAULT_COVER,
    compatibility: { kind: "universal", actions: [] },
    scenarios: ["raid"], conditions: [{ kind: "always", value: 0 }],
    parameters: { staminaCost: 1, values: {}, tags: [] }, grades: defaultGrades(),
    archived: false, createdByUserId: "", createdAt: 0, updatedAt: 0, version: 0,
  };
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="bcs-field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

function ValuesEditor({ values, onChange, label = "Дополнительные параметры" }: {
  values: Record<string, number>;
  onChange: (values: Record<string, number>) => void;
  label?: string;
}) {
  const entries = Object.entries(values);
  const replace = (index: number, key: string, value: number) => {
    const next = [...entries];
    next[index] = [key, value];
    onChange(Object.fromEntries(next));
  };
  const add = () => {
    let index = entries.length + 1;
    while (`value_${index}` in values) index += 1;
    onChange({ ...values, [`value_${index}`]: 0 });
  };
  return <details className="bcs-values">
    <summary>{label}<span className="badge">{entries.length}</span></summary>
    <p className="bcs-hint">Например: siege_power, gwent_strength, row или charges. Укажите идентификатор латиницей и целое значение.</p>
    {entries.map(([key, value], index) => <div className="bcs-value-row" key={`${index}-${key}`}>
      <input aria-label="Название параметра" value={key} onChange={(e) => replace(index, e.target.value, value)} />
      <input aria-label={`Значение параметра ${key}`} type="number" step={1} value={value} onChange={(e) => replace(index, key, asInt(e.target.value))} />
      <button type="button" className="bcs-icon-btn" aria-label={`Удалить параметр ${key}`} onClick={() => onChange(Object.fromEntries(entries.filter((_, i) => i !== index)))}><Icon name="cross" size={16} /></button>
    </div>)}
    <button type="button" className="ghost" onClick={add}>Добавить значение</button>
  </details>;
}

export function BattleCardStudio({ courses }: { courses: CourseOption[] }) {
  const [cards, setCards] = useState<BattleCard[]>([]);
  const [draft, setDraft] = useState<BattleCard | null>(null);
  const [filter, setFilter] = useState<"all" | "global" | "course">("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [scenarioInput, setScenarioInput] = useState("");

  const load = async () => {
    setLoading(true); setError("");
    try {
      const result = await get<{ cards: BattleCard[] }>("/battle-cards");
      setCards(result.cards);
      setDraft((current) => current?.id ? result.cards.find((card) => card.id === current.id) ?? current : current);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const visibleCards = useMemo(() => cards.filter((card) => filter === "all" || card.scope === filter), [cards, filter]);
  const courseTitle = (id: string | null) => courses.find((course) => course.courseId === id)?.title ?? id ?? "Общая библиотека";
  const choose = (card: BattleCard) => {
    if (dirty && !window.confirm("Закрыть карточку без сохранения изменений?")) return;
    setDraft(clone(card)); setDirty(false); setError(""); setNotice("");
  };
  const createNew = () => {
    if (dirty && !window.confirm("Создать новую карточку без сохранения текущих изменений?")) return;
    setDraft(blankCard(courses)); setDirty(false); setError(""); setNotice("");
  };
  const update = (patch: Partial<BattleCard>) => {
    setDraft((current) => current ? { ...current, ...patch } : current);
    setDirty(true); setNotice("");
  };
  const updateGrade = (index: number, patch: Partial<Grade>) => {
    if (!draft) return;
    update({ grades: draft.grades.map((grade, i) => i === index ? { ...grade, ...patch } : grade) });
  };
  const moveGrade = (index: number, direction: -1 | 1) => {
    if (!draft) return;
    const target = index + direction;
    if (target < 0 || target >= draft.grades.length) return;
    const grades = [...draft.grades];
    [grades[index], grades[target]] = [grades[target]!, grades[index]!];
    update({ grades });
  };
  const addScenario = () => {
    const id = scenarioInput.trim().toLowerCase();
    if (!id || !draft || draft.scenarios.includes(id)) return;
    update({ scenarios: [...draft.scenarios, id] }); setScenarioInput("");
  };
  const onCoverFile = async (file?: File) => {
    if (!file) return;
    setError("");
    if (file.size > 450_000) { setError("Размер обложки не должен превышать 450 КБ."); return; }
    try {
      if (file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg")) update({ cover: await file.text() });
      else if (["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
        const reader = new FileReader();
        reader.onload = () => { if (typeof reader.result === "string") update({ cover: reader.result }); };
        reader.onerror = () => setError("Не удалось прочитать изображение обложки.");
        reader.readAsDataURL(file);
      } else setError("Поддерживаются форматы SVG, PNG, JPEG и WebP.");
    } catch { setError("Не удалось прочитать изображение обложки."); }
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft || saving) return;
    setError(""); setNotice("");
    if (!draft.title.trim()) { setError("Укажите название карточки."); return; }
    if (!draft.scenarios.length) { setError("Выберите хотя бы один игровой режим."); return; }
    if (draft.scope === "course" && !draft.courseId) { setError("Выберите курс."); return; }
    if (draft.compatibility.kind === "specialized" && !draft.compatibility.actions.length) { setError("Выберите хотя бы одно действие для специализированной карточки."); return; }
    setSaving(true);
    try {
      const result = draft.id
        ? await put<{ card: BattleCard }>(`/battle-cards/${draft.id}`, draft)
        : await post<{ card: BattleCard }>("/battle-cards", draft);
      setCards((current) => [...current.filter((card) => card.id !== result.card.id), result.card].sort((a, b) => a.title.localeCompare(b.title)));
      setDraft(clone(result.card)); setDirty(false); setNotice(`Сохранено. Версия ${result.card.version}, уровней: ${result.card.grades.length}.`);
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  };
  const archive = async () => {
    if (!draft?.id || !window.confirm(`Архивировать карточку «${draft.title}»? Прогресс участников сохранится.`)) return;
    setSaving(true); setError("");
    try {
      const result = await del<{ card: BattleCard }>(`/battle-cards/${draft.id}`);
      setCards((current) => current.map((card) => card.id === result.card.id ? result.card : card));
      setDraft(result.card); setDirty(false); setNotice("Карточка архивирована. Новые активации недоступны.");
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  };

  return <section className="bcs" aria-label="Редактор боевых карточек">
    <header className="bcs-heading">
      <div><h2><Icon name="cards" />Общая библиотека карточек</h2><p>Карточки подходят для рейдов, дуэлей, рогаликов, осад и других режимов. При редактировании сохраняется прогресс участников.</p></div>
      <button type="button" className="primary" onClick={createNew}><Icon name="sparkle" size={17} />Новая карточка</button>
    </header>
    {error && !draft && <p className="err" role="alert">{error}</p>}
    <div className="bcs-layout">
      <aside className="bcs-library" aria-label="Библиотека карточек">
        <div className="bcs-filters" role="tablist" aria-label="Фильтры библиотеки">
          {([["all", "Все"], ["global", "Общие"], ["course", "Курсы"]] as const).map(([id, label]) =>
            <button type="button" role="tab" aria-selected={filter === id} className={filter === id ? "on" : ""} key={id} onClick={() => setFilter(id)}>{label}</button>)}
        </div>
        {loading ? <p className="bcs-hint">Загружаем библиотеку…</p> : visibleCards.length === 0 ? <div className="bcs-empty"><Icon name="cards" size={30} /><p>Пока карточек нет.</p><button type="button" className="ghost" onClick={createNew}>Создать первую карточку</button></div> :
          <div className="bcs-card-list">{visibleCards.map((card) => <button type="button" key={card.id} className={`bcs-library-card ${draft?.id === card.id ? "on" : ""}`} onClick={() => choose(card)}>
            <img src={coverUri(card.cover)} alt="" />
            <span><b>{card.title}</b><small>{card.scope === "global" ? "Общая библиотека" : courseTitle(card.courseId)}</small><small>{CARD_TYPE_LABELS[card.type] ?? card.type} · уровней: {card.grades.length}</small>{card.archived && <em>В архиве</em>}</span>
          </button>)}</div>}
      </aside>

      {!draft ? <div className="bcs-empty bcs-editor-empty"><Icon name="cards" size={42} /><h3>Выберите карточку или создайте новую</h3><p>Обложка, правила и развитие карточки — в одном месте.</p></div> :
        <form className="bcs-editor" onSubmit={save}>
          <div className="bcs-editor-head"><div><h3>{draft.id ? draft.title || "Без названия" : "Новая карточка"}</h3>{draft.id && <span className="badge">Версия {draft.version}</span>}{draft.archived && <span className="badge red">В архиве</span>}</div>{draft.id && !draft.archived && <button type="button" className="ghost" onClick={archive}>В архив</button>}</div>
          <div className="bcs-main-grid">
            <div className="bcs-cover-panel">
              <img className="bcs-cover-preview" src={coverUri(draft.cover)} alt="Предпросмотр обложки" />
              <label className="bcs-upload">Загрузить обложку<input type="file" accept=".svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp" onChange={(e) => { void onCoverFile(e.target.files?.[0]); e.target.value = ""; }} /></label>
              <small>SVG, PNG, JPEG или WebP, до 450 КБ. SVG-файл быстрее загружается на слабых компьютерах.</small>
            </div>
            <div className="bcs-fields">
              <Field label="Название"><input value={draft.title} maxLength={120} onChange={(e) => update({ title: e.target.value })} required /></Field>
              <Field label="Описание"><textarea rows={3} maxLength={1000} value={draft.description} onChange={(e) => update({ description: e.target.value })} /></Field>
              <div className="bcs-two">
                <Field label="Область действия"><select value={draft.scope} disabled={!!draft.id} onChange={(e) => update({ scope: e.target.value as "global" | "course", courseId: e.target.value === "course" ? courses[0]?.courseId ?? null : null })}><option value="course" disabled={!courses.length}>Карточка курса</option><option value="global">Общая библиотека</option></select></Field>
                {draft.scope === "course" && <Field label="Курс"><select value={draft.courseId ?? ""} disabled={!!draft.id} onChange={(e) => update({ courseId: e.target.value })}>{courses.map((course) => <option value={course.courseId} key={course.courseId}>{course.title}</option>)}</select></Field>}
              </div>
              <div className="bcs-two">
                <Field label="Тип карточки" hint="Можно использовать собственные идентификаторы"><input list="bcs-types" value={draft.type} onChange={(e) => update({ type: e.target.value })} /><datalist id="bcs-types">{CARD_TYPES.map((type) => <option value={type} key={type} label={CARD_TYPE_LABELS[type]} />)}</datalist></Field>
                <Field label="Редкость"><select value={draft.rarity} onChange={(e) => update({ rarity: e.target.value as Rarity })}>{Object.entries(RARITY_LABELS).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></Field>
              </div>
              <Field label="Стоимость активации в выносливости"><input type="number" min={0} max={10} step={1} value={draft.parameters.staminaCost} onChange={(e) => update({ parameters: { ...draft.parameters, staminaCost: asInt(e.target.value) } })} /></Field>
              <Field label="Теги через запятую" hint="Например: melee, hero, fire"><input value={draft.parameters.tags.join(", ")} onChange={(e) => update({ parameters: { ...draft.parameters, tags: e.target.value.split(",").map((tag) => tag.trim()).filter(Boolean) } })} /></Field>
            </div>
          </div>

          <details className="bcs-source"><summary>Код SVG или адрес изображения</summary><textarea rows={5} value={draft.cover} onChange={(e) => update({ cover: e.target.value })} spellCheck={false} /></details>

          <section className="bcs-section" aria-label="Совместимость действий"><h3>Совместимость действий</h3><p className="bcs-hint">Универсальная карточка подходит текущей роли. Специализированная усиливает только выбранные действия.</p>
            <Field label="Тип совместимости"><select value={draft.compatibility.kind} onChange={(e) => { const kind = e.target.value as BattleCard["compatibility"]["kind"]; update({ compatibility: { kind, actions: kind === "specialized" ? draft.compatibility.actions.length ? draft.compatibility.actions : ["attack"] : [] } }); }}><option value="universal">Универсальная</option><option value="specialized">Специализированная</option></select></Field>
            {draft.compatibility.kind === "specialized" && <div className="bcs-chips">{CORE_ACTIONS.map(([action, label]) => <label key={action} className={draft.compatibility.actions.includes(action) ? "on" : ""}><input type="checkbox" checked={draft.compatibility.actions.includes(action)} onChange={(e) => update({ compatibility: { ...draft.compatibility, actions: e.target.checked ? [...draft.compatibility.actions, action] : draft.compatibility.actions.filter((item) => item !== action) } })} />{label}</label>)}</div>}
          </section>

          <section className="bcs-section"><h3>Игровые режимы</h3><p className="bcs-hint">Это метки совместимости, а не отдельные типы карточек. Правила задаются для каждого режима.</p>
            <div className="bcs-chips">{SCENARIOS.map((scenario) => <label key={scenario} className={draft.scenarios.includes(scenario) ? "on" : ""}><input type="checkbox" checked={draft.scenarios.includes(scenario)} onChange={(e) => update({ scenarios: e.target.checked ? [...draft.scenarios, scenario] : draft.scenarios.filter((id) => id !== scenario) })} />{SCENARIO_LABELS[scenario] ?? scenario}</label>)}</div>
            {draft.scenarios.filter((id) => !SCENARIOS.includes(id)).length > 0 && <div className="bcs-custom-list">{draft.scenarios.filter((id) => !SCENARIOS.includes(id)).map((id) => <button type="button" className="ghost" key={id} title="Удалить режим" onClick={() => update({ scenarios: draft.scenarios.filter((scenario) => scenario !== id) })}>{id}<Icon name="cross" size={14} /></button>)}</div>}
            <div className="bcs-add-row"><input aria-label="Свой игровой режим" placeholder="Идентификатор, например tower_defense" value={scenarioInput} onChange={(e) => setScenarioInput(e.target.value)} /><button type="button" className="ghost" onClick={addScenario} disabled={!scenarioInput.trim()}>Добавить режим</button></div>
          </section>

          <section className="bcs-section"><div className="bcs-section-head"><div><h3>Условия активации</h3><p className="bcs-hint">Должны выполняться все условия.</p></div><button type="button" className="ghost" disabled={draft.conditions.length >= 8} onClick={() => update({ conditions: [...draft.conditions, { kind: "min_grade", value: 1 }] })}>Добавить условие</button></div>
            {draft.conditions.map((condition, index) => <div className="bcs-condition" key={index}><input list="bcs-conditions" aria-label={`Условие ${index + 1}`} value={condition.kind} onChange={(e) => { const kind = e.target.value; update({ conditions: draft.conditions.map((item, i) => i === index ? { kind, value: kind === "always" ? 0 : item.value } : item) }); }} /><input aria-label={`Значение условия ${index + 1}`} type="number" step={1} disabled={condition.kind === "always"} value={condition.value} onChange={(e) => update({ conditions: draft.conditions.map((item, i) => i === index ? { ...item, value: asInt(e.target.value) } : item) })} /><button type="button" className="bcs-icon-btn" aria-label={`Удалить условие ${index + 1}`} onClick={() => update({ conditions: draft.conditions.filter((_, i) => i !== index) })}><Icon name="cross" size={16} /></button></div>)}
            <datalist id="bcs-conditions">{CONDITIONS.map((condition) => <option value={condition} key={condition} label={CONDITION_LABELS[condition]} />)}</datalist>
            <p className="bcs-hint">В рейдах доступны стандартные условия. Дополнительные типы и числовые значения сохраняются для будущих режимов.</p>
          </section>

          <section className="bcs-section"><ValuesEditor values={draft.parameters.values} onChange={(values) => update({ parameters: { ...draft.parameters, values } })} /></section>

          <section className="bcs-section"><div className="bcs-section-head"><div><h3>Уровни развития</h3><p className="bcs-hint">До 50 уровней. Типы вопросов можно повторять, а эффекты — настраивать.</p></div><button type="button" className="primary" disabled={draft.grades.length >= 50} onClick={() => update({ grades: [...draft.grades, { id: `grade-${crypto.randomUUID().slice(0, 8)}`, label: `Уровень ${draft.grades.length + 1}`, questionType: "truefalse", power: 1, shield: 0, heal: 0, rider: null, values: {} }] })}>Добавить уровень</button></div>
            <div className="bcs-grades">{draft.grades.map((grade, index) => <article className="bcs-grade" key={grade.id}>
              <header><span className="bcs-grade-number">{index + 1}</span><input aria-label={`Название уровня ${index + 1}`} value={grade.label} maxLength={80} onChange={(e) => updateGrade(index, { label: e.target.value })} /><div className="bcs-grade-actions"><button type="button" className="bcs-icon-btn" disabled={index === 0} aria-label="Переместить уровень выше" onClick={() => moveGrade(index, -1)}>↑</button><button type="button" className="bcs-icon-btn" disabled={index === draft.grades.length - 1} aria-label="Переместить уровень ниже" onClick={() => moveGrade(index, 1)}>↓</button><button type="button" className="bcs-icon-btn" disabled={draft.grades.length === 1} aria-label="Удалить уровень" onClick={() => update({ grades: draft.grades.filter((_, i) => i !== index) })}><Icon name="cross" size={16} /></button></div></header>
              <div className="bcs-grade-grid"><Field label="Тип вопроса"><select value={grade.questionType} onChange={(e) => updateGrade(index, { questionType: e.target.value as QuestionType })}>{QUESTION_TYPES.map((type) => <option value={type} key={type}>{QUESTION_LABELS[type]}</option>)}</select></Field><Field label="Сила"><input type="number" min={0} max={99} step={1} value={grade.power} onChange={(e) => updateGrade(index, { power: asInt(e.target.value) })} /></Field><Field label="Щит"><input type="number" min={0} max={1} step={1} value={grade.shield} onChange={(e) => updateGrade(index, { shield: asInt(e.target.value) })} /></Field><Field label="Лечение"><input type="number" min={0} max={10} step={1} value={grade.heal} onChange={(e) => updateGrade(index, { heal: asInt(e.target.value) })} /></Field><Field label="Дополнительный эффект"><select value={grade.rider ?? ""} onChange={(e) => updateGrade(index, { rider: (e.target.value || null) as Grade["rider"] })}><option value="">Нет</option><option value="scout">Разведка</option><option value="summon">Призыв</option></select></Field></div>
              <ValuesEditor label="Дополнительные параметры уровня" values={grade.values} onChange={(values) => updateGrade(index, { values })} />
            </article>)}</div>
          </section>

          {error && <p className="err" role="alert">{error}</p>}
          {notice && <p className="bcs-notice" role="status"><Icon name="tick" size={17} />{notice}</p>}
          <div className="bcs-save"><button className="primary" type="submit" disabled={saving || draft.archived || !dirty}>{saving ? "Сохранение…" : dirty ? "Сохранить карточку" : "Все изменения сохранены"}</button><span>{dirty ? "Есть несохранённые изменения" : `Уровней: ${draft.grades.length} · режимов: ${draft.scenarios.length}`}</span></div>
        </form>}
    </div>
  </section>;
}
