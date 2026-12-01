import React, { useEffect, useState } from "react";
import { Hint } from "./Hint";
import { get, post } from "./api";

/** Words for the values the importer stores; the values themselves stay as they are. */
const SOURCE_FORMAT: Record<string, string> = { stepik_edx_json: "Stepik / OpenEdX", scorm_manifest: "SCORM 2004", moodle_xml: "Moodle / IMS CC", markdown_syllabus: "Markdown / CSV" };
const GRADE_BAND: Record<string, string> = { grades_5_6: "5–6 классы", grades_7_9: "7–9 классы", grades_10_11: "10–11 классы", olympiad_pro: "олимпиадная подготовка" };
const STANDARD: Record<string, string> = { fgos_ru: "ФГОС", olympiad_top100: "олимпиадное направление", stem_ib: "STEM / IB", cbse_ncert: "международная программа" };
const MOMENT_KIND: Record<string, string> = { matching: "сопоставление", order: "порядок", cloze: "пропуск", explorable: "исследование", question: "вопрос" };
const CARD_KIND: Record<string, string> = { recall: "вспомнить", example: "пример", antimistake: "ловушка" };


type SourceFormat = "scorm_manifest" | "stepik_edx_json" | "moodle_xml" | "markdown_syllabus" | "preset_pack";
type TargetGradeBand = "grades_5_6" | "grades_7_9" | "grades_10_11" | "olympiad_pro";
type CurriculumStandard = "fgos_ru" | "olympiad_top100" | "stem_ib" | "cbse_ncert";
type GamificationProfile = "story_rpg_full" | "competitive_blitz" | "academic_mastery";
type VrmPresenterStyle = "mentor_vrm" | "cyber_mentor_vrm" | "professor_arya_vrm" | "academic_lecturer_vrm";

interface AdaptationConfig {
  targetGradeBand: TargetGradeBand;
  curriculumStandard: CurriculumStandard;
  gamificationProfile: GamificationProfile;
  vrmPresenterStyle: VrmPresenterStyle;
  lessonDurationMin: number;
  mechanicsMix: { quiz: boolean; matching: boolean; order: boolean; cloze: boolean; explorable: boolean };
  generateBossRaid: boolean;
  generateFsrsDeck: boolean;
  generateGateTasks: boolean;
}

interface PresetItem {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  sourceFormat: SourceFormat;
  defaultConfig: AdaptationConfig;
  bossName: string;
  bossLore: string;
  modulesCount: number;
  rawContent: string;
}

interface ImportJobItem {
  id: string;
  sourceFormat: SourceFormat;
  sourceTitle: string;
  adaptedCourseId: string | null;
  targetGradeBand: TargetGradeBand;
  curriculumStandard: CurriculumStandard;
  gamificationProfile: GamificationProfile;
  vrmPresenterStyle: VrmPresenterStyle;
  modulesCount: number;
  momentsGenerated: number;
  bossRaidsGenerated: number;
  fsrsCardsGenerated: number;
  adaptationReport: Record<string, any>;
  blueprint: Record<string, any>;
  status: string;
  createdAt: number;
}

const DEFAULT_CFG: AdaptationConfig = {
  targetGradeBand: "grades_7_9",
  curriculumStandard: "fgos_ru",
  gamificationProfile: "story_rpg_full",
  vrmPresenterStyle: "cyber_mentor_vrm",
  lessonDurationMin: 15,
  mechanicsMix: { quiz: true, matching: true, order: true, cloze: true, explorable: true },
  generateBossRaid: true,
  generateFsrsDeck: true,
  generateGateTasks: true,
};

