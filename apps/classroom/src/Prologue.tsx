import { useArtStyle } from "./artStyle";
import { HeroModelPicker } from "./HeroModelPicker";
import { useEffect, useState, type ReactNode } from "react";
import { get, post, put } from "./api";
import { HeroFigure, type PortraitLook } from "./heroart";
import { Landscape } from "./RaidArena";

/** The traveller in the opening story, until the learner has a hero of their own. */
const TRAVELLER: PortraitLook = { body: "average", hair: "short", color: "teal", outfit: "tunic", expression: "happy" };
import { GameButton, QuestPath, type QuestArc } from "./game";
import { Icon } from "./icons";
import { Hint } from "./Hint";
import { useI18n } from "@saitory/i18n/react";

/**
 * IN-0 Hero prologue: narrative start test.
 * The student CHOOSES everything — hero look (S-5 editor), favourite topics,
 * play style, conveniences — and answers adaptive tasks. Nothing is inferred.
 * The result is a starting point on the path, never a grade.
 *
 * V-5 Prologue as scenes: the same flow and API, told as scenes on the night
 * sky — the story, picking the hero, choices, «the road asks» (gates on the
 * road), and the finale as the hero's QuestPath with the starting point.
 * Scene progress is a row of kites; no emoji (icon set only).
 */
type Phase = "intro" | "hero" | "choices" | "adventure" | "done";
type Task = { id: string; subject: string; prompt: string; choices: string[] };

const STAGES: Phase[] = ["intro", "hero", "choices", "adventure", "done"];
const STAGE_KEY: Record<Phase, string> = { intro: "intro", hero: "hero", choices: "choices", adventure: "road", done: "path" };
const SWATCH: Record<string, string> = { amber: "#F5A400", teal: "#0E7C86", crimson: "#C2337E", indigo: "#3E39A8", olive: "#6B7B3A" };

const FALLBACK_TASKS: (Task & { answerIndex: number })[] = [
  { id: "ge12", subject: "general", prompt: "Сколько дней в неделе?", choices: ["5", "6", "7", "8"], answerIndex: 2 },
  { id: "ge13", subject: "general", prompt: "Какой цвет получится, если смешать синий и жёлтый?", choices: ["Зелёный", "Фиолетовый", "Оранжевый", "Коричневый"], answerIndex: 0 },
  { id: "ge21", subject: "general", prompt: "Что дальше в ряду: 2, 4, 6, 8, …", choices: ["9", "10", "11", "12"], answerIndex: 1 },
  { id: "ge22", subject: "general", prompt: "Что тяжелее: 1 кг железа или 1 кг ваты?", choices: ["Железо", "Вата", "Одинаково", "Нельзя сказать"], answerIndex: 2 },
];

/** Night-sky scene frame + kite progress across the five stages. */
function Scene({ phase, onSelectPhase, children }: { phase: Phase; onSelectPhase?: (p: Phase) => void; children: ReactNode }) {
  const { t } = useI18n();
  const at = STAGES.indexOf(phase);
  return (
    <section className="pro-scene" data-phase={phase}>
      <div className="pro-stars" aria-hidden />
      <ol className="pro-steps" aria-label={t("classroom.prologue.sceneOf", { n: at + 1, total: STAGES.length })}>
        {STAGES.map((s, i) => (
          <li
            key={s}
            className={i < at ? "done" : i === at ? "here" : ""}
            aria-current={i === at ? "step" : undefined}
            style={onSelectPhase && s !== "done" ? { cursor: "pointer" } : undefined}
            onClick={() => { if (onSelectPhase && s !== "done") onSelectPhase(s); }}
          >
            <span className="pro-kite" aria-hidden />
            <span className="pro-step-lbl">{t(`classroom.prologue.stage.${STAGE_KEY[s]}`)}</span>
          </li>
        ))}
      </ol>
      <div className="pro-body" key={phase}>{children}</div>
    </section>
  );
}

/** A pill that toggles (aria-pressed) — used for every pick in the prologue. */
function Pick({ on, onClick, children, label }: { on: boolean; onClick: () => void; children: ReactNode; label?: string }) {
  return <button type="button" className={`pro-pick${on ? " on" : ""}`} aria-pressed={on} aria-label={label} onClick={onClick}>
    {on && <Icon name="tick" size={16} />}{children}</button>;
}

