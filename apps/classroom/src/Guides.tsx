/**
 * Explaining the game layer to a learner — and pacing it.
 *  - FeatureIntro: on the first visit to a mechanic, a short card says what it
 *    is, how it helps you learn, and the first thing to do. It folds into a
 *    "What is this?" link afterwards (remembered per device).
 *  - FeatureGate: mechanics that are too much for a beginner (alchemy) open
 *    later; until then the learner sees why and how far they are from it.
 * Russian, short sentences: many learners use the platform in Russian.
 */
import { useEffect, useState, type ReactNode } from "react";
import { get } from "./api";
import { GameButton } from "./game";
import { Icon, type IconName } from "./icons";

type GuideId = "pets" | "alchemy" | "missions" | "camp" | "constellation" | "albums";
type Guide = { icon: IconName; title: string; what: string; why: string; steps: string[] };

export const GUIDES: Record<GuideId, Guide> = {
  pets: {
    icon: "paw", title: "Питомцы знаний",
    what: "Каждый питомец связан с темой, которую вы изучаете. Он растёт, когда вы вовремя повторяете материал.",
    why: "Короткие повторения раз в несколько дней помогают надолго запомнить материал. Питомец подскажет, какую тему пора повторить.",
    steps: ["Сонный питомец означает, что тему скоро нужно повторить.", "Откройте раздел «Повторение» и ответьте на карточки по этой теме.", "Неразобранные ошибки усиливают питомца ошибок — исправьте их в кузнице ошибок."],
  },
  alchemy: {
    icon: "potion", title: "Алхимия: приёмы запоминания",
    what: "Алхимия помогает запоминать правила с помощью историй, образов и ассоциаций.",
    why: "Когда основы курса уже знакомы, приёмы запоминания помогают удержать в памяти сложные правила и формулы.",
    steps: ["Выберите школу приёмов запоминания.", "Придумайте ассоциацию для правила, которое пока даётся трудно.", "Проверьте приём в бою с боссом: если правило вспомнилось, он работает."],
  },
  missions: {
    icon: "flag", title: "Миссии: реальные задачи",
    what: "Миссии — небольшие задачи от партнёров: например, сделать страницу сайта, набор звуков или панель управления.",
    why: "На таких задачах видно, как знания применяются в работе. Выполненная миссия попадает в портфолио.",
    steps: ["Выберите миссию по своему уровню.", "Прочитайте задачу и требования к результату.", "Выполните её самостоятельно или с командой и отправьте на проверку."],
  },
  camp: {
    icon: "flame", title: "Лагерь: тренировка без риска",
    what: "В лагере можно тренироваться без потери жизней и штрафов за ошибки.",
    why: "Короткие упражнения помогают освоить основы, чтобы уроки и игровые задания давались легче.",
    steps: ["Выберите тренировочный манекен.", "Ответьте на вопросы и попробуйте улучшить собственный результат.", "Отдохните у костра или загляните к торговцу за предметами для боя."],
  },
  constellation: {
    icon: "star", title: "Созвездие: карта навыков",
    what: "Каждая звезда обозначает навык. Яркие звёзды — освоенные навыки, тусклые — те, которые стоит повторить.",
    why: "Карта подсказывает, чему учиться дальше и какие знания пора освежить.",
    steps: ["Нажмите на звезду, чтобы посмотреть навык.", "Повторите материал, чтобы звезда снова стала яркой.", "Если вы уже владеете навыком, пройдите проверку и подтвердите это."],
  },
  albums: {
    icon: "cards", title: "Альбомы карточек",
    what: "У каждого курса есть альбом. За уроки, бои и найденные секреты можно получить карточки.",
    why: "Альбом показывает, что уже открыто и что ещё предстоит найти.",
    steps: ["Проходите уроки, чтобы заполнить основные ячейки.", "Побеждайте в боях, чтобы получить памятные карточки.", "Смотрите уроки внимательно: в некоторых спрятаны секреты."],
  },
};

const seenKey = (id: GuideId) => `molva-intro-seen:${id}`;
const readSeen = (id: GuideId) => { try { return localStorage.getItem(seenKey(id)) === "1"; } catch { return false; } };

/** First-visit explanation of a mechanic; afterwards a small "What is this?" link. */
export function FeatureIntro({ id }: { id: GuideId }) {
  const g = GUIDES[id];
  const [open, setOpen] = useState(() => !readSeen(id));
  const close = () => { setOpen(false); try { localStorage.setItem(seenKey(id), "1"); } catch { /* private mode */ } };
  if (!open) return <p className="intro-again"><button type="button" className="intro-link" onClick={() => setOpen(true)}><Icon name="help" size={16} />Что это?</button></p>;
  return <section className="intro-card" aria-labelledby={`intro-${id}`} data-testid={`intro-${id}`}>
    <span className="intro-ic" aria-hidden><Icon name={g.icon} size={26} /></span>
    <div className="intro-body">
      <h2 id={`intro-${id}`}>{g.title}</h2>
      <p><b>Что это.</b> {g.what}</p>
      <p><b>Как это помогает.</b> {g.why}</p>
      <ol>{g.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      <GameButton variant="primary" icon="tick" onClick={close}>Понятно</GameButton>
    </div>
  </section>;
}

type Unlocks = Record<"pets" | "alchemy" | "missions", { unlocked: boolean; reason: string; progress?: { title: string; done: number; total: number; need: number } }>;
let cached: Promise<Unlocks | null> | null = null;
export const loadUnlocks = (fresh = false) => {
  if (!cached || fresh) cached = get<{ features: Unlocks }>("/me/unlocks").then((r) => r.features).catch(() => null);
  return cached;
};

/** Shows the mechanic when it is open; otherwise why it is closed and how close the learner is. */
export function FeatureGate({ feature, children }: { feature: "pets" | "alchemy"; children: ReactNode }) {
  const [u, setU] = useState<Unlocks | null | undefined>(undefined);
  useEffect(() => { loadUnlocks(true).then(setU); }, [feature]);
  if (u === undefined) return <p className="muted" role="status">Загрузка…</p>;
  const f = u?.[feature];
  if (!f || f.unlocked) return <>{children}</>; // unknown state: do not block
  const g = GUIDES[feature];
  const p = f.progress;
  const pct = p ? Math.min(100, Math.round((100 * p.done) / Math.max(1, p.need))) : 0;
  return <section className="gate-card" data-testid={`gate-${feature}`}>
    <span className="intro-ic" aria-hidden><Icon name="lock" size={26} /></span>
    <div className="intro-body">
      <h1>{g.title}</h1>
      <p>{f.reason}</p>
      <p className="muted">{g.what}</p>
      {p && <>
        <div className="track" role="progressbar" aria-valuemin={0} aria-valuemax={p.need} aria-valuenow={p.done}><div className="track-fill" style={{ width: `${pct}%` }} /></div>
       <p className="muted">{p.title}: пройдено {p.done} из {p.need} нужных уроков (осталось {Math.max(0, p.need - p.done)})</p>
      </>}
       <a href="#/dashboard"><GameButton variant="primary" icon="arrow">Продолжить курс</GameButton></a>
    </div>
  </section>;
}