export function CourseImporter({ me }: { me?: { id: string; displayName: string } | null }) {
  const [presets, setPresets] = useState<PresetItem[]>([]);
  const [history, setHistory] = useState<ImportJobItem[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>("stepik-python-algorithms");
  const [sourceFormat, setSourceFormat] = useState<SourceFormat>("stepik_edx_json");
  const [rawContent, setRawContent] = useState<string>("");
  const [uploadedFileName, setUploadedFileName] = useState<string>("");
  const [cfg, setCfg] = useState<AdaptationConfig>(DEFAULT_CFG);
  const [preview, setPreview] = useState<any | null>(null);
  const [customCourseTitle, setCustomCourseTitle] = useState<string>("");
  const [lessonOverrides, setLessonOverrides] = useState<Record<number, { lessonTitle: string; summary: string }>>({});
  const [busyPreview, setBusyPreview] = useState(false);
  const [busyCommit, setBusyCommit] = useState(false);
  const [committedResult, setCommittedResult] = useState<{
    courseId: string;
    firstLessonId: string;
    raidId: string | null;
    courseTitle: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");

  useEffect(() => {
    get<{ presets: PresetItem[]; defaultConfig: AdaptationConfig; importHistory: ImportJobItem[] }>("/course-importer/presets")
      .then((res) => {
        setPresets(res.presets ?? []);
        setHistory(res.importHistory ?? []);
        const first = res.presets?.[0];
        if (first) {
          setSelectedPresetId(first.id);
          setSourceFormat(first.sourceFormat);
          setRawContent(first.rawContent);
          setCfg(first.defaultConfig ?? res.defaultConfig ?? DEFAULT_CFG);
          runPreview(first.id, first.sourceFormat, first.rawContent, first.defaultConfig ?? DEFAULT_CFG);
        }
      })
      .catch((e) => setErrorMsg(e instanceof Error ? e.message : "Не удалось загрузить пакеты"));
  }, []);

  const selectPreset = (p: PresetItem) => {
    setSelectedPresetId(p.id);
    setSourceFormat(p.sourceFormat);
    setRawContent(p.rawContent);
    setUploadedFileName("");
    setCfg(p.defaultConfig);
    setCommittedResult(null);
    runPreview(p.id, p.sourceFormat, p.rawContent, p.defaultConfig);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    const lower = file.name.toLowerCase();
    const detectedFmt: SourceFormat = lower.endsWith(".json")
      ? "stepik_edx_json"
      : lower.includes("moodle")
        ? "moodle_xml"
        : lower.endsWith(".xml") || lower.endsWith(".imscc")
          ? "scorm_manifest"
          : "markdown_syllabus";
    setSourceFormat(detectedFmt);
    const reader = new FileReader();
    reader.onload = () => {
      const txt = String(reader.result ?? "");
      setRawContent(txt);
      setSelectedPresetId("");
    };
    reader.readAsText(file);
  };

  const runPreview = async (
    presetIdArg = selectedPresetId,
    fmtArg = sourceFormat,
    rawArg = rawContent,
    cfgArg = cfg,
  ) => {
    setBusyPreview(true);
    setErrorMsg("");
    try {
      const overridesList = Object.entries(lessonOverrides).map(([ord, v]) => ({
        ordinal: Number(ord),
        lessonTitle: v.lessonTitle,
        summary: v.summary,
      }));
      const res = await post<{ ok: boolean; preview: any }>("/course-importer/preview", {
        presetId: presetIdArg || undefined,
        sourceFormat: fmtArg,
        rawContent: rawArg,
        adaptationConfig: cfgArg,
        lessonOverrides: overridesList,
      });
      setPreview(res.preview);
      setCustomCourseTitle(res.preview?.adaptedCourseTitle ?? "");
      const initOverrides: Record<number, { lessonTitle: string; summary: string }> = {};
      for (const l of res.preview?.lessons ?? []) {
        initOverrides[l.ordinal] = {
          lessonTitle: l.after.lessonTitle,
          summary: l.after.summary,
        };
      }
      setLessonOverrides(initOverrides);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Не удалось собрать предпросмотр");
    } finally {
      setBusyPreview(false);
    }
  };

  const handleCommit = async (quickPresetId?: string) => {
    setBusyCommit(true);
    setErrorMsg("");
    try {
      const overridesList = Object.entries(lessonOverrides).map(([ord, v]) => ({
        ordinal: Number(ord),
        lessonTitle: v.lessonTitle,
        summary: v.summary,
      }));
      const res = await post<{
        ok: boolean;
        courseId: string;
        firstLessonId: string;
        raidId: string | null;
        course: { title: string };
        blueprint: any;
        importHistory: ImportJobItem[];
      }>("/course-importer/commit", {
        presetId: quickPresetId ?? (selectedPresetId || undefined),
        sourceFormat,
        rawContent: quickPresetId ? undefined : rawContent,
        adaptationConfig: cfg,
        lessonOverrides: quickPresetId ? undefined : overridesList,
        customCourseTitle: quickPresetId ? undefined : customCourseTitle,
      });
      setCommittedResult({
        courseId: res.courseId,
        firstLessonId: res.firstLessonId,
        raidId: res.raidId,
        courseTitle: res.course?.title ?? customCourseTitle,
      });
      if (res.blueprint) setPreview(res.blueprint);
      if (res.importHistory) setHistory(res.importHistory);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Не удалось сохранить курс");
    } finally {
      setBusyCommit(false);
    }
  };

  const toggleMechanic = (k: keyof AdaptationConfig["mechanicsMix"]) => {
    setCfg((prev) => ({
      ...prev,
      mechanicsMix: { ...prev.mechanicsMix, [k]: !prev.mechanicsMix[k] },
    }));
  };

  return (
    <div className="course-importer-page" style={{ width: "100%", margin: "0 auto", padding: "0.5rem 0" }}>
      <header
        className="panel"
        style={{
          background: "linear-gradient(135deg, var(--surface), color-mix(in srgb, color-mix(in srgb, var(--neel) 18%, var(--surface)) 92%, transparent))",
          color: "var(--neel)",
          padding: "1.5rem",
          borderRadius: 16,
          marginBottom: "1.25rem",
          border: "1px solid color-mix(in srgb, var(--neel) 35%, transparent)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
          <div>
            <h1 style={{ margin: "0.25rem 0 0.5rem", fontSize: "1.65rem" }}>
        Импорт <Hint text="Курс можно подготовить из материалов Stepik, OpenEdX, SCORM, Moodle или плана ФГОС/МЭШ: добавить ведущего, интерактивные задания, контрольные точки, карточки и финальный рейд." />
            </h1>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <a href="#/catalog" className="btn">Каталог</a>
        {me && <a href="#/teacher" className="btn">Преподаватель</a>}
          </div>
        </div>
      </header>

      {errorMsg && (
        <div className="panel" role="alert" style={{ borderColor: "var(--danger)", background: "color-mix(in srgb, var(--danger) 18%, var(--surface))", color: "var(--danger)", marginBottom: 16 }}>
          <b>Ошибка:</b> {errorMsg}
        </div>
      )}

      {/* STEP 1: Source Selection & Upload */}
      <section className="panel" style={{ marginBottom: "1.25rem", padding: "1.25rem" }}>
        <h2 style={{ marginTop: 0 }}>Источник <Hint text="Готовый шаблон или ваш файл курса." /></h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 12, marginBottom: 16 }}>
          {presets.map((p) => {
            const active = selectedPresetId === p.id;
            return (
              <div
                key={p.id}
                onClick={() => selectPreset(p)}
                style={{
                  cursor: "pointer",
                  padding: "0.95rem",
                  borderRadius: 12,
                  border: active ? "2px solid var(--neel)" : "1px solid var(--hairline)",
                  background: active ? "color-mix(in srgb, color-mix(in srgb, var(--neel) 18%, var(--surface)) 8%, transparent)" : "var(--surface)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 6, marginBottom: 6 }}>
                    <span className="tag" style={{ fontSize: "0.75rem" }}>{p.badge}</span>
                    <span className="muted" style={{ fontSize: "0.75rem" }}>модулей: {p.modulesCount}</span>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: "0.95rem", marginBottom: 4 }}>{p.title}</div>
                  <div className="muted" style={{ fontSize: "0.82rem", lineHeight: 1.4 }}>{p.subtitle}</div>
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                  <button
                    type="button"
                    className={active ? "primary" : "btn"}
                    style={{ fontSize: "0.8rem", padding: "0.35rem 0.65rem" }}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      selectPreset(p);
                    }}
                  >
                    {active ? "Выбрано" : "Выбрать"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))", gap: 14 }}>
          <div>
            <label style={{ display: "block", fontWeight: 600, marginBottom: 6 }}>
              Загрузите свой манифест или план курса (`.json`, `.xml`, `.md`, `.csv`, `.txt`, `.imscc`)
            </label>
            <input type="file" accept=".json,.xml,.md,.csv,.txt,.imscc" onChange={handleFileUpload} />
          {uploadedFileName && <p className="muted" style={{ marginTop: 6 }}>Загруженный файл: <b>{uploadedFileName}</b></p>}
            <div style={{ marginTop: 10 }}>
          <label style={{ display: "block", fontWeight: 600, marginBottom: 4 }}>Формат источника:</label>
              <select value={sourceFormat} onChange={(e) => setSourceFormat(e.target.value as SourceFormat)} style={{ width: "100%" }}>
          <option value="stepik_edx_json">Курс Stepik / OpenEdX (JSON)</option>
          <option value="scorm_manifest">Манифест SCORM 2004 (imsmanifest.xml)</option>
          <option value="moodle_xml">Moodle XML / IMS Common Cartridge</option>
          <option value="markdown_syllabus">План курса Markdown / CSV (ФГОС / МЭШ)</option>
              </select>
            </div>
          </div>
          <div>
            <label style={{ display: "block", fontWeight: 600, marginBottom: 6 }}>
              Редактор исходного манифеста или плана курса:
            </label>
            <textarea
              rows={6}
              value={rawContent}
              onChange={(e) => {
                setRawContent(e.target.value);
                setSelectedPresetId("");
              }}
          placeholder="Вставьте JSON-экспорт Stepik/OpenEdX, XML-манифест SCORM/Moodle или план Markdown (# Курс / ## Модуль)…"
              style={{ width: "100%", fontFamily: "monospace", fontSize: "0.82rem" }}
            />
          </div>
        </div>
      </section>

      {/* STEP 2: Adaptation & RPG Gamification Controls */}
      <section className="panel" style={{ marginBottom: "1.25rem", padding: "1.25rem" }}>
        <h2 style={{ marginTop: 0 }}>Настройки <Hint text="Настройте курс под группу и выбранный игровой формат." /></h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 12, marginBottom: 14 }}>
          <label>
          <b>Участники (возраст / класс):</b>
            <select
              value={cfg.targetGradeBand}
              onChange={(e) => setCfg({ ...cfg, targetGradeBand: e.target.value as TargetGradeBand })}
              style={{ width: "100%", marginTop: 4 }}
            >
          <option value="grades_5_6">5–6 классы (игровое знакомство)</option>
          <option value="grades_7_9">7–9 классы (ФГОС и ОГЭ)</option>
          <option value="grades_10_11">10–11 классы (профильная подготовка и ЕГЭ)</option>
          <option value="olympiad_pro">Олимпиадная подготовка (ВсОШ / топ-100)</option>
            </select>
          </label>

          <label>
          <b>Образовательный стандарт:</b>
            <select
              value={cfg.curriculumStandard}
              onChange={(e) => setCfg({ ...cfg, curriculumStandard: e.target.value as CurriculumStandard })}
              style={{ width: "100%", marginTop: 4 }}
            >
          <option value="fgos_ru">ФГОС РФ и МЭШ</option>
          <option value="olympiad_top100">Олимпиадное направление ВсОШ / топ-100</option>
          <option value="stem_ib">Международная программа STEM / IB</option>
          <option value="cbse_ncert">Международная школьная программа</option>
            </select>
          </label>

          <label>
          <b>Игровой формат:</b>
            <select
              value={cfg.gamificationProfile}
              onChange={(e) => setCfg({ ...cfg, gamificationProfile: e.target.value as GamificationProfile })}
              style={{ width: "100%", marginTop: 4 }}
            >
          <option value="story_rpg_full">Сюжетная RPG и совместный рейд с боссом</option>
          <option value="competitive_blitz">Турнирный блиц и соревнование на время</option>
          <option value="academic_mastery">Освоение материала, интервальное повторение и оценивание по трём уровням</option>
            </select>
          </label>

          <label>
            <b>3D-ведущий урока (VRM):</b>
            <select
              value={cfg.vrmPresenterStyle}
              onChange={(e) => setCfg({ ...cfg, vrmPresenterStyle: e.target.value as VrmPresenterStyle })}
              style={{ width: "100%", marginTop: 4 }}
            >
          <option value="mentor_vrm">Наставник (3D-персонаж)</option>
          <option value="cyber_mentor_vrm">Кибер-навигатор (техно-персонаж)</option>
          <option value="professor_arya_vrm">Профессор лаборатории (персонаж-экспериментатор)</option>
          <option value="academic_lecturer_vrm">Наставник олимпиадной подготовки (3D-персонаж)</option>
            </select>
          </label>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center", marginBottom: 14 }}>
          <label><input type="checkbox" checked={cfg.mechanicsMix.matching} onChange={() => toggleMechanic("matching")} /> Сопоставление понятий</label>
          <label><input type="checkbox" checked={cfg.mechanicsMix.order} onChange={() => toggleMechanic("order")} /> Сборка алгоритма</label>
          <label><input type="checkbox" checked={cfg.mechanicsMix.cloze} onChange={() => toggleMechanic("cloze")} /> Пропуски в формулах</label>
          <label><input type="checkbox" checked={cfg.mechanicsMix.explorable} onChange={() => toggleMechanic("explorable")} /> Интерактивная симуляция</label>
          <label><input type="checkbox" checked={cfg.generateGateTasks} onChange={(e) => setCfg({ ...cfg, generateGateTasks: e.target.checked })} /> Контрольное задание и оценивание по трём уровням</label>
          <label><input type="checkbox" checked={cfg.generateBossRaid} onChange={(e) => setCfg({ ...cfg, generateBossRaid: e.target.checked })} /> Финальный рейд курса</label>
          <label><input type="checkbox" checked={cfg.generateFsrsDeck} onChange={(e) => setCfg({ ...cfg, generateFsrsDeck: e.target.checked })} /> Карточки для интервального повторения</label>
        </div>

        <button type="button" className="primary" disabled={busyPreview} onClick={() => runPreview()}>
          {busyPreview ? "Анализируем…" : "Посмотреть адаптацию"}
        </button>
      </section>

      {/* STEP 3: Interactive Before / After Diff & Blueprint Inspector */}
      {preview && (
        <section className="panel" style={{ marginBottom: "1.25rem", padding: "1.25rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Сравнение <Hint text="Исходная и адаптированная версии, а также изменения модулей." /></h2>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <span className="tag">Модулей: <b>{preview.telemetry.modulesCount}</b></span>
          <span className="tag">Интерактивных заданий: <b>{preview.telemetry.momentsGenerated}</b></span>
              <span className="tag">🃏 Карточек FSRS: <b>{preview.telemetry.fsrsCardsGenerated}</b></span>
          <span className="tag">Босс курса: <b>{preview.bossRaid.bossName} ({preview.bossRaid.hpMax} ОЗ)</b></span>
              <span className="tag" style={{ background: "color-mix(in srgb, var(--success) 18%, var(--surface))", color: "var(--success)" }}>
                Рост вовлечённости: <b>{preview.telemetry.estimatedEngagementBoost}</b> (читаемость {preview.telemetry.readabilityBefore} → {preview.telemetry.readabilityAfter})
              </span>
            </div>
          </div>

          <div style={{ marginBottom: 14 }}>
        <label style={{ fontWeight: 600, display: "block", marginBottom: 4 }}>Название адаптированного курса (можно изменить перед публикацией):</label>
            <input
              type="text"
              value={customCourseTitle}
              onChange={(e) => setCustomCourseTitle(e.target.value)}
              style={{ width: "100%", fontWeight: 600 }}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 14, marginBottom: 16 }}>
            {preview.lessons.map((l: any) => {
              const ov = lessonOverrides[l.ordinal] ?? { lessonTitle: l.after.lessonTitle, summary: l.after.summary };
              return (
                <div
                  key={l.ordinal}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))",
                    gap: 12,
                    padding: "1rem",
                    borderRadius: 12,
                    border: "1px solid var(--hairline)",
                    background: "var(--surface)",
                  }}
                >
                  {/* BEFORE */}
                  <div style={{ padding: "0.85rem", borderRadius: 10, background: "color-mix(in srgb, var(--danger) 18%, var(--surface))", border: "1px solid var(--danger)" }}>
                    <div style={{ fontWeight: 700, color: "var(--rani)", marginBottom: 6 }}>
                      До (исходник · модуль {l.ordinal})
                    </div>
                    <div style={{ fontWeight: 600, marginBottom: 6 }}>{l.before.rawTitle}</div>
                    <p style={{ fontSize: "0.85rem", color: "var(--neel-muted)", margin: "0 0 8px" }}>{l.before.rawExcerpt}</p>
                    <div style={{ fontSize: "0.78rem", color: "var(--danger)" }}>
        <b>Обнаруженные проблемы источника:</b>
                      <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                        {l.before.issues.map((iss: string, idx: number) => <li key={idx}>{iss}</li>)}
                      </ul>
                    </div>
                  </div>

                  {/* AFTER */}
                  <div style={{ padding: "0.85rem", borderRadius: 10, background: "color-mix(in srgb, var(--success) 18%, var(--surface))", border: "1px solid var(--success)" }}>
                    <div style={{ fontWeight: 700, color: "var(--success)", marginBottom: 6 }}>
                      После (адаптированный урок и 3D-ведущий)
                    </div>
                    <input
                      type="text"
                      value={ov.lessonTitle}
                      onChange={(e) =>
                        setLessonOverrides({
                          ...lessonOverrides,
                          [l.ordinal]: { ...ov, lessonTitle: e.target.value },
                        })
                      }
                      style={{ width: "100%", fontWeight: 600, marginBottom: 6 }}
                    />
                    <div style={{ fontSize: "0.8rem", color: "var(--success)", marginBottom: 6 }}>
                      <b>3D-ведущий:</b> {l.after.vrmPresenter.avatarName} — «{l.after.vrmPresenter.introScript}»
                    </div>
                    <textarea
                      rows={4}
                      value={ov.summary}
                      onChange={(e) =>
                        setLessonOverrides({
                          ...lessonOverrides,
                          [l.ordinal]: { ...ov, summary: e.target.value },
                        })
                      }
                      style={{ width: "100%", fontSize: "0.8rem", marginBottom: 6 }}
                    />
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
                      {l.after.moments.map((m: any) => (
                        <span key={m.id} className="tag" style={{ fontSize: "0.74rem", background: "color-mix(in srgb, var(--neel) 18%, var(--surface))", color: "var(--neel)" }}>
                          {m.atSec} с · {MOMENT_KIND[m.kind] ?? m.kind}
                        </span>
                      ))}
                    </div>
                    <div style={{ fontSize: "0.78rem", color: "var(--neel)" }}>
        <b>Контрольное задание:</b> {l.after.gateTask}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Boss Raid & FSRS Deck Summary */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))", gap: 12 }}>
            <div style={{ padding: "0.9rem", borderRadius: 10, background: "color-mix(in srgb, color-mix(in srgb, var(--neel) 18%, var(--surface)) 8%, transparent)", border: "1px solid color-mix(in srgb, var(--neel) 30%, transparent)" }}>
        <h3 style={{ marginTop: 0 }}>Рейд с боссом <Hint text="Совместный рейд, подготовленный для этого курса." /></h3>
              <p style={{ margin: "0 0 6px" }}><b>{preview.bossRaid.bossName}</b> · {preview.bossRaid.hpMax} здоровья · фаз боя: {preview.bossRaid.questions.length}</p>
              <p className="muted" style={{ fontSize: "0.83rem", margin: 0 }}>{preview.bossRaid.lore}</p>
            </div>
            <div style={{ padding: "0.9rem", borderRadius: 10, background: "color-mix(in srgb, color-mix(in srgb, var(--mor) 18%, var(--surface)) 8%, transparent)", border: "1px solid color-mix(in srgb, var(--mor) 30%, transparent)" }}>
        <h3 style={{ marginTop: 0 }}>Карточки ({preview.fsrsDeck.cards.length}) <Hint text="Набор карточек для интервального повторения." /></h3>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.82rem" }}>
                {preview.fsrsDeck.cards.slice(0, 4).map((c: any) => (
                  <li key={c.id}><b>{CARD_KIND[c.kind] ?? c.kind}:</b> {c.front}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* STEP 4: 1-Click Commit & Instant Launch */}
      <section className="panel" style={{ marginBottom: "1.25rem", padding: "1.25rem" }}>
        <h2 style={{ marginTop: 0 }}>Публикация <Hint text="Нажмите один раз, чтобы опубликовать курс и открыть первый урок." /></h2>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="primary" disabled={busyCommit} onClick={() => handleCommit()}>
            {busyCommit ? "Публикуем…" : "Опубликовать курс"}
          </button>
          <span className="muted" style={{ fontSize: "0.85rem" }}>
            Создаёт опубликованный курс в каталоге, интерактивные моменты, 3D-ведущего VRM, карточки FSRS и бой с боссом.
          </span>
        </div>

        {committedResult && (
          <div
            style={{
              marginTop: 14,
              padding: "1rem",
              borderRadius: 12,
              background: "color-mix(in srgb, var(--success) 18%, var(--surface))",
              border: "2px solid var(--success)",
            }}
          >
            <div style={{ fontWeight: 700, color: "var(--neel)", marginBottom: 8 }}>
              Course "{committedResult.courseTitle}" has been adapted, gamified, and published!
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <a href={`#/course/${committedResult.courseId}`} className="primary" style={{ textDecoration: "none", padding: "0.5rem 0.9rem", borderRadius: 8 }}>
                ▶️ Open the created course
              </a>
              <a href={`#/play/${committedResult.courseId}/${committedResult.firstLessonId}`} className="btn" style={{ textDecoration: "none" }}>
                Launch lesson 1 in the player (3D VRM + Moments)
              </a>
              {committedResult.raidId && (
                <a href={`#/raid/${committedResult.raidId}`} className="btn" style={{ textDecoration: "none" }}>
                  Go to the course Boss Raid
                </a>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Import History & Catalog Table */}
      <section className="panel" style={{ padding: "1.25rem" }}>
        <h2 style={{ marginTop: 0 }}>История импорта ({history.length})</h2>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.86rem" }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid var(--hairline)" }}>
        <th style={{ padding: "8px 6px" }}>Исходные материалы</th>
        <th style={{ padding: "8px 6px" }}>Формат</th>
        <th style={{ padding: "8px 6px" }}>Участники / стандарт</th>
        <th style={{ padding: "8px 6px" }}>Модули / задания / повторение</th>
        <th style={{ padding: "8px 6px" }}>Вовлечённость</th>
        <th style={{ padding: "8px 6px" }}>Действие</th>
              </tr>
            </thead>
            <tbody>
              {history.map((job) => (
                <tr key={job.id} style={{ borderBottom: "1px solid var(--hairline)" }}>
                  <td style={{ padding: "8px 6px", fontWeight: 600 }}>{job.sourceTitle}</td>
                  <td style={{ padding: "8px 6px" }}><span className="tag">{SOURCE_FORMAT[job.sourceFormat] ?? job.sourceFormat}</span></td>
                  <td style={{ padding: "8px 6px" }}>{GRADE_BAND[job.targetGradeBand] ?? job.targetGradeBand} · {STANDARD[job.curriculumStandard] ?? job.curriculumStandard}</td>
                  <td style={{ padding: "8px 6px" }}>
                    модулей: {job.modulesCount} · моментов: {job.momentsGenerated} · карточек: {job.fsrsCardsGenerated}
                  </td>
                  <td style={{ padding: "8px 6px", color: "var(--success)", fontWeight: 700 }}>
                    {job.adaptationReport?.estimatedEngagementBoost ?? "+68%"}
                  </td>
                  <td style={{ padding: "8px 6px" }}>
                    {job.id.startsWith("imp-job-") && job.adaptedCourseId ? (
                      <a href={`#/course/${job.adaptedCourseId}`} className="btn" style={{ fontSize: "0.78rem" }}>
                        ▶️ Open course
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="btn"
                        style={{ fontSize: "0.78rem" }}
                        onClick={() => handleCommit(String(job.blueprint?.presetId ?? "stepik-python-algorithms"))}
                      >
                        Опубликовать в каталоге
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