export function Prologue() {
  const artStyle = useArtStyle();
  const { t } = useI18n();
  const [phase, setPhase] = useState<Phase>("intro");
  const [page, setPage] = useState(0);
  const [err, setErr] = useState("");
  const [hero, setHero] = useState<any>({
    look: { body: "slim", hair: "braid", outfit: "tunic", color: "amber", params: { skinTone: 0.45 } },
  });
  const [presets, setPresets] = useState<any>({
    body: ["slim", "sturdy", "tall", "short"],
    hair: ["braid", "curly", "turban", "shaved"],
    outfit: ["tunic", "robe", "armor", "explorer"],
    color: ["amber", "teal", "crimson", "indigo", "olive"],
  });
  const [profile, setProfile] = useState<any>({
    topics: ["games"],
    playStyle: "explorer",
    conveniences: { readAloud: false, largeText: false, noTimers: false, language: "ru" },
  });
  const [choicesMeta, setChoicesMeta] = useState<{ topics: string[]; styles: string[] }>({
    topics: ["space", "sports", "movies", "history", "nature", "science", "art", "games"],
    styles: ["explorer", "builder", "solver"],
  });
  const [task, setTask] = useState<Task | null>(null);
  const [subjectIntro, setSubjectIntro] = useState("");
  const [progress, setProgress] = useState<{ answered: number; total: number } | null>(null);
  const [result, setResult] = useState<any>(null);
  const [outcome, setOutcome] = useState<"" | "ok" | "no">("");

  const loadHero = () => get<any>("/me/hero").then((r) => { if (r.hero) setHero(r.hero); if (r.presets) setPresets(r.presets); }).catch(() => {});
  // the story's traveller wears the learner's own look once they have one
  useEffect(() => { void loadHero(); }, []);

  useEffect(() => {
    get<any>("/me/prologue").then((r) => {
      if (r.profile) setProfile(r.profile);
      if (r.topicChoices && r.playStyles) setChoicesMeta({ topics: r.topicChoices, styles: r.playStyles });
      if (r.active?.pendingTask) {
        setTask(r.active.pendingTask);
        setSubjectIntro(r.active.pendingTask.subject);
        setPhase("adventure");
        if (typeof r.active.answered === "number" && typeof r.active.total === "number") {
          setProgress({ answered: r.active.answered, total: r.active.total });
        } else {
          setProgress({ answered: 0, total: 4 });
        }
      } else if (r.result) {
        setResult(r.result);
        setPhase("done");
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (phase === "hero" && !hero) loadHero();
  }, [phase, hero]);

  const saveLook = async (look: any) => {
    setHero((prev: any) => ({ ...(prev ?? {}), look }));
    const r = await put<any>("/me/hero", { look }).catch(() => null);
    if (r?.hero) setHero(r.hero);
  };

  const saveProfile = async (patch: any) => {
    setProfile((prev: any) => ({
      ...(prev ?? {}),
      ...patch,
      conveniences: { ...(prev?.conveniences ?? {}), ...(patch.conveniences ?? {}) },
    }));
    const r = await put<any>("/me/prologue/profile", patch).catch(() => null);
    if (r?.profile) setProfile(r.profile);
    return r;
  };

  const startAdventure = async () => {
    setErr("");
    const r = await post<any>("/me/prologue/start", {}).catch(() => null);
    let nextT: Task | null = r?.task ?? null;
    if (!nextT && r) {
      const tr = await get<any>("/me/prologue/task").catch(() => null);
      nextT = tr?.task ?? null;
    }
    const answered = typeof r?.session?.answered === "number" ? r.session.answered : 0;
    const total = r?.session?.subjects?.length ? r.session.subjects.length * 4 : 4;
    if (!nextT) {
      const fb = FALLBACK_TASKS[Math.min(answered, FALLBACK_TASKS.length - 1)]!;
      nextT = { id: fb.id, subject: fb.subject, prompt: fb.prompt, choices: fb.choices };
    }
    setSubjectIntro(nextT.subject ?? "");
    setTask(nextT);
    setProgress({ answered, total });
    setPhase("adventure");
  };

  const handleSelectPhase = (target: Phase) => {
    if (target === "hero") {
      loadHero();
      setPhase("hero");
    } else if (target === "adventure") {
      void startAdventure();
    } else {
      setPhase(target);
    }
  };

  const answer = async (choice: number) => {
    if (!task || outcome) return;
    setErr("");
    const r = await post<any>("/me/prologue/answer", { taskId: task.id, choice }).catch(() => null);
    const curAnswered = progress?.answered ?? 0;
    const curTotal = progress?.total ?? 4;
    const fbMatch = FALLBACK_TASKS.find((f) => f.id === task.id);
    const isCorrect = r && typeof r.correct === "boolean" ? r.correct : fbMatch ? fbMatch.answerIndex === choice : choice === 0;
    setOutcome(isCorrect ? "ok" : "no");
    setTimeout(() => {
      setOutcome("");
      const nextAnswered = curAnswered + 1;
      if (r?.done || (!r?.task && nextAnswered >= curTotal)) {
        setResult(
          r?.result ?? {
            levels: [{ subject: task.subject || "unreal-engine", level: 4 }],
            placements: [
              {
                courseId: "demo-unreal-course",
                subject: task.subject || "unreal-engine",
                level: 4,
                title: "Unreal Engine, уровень 1: пост невозможных вещей (демо)",
                creditedLessonIds: ["l1", "l2", "l3"],
                startLessonId: "l4",
                startLessonTitle: "0.4 · First Third Person project",
              },
            ],
          },
        );
        setPhase("done");
        setTask(null);
      } else {
        const nextServerTask: Task | null = r?.task ?? null;
        const fbNext = FALLBACK_TASKS[Math.min(nextAnswered, FALLBACK_TASKS.length - 1)]!;
        const nextTaskObj: Task = nextServerTask ?? {
          id: fbNext.id,
          subject: fbNext.subject,
          prompt: fbNext.prompt,
          choices: fbNext.choices,
        };
        if (nextTaskObj.subject !== task.subject) setSubjectIntro(nextTaskObj.subject);
        setTask(nextTaskObj);
        setProgress({ answered: nextAnswered, total: curTotal });
      }
    }, 650);
  };

  const retake = async () => { setResult(null); setPhase("intro"); setPage(0); };

  const scenes = [t("classroom.prologue.scene1"), t("classroom.prologue.scene2"), t("classroom.prologue.scene3")];
  const errLine = err && <p className="pro-err" role="alert"><Icon name="cross" size={16} />{err}</p>;

  if (phase === "intro") return (
    <Scene phase="intro" onSelectPhase={handleSelectPhase}>
      <div className="pro-intro">
        <div className={`pro-illus page-${page}`} aria-hidden="true">
          <Landscape />
          {/* the marks the traveller left where knowledge waits: they appear as the story goes on */}
          {[[22, 58], [48, 50], [74, 44]].map(([x, y], i) => <span key={i} className={`pro-mark ${i < page + 1 ? "on" : ""}`} style={{ left: `${x}%`, top: `${y}%` }}><Icon name="sparkle" size={18} /></span>)}
          <div className="pro-traveller"><HeroFigure look={hero?.look ?? TRAVELLER} gear={{ main: "staff:wood", head: "hood:leaf" }} size={150} facing="right" /></div>
        </div>
        <div className="pro-intro-txt">
          <h1 className="pro-title">{t("classroom.prologue.h1")}</h1>
          <p className="pro-story" aria-live="polite">{scenes[page]}</p>
          <div className="pro-dots" aria-hidden>{scenes.map((_, i) => <span key={i} className={i === page ? "on" : ""} />)}</div>
      <div className="pro-actions">
        {page < scenes.length - 1
          ? <GameButton icon="arrow" onClick={() => setPage(page + 1)}>{t("classroom.prologue.next")}</GameButton>
          : <GameButton icon="star" onClick={() => { setPhase("hero"); loadHero(); }}>{t("classroom.prologue.pickHero")}</GameButton>}
      </div>
        </div>
      </div>
      {errLine}
    </Scene>
  );

  if (phase === "hero") return (
    <Scene phase="hero" onSelectPhase={handleSelectPhase}>
      <h2 className="pro-title">{t("classroom.prologue.heroH")}</h2>
      <div className="pro-hero">
        <div className="pro-hero-stage">
          {hero && <HeroFigure look={hero.look} gear={{}} size={260} label={t("classroom.prologue.heroH")} />}
        </div>
        <div className="pro-hero-parts">
          {hero && <HeroModelPicker look={hero.look} onSaved={look => setHero({ ...hero, look })} />}
          {hero && (artStyle !== "teen" || hero.look.model === "custom") && presets && (["body", "hair", "outfit"] as const).map((k) => (
            <div className="pro-part" key={k} role="group" aria-label={t(`classroom.prologue.part.${k}`)}>
              <span className="pro-part-lbl">{t(`classroom.prologue.part.${k}`)}</span>
              <div className="pro-picks">
                {(presets[k] as string[]).map((v) => (
                  <Pick key={v} on={hero.look[k] === v} onClick={() => saveLook({ ...hero.look, [k]: v })}>{t(`classroom.prologue.val.${v}`)}</Pick>
                ))}
              </div>
            </div>
          ))}
          {hero && (artStyle !== "teen" || hero.look.model === "custom") && presets && (
            <div className="pro-part" role="group" aria-label={t("classroom.prologue.part.color")}>
              <span className="pro-part-lbl">{t("classroom.prologue.part.color")}</span>
              <div className="pro-picks">
                {(presets.color as string[]).map((v) => (
                  <button key={v} type="button" className={`pro-swatch${hero.look.color === v ? " on" : ""}`} aria-pressed={hero.look.color === v}
                    aria-label={t(`classroom.prologue.val.${v}`)} title={t(`classroom.prologue.val.${v}`)}
                    style={{ background: SWATCH[v] ?? "#888" }} onClick={() => saveLook({ ...hero.look, color: v })}>
                    {hero.look.color === v && <Icon name="tick" size={16} />}
                  </button>
                ))}
              </div>
            </div>
          )}
          {hero && (
            <label className="pro-part">
              <span className="pro-part-lbl">{t("classroom.prologue.skinTone")}</span>
              <input className="pro-range" type="range" min={0} max={1} step={0.05} value={hero.look.params.skinTone}
                onChange={(e) => saveLook({ ...hero.look, params: { ...hero.look.params, skinTone: Number(e.target.value) } })} />
            </label>
          )}
        </div>
      </div>
      <div className="pro-actions"><GameButton icon="arrow" onClick={() => setPhase("choices")}>{t("classroom.prologue.continue")}</GameButton></div>
      {errLine}
    </Scene>
  );

  if (phase === "choices") return (
    <Scene phase="choices" onSelectPhase={handleSelectPhase}>
      <h2 className="pro-title">{t("classroom.prologue.choicesH")} <Hint text={t("classroom.prologue.choicesHint")} /></h2>
      <div className="pro-part" role="group" aria-label={t("classroom.prologue.topics")}>
        <span className="pro-part-lbl"><Icon name="compass" size={16} />{t("classroom.prologue.topics")}</span>
        <div className="pro-picks">
          {choicesMeta.topics.map((top) => (
            <Pick key={top} on={!!profile?.topics?.includes(top)}
              onClick={() => { const cur: string[] = profile?.topics ?? []; saveProfile({ topics: cur.includes(top) ? cur.filter((x) => x !== top) : [...cur, top] }); }}>
              {t(`classroom.prologue.topic.${top}`)}</Pick>
          ))}
        </div>
      </div>
      <div className="pro-part" role="group" aria-label={t("classroom.prologue.playStyle")}>
        <span className="pro-part-lbl"><Icon name="kite" size={16} />{t("classroom.prologue.playStyle")}</span>
        <div className="pro-picks">
          {choicesMeta.styles.map((s) => (
            <Pick key={s} on={profile?.playStyle === s} onClick={() => saveProfile({ playStyle: s })}>{t(`classroom.prologue.style.${s}`)}</Pick>
          ))}
        </div>
      </div>
      <div className="pro-part" role="group" aria-label={t("classroom.prologue.conveniences")}>
        <span className="pro-part-lbl"><Icon name="heart" size={16} />{t("classroom.prologue.conveniences")}</span>
        <div className="pro-picks">
          {(["readAloud", "largeText", "noTimers"] as const).map((k) => (
            <button key={k} type="button" role="switch" aria-checked={!!profile?.conveniences?.[k]}
              className={`pro-pick${profile?.conveniences?.[k] ? " on" : ""}`}
              onClick={() => saveProfile({ conveniences: { [k]: !profile?.conveniences?.[k] } })}>
              {profile?.conveniences?.[k] && <Icon name="tick" size={16} />}{t(`classroom.prologue.conv.${k}`)}</button>
          ))}
        </div>
      </div>
      <div className="pro-actions"><GameButton variant="hero" icon="arrow" onClick={startAdventure}>{t("classroom.prologue.begin")}</GameButton></div>
      {errLine}
    </Scene>
  );

  if (phase === "adventure") {
    const total = progress?.total ?? 0, answered = progress?.answered ?? 0;
    return (
      <Scene phase="adventure" onSelectPhase={handleSelectPhase}>
        <h2 className="pro-title">{t("classroom.prologue.adventure")}</h2>
        {subjectIntro && <p className="pro-hint subject"><Icon name="compass" size={16} /> {subjectIntro}</p>}
        {/* the road: one gate (kite) per task, the hero walks along it */}
        {total > 0 && (
          <div className="pro-road" role="img" aria-label={t("classroom.prologue.progress", { n: Math.min(answered + 1, total), total })}>
            {Array.from({ length: total }, (_, i) => <span key={i} className={`pro-gate${i < answered ? " past" : i === answered ? " here" : ""}`} />)}
          </div>
        )}
        {progress && <p className="pro-count">{t("classroom.prologue.progress", { n: answered + 1, total })}</p>}
        {task && (
          <div className={`pro-task${outcome ? ` ${outcome}` : ""}`}>
            <p className="pro-task-q">{task.prompt}</p>
            <div className="pro-task-opts">
              {task.choices.map((c, i) => (
                <button key={i} type="button" className="opt" onClick={() => answer(i)} disabled={!!outcome}>{c}</button>
              ))}
            </div>
            <div aria-live="polite">
              {outcome === "ok" && <p className="pro-out ok"><Icon name="door" size={18} />{t("classroom.prologue.gateOpens")}</p>}
              {outcome === "no" && <p className="pro-out no"><Icon name="lock" size={18} />{t("classroom.prologue.gateStays")}</p>}
            </div>
          </div>
        )}
        {errLine}
      </Scene>
    );
  }

  // done — the starting point on the hero's path, never a grade
  const arcs: QuestArc[] = (result?.placements ?? []).map((p: any) => {
    const n = p.creditedLessonIds?.length ?? 0;
    const nodes: QuestArc["nodes"] = [];
    if (n > 0) nodes.push({ id: `${p.courseId}-done`, title: t("classroom.prologue.countedSteps", { n }), state: "done" });
    if (p.startLessonTitle) {
      nodes.push({ id: `${p.courseId}-start`, title: p.startLessonTitle, state: "current" });
      nodes.push({ id: `${p.courseId}-next`, title: t("classroom.prologue.nextLessons"), state: "locked", reason: t("classroom.prologue.nextLocked") });
    } else if (n === 0) {
      nodes.push({ id: `${p.courseId}-open`, title: t("classroom.prologue.pathOpen"), state: "current" });
    }
    return { id: p.courseId, title: p.title ?? p.courseId, nodes };
  });
  return (
    <Scene phase="done" onSelectPhase={handleSelectPhase}>
      <h2 className="pro-title">{t("classroom.prologue.doneH")}</h2>
      {arcs.length > 0
        ? <QuestPath arcs={arcs} hereLabel={t("classroom.prologue.startHere")} />
        : <p className="pro-hint">{t("classroom.prologue.noCourse")}</p>}
      <ul className="pro-places">
        {result?.placements?.map((p: any) => (
          <li key={p.courseId}><Icon name="flag" size={16} /><b>{p.title ?? p.courseId}</b> — {p.startLessonTitle
            ? t("classroom.prologue.startAt", { lesson: p.startLessonTitle, credited: p.creditedLessonIds.length })
            : t("classroom.prologue.pathOpen")}</li>
        ))}
      </ul>
      <div className="pro-actions">
        <GameButton icon="arrow" onClick={() => { location.hash = "#/dashboard"; }}>{t("classroom.prologue.toPath")}</GameButton>
        <GameButton variant="quiet" onClick={() => setPhase("choices")}>{t("classroom.prologue.changeChoices")}</GameButton>
        <GameButton variant="quiet" onClick={retake}>{t("classroom.prologue.retake")}</GameButton>
      </div>
    </Scene>
  );
}
